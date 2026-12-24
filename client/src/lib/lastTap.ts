/** Where the last press landed. An iPhone doesn't focus a tapped button, so focus alone can't say what opened a sheet. */
let tap: { x: number; y: number; on: HTMLElement | null; at: number } | null = null;

if (typeof window !== "undefined") {
  const keep = (e: PointerEvent) => {
    const on = e.target instanceof Element ? e.target.closest<HTMLElement>("button, a[href]") : null;
    tap = { x: e.clientX, y: e.clientY, on, at: Date.now() };
  };
  window.addEventListener("pointerdown", keep, { capture: true, passive: true });
}

/** The last press, if it was recent enough to have opened what is opening now. */
export const lastTap = () => (tap && Date.now() - tap.at < 1500 ? tap : null);
