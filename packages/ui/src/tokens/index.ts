/**
 * Design tokens: pure data, no React and no React Native (AGENTS/DESIGN_SYSTEM.md §3).
 * Web reads them as CSS variables (`@serendeva/ui/tokens.css`); mobile imports them directly.
 */
import { chart } from './chart';
import { darkColours, lightColours } from './colour';
import { elevation } from './elevation';
import { motion } from './motion';
import { radius } from './radius';
import { space } from './space';
import { typography } from './typography';
import { z } from './z';

export type ThemeName = 'light' | 'dark';

export const tokens = {
  colour: { light: lightColours, dark: darkColours },
  typography,
  space,
  radius,
  elevation,
  motion,
  z,
  chart,
} as const;

export { chart } from './chart';
export type { ChartTokens } from './chart';
export { COLOUR_NAMES, darkColours, lightColours } from './colour';
export type { ColourName, ColourTokens } from './colour';
export { elevation } from './elevation';
export type { ElevationLevel, ShadowSpec } from './elevation';
export { motion } from './motion';
export type { DurationName, EasingName } from './motion';
export { radius } from './radius';
export type { RadiusName } from './radius';
export { space } from './space';
export type { SpaceStep } from './space';
export { TYPE_STYLE_NAMES, typography } from './typography';
export type {
  FontFamilyRole,
  FontWeight,
  TextMetrics,
  TypeStyle,
  TypeStyleName,
} from './typography';
export { z } from './z';
export type { ZLayer } from './z';
