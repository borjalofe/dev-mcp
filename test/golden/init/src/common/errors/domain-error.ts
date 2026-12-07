/**
 * A failure the domain names.
 *
 * The code is the contract: it appears in the response body, in the endpoint
 * document and in the tests. The message is for a human reading a log, and it
 * may change without changing the contract.
 */
export class DomainError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly details: readonly unknown[] = [],
  ) {
    super(message);
    this.name = "DomainError";
  }
}
