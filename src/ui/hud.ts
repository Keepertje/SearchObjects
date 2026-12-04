import type { GameEngine, TraySlotState } from "../engine/gameEngine.ts";
import { resolveAssetUrl } from "../loader/sceneLoader.ts";
import { createCelebrationController } from "./celebration.ts";

export interface HudElements {
  topBar: HTMLElement;
  progressCounter: HTMLElement;
  hintButton: HTMLButtonElement;
  resetButton: HTMLButtonElement;
  targetTray: HTMLElement;
  targetTrayList: HTMLElement;
  targetTrayEmpty: HTMLElement;
  admireBanner: HTMLElement;
  exitAdmireButton: HTMLButtonElement;
  welcomeOverlay: HTMLElement;
  welcomeImage: HTMLImageElement;
  welcomePlayButton: HTMLButtonElement;
  completionOverlay: HTMLElement;
  completionImage: HTMLImageElement;
  completionSummary: HTMLElement;
  confettiLayer: HTMLElement;
  playAgainButton: HTMLButtonElement;
  admireSceneButton: HTMLButtonElement;
  shareButton: HTMLButtonElement;
  shareFeedback: HTMLElement;
  resetModal: HTMLElement;
  resetCancelButton: HTMLButtonElement;
  resetConfirmButton: HTMLButtonElement;
}

export interface HudCallbacks {
  onHintRequested(nowMs: number): void;
  onPlayAgain(): void;
  onAdmireModeChange(admiring: boolean): void;
}

export interface HudControllerOptions {
  elements: HudElements;
  game: GameEngine;
  baseUrl: string;
  sceneTitle: string;
  sceneId: string;
  callbacks: HudCallbacks;
}

export interface HudController {
  show(): void;
  sync(nowMs?: number): void;
  tick(nowMs: number): void;
  getInsets(): { topInset: number; bottomInset: number };
}

interface SlotDomRefs {
  root: HTMLDivElement;
  badge: HTMLSpanElement;
}

function setModalOpen(el: HTMLElement, open: boolean): void {
  el.classList.toggle("is-hidden", !open);
  el.setAttribute("aria-hidden", String(!open));
}

export function createHudController(
  options: HudControllerOptions,
): HudController {
  const { elements, game, baseUrl, sceneTitle, sceneId, callbacks } = options;
  const slotRefs = new Map<string, SlotDomRefs>();
  const celebration = createCelebrationController({
    confettiLayer: elements.confettiLayer,
    shareFeedback: elements.shareFeedback,
  });

  let hasActiveCheckoff = false;
  let lastDisplayedCooldownSec = 0;

  // Set duo illustration for Welcome card and Completion celebration
  const duoUrl = resolveAssetUrl(
    baseUrl,
    `scenes/${sceneId}/celebration-duo.webp`,
  );
  elements.welcomeImage.src = duoUrl;
  elements.completionImage.src = duoUrl;

  // Build Target Tray DOM once in pinned-first order; subsequent syncs toggle classes & badge text
  elements.targetTrayList.replaceChildren();
  const initialSlots = game.getTraySlots();
  for (const slot of initialSlots) {
    const root = document.createElement("div");
    root.className = "tray-slot";
    if (slot.pinned) {
      root.classList.add("is-pinned");
    }
    root.dataset["trayEntryId"] = slot.id;

    const thumbWrap = document.createElement("div");
    thumbWrap.className = "tray-slot-thumb-wrap";

    const img = document.createElement("img");
    img.className = "tray-slot-thumb";
    img.src = resolveAssetUrl(baseUrl, slot.thumbnail);
    img.alt = slot.label;
    img.draggable = false;
    thumbWrap.appendChild(img);

    const badge = document.createElement("span");
    badge.className = "tray-slot-badge";
    thumbWrap.appendChild(badge);

    const label = document.createElement("span");
    label.className = "tray-slot-label";
    label.textContent = slot.label;

    const check = document.createElement("div");
    check.className = "tray-slot-check";
    check.setAttribute("aria-hidden", "true");
    check.textContent = "✓";

    root.appendChild(thumbWrap);
    root.appendChild(label);
    root.appendChild(check);
    elements.targetTrayList.appendChild(root);

    slotRefs.set(slot.id, { root, badge });
  }

  function applySlotState(slot: TraySlotState): void {
    const refs = slotRefs.get(slot.id);
    if (!refs) return;

    refs.root.classList.toggle(
      "is-checking-off",
      slot.status === "checking-off",
    );
    refs.root.classList.toggle("is-collapsed", slot.status === "collapsed");
    refs.root.setAttribute("aria-hidden", String(slot.status === "collapsed"));

    if (slot.showBadge) {
      refs.badge.textContent = String(slot.remainingCount);
      refs.badge.classList.remove("hidden");
    } else {
      refs.badge.classList.add("hidden");
    }
  }

  function getDisplayedCooldownSec(nowMs?: number): number {
    const progress = game.getProgress();
    if (progress.isComplete || game.isAdmireMode()) return 0;
    const cooldown = game.getHintCooldown(nowMs);
    return cooldown.available ? 0 : Math.ceil(cooldown.remainingMs / 1000);
  }

  function syncHintButton(nowMs?: number): void {
    const progress = game.getProgress();
    const admiring = game.isAdmireMode();
    elements.hintButton.classList.toggle(
      "hidden",
      progress.isComplete || admiring,
    );

    if (progress.isComplete || admiring) {
      elements.hintButton.disabled = true;
      lastDisplayedCooldownSec = 0;
      return;
    }

    const seconds = getDisplayedCooldownSec(nowMs);
    lastDisplayedCooldownSec = seconds;
    if (seconds === 0) {
      elements.hintButton.disabled = false;
      elements.hintButton.textContent = "Hint";
      elements.hintButton.setAttribute("aria-label", "Use a free Hint");
    } else {
      elements.hintButton.disabled = true;
      elements.hintButton.textContent = `Hint · ${seconds}s`;
      elements.hintButton.setAttribute(
        "aria-label",
        `Hint ready in ${seconds} seconds`,
      );
    }
  }

  function syncOverlays(): void {
    setModalOpen(elements.resetModal, game.isResetPending());
    setModalOpen(elements.welcomeOverlay, game.isWelcomeVisible());
    const completionOpen = game.isCompletionOverlayVisible();
    setModalOpen(elements.completionOverlay, completionOpen);

    celebration.syncBurst(completionOpen, game.getProgress().isComplete);

    const admiring = game.isAdmireMode();
    elements.admireBanner.classList.toggle("hidden", !admiring);
    elements.targetTray.classList.toggle("is-admiring", admiring);
  }

  function sync(nowMs?: number): void {
    const progress = game.getProgress();
    elements.progressCounter.textContent = `${progress.found} / ${progress.total}`;
    elements.completionSummary.textContent = `You found all ${progress.total} Targets in ${sceneTitle} — Louise & Thelma are celebrating!`;

    const slots = game.getTraySlots(nowMs);
    let anyVisible = false;
    let anyCheckingOff = false;
    for (const slot of slots) {
      applySlotState(slot);
      if (slot.status !== "collapsed") {
        anyVisible = true;
      }
      if (slot.status === "checking-off") {
        anyCheckingOff = true;
      }
    }
    hasActiveCheckoff = anyCheckingOff;

    elements.targetTrayEmpty.classList.toggle("hidden", anyVisible);
    elements.targetTrayList.classList.toggle("hidden", !anyVisible);

    syncHintButton(nowMs);
    syncOverlays();
  }

  function tick(nowMs: number): void {
    const cooldownSec = getDisplayedCooldownSec(nowMs);
    if (hasActiveCheckoff || cooldownSec !== lastDisplayedCooldownSec) {
      sync(nowMs);
    }
  }

  function dismissWelcome(): void {
    if (!game.isWelcomeVisible()) return;
    game.dismissWelcome();
    sync();
  }

  function cancelReset(): void {
    game.cancelReset();
    sync();
  }

  // Translate vertical mouse-wheel scrolling over the Target Tray into horizontal scroll on desktop
  elements.targetTrayList.addEventListener(
    "wheel",
    (event) => {
      if (
        Math.abs(event.deltaY) > Math.abs(event.deltaX) &&
        elements.targetTrayList.scrollWidth >
          elements.targetTrayList.clientWidth
      ) {
        event.preventDefault();
        elements.targetTrayList.scrollLeft += event.deltaY;
      }
    },
    { passive: false },
  );

  // Welcome card: tap Play or anywhere on the welcome overlay to dismiss
  elements.welcomePlayButton.addEventListener("click", (event) => {
    event.stopPropagation();
    dismissWelcome();
  });

  elements.welcomeOverlay.addEventListener("click", () => {
    dismissWelcome();
  });

  // Hint button
  elements.hintButton.addEventListener("click", () => {
    callbacks.onHintRequested(performance.now());
  });

  // Completion celebration actions
  elements.playAgainButton.addEventListener("click", () => {
    celebration.clearFeedback();
    game.playAgain();
    callbacks.onPlayAgain();
    sync(performance.now());
  });

  elements.admireSceneButton.addEventListener("click", () => {
    if (game.enterAdmireMode()) {
      sync(performance.now());
      callbacks.onAdmireModeChange(true);
    }
  });

  elements.exitAdmireButton.addEventListener("click", () => {
    game.exitAdmireMode();
    sync(performance.now());
    callbacks.onAdmireModeChange(false);
  });

  elements.shareButton.addEventListener("click", () => {
    void celebration.shareResult(sceneTitle, game.getProgress().total);
  });

  // Confirmed Reset wiring
  elements.resetButton.addEventListener("click", () => {
    game.requestReset();
    sync();
    elements.resetCancelButton.focus();
  });

  elements.resetCancelButton.addEventListener("click", cancelReset);

  elements.resetConfirmButton.addEventListener("click", () => {
    const wasAdmiring = game.isAdmireMode();
    if (game.confirmReset()) {
      celebration.clearFeedback();
      sync();
      if (wasAdmiring) {
        callbacks.onAdmireModeChange(false);
      }
    }
  });

  elements.resetModal.addEventListener("click", (event) => {
    if (event.target === elements.resetModal) {
      cancelReset();
    }
  });

  window.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (game.isResetPending()) {
      cancelReset();
    } else if (game.isWelcomeVisible()) {
      dismissWelcome();
    }
  });

  function show(): void {
    elements.topBar.classList.remove("hidden");
    elements.targetTray.classList.remove("hidden");
    sync();
  }

  function getInsets(): { topInset: number; bottomInset: number } {
    const topRect = elements.topBar.getBoundingClientRect();
    const bottomInset = game.isAdmireMode()
      ? 0
      : elements.targetTray.getBoundingClientRect().height;
    return {
      topInset: topRect.height,
      bottomInset,
    };
  }

  sync();

  return {
    show,
    sync,
    tick,
    getInsets,
  };
}
