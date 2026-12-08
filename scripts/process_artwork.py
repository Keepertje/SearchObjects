"""Local artwork post-processing pipeline for SearchObjects scenes.

Reads lossless PNG masters from `art-masters/<scene>/` (outside the web bundle),
extracts foreground cutouts from the background Scene, removes solid backgrounds
via `rembg` (BiRefNet), trims transparent bounds, resizes to target runtime
dimensions, auto-generates 128x128 Target Tray thumbnails, and exports optimized
WebP runtime assets to `public/scenes/<scene>/`.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

import numpy as np
from PIL import Image
from scipy.ndimage import binary_fill_holes

SCENE_TARGET_SIZE = (3072, 4096)
SPRITE_MAX_SIZE = 512
THUMBNAIL_SIZE = 128
CELEBRATION_MAX_WIDTH = 1200
PAYLOAD_BUDGET_BYTES = 2 * 1024 * 1024  # 2.0 MB upper bound of ~1-2 MB budget


@dataclass(frozen=True)
class CutoutSpec:
    """Crop specification (in source Scene pixel coordinates) for a foreground cutout."""

    name: str
    box: tuple[int, int, int, int]  # (left, top, right, bottom)


DEFAULT_VILLAGE_BAKERY_CUTOUTS: tuple[CutoutSpec, ...] = (
    CutoutSpec(name="bread-basket", box=(82, 700, 258, 976)),
    CutoutSpec(name="cake-boxes", box=(0, 690, 96, 880)),
    CutoutSpec(name="flour-sack", box=(406, 796, 604, 946)),
    CutoutSpec(name="step-stool", box=(598, 804, 784, 1020)),
    CutoutSpec(name="open-drawer", box=(396, 582, 672, 750)),
    CutoutSpec(name="mixing-bowl", box=(284, 408, 410, 526)),
    CutoutSpec(name="jam-jars", box=(200, 64, 308, 160)),
    CutoutSpec(name="cash-register", box=(750, 454, 896, 666)),
)


@dataclass(frozen=True)
class ExportedAsset:
    path: Path
    width: int
    height: int
    size_bytes: int


@dataclass(frozen=True)
class BundleReport:
    assets: tuple[ExportedAsset, ...]
    total_bytes: int

    @property
    def file_count(self) -> int:
        return len(self.assets)

    @property
    def total_mb(self) -> float:
        return self.total_bytes / (1024 * 1024)


def build_rembg_remover(model_name: str = "birefnet-general-lite") -> Callable[[Image.Image], Image.Image]:
    """Lazily construct a rembg background-removal function using BiRefNet."""
    from rembg import new_session, remove

    session = new_session(model_name)

    def _remove(img: Image.Image) -> Image.Image:
        out = remove(img.convert("RGBA"), session=session)
        return out.convert("RGBA")

    return _remove


def clean_alpha_halo(img: Image.Image, min_alpha: int = 10) -> Image.Image:
    """Zero out near-transparent fringe pixels so trimmed bounds are crisp."""
    rgba = img.convert("RGBA")
    arr = np.array(rgba)
    mask = arr[:, :, 3] < min_alpha
    arr[mask] = 0
    return Image.fromarray(arr, mode="RGBA")


def fill_enclosed_holes(
    matted: Image.Image,
    original: Image.Image,
    preserve_dark_ink: bool = True,
) -> Image.Image:
    """Restore enclosed interior holes (e.g. white chef's toque, pastel boxes) from original."""
    matted_arr = np.array(matted.convert("RGBA"))
    orig_arr = np.array(original.convert("RGBA"))

    solid_mask = matted_arr[:, :, 3] > 20
    if preserve_dark_ink:
        # On pure-white backgrounds, dark ink outlines are guaranteed foreground.
        orig_luma = (
            0.299 * orig_arr[:, :, 0]
            + 0.587 * orig_arr[:, :, 1]
            + 0.114 * orig_arr[:, :, 2]
        )
        solid_mask = solid_mask | (orig_luma < 150)
    filled_mask = binary_fill_holes(solid_mask)
    hole_mask = filled_mask & (matted_arr[:, :, 3] < 200)

    out_arr = matted_arr.copy()
    out_arr[hole_mask, :3] = orig_arr[hole_mask, :3]
    out_arr[hole_mask, 3] = 255
    return Image.fromarray(out_arr, mode="RGBA")


def trim_alpha(img: Image.Image, padding: int = 4) -> Image.Image:
    """Crop an RGBA image to its non-transparent bounding box with safe padding."""
    rgba = clean_alpha_halo(img)
    alpha = rgba.getchannel("A")
    bbox = alpha.getbbox()
    if bbox is None:
        return rgba
    left, top, right, bottom = bbox
    w, h = rgba.size
    padded = (
        max(0, left - padding),
        max(0, top - padding),
        min(w, right + padding),
        min(h, bottom + padding),
    )
    return rgba.crop(padded)


def fit_within_box(img: Image.Image, max_size: int = SPRITE_MAX_SIZE) -> Image.Image:
    """Downscale an image to fit within max_size x max_size, preserving aspect ratio."""
    w, h = img.size
    if w <= max_size and h <= max_size:
        return img
    scale = min(max_size / w, max_size / h)
    new_w = max(1, round(w * scale))
    new_h = max(1, round(h * scale))
    return img.resize((new_w, new_h), Image.Resampling.LANCZOS)


def make_square_thumbnail(
    img: Image.Image,
    size: int = THUMBNAIL_SIZE,
    padding: int = 6,
) -> Image.Image:
    """Center a trimmed RGBA image inside an exact size x size transparent square."""
    inner_max = max(1, size - 2 * padding)
    trimmed = trim_alpha(img, padding=0)
    w, h = trimmed.size
    scale = min(inner_max / w, inner_max / h)
    new_w = max(1, round(w * scale))
    new_h = max(1, round(h * scale))
    resized = trimmed.resize((new_w, new_h), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    offset_x = (size - new_w) // 2
    offset_y = (size - new_h) // 2
    canvas.paste(resized, (offset_x, offset_y), resized)
    return canvas


def _save_webp(img: Image.Image, dest: Path, quality: int) -> ExportedAsset:
    dest.parent.mkdir(parents=True, exist_ok=True)
    img.save(dest, format="WEBP", quality=quality, method=6)
    return ExportedAsset(
        path=dest,
        width=img.width,
        height=img.height,
        size_bytes=dest.stat().st_size,
    )


def process_scene_bundle(
    masters_dir: Path,
    output_dir: Path,
    cutout_specs: tuple[CutoutSpec, ...] | list[CutoutSpec] = DEFAULT_VILLAGE_BAKERY_CUTOUTS,
    remove_bg_fn: Callable[[Image.Image], Image.Image] | None = None,
    bg_quality: int = 66,
    sprite_quality: int = 85,
    thumb_quality: int = 85,
    celebration_quality: int = 84,
) -> BundleReport:
    """Run the complete artwork post-processing pipeline for a single Scene."""
    if remove_bg_fn is None:
        remove_bg_fn = build_rembg_remover()

    exported: list[ExportedAsset] = []

    # 1. Background Scene (exact 3072 x 4096 WebP)
    scene_src = masters_dir / "scene" / "bakery-scene.png"
    scene_img = Image.open(scene_src).convert("RGB")
    scene_resized = scene_img.resize(SCENE_TARGET_SIZE, Image.Resampling.LANCZOS)
    exported.append(_save_webp(scene_resized, output_dir / "background.webp", quality=bg_quality))

    # 2. Foreground cutouts extracted from the approved Scene
    cutouts_master_dir = masters_dir / "cutouts"
    cutouts_master_dir.mkdir(parents=True, exist_ok=True)
    for spec in cutout_specs:
        crop = scene_img.crop(spec.box)
        # Upscale crop to match the 3072x4096 coordinate scale before matting for crisp edges
        scale_x = SCENE_TARGET_SIZE[0] / scene_img.width
        scale_y = SCENE_TARGET_SIZE[1] / scene_img.height
        upscaled_crop = crop.resize(
            (round(crop.width * scale_x), round(crop.height * scale_y)),
            Image.Resampling.LANCZOS,
        )
        upscaled_crop.save(cutouts_master_dir / f"{spec.name}.png", format="PNG")
        matted = fill_enclosed_holes(
            remove_bg_fn(upscaled_crop),
            upscaled_crop,
            preserve_dark_ink=False,
        )
        trimmed = fit_within_box(trim_alpha(matted), max_size=SPRITE_MAX_SIZE)
        exported.append(
            _save_webp(trimmed, output_dir / "cutouts" / f"{spec.name}.webp", quality=sprite_quality)
        )

    # 3. Character portraits (Target Tray thumbnails), character poses (sprites), and celebration duo
    chars_dir = masters_dir / "characters"
    for png_path in sorted(chars_dir.glob("*.png")):
        stem = png_path.stem
        src_img = Image.open(png_path)
        if stem == "celebration-duo":
            rgb = src_img.convert("RGB")
            if rgb.width > CELEBRATION_MAX_WIDTH:
                ratio = CELEBRATION_MAX_WIDTH / rgb.width
                rgb = rgb.resize(
                    (CELEBRATION_MAX_WIDTH, round(rgb.height * ratio)),
                    Image.Resampling.LANCZOS,
                )
            exported.append(
                _save_webp(rgb, output_dir / "celebration-duo.webp", quality=celebration_quality)
            )
        elif stem.endswith("-portrait"):
            char_name = stem.removesuffix("-portrait")
            matted = fill_enclosed_holes(remove_bg_fn(src_img), src_img)
            thumb = make_square_thumbnail(matted, size=THUMBNAIL_SIZE)
            exported.append(
                _save_webp(thumb, output_dir / "thumbnails" / f"{char_name}.webp", quality=thumb_quality)
            )
        else:
            matted = fill_enclosed_holes(remove_bg_fn(src_img), src_img)
            sprite = fit_within_box(trim_alpha(matted), max_size=SPRITE_MAX_SIZE)
            exported.append(
                _save_webp(sprite, output_dir / "sprites" / f"{stem}.webp", quality=sprite_quality)
            )

    # 4. Hidden Object sprites + auto-generated 128 x 128 Target Tray thumbnails
    objects_dir = masters_dir / "objects"
    for png_path in sorted(objects_dir.glob("*.png")):
        stem = png_path.stem
        src_img = Image.open(png_path)
        matted = remove_bg_fn(src_img)
        trimmed = trim_alpha(matted)
        sprite = fit_within_box(trimmed, max_size=SPRITE_MAX_SIZE)
        exported.append(
            _save_webp(sprite, output_dir / "sprites" / f"{stem}.webp", quality=sprite_quality)
        )
        thumb = make_square_thumbnail(trimmed, size=THUMBNAIL_SIZE)
        exported.append(
            _save_webp(thumb, output_dir / "thumbnails" / f"{stem}.webp", quality=thumb_quality)
        )

    total_bytes = sum(a.size_bytes for a in exported)
    return BundleReport(assets=tuple(exported), total_bytes=total_bytes)


def main() -> None:
    parser = argparse.ArgumentParser(description="Process Village Bakery PNG masters into runtime WebP assets.")
    parser.add_argument("--masters", type=Path, default=Path("art-masters/village-bakery"))
    parser.add_argument("--output", type=Path, default=Path("public/scenes/village-bakery"))
    parser.add_argument("--model", type=str, default="birefnet-general-lite")
    parser.add_argument("--bg-quality", type=int, default=66)
    parser.add_argument("--sprite-quality", type=int, default=85)
    parser.add_argument("--thumb-quality", type=int, default=85)
    parser.add_argument("--celebration-quality", type=int, default=84)
    args = parser.parse_args()

    remover = build_rembg_remover(args.model)
    report = process_scene_bundle(
        masters_dir=args.masters,
        output_dir=args.output,
        remove_bg_fn=remover,
        bg_quality=args.bg_quality,
        sprite_quality=args.sprite_quality,
        thumb_quality=args.thumb_quality,
        celebration_quality=args.celebration_quality,
    )

    print(f"\nExported {report.file_count} WebP assets to {args.output}:")
    for asset in report.assets:
        rel = asset.path.relative_to(args.output)
        kb = asset.size_bytes / 1024
        print(f"  {str(rel):<38} {asset.width:>4}x{asset.height:<4}  {kb:6.1f} KB")
    print(f"\nTotal runtime WebP payload: {report.total_mb:.2f} MB ({report.total_bytes:,} bytes)")
    if report.total_bytes > PAYLOAD_BUDGET_BYTES:
        raise SystemExit(
            f"ERROR: Payload {report.total_mb:.2f} MB exceeds 2.00 MB budget!"
        )


if __name__ == "__main__":
    main()
