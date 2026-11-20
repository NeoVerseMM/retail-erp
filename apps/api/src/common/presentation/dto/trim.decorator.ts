import { Transform } from "class-transformer";

/**
 * Trims leading and trailing whitespace on string DTO fields before validation.
 */
export function TrimString(): PropertyDecorator {
  return Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? value.trim() : value,
  );
}
