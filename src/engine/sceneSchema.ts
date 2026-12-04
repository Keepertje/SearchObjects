export type TrayEntryKind = "character" | "hidden-object";
export type ShadowPreset = "none" | "subtle" | "soft" | "grounded";

export interface SceneIndexEntry {
  id: string;
  title: string;
  manifestUrl: string;
}

export interface SceneIndexManifest {
  defaultSceneId: string;
  scenes: SceneIndexEntry[];
}

export interface TrayEntry {
  id: string;
  label: string;
  thumbnail: string;
  pinned: boolean;
  kind: TrayEntryKind;
  count: number;
}

export interface TargetPlacement {
  id: string;
  trayEntryId: string;
  label: string;
  sprite: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  shadowPreset: ShadowPreset;
  zIndex: number;
}

export interface ForegroundCutout {
  id: string;
  label: string;
  sprite: string;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
}

export interface DecoyPlacement {
  id: string;
  label: string;
  sprite: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  shadowPreset: ShadowPreset;
  zIndex: number;
}

export interface SceneDefinition {
  id: string;
  title: string;
  width: number;
  height: number;
  background: string;
  trayEntries: TrayEntry[];
  targets: TargetPlacement[];
  cutouts: ForegroundCutout[];
  decoys?: DecoyPlacement[];
}

const VALID_TRAY_KINDS = new Set<TrayEntryKind>(["character", "hidden-object"]);
const VALID_SHADOW_PRESETS = new Set<ShadowPreset>([
  "none",
  "subtle",
  "soft",
  "grounded",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertNonEmptyString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Invalid Scene schema: "${field}" must be a non-empty string`);
  }
  return value.trim();
}

function assertFiniteNumber(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Invalid Scene schema: "${field}" must be a finite number`);
  }
  return value;
}

function assertPositiveNumber(value: unknown, field: string): number {
  const num = assertFiniteNumber(value, field);
  if (num <= 0) {
    throw new Error(`Invalid Scene schema: "${field}" must be greater than 0`);
  }
  return num;
}

function assertNormalizedCoord(value: unknown, field: string): number {
  const num = assertFiniteNumber(value, field);
  if (num < 0 || num > 1) {
    throw new Error(
      `Invalid Scene schema: "${field}" must be normalized within 0.0–1.0 (got ${num})`,
    );
  }
  return num;
}

function assertNormalizedSize(value: unknown, field: string): number {
  const num = assertFiniteNumber(value, field);
  if (num <= 0 || num > 1) {
    throw new Error(
      `Invalid Scene schema: "${field}" must be normalized within (0.0, 1.0] (got ${num})`,
    );
  }
  return num;
}

export function validateSceneIndex(data: unknown): SceneIndexManifest {
  if (!isRecord(data)) {
    throw new Error("Invalid Scene index: root must be an object");
  }

  const defaultSceneId = assertNonEmptyString(
    data["defaultSceneId"],
    "defaultSceneId",
  );

  if (!Array.isArray(data["scenes"]) || data["scenes"].length === 0) {
    throw new Error("Invalid Scene index: scenes must be a non-empty array");
  }

  const seenIds = new Set<string>();
  const scenes: SceneIndexEntry[] = data["scenes"].map((raw, idx) => {
    if (!isRecord(raw)) {
      throw new Error(`Invalid Scene index: scenes[${idx}] must be an object`);
    }
    const id = assertNonEmptyString(raw["id"], `scenes[${idx}].id`);
    if (seenIds.has(id)) {
      throw new Error(`Invalid Scene index: duplicate scene id "${id}"`);
    }
    seenIds.add(id);

    return {
      id,
      title: assertNonEmptyString(raw["title"], `scenes[${idx}].title`),
      manifestUrl: assertNonEmptyString(
        raw["manifestUrl"],
        `scenes[${idx}].manifestUrl`,
      ),
    };
  });

  if (!seenIds.has(defaultSceneId)) {
    throw new Error(
      `Invalid Scene index: defaultSceneId "${defaultSceneId}" does not match any entry in scenes`,
    );
  }

  return { defaultSceneId, scenes };
}

export function validateSceneDefinition(data: unknown): SceneDefinition {
  if (!isRecord(data)) {
    throw new Error("Invalid Scene schema: root must be an object");
  }

  const id = assertNonEmptyString(data["id"], "id");
  const title = assertNonEmptyString(data["title"], "title");
  const width = assertPositiveNumber(data["width"], "width");
  const height = assertPositiveNumber(data["height"], "height");
  const background = assertNonEmptyString(data["background"], "background");

  if (!Array.isArray(data["trayEntries"]) || data["trayEntries"].length === 0) {
    throw new Error("Invalid Scene schema: trayEntries must be a non-empty array");
  }
  if (!Array.isArray(data["targets"]) || data["targets"].length === 0) {
    throw new Error("Invalid Scene schema: targets must be a non-empty array");
  }
  if (!Array.isArray(data["cutouts"])) {
    throw new Error("Invalid Scene schema: cutouts must be an array");
  }

  const trayMap = new Map<string, TrayEntry>();
  const trayEntries: TrayEntry[] = data["trayEntries"].map((raw, idx) => {
    if (!isRecord(raw)) {
      throw new Error(`Invalid Scene schema: trayEntries[${idx}] must be an object`);
    }
    const entryId = assertNonEmptyString(raw["id"], `trayEntries[${idx}].id`);
    if (trayMap.has(entryId)) {
      throw new Error(`Invalid Scene schema: duplicate trayEntry id "${entryId}"`);
    }
    const label = assertNonEmptyString(raw["label"], `trayEntries[${idx}].label`);
    const thumbnail = assertNonEmptyString(
      raw["thumbnail"],
      `trayEntries[${idx}].thumbnail`,
    );
    if (typeof raw["pinned"] !== "boolean") {
      throw new Error(
        `Invalid Scene schema: trayEntries[${idx}].pinned must be a boolean`,
      );
    }
    const kind = raw["kind"];
    if (typeof kind !== "string" || !VALID_TRAY_KINDS.has(kind as TrayEntryKind)) {
      throw new Error(
        `Invalid Scene schema: trayEntries[${idx}].kind must be "character" or "hidden-object"`,
      );
    }
    const count = assertPositiveNumber(raw["count"], `trayEntries[${idx}].count`);
    if (!Number.isInteger(count)) {
      throw new Error(
        `Invalid Scene schema: trayEntries[${idx}].count must be an integer`,
      );
    }

    const entry: TrayEntry = {
      id: entryId,
      label,
      thumbnail,
      pinned: raw["pinned"],
      kind: kind as TrayEntryKind,
      count,
    };
    trayMap.set(entryId, entry);
    return entry;
  });

  const targetIds = new Set<string>();
  const targetCountByTray = new Map<string, number>();

  const targets: TargetPlacement[] = data["targets"].map((raw, idx) => {
    if (!isRecord(raw)) {
      throw new Error(`Invalid Scene schema: targets[${idx}] must be an object`);
    }
    const targetId = assertNonEmptyString(raw["id"], `targets[${idx}].id`);
    if (targetIds.has(targetId)) {
      throw new Error(`Invalid Scene schema: duplicate target id "${targetId}"`);
    }
    targetIds.add(targetId);

    const trayEntryId = assertNonEmptyString(
      raw["trayEntryId"],
      `targets[${idx}].trayEntryId`,
    );
    if (!trayMap.has(trayEntryId)) {
      throw new Error(
        `Invalid Scene schema: targets[${idx}].trayEntryId "${trayEntryId}" not found in trayEntries`,
      );
    }
    targetCountByTray.set(trayEntryId, (targetCountByTray.get(trayEntryId) ?? 0) + 1);

    const label = assertNonEmptyString(raw["label"], `targets[${idx}].label`);
    const sprite = assertNonEmptyString(raw["sprite"], `targets[${idx}].sprite`);
    const x = assertNormalizedCoord(raw["x"], `targets[${idx}].x`);
    const y = assertNormalizedCoord(raw["y"], `targets[${idx}].y`);
    const w = assertNormalizedSize(raw["width"], `targets[${idx}].width`);
    const h = assertNormalizedSize(raw["height"], `targets[${idx}].height`);
    const rotation =
      raw["rotation"] === undefined
        ? 0
        : assertFiniteNumber(raw["rotation"], `targets[${idx}].rotation`);
    const shadowPreset = raw["shadowPreset"] ?? "subtle";
    if (
      typeof shadowPreset !== "string" ||
      !VALID_SHADOW_PRESETS.has(shadowPreset as ShadowPreset)
    ) {
      throw new Error(
        `Invalid Scene schema: targets[${idx}].shadowPreset "${String(shadowPreset)}" is not valid`,
      );
    }
    const zIndex = assertFiniteNumber(raw["zIndex"], `targets[${idx}].zIndex`);

    return {
      id: targetId,
      trayEntryId,
      label,
      sprite,
      x,
      y,
      width: w,
      height: h,
      rotation,
      shadowPreset: shadowPreset as ShadowPreset,
      zIndex,
    };
  });

  for (const entry of trayEntries) {
    const actualCount = targetCountByTray.get(entry.id) ?? 0;
    if (actualCount !== entry.count) {
      throw new Error(
        `Invalid Scene schema: trayEntry "${entry.id}" declares count ${entry.count}, but ${actualCount} targets reference it`,
      );
    }
  }

  const cutoutIds = new Set<string>();
  const cutouts: ForegroundCutout[] = data["cutouts"].map((raw, idx) => {
    if (!isRecord(raw)) {
      throw new Error(`Invalid Scene schema: cutouts[${idx}] must be an object`);
    }
    const cutoutId = assertNonEmptyString(raw["id"], `cutouts[${idx}].id`);
    if (cutoutIds.has(cutoutId)) {
      throw new Error(`Invalid Scene schema: duplicate cutout id "${cutoutId}"`);
    }
    cutoutIds.add(cutoutId);

    return {
      id: cutoutId,
      label: assertNonEmptyString(raw["label"], `cutouts[${idx}].label`),
      sprite: assertNonEmptyString(raw["sprite"], `cutouts[${idx}].sprite`),
      x: assertNormalizedCoord(raw["x"], `cutouts[${idx}].x`),
      y: assertNormalizedCoord(raw["y"], `cutouts[${idx}].y`),
      width: assertNormalizedSize(raw["width"], `cutouts[${idx}].width`),
      height: assertNormalizedSize(raw["height"], `cutouts[${idx}].height`),
      zIndex: assertFiniteNumber(raw["zIndex"], `cutouts[${idx}].zIndex`),
    };
  });

  let decoys: DecoyPlacement[] | undefined;
  if (data["decoys"] !== undefined) {
    if (!Array.isArray(data["decoys"])) {
      throw new Error("Invalid Scene schema: decoys must be an array");
    }
    const decoyIds = new Set<string>();
    decoys = data["decoys"].map((raw, idx) => {
      if (!isRecord(raw)) {
        throw new Error(`Invalid Scene schema: decoys[${idx}] must be an object`);
      }
      const decoyId = assertNonEmptyString(raw["id"], `decoys[${idx}].id`);
      if (decoyIds.has(decoyId)) {
        throw new Error(`Invalid Scene schema: duplicate decoy id "${decoyId}"`);
      }
      decoyIds.add(decoyId);

      const rotation =
        raw["rotation"] === undefined
          ? 0
          : assertFiniteNumber(raw["rotation"], `decoys[${idx}].rotation`);
      const shadowPreset = raw["shadowPreset"] ?? "subtle";
      if (
        typeof shadowPreset !== "string" ||
        !VALID_SHADOW_PRESETS.has(shadowPreset as ShadowPreset)
      ) {
        throw new Error(
          `Invalid Scene schema: decoys[${idx}].shadowPreset "${String(shadowPreset)}" is not valid`,
        );
      }

      return {
        id: decoyId,
        label: assertNonEmptyString(raw["label"], `decoys[${idx}].label`),
        sprite: assertNonEmptyString(raw["sprite"], `decoys[${idx}].sprite`),
        x: assertNormalizedCoord(raw["x"], `decoys[${idx}].x`),
        y: assertNormalizedCoord(raw["y"], `decoys[${idx}].y`),
        width: assertNormalizedSize(raw["width"], `decoys[${idx}].width`),
        height: assertNormalizedSize(raw["height"], `decoys[${idx}].height`),
        rotation,
        shadowPreset: shadowPreset as ShadowPreset,
        zIndex: assertFiniteNumber(raw["zIndex"], `decoys[${idx}].zIndex`),
      };
    });
  }

  return {
    id,
    title,
    width,
    height,
    background,
    trayEntries,
    targets,
    cutouts,
    ...(decoys !== undefined ? { decoys } : {}),
  };
}
