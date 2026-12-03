import "./styles.css";
import {
  type GestureMode,
  createCameraEngine,
  hitTestTargets,
} from "./engine/camera.ts";
import { loadScene } from "./loader/sceneLoader.ts";
import { createSceneRenderer } from "./renderer/sceneRenderer.ts";

function getRequiredElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required DOM element "#${id}"`);
  }
  return el as T;
}

async function bootstrap(): Promise<void> {
  const canvas = getRequiredElement<HTMLCanvasElement>("sceneCanvas");
  const loadingOverlay = getRequiredElement<HTMLDivElement>("loadingOverlay");
  const loadingSubtitle = getRequiredElement<HTMLParagraphElement>("loadingSubtitle");
  const loadingProgress = getRequiredElement<HTMLDivElement>("loadingProgress");
  const loadingBarFill = getRequiredElement<HTMLDivElement>("loadingBarFill");
  const loadingPercent = getRequiredElement<HTMLParagraphElement>("loadingPercent");
  const statusPill = getRequiredElement<HTMLDivElement>("statusPill");

  const setProgress = (loaded: number, total: number): void => {
    const pct = total > 0 ? Math.round((loaded / total) * 100) : 0;
    loadingBarFill.style.width = `${pct}%`;
    loadingProgress.setAttribute("aria-valuenow", String(pct));
    loadingPercent.textContent = `${pct}%`;
  };

  try {
    const loadedScene = await loadScene({
      onProgress: setProgress,
    });
    setProgress(1, 1);

    const camera = createCameraEngine({
      sceneWidth: loadedScene.scene.width,
      sceneHeight: loadedScene.scene.height,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    });

    const renderer = createSceneRenderer(canvas, loadedScene, camera);
    renderer.resize(window.innerWidth, window.innerHeight);

    const updateCursor = (mode: GestureMode): void => {
      canvas.classList.toggle("dragging", mode === "dragging");
    };

    canvas.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        // Synthetic pointer events in some browsers may not support capture
      }
      const result = camera.onPointerDown(event.pointerId, event.clientX, event.clientY);
      updateCursor(result.mode);
    });

    canvas.addEventListener("pointermove", (event) => {
      const result = camera.onPointerMove(event.pointerId, event.clientX, event.clientY);
      updateCursor(result.mode);
    });

    canvas.addEventListener("pointerup", (event) => {
      const result = camera.onPointerUp(event.pointerId, event.clientX, event.clientY);
      updateCursor(result.mode);

      if (result.tap) {
        const hit = hitTestTargets(
          result.tap.screenX,
          result.tap.screenY,
          loadedScene.scene.targets,
          camera,
          { minTapSizeCssPx: 44 },
        );

        if (hit) {
          renderer.addTapFeedback({
            kind: "hit",
            sceneX: hit.x * loadedScene.scene.width,
            sceneY: hit.y * loadedScene.scene.height,
            createdAtMs: performance.now(),
          });
          statusPill.textContent = `Tapped Target: ${hit.label}`;
        } else {
          renderer.addTapFeedback({
            kind: "miss",
            sceneX: result.tap.scene.x,
            sceneY: result.tap.scene.y,
            createdAtMs: performance.now(),
          });
          statusPill.textContent = "Pinch or scroll to zoom · Drag to pan · Tap a Target";
        }
      }
    });

    canvas.addEventListener("pointercancel", (event) => {
      const result = camera.onPointerCancel(event.pointerId);
      updateCursor(result.mode);
    });

    canvas.addEventListener(
      "wheel",
      (event) => {
        event.preventDefault();
        camera.onWheel(event.deltaY, event.clientX, event.clientY);
      },
      { passive: false },
    );

    window.addEventListener("resize", () => {
      renderer.resize(window.innerWidth, window.innerHeight);
      camera.setViewport(window.innerWidth, window.innerHeight);
    });

    const frame = (nowMs: number): void => {
      renderer.render(nowMs);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);

    // Reveal the fitted Scene and smoothly fade out the cozy loading card
    requestAnimationFrame(() => {
      canvas.classList.add("ready");
      loadingOverlay.classList.add("is-hidden");
      statusPill.classList.remove("hidden");
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not load the Scene.";
    loadingSubtitle.textContent = `Oops — ${message}`;
    loadingPercent.textContent = "Error";
  }
}

void bootstrap();
