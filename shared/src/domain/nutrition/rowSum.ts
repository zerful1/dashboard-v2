/** A total its rows add up to: each is rounded first, as its own row shows it. Two rows of 10 under a 21 read as a mistake. */
export const rowSum = (xs: number[]): number => xs.reduce((sum, x) => sum + Math.round(x), 0);
