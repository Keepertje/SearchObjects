import { describe, expect, it } from "vitest";
import { createCameraEngine, hitTestTargets } from "./camera.ts";

describe("createCameraEngine", () => {
  it("fits a 3:4 portrait Scene centered in the viewport with 1x to 4x zoom bounds", () => {
    const engine = createCameraEngine({
      sceneWidth: 3072,
      sceneHeight: 4096,
      viewportWidth: 390,
      viewportHeight: 844,
    });

    // 390 / 3072 = 0.126953125, 844 / 4096 = 0.2060546875 -> fitScale = 390 / 3072
    const expectedMinScale = 390 / 3072;
    const expectedDrawnHeight = 4096 * expectedMinScale; // 520

    expect(engine.state.minScale).toBeCloseTo(expectedMinScale, 6);
    expect(engine.state.scale).toBeCloseTo(expectedMinScale, 6);
    expect(engine.state.maxScale).toBeCloseTo(expectedMinScale * 4, 6);
    expect(engine.state.offsetX).toBeCloseTo(0, 6);
    expect(engine.state.offsetY).toBeCloseTo(
      (844 - expectedDrawnHeight) / 2,
      6,
    );

    const centerScreen = engine.sceneToScreen(1536, 2048);
    expect(centerScreen.x).toBeCloseTo(195, 5);
    expect(centerScreen.y).toBeCloseTo(422, 5);

    const roundTrip = engine.screenToScene(centerScreen.x, centerScreen.y);
    expect(roundTrip.x).toBeCloseTo(1536, 5);
    expect(roundTrip.y).toBeCloseTo(2048, 5);
  });

  it("clamps zoom to 1x-4x of fitted scale and keeps the cursor point anchored on wheel zoom", () => {
    const engine = createCameraEngine({
      sceneWidth: 3072,
      sceneHeight: 4096,
      viewportWidth: 600,
      viewportHeight: 800,
    });

    // Zoom way in beyond 4x -> clamps at maxScale
    engine.zoomAtScreenPoint(engine.state.minScale * 10, 300, 400);
    expect(engine.state.scale).toBeCloseTo(engine.state.maxScale, 6);

    // Zoom way out below 1x -> clamps at minScale
    engine.zoomAtScreenPoint(engine.state.minScale * 0.2, 300, 400);
    expect(engine.state.scale).toBeCloseTo(engine.state.minScale, 6);

    // Wheel zoom in at (450, 200) keeps that scene point under (450, 200)
    const anchorBefore = engine.screenToScene(450, 200);
    engine.onWheel(-300, 450, 200);
    expect(engine.state.scale).toBeGreaterThan(engine.state.minScale);
    const anchorAfter = engine.screenToScene(450, 200);
    expect(anchorAfter.x).toBeCloseTo(anchorBefore.x, 3);
    expect(anchorAfter.y).toBeCloseTo(anchorBefore.y, 3);
  });

  it("clamps pan offsets within the viewport and re-centers when resized", () => {
    const engine = createCameraEngine({
      sceneWidth: 3072,
      sceneHeight: 4096,
      viewportWidth: 600,
      viewportHeight: 800,
    });

    // Zoom to 2x so drawn size is 1200 x 1600 in a 600 x 800 viewport
    engine.zoomAtScreenPoint(engine.state.minScale * 2, 300, 400);

    // Drag far past top-left edge
    engine.onPointerDown(1, 300, 400);
    engine.onPointerMove(1, 2000, 2000);
    engine.onPointerUp(1, 2000, 2000);
    expect(engine.state.offsetX).toBe(0);
    expect(engine.state.offsetY).toBe(0);

    // Drag far past bottom-right edge
    engine.onPointerDown(2, 300, 400);
    engine.onPointerMove(2, -2000, -2000);
    engine.onPointerUp(2, -2000, -2000);
    expect(engine.state.offsetX).toBeCloseTo(600 - 1200, 5);
    expect(engine.state.offsetY).toBeCloseTo(800 - 1600, 5);

    // Resize viewport with resetCamera=true re-fits cleanly
    engine.setViewport(300, 800, { resetCamera: true });
    expect(engine.state.minScale).toBeCloseTo(300 / 3072, 6);
    expect(engine.state.scale).toBeCloseTo(300 / 3072, 6);
    expect(engine.state.offsetX).toBeCloseTo(0, 6);
    expect(engine.state.offsetY).toBeCloseTo((800 - 400) / 2, 6);
  });

  it("treats jitter up to 9 CSS px as a tap and movement beyond 9 CSS px as a drag", () => {
    const engine = createCameraEngine({
      sceneWidth: 3072,
      sceneHeight: 4096,
      viewportWidth: 390,
      viewportHeight: 844,
    });

    // 9px jitter -> still a tap
    engine.onPointerDown(1, 200, 300);
    engine.onPointerMove(1, 206, 306); // hypot(6, 6) = 8.485 <= 9
    const tapResult = engine.onPointerUp(1, 206, 306);
    expect(tapResult.mode).toBe("idle");
    expect(tapResult.tap).not.toBeNull();
    expect(tapResult.tap?.screenX).toBe(206);
    expect(tapResult.tap?.screenY).toBe(306);

    // 10px movement -> becomes dragging, no tap on release
    engine.onPointerDown(2, 200, 300);
    const moveResult = engine.onPointerMove(2, 210, 300);
    expect(moveResult.mode).toBe("dragging");
    const dragEnd = engine.onPointerUp(2, 210, 300);
    expect(dragEnd.mode).toBe("idle");
    expect(dragEnd.tap).toBeNull();
  });

  it("pinch-zooms with two fingers and latches multi-touch so lifting the last finger never fires a tap", () => {
    const engine = createCameraEngine({
      sceneWidth: 3072,
      sceneHeight: 4096,
      viewportWidth: 390,
      viewportHeight: 844,
    });

    const initialScale = engine.state.scale;

    // Finger 1 down, then finger 2 down (distance = 100)
    engine.onPointerDown(1, 145, 422);
    const secondDown = engine.onPointerDown(2, 245, 422);
    expect(secondDown.mode).toBe("pinching");

    // Spread fingers apart to distance = 200 -> 2x zoom
    engine.onPointerMove(1, 95, 422);
    engine.onPointerMove(2, 295, 422);
    expect(engine.state.scale).toBeCloseTo(initialScale * 2, 5);

    // Lift finger 2, then lift finger 1 without moving -> neither fires a tap
    const up2 = engine.onPointerUp(2, 295, 422);
    expect(up2.tap).toBeNull();
    expect(up2.mode).toBe("dragging");

    const up1 = engine.onPointerUp(1, 95, 422);
    expect(up1.tap).toBeNull();
    expect(up1.mode).toBe("idle");

    // Next fresh single-finger tap works normally
    engine.onPointerDown(3, 195, 422);
    const freshTap = engine.onPointerUp(3, 195, 422);
    expect(freshTap.tap).not.toBeNull();
  });

  it("re-anchors pinch geometry smoothly when transitioning from 3 fingers down to 2", () => {
    const engine = createCameraEngine({
      sceneWidth: 3072,
      sceneHeight: 4096,
      viewportWidth: 390,
      viewportHeight: 844,
    });

    engine.onPointerDown(1, 100, 400);
    engine.onPointerDown(2, 200, 400);
    engine.onPointerDown(3, 350, 400);

    // Lift pointer 1; remaining pointers are 2 (200, 400) and 3 (350, 400), distance = 150
    engine.onPointerUp(1, 100, 400);
    const scaleAfterRelease = engine.state.scale;

    // Tiny move on pointer 3 (zero distance change) should not cause a scale jump
    engine.onPointerMove(3, 350, 400);
    expect(engine.state.scale).toBeCloseTo(scaleAfterRelease, 6);
  });
});

describe("hitTestTargets", () => {
  it("pads small Targets to a 44 CSS px minimum finger tap box", () => {
    // 600x800 viewport fits 3072x4096 at scale = 600/3072 = 0.1953125
    const engine = createCameraEngine({
      sceneWidth: 3072,
      sceneHeight: 4096,
      viewportWidth: 600,
      viewportHeight: 800,
    });

    // Target drawn size is 0.01 * 600 = 6 CSS px wide, 0.01 * 800 = 8 CSS px tall
    // Centered at (0.5, 0.5) -> screen (300, 400)
    // With 44 CSS px minimum tap box, half-size is 22 CSS px -> hits at (321, 400), misses at (323, 400)
    const targets = [
      {
        id: "egg-timer",
        x: 0.5,
        y: 0.5,
        width: 0.01,
        height: 0.01,
        found: false,
      },
    ];

    const hitEdge = hitTestTargets(321, 400, targets, engine, {
      minTapSizeCssPx: 44,
    });
    expect(hitEdge?.id).toBe("egg-timer");

    const missOutside = hitTestTargets(323, 400, targets, engine, {
      minTapSizeCssPx: 44,
    });
    expect(missOutside).toBeNull();
  });

  it("breaks ties between overlapping unfound Targets by closest center and ignores found Targets", () => {
    const engine = createCameraEngine({
      sceneWidth: 3072,
      sceneHeight: 4096,
      viewportWidth: 600,
      viewportHeight: 800,
    });

    // cupcake centered at screen (300, 400), piping-bag centered at screen (318, 400)
    // Both 44px padded boxes cover x=307..311
    const targets = [
      {
        id: "cupcake",
        x: 0.5,
        y: 0.5,
        width: 0.02,
        height: 0.02,
        found: false,
      },
      {
        id: "piping-bag",
        x: 0.53,
        y: 0.5,
        width: 0.02,
        height: 0.02,
        found: false,
      },
    ];

    // Tap at x=307 -> closer to cupcake (300) than piping-bag (318)
    expect(hitTestTargets(307, 400, targets, engine)?.id).toBe("cupcake");

    // Tap at x=312 -> closer to piping-bag (318) than cupcake (300)
    expect(hitTestTargets(312, 400, targets, engine)?.id).toBe("piping-bag");

    // Once piping-bag is found, tapping at x=312 hits cupcake instead
    targets[1]!.found = true;
    expect(hitTestTargets(312, 400, targets, engine)?.id).toBe("cupcake");
  });
});

describe("camera animation", () => {
  it("smoothly animates pan and zoom toward a Scene point and cancels when the user interacts", () => {
    const engine = createCameraEngine({
      sceneWidth: 3072,
      sceneHeight: 4096,
      viewportWidth: 600,
      viewportHeight: 800,
      topInset: 60,
      bottomInset: 100,
    });

    const initialScale = engine.state.scale;
    const targetSceneX = 0.6 * 3072;
    const targetSceneY = 0.45 * 4096;

    engine.animateToScenePoint(targetSceneX, targetSceneY, {
      targetScale: engine.state.minScale * 2.2,
      durationMs: 500,
      nowMs: 1000,
    });

    // Midpoint of animation: smoothly interpolating between start and goal
    expect(engine.tickAnimation(1250)).toBe(true);
    expect(engine.state.scale).toBeGreaterThan(initialScale);
    expect(engine.state.scale).toBeLessThan(engine.state.minScale * 2.2);

    // End of animation: arrives at target scale with the Scene point centered in usable viewport
    expect(engine.tickAnimation(1500)).toBe(false);
    expect(engine.state.scale).toBeCloseTo(engine.state.minScale * 2.2, 5);
    const landedScreen = engine.sceneToScreen(targetSceneX, targetSceneY);
    expect(landedScreen.x).toBeCloseTo(300, 1);
    // Usable vertical center = topInset (60) + usableH (640) / 2 = 380
    expect(landedScreen.y).toBeCloseTo(380, 1);

    // Starting another animation and touching the screen cancels the animation
    engine.animateToScenePoint(0.2 * 3072, 0.8 * 4096, {
      targetScale: engine.state.minScale * 2.5,
      durationMs: 500,
      nowMs: 2000,
    });
    expect(engine.tickAnimation(2100)).toBe(true);
    const scaleBeforePointer = engine.state.scale;
    engine.onPointerDown(1, 300, 380);
    expect(engine.tickAnimation(2400)).toBe(false);
    expect(engine.state.scale).toBeCloseTo(scaleBeforePointer, 5);
  });
});
