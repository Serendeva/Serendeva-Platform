import * as crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60_000;
const HKDF_INFO = 'serendeva:calendar:oauth-state';

/**
 * Stateless, signed OAuth `state`. The Google callback arrives from a browser with no JWT, so
 * `state` is the only thing tying it to a user: it carries the user id and an expiry under an
 * HMAC, which stops a forged callback from attaching an attacker's Google account to someone
 * else's profile. Self-contained on purpose -- no Redis key (and so no new registry namespace).
 *
 * The signing key is derived from the field-encryption key via HKDF, so the two uses never
 * share key material directly.
 */
export class OAuthStateSigner {
  private readonly key: Buffer;

  constructor(
    masterKey: Buffer,
    private readonly now: () => number = Date.now,
  ) {
    this.key = Buffer.from(crypto.hkdfSync('sha256', masterKey, Buffer.alloc(0), HKDF_INFO, 32));
  }

  issue(userId: string): string {
    const payload = Buffer.from(
      JSON.stringify({
        uid: userId,
        exp: this.now() + STATE_TTL_MS,
        nonce: crypto.randomBytes(8).toString('hex'),
      }),
      'utf8',
    ).toString('base64url');
    return `${payload}.${this.sign(payload)}`;
  }

  /** Returns the user id the state was issued for, or null if it is forged, malformed or expired. */
  verify(state: string): string | null {
    const [payload, signature, ...rest] = state.split('.');
    if (!payload || !signature || rest.length > 0) return null;

    const expected = Buffer.from(this.sign(payload), 'utf8');
    const actual = Buffer.from(signature, 'utf8');
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return null;

    try {
      const parsed: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
      if (typeof parsed !== 'object' || parsed === null) return null;
      const { uid, exp } = parsed as { uid?: unknown; exp?: unknown };
      if (typeof uid !== 'string' || typeof exp !== 'number' || exp < this.now()) return null;
      return uid;
    } catch {
      return null;
    }
  }

  private sign(payload: string): string {
    return crypto.createHmac('sha256', this.key).update(payload).digest('base64url');
  }
}
