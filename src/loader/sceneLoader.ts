import {
  type SceneDefinition,
  validateSceneDefinition,
  validateSceneIndex,
} from "../engine/sceneSchema.ts";

export interface LoadedScene {
  scene: SceneDefinition;
  images: Map<string, CanvasImageSource>;
}

export interface LoadSceneOptions {
  baseUrl?: string;
  sceneId?: string;
  onProgress?: (loaded: number, total: number) => void;
}

function resolveAssetUrl(baseUrl: string, relativePath: string): string {
  const normalizedBase = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  const normalizedPath = relativePath.startsWith("/")
    ? relativePath.slice(1)
    : relativePath;
  return `${normalizedBase}${normalizedPath}`;
}

async function decodeWithImageElement(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = "async";
  img.src = url;

  if (typeof img.decode === "function") {
    try {
      await img.decode();
      return img;
    } catch {
      // Fall through to onload/onerror if decode() rejects on an in-flight load
    }
  }

  if (img.complete && img.naturalWidth > 0) {
    return img;
  }

  return new Promise<HTMLImageElement>((resolve, reject) => {
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to decode image: ${url}`));
  });
}

async function decodeImageOffscreen(url: string): Promise<CanvasImageSource> {
  // Prefer createImageBitmap on raster blobs for off-main-thread decoding;
  // fall back cleanly to HTMLImageElement + img.decode() (required for SVGs in WebKit/Safari).
  if (typeof createImageBitmap === "function") {
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} fetching ${url}`);
      }
      const blob = await response.blob();
      if (blob.type !== "image/svg+xml") {
        return await createImageBitmap(blob);
      }
    } catch {
      // Fall back to HTMLImageElement decoding below
    }
  }

  return decodeWithImageElement(url);
}

export async function loadScene(
  options: LoadSceneOptions = {},
): Promise<LoadedScene> {
  const baseUrl = options.baseUrl ?? import.meta.env.BASE_URL ?? "/";
  const onProgress = options.onProgress;

  // Step 1: Fetch & validate Scene index manifest
  const indexUrl = resolveAssetUrl(baseUrl, "scenes/index.json");
  const indexResponse = await fetch(indexUrl);
  if (!indexResponse.ok) {
    throw new Error(
      `Failed to fetch Scene index (${indexResponse.status}): ${indexUrl}`,
    );
  }
  const indexManifest = validateSceneIndex(await indexResponse.json());

  const targetSceneId = options.sceneId ?? indexManifest.defaultSceneId;
  const entry = indexManifest.scenes.find((s) => s.id === targetSceneId);
  if (!entry) {
    throw new Error(`Scene "${targetSceneId}" not found in Scene index`);
  }

  // Step 2: Fetch & validate Scene definition
  const sceneUrl = resolveAssetUrl(baseUrl, entry.manifestUrl);
  const sceneResponse = await fetch(sceneUrl);
  if (!sceneResponse.ok) {
    throw new Error(
      `Failed to fetch Scene manifest (${sceneResponse.status}): ${sceneUrl}`,
    );
  }
  const scene = validateSceneDefinition(await sceneResponse.json());

  // Step 3: Collect unique image asset paths and decode off-screen with progress reporting
  const assetPaths = new Set<string>([scene.background]);
  for (const target of scene.targets) {
    assetPaths.add(target.sprite);
  }
  for (const cutout of scene.cutouts) {
    assetPaths.add(cutout.sprite);
  }

  const paths = Array.from(assetPaths);
  const total = paths.length;
  let loaded = 0;
  onProgress?.(0, total);

  const images = new Map<string, CanvasImageSource>();

  await Promise.all(
    paths.map(async (assetPath) => {
      const fullUrl = resolveAssetUrl(baseUrl, assetPath);
      const decoded = await decodeImageOffscreen(fullUrl);
      images.set(assetPath, decoded);
      loaded += 1;
      onProgress?.(loaded, total);
    }),
  );

  return { scene, images };
}
