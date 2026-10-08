import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';

export default function SettingsPage(): React.ReactNode {
  return (
    <Card>
      <EmptyState
        headingLevel="h1"
        title="Settings arrive with the brand tools"
        description="Account and brand preferences will be managed here."
      />
    </Card>
  );
}
