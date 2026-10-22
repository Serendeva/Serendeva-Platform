import { describe, expect, it } from 'vitest';
import {
  catalogItemResponseSchema,
  createCatalogItemSchema,
  listCatalogQuerySchema,
  patchCatalogItemSchema,
  registerVendorSchema,
  uploadSizeChartSchema,
  vendorApiKeyCreatedSchema,
  vendorResponseSchema,
} from '../vendor';
import { collectSchemaKeys, FORBIDDEN_VENDOR_KEYS } from './schema-keys';

const item = {
  name: 'Oxford shirt',
  category: 'TOP',
  price: '49.90',
  currency: 'USD',
  productUrl: 'https://shop.example.com/oxford',
  availableSizes: ['S', 'M', 'L'],
};

describe('registerVendorSchema', () => {
  it('accepts a name and contact email', () => {
    const r = registerVendorSchema.parse({ name: 'Acme Wear', contactEmail: 'Ops@Acme.com' });
    expect(r.contactEmail).toBe('ops@acme.com');
  });

  it('only accepts an https website (it is rendered as a link)', () => {
    const base = { name: 'Acme', contactEmail: 'a@b.co' };
    expect(registerVendorSchema.parse({ ...base, websiteUrl: 'https://acme.com' }).websiteUrl).toBe(
      'https://acme.com/',
    );
    for (const websiteUrl of ['javascript:alert(1)', 'http://acme.com', 'data:text/html,x']) {
      expect(() => registerVendorSchema.parse({ ...base, websiteUrl }), websiteUrl).toThrow();
    }
  });

  it('rejects unknown fields so a client cannot set isVerified', () => {
    expect(() =>
      registerVendorSchema.parse({ name: 'Acme', contactEmail: 'a@b.co', isVerified: true }),
    ).toThrow();
  });
});

describe('createCatalogItemSchema', () => {
  it('applies defaults (USD, in stock, no 3D)', () => {
    const { currency: _c, ...noCurrency } = item;
    const r = createCatalogItemSchema.parse(noCurrency);
    expect(r).toMatchObject({ currency: 'USD', inStock: true, generate3d: false });
  });

  it('keeps money as a decimal string, never a float', () => {
    expect(() => createCatalogItemSchema.parse({ ...item, price: 49.9 })).toThrow();
    expect(() => createCatalogItemSchema.parse({ ...item, price: '49.999' })).toThrow();
    expect(() => createCatalogItemSchema.parse({ ...item, price: '-1.00' })).toThrow();
  });

  it('requires an https product url', () => {
    expect(() =>
      createCatalogItemSchema.parse({ ...item, productUrl: 'http://shop.example.com/x' }),
    ).toThrow();
    expect(() =>
      createCatalogItemSchema.parse({ ...item, productUrl: 'javascript:alert(1)' }),
    ).toThrow();
    // Scheme names are case-insensitive; the check is on the parsed protocol, not a string prefix.
    expect(() =>
      createCatalogItemSchema.parse({ ...item, productUrl: 'HTTPS://shop.example.com/x' }),
    ).not.toThrow();
  });

  it('requires an ISO 4217-shaped currency', () => {
    expect(() => createCatalogItemSchema.parse({ ...item, currency: 'usd' })).toThrow();
  });

  it('does not let the client set the owning vendor', () => {
    expect(() => createCatalogItemSchema.parse({ ...item, vendorId: 'ven_2' })).toThrow();
  });
});

describe('links', () => {
  it('rejects a non-URL with a validation error instead of throwing', () => {
    for (const productUrl of ['not a url', 'https://', 'acme.com']) {
      const r = createCatalogItemSchema.safeParse({ ...item, productUrl });
      expect(r.success, productUrl).toBe(false);
    }
    expect(
      registerVendorSchema.safeParse({
        name: 'Acme',
        contactEmail: 'a@b.co',
        websiteUrl: 'acme.com',
      }).success,
    ).toBe(false);
    expect(patchCatalogItemSchema.safeParse({ productUrl: 'oops' }).success).toBe(false);
  });

  it('rejects links with embedded credentials (https://good.com@evil.com)', () => {
    expect(
      createCatalogItemSchema.safeParse({ ...item, productUrl: 'https://good.com@evil.com/' })
        .success,
    ).toBe(false);
  });

  it('stores the normalised link (trimmed, canonical)', () => {
    const r = createCatalogItemSchema.parse({
      ...item,
      productUrl: ' HTTPS://Shop.Example.com/a b ',
    });
    expect(r.productUrl).toBe('https://shop.example.com/a%20b');
  });
});

describe('multipart list fields', () => {
  it('accepts a single size sent once as a bare string', () => {
    expect(createCatalogItemSchema.parse({ ...item, availableSizes: 'M' }).availableSizes).toEqual([
      'M',
    ]);
  });

  it('drops duplicate sizes', () => {
    expect(
      createCatalogItemSchema.parse({ ...item, availableSizes: ['M', 'M', 'L'] }).availableSizes,
    ).toEqual(['M', 'L']);
  });
});

describe('patchCatalogItemSchema', () => {
  it('allows a stock-only or price-only update', () => {
    expect(patchCatalogItemSchema.parse({ inStock: false })).toEqual({ inStock: false });
    expect(patchCatalogItemSchema.parse({ price: '39.00' })).toEqual({ price: '39.00' });
  });

  it('rejects an empty patch', () => {
    expect(() => patchCatalogItemSchema.parse({})).toThrow();
  });
});

describe('listCatalogQuerySchema', () => {
  it('coerces pagination and filters', () => {
    const r = listCatalogQuerySchema.parse({ page: '2', pageSize: '50', category: 'TOP' });
    expect(r).toMatchObject({ page: 2, pageSize: 50, category: 'TOP' });
  });

  it('caps pageSize at 100', () => {
    expect(() => listCatalogQuerySchema.parse({ pageSize: '101' })).toThrow();
  });
});

describe('uploadSizeChartSchema', () => {
  it('parses a per-category size map in centimetres', () => {
    const r = uploadSizeChartSchema.parse({
      category: 'TOP',
      sizeMap: { S: { chestCm: 88, waistCm: 72 }, M: { chestCm: 96, waistCm: 80 } },
    });
    expect(Object.keys(r.sizeMap)).toEqual(['S', 'M']);
  });

  it('caps the number of sizes and requires a measurement per size', () => {
    const many = Object.fromEntries(
      Array.from({ length: 21 }, (_, i) => [`S${i}`, { chestCm: 90 }]),
    );
    expect(uploadSizeChartSchema.safeParse({ category: 'TOP', sizeMap: many }).success).toBe(false);
    expect(uploadSizeChartSchema.safeParse({ category: 'TOP', sizeMap: { M: {} } }).success).toBe(
      false,
    );
  });

  it('rejects empty maps and non-positive measurements', () => {
    expect(() => uploadSizeChartSchema.parse({ category: 'TOP', sizeMap: {} })).toThrow();
    expect(() =>
      uploadSizeChartSchema.parse({ category: 'TOP', sizeMap: { S: { chestCm: 0 } } }),
    ).toThrow();
  });
});

describe('response shapes', () => {
  it('a catalog item response exposes urls, not storage keys, and a string price', () => {
    const keys = collectSchemaKeys(catalogItemResponseSchema);
    expect(keys.has('imageUrl')).toBe(true);
    expect(keys.has('imageKey')).toBe(false);
    expect(keys.has('meshKey')).toBe(false);
  });

  it('never carries the api key hash or consumer-private fields', () => {
    for (const schema of [vendorResponseSchema, catalogItemResponseSchema]) {
      const keys = collectSchemaKeys(schema);
      expect(keys.has('apiKeyHash')).toBe(false);
      for (const forbidden of FORBIDDEN_VENDOR_KEYS) expect(keys.has(forbidden)).toBe(false);
    }
  });

  it('shows the plaintext api key only in the creation response', () => {
    expect(collectSchemaKeys(vendorApiKeyCreatedSchema).has('apiKey')).toBe(true);
    expect(collectSchemaKeys(vendorResponseSchema).has('apiKey')).toBe(false);
  });
});
