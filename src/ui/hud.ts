import type { GameEngine, TraySlotState } from "../engine/gameEngine.ts";
import { resolveAssetUrl } from "../loader/sceneLoader.ts";

export interface HudElements {
  topBar: HTMLElement;
  progressCounter: HTMLElement;
  resetButton: HTMLButtonElement;
  targetTray: HTMLElement;
  targetTrayList: HTMLElement;
  targetTrayEmpty: HTMLElement;
  resetModal: HTMLElement;
  resetCancelButton: HTMLButtonElement;
  resetConfirmButton: HTMLButtonElement;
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

export function createHudController(
  elements: HudElements,
  game: GameEngine,
  baseUrl: string,
): HudController {
  const slotRefs = new Map<string, SlotDomRefs>();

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

  function syncModal(): void {
    const open = game.isResetPending();
    elements.resetModal.classList.toggle("is-hidden", !open);
    elements.resetModal.setAttribute("aria-hidden", String(!open));
  }

  function sync(nowMs?: number): void {
    const progress = game.getProgress();
    elements.progressCounter.textContent = `${progress.found} / ${progress.total}`;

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
    syncModal();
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

  // Confirmed Reset wiring
  elements.resetButton.addEventListener("click", () => {
    game.requestReset();
    sync();
    elements.resetCancelButton.focus();
  });

  elements.resetCancelButton.addEventListener("click", cancelReset);

  elements.resetConfirmButton.addEventListener("click", () => {
    if (game.confirmReset()) {
      sync();
    }
  });

  elements.resetModal.addEventListener("click", (event) => {
    if (event.target === elements.resetModal) {
      cancelReset();
    }
  });

  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && game.isResetPending()) {
      cancelReset();
    }
  });

  function show(): void {
    elements.topBar.classList.remove("hidden");
    elements.targetTray.classList.remove("hidden");
  }

  function getInsets(): { topInset: number; bottomInset: number } {
    const topRect = elements.topBar.getBoundingClientRect();
    const trayRect = elements.targetTray.getBoundingClientRect();
    return {
      topInset: topRect.height,
      bottomInset: trayRect.height,
    };
  }

  sync();

  return {
    show,
    sync,
    getInsets,
  };
}
