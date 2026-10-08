import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';

export default function ApiKeysPage(): React.ReactNode {
  return (
    <Card>
      <EmptyState
        headingLevel="h1"
        title="API keys arrive with the brand tools"
        description="Keys for connecting your own systems will be managed here."
      />
    </Card>
  );
}
