import type { VendorAnalyticsResponse } from '@serendeva/types';
import { formatPercent } from '@serendeva/utils';
import type { ReactElement } from 'react';
import { SuppressedValue } from '@/components/ui/suppressed-value';
import { Table, type TableColumn } from '@/components/ui/table';
import { ANALYTICS_COPY } from '@/content/analytics';

type SizeBucket = VendorAnalyticsResponse['sizeDistribution'][number];

const COLUMNS: readonly TableColumn<SizeBucket>[] = [
  { id: 'size', header: ANALYTICS_COPY.size, cell: (bucket) => bucket.size },
  {
    id: 'share',
    header: ANALYTICS_COPY.share,
    isNumeric: true,
    cell: (bucket) => (bucket.suppressed ? <SuppressedValue /> : formatPercent(bucket.share)),
  },
];

interface AnalyticsSizesProps {
  /** In the API's order, most recommended first; undefined while they load. */
  readonly buckets: readonly SizeBucket[] | undefined;
}

/** Which sizes the app recommended on the vendor's items: a whole percent each, or words if withheld. */
export function AnalyticsSizes({ buckets }: AnalyticsSizesProps): ReactElement {
  return (
    <Table
      caption={ANALYTICS_COPY.sizesCaption}
      columns={COLUMNS}
      rows={buckets ?? []}
      rowKey={(bucket) => bucket.size}
      empty={ANALYTICS_COPY.sizesEmpty}
      isLoading={buckets === undefined}
    />
  );
}
