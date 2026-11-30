const MAX_SLUG_LENGTH = 60;

/** A URL-safe, lowercase ASCII slug from a vendor name; `vendor` when nothing usable is left. */
export function slugifyVendorName(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/, '');
  return slug.length > 0 ? slug : 'vendor';
}
