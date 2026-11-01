// Consumer-private measurements — must never reach logs (SECURITY.md §4.2).
export const BODY_METRIC_FIELDS = [
  'height',
  'weight',
  'chest',
  'waist',
  'hips',
  'shoulderWidth',
  'armLength',
  'inseam',
  'neckCirc',
  'footLength',
  'footWidth',
] as const;

/**
 * Query parameters that carry a credential. The Google consent redirect (`GET
 * /calendar/sync/google/callback?code=...&state=...`) lands with a single-use authorization code and
 * the signed state; a logged URL would keep both for as long as the logs live.
 */
const SENSITIVE_QUERY_PARAMS = [
  'code',
  'state',
  'token',
  'id_token',
  'access_token',
  'refresh_token',
] as const;

/** The URL with the value of every sensitive query parameter replaced by `[Redacted]`. */
export function redactSensitiveQuery(url: string): string {
  const at = url.indexOf('?');
  if (at === -1) return url;
  const params = new URLSearchParams(url.slice(at + 1));
  for (const name of SENSITIVE_QUERY_PARAMS) {
    if (params.has(name)) params.set(name, '[Redacted]');
  }
  return `${url.slice(0, at)}?${params.toString()}`;
}

/**
 * What `redact` replaces a value with: the logged request URL keeps its shape (path and harmless
 * parameters) but loses the value of every credential parameter; anything else becomes `[Redacted]`.
 */
function censor(value: unknown, path: readonly string[]): unknown {
  return path.join('.') === 'req.url' && typeof value === 'string'
    ? redactSensitiveQuery(value)
    : '[Redacted]';
}

/** The `redact` option of the HTTP logger: the paths to hide and how (SECURITY.md §4.2, §5.4b). */
export function getHttpLogRedact(): {
  paths: string[];
  censor: (value: unknown, path: string[]) => unknown;
} {
  return { paths: [...getHttpLogRedactPaths(), 'req.url'], censor };
}

export function getHttpLogRedactPaths(): string[] {
  return [
    'req.headers.authorization',
    'req.headers.cookie',
    'res.headers.set-cookie',
    'req.body.password',
    'req.body.passwordHash',
    'req.body.idToken',
    'req.query.code',
    'req.query.state',
    'req.query.token',
    '*.password',
    '*.token',
    ...BODY_METRIC_FIELDS.map((field) => `req.body.${field}`),
  ];
}
