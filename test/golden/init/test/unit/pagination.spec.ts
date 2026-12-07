import { DomainError } from "../../src/common/errors/domain-error.js";
import {
  PAGE_DEFAULT,
  PAGE_SIZE_DEFAULT,
  PAGE_SIZE_MAX,
  resolvePagination,
} from "../../src/common/http/pagination.js";

describe("resolvePagination", () => {
  it("defaults to the first page of 25", () => {
    expect(resolvePagination({}, 60)).toEqual({
      page: PAGE_DEFAULT,
      pageSize: PAGE_SIZE_DEFAULT,
      total: 60,
      totalPages: 3,
    });
  });

  it("reports zero pages for an empty collection", () => {
    expect(resolvePagination({}, 0).totalPages).toBe(0);
  });

  it("accepts the maximum page size", () => {
    expect(resolvePagination({ pageSize: PAGE_SIZE_MAX }, 250).totalPages).toBe(3);
  });

  it("refuses page zero instead of clamping it", () => {
    expect(() => resolvePagination({ page: 0 }, 10)).toThrow(DomainError);
  });

  it("refuses a page size above the maximum", () => {
    expect(() => resolvePagination({ pageSize: PAGE_SIZE_MAX + 1 }, 10)).toThrow(DomainError);
  });
});
