import helmet, { type HelmetOptions } from 'helmet';

/**
 * Whether the API serves its Swagger UI (`/docs`) and OpenAPI document (`/docs-json`). Off in production:
 * a production host does not need a browsable, "try it out" description of every route (nginx also answers
 * 404 for `/docs*`; this is the second layer, so a proxy slip cannot expose it). On everywhere else, the
 * local rig (`NODE_ENV=staging`) included: `pnpm qa:api-fuzz` reads `/docs-json` from the rig.
 */
export function areApiDocsEnabled(env: Readonly<Record<string, string | undefined>>): boolean {
  return env.NODE_ENV !== 'production';
}

/**
 * Helmet's defaults (a one-year HSTS with subdomains, nosniff, a Content-Security-Policy), with one
 * stricter choice: this API is never shown inside a frame, so `X-Frame-Options: DENY` and
 * `frame-ancestors 'none'` (the defaults allow the same origin). AGENTS/SECURITY.md §5.4.
 */
export function helmetOptions(): HelmetOptions {
  return {
    frameguard: { action: 'deny' },
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        'frame-ancestors': ["'none'"],
      },
    },
  };
}
