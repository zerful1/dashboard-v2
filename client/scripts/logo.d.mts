/** Each returns a whole SVG document, except ringedWorld, which returns the shapes alone. */
export function icon(): string;
export function maskableIcon(): string;
export function tabIcon(): string;
export function ringedWorld(cx: number, cy: number, r: number): string;
