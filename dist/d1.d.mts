/**
 * Runs the statements as one D1 batch, a transaction: all land or none do, and the lot counts as one subrequest. An
 * empty list runs nothing, which D1's own batch refuses.
 * @param {{ batch(statements: any): Promise<unknown> }} db a Drizzle D1 database
 * @param {readonly import("drizzle-orm/batch").BatchItem<"sqlite">[]} statements
 */
export function runBatch(db: {
    batch(statements: any): Promise<unknown>;
}, statements: readonly import("drizzle-orm/batch").BatchItem<"sqlite">[]): Promise<void>;
/**
 * `column IN (the values)` bound as ONE parameter: the values travel as a JSON array that `json_each` opens
 * (https://developers.cloudflare.com/d1/sql-api/query-json/), so the list can be any length, the statement stays one
 * statement (an UPDATE or DELETE stays atomic), and SQLite still uses the column's index. An empty list matches
 * nothing, as Drizzle's inArray does. Values are strings or numbers.
 * @param {import("drizzle-orm").SQLWrapper} column
 * @param {readonly (string | number)[]} values
 */
export function inList(column: import("drizzle-orm").SQLWrapper, values: readonly (string | number)[]): import("drizzle-orm").SQL<any>;
/**
 * `column NOT IN (the values)`, bound as one parameter like inList. An empty list matches every row.
 * @param {import("drizzle-orm").SQLWrapper} column
 * @param {readonly (string | number)[]} values
 */
export function notInList(column: import("drizzle-orm").SQLWrapper, values: readonly (string | number)[]): import("drizzle-orm").SQL<any>;
/**
 * @template T
 * @param {readonly T[]} items
 * @param {number} [size]
 * @returns {T[][]}
 */
export function chunked<T>(items: readonly T[], size?: number): T[][];
/**
 * How many rows one INSERT may carry when every column is a bound parameter.
 * @param {number} columns
 */
export function rowsPerInsert(columns: number): number;
/**
 * `text` with `\`, `%` and `_` escaped by a backslash, for a LIKE pattern that ends `ESCAPE '\'`. SQLite gives no
 * character a default escape meaning, so the ESCAPE clause is required; likeContains and likeStartsWith add it.
 * @param {string} text
 */
export function escapeLike(text: string): string;
/**
 * `column LIKE '%text%' ESCAPE '\'`: rows whose column holds `text` as typed (ASCII case-insensitive).
 * @param {import("drizzle-orm").SQLWrapper} column
 * @param {string} text
 */
export function likeContains(column: import("drizzle-orm").SQLWrapper, text: string): import("drizzle-orm").SQL<any>;
/**
 * `column LIKE 'text%' ESCAPE '\'`: rows whose column starts with `text`, where `_` and `%` in `text` are literal.
 * @param {import("drizzle-orm").SQLWrapper} column
 * @param {string} text
 */
export function likeStartsWith(column: import("drizzle-orm").SQLWrapper, text: string): import("drizzle-orm").SQL<any>;
/**
 * A page cursor for a list ordered newest first by a time and then by id: `<ms>.<id>`. A time alone skips every row
 * that shares the last row's millisecond; the id breaks the tie.
 * @param {number} at the last row's time in ms
 * @param {string} id the last row's id
 */
export function encodeCursor(at: number, id: string): string;
/**
 * The time and id in a cursor from encodeCursor, or null when `text` is not one (a bad cursor reads as the first
 * page, never an error page).
 * @param {string | null | undefined} text
 * @returns {{ at: number, id: string } | null}
 */
export function decodeCursor(text: string | null | undefined): {
    at: number;
    id: string;
} | null;
/**
 * The rows after a cursor in `ORDER BY at DESC, id DESC`: `at < value OR (at = value AND id < id)`. `at` is passed as
 * the time column takes it (a Date for a timestamp column).
 * @param {import("drizzle-orm").Column} atColumn
 * @param {import("drizzle-orm").Column} idColumn
 * @param {unknown} at
 * @param {string} id
 */
export function olderThan(atColumn: import("drizzle-orm").Column, idColumn: import("drizzle-orm").Column, at: unknown, id: string): import("drizzle-orm").SQL;
/**
 * Whether a failed write lost to a unique index: D1 puts "UNIQUE constraint failed" in the error's message or, under
 * Drizzle, in its cause. A caller that checked for the row first turns it into the "already exists" answer the check
 * would have given.
 * @param {unknown} error
 */
export function isUniqueViolation(error: unknown): boolean;
export const D1_MAX_BOUND_PARAMS: 100;
/** The longest IN list, leaving room for the statement's other parameters. */
export const IN_LIST_CHUNK: 90;
