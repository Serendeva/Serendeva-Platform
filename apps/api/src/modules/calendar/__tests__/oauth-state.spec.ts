import * as crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { OAuthStateSigner } from '../integrations/oauth-state';

const KEY = crypto.randomBytes(32);

describe('OAuthStateSigner', () => {
  it('returns the user id a state was issued for', () => {
    const signer = new OAuthStateSigner(KEY);
    expect(signer.verify(signer.issue('usr_1'))).toBe('usr_1');
  });

  it('issues a different state each time (nonce)', () => {
    const signer = new OAuthStateSigner(KEY);
    expect(signer.issue('usr_1')).not.toBe(signer.issue('usr_1'));
  });

  it('rejects a state whose payload was swapped to another user', () => {
    const signer = new OAuthStateSigner(KEY);
    const [, signature] = signer.issue('usr_attacker').split('.');
    const forgedPayload = Buffer.from(
      JSON.stringify({ uid: 'usr_victim', exp: Date.now() + 60_000, nonce: 'x' }),
    ).toString('base64url');
    expect(signer.verify(`${forgedPayload}.${signature}`)).toBeNull();
  });

  it('rejects a state signed with a different key', () => {
    const state = new OAuthStateSigner(crypto.randomBytes(32)).issue('usr_1');
    expect(new OAuthStateSigner(KEY).verify(state)).toBeNull();
  });

  it('rejects an expired state', () => {
    let now = 1_000_000;
    const signer = new OAuthStateSigner(KEY, () => now);
    const state = signer.issue('usr_1');
    now += 9 * 60_000;
    expect(signer.verify(state)).toBe('usr_1');
    now += 2 * 60_000; // past the 10 minute TTL
    expect(signer.verify(state)).toBeNull();
  });

  it.each(['', 'garbage', 'a.b.c', '.sig', 'payload.'])('rejects malformed state %j', (state) => {
    expect(new OAuthStateSigner(KEY).verify(state)).toBeNull();
  });
});
