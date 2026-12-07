/** One actionable problem in a document, located by JSON Pointer. */
export interface Violation {
  /** RFC 6901 pointer into the document; the empty string is the whole document. */
  readonly pointer: string;
  /** One sentence naming what is wrong, without a trailing period. */
  readonly message: string;
}

/** Render a violation so a caller can see where it is before reading why. */
export function formatViolation(violation: Violation): string {
  const where = violation.pointer === "" ? "$" : violation.pointer;
  return `${where}: ${violation.message}`;
}
