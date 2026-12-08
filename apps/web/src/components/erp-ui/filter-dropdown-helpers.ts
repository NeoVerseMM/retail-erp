export interface FilterDropdownOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
  readonly count?: number;
  readonly disabled?: boolean;
}

export function formatFilterDropdownOptionLabel<T extends string>(
  option: FilterDropdownOption<T>,
): string {
  if (typeof option.count === "number" && Number.isFinite(option.count)) {
    return `${option.label} (${option.count})`;
  }
  return option.label;
}

export function isFilterDropdownActive<T extends string>(value: T, defaultValue?: T): boolean {
  const baseline = defaultValue !== undefined ? defaultValue : ("" as T);
  return value !== baseline;
}
