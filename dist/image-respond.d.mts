/**
 * The route: the original for a bare request, or one transformed size for `?w=`, kept in `sizes` when the site gives it.
 * @param {{ widths: Set<number>, ratios: Set<string>, formats: Set<string>, quality: number }} closed the site's closed sets
 * @param {Request} request
 * @param {RespondOptions} options
 */
export function respondImage({ widths, ratios, formats, quality }: {
    widths: Set<number>;
    ratios: Set<string>;
    formats: Set<string>;
    quality: number;
}, request: Request, { object, images, cache, sizes, cacheControl, reread }: RespondOptions): Promise<Response>;
import type { RespondOptions } from "./image.mjs";
