import { newIdempotencyKey } from '../../../src/core/api/idempotency';

// What the API accepts (API_REFERENCE.md §1): 8 to 128 characters of letters, digits and _ . : -
const ACCEPTED = /^[A-Za-z0-9_.:-]{8,128}$/;

describe('newIdempotencyKey', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');

  afterEach(() => {
    if (original) Object.defineProperty(globalThis, 'crypto', original);
    else Reflect.deleteProperty(globalThis, 'crypto');
  });

  it('is a key the API accepts, and a different one each time', () => {
    const keys = new Set(Array.from({ length: 50 }, newIdempotencyKey));

    expect(keys.size).toBe(50);
    for (const key of keys) expect(key).toMatch(ACCEPTED);
  });

  it('still makes one where the runtime has no crypto.randomUUID', () => {
    Object.defineProperty(globalThis, 'crypto', {
      value: undefined,
      configurable: true,
    });

    const keys = new Set(Array.from({ length: 50 }, newIdempotencyKey));

    expect(keys.size).toBe(50);
    for (const key of keys) expect(key).toMatch(ACCEPTED);
  });
});
