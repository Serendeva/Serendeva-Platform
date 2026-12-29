import {
  createCatalogItemSchema,
  type CatalogItemResponse,
  type CreateCatalogItemInput,
} from '@serendeva/types';
import { CATALOG_FIELD_ERRORS } from '@/content/catalog';

/** What the person typed, as strings, so a half-typed price or an empty choice can be held. */
export interface CatalogFormValues {
  readonly name: string;
  readonly description: string;
  readonly category: string;
  readonly style: string;
  readonly price: string;
  readonly currency: string;
  readonly productUrl: string;
  readonly primaryColor: string;
  /** Comma-separated. */
  readonly sizes: string;
  readonly inStock: boolean;
  readonly deliveryDays: string;
}

export type CatalogFieldName = keyof CatalogFormValues | 'photo';
export type CatalogFieldErrors = Partial<Record<CatalogFieldName, string>>;

/** The order the fields appear in, for focusing the first problem and listing them. */
export const CATALOG_FIELD_ORDER: readonly CatalogFieldName[] = [
  'photo',
  'name',
  'category',
  'price',
  'currency',
  'productUrl',
  'description',
  'style',
  'primaryColor',
  'sizes',
  'deliveryDays',
  'inStock',
];

export const catalogFieldId = (field: CatalogFieldName): string => `catalog-${field}`;

export const EMPTY_CATALOG_VALUES: CatalogFormValues = {
  name: '',
  description: '',
  category: '',
  style: '',
  price: '',
  currency: 'USD',
  productUrl: '',
  primaryColor: '',
  sizes: '',
  inStock: true,
  deliveryDays: '',
};

/** The API's limits for the photo (docs/API_REFERENCE.md, `POST /vendors/me/catalog`). */
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const PHOTO_TYPES = 'image/jpeg,image/png,image/webp';
const PHOTO_TYPE_SET: ReadonlySet<string> = new Set(PHOTO_TYPES.split(','));

/** The schema's field names where the form calls them something else. */
const FORM_FIELD_OF: Readonly<Partial<Record<keyof CreateCatalogItemInput, CatalogFieldName>>> = {
  availableSizes: 'sizes',
  estimatedDeliveryDays: 'deliveryDays',
};

export function valuesFromItem(item: CatalogItemResponse): CatalogFormValues {
  return {
    name: item.name,
    description: item.description ?? '',
    category: item.category,
    style: item.style ?? '',
    price: item.price,
    currency: item.currency,
    productUrl: item.productUrl,
    primaryColor: item.primaryColor ?? '',
    sizes: sizesText(item.availableSizes),
    inStock: item.inStock,
    deliveryDays: item.estimatedDeliveryDays === null ? '' : String(item.estimatedDeliveryDays),
  };
}

function photoError(photo: File | null, isRequired: boolean): string | undefined {
  if (!photo) return isRequired ? CATALOG_FIELD_ERRORS.photoMissing : undefined;
  if (!PHOTO_TYPE_SET.has(photo.type)) return CATALOG_FIELD_ERRORS.photoType;
  if (photo.size > MAX_PHOTO_BYTES) return CATALOG_FIELD_ERRORS.photoSize;
  return undefined;
}

const optional = (value: string): string | undefined => value.trim() || undefined;

/** The list as the text field shows it. */
const sizesText = (sizes: readonly string[]): string => sizes.join(', ');

/**
 * The sizes to send. While the field still reads as the item's stored list, that list is sent as
 * it is, so a size with a comma in it ("EU 38,5") is not split by an edit to something else.
 */
function sizesFrom(text: string, stored: readonly string[] | undefined): string[] {
  if (stored && text === sizesText(stored)) return [...stored];
  return text
    .split(',')
    .map((size) => size.trim())
    .filter(Boolean);
}

/**
 * Checks the form with the shared `createCatalogItemSchema`, so the portal refuses what the API
 * would refuse. Returns the API body when everything is right, else one message per field.
 */
export function parseCatalogForm(
  values: CatalogFormValues,
  photo: File | null,
  isPhotoRequired: boolean,
  storedSizes?: readonly string[],
): { readonly input: CreateCatalogItemInput | null; readonly errors: CatalogFieldErrors } {
  const errors: Partial<Record<CatalogFieldName, string>> = {};
  const photoProblem = photoError(photo, isPhotoRequired);
  if (photoProblem) errors.photo = photoProblem;

  const parsed = createCatalogItemSchema.safeParse({
    name: values.name,
    description: optional(values.description),
    category: optional(values.category),
    style: optional(values.style),
    price: values.price.trim(),
    currency: values.currency.trim().toUpperCase(),
    productUrl: values.productUrl.trim(),
    primaryColor: optional(values.primaryColor),
    availableSizes: sizesFrom(values.sizes, storedSizes),
    inStock: values.inStock,
    estimatedDeliveryDays: optional(values.deliveryDays),
  });

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const schemaField = issue.path[0] as keyof CreateCatalogItemInput | undefined;
      if (!schemaField || !(schemaField in CATALOG_FIELD_ERRORS)) continue;
      const field = FORM_FIELD_OF[schemaField] ?? (schemaField as CatalogFieldName);
      errors[field] ??= CATALOG_FIELD_ERRORS[schemaField as keyof typeof CATALOG_FIELD_ERRORS];
    }
  }

  const hasErrors = Object.keys(errors).length > 0;
  return { input: parsed.success && !hasErrors ? parsed.data : null, errors };
}
