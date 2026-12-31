/** To a tenth, a half going up. Summed as it is, 130.1 and 131.2 come to a hair under 130.65, and the goal's start, worked out by the database, read a tenth more. */
export const round1 = (n: number) => Math.round(Number((n * 10).toFixed(6))) / 10;

/** To the hundredth, which a 1.25 kg plate needs, and without the float dust of halving and subtracting. */
export const round2 = (n: number) => Math.round(n * 100) / 100;
