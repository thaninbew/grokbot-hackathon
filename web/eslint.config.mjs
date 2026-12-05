import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const RAW = ["button", "input", "select", "textarea", "svg"];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["app/**/*.tsx", "components/**/*.tsx"],
    ignores: ["components/ui/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...RAW.map((tag) => ({
          selector: `JSXOpeningElement[name.name='${tag}']`,
          message: `Use the shadcn component from components/ui instead of a raw <${tag}> (DESIGN_RULES.md rule 4).`,
        })),
        {
          selector: "CallExpression[callee.name='fetch'] > Literal.arguments[value=/^\\//]",
          message: "Wrap root paths in withBasePath() from @/lib/utils so they work under the preview basePath.",
        },
        {
          selector: "JSXAttribute[name.name=/^(src|href)$/] > Literal[value=/^\\/[^/]+\\.[a-z0-9]+/]",
          message: "Wrap root file paths in withBasePath() from @/lib/utils so they work under the preview basePath.",
        },
      ],
    },
  },
  {
    // Vendored from https://mapcn.dev registry; its latest-ref pattern trips React Compiler lints. Expires 2026-12-31.
    files: ["components/ui/map.tsx"],
    rules: { "react-hooks/refs": "off", "react-hooks/set-state-in-effect": "off" },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
]);

export default eslintConfig;
