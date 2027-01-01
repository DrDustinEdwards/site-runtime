/**
 * @template {string} S
 * @param {Readonly<Record<S, string>>} sources every source a link may name, with the words for it
 * @param {string} cookie the cookie's name, without its __Host- prefix
 */
export function signupVia<S extends string>(sources: Readonly<Record<S, string>>, cookie: string): {
    isSource: (value: unknown) => value is S;
    named: (url: URL | null) => S | null;
    held: (request: Request) => S | null;
    remember: (request: Request, response: Response) => Response;
};
