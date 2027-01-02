import { ANALYTICS_K_ANONYMITY_MIN } from '@serendeva/types';

/** Words of the portal's analytics page (`/analytics`, BL-143). */
export const ANALYTICS_COPY = {
  title: 'Analytics',
  intro: 'How shoppers met your items in the Séréndeva app, one month at a time.',
  monthsNav: 'Months',
  previousMonth: 'Previous month',
  nextMonth: 'Next month',
  privacy: `A number shows only when at least ${ANALYTICS_K_ANONYMITY_MIN} shoppers are behind it. Rows without one come last.`,
  loading: 'Loading the month',
  totalsTitle: 'Totals',
  impressions: 'Impressions',
  clicks: 'Clicks',
  clickThroughRate: 'Click-through rate',
  categoriesCaption: 'Categories, most seen first',
  category: 'Category',
  categoriesEmpty: {
    title: 'No categories yet',
    message: 'Categories show once shoppers see your items.',
  },
  sizesCaption: 'Sizes recommended on your items, most often first',
  size: 'Size',
  share: 'Share of recommendations',
  sizesEmpty: {
    title: 'No sizes yet',
    message: 'Sizes show once the app recommends a size of one of your items.',
  },
  emptyTitle: (month: string): string => `Nothing to show for ${month} yet`,
  emptyMessage: 'Numbers show once enough shoppers have seen your items in that month.',
  notAVendor: 'Analytics are for vendor accounts. Sign in with the account your shop registered.',
} as const;
