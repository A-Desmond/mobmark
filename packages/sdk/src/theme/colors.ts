/** Neutral surfaces shared with the expanded floating menu. */
export const darkSurfaces = {
  background: '#171717',
  card: '#222222',
  control: '#2b2b2b',
  inset: '#1b1b1b',
  border: '#3d3d3d',
} as const;

/**
 * The collapsed floating button is dark in light mode and white in dark mode. The icon takes
 * the opposite colour, and the border is a step lighter or darker than the button, so its edge
 * shows without a coloured ring.
 */
export function floatingButtonColors(dark: boolean) {
  return dark ? { icon: '#000', border: '#d1d1d6' } : { icon: '#fff', border: '#3a3a3c' };
}
