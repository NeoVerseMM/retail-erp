import baseEslintConfig from "@retail-erp/shared-config/eslint/base.mjs";

export default [
  {
    ignores: ["dist/**", "src/generated/**"],
  },
  ...baseEslintConfig,
];
