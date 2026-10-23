/**
 * Makes a user's search term safe to hand to Prisma's `contains`, which builds a `LIKE`/`ILIKE`
 * pattern but does NOT escape the pattern characters itself: `%` would match everything and `_`
 * any single character. Backslash is Postgres' default `LIKE` escape character, so it is escaped too.
 */
export function escapeLikeTerm(term: string): string {
  return term.replace(/[\\%_]/g, (char) => `\\${char}`);
}
