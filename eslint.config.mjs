import js from "@eslint/js";
import boundaries from "eslint-plugin-boundaries";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: ["**/dist/**", "**/coverage/**", "**/migrations/**", "**/*.d.ts", "node_modules/**"],
  },
  js.configs.recommended,
  {
    files: ["scripts/**/*.mjs"],
    languageOptions: {
      globals: {
        console: "readonly",
        process: "readonly",
      },
    },
  },
  ...tseslint.configs.recommended,
  {
    files: ["**/*.ts"],
    languageOptions: {
      parserOptions: {
        project: ["./tsconfig.eslint.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
  {
    files: ["apps/api/src/**/*.ts"],
    plugins: { boundaries },
    settings: {
      "boundaries/elements": [
        { type: "domain", pattern: "apps/api/src/modules/*/domain/**" },
        { type: "application", pattern: "apps/api/src/modules/*/application/**" },
        { type: "ports", pattern: "apps/api/src/modules/*/ports/**" },
        { type: "adapters", pattern: "apps/api/src/modules/*/adapters/**" },
        { type: "shared", pattern: "apps/api/src/shared/**" },
        { type: "vendor-mock", pattern: "apps/api/src/vendor-mock/**" }
      ]
    },
    rules: {
      "boundaries/no-unknown-files": "off",
      "no-restricted-syntax": [
        "error",
        {
          selector: "Literal[value=/^(mdb_machine|dex_qty|vendor_price_cents|vend_token|badge_ref)$/]",
          message: "Vendor dialect keys are restricted to the outbound ACL surface.",
        },
      ],
      "boundaries/element-types": [
        "error",
        {
          default: "disallow",
          rules: [
            { from: "domain", allow: ["domain", "ports"] },
            { from: "application", allow: ["application", "domain", "ports"] },
            { from: "ports", allow: ["ports"] },
            { from: "adapters", allow: ["adapters", "application", "domain", "ports", "shared"] },
            { from: "shared", allow: ["shared"] },
            { from: "vendor-mock", allow: ["vendor-mock"] }
          ]
        }
      ]
    }
  },
  {
    files: ["apps/api/src/modules/metering/adapters/outbound/vendor-telemetry.adapter.ts"],
    rules: {
      "no-restricted-syntax": "off",
    },
  }
);
