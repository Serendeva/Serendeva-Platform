import type { VendorAnalyticsResponse } from '@serendeva/types';
import { formatCount } from '@serendeva/utils';
import type { ReactElement } from 'react';
import { SuppressedValue } from '@/components/ui/suppressed-value';
import { Table, type TableColumn } from '@/components/ui/table';
import { ANALYTICS_COPY } from '@/content/analytics';
import { CATEGORY_LABELS } from '@/content/catalog';

type CategoryBucket = VendorAnalyticsResponse['topCategories'][number];

const COLUMNS: readonly TableColumn<CategoryBucket>[] = [
  {
    id: 'category',
    header: ANALYTICS_COPY.category,
    cell: (bucket) => CATEGORY_LABELS[bucket.category],
  },
  {
    id: 'impressions',
    header: ANALYTICS_COPY.impressions,
    isNumeric: true,
    cell: (bucket) => (bucket.suppressed ? <SuppressedValue /> : formatCount(bucket.impressions)),
  },
  {
    id: 'clicks',
    header: ANALYTICS_COPY.clicks,
    isNumeric: true,
    cell: (bucket) => (bucket.suppressed ? <SuppressedValue /> : formatCount(bucket.clicks)),
  },
];

interface AnalyticsCategoriesProps {
  /** In the API's order, most seen first; undefined while they load. */
  readonly buckets: readonly CategoryBucket[] | undefined;
}

/** The month's categories, most seen first; a withheld row keeps its name and loses its numbers. */
export function AnalyticsCategories({ buckets }: AnalyticsCategoriesProps): ReactElement {
  return (
    <Table
      caption={ANALYTICS_COPY.categoriesCaption}
      columns={COLUMNS}
      rows={buckets ?? []}
      rowKey={(bucket) => bucket.category}
      empty={ANALYTICS_COPY.categoriesEmpty}
      isLoading={buckets === undefined}
    />
  );
}
