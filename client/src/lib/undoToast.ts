import { toast } from "sonner";
import { ApiError } from "./api";
import { announce } from "./announce";

/** Long enough to notice a slip; sonner's own 4 s is gone by the time one looks up. */
export const UNDO_MS = 8000;

/** A food's name can be 200 characters, which would fill a phone's screen. */
const short = (name: string) => (name.length > 40 ? `${name.slice(0, 39).trimEnd()}…` : name);

const shown = new Set<string | number>();
/** Counts the users: an Undo that fails after a sign-out isn't offered to the next one. */
let turn = 0;

/** The server's no is for good, such as a set logged again since. Anything else may work the next time. */
const forGood = (err: unknown) => err instanceof ApiError && err.status >= 400 && err.status < 500;

/** "Set 2 deleted", with Undo. Shown once the delete has landed, so Undo can't reach the server before it. */
export function offerUndo(what: string, undo: () => Promise<unknown>, { gone = "deleted", back = "restored" } = {}): void {
  offer(`${short(what)} ${gone}`, "Undo", short(what), undo, back);
}

function offer(says: string, label: string, what: string, undo: () => Promise<unknown>, back: string): void {
  let used = false;
  const mine = turn;
  const id = toast(says, {
    duration: UNDO_MS,
    action: {
      label,
      onClick: () => {
        // The toast can still be tapped while it fades, and a food or cardio entry would come back twice.
        if (used) return;
        used = true;
        // What comes back is only seen. Why it failed is said by its own toast.
        undo().then(
          () => announce(`${what} ${back}`),
          // Not taken back, it would be lost: the toast went when it was pressed.
          (err: unknown) => void (mine === turn && !forGood(err) && offer(`${what} not ${back}`, "Try again", what, undo, back)),
        );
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
  turn++;
  for (const id of shown) toast.dismiss(id);
  shown.clear();
}
