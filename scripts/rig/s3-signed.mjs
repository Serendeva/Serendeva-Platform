/**
 * A minimal AWS Signature V4 client for the local rig's S3 server (docs/decisions/worker-bucket.md).
 * Plain Node ESM with JSDoc types, so the rig scripts add no dependency. It signs the S3 calls the rig
 * scripts need (create a bucket, put an object) and the server's admin calls (users and policies).
 *
 * Local only: it never talks to Cloudflare, and credentials come from `docker/rig/rig.env`.
 */
import { createHash, createHmac } from 'node:crypto';

const REGION = 'us-east-1';

/** @param {string | Buffer} data */
const sha256Hex = (data) => createHash('sha256').update(data).digest('hex');

/**
 * @param {string | Buffer} key
 * @param {string} data
 * @returns {Buffer}
 */
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();

/** RFC 3986 encoding of one path segment or query value, as SigV4 requires. */
const encode = (/** @type {string} */ value) =>
  encodeURIComponent(value).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );

/**
 * @typedef {object} S3Credentials
 * @property {string} endpoint  e.g. http://127.0.0.1:9000
 * @property {string} accessKey
 * @property {string} secretKey
 */

/**
 * Sends one signed request and returns the status and body text.
 * @param {S3Credentials} credentials
 * @param {string} method
 * @param {string} path  starts with `/`; the bucket and key as in an S3 path-style URL
 * @param {{ query?: Record<string, string>, body?: string | Buffer, contentType?: string }} [options]
 * @returns {Promise<{ status: number, text: string, bytes: Buffer }>}
 */
export async function signedRequest(credentials, method, path, options = {}) {
  const body = options.body ?? '';
  const url = new URL(credentials.endpoint);
  const canonicalPath = path.split('/').map(encode).join('/');
  const query = Object.entries(options.query ?? {})
    .map(([name, value]) => [encode(name), encode(value)])
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([name, value]) => `${name}=${value}`)
    .join('&');
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const day = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(body);

  /** @type {Record<string, string>} */
  const headers = { host: url.host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amzDate };
  const names = Object.keys(headers).sort();
  const canonicalRequest = [
    method,
    canonicalPath,
    query,
    names.map((name) => `${name}:${headers[name]}\n`).join(''),
    names.join(';'),
    payloadHash,
  ].join('\n');
  const scope = `${day}/${REGION}/s3/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');
  const signingKey = hmac(
    hmac(hmac(hmac(`AWS4${credentials.secretKey}`, day), REGION), 's3'),
    'aws4_request',
  );
  const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex');

  const response = await fetch(
    `${credentials.endpoint}${canonicalPath}${query ? `?${query}` : ''}`,
    {
      method,
      headers: {
        ...headers,
        ...(options.contentType ? { 'content-type': options.contentType } : {}),
        authorization: `AWS4-HMAC-SHA256 Credential=${credentials.accessKey}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`,
      },
      body: body === '' ? undefined : body,
    },
  );
  const bytes = Buffer.from(await response.arrayBuffer());
  return { status: response.status, text: bytes.toString('utf8'), bytes };
}

/**
 * Writes one object. Throws on any answer but 200.
 * @param {S3Credentials} credentials
 * @param {string} bucket
 * @param {string} key
 * @param {string | Buffer} body
 * @returns {Promise<void>}
 */
export async function putObject(credentials, bucket, key, body) {
  const { status } = await signedRequest(credentials, 'PUT', `/${bucket}/${key}`, { body });
  if (status !== 200) throw new Error(`PUT into ${bucket} was answered HTTP ${status}`);
}

/**
 * The HTTP status of reading one object (200 when it exists and the credential may read it).
 * @param {S3Credentials} credentials
 * @param {string} bucket
 * @param {string} key
 * @returns {Promise<number>}
 */
export async function getObjectStatus(credentials, bucket, key) {
  const { status } = await signedRequest(credentials, 'GET', `/${bucket}/${key}`);
  return status;
}

/**
 * The bytes of one object, or undefined when it cannot be read with this credential.
 * @param {S3Credentials} credentials
 * @param {string} bucket
 * @param {string} key
 * @returns {Promise<Buffer | undefined>}
 */
export async function getObjectBytes(credentials, bucket, key) {
  const { status, bytes } = await signedRequest(credentials, 'GET', `/${bucket}/${key}`);
  return status === 200 ? bytes : undefined;
}
