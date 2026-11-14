import type { RadiusName } from '@serendeva/ui';
import type { CSSProperties, ReactNode } from 'react';
import styles from './ui.module.css';

interface SkeletonProps {
  readonly width?: CSSProperties['width'];
  /** Give a height, or an `aspectRatio` to follow the width (an image's frame). */
  readonly height?: CSSProperties['height'];
  readonly aspectRatio?: number;
  /** Match the shape it stands in for; `lg` by default, like cards and images. */
  readonly radius?: RadiusName;
}

/**
 * Holds a piece of content's place while it loads (AGENTS/DESIGN_SYSTEM.md §5.1): `surfaceMuted`,
 * pulsing softly, still under reduced motion. Hidden from screen readers; the screen that shows it
 * says it is loading.
 */
export function Skeleton({
  width = '100%',
  height,
  aspectRatio,
  radius = 'lg',
}: SkeletonProps): ReactNode {
  return (
    <div
      aria-hidden="true"
      className={styles.skeleton}
      style={{ width, height, aspectRatio, borderRadius: `var(--radius-${radius})` }}
    />
  );
}
