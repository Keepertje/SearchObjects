import "./styles.css";
import {
  type GestureMode,
  MIN_TAP_SIZE_CSS_PX,
  createCameraEngine,
} from "./engine/camera.ts";
import type { DevMode, DevOverlayState } from "./engine/devOverlay.ts";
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

    let devMode: DevMode | null = null;
    let devOverlayState: DevOverlayState | null = null;
    let devOverlayUi: { sync(): void } | null = null;

    if (import.meta.env.DEV) {
      const { parseDevMode, createDevOverlayState } = await import(
        "./engine/devOverlay.ts"
      );
      const parsed = parseDevMode(window.location.search);
      if (parsed.debug || parsed.edit) {
        devMode = parsed;
        devOverlayState = createDevOverlayState(loadedScene.scene);
      }
    }

    const game = createGameEngine({
      scene: loadedScene.scene,
      storage: getBrowserStorage(),
      now: () => performance.now(),
    });
    if (devMode?.edit) {
      game.dismissWelcome();
    }

    const camera = createCameraEngine({
      sceneWidth: loadedScene.scene.width,
      sceneHeight: loadedScene.scene.height,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    });

    const hud = createHudController({
      elements: {
        topBar: getRequiredElement<HTMLElement>("topBar"),
        progressCounter: getRequiredElement<HTMLElement>("progressCounter"),
        hintButton: getRequiredElement<HTMLButtonElement>("hintButton"),
        resetButton: getRequiredElement<HTMLButtonElement>("resetButton"),
        targetTray: getRequiredElement<HTMLElement>("targetTray"),
        targetTrayList: getRequiredElement<HTMLElement>("targetTrayList"),
        targetTrayEmpty: getRequiredElement<HTMLElement>("targetTrayEmpty"),
        admireBanner: getRequiredElement<HTMLElement>("admireBanner"),
        exitAdmireButton: getRequiredElement<HTMLButtonElement>("exitAdmireButton"),
        welcomeOverlay: getRequiredElement<HTMLElement>("welcomeOverlay"),
        welcomeImage: getRequiredElement<HTMLImageElement>("welcomeImage"),
        welcomePlayButton: getRequiredElement<HTMLButtonElement>("welcomePlayButton"),
        completionOverlay: getRequiredElement<HTMLElement>("completionOverlay"),
        completionImage: getRequiredElement<HTMLImageElement>("completionImage"),
        completionSummary: getRequiredElement<HTMLElement>("completionSummary"),
        confettiLayer: getRequiredElement<HTMLElement>("confettiLayer"),
        playAgainButton: getRequiredElement<HTMLButtonElement>("playAgainButton"),
        admireSceneButton: getRequiredElement<HTMLButtonElement>("admireSceneButton"),
        shareButton: getRequiredElement<HTMLButtonElement>("shareButton"),
        shareFeedback: getRequiredElement<HTMLElement>("shareFeedback"),
        resetModal: getRequiredElement<HTMLElement>("resetModal"),
        resetCancelButton: getRequiredElement<HTMLButtonElement>("resetCancelButton"),
        resetConfirmButton: getRequiredElement<HTMLButtonElement>("resetConfirmButton"),
      },
      game,
      baseUrl,
      sceneTitle: loadedScene.scene.title,
      sceneId: loadedScene.scene.id,
      callbacks: {
        onHintRequested(nowMs) {
          const result = game.requestHint(nowMs);
          if (result.status === "activated") {
            camera.animateToScenePoint(
              result.spotlight.centerX,
              result.spotlight.centerY,
              {
                durationMs: 550,
                nowMs,
              },
            );
            hud.sync(nowMs);
          }
        },
        onPlayAgain() {
          syncViewportInsets(true);
        },
        onAdmireModeChange(admiring) {
          syncViewportInsets(admiring);
        },
      },
    });

    const renderer = createSceneRenderer(
      canvas,
      loadedScene,
      camera,
      game,
      devMode && devOverlayState
        ? { mode: devMode, state: devOverlayState }
        : undefined,
    );
    renderer.resize(window.innerWidth, window.innerHeight);

    if (import.meta.env.DEV && devMode && devOverlayState) {
      const { mountDevOverlayUi } = await import("./ui/devOverlay.ts");
      devOverlayUi = mountDevOverlayUi(devMode, devOverlayState);
    }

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

    const isGameplayTapAllowed = (): boolean =>
      !game.isResetPending() &&
      !game.isWelcomeVisible() &&
      !game.isCompletionOverlayVisible() &&
      !game.isAdmireMode();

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

      if (result.tap && devMode?.edit && devOverlayState && devOverlayUi) {
        const picked = devOverlayState.hitTest(
          result.tap.screenX,
          result.tap.screenY,
          camera,
          { minTapSizeCssPx: MIN_TAP_SIZE_CSS_PX },
        );
        devOverlayState.select(picked);
        devOverlayUi.sync();
        return;
      }

      if (result.tap && isGameplayTapAllowed()) {
        const nowMs = performance.now();
        const outcome = game.handleTap(
          result.tap.screenX,
          result.tap.screenY,
          camera,
          { minTapSizeCssPx: MIN_TAP_SIZE_CSS_PX },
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
      camera.tickAnimation(nowMs);
      hud.tick(nowMs);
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
