export interface CameraState {
  scale: number; // current zoom scale (scene px -> CSS px)
  offsetX: number; // CSS px translation
  offsetY: number; // CSS px translation
  minScale: number; // fitted viewport scale
  maxScale: number; // 4.0 * minScale
}

export interface CameraConfig {
  sceneWidth: number;
  sceneHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  topInset?: number;
  bottomInset?: number;
  maxZoomMultiplier?: number;
  tapSlopPx?: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export type GestureMode = "idle" | "potential-tap" | "dragging" | "pinching";

export interface TapEvent {
  screenX: number;
  screenY: number;
  scene: Point2D;
}

export interface PointerEventResult {
  mode: GestureMode;
  tap: TapEvent | null;
}

export interface SetViewportOptions {
  topInset?: number;
  bottomInset?: number;
  resetCamera?: boolean;
}

export interface CameraAnimationOptions {
  targetScale?: number;
  durationMs?: number;
  nowMs?: number;
}

export interface CameraEngine {
  readonly state: CameraState;
  readonly sceneWidth: number;
  readonly sceneHeight: number;
  setViewport(
    viewportWidth: number,
    viewportHeight: number,
    options?: SetViewportOptions,
  ): void;
  screenToScene(screenX: number, screenY: number): Point2D;
  sceneToScreen(sceneX: number, sceneY: number): Point2D;
  zoomAtScreenPoint(newScale: number, screenX: number, screenY: number): void;
  animateToScenePoint(
    sceneX: number,
    sceneY: number,
    options?: CameraAnimationOptions,
  ): void;
  tickAnimation(nowMs: number): boolean;
  onPointerDown(pointerId: number, x: number, y: number): PointerEventResult;
  onPointerMove(pointerId: number, x: number, y: number): PointerEventResult;
  onPointerUp(pointerId: number, x: number, y: number): PointerEventResult;
  onPointerCancel(pointerId: number): PointerEventResult;
  onWheel(deltaY: number, screenX: number, screenY: number): void;
}

interface ActivePointer {
  x: number;
  y: number;
  startX: number;
  startY: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export interface HitTestOptions {
  minTapSizeCssPx: number; // 44 CSS px minimum finger tap box
}

export interface HitTestableTarget {
  id: string;
  x: number; // normalized 0.0 - 1.0 center X
  y: number; // normalized 0.0 - 1.0 center Y
  width: number; // normalized 0.0 - 1.0 width
  height: number; // normalized 0.0 - 1.0 height
  found?: boolean;
}

const DEFAULT_HIT_TEST_OPTIONS: HitTestOptions = {
  minTapSizeCssPx: 44,
};

export function hitTestTargets<T extends HitTestableTarget>(
  tapScreenX: number,
  tapScreenY: number,
  targets: readonly T[],
  camera: Pick<
    CameraEngine,
    "state" | "sceneWidth" | "sceneHeight" | "sceneToScreen"
  >,
  options: Partial<HitTestOptions> = DEFAULT_HIT_TEST_OPTIONS,
): T | null {
  const minTapSizeCssPx =
    options.minTapSizeCssPx ?? DEFAULT_HIT_TEST_OPTIONS.minTapSizeCssPx;

  let bestTarget: T | null = null;
  let bestDistSq = Number.POSITIVE_INFINITY;

  for (const target of targets) {
    if (target.found) continue;

    const cx = target.x * camera.sceneWidth;
    const cy = target.y * camera.sceneHeight;
    const w = target.width * camera.sceneWidth;
    const h = target.height * camera.sceneHeight;

    const screenCenter = camera.sceneToScreen(cx, cy);
    const screenW = Math.max(w * camera.state.scale, minTapSizeCssPx);
    const screenH = Math.max(h * camera.state.scale, minTapSizeCssPx);

    const dx = tapScreenX - screenCenter.x;
    const dy = tapScreenY - screenCenter.y;

    if (Math.abs(dx) <= screenW / 2 && Math.abs(dy) <= screenH / 2) {
      const distSq = dx * dx + dy * dy;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bestTarget = target;
      }
    }
  }

  return bestTarget;
}

export function createCameraEngine(config: CameraConfig): CameraEngine {
  const sceneWidth = config.sceneWidth;
  const sceneHeight = config.sceneHeight;
  let viewportWidth = config.viewportWidth;
  let viewportHeight = config.viewportHeight;
  let topInset = config.topInset ?? 0;
  let bottomInset = config.bottomInset ?? 0;
  const maxZoomMultiplier = config.maxZoomMultiplier ?? 4.0;
  const tapSlopPx = config.tapSlopPx ?? 9;

  const state: CameraState = {
    minScale: 1,
    maxScale: maxZoomMultiplier,
    scale: 1,
    offsetX: 0,
    offsetY: 0,
  };

  const activePointers = new Map<number, ActivePointer>();
  let mode: GestureMode = "idle";
  let multiTouchLatched = false;
  let pinchStartDist = 1;
  let pinchStartScale = 1;
  let pinchSceneMidX = 0;
  let pinchSceneMidY = 0;

  interface CameraPose {
    scale: number;
    offsetX: number;
    offsetY: number;
  }

  interface CameraAnimation {
    start: CameraPose;
    target: CameraPose;
    startMs: number;
    durationMs: number;
  }

  let activeAnimation: CameraAnimation | null = null;

  function computeClampedOffsets(
    scale: number,
    offsetX: number,
    offsetY: number,
  ): { offsetX: number; offsetY: number } {
    const usableH = Math.max(1, viewportHeight - topInset - bottomInset);
    const drawnW = sceneWidth * scale;
    const drawnH = sceneHeight * scale;

    const clampedX =
      drawnW <= viewportWidth
        ? (viewportWidth - drawnW) / 2
        : clamp(offsetX, viewportWidth - drawnW, 0);

    const clampedY =
      drawnH <= usableH
        ? topInset + (usableH - drawnH) / 2
        : clamp(offsetY, topInset + usableH - drawnH, topInset);

    return { offsetX: clampedX, offsetY: clampedY };
  }

  function clampOffsets(): void {
    const clamped = computeClampedOffsets(
      state.scale,
      state.offsetX,
      state.offsetY,
    );
    state.offsetX = clamped.offsetX;
    state.offsetY = clamped.offsetY;
  }

  function recomputeBounds(resetCamera: boolean): void {
    const usableW = Math.max(1, viewportWidth);
    const usableH = Math.max(1, viewportHeight - topInset - bottomInset);
    const fitScale = Math.min(usableW / sceneWidth, usableH / sceneHeight);
    state.minScale = fitScale;
    state.maxScale = fitScale * maxZoomMultiplier;
    if (resetCamera) {
      state.scale = fitScale;
      state.offsetX = (viewportWidth - sceneWidth * state.scale) / 2;
      state.offsetY = topInset + (usableH - sceneHeight * state.scale) / 2;
    } else {
      state.scale = clamp(state.scale, state.minScale, state.maxScale);
      clampOffsets();
    }
  }

  function setViewport(
    nextWidth: number,
    nextHeight: number,
    options?: SetViewportOptions,
  ): void {
    activeAnimation = null;
    viewportWidth = nextWidth;
    viewportHeight = nextHeight;
    if (options?.topInset !== undefined) topInset = options.topInset;
    if (options?.bottomInset !== undefined) bottomInset = options.bottomInset;
    recomputeBounds(options?.resetCamera ?? false);
  }

  function screenToScene(screenX: number, screenY: number): Point2D {
    return {
      x: (screenX - state.offsetX) / state.scale,
      y: (screenY - state.offsetY) / state.scale,
    };
  }

  function sceneToScreen(sceneX: number, sceneY: number): Point2D {
    return {
      x: sceneX * state.scale + state.offsetX,
      y: sceneY * state.scale + state.offsetY,
    };
  }

  function zoomAtScreenPoint(
    newScale: number,
    screenX: number,
    screenY: number,
  ): void {
    activeAnimation = null;
    const clamped = clamp(newScale, state.minScale, state.maxScale);
    const before = screenToScene(screenX, screenY);
    state.scale = clamped;
    state.offsetX = screenX - before.x * state.scale;
    state.offsetY = screenY - before.y * state.scale;
    clampOffsets();
  }

  function animateToScenePoint(
    sceneX: number,
    sceneY: number,
    options?: CameraAnimationOptions,
  ): void {
    const defaultTargetScale = Math.max(
      state.scale,
      Math.min(state.maxScale, state.minScale * 2.2),
    );
    const targetScale = clamp(
      options?.targetScale ?? defaultTargetScale,
      state.minScale,
      state.maxScale,
    );
    const usableH = Math.max(1, viewportHeight - topInset - bottomInset);
    const desiredCenterX = viewportWidth / 2;
    const desiredCenterY = topInset + usableH / 2;
    const rawOffsetX = desiredCenterX - sceneX * targetScale;
    const rawOffsetY = desiredCenterY - sceneY * targetScale;
    const clampedTarget = computeClampedOffsets(
      targetScale,
      rawOffsetX,
      rawOffsetY,
    );

    const durationMs = Math.max(0, options?.durationMs ?? 550);
    if (durationMs === 0) {
      activeAnimation = null;
      state.scale = targetScale;
      state.offsetX = clampedTarget.offsetX;
      state.offsetY = clampedTarget.offsetY;
      return;
    }

    activeAnimation = {
      start: {
        scale: state.scale,
        offsetX: state.offsetX,
        offsetY: state.offsetY,
      },
      target: {
        scale: targetScale,
        offsetX: clampedTarget.offsetX,
        offsetY: clampedTarget.offsetY,
      },
      startMs: options?.nowMs ?? 0,
      durationMs,
    };
  }

  function tickAnimation(nowMs: number): boolean {
    if (!activeAnimation) return false;
    const anim = activeAnimation;
    const rawT = Math.min(
      1,
      Math.max(0, (nowMs - anim.startMs) / anim.durationMs),
    );
    const eased = 1 - Math.pow(1 - rawT, 3);

    state.scale =
      anim.start.scale + (anim.target.scale - anim.start.scale) * eased;
    state.offsetX =
      anim.start.offsetX + (anim.target.offsetX - anim.start.offsetX) * eased;
    state.offsetY =
      anim.start.offsetY + (anim.target.offsetY - anim.start.offsetY) * eased;
    clampOffsets();

    if (rawT >= 1) {
      activeAnimation = null;
      return false;
    }
    return true;
  }

  function getPinchGeometry(): { dist: number; midX: number; midY: number } {
    const pts = Array.from(activePointers.values());
    const p0 = pts[0]!;
    const p1 = pts[1]!;
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    return {
      dist: Math.hypot(dx, dy) || 1,
      midX: (p0.x + p1.x) / 2,
      midY: (p0.y + p1.y) / 2,
    };
  }

  function anchorPinch(): void {
    const g = getPinchGeometry();
    pinchStartDist = g.dist;
    pinchStartScale = state.scale;
    const sceneMid = screenToScene(g.midX, g.midY);
    pinchSceneMidX = sceneMid.x;
    pinchSceneMidY = sceneMid.y;
  }

  function onPointerDown(
    pointerId: number,
    x: number,
    y: number,
  ): PointerEventResult {
    activeAnimation = null;
    activePointers.set(pointerId, { x, y, startX: x, startY: y });
    if (activePointers.size === 1 && !multiTouchLatched) {
      mode = "potential-tap";
    } else if (activePointers.size >= 2) {
      multiTouchLatched = true;
      mode = "pinching";
      anchorPinch();
    }
    return { mode, tap: null };
  }

  function onPointerMove(
    pointerId: number,
    x: number,
    y: number,
  ): PointerEventResult {
    const prev = activePointers.get(pointerId);
    if (!prev) return { mode, tap: null };
    const dx = x - prev.x;
    const dy = y - prev.y;
    prev.x = x;
    prev.y = y;

    if (activePointers.size >= 2) {
      mode = "pinching";
      const g = getPinchGeometry();
      const factor = g.dist / pinchStartDist;
      state.scale = clamp(
        pinchStartScale * factor,
        state.minScale,
        state.maxScale,
      );
      state.offsetX = g.midX - pinchSceneMidX * state.scale;
      state.offsetY = g.midY - pinchSceneMidY * state.scale;
      clampOffsets();
    } else if (activePointers.size === 1) {
      const totalMoved = Math.hypot(x - prev.startX, y - prev.startY);
      if (mode === "potential-tap" && totalMoved > tapSlopPx) {
        mode = "dragging";
      }
      if (mode === "dragging" || multiTouchLatched) {
        state.offsetX += dx;
        state.offsetY += dy;
        clampOffsets();
      }
    }
    return { mode, tap: null };
  }

  function transitionAfterPointerRelease(): void {
    if (activePointers.size === 0) {
      mode = "idle";
      multiTouchLatched = false;
    } else if (activePointers.size === 1) {
      mode = "dragging";
    } else {
      mode = "pinching";
      anchorPinch();
    }
  }

  function onPointerUp(
    pointerId: number,
    x: number,
    y: number,
  ): PointerEventResult {
    const ptr = activePointers.get(pointerId);
    activePointers.delete(pointerId);

    let tap: TapEvent | null = null;
    if (
      ptr &&
      activePointers.size === 0 &&
      !multiTouchLatched &&
      mode === "potential-tap"
    ) {
      const moved = Math.hypot(x - ptr.startX, y - ptr.startY);
      if (moved <= tapSlopPx) {
        tap = { screenX: x, screenY: y, scene: screenToScene(x, y) };
      }
    }

    transitionAfterPointerRelease();
    return { mode, tap };
  }

  function onPointerCancel(pointerId: number): PointerEventResult {
    activePointers.delete(pointerId);
    transitionAfterPointerRelease();
    return { mode, tap: null };
  }

  function onWheel(deltaY: number, screenX: number, screenY: number): void {
    const factor = Math.exp(-deltaY * 0.0022);
    zoomAtScreenPoint(state.scale * factor, screenX, screenY);
  }

  recomputeBounds(true);

  return {
    state,
    sceneWidth,
    sceneHeight,
    setViewport,
    screenToScene,
    sceneToScreen,
    zoomAtScreenPoint,
    animateToScenePoint,
    tickAnimation,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onWheel,
  };
}
