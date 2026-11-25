import { z } from "zod";

export interface LoginSchemaMessages {
  readonly domainCodeRequiredError: string;
  readonly domainCodeInvalidError: string;
  readonly emailRequiredError: string;
  readonly emailInvalidError: string;
  readonly passwordMinError: string;
  readonly passwordMaxError: string;
}

const DEFAULT_LOGIN_MESSAGES: LoginSchemaMessages = {
  domainCodeRequiredError: "Enter your shop domain code (e.g., DUWUNSTAR).",
  domainCodeInvalidError:
    "Domain code may contain letters, numbers, hyphens, and underscores (2-64 characters).",
  emailRequiredError: "Enter your staff work email address.",
  emailInvalidError: "Enter a valid email address (for example, owner@duwun-star.local).",
  passwordMinError: "Password must be at least 8 characters long.",
  passwordMaxError: "Password must be 128 characters or fewer.",
};

export function createStaffLoginSchema(messages: LoginSchemaMessages = DEFAULT_LOGIN_MESSAGES) {
  return z.object({
    domainCode: z
      .string()
      .trim()
      .min(1, messages.domainCodeRequiredError)
      .min(2, messages.domainCodeInvalidError)
      .max(64, messages.domainCodeInvalidError)
      .regex(/^[A-Za-z0-9_-]+$/, messages.domainCodeInvalidError)
      .transform((value) => value.toUpperCase()),
    email: z.string().trim().min(1, messages.emailRequiredError).email(messages.emailInvalidError),
    password: z.string().min(8, messages.passwordMinError).max(128, messages.passwordMaxError),
  });
}

export const staffLoginSchema = createStaffLoginSchema();

export type StaffLoginFormValues = z.infer<typeof staffLoginSchema>;
