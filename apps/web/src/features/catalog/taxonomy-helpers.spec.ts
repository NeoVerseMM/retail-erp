import { describe, expect, it } from "vitest";
import { collectCategoryDescendantIds, normalizeSecondaryNameInput } from "./taxonomy-helpers";

describe("taxonomy helpers", () => {
  const tree = [
    { id: "root", parentId: null },
    { id: "child-a", parentId: "root" },
    { id: "child-b", parentId: "root" },
    { id: "grandchild", parentId: "child-a" },
    { id: "other-root", parentId: null },
  ];

  it("collects every descendant of a category and excludes unrelated branches", () => {
    expect([...collectCategoryDescendantIds(tree, "root")].sort()).toEqual([
      "child-a",
      "child-b",
      "grandchild",
    ]);
    expect([...collectCategoryDescendantIds(tree, "child-a")]).toEqual(["grandchild"]);
    expect(collectCategoryDescendantIds(tree, "other-root").size).toBe(0);
  });

  it("terminates on corrupt cyclic data instead of looping", () => {
    const cyclic = [
      { id: "a", parentId: "b" },
      { id: "b", parentId: "a" },
    ];
    expect([...collectCategoryDescendantIds(cyclic, "a")].sort()).toEqual(["a", "b"]);
  });

  it("turns blank secondary names into null so the API clears them", () => {
    expect(normalizeSecondaryNameInput("   ")).toBeNull();
    expect(normalizeSecondaryNameInput(" ကြေးကြိုး ")).toBe("ကြေးကြိုး");
  });
});
