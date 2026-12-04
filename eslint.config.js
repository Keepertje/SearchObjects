import js from "@eslint/js";
import eslintConfigPrettier from "eslint-config-prettier";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "dist/**",
      "node_modules/**",
      "public/**",
      ".venv-art/**",
      ".agents/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.ts", "vite.config.ts"],
    languageOptions: {
      globals: globals.browser,
    },
    rules: {
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
  {
    // Keep src/engine/ pure and DOM-free (tested in Vitest's node environment)
    files: ["src/engine/**/*.ts"],
    languageOptions: {
      globals: globals.es2022,
    },
    rules: {
      "no-restricted-globals": [
        "error",
        {
          name: "window",
          message: "Keep src/engine/ DOM-free; inject browser dependencies.",
        },
        {
          name: "document",
          message: "Keep src/engine/ DOM-free; inject browser dependencies.",
        },
        {
          name: "localStorage",
          message:
            "Inject StorageAdapter instead of reading localStorage directly.",
        },
      ],
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["../ui/*", "../renderer/*", "../loader/*", "../main*"],
              message:
                "src/engine/ must not depend on UI, renderer, loader, or main.",
            },
          ],
        },
      ],
    },
  },
  eslintConfigPrettier,
);
