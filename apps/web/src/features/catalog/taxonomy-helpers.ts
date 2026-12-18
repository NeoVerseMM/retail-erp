/**
 * Collects the ids of every descendant of `rootId` so the "parent category" picker can
 * exclude them. The API already rejects cycles; this keeps the UI from offering them.
 */
export function collectCategoryDescendantIds(
  categories: ReadonlyArray<{ readonly id: string; readonly parentId?: string | null }>,
  rootId: string,
): ReadonlySet<string> {
  const childrenByParent = new Map<string, string[]>();
  for (const category of categories) {
    if (category.parentId === null || category.parentId === undefined) {
      continue;
    }
    const siblings = childrenByParent.get(category.parentId) ?? [];
    siblings.push(category.id);
    childrenByParent.set(category.parentId, siblings);
  }

  const descendants = new Set<string>();
  const stack = [...(childrenByParent.get(rootId) ?? [])];
  while (stack.length > 0) {
    const current = stack.pop();
    if (current === undefined || descendants.has(current)) {
      continue;
    }
    descendants.add(current);
    stack.push(...(childrenByParent.get(current) ?? []));
  }
  return descendants;
}

/** Normalizes an optional secondary-name input: blank becomes `null` so the API clears it. */
export function normalizeSecondaryNameInput(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}
