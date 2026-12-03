# Browser Rendering & Mobile Pan/Zoom Evaluation

**Ticket:** [#5](https://github.com/Keepertje/SearchObjects/issues/5)  
**Context:** Static TypeScript + Vite hidden-object game, mobile-portrait-first (and playable on desktop). Players pan, zoom, and tap illustrated **Scenes** (2K–4K raster artwork) to find everyday hidden objects plus costumed instances of **Louise** and **Thelma**.

---

## Executive Summary & Recommendation

**Primary recommendation for the single-Scene MVP: Viewport-sized Vanilla HTML5 `<canvas>` 2D + Pointer Events camera (0 KB external dependencies).**

Why it wins for a 2K–4K mobile-portrait-first hidden-object **Scene**:
1. **Guaranteed crispness on iOS Safari & Android Chrome:** Drawing the decoded 2K–4K source image via `ctx.drawImage()` into a **viewport-sized** backing store scaled by `window.devicePixelRatio` re-samples directly from full-resolution source pixels at every zoom level. It avoids WebKit's well-documented CSS `transform: scale()` composite-layer blurriness bug.
2. **Safe within WebKit's canvas memory ceiling:** Sizing the `<canvas>` to the *viewport* (not the full 4K artwork) keeps memory tiny (~14 MB on a 430×932 CSS px iPhone at 3× DPR), well below WebKit's 16,777,216 px (4096×4096) single-canvas limit and 256–384 MB aggregate canvas memory budget.
3. **Zero false taps after pan/pinch:** Owning a ~150-line Pointer Events state machine (`activePointers` map + movement slop threshold + multi-touch latch) eliminates accidental misses caused by lifting one finger after a pinch-zoom.
4. **Trivial, resolution-independent hitbox mapping:** Converting screen coordinates to **Scene** coordinates is a 2-line inverse affine transform, supporting polygon/circle/rect hitboxes in natural image pixels or normalized `[0, 1]` coordinates.

**Runner-up (DOM/SVG alternative):** Inline `<svg>` (or `<img>` + `<svg>` overlay) paired with **`@panzoom/panzoom`** (~3.7 KB gzipped, 0 deps) or SVG `viewBox` manipulation. Faster to wire initially and gives native DOM/SVG hit-testing (`getScreenCTM().inverse()`), **but** CSS `transform: scale()` risks WebKit rasterization blurriness on iOS Safari unless mitigated (e.g., sizing the image at native/target resolution or zooming via SVG `viewBox` instead of CSS `transform`). Validate on a real iOS device if choosing this route.

**Future escape hatch (>4K artwork):** If **Scenes** later exceed 4K (e.g., 8K+ panoramas), **OpenSeadragon** (~45–55 KB gzipped) renders onto `<canvas>`, supports Deep Zoom Image (DZI) tiles, and provides built-in tap-vs-drag disambiguation (`canvas-click` with `event.quick`).

---

## Comparison Matrix

| Approach / Library | Gzipped Size | 2K–4K Crispness (iOS Safari) | Pinch-Zoom Support | Tap vs. Drag/Pinch | Hitbox Coordinate Mapping | MVP Complexity |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Vanilla `<canvas>` 2D + Pointer Events** *(Recommended)* | **0 KB** | **Crisp** (`drawImage` at DPR; viewport-sized stays under WebKit limits) | Custom (~150–250 LOC Pointer Events) | **Exact** (custom slop + multi-touch latch) | **Trivial** (2-line inverse affine transform) | Low–Medium |
| **HTML/CSS `<img>` + `@panzoom/panzoom`** | ~3.7 KB | **Risk of blur** (WebKit `transform: scale()` layer cache) | Built-in (Pointer Events, focal point) | Manual (`panzoomchange` / slop wrapper needed) | `getBoundingClientRect()` or `panzoom.getPan()/getScale()` | Low |
| **HTML/CSS + `react-zoom-pan-pinch`** | ~7–10 KB (+ React) | **Risk of blur** (WebKit `translate3d`/`scale` bug) | Built-in | Built-in pan/click guards, tunable | Relative to transformed child | Low (if using React) |
| **HTML/CSS + `@use-gesture/react` (or `/vanilla`)** | ~6–8 KB | Depends on render target | Built-in (handles Safari quirks) | Built-in (`tap` / `filterTaps` option) | Manual (library only outputs gesture state) | Medium |
| **OpenSeadragon** (`<canvas>` + optional DZI) | ~45–55 KB | **Crisp** (`<canvas>` renderer; DZI tiles if >4K) | Built-in (battle-tested mobile) | **Built-in** (`canvas-click` → `event.quick`) | Built-in (`viewportToImageCoordinates`) | Medium (heavier API) |
| **Konva** (`<canvas>` 2D framework) | ~30–35 KB | **Crisp** (viewport-sized stage, DPR-aware) | **Manual** (no built-in pinch recognizer) | Built-in click/tap, but manual during pinch | Built-in scene graph / hit canvas | Medium–High |
| **PixiJS v8** (WebGL/WebGPU) | ~60+ KB (~200 KB min) | **Crisp**, but 4K risks `MAX_TEXTURE_SIZE` (2048–4096) on budget phones | **Manual** (or `pixi-viewport`) | Manual / plugin | Built-in scene graph (`toLocal`) | High (overkill) |
| **Inline `<svg>` (`<image>` + vector hitboxes)** | 0 KB (or ~3.7 KB w/ Panzoom) | **Crisp** via `viewBox` zoom; **risk of blur** if using CSS `transform: scale()` | Custom or `@panzoom/panzoom` | Manual slop + multi-touch latch | **Native** (`getScreenCTM().inverse()` + DOM hit-test) | Low–Medium |

---

## Detailed Evaluation by Approach

### Approach A: HTML/CSS (`<img>` + Overlays + Pan/Zoom Library)

How it works: Render the **Scene** as an `<img>` inside a container with positioned overlay elements (HTML `<div>` or `<svg>` hitboxes/markers), and apply CSS `transform: translate(...) scale(...)` via a gesture library.

#### Libraries Evaluated
- **`@panzoom/panzoom`** (`timmywil/panzoom`): ~3.7 KB gzipped, zero dependencies, TypeScript types included. Uses native Pointer Events by default, supports focal-point pinch-zoom, boundary clamping (`contain: 'inside' | 'outside'`), element exclusion (`exclude` / `excludeClass`), and lifecycle events (`panzoomstart`, `panzoomchange`, `panzoomend`). Works on both HTML and SVG elements.
- **`react-zoom-pan-pinch`** (`BetterTyped/react-zoom-pan-pinch`): ~7–10 KB gzipped, React-only. Provides `<TransformWrapper>` / `<TransformComponent>` with pinch, wheel, double-click, and bounds clamping. However, GitHub issues document WebKit/Safari blurry-image scaling when using `translate3d` hardware-accelerated transforms.
- **`@use-gesture/react` / `@use-gesture/vanilla`** (`pmndrs/use-gesture`): ~6–8 KB gzipped. Handles pointer, touch, wheel, and Safari gesture quirks cleanly, and includes tap filtering. It is a gesture *recognizer* only—you still supply the camera math, clamping, and renderer.
- **OpenSeadragon** (`openseadragon/openseadragon`): ~45–55 KB gzipped, zero dependencies. Technically renders on `<canvas>` (with HTML overlay support via `addOverlay`). Supports plain single images (`tileSources: { type: 'image', url }`) as well as Deep Zoom Image (DZI) pyramids. Exposes `canvas-click` with `event.quick` (true only for a quick tap, false after a drag) and `viewer.viewport.viewportToImageCoordinates(viewer.viewport.pointFromPixel(event.position))`. Strongest off-the-shelf option if **Scenes** grow beyond 4K, but heavy and viewer-centric for a single-**Scene** 2K–4K MVP.

#### Key Trade-offs for HTML/CSS
- **iOS Safari crispness risk:** When WebKit promotes a CSS-transformed element to a compositing layer (`translate3d`, `will-change`, or active `scale()`), it often rasterizes the element at its initial unscaled layout box and stretches that bitmap when zoomed in, producing blurry artwork on Retina screens. Workarounds (laying out the `<img>` at full native dimensions and scaling *down* initially, or avoiding 3D transforms) are fragile across WebKit versions.
- **Tap vs. drag/pinch:** `@panzoom/panzoom` does not suppress native `click` events after a drag or pinch out of the box; you must track whether movement/pinch occurred between `pointerdown` and `pointerup` before accepting a tap as a guess.

---

### Approach B: HTML5 `<canvas>` (Vanilla, Konva, PixiJS)

How it works: Maintain a single `<canvas>` sized to the **viewport** (CSS `width`/`height` matching the viewport; backing store `width = Math.round(cssW * dpr)`, `height = Math.round(cssH * dpr)`). Load the 2K–4K **Scene** artwork into an `HTMLImageElement` (or `ImageBitmap`), and redraw only when the camera `(x, y, scale)` or overlay state changes (`requestAnimationFrame` with a dirty flag).

#### 1. Vanilla `<canvas>` 2D + Pointer Events *(Recommended)*
- **Crispness:** On every frame, `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)` followed by `ctx.translate(panX, panY); ctx.scale(scale, scale); ctx.drawImage(sceneImg, 0, 0)` samples directly from the full-resolution decoded 2K–4K image into physical device pixels. Zero WebKit CSS-layer blur.
- **Memory safety on iOS Safari:** WebKit enforces a maximum single-canvas area of **16,777,216 pixels** ($4096 \times 4096$, ~64 MB RGBA) and an aggregate per-page canvas memory limit of **256–384 MB** depending on device RAM; exceeding it causes `getContext('2d')` to fail or logs `Total canvas memory use exceeds the maximum limit`. Because a viewport-sized canvas on an iPhone 15 Pro Max (`430 × 932` CSS px at `3×` DPR) is only `1290 × 2796 ≈ 3.6M px` (~14.4 MB), it stays safely under WebKit's limits even with a 4K source image. (Cap `dpr = Math.min(window.devicePixelRatio || 1, 3)` as a safety guard.)
- **Coordinate mapping:**
  ```ts
  // Screen (client) -> Scene natural image coordinates
  const rect = canvas.getBoundingClientRect();
  const sceneX = (clientX - rect.left - panX) / scale;
  const sceneY = (clientY - rect.top - panY) / scale;
  ```
  Hit-testing against polygons (ray-casting point-in-polygon), circles, or rects takes microseconds for dozens of hidden objects.
- **Bundle size & simplicity:** 0 KB external runtime dependencies. Fits a static TypeScript + Vite app cleanly with no framework lock-in.

#### 2. Konva (`konvajs/konva`)
- ~30–35 KB gzipped. Provides a 2D `<canvas>` scene graph with built-in shape hit-detection and DPR support.
- **Limitation:** Per Konva's official mobile docs, Konva does **not** include built-in multi-touch pinch-to-zoom; developers must still write manual two-finger `touchmove` distance/midpoint math (or attach a gesture library). Adding 30+ KB without getting pinch-zoom or tap-vs-pinch disambiguation for free makes it poor value for a single-**Scene** MVP.

#### 3. PixiJS v8 (`pixijs/pixijs`)
- Unified `pixi.js` package with tree-shaking (~200 KB minified baseline / ~60+ KB gzipped). WebGL/WebGPU accelerated.
- **Limitations:** No built-in pinch-zoom (requires `pixi-viewport` or custom pointer math). Furthermore, WebGL enforces hardware `MAX_TEXTURE_SIZE` (`gl.getParameter(gl.MAX_TEXTURE_SIZE)`), which is `2048` or `4096` on older/budget Android devices—a raw 4K background sprite can fail to upload or exhaust VRAM unless manually sliced into tiled textures or GPU-compressed (ASTC/ETC2). Unnecessary complexity for a static 2D hidden-object **Scene**.

---

### Approach C: Inline `<svg>`

How it works: Place an `<image href="scene.webp" width="3840" height="2160" />` inside an `<svg viewBox="0 0 3840 2160">`, with vector hitboxes (`<polygon>`, `<circle>`, `<rect>`) and found-item markers in the exact same coordinate space.

- **Coordinate mapping:** Best-in-class natively. `new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse())` converts screen coordinates to exact **Scene** coordinates regardless of `viewBox`, `preserveAspectRatio`, or viewport resize. Vector hitboxes also receive native pointer events.
- **Crispness caveat:**
  - Zooming by mutating the SVG `viewBox` attribute keeps both the raster `<image>` and vector overlays sharp (no CSS `transform: scale()` bitmap stretching), **but** mutating `viewBox` on every touchmove frame can trigger heavier layout/paint work on mobile browsers than a `<canvas>` draw call.
  - Zooming via CSS `transform` (e.g., `@panzoom/panzoom`) is fast on the compositor thread, **but** re-introduces the same iOS Safari WebKit layer-rasterization blurriness risk as Approach A.
- **Verdict:** Strong runner-up if we want declarative vector hitboxes and DOM-based accessibility/styling for markers, provided we test `viewBox`-driven pan/zoom frame rates on a real iOS Safari device.

---

## Cross-Cutting Mobile Platform Requirements (iOS Safari & Android Chrome)

Regardless of rendering approach, the following browser-level rules are required for reliable mobile play:

1. **Prevent browser gesture hijacking:**
   - Apply `touch-action: none;` on the **Scene** viewport element so the browser yields single-finger pan and two-finger pinch to Pointer Events instead of firing `pointercancel` and zooming/scrolling the page. (Supported in Safari/iOS Safari since iOS 13 and all modern Android Chrome versions.)
   - Apply `overscroll-behavior: none;` on `html, body` and the game container to suppress pull-to-refresh and iOS rubber-band bounce.
   - Apply `user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;` to prevent long-press text selection or image save sheets.
   - Keep `touch-action: manipulation;` on HUD buttons (item list, zoom reset) to remove double-tap zoom delay without blocking accessibility.
2. **Full-viewport sizing without Safari toolbar clipping:**
   - Use `height: 100dvh;` (Dynamic Viewport Height) rather than `100vh` so the **Scene** and HUD adapt cleanly as iOS Safari's address bar expands and collapses.
3. **Tap vs. drag/pinch disambiguation state machine:**
   - Track active pointers in a `Map<number, { startX, startY, x, y }>` keyed by `event.pointerId` (using `setPointerCapture(event.pointerId)` on `pointerdown`).
   - Maintain a `gestureActive` boolean latched `true` whenever:
     - `activePointers.size >= 2` (pinch/two-finger pan), OR
     - single-pointer travel exceeds a slop threshold of **8–10 CSS px** (`Math.hypot(dx, dy) > 9`).
   - Only register a **Scene** tap on `pointerup` when `activePointers.size === 0` (all fingers lifted) **and** `!gestureActive`. Reset `gestureActive = false` only after all pointers are up.
   - This guarantees that lifting one finger slightly before the other at the end of a pinch **never** triggers an accidental tap/miss.
4. **Desktop parity:**
   - Support mouse drag to pan (same Pointer Events code), `wheel` event (with `{ passive: false }`, `preventDefault()`) for focal-point zoom around the cursor (normalizing `ctrlKey` trackpad pinch on macOS Safari/Chrome), and double-tap/double-click or HUD `+`/`-`/reset buttons.
5. **Image decoding & format:**
   - Serve **Scene** artwork as WebP/AVIF (with PNG/JPEG fallback if needed) and call `await img.decode()` before first render so decoding does not jank the first pan/zoom frame.

---

## Primary Sources

- **MDN Web Docs — `touch-action` CSS property:** https://developer.mozilla.org/en-US/docs/Web/CSS/touch-action
- **MDN Web Docs — Pointer Events: Pinch zoom gestures:** https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events/Pinch_zoom_gestures
- **MDN Web Docs — `SVGGraphicsElement.getScreenCTM()`:** https://developer.mozilla.org/en-US/docs/Web/API/SVGGraphicsElement/getScreenCTM
- **MDN Web Docs — `Window.devicePixelRatio` (HiDPI canvas scaling):** https://developer.mozilla.org/en-US/docs/Web/API/Window/devicePixelRatio
- **MDN Web Docs — `overscroll-behavior` CSS property:** https://developer.mozilla.org/en-US/docs/Web/CSS/overscroll-behavior
- **MDN Web Docs — CSS Viewport Units (`dvh`):** https://developer.mozilla.org/en-US/docs/Web/CSS/length#viewport-percentage_lengths
- **`@panzoom/panzoom` (GitHub / official docs):** https://github.com/timmywil/panzoom
- **`react-zoom-pan-pinch` (GitHub):** https://github.com/BetterTyped/react-zoom-pan-pinch
- **`@use-gesture` (GitHub / official docs):** https://github.com/pmndrs/use-gesture
- **OpenSeadragon (official docs — `Viewer` events & overlays):** https://openseadragon.github.io/docs/OpenSeadragon.Viewer.html
- **Konva (official docs — Multi-touch Scale Stage):** https://konvajs.org/docs/sandbox/Multi-touch_Scale_Stage.html
- **PixiJS v8 (official docs & GitHub):** https://pixijs.com/8.x/guides / https://github.com/pixijs/pixijs
- **WebGL2 Fundamentals — Hardware limits (`MAX_TEXTURE_SIZE`):** https://webgl2fundamentals.org/webgl/lessons/webgl-qna-what-is-the-maximum-texture-size.html
- **WebKit / iOS Safari Canvas Size & Memory Limits (PQINA empirical reference):** https://pqina.nl/blog/total-canvas-memory-use-exceeds-the-maximum-limit/
