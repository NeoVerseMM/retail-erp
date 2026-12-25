import { describe, expect, it } from "vitest";
import { resolveFieldAccessibility, splitFieldLayoutClasses } from "./field-accessibility";

describe("resolveFieldAccessibility", () => {
  it("omits messageId and describedBy when neither helperText nor errorText is provided", () => {
    expect(
      resolveFieldAccessibility({
        id: "sku",
        generatedId: "r1",
      }),
    ).toEqual({
      hasError: false,
      hasMessage: false,
      isInvalid: false,
      ariaInvalidValue: undefined,
      messageId: undefined,
      describedBy: undefined,
      messageContent: undefined,
    });
  });

  it("links helperText via generated or explicit id without marking field invalid", () => {
    expect(
      resolveFieldAccessibility({
        generatedId: "r2",
        helperText: "Optional barcode",
        ariaDescribedBy: "external-hint",
      }),
    ).toEqual({
      hasError: false,
      hasMessage: true,
      isInvalid: false,
      ariaInvalidValue: undefined,
      messageId: "r2-message",
      describedBy: "external-hint r2-message",
      messageContent: "Optional barcode",
    });
  });

  it("marks field invalid and preserves aria-describedby when errorText is present", () => {
    expect(
      resolveFieldAccessibility({
        id: "reason",
        generatedId: "r3",
        helperText: "Helper",
        errorText: "Reason is required",
      }),
    ).toEqual({
      hasError: true,
      hasMessage: true,
      isInvalid: true,
      ariaInvalidValue: true,
      messageId: "reason-message",
      describedBy: "reason-message",
      messageContent: "Reason is required",
    });
  });

  it("respects explicit invalid or ariaInvalid without forcing a message wrapper", () => {
    expect(
      resolveFieldAccessibility({
        id: "qty",
        generatedId: "r4",
        invalid: true,
      }),
    ).toEqual({
      hasError: false,
      hasMessage: false,
      isInvalid: true,
      ariaInvalidValue: true,
      messageId: undefined,
      describedBy: undefined,
      messageContent: undefined,
    });
  });

  it("falls back to helperText without setting aria-invalid when errorText is empty string", () => {
    expect(
      resolveFieldAccessibility({
        id: "sku",
        generatedId: "r5",
        errorText: "",
        helperText: "Help",
      }),
    ).toEqual({
      hasError: false,
      hasMessage: true,
      isInvalid: false,
      ariaInvalidValue: undefined,
      messageId: "sku-message",
      describedBy: "sku-message",
      messageContent: "Help",
    });
  });

  it("ignores whitespace-only errorText without marking field invalid", () => {
    expect(
      resolveFieldAccessibility({
        id: "sku",
        generatedId: "r6",
        errorText: "   ",
      }),
    ).toEqual({
      hasError: false,
      hasMessage: false,
      isInvalid: false,
      ariaInvalidValue: undefined,
      messageId: undefined,
      describedBy: undefined,
      messageContent: undefined,
    });

    expect(
      resolveFieldAccessibility({
        id: "sku",
        generatedId: "r7",
        errorText: "   ",
        helperText: "Help",
      }),
    ).toEqual({
      hasError: false,
      hasMessage: true,
      isInvalid: false,
      ariaInvalidValue: undefined,
      messageId: "sku-message",
      describedBy: "sku-message",
      messageContent: "Help",
    });
  });

  it("ignores whitespace-only helperText", () => {
    expect(
      resolveFieldAccessibility({
        id: "sku",
        generatedId: "r8",
        helperText: "   ",
      }),
    ).toEqual({
      hasError: false,
      hasMessage: false,
      isInvalid: false,
      ariaInvalidValue: undefined,
      messageId: undefined,
      describedBy: undefined,
      messageContent: undefined,
    });
  });

  it("prefers non-empty errorText over helperText and handles non-string ReactNode values", () => {
    expect(
      resolveFieldAccessibility({
        id: "sku",
        generatedId: "r9",
        errorText: "Required",
        helperText: "Help",
      }),
    ).toEqual({
      hasError: true,
      hasMessage: true,
      isInvalid: true,
      ariaInvalidValue: true,
      messageId: "sku-message",
      describedBy: "sku-message",
      messageContent: "Required",
    });

    expect(
      resolveFieldAccessibility({
        id: "count",
        generatedId: "r10",
        errorText: false,
        helperText: 0,
      }),
    ).toEqual({
      hasError: false,
      hasMessage: true,
      isInvalid: false,
      ariaInvalidValue: undefined,
      messageId: "count-message",
      describedBy: "count-message",
      messageContent: 0,
    });
  });

  it("ignores boolean true for errorText and helperText without emitting empty message ids", () => {
    expect(
      resolveFieldAccessibility({
        id: "flag-error",
        generatedId: "r11",
        errorText: true,
      }),
    ).toEqual({
      hasError: false,
      hasMessage: false,
      isInvalid: false,
      ariaInvalidValue: undefined,
      messageId: undefined,
      describedBy: undefined,
      messageContent: undefined,
    });

    expect(
      resolveFieldAccessibility({
        id: "flag-helper",
        generatedId: "r12",
        helperText: true,
      }),
    ).toEqual({
      hasError: false,
      hasMessage: false,
      isInvalid: false,
      ariaInvalidValue: undefined,
      messageId: undefined,
      describedBy: undefined,
      messageContent: undefined,
    });
  });
});

describe("splitFieldLayoutClasses", () => {
  it("returns undefined fields when className is omitted or blank", () => {
    expect(splitFieldLayoutClasses(undefined)).toEqual({
      wrapperLayoutClassName: undefined,
      controlClassName: undefined,
    });
    expect(splitFieldLayoutClasses("   ")).toEqual({
      wrapperLayoutClassName: undefined,
      controlClassName: undefined,
    });
  });

  it("hoists flex, grid, and width utilities to the wrapper while keeping control styles intact", () => {
    expect(splitFieldLayoutClasses("min-w-0 flex-1 font-mono")).toEqual({
      wrapperLayoutClassName: "min-w-0 flex-1",
      controlClassName: "font-mono",
    });

    expect(
      splitFieldLayoutClasses("min-h-[max(2rem,var(--target-size))] tabular-nums sm:col-span-5"),
    ).toEqual({
      wrapperLayoutClassName: "sm:col-span-5",
      controlClassName: "min-h-[max(2rem,var(--target-size))] tabular-nums",
    });

    expect(splitFieldLayoutClasses("w-full sm:w-56 max-w-44 h-11 pr-11")).toEqual({
      wrapperLayoutClassName: "w-full sm:w-56 max-w-44",
      controlClassName: "h-11 pr-11",
    });
  });
});
