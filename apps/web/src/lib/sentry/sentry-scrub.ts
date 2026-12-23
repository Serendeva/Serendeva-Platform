import type { Breadcrumb, Event } from '@sentry/nextjs';

/**
 * Everything the web app sends to Sentry passes through here first (BL-064, SECURITY.md §4.4). The rule
 * is the API's (apps/api/src/infrastructure/observability/sentry-scrub.ts): an allow-list, not a
 * block-list. An event is rebuilt from the few fields known to be safe, and every string that survives
 * is pattern-scrubbed. Request bodies, cookies, most headers, extra data, custom contexts, emails, IPs,
 * tokens, vendor API keys, photo keys and body measurements never leave the browser or the server.
 * Pure functions, no I/O.
 */

export const REDACTED = '[redacted]';
const MAX_DEPTH = 8;
/** Bounds the work the regexes do on a pathological message. */
const MAX_STRING_LENGTH = 8192;

/** Consumer-private measurements (the API's BODY_METRIC_FIELDS); the portal never holds them, but a stray one must not leave. */
const BODY_METRIC_FIELDS = [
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
  'measurements',
  'bodyMetrics',
] as const;

const SENSITIVE_WORDS =
  'password|passwd|pwd|passphrase|token|secret|authorization|signature|credential|api[_-]?key|jwt|email';
const SENSITIVE_KEY = new RegExp(`${SENSITIVE_WORDS}|cookie`, 'i');
const METRIC_KEYS: ReadonlySet<string> = new Set(BODY_METRIC_FIELDS.map((f) => f.toLowerCase()));

const JWT = /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g;
/** Vendor API keys (`POST /vendors/me/api-keys`), shown once on the api-keys page. */
const VENDOR_API_KEY = /\bsrd_[A-Za-z0-9_-]{8,}/g;
const AUTH_SCHEME = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi;
const COOKIE_LINE = /\b((?:set-)?cookie)(\s*[:=]\s*)[^\r\n]+/gi;
const SIGNED_URL_PARAM = /\b(X-Amz-[A-Za-z-]+)=[^&\s"'#]*/gi;
const QUERY_VALUE = /([?&])([A-Za-z0-9_.%[\]-]+)=([^&#\s"']*)/g;
/** Starts only at the beginning of a word and caps the local part, so a long run with no `@` stays linear. */
const EMAIL = /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const LONG_HEX = /\b[A-Fa-f0-9]{40,}\b/g;
/** R2 object keys (CONTRACTS_AND_EVENTS.md §6): body photos, and stored user or vendor files. */
const OBJECT_KEY = /\b(tmp\/body-photos|users|vendors)\/(?!me\/)[A-Za-z0-9_-]+\/[^\s"'?#]+/g;
/**
 * `key: value` / `key=value` pairs. The key is one bounded token that cannot start inside a longer
 * one, so the regex stays linear on hostile input; whether the key is sensitive is decided in code
 * (`isSensitiveTextKey`), not by the regex.
 */
const KEY_VALUE =
  /(?<![A-Za-z0-9_.-])(["']?)([A-Za-z0-9_.-]{1,64})(["']?)(\s*[:=]\s*)("(?:[^"\\]|\\.)*"|'[^']*'|[^\s,;&}"']+)/g;
/** Words that make a key sensitive when they are one of its parts (`accessToken`, `x-api-key`, `user_email`). */
const SENSITIVE_KEY_PARTS: ReadonlySet<string> = new Set([
  'password',
  'passwd',
  'pwd',
  'passphrase',
  'token',
  'secret',
  'authorization',
  'signature',
  'credential',
  'credentials',
  'apikey',
  'jwt',
  'email',
  'cookie',
]);

/** Removes anything in a string that looks like a credential, a key, an email or a measurement. */
export function scrubString(input: string): string {
  const text =
    input.length > MAX_STRING_LENGTH ? `${input.slice(0, MAX_STRING_LENGTH)}...[truncated]` : input;
  return text
    .replace(OBJECT_KEY, `$1/${REDACTED}`)
    .replace(JWT, '[jwt]')
    .replace(VENDOR_API_KEY, '[api-key]')
    .replace(AUTH_SCHEME, '$1 [token]')
    .replace(COOKIE_LINE, `$1$2${REDACTED}`)
    .replace(SIGNED_URL_PARAM, `$1=${REDACTED}`)
    .replace(QUERY_VALUE, `$1$2=${REDACTED}`)
    .replace(EMAIL, '[email]')
    .replace(LONG_HEX, '[hex]')
    .replace(
      KEY_VALUE,
      (match, q1: string, key: string, q2: string, sep: string, value: string) => {
        if (!isSensitiveTextKey(key)) return match;
        const quote = value.startsWith('"') ? '"' : value.startsWith("'") ? "'" : '';
        return `${q1}${key}${q2}${sep}${quote}${REDACTED}${quote}`;
      },
    );
}

/**
 * A key found in free text is sensitive when it is a measurement name (`height`, not `max-height`)
 * or one of its camelCase / snake / kebab parts, alone or with the next part, is a sensitive word.
 */
function isSensitiveTextKey(key: string): boolean {
  if (METRIC_KEYS.has(key.toLowerCase())) return true;
  const parts = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[\s._-]+/)
    .filter(Boolean);
  return parts.some(
    (part, i) =>
      SENSITIVE_KEY_PARTS.has(part) || SENSITIVE_KEY_PARTS.has(part + (parts[i + 1] ?? '')),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY.test(key) || METRIC_KEYS.has(key.toLowerCase());
}

/** Deep copy with every string scrubbed and every sensitive-looking key's value replaced. Safe on cycles. */
function scrubValue(value: unknown, depth = 0, ancestors: readonly object[] = []): unknown {
  if (typeof value === 'string') return scrubString(value);
  if (value === null || typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value !== 'object') return undefined; // undefined, bigint, symbol, function
  if (ancestors.includes(value)) return '[circular]';
  if (depth >= MAX_DEPTH) return '[truncated]';
  const path = [...ancestors, value];
  if (Array.isArray(value)) return value.map((item) => scrubValue(item, depth + 1, path));
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = isSensitiveKey(key) ? REDACTED : scrubValue(item, depth + 1, path);
  }
  return out;
}

const ALLOWED_HEADERS: ReadonlySet<string> = new Set(['content-type', 'user-agent']);
const ALLOWED_TAGS: ReadonlySet<string> = new Set(['request_id', 'runtime', 'runtime.name']);
const ALLOWED_BREADCRUMB_DATA = ['url', 'method', 'status_code'] as const;
const PASSTHROUGH_FIELDS = [
  'event_id',
  'timestamp',
  'start_timestamp',
  'level',
  'platform',
  'logger',
  'release',
  'dist',
  'environment',
  'sdk',
  'type',
  'debug_meta',
] as const;

/** Drops the fragment and keeps query keys with redacted values. */
function scrubUrl(url: string): string {
  return scrubString(url.split('#')[0] ?? '');
}

function scrubRequest(request: unknown): Record<string, unknown> | undefined {
  if (!isRecord(request)) return undefined;
  const out: Record<string, unknown> = {};
  if (typeof request.method === 'string') out.method = scrubString(request.method);
  if (typeof request.url === 'string') out.url = scrubUrl(request.url);
  if (isRecord(request.headers)) {
    const headers: Record<string, string> = {};
    for (const [name, value] of Object.entries(request.headers)) {
      if (ALLOWED_HEADERS.has(name.toLowerCase()) && typeof value === 'string') {
        headers[name] = scrubString(value);
      }
    }
    out.headers = headers;
  }
  // data, cookies, query_string and env (remote address) are never copied.
  return out;
}

function scrubUser(user: unknown): { id: string | number } | undefined {
  if (!isRecord(user)) return undefined;
  const { id } = user;
  return typeof id === 'string' || typeof id === 'number' ? { id } : undefined;
}

function scrubTags(tags: unknown): Record<string, unknown> | undefined {
  if (!isRecord(tags)) return undefined;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(tags)) {
    if (ALLOWED_TAGS.has(key)) out[key] = scrubValue(value);
  }
  return out;
}

/** Only what the SDK itself reports about the runtime, browser and trace; custom contexts carry arbitrary data. */
function scrubContexts(contexts: unknown): Record<string, unknown> | undefined {
  if (!isRecord(contexts)) return undefined;
  const out: Record<string, unknown> = {};
  for (const name of ['runtime', 'browser', 'os'] as const) {
    const context = contexts[name];
    if (isRecord(context)) out[name] = scrubValue({ name: context.name, version: context.version });
  }
  if (isRecord(contexts.trace)) {
    const { trace_id, span_id, parent_span_id, op, status, origin } = contexts.trace;
    out.trace = scrubValue({ trace_id, span_id, parent_span_id, op, status, origin });
  }
  return out;
}

function scrubException(exception: unknown): unknown {
  if (!isRecord(exception)) return undefined;
  const { stacktrace, ...rest } = exception;
  const out = scrubValue(rest);
  if (!isRecord(out)) return undefined;
  if (isRecord(stacktrace) && Array.isArray(stacktrace.frames)) {
    out.stacktrace = {
      frames: stacktrace.frames.map((frame: unknown) => {
        if (!isRecord(frame)) return undefined;
        // `vars` (local variables) would hold the very values the code was working with.
        const { vars: _vars, ...safe } = frame;
        return scrubValue(safe);
      }),
    };
  }
  return out;
}

export function scrubBreadcrumb(crumb: Breadcrumb): Breadcrumb {
  const out: Breadcrumb = {};
  if (crumb.type !== undefined) out.type = crumb.type;
  if (crumb.level !== undefined) out.level = crumb.level;
  if (crumb.timestamp !== undefined) out.timestamp = crumb.timestamp;
  if (crumb.event_id !== undefined) out.event_id = crumb.event_id;
  if (typeof crumb.category === 'string') out.category = scrubString(crumb.category);
  if (typeof crumb.message === 'string') out.message = scrubString(crumb.message);
  if (isRecord(crumb.data)) {
    const data: Record<string, string | number> = {};
    for (const key of ALLOWED_BREADCRUMB_DATA) {
      const value = crumb.data[key];
      if (typeof value === 'string')
        data[key] = key === 'url' ? scrubUrl(value) : scrubString(value);
      else if (typeof value === 'number') data[key] = value;
    }
    out.data = data;
  }
  return out;
}

/** Rebuilds an error or transaction event from allow-listed fields. Idempotent. */
export function scrubEvent<T extends Event>(event: T): T {
  const source = event as unknown as Record<string, unknown>; // read-only: never mutated
  const out: Record<string, unknown> = {};
  for (const key of PASSTHROUGH_FIELDS) {
    if (source[key] !== undefined) out[key] = source[key];
  }
  for (const key of ['message', 'transaction', 'fingerprint'] as const) {
    if (source[key] !== undefined) out[key] = scrubValue(source[key]);
  }
  if (isRecord(source.logentry)) {
    out.logentry = scrubValue({ message: source.logentry.message, params: source.logentry.params });
  }
  if (isRecord(source.exception) && Array.isArray(source.exception.values)) {
    out.exception = { values: source.exception.values.map(scrubException) };
  }
  if (Array.isArray(source.breadcrumbs)) {
    const crumbs: readonly unknown[] = source.breadcrumbs;
    // A malformed entry is skipped, so it cannot cost the whole event.
    out.breadcrumbs = crumbs.filter(isRecord).map((crumb) => scrubBreadcrumb(crumb as Breadcrumb));
  }
  const request = scrubRequest(source.request);
  if (request !== undefined) out.request = request;
  const user = scrubUser(source.user);
  if (user !== undefined) out.user = user;
  const tags = scrubTags(source.tags);
  if (tags !== undefined) out.tags = tags;
  const contexts = scrubContexts(source.contexts);
  if (contexts !== undefined) out.contexts = contexts;
  if (isRecord(source.sdkProcessingMetadata)) {
    // The envelope header is built from the sampling context after this hook runs; keep only that.
    const dsc = source.sdkProcessingMetadata.dynamicSamplingContext;
    if (dsc !== undefined) out.sdkProcessingMetadata = { dynamicSamplingContext: scrubValue(dsc) };
  }
  // extra, server_name, spans and every unlisted field are never copied.
  return out as unknown as T;
}

/** The `beforeSend` hook: if scrubbing itself fails the event is dropped, never sent raw. */
export function scrubEventOrDrop<T extends Event>(event: T): T | null {
  try {
    return scrubEvent(event);
  } catch {
    return null;
  }
}

export function scrubBreadcrumbOrDrop(crumb: Breadcrumb): Breadcrumb | null {
  try {
    return scrubBreadcrumb(crumb);
  } catch {
    return null;
  }
}
