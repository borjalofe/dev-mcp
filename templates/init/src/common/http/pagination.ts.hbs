import { DomainError } from "../errors/domain-error.js";
import type { Pagination } from "./container.js";

/** Page 1 is the first page. There is no page 0 and no negative size. */
export const PAGE_DEFAULT = 1;
export const PAGE_SIZE_DEFAULT = 25;
export const PAGE_SIZE_MAX = 100;

export type PaginationRequest = {
  page?: number | undefined;
  pageSize?: number | undefined;
};

/**
 * Resolves the pagination a collection response reports.
 *
 * Defaults fill what the client omitted; an out-of-range page or size is a
 * client error, not something to clamp silently, because a clamped request
 * would answer 200 with a page the client did not ask for.
 */
export function resolvePagination(requested: PaginationRequest, total: number): Pagination {
  const page = requested.page ?? PAGE_DEFAULT;
  const pageSize = requested.pageSize ?? PAGE_SIZE_DEFAULT;

  if (!Number.isInteger(page) || page < 1) {
    throw new DomainError("VALIDATION_FAILED", "page must be an integer greater than or equal to 1", [
      { parameter: "page", value: requested.page ?? null },
    ]);
  }
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > PAGE_SIZE_MAX) {
    throw new DomainError(
      "VALIDATION_FAILED",
      `pageSize must be an integer between 1 and ${PAGE_SIZE_MAX}`,
      [{ parameter: "pageSize", value: requested.pageSize ?? null, maximum: PAGE_SIZE_MAX }],
    );
  }

  const safeTotal = Number.isInteger(total) && total > 0 ? total : 0;

  return {
    page,
    pageSize,
    total: safeTotal,
    totalPages: Math.ceil(safeTotal / pageSize),
  };
}
