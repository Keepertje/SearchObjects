import type { TargetPlacement } from "./sceneSchema.ts";

export interface HintSpotlight {
  targetId: string;
  centerX: number; // Scene px center X (slightly off-center from Target)
  centerY: number; // Scene px center Y (slightly off-center from Target)
  radiusPx: number; // Scene px radius (diameter ~2.5x Target width)
  startedAtMs: number;
  expiresAtMs: number;
}

export interface HintCooldownState {
  available: boolean;
  remainingMs: number;
  totalCooldownMs: number;
}

export type HintResult =
  | {
      status: "activated";
      spotlight: HintSpotlight;
    }
  | {
      status: "cooldown";
      remainingMs: number;
    }
  | {
      status: "no-targets";
    };

export interface HintControllerConfig {
  sceneWidth: number;
  sceneHeight: number;
  cooldownMs?: number;
  durationMs?: number;
  random?: () => number;
}

export interface HintController {
  getCooldown(nowMs: number): HintCooldownState;
  getActive(
    nowMs: number,
    isTargetFound: (targetId: string) => boolean,
  ): HintSpotlight | null;
  request(
    unfoundTargets: readonly TargetPlacement[],
    nowMs: number,
  ): HintResult;
  clearForTarget(targetId: string): void;
  reset(): void;
}

const DEFAULT_HINT_COOLDOWN_MS = 15_000;
const DEFAULT_HINT_DURATION_MS = 4_000;

export function createHintController(
  config: HintControllerConfig,
): HintController {
  const { sceneWidth, sceneHeight } = config;
  const cooldownMs = config.cooldownMs ?? DEFAULT_HINT_COOLDOWN_MS;
  const durationMs = config.durationMs ?? DEFAULT_HINT_DURATION_MS;
  const rng = config.random ?? (() => Math.random());

  let lastHintAtMs: number | null = null;
  let activeSpotlight: HintSpotlight | null = null;

  function getCooldown(nowMs: number): HintCooldownState {
    if (lastHintAtMs === null) {
      return {
        available: true,
        remainingMs: 0,
        totalCooldownMs: cooldownMs,
      };
    }
    const elapsed = Math.max(0, nowMs - lastHintAtMs);
    const remainingMs = Math.max(0, cooldownMs - elapsed);
    return {
      available: remainingMs === 0,
      remainingMs,
      totalCooldownMs: cooldownMs,
    };
  }

  function getActive(
    nowMs: number,
    isTargetFound: (targetId: string) => boolean,
  ): HintSpotlight | null {
    if (!activeSpotlight) return null;
    if (
      nowMs >= activeSpotlight.expiresAtMs ||
      isTargetFound(activeSpotlight.targetId)
    ) {
      activeSpotlight = null;
      return null;
    }
    return activeSpotlight;
  }

  function request(
    unfoundTargets: readonly TargetPlacement[],
    nowMs: number,
  ): HintResult {
    if (unfoundTargets.length === 0) {
      return { status: "no-targets" };
    }

    const cooldown = getCooldown(nowMs);
    if (!cooldown.available) {
      return { status: "cooldown", remainingMs: cooldown.remainingMs };
    }

    const index = Math.min(
      unfoundTargets.length - 1,
      Math.max(0, Math.floor(rng() * unfoundTargets.length)),
    );
    const target = unfoundTargets[index]!;

    const targetCenterX = target.x * sceneWidth;
    const targetCenterY = target.y * sceneHeight;
    const targetWidthPx = target.width * sceneWidth;

    // Loose ring (~2.5x Target width diameter => 1.25x radius)
    const radiusPx = targetWidthPx * 1.25;
    // Slightly off-center (35%-60% of Target width away), keeping Target inside the ring
    const angle = rng() * Math.PI * 2;
    const offsetDist = (0.35 + rng() * 0.25) * targetWidthPx;
    const centerX = Math.max(
      0,
      Math.min(sceneWidth, targetCenterX + Math.cos(angle) * offsetDist),
    );
    const centerY = Math.max(
      0,
      Math.min(sceneHeight, targetCenterY + Math.sin(angle) * offsetDist),
    );

    const spotlight: HintSpotlight = {
      targetId: target.id,
      centerX,
      centerY,
      radiusPx,
      startedAtMs: nowMs,
      expiresAtMs: nowMs + durationMs,
    };

    lastHintAtMs = nowMs;
    activeSpotlight = spotlight;

    return { status: "activated", spotlight };
  }

  function clearForTarget(targetId: string): void {
    if (activeSpotlight && activeSpotlight.targetId === targetId) {
      activeSpotlight = null;
    }
  }

  function reset(): void {
    activeSpotlight = null;
    lastHintAtMs = null;
  }

  return {
    getCooldown,
    getActive,
    request,
    clearForTarget,
    reset,
  };
}
