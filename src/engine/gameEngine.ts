import {
  type CameraEngine,
  type HitTestOptions,
  type Point2D,
  hitTestTargets,
} from "./camera.ts";
import type {
  SceneDefinition,
  TargetPlacement,
  TrayEntry,
  TrayEntryKind,
} from "./sceneSchema.ts";

export interface ProgressState {
  found: number;
  total: number;
  isComplete: boolean;
}

export type TraySlotStatus = "remaining" | "checking-off" | "collapsed";

export interface TraySlotState {
  id: string;
  label: string;
  thumbnail: string;
  kind: TrayEntryKind;
  pinned: boolean;
  totalCount: number;
  remainingCount: number;
  showBadge: boolean;
  status: TraySlotStatus;
}

export interface TargetRenderState {
  visible: boolean;
  opacity: number;
  scale: number;
  removingProgress: number | null;
}

export type DiscoverResult =
  | {
      status: "found";
      target: TargetPlacement;
      progress: ProgressState;
      traySlotCompleted: boolean;
    }
  | {
      status: "ignored";
    };

export type TapOutcome =
  | {
      kind: "hit";
      target: TargetPlacement;
      progress: ProgressState;
      traySlotCompleted: boolean;
    }
  | {
      kind: "miss";
      scenePoint: Point2D;
    };

export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function getProgressStorageKey(sceneId: string): string {
  return `search-objects:progress:${sceneId}`;
}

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

export interface GameEngineConfig {
  scene: SceneDefinition;
  storage?: StorageAdapter;
  now?: () => number;
  random?: () => number;
  targetRemoveDurationMs?: number;
  trayCheckoffDurationMs?: number;
  hintCooldownMs?: number;
  hintDurationMs?: number;
}

export interface GameEngine {
  readonly resumedFromStorage: boolean;
  getProgress(): ProgressState;
  isTargetFound(targetId: string): boolean;
  getTargetRenderState(targetId: string, nowMs?: number): TargetRenderState;
  getTraySlots(nowMs?: number): TraySlotState[];
  discoverTarget(targetId: string, nowMs?: number): DiscoverResult;
  handleTap(
    tapScreenX: number,
    tapScreenY: number,
    camera: Pick<
      CameraEngine,
      "state" | "sceneWidth" | "sceneHeight" | "sceneToScreen" | "screenToScene"
    >,
    options?: Partial<HitTestOptions>,
    nowMs?: number,
  ): TapOutcome;
  isResetPending(): boolean;
  requestReset(): void;
  cancelReset(): void;
  confirmReset(): boolean;
  isWelcomeVisible(): boolean;
  dismissWelcome(): void;
  requestHint(nowMs?: number): HintResult;
  getActiveHint(nowMs?: number): HintSpotlight | null;
  getHintCooldown(nowMs?: number): HintCooldownState;
  isCompletionOverlayVisible(): boolean;
  isAdmireMode(): boolean;
  enterAdmireMode(): boolean;
  exitAdmireMode(): void;
  playAgain(): void;
}

const DEFAULT_TARGET_REMOVE_DURATION_MS = 350;
const DEFAULT_TRAY_CHECKOFF_DURATION_MS = 600;
const DEFAULT_HINT_COOLDOWN_MS = 15_000;
const DEFAULT_HINT_DURATION_MS = 4_000;

function readSavedTargetIds(
  storage: StorageAdapter | undefined,
  storageKey: string,
  validTargetIds: ReadonlySet<string>,
): string[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(storageKey);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !Array.isArray((parsed as { foundTargetIds?: unknown }).foundTargetIds)
    ) {
      return [];
    }
    const ids = (parsed as { foundTargetIds: unknown[] }).foundTargetIds;
    const valid: string[] = [];
    const seen = new Set<string>();
    for (const id of ids) {
      if (typeof id === "string" && validTargetIds.has(id) && !seen.has(id)) {
        seen.add(id);
        valid.push(id);
      }
    }
    return valid;
  } catch {
    return [];
  }
}

function writeSavedTargetIds(
  storage: StorageAdapter | undefined,
  storageKey: string,
  foundIds: ReadonlySet<string>,
): void {
  if (!storage) return;
  try {
    storage.setItem(
      storageKey,
      JSON.stringify({ foundTargetIds: Array.from(foundIds) }),
    );
  } catch {
    // Ignore storage write errors (e.g. private browsing quota restrictions)
  }
}

export function createGameEngine(config: GameEngineConfig): GameEngine {
  const { scene, storage } = config;
  const clock = config.now ?? (() => Date.now());
  const rng = config.random ?? (() => Math.random());
  const storageKey = getProgressStorageKey(scene.id);
  const targetRemoveDurationMs =
    config.targetRemoveDurationMs ?? DEFAULT_TARGET_REMOVE_DURATION_MS;
  const trayCheckoffDurationMs =
    config.trayCheckoffDurationMs ?? DEFAULT_TRAY_CHECKOFF_DURATION_MS;
  const hintCooldownMs = config.hintCooldownMs ?? DEFAULT_HINT_COOLDOWN_MS;
  const hintDurationMs = config.hintDurationMs ?? DEFAULT_HINT_DURATION_MS;

  const targetById = new Map<string, TargetPlacement>(
    scene.targets.map((target) => [target.id, target]),
  );
  const validTargetIds = new Set<string>(targetById.keys());
  const orderedTrayEntries: TrayEntry[] = [
    ...scene.trayEntries.filter((entry) => entry.pinned),
    ...scene.trayEntries.filter((entry) => !entry.pinned),
  ];

  const restoredIds = readSavedTargetIds(storage, storageKey, validTargetIds);
  const resumedFromStorage = restoredIds.length > 0;
  const foundIds = new Set<string>(restoredIds);
  const foundAtMs = new Map<string, number>();
  const trayCompletedAtMs = new Map<string, number>();
  let resetPending = false;
  let welcomeVisible = !resumedFromStorage;
  let admireMode = false;
  let lastHintAtMs: number | null = null;
  let activeSpotlight: HintSpotlight | null = null;

  function getProgress(): ProgressState {
    const found = foundIds.size;
    const total = scene.targets.length;
    return {
      found,
      total,
      isComplete: total > 0 && found >= total,
    };
  }

  function isTargetFound(targetId: string): boolean {
    return foundIds.has(targetId);
  }

  function getTargetRenderState(
    targetId: string,
    nowMs = clock(),
  ): TargetRenderState {
    if (admireMode || !foundIds.has(targetId)) {
      return { visible: true, opacity: 1, scale: 1, removingProgress: null };
    }

    const discoveredAt = foundAtMs.get(targetId);
    if (discoveredAt === undefined || targetRemoveDurationMs <= 0) {
      return { visible: false, opacity: 0, scale: 0, removingProgress: null };
    }

    const elapsed = Math.max(0, nowMs - discoveredAt);
    if (elapsed >= targetRemoveDurationMs) {
      return { visible: false, opacity: 0, scale: 0, removingProgress: null };
    }

    const p = elapsed / targetRemoveDurationMs;
    const scale =
      p <= 0.3
        ? 1 + 0.18 * (p / 0.3)
        : 1.18 - 0.53 * ((p - 0.3) / 0.7);
    const opacity =
      p <= 0.25 ? 1 : Math.max(0, 1 - Math.pow((p - 0.25) / 0.75, 1.4));

    return {
      visible: true,
      opacity,
      scale,
      removingProgress: p,
    };
  }

  function remainingCountForTray(trayEntryId: string): number {
    let remaining = 0;
    for (const target of scene.targets) {
      if (target.trayEntryId === trayEntryId && !foundIds.has(target.id)) {
        remaining += 1;
      }
    }
    return remaining;
  }

  function getTraySlots(nowMs = clock()): TraySlotState[] {
    return orderedTrayEntries.map((entry) => {
      const remainingCount = remainingCountForTray(entry.id);
      let status: TraySlotStatus = "remaining";

      if (remainingCount === 0) {
        const completedAt = trayCompletedAtMs.get(entry.id);
        if (
          completedAt !== undefined &&
          nowMs - completedAt < trayCheckoffDurationMs
        ) {
          status = "checking-off";
        } else {
          status = "collapsed";
        }
      }

      return {
        id: entry.id,
        label: entry.label,
        thumbnail: entry.thumbnail,
        kind: entry.kind,
        pinned: entry.pinned,
        totalCount: entry.count,
        remainingCount,
        showBadge: entry.count > 1 && remainingCount > 0,
        status,
      };
    });
  }

  function discoverTarget(targetId: string, nowMs = clock()): DiscoverResult {
    const target = targetById.get(targetId);
    if (!target || foundIds.has(targetId)) {
      return { status: "ignored" };
    }

    foundIds.add(targetId);
    foundAtMs.set(targetId, nowMs);
    if (activeSpotlight && activeSpotlight.targetId === targetId) {
      activeSpotlight = null;
    }
    const traySlotCompleted = remainingCountForTray(target.trayEntryId) === 0;
    if (traySlotCompleted) {
      trayCompletedAtMs.set(target.trayEntryId, nowMs);
    }
    writeSavedTargetIds(storage, storageKey, foundIds);

    return {
      status: "found",
      target,
      progress: getProgress(),
      traySlotCompleted,
    };
  }

  function handleTap(
    tapScreenX: number,
    tapScreenY: number,
    camera: Pick<
      CameraEngine,
      "state" | "sceneWidth" | "sceneHeight" | "sceneToScreen" | "screenToScene"
    >,
    options?: Partial<HitTestOptions>,
    nowMs = clock(),
  ): TapOutcome {
    const unfound = scene.targets.filter((target) => !foundIds.has(target.id));
    const hit = hitTestTargets(tapScreenX, tapScreenY, unfound, camera, options);
    if (!hit) {
      return {
        kind: "miss",
        scenePoint: camera.screenToScene(tapScreenX, tapScreenY),
      };
    }

    const result = discoverTarget(hit.id, nowMs);
    if (result.status !== "found") {
      return {
        kind: "miss",
        scenePoint: camera.screenToScene(tapScreenX, tapScreenY),
      };
    }

    return {
      kind: "hit",
      target: result.target,
      progress: result.progress,
      traySlotCompleted: result.traySlotCompleted,
    };
  }

  function isResetPending(): boolean {
    return resetPending;
  }

  function requestReset(): void {
    resetPending = true;
  }

  function cancelReset(): void {
    resetPending = false;
  }

  function clearProgress(): void {
    resetPending = false;
    admireMode = false;
    foundIds.clear();
    foundAtMs.clear();
    trayCompletedAtMs.clear();
    activeSpotlight = null;
    lastHintAtMs = null;
    if (storage) {
      try {
        storage.removeItem(storageKey);
      } catch {
        // Ignore storage removal errors
      }
    }
  }

  function confirmReset(): boolean {
    if (!resetPending) return false;
    clearProgress();
    return true;
  }

  function isCompletionOverlayVisible(): boolean {
    return getProgress().isComplete && !admireMode;
  }

  function isAdmireMode(): boolean {
    return admireMode;
  }

  function enterAdmireMode(): boolean {
    if (!getProgress().isComplete) return false;
    admireMode = true;
    return true;
  }

  function exitAdmireMode(): void {
    admireMode = false;
  }

  function playAgain(): void {
    welcomeVisible = false;
    clearProgress();
  }

  function isWelcomeVisible(): boolean {
    return welcomeVisible;
  }

  function dismissWelcome(): void {
    welcomeVisible = false;
  }

  function getHintCooldown(nowMs = clock()): HintCooldownState {
    if (lastHintAtMs === null) {
      return {
        available: true,
        remainingMs: 0,
        totalCooldownMs: hintCooldownMs,
      };
    }
    const elapsed = Math.max(0, nowMs - lastHintAtMs);
    const remainingMs = Math.max(0, hintCooldownMs - elapsed);
    return {
      available: remainingMs === 0,
      remainingMs,
      totalCooldownMs: hintCooldownMs,
    };
  }

  function getActiveHint(nowMs = clock()): HintSpotlight | null {
    if (!activeSpotlight) return null;
    if (nowMs >= activeSpotlight.expiresAtMs || foundIds.has(activeSpotlight.targetId)) {
      activeSpotlight = null;
      return null;
    }
    return activeSpotlight;
  }

  function requestHint(nowMs = clock()): HintResult {
    const unfound = scene.targets.filter((target) => !foundIds.has(target.id));
    if (unfound.length === 0) {
      return { status: "no-targets" };
    }

    const cooldown = getHintCooldown(nowMs);
    if (!cooldown.available) {
      return { status: "cooldown", remainingMs: cooldown.remainingMs };
    }

    const index = Math.min(
      unfound.length - 1,
      Math.max(0, Math.floor(rng() * unfound.length)),
    );
    const target = unfound[index]!;

    const targetCenterX = target.x * scene.width;
    const targetCenterY = target.y * scene.height;
    const targetWidthPx = target.width * scene.width;

    // Loose ring (~2.5x Target width diameter => 1.25x radius)
    const radiusPx = targetWidthPx * 1.25;
    // Slightly off-center (35%-60% of Target width away), keeping Target inside the ring
    const angle = rng() * Math.PI * 2;
    const offsetDist = (0.35 + rng() * 0.25) * targetWidthPx;
    const centerX = Math.max(
      0,
      Math.min(scene.width, targetCenterX + Math.cos(angle) * offsetDist),
    );
    const centerY = Math.max(
      0,
      Math.min(scene.height, targetCenterY + Math.sin(angle) * offsetDist),
    );

    const spotlight: HintSpotlight = {
      targetId: target.id,
      centerX,
      centerY,
      radiusPx,
      startedAtMs: nowMs,
      expiresAtMs: nowMs + hintDurationMs,
    };

    lastHintAtMs = nowMs;
    activeSpotlight = spotlight;

    return { status: "activated", spotlight };
  }

  return {
    resumedFromStorage,
    getProgress,
    isTargetFound,
    getTargetRenderState,
    getTraySlots,
    discoverTarget,
    handleTap,
    isResetPending,
    requestReset,
    cancelReset,
    confirmReset,
    isWelcomeVisible,
    dismissWelcome,
    requestHint,
    getActiveHint,
    getHintCooldown,
    isCompletionOverlayVisible,
    isAdmireMode,
    enterAdmireMode,
    exitAdmireMode,
    playAgain,
  };
}
