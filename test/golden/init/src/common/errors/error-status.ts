/**
 * The status a domain error code answers with.
 *
 * Framework-level codes live here. A generated endpoint that declares a
 * code-to-status pair of its own registers it in this map, so there is exactly
 * one place where a code becomes a status.
 */
const STATUS_BY_CODE: Readonly<Record<string, number>> = {
  VALIDATION_FAILED: 400,
  UNSUPPORTED_API_VERSION: 400,
  NOT_FOUND: 404,
  CONFLICT: 409,
  INTERNAL_ERROR: 500,
};

export const INTERNAL_ERROR = "INTERNAL_ERROR";

/** The code an HTTP status maps back to when the failure did not name one. */
export function codeForStatus(status: number): string {
  for (const [code, mapped] of Object.entries(STATUS_BY_CODE)) {
    if (mapped === status && code !== INTERNAL_ERROR) {
      return code;
    }
  }
  return status >= 500 ? INTERNAL_ERROR : `HTTP_${status}`;
}

/**
 * The status for a domain code. An unregistered code is a programming error and
 * answers 500 rather than guessing a 4xx that would blame the client.
 */
export function statusForCode(code: string): number {
  return STATUS_BY_CODE[code] ?? 500;
}
