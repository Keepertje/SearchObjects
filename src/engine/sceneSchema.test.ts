import { describe, expect, it } from "vitest";
import indexManifestJson from "../../public/scenes/index.json";
import villageBakerySceneJson from "../../public/scenes/village-bakery/scene.json";
import { validateSceneDefinition, validateSceneIndex } from "./sceneSchema.ts";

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
    expect(manifest.scenes[0]?.manifestUrl).toBe(
      "scenes/village-bakery/scene.json",
    );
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
    expect(() => validateSceneDefinition(outOfRangeX)).toThrow(
      /0\.0.*1\.0|normalized/i,
    );

    const zeroWidth = makeValidScene();
    zeroWidth.targets[0]!.width = 0;
    expect(() => validateSceneDefinition(zeroWidth)).toThrow(/width/i);

    const outOfRangeCutout = makeValidScene();
    outOfRangeCutout.cutouts[0]!.y = -0.1;
    expect(() => validateSceneDefinition(outOfRangeCutout)).toThrow(
      /0\.0.*1\.0|normalized/i,
    );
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
    expect(() => validateSceneDefinition(duplicateTarget)).toThrow(
      /duplicate/i,
    );
  });

  it("validates the bundled public Scene index and village-bakery placeholder Scene", () => {
    const index = validateSceneIndex(indexManifestJson);
    expect(index.defaultSceneId).toBe("village-bakery");

    const scene = validateSceneDefinition(villageBakerySceneJson);
    expect(scene.id).toBe("village-bakery");
    expect(scene.width / scene.height).toBeCloseTo(3 / 4, 5);
    expect(scene.targets.length).toBeGreaterThan(0);
    expect(scene.cutouts.length).toBeGreaterThan(0);
  });
});
