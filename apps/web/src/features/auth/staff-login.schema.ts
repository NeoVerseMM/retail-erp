import { z } from "zod";

export const staffLoginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Enter your staff work email address.")
    .email("Enter a valid email address (for example, owner@shop.local)."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters long.")
    .max(128, "Password must be 128 characters or fewer."),
});

export type StaffLoginFormValues = z.infer<typeof staffLoginSchema>;
