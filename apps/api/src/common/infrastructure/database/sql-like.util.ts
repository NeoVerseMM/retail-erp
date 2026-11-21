/**
 * Escapes PostgreSQL LIKE/ILIKE pattern wildcards (`\`, `%`, `_`) so arbitrary user
 * search terms match literally when paired with `ESCAPE '\\'`.
 */
export function escapeSqlLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

/**
 * Wraps a literal substring search term for `ILIKE ${pattern} ESCAPE '\\'`.
 */
export function toSqlLikeContainsPattern(value: string): string {
  return `%${escapeSqlLikePattern(value)}%`;
}
