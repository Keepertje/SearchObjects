import { describe, expect, it } from "vitest";
import { createCameraEngine } from "./camera.ts";
import {
  type StorageAdapter,
  createGameEngine,
  getProgressStorageKey,
} from "./gameEngine.ts";
import type { SceneDefinition } from "./sceneSchema.ts";

function createMemoryStorage(): StorageAdapter & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem(key: string) {
      return data.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      data.set(key, value);
    },
    removeItem(key: string) {
      data.delete(key);
    },
  };
}

function makeTestScene(): SceneDefinition {
  return {
    id: "village-bakery",
    title: "Village Bakery & Café",
    width: 3072,
    height: 4096,
    background: "scenes/village-bakery/background.webp",
    trayEntries: [
      {
        id: "cupcake",
        label: "Cupcake",
        thumbnail: "scenes/village-bakery/thumbnails/cupcake.webp",
        pinned: false,
        kind: "hidden-object",
        count: 1,
      },
      {
        id: "louise",
        label: "Louise",
        thumbnail: "scenes/village-bakery/thumbnails/louise.webp",
        pinned: true,
        kind: "character",
        count: 3,
      },
      {
        id: "thelma",
        label: "Thelma",
        thumbnail: "scenes/village-bakery/thumbnails/thelma.webp",
        pinned: true,
        kind: "character",
        count: 3,
      },
      {
        id: "teapot",
        label: "Teapot",
        thumbnail: "scenes/village-bakery/thumbnails/teapot.webp",
        pinned: false,
        kind: "hidden-object",
        count: 1,
      },
    ],
    targets: [
      {
        id: "louise-1",
        trayEntryId: "louise",
        label: "Louise (Flour Sack)",
        sprite: "scenes/village-bakery/sprites/louise-1.webp",
        x: 0.2,
        y: 0.25,
        width: 0.06,
        height: 0.06,
        rotation: 0,
        shadowPreset: "soft",
        zIndex: 10,
      },
      {
        id: "louise-2",
        trayEntryId: "louise",
        label: "Louise (Oven)",
        sprite: "scenes/village-bakery/sprites/louise-2.webp",
        x: 0.5,
        y: 0.25,
        width: 0.06,
        height: 0.06,
        rotation: 0,
        shadowPreset: "soft",
        zIndex: 10,
      },
      {
        id: "louise-3",
        trayEntryId: "louise",
        label: "Louise (Table)",
        sprite: "scenes/village-bakery/sprites/louise-3.webp",
        x: 0.8,
        y: 0.25,
        width: 0.06,
        height: 0.06,
        rotation: 0,
        shadowPreset: "soft",
        zIndex: 10,
      },
      {
        id: "thelma-1",
        trayEntryId: "thelma",
        label: "Thelma (Counter)",
        sprite: "scenes/village-bakery/sprites/thelma-1.webp",
        x: 0.2,
        y: 0.5,
        width: 0.06,
        height: 0.06,
        rotation: 0,
        shadowPreset: "soft",
        zIndex: 10,
      },
      {
        id: "thelma-2",
        trayEntryId: "thelma",
        label: "Thelma (Window)",
        sprite: "scenes/village-bakery/sprites/thelma-2.webp",
        x: 0.5,
        y: 0.5,
        width: 0.06,
        height: 0.06,
        rotation: 0,
        shadowPreset: "soft",
        zIndex: 10,
      },
      {
        id: "thelma-3",
        trayEntryId: "thelma",
        label: "Thelma (Shelf)",
        sprite: "scenes/village-bakery/sprites/thelma-3.webp",
        x: 0.8,
        y: 0.5,
        width: 0.06,
        height: 0.06,
        rotation: 0,
        shadowPreset: "soft",
        zIndex: 10,
      },
      {
        id: "cupcake-1",
        trayEntryId: "cupcake",
        label: "Strawberry Cupcake",
        sprite: "scenes/village-bakery/sprites/cupcake.webp",
        x: 0.3,
        y: 0.75,
        width: 0.05,
        height: 0.05,
        rotation: 0,
        shadowPreset: "grounded",
        zIndex: 10,
      },
      {
        id: "teapot-1",
        trayEntryId: "teapot",
        label: "Teal Teapot",
        sprite: "scenes/village-bakery/sprites/teapot.webp",
        x: 0.7,
        y: 0.75,
        width: 0.05,
        height: 0.05,
        rotation: 0,
        shadowPreset: "grounded",
        zIndex: 10,
      },
    ],
    cutouts: [
      {
        id: "flour-sack",
        label: "Flour Sack",
        sprite: "scenes/village-bakery/cutouts/flour-sack.webp",
        x: 0.2,
        y: 0.27,
        width: 0.09,
        height: 0.06,
        zIndex: 20,
      },
    ],
  };
}

describe("createGameEngine", () => {
  it("discovers an unfound Target on tap, updates progress, and ignores taps on already-found Targets", () => {
    const scene = makeTestScene();
    let currentMs = 1000;
    const engine = createGameEngine({
      scene,
      now: () => currentMs,
    });
    const camera = createCameraEngine({
      sceneWidth: scene.width,
      sceneHeight: scene.height,
      viewportWidth: 600,
      viewportHeight: 800,
    });

    expect(engine.getProgress()).toEqual({
      found: 0,
      total: 8,
      isComplete: false,
    });

    const cupcakeScreen = camera.sceneToScreen(
      0.3 * scene.width,
      0.75 * scene.height,
    );
    const firstTap = engine.handleTap(cupcakeScreen.x, cupcakeScreen.y, camera);

    expect(firstTap.kind).toBe("hit");
    if (firstTap.kind === "hit") {
      expect(firstTap.target.id).toBe("cupcake-1");
      expect(firstTap.progress).toEqual({
        found: 1,
        total: 8,
        isComplete: false,
      });
      expect(firstTap.traySlotCompleted).toBe(true);
    }
    expect(engine.isTargetFound("cupcake-1")).toBe(true);
    expect(engine.getProgress()).toEqual({
      found: 1,
      total: 8,
      isComplete: false,
    });

    // Tapping the same spot again treats it as a miss and does not re-count
    currentMs += 100;
    const repeatTap = engine.handleTap(
      cupcakeScreen.x,
      cupcakeScreen.y,
      camera,
    );
    expect(repeatTap.kind).toBe("miss");
    expect(engine.getProgress()).toEqual({
      found: 1,
      total: 8,
      isComplete: false,
    });

    // Direct discoverTarget on an already-found or unknown Target is ignored
    expect(engine.discoverTarget("cupcake-1")).toEqual({ status: "ignored" });
    expect(engine.discoverTarget("nonexistent")).toEqual({ status: "ignored" });
  });

  it("pins Louise and Thelma first, decrements countdown badges 3 → 2 → 1, and checks off then collapses completed slots", () => {
    const scene = makeTestScene();
    let currentMs = 2000;
    const engine = createGameEngine({
      scene,
      now: () => currentMs,
      trayCheckoffDurationMs: 600,
    });

    // Even though cupcake appears first in trayEntries, pinned characters (Louise, Thelma) come first
    const initialSlots = engine.getTraySlots();
    expect(initialSlots.map((slot) => slot.id)).toEqual([
      "louise",
      "thelma",
      "cupcake",
      "teapot",
    ]);

    const initialLouise = initialSlots[0]!;
    expect(initialLouise.remainingCount).toBe(3);
    expect(initialLouise.totalCount).toBe(3);
    expect(initialLouise.showBadge).toBe(true);
    expect(initialLouise.status).toBe("remaining");

    const initialCupcake = initialSlots[2]!;
    expect(initialCupcake.remainingCount).toBe(1);
    expect(initialCupcake.showBadge).toBe(false);
    expect(initialCupcake.status).toBe("remaining");

    // Find Louise 1 -> 2 remaining
    engine.discoverTarget("louise-1");
    expect(engine.getTraySlots()[0]?.remainingCount).toBe(2);
    expect(engine.getTraySlots()[0]?.showBadge).toBe(true);
    expect(engine.getTraySlots()[0]?.status).toBe("remaining");

    // Find Louise 2 -> 1 remaining
    currentMs += 200;
    engine.discoverTarget("louise-2");
    expect(engine.getTraySlots()[0]?.remainingCount).toBe(1);
    expect(engine.getTraySlots()[0]?.showBadge).toBe(true);
    expect(engine.getTraySlots()[0]?.status).toBe("remaining");

    // Find Louise 3 -> 0 remaining, briefly checking-off before collapsing
    currentMs += 200;
    const lastLouise = engine.discoverTarget("louise-3");
    expect(lastLouise.status).toBe("found");
    if (lastLouise.status === "found") {
      expect(lastLouise.traySlotCompleted).toBe(true);
    }

    const checkingOff = engine.getTraySlots()[0]!;
    expect(checkingOff.remainingCount).toBe(0);
    expect(checkingOff.showBadge).toBe(false);
    expect(checkingOff.status).toBe("checking-off");

    // Still checking-off just before duration elapses
    currentMs += 599;
    expect(engine.getTraySlots()[0]?.status).toBe("checking-off");

    // Collapses once check-off duration completes
    currentMs += 1;
    expect(engine.getTraySlots()[0]?.status).toBe("collapsed");
  });

  it("animates a brief pop and fade-out for ~350ms on discovery before removing the Target from rendering", () => {
    const scene = makeTestScene();
    let currentMs = 5000;
    const engine = createGameEngine({
      scene,
      now: () => currentMs,
      targetRemoveDurationMs: 350,
    });

    // Unfound Target renders at full opacity and scale
    expect(engine.getTargetRenderState("cupcake-1")).toEqual({
      visible: true,
      opacity: 1,
      scale: 1,
      removingProgress: null,
    });

    engine.discoverTarget("cupcake-1");

    // Immediately on discovery: visible, starting pop/fade-out
    const atStart = engine.getTargetRenderState("cupcake-1");
    expect(atStart.visible).toBe(true);
    expect(atStart.removingProgress).toBeCloseTo(0, 5);
    expect(atStart.opacity).toBeCloseTo(1, 5);

    // Early pop phase (~70ms): briefly pops slightly larger than 1.0
    currentMs += 70;
    const duringPop = engine.getTargetRenderState("cupcake-1");
    expect(duringPop.visible).toBe(true);
    expect(duringPop.scale).toBeGreaterThan(1);
    expect(duringPop.removingProgress).toBeCloseTo(0.2, 5);

    // Late fade phase (~280ms): fading out
    currentMs += 210;
    const duringFade = engine.getTargetRenderState("cupcake-1");
    expect(duringFade.visible).toBe(true);
    expect(duringFade.opacity).toBeLessThan(0.5);
    expect(duringFade.opacity).toBeGreaterThan(0);

    // After 350ms: removed cleanly from rendering
    currentMs += 70;
    expect(engine.getTargetRenderState("cupcake-1")).toEqual({
      visible: false,
      opacity: 0,
      scale: 0,
      removingProgress: null,
    });
  });

  it("auto-saves found Target IDs keyed by Scene id and restores them cleanly on reload", () => {
    const scene = makeTestScene();
    const storage = createMemoryStorage();
    const storageKey = getProgressStorageKey(scene.id);

    const session1 = createGameEngine({ scene, storage });
    expect(session1.resumedFromStorage).toBe(false);

    session1.discoverTarget("cupcake-1");
    session1.discoverTarget("louise-1");

    expect(storage.data.has(storageKey)).toBe(true);
    expect(JSON.parse(storage.data.get(storageKey)!)).toEqual({
      foundTargetIds: ["cupcake-1", "louise-1"],
    });

    // Reload into a new engine with the same storage
    const session2 = createGameEngine({ scene, storage });
    expect(session2.resumedFromStorage).toBe(true);
    expect(session2.getProgress()).toEqual({
      found: 2,
      total: 8,
      isComplete: false,
    });
    expect(session2.isTargetFound("cupcake-1")).toBe(true);
    expect(session2.isTargetFound("louise-1")).toBe(true);

    // Restored Targets start hidden (not re-playing pop/fade-out) and completed tray slots start collapsed
    expect(session2.getTargetRenderState("cupcake-1").visible).toBe(false);
    expect(
      session2.getTraySlots().find((s) => s.id === "cupcake")?.status,
    ).toBe("collapsed");
    expect(
      session2.getTraySlots().find((s) => s.id === "louise")?.remainingCount,
    ).toBe(2);

    // Another Scene id starts fresh without colliding
    const otherScene = { ...scene, id: "sunny-garden" };
    const otherSession = createGameEngine({ scene: otherScene, storage });
    expect(otherSession.resumedFromStorage).toBe(false);
    expect(otherSession.getProgress().found).toBe(0);
  });

  it("ignores corrupted storage data and stale Target IDs on load", () => {
    const scene = makeTestScene();
    const storage = createMemoryStorage();
    const storageKey = getProgressStorageKey(scene.id);

    storage.setItem(storageKey, "{not-valid-json");
    const corruptedSession = createGameEngine({ scene, storage });
    expect(corruptedSession.resumedFromStorage).toBe(false);
    expect(corruptedSession.getProgress().found).toBe(0);

    storage.setItem(
      storageKey,
      JSON.stringify({ foundTargetIds: ["stale-id", "teapot-1", "teapot-1"] }),
    );
    const filteredSession = createGameEngine({ scene, storage });
    expect(filteredSession.resumedFromStorage).toBe(true);
    expect(filteredSession.getProgress().found).toBe(1);
    expect(filteredSession.isTargetFound("teapot-1")).toBe(true);
  });

  it("requires confirmation before resetting progress and clearing saved storage", () => {
    const scene = makeTestScene();
    const storage = createMemoryStorage();
    const storageKey = getProgressStorageKey(scene.id);
    const engine = createGameEngine({ scene, storage });

    engine.discoverTarget("cupcake-1");
    engine.discoverTarget("louise-1");
    expect(engine.getProgress().found).toBe(2);
    expect(storage.data.has(storageKey)).toBe(true);

    // confirmReset without requesting first is a no-op
    expect(engine.isResetPending()).toBe(false);
    expect(engine.confirmReset()).toBe(false);
    expect(engine.getProgress().found).toBe(2);

    // Requesting reset marks confirmation pending without clearing progress
    engine.requestReset();
    expect(engine.isResetPending()).toBe(true);
    expect(engine.getProgress().found).toBe(2);
    expect(storage.data.has(storageKey)).toBe(true);

    // Canceling reset preserves progress and storage
    engine.cancelReset();
    expect(engine.isResetPending()).toBe(false);
    expect(engine.getProgress().found).toBe(2);
    expect(storage.data.has(storageKey)).toBe(true);

    // Requesting then confirming clears progress, storage, render states, and tray slots
    engine.requestReset();
    expect(engine.confirmReset()).toBe(true);
    expect(engine.isResetPending()).toBe(false);
    expect(engine.getProgress()).toEqual({
      found: 0,
      total: 8,
      isComplete: false,
    });
    expect(engine.isTargetFound("cupcake-1")).toBe(false);
    expect(engine.getTargetRenderState("cupcake-1").visible).toBe(true);
    expect(engine.getTraySlots().find((s) => s.id === "cupcake")?.status).toBe(
      "remaining",
    );
    expect(
      engine.getTraySlots().find((s) => s.id === "louise")?.remainingCount,
    ).toBe(3);
    expect(storage.data.has(storageKey)).toBe(false);
  });

  it("shows the welcome card on first visit, allows dismissing it, and skips it when resuming saved progress", () => {
    const scene = makeTestScene();
    const storage = createMemoryStorage();

    // First-time visitor sees the welcome card
    const firstVisit = createGameEngine({ scene, storage });
    expect(firstVisit.resumedFromStorage).toBe(false);
    expect(firstVisit.isWelcomeVisible()).toBe(true);

    // Dismissing hides the welcome card
    firstVisit.dismissWelcome();
    expect(firstVisit.isWelcomeVisible()).toBe(false);

    // Save some progress
    firstVisit.discoverTarget("cupcake-1");

    // Returning visitor with saved progress skips the welcome card
    const returningVisit = createGameEngine({ scene, storage });
    expect(returningVisit.resumedFromStorage).toBe(true);
    expect(returningVisit.isWelcomeVisible()).toBe(false);
  });

  it("activates a Hint spotlight on only unfound Targets with a loose off-center ring (~2-3x Target width), ~4s duration, and ~15s cooldown", () => {
    const scene = makeTestScene();
    let currentMs = 10_000;
    // Deterministic random sequence: pick index 0.6, angle 0.25, offset 0.5
    const rolls = [0.6, 0.25, 0.5, 0.0, 0.0, 0.0];
    let rollIdx = 0;
    const engine = createGameEngine({
      scene,
      now: () => currentMs,
      random: () => rolls[rollIdx++ % rolls.length]!,
    });

    // Discover all but two Targets so we verify Hint only selects from unfound Targets
    for (const target of scene.targets) {
      if (target.id !== "cupcake-1" && target.id !== "teapot-1") {
        engine.discoverTarget(target.id);
      }
    }

    expect(engine.getHintCooldown()).toEqual({
      available: true,
      remainingMs: 0,
      totalCooldownMs: 15_000,
    });
    expect(engine.getActiveHint()).toBeNull();

    const firstHint = engine.requestHint();
    expect(firstHint.status).toBe("activated");
    if (firstHint.status !== "activated") return;

    // Must select an unfound Target (with roll 0.6 over 2 unfound -> index 1 -> teapot-1)
    expect(["cupcake-1", "teapot-1"]).toContain(firstHint.spotlight.targetId);
    expect(firstHint.spotlight.targetId).toBe("teapot-1");

    const target = scene.targets.find((t) => t.id === "teapot-1")!;
    const targetCenterX = target.x * scene.width;
    const targetCenterY = target.y * scene.height;
    const targetWidthPx = target.width * scene.width;

    // Spotlight diameter should be loose (~2-3x Target width)
    const diameterPx = firstHint.spotlight.radiusPx * 2;
    expect(diameterPx).toBeGreaterThanOrEqual(targetWidthPx * 2);
    expect(diameterPx).toBeLessThanOrEqual(targetWidthPx * 3);

    // Spotlight center should be slightly off-center, yet still contain the Target center
    const offsetDist = Math.hypot(
      firstHint.spotlight.centerX - targetCenterX,
      firstHint.spotlight.centerY - targetCenterY,
    );
    expect(offsetDist).toBeGreaterThan(0);
    expect(offsetDist).toBeLessThan(firstHint.spotlight.radiusPx);

    // Active for ~4 seconds
    expect(engine.getActiveHint()).toEqual(firstHint.spotlight);
    currentMs += 3_999;
    expect(engine.getActiveHint()).not.toBeNull();
    currentMs += 1;
    expect(engine.getActiveHint()).toBeNull();

    // Cooldown enforced for ~15 seconds
    const blocked = engine.requestHint();
    expect(blocked.status).toBe("cooldown");
    if (blocked.status === "cooldown") {
      expect(blocked.remainingMs).toBe(11_000);
    }
    expect(engine.getHintCooldown()).toEqual({
      available: false,
      remainingMs: 11_000,
      totalCooldownMs: 15_000,
    });

    // At 14,999ms total elapsed, still on cooldown
    currentMs += 10_999;
    expect(engine.requestHint().status).toBe("cooldown");

    // At 15,000ms total elapsed, Hint is available again
    currentMs += 1;
    expect(engine.getHintCooldown().available).toBe(true);
    const secondHint = engine.requestHint();
    expect(secondHint.status).toBe("activated");

    // Discovering the hinted Target immediately clears the active spotlight
    if (secondHint.status === "activated") {
      engine.discoverTarget(secondHint.spotlight.targetId);
      expect(engine.getActiveHint()).toBeNull();
    }

    // Once all Targets are found, Hint returns no-targets
    for (const t of scene.targets) {
      engine.discoverTarget(t.id);
    }
    currentMs += 15_000;
    expect(engine.requestHint()).toEqual({ status: "no-targets" });
  });

  it("shows completion overlay on finding the final Target, supports Admire Scene without corrupting completion state, and resets cleanly on Play again", () => {
    const scene = makeTestScene();
    const storage = createMemoryStorage();
    const storageKey = getProgressStorageKey(scene.id);
    let currentMs = 5_000;
    const engine = createGameEngine({
      scene,
      storage,
      now: () => currentMs,
    });

    // Cannot enter Admire Scene before completion
    expect(engine.isCompletionOverlayVisible()).toBe(false);
    expect(engine.isAdmireMode()).toBe(false);
    expect(engine.enterAdmireMode()).toBe(false);

    // Find all Targets
    for (const target of scene.targets) {
      engine.discoverTarget(target.id);
    }
    currentMs += 1_000; // Past pop/fade-out animation

    expect(engine.getProgress()).toEqual({
      found: 8,
      total: 8,
      isComplete: true,
    });
    expect(engine.isCompletionOverlayVisible()).toBe(true);
    expect(engine.isAdmireMode()).toBe(false);
    expect(engine.getTargetRenderState("cupcake-1").visible).toBe(false);

    // Enter Admire Scene: restores all Targets visually without corrupting completion state or storage
    expect(engine.enterAdmireMode()).toBe(true);
    expect(engine.isAdmireMode()).toBe(true);
    expect(engine.isCompletionOverlayVisible()).toBe(false);
    expect(engine.getProgress()).toEqual({
      found: 8,
      total: 8,
      isComplete: true,
    });
    for (const target of scene.targets) {
      expect(engine.isTargetFound(target.id)).toBe(true);
      expect(engine.getTargetRenderState(target.id)).toEqual({
        visible: true,
        opacity: 1,
        scale: 1,
        removingProgress: null,
      });
    }
    expect(
      JSON.parse(storage.data.get(storageKey)!).foundTargetIds,
    ).toHaveLength(8);

    // Toggle back to the completion overlay
    engine.exitAdmireMode();
    expect(engine.isAdmireMode()).toBe(false);
    expect(engine.isCompletionOverlayVisible()).toBe(true);
    expect(engine.getProgress().isComplete).toBe(true);
    expect(engine.getTargetRenderState("cupcake-1").visible).toBe(false);

    // Play again resets progress, storage, and completion/admire state cleanly
    engine.playAgain();
    expect(engine.getProgress()).toEqual({
      found: 0,
      total: 8,
      isComplete: false,
    });
    expect(engine.isCompletionOverlayVisible()).toBe(false);
    expect(engine.isAdmireMode()).toBe(false);
    expect(engine.isWelcomeVisible()).toBe(false);
    expect(storage.data.has(storageKey)).toBe(false);
    for (const target of scene.targets) {
      expect(engine.isTargetFound(target.id)).toBe(false);
      expect(engine.getTargetRenderState(target.id).visible).toBe(true);
    }
  });
});
