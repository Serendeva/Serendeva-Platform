import type { ReactNode } from 'react';

// Dashboard shell (sidebar/header added with the finalized UI).
export default function DashboardLayout({ children }: { children: ReactNode }): ReactNode {
  return <section>{children}</section>;
}
