# AI Artwork & Composition Pipelines for Hidden-Object Scenes

> Research ticket: [Keepertje/SearchObjects#3](https://github.com/Keepertje/SearchObjects/issues/3)  
> Date: December 2026

## Executive Summary & Recommendation

For a single-**Scene** mobile MVP built with **no artist**, **Approach B (layered background Scene + separately generated transparent sprites)** is the strongest default architecture—specifically using a **hybrid two-tool API workflow** that pairs a 4K-capable scene generator with a native-alpha sprite generator:

1. **Background Scene (4K native):** Generate the detailed illustrated **Scene** at native 4K (`4096×4096` or 16:9 / 3:2 equivalent) using **Google Gemini native image generation** (`gemini-nano-banana-2.1` / `gemini-3-pro-image`, ~$0.076/4K image) or **OpenAI `gpt-image-2`** (custom dimensions up to `3840px` / 8.29 MP).
2. **Canonical Character Sheets + Transparent Sprites:** Generate one locked style/character reference sheet each for **Louise** and **Thelma**, then generate every costumed instance of **Louise**, **Thelma**, and each regular hidden object directly with **native alpha transparency** (`background: "transparent"`, `output_format: "png"` or `"webp"`) via **OpenAI `gpt-image-2`** (up to 16 reference images, high input fidelity by default) or **Ideogram 3.0 Transparent** (or generate on a solid chroma backdrop in Gemini/FLUX and run **BiRefNet** [MIT] for matting).
3. **Avoid the "stickered-on" look:** Generate a small set of foreground occluder cutouts (bushes, table edges, fences) or apply subtle per-sprite drop shadows / color-grading tint in the renderer so sprites sit naturally *inside* the **Scene** rather than floating on top.

**Estimated API cost for a 1-Scene MVP (with 4× iteration budget):** **~$3–$10 total** (no monthly subscription required), achievable in a few hours of scripted API iteration.

---

## 1. Approach A vs. Approach B: Architectural Comparison

### Approach A: Single Flat Illustration (Everything Baked In)

Generate one high-resolution **Scene** containing all regular hidden objects and multiple costumed instances of **Louise** and **Thelma** baked directly into the pixels (either in one shot or via iterative regional inpainting).

* **Visual cohesion (Pros):** Lighting, perspective, line weight, ground contact shadows, and partial occlusion (e.g., **Louise** peeking behind a crate) are naturally unified. No risk of sprites looking "pasted on."
* **Resolution & multi-instance consistency (Cons):** Even at 4K (`4096×4096`), cramming 15–25 small hidden targets plus multiple distinct costumed instances of **Louise** and **Thelma** into one generation causes models to deform small faces/details and drift character appearance across instances. Iterative inpainting (`POST /images/edits` with masks or FLUX inpainting) can fix individual targets, but each edit risks subtle seam shifts or resolution degradation if cropped/re-pasted carelessly.
* **Hitboxes & authoring effort (Cons):** Every hidden target must be manually traced (bounding boxes or polygons) in an authoring tool or coordinate JSON after generation. Moving or resizing a target means re-inpainting the **Scene**.
* **Found-state animations (Cons):** Because the target is baked into the background pixels, you cannot lift, bounce, fade, or remove the object cleanly when tapped—you are limited to overlay effects (e.g., an animated ring, sparkle burst, or checkmark drawn on top).

### Approach B: Layered Background Scene + Composited Sprites

Generate a clean, detailed background **Scene** (with no required targets baked in), then generate **Louise**, **Thelma** (in Scene-matched outfits), and regular hidden objects as separate transparent PNG/WebP sprites composited at runtime (Canvas/WebGL/DOM).

* **Character consistency (Pros):** You generate **Louise** and **Thelma** individually at full sprite resolution (e.g., `1024×1024` downscaled to 128–256px in the **Scene**) while passing their canonical reference sheets and the **Scene**'s style reference. Every instance stays crisp even at maximum mobile zoom.
* **Exact hitboxes & clean animations (Pros):** Sprite placement coordinates and alpha-channel masks give pixel-accurate hit testing automatically—no manual polygon tracing. When found, a sprite can smoothly scale-pop, bounce, glow, desaturate, or fly into a HUD tray without leaving a hole in the background.
* **Iteration & replayability (Pros):** Moving a hidden item, adjusting difficulty, or swapping an outfit takes seconds (JSON coordinate edit) instead of re-generating the **Scene**. You can even randomize spawn points across predefined anchor slots.
* **Visual integration risk (Cons):** Sprites can look "stickered-on" if lighting direction, line weight, saturation, or ground shadows mismatch the background. Mitigations:
  1. Always pass the finished background **Scene** as a style/lighting reference when generating sprites.
  2. Apply a soft ground shadow (elliptical shadow sprite or CSS/Canvas drop shadow) at the sprite's base.
  3. Optionally cut out 3–5 foreground "occluder" layers (e.g., a bush, counter edge, or signpost) from the **Scene** using BiRefNet so sprites can be placed *behind* foreground elements (z-index layering).

### Side-by-Side Summary

| Dimension | Approach A (Flat Baked-In) | Approach B (Background + Sprites) |
| :--- | :--- | :--- |
| **Visual cohesion** | High out of the box | Medium–High (requires style-ref prompting + shadows/occluders) |
| **Character consistency (Louise & Thelma)** | Hard across multiple small instances in one pass; needs per-spot inpainting | High: each instance generated large with locked reference sheets |
| **Zoom clarity on mobile** | Limited by single canvas pixel density (small baked objects blur at 4× zoom) | High: sprites retain crisp edges & detail independent of background resolution |
| **Hitbox authoring** | Manual polygon/bbox tracing per object | Automatic from sprite bounds + alpha mask |
| **Found-state animation** | Overlay-only (ring/glow/checkmark) | Full sprite animations (pop, bounce, fly-to-tray, desaturate) |
| **Layout / difficulty tuning** | Expensive (requires inpainting) | Trivial (edit x/y/scale/z-index in Scene JSON) |
| **1-Scene MVP effort (no artist)** | Medium–High (heavy inpainting + manual hitbox mapping) | Low–Medium (scriptable API generation + simple placement editor) |

---

## 2. First-Party AI Image Tools & APIs Comparison

All capabilities and pricing below are sourced from official vendor documentation as of late 2026.

| Tool / API | Current Models | Max Native Resolution | Character Consistency / Multi-Ref | Native Transparency (Alpha) | API & Pricing (Approx.) | Best Fit Role |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **OpenAI GPT Image** | `gpt-image-2` (2.5/2.6), `gpt-image-1.5` *(Note: `gpt-image-1` shut down Oct 23, 2026)* | `gpt-image-2`: Custom `W×H` (multiples of 16), up to **3840px** edge / **8.29 MP** (4K; >2560×1440 experimental). `gpt-image-1.5`: up to `1536×1024`. | **Up to 16 input reference images** via `POST /images/edits`; high input fidelity by default on `gpt-image-2` (`input_fidelity: "high"` on `1.5`). | **Yes (Native)** via `background: "transparent"` with `output_format: "png"` or `"webp"`. | Token-based: ~$30/M image output tokens, ~$8/M image input tokens (~$0.04–$0.25/image depending on size & quality tier). | **Top pick for Approach B sprites** (native alpha + strong multi-ref consistency) and inpainting edits. |
| **Google Gemini Image & Imagen 4** | `gemini-nano-banana-2.1`, `gemini-3.1-flash-image`, `gemini-3-pro-image`, Imagen 4 / Ultra | **Up to 4K native** (`4096×4096` for 1:1 via `image_size: "4K"`). Imagen 4: up to 2K native + 3K/4K upscaling. | **Up to 14 reference images** (`nano-banana-2.1` / `3.1-flash-image`: up to 10 object + 4 character refs; `3-pro-image`: up to 6 object + 5 character + 3 style refs). | **No native alpha.** Outputs opaque JPEG/PNG; requires solid-color prompt + post-processing matting. | `nano-banana-2.1`: ~$0.034 (1K), ~$0.050 (2K), **~$0.076 (4K)** (50% cheaper via Batch). `3.1-flash-image`: ~$0.067–$0.151. Imagen 4: $0.02–$0.06/img. | **Top pick for 4K background Scenes** (cheapest native 4K + strong multi-turn reasoning & composition). |
| **Black Forest Labs (FLUX)** | `FLUX.2 [pro]`, `[max]`, `[flex]`, `[klein]`; `FLUX 3 Image` | `FLUX.2`: **up to 4 MP** (9 MP combined input+output budget for multi-ref). `FLUX 3 Image`: up to **4K**. | `FLUX.2 [pro]/[max]`: **up to 8 API refs** (10 in playground). `FLUX 3 Image`: **up to 10 refs**. | **No dedicated alpha parameter** on standard generation; relies on editing/erase endpoints or external matting. | `FLUX.2`: $0.014/img (`klein`), $0.03/MP (`pro`), $0.07/MP (`max`). `FLUX 3 Image`: ~$0.048 (1K), ~$0.10 (2K), ~$0.607 (4K). | Strong alternative for stylized backgrounds, outpainting canvas extensions, and high-res editing. |
| **Ideogram** | `Ideogram 3.0` / `3.0 Transparent`; `Ideogram 4.5+` | Multiple preset resolutions across 15 aspect ratios + **2× / 4× API upscale** in the same call. | `3.0`: style references & color palettes (`character_reference_images` accepts 1 char ref on v3 endpoint; multi-angle `@img_1` character anchoring in v4.5+). | **Yes (Native)** via dedicated **Ideogram 3.0 Transparent** endpoint (PNG with alpha; `TURBO`/`DEFAULT`/`QUALITY` speeds). | Transparent: **$0.04–$0.10** (no upscale), $0.16–$0.22 (2×), $0.20–$0.26 (4×). Character ref: $0.10–$0.20. | Great low-cost option for **regular hidden-object sprites** with native alpha + built-in 2×/4× upscale. |
| **Midjourney** | V7 / V8.X (Edit Model) | Base ~1024px; HD mode ~2048px; Creative/Subtle 2× upscalers. | V7: Omni Reference (`--oref`) for characters/creatures/objects. V8.X: Edit Model with **up to 4 reference images**. | **No native alpha.** Opaque raster output only; requires external matting. | **No official public REST API** (web/Discord only). Subscription: $10/mo (Basic, 3.3h Fast) to $30/mo (Standard, 15h Fast + unlimited Relax). Commercial use included (Pro/Mega required >$1M rev). | High illustration aesthetics for manual background exploration, but **poor fit for automated/scripted sprite pipelines**. |

---

## 3. Deep Dive on Key Technical Constraints

### 3.1 Mobile Resolution & Zoom Clarity
* A modern high-DPI smartphone screen (~390×844 CSS px at 3× DPR ≈ `1170×2532` physical px) panning and zooming 3×–4× into a **Scene** needs roughly **3500–4096px** on the long edge to stay sharp without pixelation.
* **WebGL / Mobile Browser Ceiling:** Many mobile GPUs and Safari/iOS WebGL contexts cap single texture dimensions at `4096×4096` (and decoding a single uncompressed 4K RGBA bitmap consumes ~64 MB of RAM). Targeting a **4K (`4096×2730` or `4096×4096`) background Scene** hits the sweet spot: crisp at 3×–4× mobile zoom while fitting safely inside a single GPU texture without requiring deep-zoom tile pyramids for the MVP.
* **Approach B advantage:** Because **Louise**, **Thelma**, and hidden objects are rendered as separate sprites (e.g., authored at `512×512` or `1024×1024` and displayed at ~120–240 world px), they retain 2×–4× supersampled sharpness when the player pinches to zoom in to inspect a costume.

### 3.2 Character Consistency for Louise & Thelma
* **Workflow:** Before generating any **Scene** sprites, generate a **Model Sheet** (front, 3/4, side views on a plain background) for **Louise** and one for **Thelma** establishing exact silhouettes, spine texture, eye style, and proportions.
* **Multi-instance costumed generation:** For each instance in a **Scene** (e.g., **Louise** as a chef, **Louise** holding a beach umbrella, **Thelma** in a raincoat):
  * Pass **3 reference images**: (1) canonical **Louise** or **Thelma** model sheet, (2) the finished **Scene** background (for color palette, line weight, and lighting direction), and (3) optionally a previous costumed instance from the same **Scene** to lock scale/shading.
  * Both **OpenAI `gpt-image-2`** (up to 16 refs) and **Google `gemini-nano-banana-2.1` / `gemini-3-pro-image`** (up to 14 refs, dedicated character slots) natively support this multi-reference pattern in a single API call.

### 3.3 Native Alpha Transparency vs. Matting Post-Processing
* **Native Alpha (Preferred for sprites):** **OpenAI `gpt-image-2`** (`background: "transparent"`, `output_format: "png"`/`"webp"`) and **Ideogram 3.0 Transparent** output true alpha channels directly, avoiding green-spill fringes around hedgehog quills and soft illustrated edges.
* **Post-Processing Matting (If using Gemini, FLUX, or Midjourney, or cutting out Scene occluders):**
  * Prompt the sprite on a flat, high-contrast solid backdrop that does not appear in the sprite (e.g., `#00FF00` or `#FF00FF`).
  * Run **BiRefNet** (open-source, **MIT license** for both code and weights, usable via `rembg` or serverless GPU) for free, commercially safe high-resolution matting—especially strong on fine edges like fur/quills.
  * Avoid self-hosting **Bria RMBG 2.0** weights for commercial products without a paid BRIA license (its Hugging Face weights are **CC BY-NC 4.0**); if using RMBG 2.0 commercially, call a licensed managed API (e.g., BRIA API or fal.ai at ~$0.018/image).

---

## 4. Cost & Effort Estimate for a 1-Scene MVP

Assuming 1 **Scene** with:
* 1 high-res 4K background **Scene** (allow 8 iterations to nail density & composition)
* 2 canonical character model sheets (**Louise** + **Thelma**, 5 iterations each)
* 6 costumed instances (3 **Louise**, 3 **Thelma**, 4 iterations each = 24 calls)
* 12 regular hidden objects (2 iterations each = 24 calls)
* 4 foreground occluder cutouts from the background **Scene** (via BiRefNet)

| Pipeline Option | Background (8× 4K) | Model Sheets (10× 1K) | Costumed Characters (24× 1K) | Regular Objects (24× 1K) | Matting / Post | **Total API Cost** | **Effort (No Artist)** |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Recommended Hybrid (Approach B):** Gemini `nano-banana-2.1` (Scene) + OpenAI `gpt-image-2` (Transparent Sprites) + BiRefNet (Occluders) | ~$0.61 | ~$0.50–$1.00 | ~$2.00–$4.00 | ~$1.00–$2.50 | $0 (BiRefNet MIT) | **~$4–$8** | **Low–Medium** (~4–8 hrs scripted + placement) |
| **All-Gemini + BiRefNet (Approach B):** `nano-banana-2.1` for everything + local BiRefNet matting | ~$0.61 | ~$0.34 | ~$0.82 | ~$0.82 | $0 (BiRefNet MIT) | **~$2.60** | **Medium** (extra matting QA pass for quill edges) |
| **All-OpenAI `gpt-image-2` (Approach B):** Native alpha sprites + 3840px Scene | ~$1.50–$2.50 | ~$0.50–$1.00 | ~$2.00–$4.00 | ~$1.00–$2.50 | $0 | **~$5–$10** | **Low** (single API vendor, native alpha) |
| **Approach A (Flat Baked-In):** 4K Scene + ~20–30 regional inpainting passes (`gpt-image-2` / FLUX) | ~$0.61–$2.00 | ~$0.50 | ~$3.00–$6.00 (inpainting passes) | *(included in inpainting)* | Manual hitbox tracing | **~$4–$9** | **High** (inpaint seam cleanup + manual polygon hitboxes + weaker animations) |

---

## 5. Recommended Pipeline for SearchObjects MVP

1. **Lock the visual style & characters first:** Generate canonical model sheets for **Louise** and **Thelma** in the target illustration style (e.g., *Where's Wally?* / hand-inked storybook gouache with crisp outlines—outlines make sprites read cleanly at mobile scale and simplify matting).
2. **Generate the 4K background Scene:** Use `gemini-nano-banana-2.1` (or `gemini-3-pro-image`) at `4K` with prompts specifying an open, richly detailed isometric or slightly elevated orthographic view with clear walkable/placeable surfaces and *no foreground characters occupying key hiding spots*.
3. **Generate transparent sprites with Scene style reference:** Call `gpt-image-2` (`POST /images/edits` with `background: "transparent"`, `output_format: "webp"` or `"png"`) passing `[character_model_sheet, scene_background]` for each costumed **Louise** / **Thelma**, and `[scene_background]` for each regular hidden object.
4. **Extract 3–5 foreground occluders (optional polish):** Crop key foreground elements (bushes, crates, table edges) from the 4K background and run `BiRefNet` (`rembg`) to create transparent occluder overlays so sprites can tuck realistically behind scenery.
5. **Store placement declaratively:** Save each **Scene**'s sprite list (`id`, `type: "louise" | "thelma" | "object"`, `x`, `y`, `scale`, `rotation`, `zIndex`, `shadow`) in JSON so hitboxes (alpha-tested sprite bounds) and found-state animations work automatically out of the box.

---

## Primary Sources

* **OpenAI Image Generation & Edits API Documentation:** [OpenAI Developers — Image Generation Guide](https://platform.openai.com/docs/guides/image-generation) and [OpenAI API Reference — Images](https://platform.openai.com/docs/api-reference/images) (model specs for `gpt-image-1.5` / `gpt-image-2`, custom resolutions up to 3840px / 8.29 MP, `background: "transparent"`, `output_format`, `input_fidelity`, up to 16 input images, token pricing, and `gpt-image-1` shutdown notice).
* **Google Gemini API & Imagen Documentation:** [Google AI for Developers — Gemini Image Generation](https://ai.google.dev/gemini-api/docs/image-generation) and [Gemini API Pricing](https://ai.google.dev/gemini-api/docs/pricing) (`gemini-nano-banana-2.1`, `gemini-3.1-flash-image`, `gemini-3-pro-image`, Imagen 4 family, `image_size: "4K"`, up to 14 reference images, lack of native alpha channel, per-token/per-image pricing).
* **Black Forest Labs (FLUX) Documentation:** [Black Forest Labs API Docs](https://docs.bfl.ml/) (`FLUX.2` 4 MP limit, 9 MP multi-ref budget, up to 8 API reference images, per-megapixel pricing, `FLUX 3 Image` 4K & 10-ref specs, and FLUX Tools outpainting/inpainting).
* **Ideogram API Documentation:** [Ideogram Developer Docs](https://developer.ideogram.ai/) (`Ideogram 3.0` aspect ratios/resolutions, `Ideogram 3.0 Transparent` alpha PNG endpoint & 2×/4× upscaling pricing, character reference support).
* **Midjourney Documentation:** [Midjourney Official Docs](https://docs.midjourney.com/) (V7 Omni Reference `--oref`, V8.X Edit Model 4-ref workflow, HD/upscale GPU costs, lack of native transparent PNG or official REST API, subscription tiers and commercial revenue threshold).
* **Background Removal & Matting:** [BiRefNet GitHub Repository](https://github.com/ZhengPeng7/BiRefNet) (MIT license), [rembg GitHub Repository](https://github.com/danielgatis/rembg) (MIT wrapper), and [Bria RMBG-2.0 Model Card on Hugging Face](https://huggingface.co/briaai/RMBG-2.0) (CC BY-NC 4.0 license for weights; commercial API via BRIA/fal.ai).
