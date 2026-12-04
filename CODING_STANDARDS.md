# Coding Standards

Review-time judgement calls for SearchObjects. Mechanical formatting, lint, and type rules live in `eslint.config.js`, `.prettierrc`, and `tsconfig.json` — do not duplicate them here.

## Domain language

Use the canonical terms from [`GLOSSARY.md`](GLOSSARY.md) across identifiers, types, comments, and UI copy (`Scene`, `Target`, `Hidden Object`, `Louise`, `Thelma`, `Target Tray`). Replace any avoided synonyms listed in the glossary.

## Module boundaries

- **`src/engine/`** owns pure, deterministic game state, hit testing, schema validation, and camera math (tested under Vitest's `node` environment). Inject time (`now`) and persistence (`StorageAdapter`) as parameters so engine modules stay side-effect free.
- **`src/ui/`, `src/renderer/`, `src/loader/`, and `src/main.ts`** own DOM manipulation, Canvas rendering, `fetch`, and browser storage. Keep business rules in `src/engine/` and wire them from `src/main.ts`.

## Minimal public surface

Export functions, types, and callback options only when consumed by the current change. Remove unused methods, parameters, and speculative abstractions rather than leaving them for hypothetical future work.

## Single owner for shared helpers

When two modules need the same utility (for example `resolveAssetUrl` across `src/loader/` and `src/ui/`), export it from one owning module and import it rather than duplicating the helper.

## DOM, Canvas & interaction hygiene

- Build DOM nodes with `document.createElement` and `textContent` rather than interpolating strings into `innerHTML`.
- Guard browser APIs that can throw in restricted or synthetic environments (`localStorage`, `setPointerCapture`, `navigator.share`, `navigator.clipboard`).
- Keep interactive touch targets at least `44px` and pass `{ passive: false }` only to listeners that call `event.preventDefault()`.
