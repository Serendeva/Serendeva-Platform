import type { ExecutionContext } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VendorInactiveException } from '../../vendor/exceptions/vendor.exceptions';
import { generateVendorApiKey } from '../../vendor/vendor-api-key';
import { InvalidApiKeyException } from '../exceptions/analytics.exceptions';
import { VendorApiKeyGuard, type VendorApiKeyRequest } from '../guards/vendor-api-key.guard';

const KEY = generateVendorApiKey();

function setup(vendor: { id: string; isActive: boolean } | null = { id: 'ven_1', isActive: true }) {
  const findUnique = vi.fn(async ({ where }: { where: { apiKeyHash: string } }) =>
    where.apiKeyHash === KEY.apiKeyHash ? vendor : null,
  );
  const guard = new VendorApiKeyGuard({ vendor: { findUnique } } as never);
  const run = (headers: Record<string, string | string[] | undefined>) => {
    const request = { headers } as unknown as VendorApiKeyRequest;
    const context = { switchToHttp: () => ({ getRequest: () => request }) } as ExecutionContext;
    return { request, result: guard.canActivate(context) };
  };
  return { findUnique, run };
}

describe('VendorApiKeyGuard', () => {
  let ctx: ReturnType<typeof setup>;
  beforeEach(() => {
    ctx = setup();
  });

  it('lets the key through and tells the route which vendor it belongs to', async () => {
    const { request, result } = ctx.run({ 'x-api-key': KEY.apiKey });
    await expect(result).resolves.toBe(true);
    expect(request.vendorId).toBe('ven_1');
    expect(ctx.findUnique).toHaveBeenCalledWith({
      where: { apiKeyHash: KEY.apiKeyHash },
      select: { id: true, isActive: true },
    });
  });

  it.each([
    ['no header', undefined],
    ['a header repeated', [KEY.apiKey, KEY.apiKey]],
    ['a malformed key', 'srd_short'],
    ['a key that is not ours', `srd_${'a'.repeat(43)}`],
    ['a huge value', 'x'.repeat(100_000)],
  ])('refuses %s with INVALID_API_KEY', async (_name, header) => {
    const { result } = ctx.run({ 'x-api-key': header });
    await expect(result).rejects.toBeInstanceOf(InvalidApiKeyException);
    await expect(result).rejects.toMatchObject({ code: 'INVALID_API_KEY' });
  });

  it('does not touch the database for a key of the wrong shape', async () => {
    await expect(ctx.run({ 'x-api-key': 'srd_short' }).result).rejects.toThrow();
    await expect(ctx.run({}).result).rejects.toThrow();
    expect(ctx.findUnique).not.toHaveBeenCalled();
  });

  it('does not read the key from the Authorization header', async () => {
    const { result } = ctx.run({ authorization: `Bearer ${KEY.apiKey}` });
    await expect(result).rejects.toBeInstanceOf(InvalidApiKeyException);
  });

  it('refuses a revoked key the same way as an unknown one', async () => {
    const revoked = setup(null); // a revoked key has no hash on any vendor
    await expect(revoked.run({ 'x-api-key': KEY.apiKey }).result).rejects.toMatchObject({
      code: 'INVALID_API_KEY',
    });
  });

  it('refuses a deactivated vendor with VENDOR_INACTIVE', async () => {
    const inactive = setup({ id: 'ven_1', isActive: false });
    await expect(inactive.run({ 'x-api-key': KEY.apiKey }).result).rejects.toBeInstanceOf(
      VendorInactiveException,
    );
  });
});
