import { ERROR_STATUS, type ErrorCode, type ErrorResponse } from "@reyted/contracts";

/**
 * Every failure leaving the API is one of these. Handlers throw an AppError;
 * the error handler renders `{ error: { code, message, details } }`.
 * Never return a bare string (CLAUDE.md § Conventions).
 */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly statusCode: number;
  readonly details: Record<string, unknown> | undefined;

  constructor(
    code: ErrorCode,
    message: string,
    options: { details?: Record<string, unknown>; status?: number; cause?: unknown } = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "AppError";
    this.code = code;
    this.statusCode = options.status ?? ERROR_STATUS[code];
    this.details = options.details;
  }

  toResponse(): ErrorResponse {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details ? { details: this.details } : {}),
      },
    };
  }
}

export const notFound = (what: string, details?: Record<string, unknown>) =>
  new AppError("NOT_FOUND", `${what} not found`, { details });

export const unauthorized = (message = "Authentication required") =>
  new AppError("UNAUTHORIZED", message);

export const forbidden = (message = "Not allowed") => new AppError("FORBIDDEN", message);

export const validationError = (message: string, details?: Record<string, unknown>) =>
  new AppError("VALIDATION_ERROR", message, { details });
