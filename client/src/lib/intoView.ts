/** A ref for what appears under a box being typed in: with a phone's keyboard up it came in unseen behind it. */
export const intoView = (el: HTMLElement | null): void => {
  el?.scrollIntoView?.({ block: "nearest" });
};
