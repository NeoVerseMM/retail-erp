import { describe, expect, it } from "vitest";
import { escapeSqlLikePattern, toSqlLikeContainsPattern } from "./sql-like.util.js";

describe("sql-like.util", () => {
  it("escapes backslash, percent, and underscore literals", () => {
    expect(escapeSqlLikePattern("DW_CBL")).toBe("DW\\_CBL");
    expect(escapeSqlLikePattern("100%_off\\test")).toBe("100\\%\\_off\\\\test");
  });

  it("builds a wrapped literal contains pattern for PostgreSQL ILIKE ESCAPE '\\'", () => {
    expect(toSqlLikeContainsPattern("DW_CBL")).toBe("%DW\\_CBL%");
    expect(toSqlLikeContainsPattern("ဝါယာ_ကြိုး")).toBe("%ဝါယာ\\_ကြိုး%");
  });
});
