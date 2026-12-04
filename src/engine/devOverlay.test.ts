import { describe, expect, it } from "vitest";
import { createCameraEngine } from "./camera.ts";
import { createDevOverlayState, parseDevMode } from "./devOverlay.ts";
import { type SceneDefinition, validateSceneDefinition } from "./sceneSchema.ts";

function makeTestScene(): SceneDefinition {
  return {
    id: "village-bakery",
    title: "Village Bakery",
    width: 3072,
    height: 4096,
    background: "scenes/village-bakery/background.webp",
    trayEntries: [
      {
        id: "louise",
        label: "Louise",
        thumbnail: "scenes/village-bakery/louise.webp",
        pinned: true,
        kind: "character",
        count: 1,
      },
      {
        id: "rolling-pin",
        label: "Rolling Pin",
        thumbnail: "scenes/village-bakery/rolling-pin.webp",
        pinned: false,
        kind: "hidden-object",
        count: 1,
      },
    ],
    targets: [
      {
        id: "louise-1",
        trayEntryId: "louise",
        label: "Louise",
        sprite: "scenes/village-bakery/louise.webp",
        x: 0.25,
        y: 0.5,
        width: 0.08,
        height: 0.06,
        rotation: 0,
        shadowPreset: "subtle",
        zIndex: 10,
      },
      {
        id: "rolling-pin-1",
        trayEntryId: "rolling-pin",
        label: "Rolling Pin",
        sprite: "scenes/village-bakery/rolling-pin.webp",
        x: 0.7,
        y: 0.3,
        width: 0.04,
        height: 0.03,
        rotation: 15,
        shadowPreset: "soft",
        zIndex: 12,
      },
    ],
    cutouts: [
      {
        id: "counter-edge",
        label: "Counter Edge",
        sprite: "scenes/village-bakery/cutout-counter.webp",
        x: 0.5,
        y: 0.8,
        width: 0.3,
        height: 0.15,
        zIndex: 20,
      },
    ],
  };
}

describe("parseDevMode", () => {
  it("parses ?debug=1, ?edit=1, and defaults to inactive for all other query strings", () => {
    expect(parseDevMode("")).toEqual({ debug: false, edit: false });
    expect(parseDevMode("?debug=0")).toEqual({ debug: false, edit: false });
    expect(parseDevMode("?debug=true")).toEqual({ debug: false, edit: false });
    expect(parseDevMode("?foo=1")).toEqual({ debug: false, edit: false });
    expect(parseDevMode("?debug=1")).toEqual({ debug: true, edit: false });
    expect(parseDevMode("?edit=1")).toEqual({ debug: true, edit: true });
    expect(parseDevMode("?foo=bar&edit=1&debug=0")).toEqual({
      debug: true,
      edit: true,
    });
  });
});

describe("createDevOverlayState", () => {
  it("deep-clones the Scene and clamps nudges and proportional scaling for Targets and Cutouts", () => {
    const original = makeTestScene();
    const state = createDevOverlayState(original);

    expect(state.getSelection()).toBeNull();
    expect(state.nudge(0.01, 0)).toBe(false);

    state.select({ kind: "target", id: "louise-1" });
    expect(state.getSelection()).toEqual({ kind: "target", id: "louise-1" });

    // Nudge normally and verify original Scene is untouched
    expect(state.nudge(0.005, -0.001)).toBe(true);
    const louise = state.getScene().targets.find((t) => t.id === "louise-1")!;
    expect(louise.x).toBeCloseTo(0.255, 4);
    expect(louise.y).toBeCloseTo(0.499, 4);
    expect(original.targets[0]!.x).toBe(0.25);

    // Clamp x/y to [0, 1]
    state.nudge(-2, 2);
    expect(louise.x).toBe(0);
    expect(louise.y).toBe(1);

    // Proportional scaling preserves aspect ratio and clamps to (0.005, 1]
    const initialRatio = louise.width / louise.height;
    expect(state.scale(1.25)).toBe(true);
    expect(louise.width).toBeCloseTo(0.1, 4);
    expect(louise.height).toBeCloseTo(0.075, 4);
    expect(louise.width / louise.height).toBeCloseTo(initialRatio, 3);

    // Scaling huge clamps <= 1 without breaking aspect ratio
    state.scale(50);
    expect(louise.width).toBeLessThanOrEqual(1);
    expect(louise.height).toBeLessThanOrEqual(1);
    expect(louise.width).toBeCloseTo(1, 4);
    expect(louise.height).toBeCloseTo(0.75, 4);

    // Scaling tiny clamps strictly > 0.005
    state.scale(0.0001);
    expect(louise.width).toBeGreaterThan(0.005);
    expect(louise.height).toBeGreaterThan(0.005);

    // Cutouts can also be selected, nudged, and scaled
    state.select({ kind: "cutout", id: "counter-edge" });
    expect(state.nudge(0.05, -0.1)).toBe(true);
    const cutout = state.getScene().cutouts[0]!;
    expect(cutout.x).toBeCloseTo(0.55, 4);
    expect(cutout.y).toBeCloseTo(0.7, 4);
    expect(original.cutouts[0]!.x).toBe(0.5);
  });

  it("adjusts rotation and shadowPreset for Targets only, and zIndex for both Targets and Cutouts", () => {
    const state = createDevOverlayState(makeTestScene());

    state.select({ kind: "target", id: "louise-1" });
    expect(state.adjustRotation(5)).toBe(true);
    expect(state.adjustRotation(-10)).toBe(true);
    expect(state.adjustZIndex(3)).toBe(true);
    expect(state.setShadowPreset("grounded")).toBe(true);

    const louise = state.getScene().targets[0]!;
    expect(louise.rotation).toBe(-5);
    expect(louise.zIndex).toBe(13);
    expect(louise.shadowPreset).toBe("grounded");

    // Cutouts ignore rotation and shadowPreset, but support zIndex
    state.select({ kind: "cutout", id: "counter-edge" });
    expect(state.adjustRotation(5)).toBe(false);
    expect(state.setShadowPreset("none")).toBe(false);
    expect(state.adjustZIndex(-2)).toBe(true);
    expect(state.getScene().cutouts[0]!.zIndex).toBe(18);
  });

  it("hit-tests selectable Targets and Cutouts at screen points and exports valid Scene JSON", () => {
    const scene = makeTestScene();
    const state = createDevOverlayState(scene);
    const camera = createCameraEngine({
      sceneWidth: scene.width,
      sceneHeight: scene.height,
      viewportWidth: 600,
      viewportHeight: 800,
    });

    // Tap directly on Louise Target center
    const louiseScreen = camera.sceneToScreen(0.25 * scene.width, 0.5 * scene.height);
    expect(state.hitTest(louiseScreen.x, louiseScreen.y, camera)).toEqual({
      kind: "target",
      id: "louise-1",
    });

    // Tap directly on Cutout center
    const cutoutScreen = camera.sceneToScreen(0.5 * scene.width, 0.8 * scene.height);
    expect(state.hitTest(cutoutScreen.x, cutoutScreen.y, camera)).toEqual({
      kind: "cutout",
      id: "counter-edge",
    });

    // Tap empty background far from any Target or Cutout
    const emptyScreen = camera.sceneToScreen(0.05 * scene.width, 0.05 * scene.height);
    expect(state.hitTest(emptyScreen.x, emptyScreen.y, camera)).toBeNull();

    // Mutate and verify exported JSON is formatted and passes validateSceneDefinition
    state.select({ kind: "target", id: "rolling-pin-1" });
    state.nudge(-0.02, 0.03);
    state.scale(1.1);
    state.adjustRotation(-5);
    state.setShadowPreset("none");

    const exported = state.exportSceneJson();
    expect(exported).toContain("\n");
    const validated = validateSceneDefinition(JSON.parse(exported));
    const updatedPin = validated.targets.find((t) => t.id === "rolling-pin-1")!;
    expect(updatedPin.x).toBeCloseTo(0.68, 4);
    expect(updatedPin.y).toBeCloseTo(0.33, 4);
    expect(updatedPin.rotation).toBe(10);
    expect(updatedPin.shadowPreset).toBe("none");
  });
});

