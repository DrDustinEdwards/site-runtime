/**
 * The power of ten between a currency's minor unit and its whole unit: 0 for JPY, 3 for KWD, 2 for everything else,
 * including an unrecognized code.
 * @param {string} currency an ISO 4217 code, either case
 * @returns {0 | 2 | 3}
 */
export function currencyExponent(currency: string): 0 | 2 | 3;
/**
 * Decimal places a display of this currency carries: its exponent, except none for ISK and UGX.
 * @param {string} currency
 */
export function currencyDigits(currency: string): 0 | 2 | 3;
/**
 * A stored amount in whole units of its currency: 5000 JPY is 5000, 5000 USD is 50, 5000 KWD is 5.
 * @param {number} amount
 * @param {string} currency
 * @param {{ scale?: number }} [options]
 */
export function toMajorUnits(amount: number, currency: string, options?: {
    scale?: number;
}): number;
/**
 * The inverse, rounded to a whole stored unit.
 * @param {number} major
 * @param {string} currency
 * @param {{ scale?: number }} [options]
 */
export function fromMajorUnits(major: number, currency: string, options?: {
    scale?: number;
}): number;
/**
 * A stored amount as a currency string: formatMoney(4500, "usd") is "$45.00". `digits` sets the decimal places shown
 * (default the currency's own); `scale` is the stored unit.
 * @param {number} amount
 * @param {string} currency an ISO 4217 code, either case
 * @param {{ scale?: number, digits?: number }} [options]
 */
export function formatMoney(amount: number, currency: string, options?: {
    scale?: number;
    digits?: number;
}): string;
/**
 * Whole units, no decimals, rounded ($10.60 reads as $11): for dense surfaces where the cents are noise.
 * @param {number} amount
 * @param {string} currency
 * @param {{ scale?: number }} [options]
 */
export function formatMoneyShort(amount: number, currency: string, options?: {
    scale?: number;
}): string;
/**
 * A stored amount as the plain figure a number input or a CSV cell holds: the currency's own places, no grouping or
 * symbol ("45.00", "5000"). Null gives "".
 * @param {number | null | undefined} amount
 * @param {string} currency
 * @param {{ scale?: number, digits?: number }} [options]
 */
export function moneyInputValue(amount: number | null | undefined, currency: string, options?: {
    scale?: number;
    digits?: number;
}): string;
/**
 * A figure someone typed ("45", "1,250.50") back into the stored integer, or null when blank, negative, not a
 * number or past the safe integers. Commas only group thousands ("12,50" is null); a currency sign is not allowed ("$45" is null).
 * @param {string | null | undefined} text
 * @param {string} currency
 * @param {{ scale?: number }} [options]
 * @returns {number | null}
 */
export function parseMoneyInput(text: string | null | undefined, currency: string, options?: {
    scale?: number;
}): number | null;
/**
 * The stored unit: the power of ten between the stored integer and the whole unit. Default: the currency's minor unit.
 */
export type MoneyScale = {
    scale?: number | undefined;
};
/**
 * The decimal places shown. Default: the currency's own (2 for USD, 0 for JPY, ISK and UGX, 3 for KWD).
 */
export type MoneyDigits = {
    digits?: number | undefined;
};
