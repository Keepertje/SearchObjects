import type { CameraEngine, HitTestOptions } from "./camera.ts";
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

export type SelectedDevItem =
  | { kind: "target"; item: TargetPlacement }
  | { kind: "cutout"; item: ForegroundCutout }
  | null;

export type DevHitTestCamera = Pick<
  CameraEngine,
  "state" | "sceneWidth" | "sceneHeight" | "sceneToScreen"
>;

export interface DevOverlayState {
  getScene(): SceneDefinition;
  getSelection(): DevSelection;
  getSelectedItem(): SelectedDevItem;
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
const DEFAULT_MIN_TAP_SIZE_CSS_PX = 44;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function roundNormalized(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function cloneScene(scene: SceneDefinition): SceneDefinition {
  return {
    ...scene,
    trayEntries: scene.trayEntries.map((entry) => ({ ...entry })),
    targets: scene.targets.map((target) => ({ ...target })),
    cutouts: scene.cutouts.map((cutout) => ({ ...cutout })),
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

  function findSelectedItem(): SelectedDevItem {
    if (!selection) return null;
    if (selection.kind === "target") {
      const target = editableScene.targets.find((t) => t.id === selection!.id);
      return target ? { kind: "target", item: target } : null;
    }
    const cutout = editableScene.cutouts.find((c) => c.id === selection!.id);
    return cutout ? { kind: "cutout", item: cutout } : null;
  }

  function getScene(): SceneDefinition {
    return editableScene;
  }

  function getSelection(): DevSelection {
    return selection;
  }

  function getSelectedItem(): SelectedDevItem {
    return findSelectedItem();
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
    const selected = findSelectedItem();
    if (!selected) return false;
    selected.item.x = roundNormalized(clamp(selected.item.x + dx, 0, 1));
    selected.item.y = roundNormalized(clamp(selected.item.y + dy, 0, 1));
    return true;
  }

  function scale(factor: number): boolean {
    if (!Number.isFinite(factor) || factor <= 0) return false;
    const selected = findSelectedItem();
    if (!selected) return false;

    const { width, height } = selected.item;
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

    selected.item.width = roundNormalized(
      clamp(width * clampedFactor, MIN_NORMALIZED_SIZE, MAX_NORMALIZED_SIZE),
    );
    selected.item.height = roundNormalized(
      clamp(height * clampedFactor, MIN_NORMALIZED_SIZE, MAX_NORMALIZED_SIZE),
    );
    return true;
  }

  function adjustRotation(deltaDeg: number): boolean {
    const selected = findSelectedItem();
    if (!selected || selected.kind !== "target") return false;
    if (!Number.isFinite(deltaDeg)) return false;
    selected.item.rotation = Math.round((selected.item.rotation + deltaDeg) * 10) / 10;
    return true;
  }

  function adjustZIndex(delta: number): boolean {
    const selected = findSelectedItem();
    if (!selected || !Number.isFinite(delta)) return false;
    selected.item.zIndex = Math.round(selected.item.zIndex + delta);
    return true;
  }

  function setShadowPreset(preset: ShadowPreset): boolean {
    const selected = findSelectedItem();
    if (!selected || selected.kind !== "target") return false;
    selected.item.shadowPreset = preset;
    return true;
  }

  function hitTest(
    screenX: number,
    screenY: number,
    camera: DevHitTestCamera,
    options?: Partial<HitTestOptions>,
  ): DevSelection {
    const minTapSizeCssPx =
      options?.minTapSizeCssPx ?? DEFAULT_MIN_TAP_SIZE_CSS_PX;

    let best: DevSelection = null;
    let bestDistSq = Number.POSITIVE_INFINITY;
    let bestZIndex = Number.NEGATIVE_INFINITY;

    const candidates: Array<{
      kind: "target" | "cutout";
      id: string;
      x: number;
      y: number;
      width: number;
      height: number;
      zIndex: number;
    }> = [
      ...editableScene.targets.map((target) => ({
        kind: "target" as const,
        id: target.id,
        x: target.x,
        y: target.y,
        width: target.width,
        height: target.height,
        zIndex: target.zIndex,
      })),
      ...editableScene.cutouts.map((cutout) => ({
        kind: "cutout" as const,
        id: cutout.id,
        x: cutout.x,
        y: cutout.y,
        width: cutout.width,
        height: cutout.height,
        zIndex: cutout.zIndex,
      })),
    ];

    for (const candidate of candidates) {
      const cx = candidate.x * camera.sceneWidth;
      const cy = candidate.y * camera.sceneHeight;
      const w = candidate.width * camera.sceneWidth;
      const h = candidate.height * camera.sceneHeight;

      const screenCenter = camera.sceneToScreen(cx, cy);
      const screenW = Math.max(w * camera.state.scale, minTapSizeCssPx);
      const screenH = Math.max(h * camera.state.scale, minTapSizeCssPx);

      const dx = screenX - screenCenter.x;
      const dy = screenY - screenCenter.y;

      if (Math.abs(dx) <= screenW / 2 && Math.abs(dy) <= screenH / 2) {
        const distSq = dx * dx + dy * dy;
        if (
          distSq < bestDistSq ||
          (distSq === bestDistSq && candidate.zIndex > bestZIndex)
        ) {
          bestDistSq = distSq;
          bestZIndex = candidate.zIndex;
          best = { kind: candidate.kind, id: candidate.id };
        }
      }
    }

    return best;
  }

  function exportSceneJson(): string {
    const validated = validateSceneDefinition(editableScene);
    return JSON.stringify(validated, null, 2);
  }

  return {
    getScene,
    getSelection,
    getSelectedItem,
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
