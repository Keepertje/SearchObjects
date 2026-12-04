import type { CameraEngine } from "../engine/camera.ts";
import type { DevMode, DevOverlayState } from "../engine/devOverlay.ts";
import type { GameEngine } from "../engine/gameEngine.ts";
import type {
  ForegroundCutout,
  SceneDefinition,
  ShadowPreset,
  TargetPlacement,
} from "../engine/sceneSchema.ts";
import type { LoadedScene } from "../loader/sceneLoader.ts";

export const MAX_RENDER_DPR = 2;
const MIN_TAP_SIZE_CSS_PX = 44;

export interface DevOverlayRendererConfig {
  mode: DevMode;
  state: DevOverlayState;
}

export interface TapFeedback {
  kind: "hit" | "miss";
  sceneX: number;
  sceneY: number;
  createdAtMs: number;
}

export interface SceneRenderer {
  resize(viewportWidth: number, viewportHeight: number, devicePixelRatio?: number): number;
  addTapFeedback(feedback: TapFeedback): void;
  render(nowMs: number): void;
}

type RenderLayer =
  | { kind: "target"; zIndex: number; target: TargetPlacement }
  | { kind: "cutout"; zIndex: number; cutout: ForegroundCutout };

interface SparkleRay {
  angle: number;
  distancePx: number;
  sizePx: number;
  color: string;
}

const SPARKLE_RAYS: readonly SparkleRay[] = [
  { angle: 0, distancePx: 36, sizePx: 8.5, color: "#fff7d6" },
  { angle: Math.PI * 0.25, distancePx: 28, sizePx: 6, color: "#f5b942" },
  { angle: Math.PI * 0.5, distancePx: 38, sizePx: 8, color: "#fff7d6" },
  { angle: Math.PI * 0.75, distancePx: 30, sizePx: 6.5, color: "#e88a45" },
  { angle: Math.PI, distancePx: 35, sizePx: 8.5, color: "#fff7d6" },
  { angle: Math.PI * 1.25, distancePx: 29, sizePx: 6, color: "#f5b942" },
  { angle: Math.PI * 1.5, distancePx: 38, sizePx: 8, color: "#fff7d6" },
  { angle: Math.PI * 1.75, distancePx: 31, sizePx: 6.5, color: "#e88a45" },
];

const HIT_FEEDBACK_DURATION_MS = 380;
const MISS_FEEDBACK_DURATION_MS = 440;

function getFeedbackDurationMs(kind: TapFeedback["kind"]): number {
  return kind === "hit" ? HIT_FEEDBACK_DURATION_MS : MISS_FEEDBACK_DURATION_MS;
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  outerRadius: number,
): void {
  const innerRadius = outerRadius * 0.34;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerRadius : innerRadius;
    const angle = (i * Math.PI) / 4;
    const px = x + Math.cos(angle) * r;
    const py = y + Math.sin(angle) * r;
    if (i === 0) {
      ctx.moveTo(px, py);
    } else {
      ctx.lineTo(px, py);
    }
  }
  ctx.closePath();
  ctx.fill();
}

function applyShadowPreset(
  ctx: CanvasRenderingContext2D,
  preset: ShadowPreset,
): void {
  switch (preset) {
    case "none":
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
      break;
    case "subtle":
      ctx.shadowColor = "rgba(44, 30, 22, 0.2)";
      ctx.shadowBlur = 12;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 5;
      break;
    case "soft":
      ctx.shadowColor = "rgba(44, 30, 22, 0.28)";
      ctx.shadowBlur = 18;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 8;
      break;
    case "grounded":
      ctx.shadowColor = "rgba(44, 30, 22, 0.34)";
      ctx.shadowBlur = 10;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 10;
      break;
  }
}

function buildSortedLayers(scene: SceneDefinition): RenderLayer[] {
  return [
    ...scene.targets.map((target) => ({
      kind: "target" as const,
      zIndex: target.zIndex,
      target,
    })),
    ...scene.cutouts.map((cutout) => ({
      kind: "cutout" as const,
      zIndex: cutout.zIndex,
      cutout,
    })),
  ].sort((a, b) => a.zIndex - b.zIndex);
}

function drawOverlayLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
): void {
  ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  const metrics = ctx.measureText(text);
  const padX = 4;
  const boxH = 14;
  const boxW = metrics.width + padX * 2;
  const top = y - boxH - 2;

  ctx.fillStyle = "rgba(20, 15, 12, 0.82)";
  ctx.fillRect(x, top, boxW, boxH);
  ctx.fillStyle = color;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + padX, top + boxH / 2 + 0.5);
}

function drawDevOverlay(
  ctx: CanvasRenderingContext2D,
  activeScene: SceneDefinition,
  camera: CameraEngine,
  devOverlay: DevOverlayRendererConfig,
): void {
  const selection = devOverlay.mode.edit ? devOverlay.state.getSelection() : null;

  ctx.save();

  // Draw Cutout bounding boxes (magenta/purple, or bright gold when selected)
  for (const cutout of activeScene.cutouts) {
    const isSelected =
      selection?.kind === "cutout" && selection.id === cutout.id;
    const center = camera.sceneToScreen(
      cutout.x * activeScene.width,
      cutout.y * activeScene.height,
    );
    const screenW = cutout.width * activeScene.width * camera.state.scale;
    const screenH = cutout.height * activeScene.height * camera.state.scale;
    const left = center.x - screenW / 2;
    const top = center.y - screenH / 2;
    const strokeColor = isSelected ? "#ffd700" : "#d966ff";

    if (isSelected) {
      ctx.fillStyle = "rgba(255, 215, 0, 0.14)";
      ctx.fillRect(left, top, screenW, screenH);
    }

    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = isSelected ? 2.5 : 1.5;
    ctx.setLineDash([]);
    ctx.strokeRect(left, top, screenW, screenH);

    // Center dot
    ctx.fillStyle = strokeColor;
    ctx.beginPath();
    ctx.arc(center.x, center.y, isSelected ? 3.5 : 2.5, 0, Math.PI * 2);
    ctx.fill();

    drawOverlayLabel(ctx, cutout.id, left, top, strokeColor);
  }

  // Draw Target actual bounding boxes, 44 CSS px padded tap boxes, center dots, and ID labels
  for (const target of activeScene.targets) {
    const isSelected =
      selection?.kind === "target" && selection.id === target.id;
    const center = camera.sceneToScreen(
      target.x * activeScene.width,
      target.y * activeScene.height,
    );
    const screenW = target.width * activeScene.width * camera.state.scale;
    const screenH = target.height * activeScene.height * camera.state.scale;
    const left = center.x - screenW / 2;
    const top = center.y - screenH / 2;

    const tapW = Math.max(screenW, MIN_TAP_SIZE_CSS_PX);
    const tapH = Math.max(screenH, MIN_TAP_SIZE_CSS_PX);
    const tapLeft = center.x - tapW / 2;
    const tapTop = center.y - tapH / 2;

    const strokeColor = isSelected ? "#ffd700" : "#38e8ff";

    // Padded 44 CSS px tap box (dashed)
    ctx.strokeStyle = isSelected
      ? "rgba(255, 215, 0, 0.9)"
      : "rgba(255, 196, 77, 0.85)";
    ctx.lineWidth = isSelected ? 1.75 : 1.25;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(tapLeft, tapTop, tapW, tapH);

    // Actual bounding box (solid)
    if (isSelected) {
      ctx.fillStyle = "rgba(255, 215, 0, 0.16)";
      ctx.fillRect(left, top, screenW, screenH);
    }
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = isSelected ? 2.5 : 1.5;
    ctx.setLineDash([]);
    ctx.strokeRect(left, top, screenW, screenH);

    // Center dot
    ctx.fillStyle = strokeColor;
    ctx.beginPath();
    ctx.arc(center.x, center.y, isSelected ? 3.5 : 2.5, 0, Math.PI * 2);
    ctx.fill();

    drawOverlayLabel(ctx, target.id, left, top, strokeColor);
  }

  ctx.restore();
}

export function createSceneRenderer(
  canvas: HTMLCanvasElement,
  loadedScene: LoadedScene,
  camera: CameraEngine,
  game: Pick<GameEngine, "getTargetRenderState" | "getActiveHint">,
  devOverlay?: DevOverlayRendererConfig,
): SceneRenderer {
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not acquire 2D canvas rendering context");
  }
  const context: CanvasRenderingContext2D = ctx;

  const { scene, images } = loadedScene;
  const staticLayers = buildSortedLayers(scene);
  const devActive = Boolean(
    devOverlay && (devOverlay.mode.debug || devOverlay.mode.edit),
  );
  const devEdit = Boolean(devOverlay && devOverlay.mode.edit);

  let cssWidth = 1;
  let cssHeight = 1;
  let dpr = 1;
  let feedbacks: TapFeedback[] = [];

  function resize(
    viewportWidth: number,
    viewportHeight: number,
    devicePixelRatio = window.devicePixelRatio || 1,
  ): number {
    cssWidth = Math.max(1, viewportWidth);
    cssHeight = Math.max(1, viewportHeight);
    dpr = Math.min(Math.max(1, devicePixelRatio), MAX_RENDER_DPR);

    canvas.width = Math.round(cssWidth * dpr);
    canvas.height = Math.round(cssHeight * dpr);
    canvas.style.width = `${cssWidth}px`;
    canvas.style.height = `${cssHeight}px`;

    return dpr;
  }

  function addTapFeedback(feedback: TapFeedback): void {
    feedbacks.push(feedback);
  }

  function render(nowMs: number): void {
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, cssWidth, cssHeight);

    const activeScene =
      devEdit && devOverlay ? devOverlay.state.getScene() : scene;
    const layers = devEdit ? buildSortedLayers(activeScene) : staticLayers;

    context.save();
    context.translate(camera.state.offsetX, camera.state.offsetY);
    context.scale(camera.state.scale, camera.state.scale);

    // 1. Background 3:4 Scene
    const bg = images.get(activeScene.background);
    if (bg) {
      context.drawImage(bg, 0, 0, activeScene.width, activeScene.height);
    }

    // 2. Layered Target sprites and foreground cutouts sorted by zIndex
    for (const layer of layers) {
      let renderState = null;
      if (layer.kind === "target") {
        renderState = devEdit
          ? { visible: true, opacity: 1, scale: 1, removingProgress: null }
          : game.getTargetRenderState(layer.target.id, nowMs);
        if (!renderState.visible) continue;
      }

      const placement = layer.kind === "target" ? layer.target : layer.cutout;
      const sprite = images.get(placement.sprite);
      if (!sprite) continue;

      const cx = placement.x * activeScene.width;
      const cy = placement.y * activeScene.height;
      const w = placement.width * activeScene.width;
      const h = placement.height * activeScene.height;

      context.save();
      context.translate(cx, cy);

      if (layer.kind === "target" && renderState) {
        if (layer.target.rotation !== 0) {
          context.rotate((layer.target.rotation * Math.PI) / 180);
        }
        if (renderState.scale !== 1) {
          context.scale(renderState.scale, renderState.scale);
        }
        context.globalAlpha = renderState.opacity;
        applyShadowPreset(context, layer.target.shadowPreset);
      }

      context.drawImage(sprite, -w / 2, -h / 2, w, h);
      context.restore();
    }

    // 3. Brief tap feedback indicators (sparkle burst on hit, soft fading red X on miss)
    feedbacks = feedbacks.filter(
      (f) => nowMs - f.createdAtMs < getFeedbackDurationMs(f.kind),
    );

    for (const fb of feedbacks) {
      const duration = getFeedbackDurationMs(fb.kind);
      const progress = Math.min(1, Math.max(0, (nowMs - fb.createdAtMs) / duration));
      const invScale = 1 / camera.state.scale;

      context.save();
      if (fb.kind === "hit") {
        const easeOut = 1 - Math.pow(1 - progress, 3);
        const alpha = 1 - Math.pow(progress, 1.6);

        // Warm soft halo ring
        const ringRadius = (14 + easeOut * 30) * invScale;
        context.strokeStyle = `rgba(245, 185, 66, ${alpha * 0.85})`;
        context.lineWidth = 3 * invScale;
        context.beginPath();
        context.arc(fb.sceneX, fb.sceneY, ringRadius, 0, Math.PI * 2);
        context.stroke();

        // Radiating 4-point sparkles
        const starScale = progress < 0.35 ? progress / 0.35 : 1 - (progress - 0.35) / 0.65;
        context.globalAlpha = Math.max(0, alpha);
        for (const ray of SPARKLE_RAYS) {
          const dist = (6 + easeOut * ray.distancePx) * invScale;
          const sx = fb.sceneX + Math.cos(ray.angle) * dist;
          const sy = fb.sceneY + Math.sin(ray.angle) * dist;
          const radius = Math.max(0.5, ray.sizePx * (0.45 + 0.75 * starScale)) * invScale;
          context.fillStyle = ray.color;
          drawFourPointStar(context, sx, sy, radius);
        }
      } else {
        const alpha = (1 - progress) * 0.72;
        const size = 12 * invScale;
        context.strokeStyle = `rgba(214, 78, 86, ${alpha})`;
        context.lineWidth = 3 * invScale;
        context.lineCap = "round";
        context.beginPath();
        context.moveTo(fb.sceneX - size, fb.sceneY - size);
        context.lineTo(fb.sceneX + size, fb.sceneY + size);
        context.moveTo(fb.sceneX + size, fb.sceneY - size);
        context.lineTo(fb.sceneX - size, fb.sceneY + size);
        context.stroke();
      }
      context.restore();
    }

    // 4. Pulsing loose Hint spotlight ring (when active)
    const hint = game.getActiveHint(nowMs);
    if (hint) {
      const elapsed = Math.max(0, nowMs - hint.startedAtMs);
      const remaining = Math.max(0, hint.expiresAtMs - nowMs);
      const fadeIn = Math.min(1, elapsed / 260);
      const fadeOut = Math.min(1, remaining / 600);
      const envelope = Math.min(fadeIn, fadeOut);
      const pulse = 0.5 + 0.5 * Math.sin((elapsed / 1000) * Math.PI * 2.4);
      const ringRadius = hint.radiusPx * (0.94 + pulse * 0.1);
      const invScale = 1 / camera.state.scale;

      context.save();

      // Soft warm glow inside the loose search area
      const radial = context.createRadialGradient(
        hint.centerX,
        hint.centerY,
        ringRadius * 0.15,
        hint.centerX,
        hint.centerY,
        ringRadius * 1.15,
      );
      radial.addColorStop(0, `rgba(255, 241, 198, ${0.14 * envelope})`);
      radial.addColorStop(0.75, `rgba(245, 185, 66, ${0.18 * envelope})`);
      radial.addColorStop(1, "rgba(245, 185, 66, 0)");
      context.fillStyle = radial;
      context.beginPath();
      context.arc(hint.centerX, hint.centerY, ringRadius * 1.15, 0, Math.PI * 2);
      context.fill();

      // Outer pulsing soft halo ring
      context.strokeStyle = `rgba(255, 248, 224, ${(0.55 + pulse * 0.35) * envelope})`;
      context.lineWidth = 7 * invScale;
      context.beginPath();
      context.arc(hint.centerX, hint.centerY, ringRadius, 0, Math.PI * 2);
      context.stroke();

      // Crisp warm bakery amber-orange dashed ring
      context.strokeStyle = `rgba(217, 107, 56, ${(0.78 + pulse * 0.22) * envelope})`;
      context.lineWidth = 3.5 * invScale;
      context.setLineDash([12 * invScale, 8 * invScale]);
      context.lineDashOffset = -(elapsed * 0.035) * invScale;
      context.beginPath();
      context.arc(hint.centerX, hint.centerY, ringRadius, 0, Math.PI * 2);
      context.stroke();

      context.restore();
    }

    context.restore();

    if (devActive && devOverlay) {
      drawDevOverlay(context, activeScene, camera, devOverlay);
    }
  }

  return {
    resize,
    addTapFeedback,
    render,
  };
}
