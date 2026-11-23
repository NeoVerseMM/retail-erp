import { z } from "zod";

export interface LoginSchemaMessages {
  readonly emailRequiredError: string;
  readonly emailInvalidError: string;
  readonly passwordMinError: string;
  readonly passwordMaxError: string;
}

const DEFAULT_LOGIN_MESSAGES: LoginSchemaMessages = {
  emailRequiredError: "Enter your staff work email address.",
  emailInvalidError: "Enter a valid email address (for example, owner@shop.local).",
  passwordMinError: "Password must be at least 8 characters long.",
  passwordMaxError: "Password must be 128 characters or fewer.",
};

export function createStaffLoginSchema(messages: LoginSchemaMessages = DEFAULT_LOGIN_MESSAGES) {
  return z.object({
    email: z.string().trim().min(1, messages.emailRequiredError).email(messages.emailInvalidError),
    password: z.string().min(8, messages.passwordMinError).max(128, messages.passwordMaxError),
  });
}

export const staffLoginSchema = createStaffLoginSchema();

export type StaffLoginFormValues = z.infer<typeof staffLoginSchema>;
