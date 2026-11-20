import { BadRequestException, type ValidationError } from "@nestjs/common";
import type { ApiErrorDetail } from "@retail-erp/shared-utils";

function flattenValidationErrors(
  errors: readonly ValidationError[],
  parentPath = "",
): ApiErrorDetail[] {
  const details: ApiErrorDetail[] = [];

  for (const error of errors) {
    const field = parentPath.length > 0 ? `${parentPath}.${error.property}` : error.property;

    if (error.constraints) {
      for (const [constraintCode, message] of Object.entries(error.constraints)) {
        details.push({
          field,
          message,
          code: constraintCode,
        });
      }
    }

    if (error.children && error.children.length > 0) {
      details.push(...flattenValidationErrors(error.children, field));
    }
  }

  return details;
}

export function validationExceptionFactory(errors: ValidationError[]): BadRequestException {
  const details = flattenValidationErrors(errors);
  return new BadRequestException({
    code: "VALIDATION_ERROR",
    message: "Request validation failed.",
    details,
  });
}
