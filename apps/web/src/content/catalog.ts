/**
 * Words on the vendor catalog pages (BL-142). Field limits match `createCatalogItemSchema` in
 * @serendeva/types and docs/API_REFERENCE.md (Catalog); change them together.
 */
import type { GarmentCategory, GarmentStyle } from '@serendeva/types';

export const CATEGORY_LABELS: Readonly<Record<GarmentCategory, string>> = {
  TOP: 'Top',
  BOTTOM: 'Bottom',
  DRESS: 'Dress',
  OUTERWEAR: 'Outerwear',
  FOOTWEAR: 'Footwear',
  ACCESSORY: 'Accessory',
  INNERWEAR: 'Innerwear',
  ACTIVEWEAR: 'Activewear',
};

export const STYLE_LABELS: Readonly<Record<GarmentStyle, string>> = {
  CASUAL: 'Casual',
  FORMAL: 'Formal',
  SMART_CASUAL: 'Smart casual',
  SPORTY: 'Sporty',
  TRADITIONAL: 'Traditional',
  STREETWEAR: 'Streetwear',
  BOHEMIAN: 'Bohemian',
  VINTAGE: 'Vintage',
};

export const CATALOG_COPY = {
  title: 'Catalog',
  intro: 'The items shoppers can see from your shop, each with a photo, a price and a link.',
  addItem: 'Add item',
  tableCaption: 'Your items, newest first',
  emptyTitle: 'No items yet',
  emptyMessage: 'Add your first item with a photo, a price and a link to your shop.',
  notAVendor: 'The catalog is for vendor accounts. Sign in with a vendor account.',
  columns: {
    photo: 'Photo',
    name: 'Name',
    category: 'Category',
    price: 'Price',
    stock: 'Stock',
    status: 'Status',
    actions: 'Actions',
  },
  inStock: 'In stock',
  outOfStock: 'Out of stock',
  live: 'Live',
  hidden: 'Hidden: no photo',
  noPhoto: 'No photo',
  actionsFor: (name: string): string => `Actions for ${name}`,
  edit: 'Edit',
  delete: 'Delete',
  backToCatalog: 'Back to catalog',
  newTitle: 'Add an item',
  newIntro: 'Shoppers see it once the photo is stored.',
  loadingItem: 'Loading the item',
  requiredNote: 'Every field is needed unless it says optional.',
  saveChanges: 'Save changes',
  saving: 'Saving…',
  cancel: 'Cancel',
  reloadItem: 'Reload item',
  added: (name: string): string => `${name} added`,
  saved: (name: string): string => `${name} saved`,
  deleteItem: 'Delete item',
  deleting: 'Deleting…',
  deleteTitle: (name: string): string => `Delete ${name}?`,
  deleteDescription:
    'It leaves your catalog and any saved outfits that use it, with its statistics. This can’t be undone.',
  deleted: (name: string): string => `${name} deleted`,
} as const;

export const CATALOG_FIELDS = {
  photo: {
    label: 'Photo',
    editLabel: 'Photo (optional)',
    helper: 'A JPG, PNG or WebP photo up to 10 MB. Location data is removed when it is stored.',
    editHelper: 'Choose a new photo only to replace the current one.',
    previewAlt: 'The photo shoppers will see',
  },
  name: { label: 'Name' },
  description: { label: 'Description (optional)', helper: 'Up to 2000 characters.' },
  category: { label: 'Category', placeholder: 'Choose a category' },
  style: { label: 'Style (optional)', placeholder: 'No style' },
  price: { label: 'Price', helper: 'For example 49.90.' },
  currency: { label: 'Currency', helper: 'A three-letter code, such as USD or LKR.' },
  productUrl: {
    label: 'Shop link',
    helper: 'The product page on your shop. It must start with https://.',
  },
  primaryColor: { label: 'Main colour (optional)' },
  sizes: { label: 'Sizes (optional)', helper: 'Separate sizes with commas, such as S, M, L.' },
  inStock: { label: 'In stock' },
  deliveryDays: { label: 'Delivery time in days (optional)' },
} as const;

/** One message per field, whatever rule it broke: the limits are in the helper texts. */
export const CATALOG_FIELD_ERRORS = {
  photoMissing: 'Choose a photo of the item.',
  photoType: 'Use a JPG, PNG or WebP photo.',
  photoSize: 'Choose a photo under 10 MB.',
  name: 'Enter a name of up to 200 characters.',
  description: 'Keep the description to 2000 characters.',
  category: 'Choose a category.',
  style: 'Choose a style from the list.',
  price: 'Enter a price such as 49.90, with at most two decimals.',
  currency: 'Enter a three-letter currency code, such as USD.',
  productUrl: 'Enter a link that starts with https://.',
  primaryColor: 'Keep the colour to 32 characters.',
  availableSizes: 'List up to 20 sizes of up to 16 characters each.',
  inStock: 'Choose whether the item is in stock.',
  estimatedDeliveryDays: 'Enter a whole number of days from 1 to 365.',
} as const;
