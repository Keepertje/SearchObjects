import {
  type CameraEngine,
  type HitTestOptions,
  MIN_TAP_SIZE_CSS_PX,
  clamp,
} from "./camera.ts";
import {
  type ForegroundCutout,
  type SceneDefinition,
  type ShadowPreset,
  type TargetPlacement,
  validateSceneDefinition,
} from "./sceneSchema.ts";

export interface DevMode {
  debug: boolean;
  edit: boolean;
}

export type DevSelection =
  | { kind: "target"; id: string }
  | { kind: "cutout"; id: string }
  | null;

type SelectedPlacement =
  | { kind: "target"; placement: TargetPlacement }
  | { kind: "cutout"; placement: ForegroundCutout }
  | null;

type DevHitTestCamera = Pick<
  CameraEngine,
  "state" | "sceneWidth" | "sceneHeight" | "sceneToScreen"
>;

export interface DevOverlayState {
  getScene(): SceneDefinition;
  getSelection(): DevSelection;
  getSelectedPlacement(): SelectedPlacement;
  select(selection: DevSelection): void;
  nudge(dx: number, dy: number): boolean;
  scale(factor: number): boolean;
  adjustRotation(deltaDeg: number): boolean;
  adjustZIndex(delta: number): boolean;
  setShadowPreset(preset: ShadowPreset): boolean;
  hitTest(
    screenX: number,
    screenY: number,
    camera: DevHitTestCamera,
    options?: Partial<HitTestOptions>,
  ): DevSelection;
  exportSceneJson(): string;
}

const MIN_NORMALIZED_SIZE = 0.006;
const MAX_NORMALIZED_SIZE = 1;

function roundNormalized(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function cloneScene(scene: SceneDefinition): SceneDefinition {
  return {
    ...scene,
    trayEntries: scene.trayEntries.map((entry) => ({ ...entry })),
    targets: scene.targets.map((target) => ({ ...target })),
    cutouts: scene.cutouts.map((cutout) => ({ ...cutout })),
    ...(scene.decoys
      ? { decoys: scene.decoys.map((decoy) => ({ ...decoy })) }
      : {}),
  };
}

export function parseDevMode(search: string): DevMode {
  const params = new URLSearchParams(search);
  const edit = params.get("edit") === "1";
  const debug = edit || params.get("debug") === "1";
  return { debug, edit };
}

export function createDevOverlayState(scene: SceneDefinition): DevOverlayState {
  const editableScene = cloneScene(scene);
  let selection: DevSelection = null;

  function findSelectedPlacement(): SelectedPlacement {
    if (!selection) return null;
    if (selection.kind === "target") {
      const target = editableScene.targets.find((t) => t.id === selection!.id);
      return target ? { kind: "target", placement: target } : null;
    }
    const cutout = editableScene.cutouts.find((c) => c.id === selection!.id);
    return cutout ? { kind: "cutout", placement: cutout } : null;
  }

  function getScene(): SceneDefinition {
    return editableScene;
  }

  function getSelection(): DevSelection {
    return selection;
  }

  function getSelectedPlacement(): SelectedPlacement {
    return findSelectedPlacement();
  }

  function select(next: DevSelection): void {
    if (!next) {
      selection = null;
      return;
    }
    const exists =
      next.kind === "target"
        ? editableScene.targets.some((t) => t.id === next.id)
        : editableScene.cutouts.some((c) => c.id === next.id);
    selection = exists ? { kind: next.kind, id: next.id } : null;
  }

  function nudge(dx: number, dy: number): boolean {
    const selected = findSelectedPlacement();
    if (!selected) return false;
    selected.placement.x = roundNormalized(clamp(selected.placement.x + dx, 0, 1));
    selected.placement.y = roundNormalized(clamp(selected.placement.y + dy, 0, 1));
    return true;
  }

  function scale(factor: number): boolean {
    if (!Number.isFinite(factor) || factor <= 0) return false;
    const selected = findSelectedPlacement();
    if (!selected) return false;

    const { width, height } = selected.placement;
    const minFactor = Math.max(
      MIN_NORMALIZED_SIZE / width,
      MIN_NORMALIZED_SIZE / height,
    );
    const maxFactor = Math.min(
      MAX_NORMALIZED_SIZE / width,
      MAX_NORMALIZED_SIZE / height,
    );
    const clampedFactor =
      minFactor <= maxFactor ? clamp(factor, minFactor, maxFactor) : maxFactor;

    selected.placement.width = roundNormalized(
      clamp(width * clampedFactor, MIN_NORMALIZED_SIZE, MAX_NORMALIZED_SIZE),
    );
    selected.placement.height = roundNormalized(
      clamp(height * clampedFactor, MIN_NORMALIZED_SIZE, MAX_NORMALIZED_SIZE),
    );
    return true;
  }

  function adjustRotation(deltaDeg: number): boolean {
    const selected = findSelectedPlacement();
    if (!selected || selected.kind !== "target") return false;
    if (!Number.isFinite(deltaDeg)) return false;
    selected.placement.rotation =
      Math.round((selected.placement.rotation + deltaDeg) * 10) / 10;
    return true;
  }

  function adjustZIndex(delta: number): boolean {
    const selected = findSelectedPlacement();
    if (!selected || !Number.isFinite(delta)) return false;
    selected.placement.zIndex = Math.round(selected.placement.zIndex + delta);
    return true;
  }

  function setShadowPreset(preset: ShadowPreset): boolean {
    const selected = findSelectedPlacement();
    if (!selected || selected.kind !== "target") return false;
    selected.placement.shadowPreset = preset;
    return true;
  }

  function hitTest(
    screenX: number,
    screenY: number,
    camera: DevHitTestCamera,
    options?: Partial<HitTestOptions>,
  ): DevSelection {
    const minTapSizeCssPx = options?.minTapSizeCssPx ?? MIN_TAP_SIZE_CSS_PX;

    let best: DevSelection = null;
    let bestDistSq = Number.POSITIVE_INFINITY;
    let bestZIndex = Number.NEGATIVE_INFINITY;

    const check = (
      kind: "target" | "cutout",
      placement: TargetPlacement | ForegroundCutout,
    ): void => {
      const center = camera.sceneToScreen(
        placement.x * camera.sceneWidth,
        placement.y * camera.sceneHeight,
      );
      const screenW = Math.max(
        placement.width * camera.sceneWidth * camera.state.scale,
        minTapSizeCssPx,
      );
      const screenH = Math.max(
        placement.height * camera.sceneHeight * camera.state.scale,
        minTapSizeCssPx,
      );

      const dx = screenX - center.x;
      const dy = screenY - center.y;
      if (Math.abs(dx) > screenW / 2 || Math.abs(dy) > screenH / 2) return;

      const distSq = dx * dx + dy * dy;
      if (
        distSq < bestDistSq ||
        (distSq === bestDistSq && placement.zIndex > bestZIndex)
      ) {
        bestDistSq = distSq;
        bestZIndex = placement.zIndex;
        best = { kind, id: placement.id };
      }
    };

    for (const target of editableScene.targets) check("target", target);
    for (const cutout of editableScene.cutouts) check("cutout", cutout);

    return best;
  }

  function exportSceneJson(): string {
    const validated = validateSceneDefinition(editableScene);
    return JSON.stringify(validated, null, 2);
  }

  return {
    getScene,
    getSelection,
    getSelectedPlacement,
    select,
    nudge,
    scale,
    adjustRotation,
    adjustZIndex,
    setShadowPreset,
    hitTest,
    exportSceneJson,
  };
}
