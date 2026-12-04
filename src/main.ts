import "./styles.css";
import { type GestureMode, createCameraEngine } from "./engine/camera.ts";
import { type StorageAdapter, createGameEngine } from "./engine/gameEngine.ts";
import { loadScene } from "./loader/sceneLoader.ts";
import { createSceneRenderer } from "./renderer/sceneRenderer.ts";
import { createHudController } from "./ui/hud.ts";

function getRequiredElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required DOM element "#${id}"`);
  }
  return el as T;
}

function getBrowserStorage(): StorageAdapter | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

async function bootstrap(): Promise<void> {
  const canvas = getRequiredElement<HTMLCanvasElement>("sceneCanvas");
  const loadingOverlay = getRequiredElement<HTMLDivElement>("loadingOverlay");
  const loadingSubtitle = getRequiredElement<HTMLParagraphElement>("loadingSubtitle");
  const loadingProgress = getRequiredElement<HTMLDivElement>("loadingProgress");
  const loadingBarFill = getRequiredElement<HTMLDivElement>("loadingBarFill");
  const loadingPercent = getRequiredElement<HTMLParagraphElement>("loadingPercent");

  const setProgress = (loaded: number, total: number): void => {
    const pct = total > 0 ? Math.round((loaded / total) * 100) : 0;
    loadingBarFill.style.width = `${pct}%`;
    loadingProgress.setAttribute("aria-valuenow", String(pct));
    loadingPercent.textContent = `${pct}%`;
  };

  try {
    const baseUrl = import.meta.env.BASE_URL ?? "/";
    const loadedScene = await loadScene({
      baseUrl,
      onProgress: setProgress,
    });
    setProgress(1, 1);

    const game = createGameEngine({
      scene: loadedScene.scene,
      storage: getBrowserStorage(),
      now: () => performance.now(),
    });

    const hud = createHudController(
      {
        topBar: getRequiredElement<HTMLElement>("topBar"),
        progressCounter: getRequiredElement<HTMLElement>("progressCounter"),
        resetButton: getRequiredElement<HTMLButtonElement>("resetButton"),
        targetTray: getRequiredElement<HTMLElement>("targetTray"),
        targetTrayList: getRequiredElement<HTMLElement>("targetTrayList"),
        targetTrayEmpty: getRequiredElement<HTMLElement>("targetTrayEmpty"),
        resetModal: getRequiredElement<HTMLElement>("resetModal"),
        resetCancelButton: getRequiredElement<HTMLButtonElement>("resetCancelButton"),
        resetConfirmButton: getRequiredElement<HTMLButtonElement>("resetConfirmButton"),
      },
      game,
      baseUrl,
    );

    const camera = createCameraEngine({
      sceneWidth: loadedScene.scene.width,
      sceneHeight: loadedScene.scene.height,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    });

    const renderer = createSceneRenderer(canvas, loadedScene, camera, game);
    renderer.resize(window.innerWidth, window.innerHeight);

    let hasActiveCheckoff = false;

    const updateCursor = (mode: GestureMode): void => {
      canvas.classList.toggle("dragging", mode === "dragging");
    };

    const syncViewportInsets = (resetCamera: boolean): void => {
      const { topInset, bottomInset } = hud.getInsets();
      camera.setViewport(window.innerWidth, window.innerHeight, {
        topInset,
        bottomInset,
        resetCamera,
      });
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

      if (result.tap && !game.isResetPending()) {
        const nowMs = performance.now();
        const outcome = game.handleTap(
          result.tap.screenX,
          result.tap.screenY,
          camera,
          { minTapSizeCssPx: 44 },
          nowMs,
        );

        if (outcome.kind === "hit") {
          renderer.addTapFeedback({
            kind: "hit",
            sceneX: outcome.target.x * loadedScene.scene.width,
            sceneY: outcome.target.y * loadedScene.scene.height,
            createdAtMs: nowMs,
          });
          hud.sync(nowMs);
          if (outcome.traySlotCompleted) {
            hasActiveCheckoff = true;
          }
        } else {
          renderer.addTapFeedback({
            kind: "miss",
            sceneX: outcome.scenePoint.x,
            sceneY: outcome.scenePoint.y,
            createdAtMs: nowMs,
          });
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
      syncViewportInsets(false);
    });

    const frame = (nowMs: number): void => {
      if (hasActiveCheckoff) {
        hud.sync(nowMs);
        hasActiveCheckoff = game
          .getTraySlots(nowMs)
          .some((slot) => slot.status === "checking-off");
      }
      renderer.render(nowMs);
      requestAnimationFrame(frame);
    };

    // Show HUD, fit the Scene cleanly between top bar & Target Tray, and reveal
    hud.show();
    syncViewportInsets(true);
    requestAnimationFrame(frame);

    requestAnimationFrame(() => {
      canvas.classList.add("ready");
      loadingOverlay.classList.add("is-hidden");
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not load the Scene.";
    loadingSubtitle.textContent = `Oops — ${message}`;
    loadingPercent.textContent = "Error";
  }
}

void bootstrap();
