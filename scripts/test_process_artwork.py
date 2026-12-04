"""Tests for the Village Bakery artwork post-processing pipeline."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from PIL import Image

from process_artwork import (
    CutoutSpec,
    fill_enclosed_holes,
    fit_within_box,
    make_square_thumbnail,
    process_scene_bundle,
    trim_alpha,
)


def _make_solid_png(path: Path, size: tuple[int, int], color: tuple[int, int, int, int]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.new("RGBA", size, color).save(path, format="PNG")


def _make_subject_on_white_png(path: Path, size: tuple[int, int] = (600, 600)) -> None:
    """Create a synthetic white-background PNG with a colored square in the center."""
    path.parent.mkdir(parents=True, exist_ok=True)
    img = Image.new("RGBA", size, (255, 255, 255, 255))
    for y in range(150, 450):
        for x in range(100, 500):
            img.putpixel((x, y), (180, 90, 60, 255))
    img.save(path, format="PNG")


def _stub_remove_bg(img: Image.Image) -> Image.Image:
    """Deterministic background remover for tests: turns pure white pixels transparent."""
    rgba = img.convert("RGBA")
    pixels = rgba.load()
    w, h = rgba.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = pixels[x, y]
            if r > 245 and g > 245 and b > 245:
                pixels[x, y] = (0, 0, 0, 0)
    return rgba


class TestArtworkPipeline(unittest.TestCase):
    def test_trim_alpha_crops_transparent_margin_with_padding(self) -> None:
        img = Image.new("RGBA", (200, 200), (0, 0, 0, 0))
        for y in range(50, 100):
            for x in range(60, 120):
                img.putpixel((x, y), (200, 100, 50, 255))

        trimmed = trim_alpha(img, padding=4)
        self.assertEqual(trimmed.size, (68, 58))

    def test_fill_enclosed_holes_restores_interior_white_without_touching_outer_bg(self) -> None:
        # Original: white background with a dark-outlined white box in the center
        orig = Image.new("RGBA", (100, 100), (255, 255, 255, 255))
        for x in range(20, 80):
            for y in range(20, 80):
                if x in (20, 79) or y in (20, 79):
                    orig.putpixel((x, y), (60, 40, 30, 255))

        # Matted: both outer bg and interior white were made transparent
        matted = _stub_remove_bg(orig)
        self.assertEqual(matted.getpixel((50, 50))[3], 0)

        repaired = fill_enclosed_holes(matted, orig)
        # Outer background stays transparent
        self.assertEqual(repaired.getpixel((0, 0))[3], 0)
        # Interior white hole is restored from original
        self.assertEqual(repaired.getpixel((50, 50)), (255, 255, 255, 255))

    def test_fit_within_box_downscales_preserving_aspect_ratio(self) -> None:
        wide = Image.new("RGBA", (1024, 512), (200, 100, 50, 255))
        fitted = fit_within_box(wide, max_size=512)
        self.assertEqual(fitted.size, (512, 256))

        small = Image.new("RGBA", (200, 150), (200, 100, 50, 255))
        kept = fit_within_box(small, max_size=512)
        self.assertEqual(kept.size, (200, 150))

    def test_make_square_thumbnail_returns_exact_128x128_centered(self) -> None:
        sprite = Image.new("RGBA", (400, 200), (120, 180, 90, 255))
        thumb = make_square_thumbnail(sprite, size=128, padding=8)
        self.assertEqual(thumb.size, (128, 128))
        self.assertEqual(thumb.mode, "RGBA")
        # Corners remain transparent, center is opaque
        self.assertEqual(thumb.getpixel((0, 0))[3], 0)
        self.assertEqual(thumb.getpixel((64, 64))[3], 255)

    def test_process_scene_bundle_exports_all_expected_webp_assets(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            masters = root / "art-masters" / "village-bakery"
            out = root / "public" / "scenes" / "village-bakery"

            _make_solid_png(masters / "scene" / "bakery-scene.png", (300, 400), (240, 220, 200, 255))
            _make_subject_on_white_png(masters / "characters" / "louise-portrait.png")
            _make_subject_on_white_png(masters / "characters" / "thelma-portrait.png")
            _make_subject_on_white_png(masters / "characters" / "louise-flour-sack.png")
            _make_subject_on_white_png(masters / "characters" / "thelma-bread-basket.png")
            _make_solid_png(masters / "characters" / "celebration-duo.png", (800, 450), (255, 240, 210, 255))
            _make_subject_on_white_png(masters / "objects" / "rolling-pin.png")
            _make_subject_on_white_png(masters / "objects" / "honey-jar.png")

            cutouts = [CutoutSpec(name="flour-sack", box=(20, 20, 120, 120))]

            report = process_scene_bundle(
                masters_dir=masters,
                output_dir=out,
                cutout_specs=cutouts,
                remove_bg_fn=_stub_remove_bg,
            )

            # Background is exact 3072 x 4096 WebP
            with Image.open(out / "background.webp") as bg:
                self.assertEqual(bg.size, (3072, 4096))

            # Character & object sprites are <= 512 x 512 and transparent
            for sprite_name in (
                "louise-flour-sack.webp",
                "thelma-bread-basket.webp",
                "rolling-pin.webp",
                "honey-jar.webp",
            ):
                with Image.open(out / "sprites" / sprite_name) as sp:
                    self.assertLessEqual(sp.size[0], 512)
                    self.assertLessEqual(sp.size[1], 512)
                    self.assertEqual(sp.mode, "RGBA")

            # Cutout extracted & exported <= 512 x 512
            with Image.open(out / "cutouts" / "flour-sack.webp") as cutout:
                self.assertLessEqual(cutout.size[0], 512)
                self.assertLessEqual(cutout.size[1], 512)

            # Thumbnails: 2 character portraits + 2 auto-shrunk objects, all exact 128 x 128
            for thumb_name in ("louise.webp", "thelma.webp", "rolling-pin.webp", "honey-jar.webp"):
                with Image.open(out / "thumbnails" / thumb_name) as th:
                    self.assertEqual(th.size, (128, 128))

            # Celebration duo exported
            self.assertTrue((out / "celebration-duo.webp").exists())
            self.assertGreater(report.total_bytes, 0)
            self.assertEqual(report.file_count, 11)


if __name__ == "__main__":
    unittest.main()
