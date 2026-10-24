import type { Breadcrumb, Event } from '@sentry/nestjs';
import { BODY_METRIC_FIELDS } from '../../config/http-logger.config';

/**
 * Everything that leaves this process for Sentry passes through here first (SECURITY.md section 4.4).
 * The rule is an allow-list, not a block-list: an event is rebuilt from the few fields we know are safe,
 * and every string that survives is pattern-scrubbed. Request bodies, cookies, most headers, extra data,
 * custom contexts, local variables, emails and IPs never make it. Pure functions, no I/O, so the rules
 * are testable without Sentry.
 */

export const REDACTED = '[redacted]';
const MAX_DEPTH = 8;
/** Bounds the work the regexes do on a pathological message. */
const MAX_STRING_LENGTH = 8192;

const SENSITIVE_WORDS =
  'password|passwd|pwd|passphrase|token|secret|authorization|signature|credential|api[_-]?key|jwt';
const SENSITIVE_KEY = new RegExp(`${SENSITIVE_WORDS}|cookie`, 'i');
const METRIC_KEYS: ReadonlySet<string> = new Set(BODY_METRIC_FIELDS.map((f) => f.toLowerCase()));

const JWT = /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g;
const AUTH_SCHEME = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi;
const COOKIE_LINE = /\b((?:set-)?cookie)(\s*[:=]\s*)[^\r\n]+/gi;
const SIGNED_URL_PARAM = /\b(X-Amz-[A-Za-z-]+)=[^&\s"'#]*/gi;
const QUERY_VALUE = /([?&])([A-Za-z0-9_.%[\]-]+)=([^&#\s"']*)/g;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const LONG_HEX = /\b[A-Fa-f0-9]{40,}\b/g;
const BODY_PHOTO_KEY = /tmp\/body-photos\/[^\s"']+/g;
const KEY_VALUE = new RegExp(
  `(?<![A-Za-z0-9_])(["']?)([A-Za-z0-9_.-]*(?:${SENSITIVE_WORDS})[A-Za-z0-9_.-]*|(?:${BODY_METRIC_FIELDS.join('|')}))(["']?)(\\s*[:=]\\s*)("(?:[^"\\\\]|\\\\.)*"|'[^']*'|[^\\s,;&}"']+)`,
  'gi',
);

/** Removes anything in a string that looks like a credential, a signed URL, an email or a measurement. */
export function scrubString(input: string): string {
  const text =
    input.length > MAX_STRING_LENGTH ? `${input.slice(0, MAX_STRING_LENGTH)}...[truncated]` : input;
  return text
    .replace(BODY_PHOTO_KEY, `tmp/body-photos/${REDACTED}`)
    .replace(JWT, '[jwt]')
    .replace(AUTH_SCHEME, '$1 [token]')
    .replace(COOKIE_LINE, `$1$2${REDACTED}`)
    .replace(SIGNED_URL_PARAM, `$1=${REDACTED}`)
    .replace(QUERY_VALUE, `$1$2=${REDACTED}`)
    .replace(EMAIL, '[email]')
    .replace(LONG_HEX, '[hex]')
    .replace(
      KEY_VALUE,
      (_m, q1: string, key: string, q2: string, sep: string, value: string) =>
        `${q1}${key}${q2}${sep}${value.startsWith('"') ? `"${REDACTED}"` : value.startsWith("'") ? `'${REDACTED}'` : REDACTED}`,
    );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY.test(key) || METRIC_KEYS.has(key.toLowerCase());
}

/** Deep copy with every string scrubbed and every sensitive-looking key's value replaced. Safe on cycles. */
export function scrubValue(value: unknown, depth = 0, ancestors: readonly object[] = []): unknown {
  if (typeof value === 'string') return scrubString(value);
  if (value === null || typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value !== 'object') return undefined; // undefined, symbol, function
  if (ancestors.includes(value)) return '[circular]';
  if (depth >= MAX_DEPTH) return '[truncated]';
  const path = [...ancestors, value];
  if (Array.isArray(value)) return value.map((item) => scrubValue(item, depth + 1, path));
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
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
  'modules',
  'debug_meta',
  'measurements',
  'transaction_info',
] as const;

function scrubUrl(url: string): string {
  const withoutFragment = url.split('#')[0] ?? '';
  return scrubString(withoutFragment);
}

/** `?a=1&b=2` becomes `a=[redacted]&b=[redacted]`: the keys help debugging, the values are the secret. */
function queryKeysOnly(query: unknown): string | undefined {
  let keys: string[] = [];
  if (typeof query === 'string') {
    keys = query
      .replace(/^\?/, '')
      .split('&')
      .map((pair) => pair.split('=')[0] ?? '')
      .filter((k) => k !== '');
  } else if (Array.isArray(query)) {
    keys = query.flatMap((pair: unknown) =>
      Array.isArray(pair) && typeof pair[0] === 'string' ? [pair[0]] : [],
    );
  } else if (isRecord(query)) {
    keys = Object.keys(query);
  }
  if (keys.length === 0) return undefined;
  return keys.map((k) => `${scrubString(k)}=${REDACTED}`).join('&');
}

function scrubRequest(request: unknown): Record<string, unknown> | undefined {
  if (!isRecord(request)) return undefined;
  const out: Record<string, unknown> = {};
  if (typeof request.method === 'string') out.method = scrubString(request.method);
  if (typeof request.url === 'string') out.url = scrubUrl(request.url);
  const queryString = queryKeysOnly(request.query_string);
  if (queryString !== undefined) out.query_string = queryString;
  if (isRecord(request.headers)) {
    const headers: Record<string, string> = {};
    for (const [name, value] of Object.entries(request.headers)) {
      if (ALLOWED_HEADERS.has(name.toLowerCase()) && typeof value === 'string') {
        headers[name] = scrubString(value);
      }
    }
    out.headers = headers;
  }
  // data, cookies and env (remote address) are never copied.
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

/** Only what the SDK itself reports about the runtime and the trace; custom contexts carry arbitrary data. */
function scrubContexts(contexts: unknown): Record<string, unknown> | undefined {
  if (!isRecord(contexts)) return undefined;
  const out: Record<string, unknown> = {};
  if (isRecord(contexts.runtime)) out.runtime = scrubValue(contexts.runtime);
  if (isRecord(contexts.os)) {
    out.os = scrubValue({ name: contexts.os.name, version: contexts.os.version });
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
    // `vars` (local variables) would hold the very passwords and measurements the handler was working with.
    out.stacktrace = {
      frames: stacktrace.frames.map((frame: unknown) => {
        if (!isRecord(frame)) return undefined;
        const { vars: _vars, ...safe } = frame;
        return scrubValue(safe);
      }),
    };
  }
  return out;
}

function scrubSpan(span: unknown): unknown {
  if (!isRecord(span)) return undefined;
  const { span_id, trace_id, parent_span_id, op, description, status, start_timestamp, timestamp } =
    span;
  // `data` and `tags` (URLs, SQL parameters, headers) are dropped; the description is scrubbed.
  return scrubValue({
    span_id,
    trace_id,
    parent_span_id,
    op,
    description,
    status,
    start_timestamp,
    timestamp,
  });
}

export function scrubBreadcrumb(crumb: Breadcrumb): Breadcrumb {
  const out: Record<string, unknown> = {};
  for (const key of ['type', 'level', 'timestamp', 'event_id'] as const) {
    if (crumb[key] !== undefined) out[key] = crumb[key];
  }
  if (typeof crumb.category === 'string') out.category = scrubString(crumb.category);
  if (typeof crumb.message === 'string') out.message = scrubString(crumb.message);
  if (isRecord(crumb.data)) {
    const data: Record<string, unknown> = {};
    for (const key of ALLOWED_BREADCRUMB_DATA) {
      const value = crumb.data[key];
      if (typeof value === 'string')
        data[key] = key === 'url' ? scrubUrl(value) : scrubString(value);
      else if (typeof value === 'number') data[key] = value;
    }
    out.data = data;
  }
  return out as unknown as Breadcrumb;
}

/**
 * Rebuilds an error or transaction event from allow-listed fields. Idempotent. Throws never on shape
 * surprises (unknown shapes are dropped), but see `scrubEventOrDrop` for the fail-closed wrapper.
 */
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
  if (isRecord(source.threads) && Array.isArray(source.threads.values)) {
    out.threads = { values: scrubValue(source.threads.values) };
  }
  if (Array.isArray(source.breadcrumbs)) {
    out.breadcrumbs = source.breadcrumbs.map((c: Breadcrumb) => scrubBreadcrumb(c));
  }
  if (Array.isArray(source.spans)) out.spans = source.spans.map(scrubSpan);
  const request = scrubRequest(source.request);
  if (request !== undefined) out.request = request;
  const user = scrubUser(source.user);
  if (user !== undefined) out.user = user;
  const tags = scrubTags(source.tags);
  if (tags !== undefined) out.tags = tags;
  const contexts = scrubContexts(source.contexts);
  if (contexts !== undefined) out.contexts = contexts;
  if (isRecord(source.sdkProcessingMetadata)) {
    const dsc = source.sdkProcessingMetadata.dynamicSamplingContext;
    // Kept because the envelope header is built from it after this hook runs; nothing else (the
    // normalized request with its headers and body lives here too).
    if (dsc !== undefined) out.sdkProcessingMetadata = { dynamicSamplingContext: scrubValue(dsc) };
  }
  // extra, server_name and every unlisted field are never copied.
  return out as unknown as T;
}

/** The `beforeSend` / `beforeSendTransaction` hook: if scrubbing itself fails the event is dropped, not sent raw. */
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
