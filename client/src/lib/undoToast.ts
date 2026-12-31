import { toast } from "sonner";
import { announce } from "./announce";

/** Long enough to notice a slip; sonner's own 4 s is gone by the time one looks up. */
export const UNDO_MS = 8000;

/** A food's name can be 200 characters, which would fill a phone's screen. */
const short = (name: string) => (name.length > 40 ? `${name.slice(0, 39).trimEnd()}…` : name);

const shown = new Set<string | number>();

/** "Set 2 deleted", with Undo. Shown once the delete has landed, so Undo can't reach the server before it. */
export function offerUndo(what: string, undo: () => Promise<unknown>, { gone = "deleted", back = "restored" } = {}): void {
  let used = false;
  const id = toast(`${short(what)} ${gone}`, {
    duration: UNDO_MS,
    action: {
      label: "Undo",
      onClick: () => {
        // The toast can still be tapped while it fades, and a food or cardio entry would come back twice.
        if (used) return;
        used = true;
        // What comes back is only seen. A failure speaks through its own toast.
        undo().then(() => announce(`${short(what)} ${back}`), () => {});
      },
    },
    // An outline: a filled white button would claim to be the screen's one action.
    actionButtonStyle: {
      height: "44px",
      padding: "0 16px",
      borderRadius: "0",
      border: "1px solid var(--color-edge)",
      background: "transparent",
      color: "var(--color-text)",
    },
  });
  shown.add(id);
}

/** Takes every Undo away: on a change of user, one would write this person's data into the next account. */
export function dismissUndos(): void {
  for (const id of shown) toast.dismiss(id);
  shown.clear();
}
