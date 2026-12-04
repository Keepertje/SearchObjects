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

export function resolveAssetUrl(baseUrl: string, relativePath: string): string {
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
  // SVGs are decoded directly via HTMLImageElement + img.decode() to avoid
  // a redundant fetch and WebKit createImageBitmap SVG limitations.
  if (typeof createImageBitmap === "function" && !/\.svg(?:$|\?)/i.test(url)) {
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

async function fetchJson(url: string, label: string): Promise<unknown> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch ${label} (${response.status}): ${url}`);
  }
  return response.json();
}

export async function loadScene(
  options: LoadSceneOptions = {},
): Promise<LoadedScene> {
  const baseUrl = options.baseUrl ?? import.meta.env.BASE_URL ?? "/";
  const onProgress = options.onProgress;

  // Step 1: Fetch & validate Scene index manifest
  const indexUrl = resolveAssetUrl(baseUrl, "scenes/index.json");
  const indexManifest = validateSceneIndex(
    await fetchJson(indexUrl, "Scene index"),
  );

  const targetSceneId = options.sceneId ?? indexManifest.defaultSceneId;
  const entry = indexManifest.scenes.find((s) => s.id === targetSceneId);
  if (!entry) {
    throw new Error(`Scene "${targetSceneId}" not found in Scene index`);
  }

  // Step 2: Fetch & validate Scene definition
  const sceneUrl = resolveAssetUrl(baseUrl, entry.manifestUrl);
  const scene = validateSceneDefinition(
    await fetchJson(sceneUrl, "Scene manifest"),
  );

  // Step 3: Collect unique image asset paths and decode off-screen with progress reporting
  const assetPaths = new Set<string>([scene.background]);
  for (const entry of scene.trayEntries) {
    assetPaths.add(entry.thumbnail);
  }
  for (const target of scene.targets) {
    assetPaths.add(target.sprite);
  }
  for (const cutout of scene.cutouts) {
    assetPaths.add(cutout.sprite);
  }
  for (const decoy of scene.decoys ?? []) {
    assetPaths.add(decoy.sprite);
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
