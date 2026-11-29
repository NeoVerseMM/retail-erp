import { describe, expect, it } from "vitest";
import { enDictionary } from "../en";
import { myDictionary } from "../my";

function extractPlaceholders(value: string): string[] {
  const matches = value.match(/\{([a-zA-Z0-9_]+)\}/g) ?? [];
  return [...new Set(matches)].sort();
}

function assertTranslationParity(enNode: unknown, myNode: unknown, path: string): void {
  expect(typeof myNode, `Expected object or string at ${path}`).toBe(typeof enNode);

  if (typeof enNode === "string") {
    const myStr = myNode as string;
    expect(myStr.trim().length, `Empty MY translation at ${path}`).toBeGreaterThan(0);
    expect(extractPlaceholders(myStr), `Placeholder mismatch between EN and MY at ${path}`).toEqual(
      extractPlaceholders(enNode),
    );
    return;
  }

  const enRecord = enNode as Record<string, unknown>;
  const myRecord = myNode as Record<string, unknown>;
  const enKeys = Object.keys(enRecord).sort();
  const myKeys = Object.keys(myRecord).sort();
  expect(myKeys, `Key mismatch at ${path}`).toEqual(enKeys);

  for (const key of enKeys) {
    assertTranslationParity(enRecord[key], myRecord[key], `${path}.${key}`);
  }
}

describe("i18n module translations parity", () => {
  it("matches key sets, non-empty MY strings, and placeholders across all modules", () => {
    const enModules = enDictionary.modules;
    const myModules = myDictionary.modules;

    const moduleNames = Object.keys(enModules).sort();
    expect(Object.keys(myModules).sort()).toEqual(moduleNames);

    for (const moduleName of moduleNames) {
      assertTranslationParity(
        enModules[moduleName as keyof typeof enModules],
        myModules[moduleName as keyof typeof myModules],
        `modules.${moduleName}`,
      );
    }
  });
});
