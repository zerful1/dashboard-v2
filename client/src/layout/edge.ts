/** How far a desktop page's words stand in from the window's edge, in px: --m in styles.css, and half of what is past 1680. */
export const pageEdge = (w: number): number => Math.min(88, Math.max(40, w * 0.044)) + Math.max(0, (w - 1680) / 2);
