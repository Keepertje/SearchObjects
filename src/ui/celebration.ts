import { shareGameResult } from "../engine/share.ts";

export interface CelebrationElements {
  confettiLayer: HTMLElement;
  shareFeedback: HTMLElement;
}

export interface CelebrationController {
  syncBurst(completionOpen: boolean, isComplete: boolean): void;
  clearFeedback(): void;
  shareResult(sceneTitle: string, totalTargets: number): Promise<void>;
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

export function createCelebrationController(
  elements: CelebrationElements,
): CelebrationController {
  let completionBurstActive = false;
  let shareFeedbackTimer: number | null = null;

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
      piece.style.backgroundColor =
        CONFETTI_COLORS[i % CONFETTI_COLORS.length]!;
      piece.style.animationDelay = `${delayMs}ms`;
      piece.style.animationDuration = `${durationMs}ms`;
      piece.style.setProperty("--confetti-drift", `${driftPx}px`);
      elements.confettiLayer.appendChild(piece);
    }
  }

  function setFeedback(message: string): void {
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

  function syncBurst(completionOpen: boolean, isComplete: boolean): void {
    if (completionOpen && !completionBurstActive) {
      completionBurstActive = true;
      launchConfetti();
    } else if (!isComplete) {
      completionBurstActive = false;
      elements.confettiLayer.replaceChildren();
    }
  }

  function clearFeedback(): void {
    setFeedback("");
  }

  async function shareResult(
    sceneTitle: string,
    totalTargets: number,
  ): Promise<void> {
    const shareUrl =
      window.location.protocol === "http:" ||
      window.location.protocol === "https:"
        ? window.location.href
        : SHARE_SITE_URL;

    const outcome = await shareGameResult(
      {
        title: `Louise & Thelma — ${sceneTitle}`,
        text: `I found all ${totalTargets} Targets with Louise & Thelma in ${sceneTitle}!`,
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
      setFeedback("Shared!");
    } else if (outcome.status === "copied") {
      setFeedback("Link copied to clipboard!");
    } else if (outcome.status === "unavailable") {
      setFeedback("Copy the page URL to share!");
    }
  }

  return {
    syncBurst,
    clearFeedback,
    shareResult,
  };
}
