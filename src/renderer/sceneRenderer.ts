import type { CameraEngine } from "../engine/camera.ts";
import type { GameEngine } from "../engine/gameEngine.ts";
import type {
  ForegroundCutout,
  ShadowPreset,
  TargetPlacement,
} from "../engine/sceneSchema.ts";
import type { LoadedScene } from "../loader/sceneLoader.ts";

export const MAX_RENDER_DPR = 2;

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

export function createSceneRenderer(
  canvas: HTMLCanvasElement,
  loadedScene: LoadedScene,
  camera: CameraEngine,
  game: Pick<GameEngine, "getTargetRenderState">,
): SceneRenderer {
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not acquire 2D canvas rendering context");
  }
  const context: CanvasRenderingContext2D = ctx;

  const { scene, images } = loadedScene;
  const layers: RenderLayer[] = [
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

    context.save();
    context.translate(camera.state.offsetX, camera.state.offsetY);
    context.scale(camera.state.scale, camera.state.scale);

    // 1. Background 3:4 Scene
    const bg = images.get(scene.background);
    if (bg) {
      context.drawImage(bg, 0, 0, scene.width, scene.height);
    }

    // 2. Layered Target sprites and foreground cutouts sorted by zIndex
    for (const layer of layers) {
      if (layer.kind === "target") {
        const renderState = game.getTargetRenderState(layer.target.id, nowMs);
        if (!renderState.visible) continue;

        const sprite = images.get(layer.target.sprite);
        if (!sprite) continue;

        const cx = layer.target.x * scene.width;
        const cy = layer.target.y * scene.height;
        const w = layer.target.width * scene.width;
        const h = layer.target.height * scene.height;

        context.save();
        context.translate(cx, cy);
        if (layer.target.rotation !== 0) {
          context.rotate((layer.target.rotation * Math.PI) / 180);
        }
        if (renderState.scale !== 1) {
          context.scale(renderState.scale, renderState.scale);
        }
        context.globalAlpha = renderState.opacity;
        applyShadowPreset(context, layer.target.shadowPreset);
        context.drawImage(sprite, -w / 2, -h / 2, w, h);
        context.restore();
      } else {
        // Foreground cutouts always render intact
        const sprite = images.get(layer.cutout.sprite);
        if (!sprite) continue;

        const cx = layer.cutout.x * scene.width;
        const cy = layer.cutout.y * scene.height;
        const w = layer.cutout.width * scene.width;
        const h = layer.cutout.height * scene.height;

        context.save();
        context.translate(cx, cy);
        context.drawImage(sprite, -w / 2, -h / 2, w, h);
        context.restore();
      }
    }

    // 3. Brief tap feedback indicators (sparkle burst on hit, soft fading red X on miss)
    feedbacks = feedbacks.filter((f) => {
      const duration =
        f.kind === "hit" ? HIT_FEEDBACK_DURATION_MS : MISS_FEEDBACK_DURATION_MS;
      return nowMs - f.createdAtMs < duration;
    });

    for (const fb of feedbacks) {
      const duration =
        fb.kind === "hit" ? HIT_FEEDBACK_DURATION_MS : MISS_FEEDBACK_DURATION_MS;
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

    context.restore();
  }

  return {
    resize,
    addTapFeedback,
    render,
  };
}
