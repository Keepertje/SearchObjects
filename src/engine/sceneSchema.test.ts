import { describe, expect, it } from "vitest";
import indexManifestJson from "../../public/scenes/index.json";
import villageBakerySceneJson from "../../public/scenes/village-bakery/scene.json";
import {
  validateSceneDefinition,
  validateSceneIndex,
} from "./sceneSchema.ts";

function makeValidScene() {
  return {
    id: "village-bakery",
    title: "Village Bakery & Café",
    width: 3072,
    height: 4096,
    background: "scenes/village-bakery/background.svg",
    trayEntries: [
      {
        id: "louise",
        label: "Louise",
        thumbnail: "scenes/village-bakery/sprites/louise.svg",
        pinned: true,
        kind: "character",
        count: 1,
      },
      {
        id: "cupcake",
        label: "Cupcake",
        thumbnail: "scenes/village-bakery/sprites/cupcake.svg",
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
        sprite: "scenes/village-bakery/sprites/louise.svg",
        x: 0.22,
        y: 0.29,
        width: 0.065,
        height: 0.055,
        rotation: 0,
        shadowPreset: "soft",
        zIndex: 10,
      },
      {
        id: "cupcake-1",
        trayEntryId: "cupcake",
        label: "Strawberry Cupcake",
        sprite: "scenes/village-bakery/sprites/cupcake.svg",
        x: 0.47,
        y: 0.56,
        width: 0.044,
        height: 0.042,
        rotation: -5,
        shadowPreset: "subtle",
        zIndex: 10,
      },
    ],
    cutouts: [
      {
        id: "flour-sack",
        label: "Flour Sack",
        sprite: "scenes/village-bakery/cutouts/flour-sack.svg",
        x: 0.22,
        y: 0.315,
        width: 0.095,
        height: 0.06,
        zIndex: 20,
      },
    ],
  };
}

describe("validateSceneIndex", () => {
  it("accepts a valid Scene index manifest", () => {
    const manifest = validateSceneIndex({
      defaultSceneId: "village-bakery",
      scenes: [
        {
          id: "village-bakery",
          title: "Village Bakery & Café",
          manifestUrl: "scenes/village-bakery/scene.json",
        },
      ],
    });

    expect(manifest.defaultSceneId).toBe("village-bakery");
    expect(manifest.scenes).toHaveLength(1);
    expect(manifest.scenes[0]?.manifestUrl).toBe("scenes/village-bakery/scene.json");
  });

  it("rejects a Scene index whose defaultSceneId is missing from scenes", () => {
    expect(() =>
      validateSceneIndex({
        defaultSceneId: "missing-scene",
        scenes: [
          {
            id: "village-bakery",
            title: "Village Bakery & Café",
            manifestUrl: "scenes/village-bakery/scene.json",
          },
        ],
      }),
    ).toThrow(/defaultSceneId/i);
  });
});

describe("validateSceneDefinition", () => {
  it("accepts a valid normalized 0.0-1.0 three-part Scene schema", () => {
    const scene = validateSceneDefinition(makeValidScene());
    expect(scene.id).toBe("village-bakery");
    expect(scene.trayEntries).toHaveLength(2);
    expect(scene.targets).toHaveLength(2);
    expect(scene.cutouts).toHaveLength(1);
  });

  it("rejects Target coordinates or dimensions outside 0.0-1.0", () => {
    const outOfRangeX = makeValidScene();
    outOfRangeX.targets[0]!.x = 1.2;
    expect(() => validateSceneDefinition(outOfRangeX)).toThrow(/0\.0.*1\.0|normalized/i);

    const zeroWidth = makeValidScene();
    zeroWidth.targets[0]!.width = 0;
    expect(() => validateSceneDefinition(zeroWidth)).toThrow(/width/i);

    const outOfRangeCutout = makeValidScene();
    outOfRangeCutout.cutouts[0]!.y = -0.1;
    expect(() => validateSceneDefinition(outOfRangeCutout)).toThrow(/0\.0.*1\.0|normalized/i);
  });

  it("rejects Targets referencing an unknown trayEntryId or mismatched tray counts", () => {
    const unknownTray = makeValidScene();
    unknownTray.targets[0]!.trayEntryId = "nonexistent";
    expect(() => validateSceneDefinition(unknownTray)).toThrow(/trayEntryId/i);

    const badCount = makeValidScene();
    badCount.trayEntries[0]!.count = 3;
    expect(() => validateSceneDefinition(badCount)).toThrow(/count/i);
  });

  it("rejects missing required assets and duplicate IDs", () => {
    const missingBg = makeValidScene();
    missingBg.background = "   ";
    expect(() => validateSceneDefinition(missingBg)).toThrow(/background/i);

    const duplicateTarget = makeValidScene();
    duplicateTarget.targets[1]!.id = "louise-1";
    expect(() => validateSceneDefinition(duplicateTarget)).toThrow(/duplicate/i);
  });

  it("accepts optional non-clickable decoy sprites and rejects invalid decoy fields", () => {
    const withDecoys = {
      ...makeValidScene(),
      decoys: [
        {
          id: "pastry-brush-1",
          label: "Pastry Brush",
          sprite: "scenes/village-bakery/sprites/pastry-brush.webp",
          x: 0.32,
          y: 0.34,
          width: 0.04,
          height: 0.03,
          rotation: 15,
          shadowPreset: "subtle",
          zIndex: 10,
        },
      ],
    };
    const scene = validateSceneDefinition(withDecoys);
    expect(scene.decoys).toHaveLength(1);
    expect(scene.decoys?.[0]?.id).toBe("pastry-brush-1");
    expect(scene.decoys?.[0]?.rotation).toBe(15);

    const dupDecoy = {
      ...withDecoys,
      decoys: [withDecoys.decoys[0], { ...withDecoys.decoys[0] }],
    };
    expect(() => validateSceneDefinition(dupDecoy)).toThrow(/duplicate decoy id/i);

    const badShadow = {
      ...withDecoys,
      decoys: [{ ...withDecoys.decoys[0], shadowPreset: "neon" }],
    };
    expect(() => validateSceneDefinition(badShadow)).toThrow(/shadowPreset/i);
  });

  it("validates the production Village Bakery Scene, counts, and on-disk asset references", () => {
    const index = validateSceneIndex(indexManifestJson);
    expect(index.defaultSceneId).toBe("village-bakery");

    const scene = validateSceneDefinition(villageBakerySceneJson);
    expect(scene.id).toBe("village-bakery");
    expect(scene.width / scene.height).toBeCloseTo(3 / 4, 5);
    expect(scene.background).toBe("scenes/village-bakery/background.webp");

    // 18 Targets: 3 Louise, 3 Thelma, 12 Hidden Objects
    expect(scene.targets).toHaveLength(18);
    expect(scene.targets.filter((t) => t.trayEntryId === "louise")).toHaveLength(
      3,
    );
    expect(scene.targets.filter((t) => t.trayEntryId === "thelma")).toHaveLength(
      3,
    );
    expect(
      scene.trayEntries.filter((e) => e.kind === "hidden-object"),
    ).toHaveLength(12);

    // 4-12 foreground cutouts
    expect(scene.cutouts.length).toBeGreaterThanOrEqual(4);
    expect(scene.cutouts.length).toBeLessThanOrEqual(12);

    // Every referenced asset exists in public/
    const bundledAssets = new Set(
      Object.keys(
        import.meta.glob("../../public/scenes/village-bakery/**/*.webp"),
      ).map((filePath) => filePath.replace(/^(\.\.\/)+public\//, "")),
    );
    const assetPaths = new Set<string>([
      scene.background,
      ...scene.trayEntries.map((entry) => entry.thumbnail),
      ...scene.targets.map((target) => target.sprite),
      ...scene.cutouts.map((cutout) => cutout.sprite),
      ...(scene.decoys ?? []).map((decoy) => decoy.sprite),
    ]);

    for (const assetPath of assetPaths) {
      expect(
        bundledAssets.has(assetPath),
        `Expected asset "${assetPath}" to exist in public/`,
      ).toBe(true);
    }
  });
});
