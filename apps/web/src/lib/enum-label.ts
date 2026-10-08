/** `SMART_CASUAL` -> "Smart casual": API enum values are never shown raw (AGENTS/DESIGN_SYSTEM.md §8). */
export function enumLabel(value: string): string {
  const words = value.toLowerCase().split('_').join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
