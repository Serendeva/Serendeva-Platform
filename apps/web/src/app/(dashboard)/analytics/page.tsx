import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';

export default function AnalyticsPage(): React.ReactNode {
  return (
    <Card>
      <EmptyState
        headingLevel="h1"
        title="Analytics arrive with the brand tools"
        description="Insights into how your catalog is discovered will appear here."
      />
    </Card>
  );
}
