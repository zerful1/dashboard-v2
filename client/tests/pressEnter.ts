import { fireEvent } from "@testing-library/react";

/**
 * Enter in the box that has the focus, as a browser takes it: it presses the first button that sends the box's form, wherever
 * that button stands. user-event looks for one inside the form only, and a sheet's stands at its foot.
 */
export function pressEnter(): void {
  const { form } = document.activeElement as HTMLInputElement;
  const button = [...(form?.elements ?? [])].find((e) => e instanceof HTMLButtonElement && e.type === "submit");
  if (!button) throw new Error("Enter does nothing here");
  fireEvent.click(button);
}
