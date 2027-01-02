import type { CatalogItemResponse } from '@serendeva/types';
import { describe, expect, it } from 'vitest';
import { CATALOG_FIELD_ERRORS } from '@/content/catalog';
import {
  EMPTY_CATALOG_VALUES,
  MAX_PHOTO_BYTES,
  parseCatalogForm,
  valuesFromItem,
  type CatalogFormValues,
} from '../catalog-form-values';

const photo = (type = 'image/png', bytes = 3): File =>
  new File([new Uint8Array(bytes)], 'shirt.png', { type });

const VALID: CatalogFormValues = {
  ...EMPTY_CATALOG_VALUES,
  name: ' Linen shirt ',
  category: 'TOP',
  price: '49.90',
  currency: 'usd',
  productUrl: 'https://shop.example/linen',
  sizes: 'S, M ,, M',
  deliveryDays: '5',
};

const ITEM: CatalogItemResponse = {
  id: 'cat_1',
  name: 'Linen shirt',
  description: null,
  category: 'TOP',
  style: 'CASUAL',
  price: '49.90',
  currency: 'EUR',
  productUrl: 'https://shop.example/linen',
  imageUrl: 'https://storage.example/photo.png',
  thumbnailUrl: null,
  primaryColor: null,
  availableSizes: ['S', 'M'],
  inStock: false,
  estimatedDeliveryDays: null,
  isActive: true,
  has3dAsset: false,
};

describe('parseCatalogForm', () => {
  it('should build the API body with the shared schema: trimmed, sizes split, optional fields left out', () => {
    const { input, errors } = parseCatalogForm(VALID, photo(), true);

    expect(errors).toEqual({});
    expect(input).toEqual({
      name: 'Linen shirt',
      category: 'TOP',
      price: '49.90',
      currency: 'USD',
      productUrl: 'https://shop.example/linen',
      availableSizes: ['S', 'M'],
      inStock: true,
      estimatedDeliveryDays: 5,
      generate3d: false,
    });
  });

  it('should give one plain message per broken field, never the schema text', () => {
    const { input, errors } = parseCatalogForm(
      {
        ...EMPTY_CATALOG_VALUES,
        price: '49.999',
        currency: 'dollars',
        productUrl: 'http://shop.example',
        deliveryDays: '400',
      },
      null,
      true,
    );

    expect(input).toBeNull();
    expect(errors).toEqual({
      photo: CATALOG_FIELD_ERRORS.photoMissing,
      name: CATALOG_FIELD_ERRORS.name,
      category: CATALOG_FIELD_ERRORS.category,
      price: CATALOG_FIELD_ERRORS.price,
      currency: CATALOG_FIELD_ERRORS.currency,
      productUrl: CATALOG_FIELD_ERRORS.productUrl,
      deliveryDays: CATALOG_FIELD_ERRORS.estimatedDeliveryDays,
    });
  });

  it('should refuse a photo the API would refuse: wrong type or over 10 MB', () => {
    expect(parseCatalogForm(VALID, photo('image/gif'), true).errors.photo).toBe(
      CATALOG_FIELD_ERRORS.photoType,
    );
    expect(
      parseCatalogForm(VALID, photo('image/png', MAX_PHOTO_BYTES + 1), true).errors.photo,
    ).toBe(CATALOG_FIELD_ERRORS.photoSize);
  });

  it('should not ask for a photo when editing, where the stored one is kept', () => {
    expect(parseCatalogForm(VALID, null, false).errors).toEqual({});
  });

  it('should refuse more than 20 sizes', () => {
    const sizes = Array.from({ length: 21 }, (_, index) => `S${index}`).join(',');
    expect(parseCatalogForm({ ...VALID, sizes }, photo(), true).errors.sizes).toBe(
      CATALOG_FIELD_ERRORS.availableSizes,
    );
  });
});

describe('valuesFromItem', () => {
  it('should send stored sizes as they are while the field is unchanged, so a comma in one is kept', () => {
    const stored = ['EU 38,5', 'EU 39'];
    const values = valuesFromItem({ ...ITEM, availableSizes: stored });

    expect(parseCatalogForm(values, null, false, stored).input?.availableSizes).toEqual(stored);
    const edited = { ...values, sizes: `${values.sizes}, EU 40` };
    expect(parseCatalogForm(edited, null, false, stored).input?.availableSizes).toEqual([
      'EU 38',
      '5',
      'EU 39',
      'EU 40',
    ]);
  });

  it('should load every field, so the PUT that replaces them all sends them back unchanged', () => {
    const values = valuesFromItem(ITEM);
    const { input } = parseCatalogForm(values, null, false);

    expect(input).toEqual({
      name: 'Linen shirt',
      category: 'TOP',
      style: 'CASUAL',
      price: '49.90',
      currency: 'EUR',
      productUrl: 'https://shop.example/linen',
      availableSizes: ['S', 'M'],
      inStock: false,
      generate3d: false,
    });
  });
});
