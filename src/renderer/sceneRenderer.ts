import type { CameraEngine } from "../engine/camera.ts";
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
      const placement = layer.kind === "target" ? layer.target : layer.cutout;
      const sprite = images.get(placement.sprite);
      if (!sprite) continue;

      const cx = placement.x * scene.width;
      const cy = placement.y * scene.height;
      const w = placement.width * scene.width;
      const h = placement.height * scene.height;

      context.save();
      context.translate(cx, cy);

      if (layer.kind === "target") {
        if (layer.target.rotation !== 0) {
          context.rotate((layer.target.rotation * Math.PI) / 180);
        }
        applyShadowPreset(context, layer.target.shadowPreset);
      }

      context.drawImage(sprite, -w / 2, -h / 2, w, h);
      context.restore();
    }

    // 3. Brief tap feedback indicators
    const feedbackDurationMs = 520;
    feedbacks = feedbacks.filter((f) => nowMs - f.createdAtMs < feedbackDurationMs);

    for (const fb of feedbacks) {
      const progress = Math.min(1, (nowMs - fb.createdAtMs) / feedbackDurationMs);
      const alpha = 1 - progress;

      context.save();
      if (fb.kind === "hit") {
        const radius = (22 + progress * 34) / camera.state.scale;
        context.strokeStyle = `rgba(217, 107, 56, ${alpha})`;
        context.lineWidth = 4 / camera.state.scale;
        context.beginPath();
        context.arc(fb.sceneX, fb.sceneY, radius, 0, Math.PI * 2);
        context.stroke();
      } else {
        const size = 14 / camera.state.scale;
        context.strokeStyle = `rgba(214, 69, 80, ${alpha * 0.85})`;
        context.lineWidth = 3.5 / camera.state.scale;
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
