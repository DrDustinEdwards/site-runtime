/**
 * The route: the original for a bare request, or one transformed size for `?w=`, kept in `sizes` when the site gives it.
 * @param {{ widths: Set<number>, ratios: Set<string>, formats: Set<string>, quality: number }} closed the site's closed sets
 * @param {Request} request
 * @param {{ object: R2ObjectLike | null, images?: ImagesLike, cache?: Cache, sizes?: SizeStore, cacheControl?: string, reread?: () => Promise<R2ObjectLike | null> }} options
 */
export function respondImage({ widths, ratios, formats, quality }: {
    widths: Set<number>;
    ratios: Set<string>;
    formats: Set<string>;
    quality: number;
}, request: Request, { object, images, cache, sizes, cacheControl, reread }: {
    object: R2ObjectLike | null;
    images?: ImagesLike;
    cache?: Cache;
    sizes?: SizeStore;
    cacheControl?: string;
    reread?: () => Promise<R2ObjectLike | null>;
}): Promise<Response>;
import type { R2ObjectLike } from "./image.mjs";
import type { ImagesLike } from "./image.mjs";
import type { SizeStore } from "./image.mjs";
