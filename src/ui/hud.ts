import type { GameEngine, TraySlotState } from "../engine/gameEngine.ts";
import { shareGameResult } from "../engine/share.ts";
import { resolveAssetUrl } from "../loader/sceneLoader.ts";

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

export interface HudController {
  show(): void;
  sync(nowMs?: number): void;
  getInsets(): { topInset: number; bottomInset: number };
}

interface SlotDomRefs {
  root: HTMLDivElement;
  badge: HTMLSpanElement;
}

const CONFETTI_COLORS = [
  "#d96b38",
  "#f5b942",
  "#2f8f5b",
  "#e88a45",
  "#fff7d6",
  "#d65d6a",
];

const SHARE_SITE_URL = "https://keepertje.github.io/SearchObjects/";

export function createHudController(
  elements: HudElements,
  game: GameEngine,
  baseUrl: string,
  sceneTitle: string,
  sceneId: string,
  callbacks: HudCallbacks,
): HudController {
  const slotRefs = new Map<string, SlotDomRefs>();
  let completionBurstActive = false;
  let shareFeedbackTimer: number | null = null;

  // Set duo illustration for Welcome card and Completion celebration
  const duoUrl = resolveAssetUrl(baseUrl, `scenes/${sceneId}/celebration-duo.webp`);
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

    refs.root.classList.toggle("is-checking-off", slot.status === "checking-off");
    refs.root.classList.toggle("is-collapsed", slot.status === "collapsed");
    refs.root.setAttribute("aria-hidden", String(slot.status === "collapsed"));

    if (slot.showBadge) {
      refs.badge.textContent = String(slot.remainingCount);
      refs.badge.classList.remove("hidden");
    } else {
      refs.badge.classList.add("hidden");
    }
  }

  function launchConfetti(): void {
    elements.confettiLayer.replaceChildren();
    const count = 36;
    for (let i = 0; i < count; i++) {
      const piece = document.createElement("span");
      piece.className = "confetti-piece";
      const leftPct = (i * 29 + 7) % 100;
      const delayMs = (i % 9) * 110;
      const durationMs = 2300 + (i % 5) * 320;
      const driftPx = ((i % 7) - 3) * 28;
      piece.style.left = `${leftPct}%`;
      piece.style.backgroundColor = CONFETTI_COLORS[i % CONFETTI_COLORS.length]!;
      piece.style.animationDelay = `${delayMs}ms`;
      piece.style.animationDuration = `${durationMs}ms`;
      piece.style.setProperty("--confetti-drift", `${driftPx}px`);
      elements.confettiLayer.appendChild(piece);
    }
  }

  function setShareFeedback(message: string): void {
    elements.shareFeedback.textContent = message;
    if (shareFeedbackTimer !== null) {
      window.clearTimeout(shareFeedbackTimer);
      shareFeedbackTimer = null;
    }
    if (message) {
      shareFeedbackTimer = window.setTimeout(() => {
        elements.shareFeedback.textContent = "";
        shareFeedbackTimer = null;
      }, 2800);
    }
  }

  function syncHintButton(nowMs?: number): void {
    const progress = game.getProgress();
    const admiring = game.isAdmireMode();
    elements.hintButton.classList.toggle("hidden", progress.isComplete || admiring);

    if (progress.isComplete || admiring) {
      elements.hintButton.disabled = true;
      return;
    }

    const cooldown = game.getHintCooldown(nowMs);
    if (cooldown.available) {
      elements.hintButton.disabled = false;
      elements.hintButton.textContent = "Hint";
      elements.hintButton.setAttribute("aria-label", "Use a free Hint");
    } else {
      const seconds = Math.ceil(cooldown.remainingMs / 1000);
      elements.hintButton.disabled = true;
      elements.hintButton.textContent = `Hint · ${seconds}s`;
      elements.hintButton.setAttribute(
        "aria-label",
        `Hint ready in ${seconds} seconds`,
      );
    }
  }

  function syncOverlays(): void {
    const resetOpen = game.isResetPending();
    elements.resetModal.classList.toggle("is-hidden", !resetOpen);
    elements.resetModal.setAttribute("aria-hidden", String(!resetOpen));

    const welcomeOpen = game.isWelcomeVisible();
    elements.welcomeOverlay.classList.toggle("is-hidden", !welcomeOpen);
    elements.welcomeOverlay.setAttribute("aria-hidden", String(!welcomeOpen));

    const completionOpen = game.isCompletionOverlayVisible();
    elements.completionOverlay.classList.toggle("is-hidden", !completionOpen);
    elements.completionOverlay.setAttribute("aria-hidden", String(!completionOpen));

    if (completionOpen && !completionBurstActive) {
      completionBurstActive = true;
      launchConfetti();
    } else if (!game.getProgress().isComplete) {
      completionBurstActive = false;
      elements.confettiLayer.replaceChildren();
    }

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
    for (const slot of slots) {
      applySlotState(slot);
      if (slot.status !== "collapsed") {
        anyVisible = true;
      }
    }

    elements.targetTrayEmpty.classList.toggle("hidden", anyVisible);
    elements.targetTrayList.classList.toggle("hidden", !anyVisible);

    syncHintButton(nowMs);
    syncOverlays();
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
        elements.targetTrayList.scrollWidth > elements.targetTrayList.clientWidth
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
    setShareFeedback("");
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

  elements.shareButton.addEventListener("click", async () => {
    const progress = game.getProgress();
    const shareUrl =
      window.location.protocol === "http:" || window.location.protocol === "https:"
        ? window.location.href
        : SHARE_SITE_URL;

    const outcome = await shareGameResult(
      {
        title: `Louise & Thelma — ${sceneTitle}`,
        text: `I found all ${progress.total} Targets with Louise & Thelma in ${sceneTitle}!`,
        url: shareUrl,
      },
      {
        share:
          typeof navigator.share === "function"
            ? (data) => navigator.share(data)
            : undefined,
        writeText:
          typeof navigator.clipboard?.writeText === "function"
            ? (text) => navigator.clipboard.writeText(text)
            : undefined,
      },
    );

    if (outcome.status === "shared") {
      setShareFeedback("Shared!");
    } else if (outcome.status === "copied") {
      setShareFeedback("Link copied to clipboard!");
    } else if (outcome.status === "unavailable") {
      setShareFeedback("Copy the page URL to share!");
    }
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
      setShareFeedback("");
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
    getInsets,
  };
}
