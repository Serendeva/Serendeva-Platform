import {
  CircleAlert,
  CircleCheck,
  CircleDashed,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { StatusLabel } from '@/lib/status-labels';
import { Badge, type BadgeTone } from './badge';

const TONE_ICON: Readonly<Record<BadgeTone, LucideIcon>> = {
  neutral: CircleDashed,
  success: CircleCheck,
  warning: TriangleAlert,
  danger: CircleAlert,
};

/** Status as tone colour + icon + text, so colour is never the only signal (AGENTS/DESIGN_SYSTEM.md §3.1). */
export function StatusBadge({ label, tone }: StatusLabel): ReactNode {
  const Icon = TONE_ICON[tone];
  return (
    <Badge tone={tone}>
      <Icon size={12} strokeWidth={1.5} aria-hidden />
      {label}
    </Badge>
  );
}
