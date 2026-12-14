import { request, type APIRequestContext } from "@playwright/test";

// Who is signed in: the email in the header of the login proxy. The API makes a viewer of an email seen for the first time,
// and an admin of the ones of ADMIN_EMAILS (playwright.config.ts).
export const ADMIN = "admin@e2e.test";
export const SITE = "http://localhost:5174";

/** Headers of a browser signed in as `email` (none: nobody signed in, as on a public form). */
export const as = (email?: string) => ({ extraHTTPHeaders: (email ? { "X-Email": email } : {}) as Record<string, string> });

/** The API as `email`, for preparing data the way a person would (the writes say where they come from, as a browser does). */
export const apiAs = (email: string): Promise<APIRequestContext> => request.newContext({ baseURL: SITE, extraHTTPHeaders: { "X-Email": email, Origin: SITE } });

/** The JSON of an answer, or a clear failure with what the API said. */
export async function json<T = any>(reply: { ok(): boolean; status(): number; text(): Promise<string>; json(): Promise<unknown> }): Promise<T> {
  if (!reply.ok()) throw new Error(`${reply.status()}: ${await reply.text()}`);
  return (await reply.json()) as T;
}
