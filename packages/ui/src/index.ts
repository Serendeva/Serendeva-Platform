// @serendeva/ui — design tokens and their contrast checks, shared by web and mobile.
// Tokens are pure data (no React, no React Native); components live in each app's own kit
// until a shared one is justified (AGENTS/DESIGN_SYSTEM.md §3 and §5).
export * from './tokens';
export {
  compositeOver,
  contrastRatio,
  parseColour,
  relativeLuminance,
} from './contrast/colour-math';
export type { Rgba } from './contrast/colour-math';
export {
  BOUNDARY_CONTRAST_FLOOR,
  CONTRAST_RULES,
  TEXT_CONTRAST_FLOOR,
  evaluateContrast,
  findContrastFailures,
} from './contrast/contrast-rules';
export type { ContrastResult, ContrastRule } from './contrast/contrast-rules';
export { colourVariableName, renderTokensCss } from './css/render-tokens-css';
