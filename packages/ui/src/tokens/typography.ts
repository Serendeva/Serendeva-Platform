/**
 * Type scale (AGENTS/DESIGN_SYSTEM.md §3.2). Sizes and line heights are in px;
 * web renders them as rem (÷ 16), mobile as pt. `tracking` is in em.
 */

export const TYPE_STYLE_NAMES = [
  'display',
  'title1',
  'title2',
  'metric',
  'heading',
  'body',
  'bodySmall',
  'label',
  'badge',
] as const;

export type TypeStyleName = (typeof TYPE_STYLE_NAMES)[number];

/** `display` is Playfair Display (≥ 24 px only); `sans` is Inter. */
export type FontFamilyRole = 'display' | 'sans';

export type FontWeight = 400 | 500 | 600 | 700;

export interface TextMetrics {
  readonly size: number;
  readonly lineHeight: number;
}

export interface TypeStyle {
  readonly family: FontFamilyRole;
  readonly weight: FontWeight;
  readonly tracking: number;
  readonly uppercase?: true;
  readonly web: TextMetrics;
  readonly mobile: TextMetrics;
}

export const typography: Readonly<Record<TypeStyleName, TypeStyle>> = {
  display: {
    family: 'display',
    weight: 700,
    tracking: -0.02,
    web: { size: 64, lineHeight: 72 },
    mobile: { size: 40, lineHeight: 46 },
  },
  title1: {
    family: 'display',
    weight: 600,
    tracking: 0,
    web: { size: 32, lineHeight: 40 },
    mobile: { size: 30, lineHeight: 36 },
  },
  title2: {
    family: 'display',
    weight: 600,
    tracking: 0,
    web: { size: 24, lineHeight: 32 },
    mobile: { size: 24, lineHeight: 30 },
  },
  metric: {
    family: 'display',
    weight: 700,
    tracking: -0.05,
    web: { size: 40, lineHeight: 48 },
    mobile: { size: 32, lineHeight: 38 },
  },
  heading: {
    family: 'sans',
    weight: 500,
    tracking: 0,
    web: { size: 20, lineHeight: 28 },
    mobile: { size: 20, lineHeight: 28 },
  },
  body: {
    family: 'sans',
    weight: 400,
    tracking: 0,
    web: { size: 16, lineHeight: 24 },
    mobile: { size: 16, lineHeight: 24 },
  },
  bodySmall: {
    family: 'sans',
    weight: 400,
    tracking: 0,
    web: { size: 14, lineHeight: 20 },
    mobile: { size: 14, lineHeight: 20 },
  },
  /** The signature of the system: buttons, nav, eyebrows, field labels. */
  label: {
    family: 'sans',
    weight: 600,
    tracking: 0.1,
    web: { size: 12, lineHeight: 16 },
    mobile: { size: 12, lineHeight: 16 },
  },
  badge: {
    family: 'sans',
    weight: 400,
    tracking: 0.04,
    uppercase: true,
    web: { size: 10, lineHeight: 15 },
    mobile: { size: 10, lineHeight: 15 },
  },
};
