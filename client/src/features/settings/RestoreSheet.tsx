import { useRef, useState } from "react";
import { toast } from "sonner";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useFormFailure } from "@/hooks/useFormFailure";
import { restoreApi } from "@/api/restore";
import { Sheet } from "@/components/ui/Sheet";
import { Button, buttonClass } from "@/components/ui/Button";
import { SheetAction } from "@/components/ui/SheetAction";
import { FormError } from "@/components/ui/FormError";
import { ApiError } from "@/lib/api";
import { plural } from "@/lib/number";
import { failureMessage, writeFailureMessage } from "@/lib/queryClient";
import { cantSend, missingParts, packBody, readDownload, staysLine, total, type PackedBody } from "./restoreFile";

/** The toast's own words, since both mutations opt out; offline and timeout read as elsewhere in the app. */
const message = (err: Error, words: (err: Error) => string) =>
  err instanceof ApiError && err.status === 403 ? "The demo can't restore downloads." : words(err);

/** "Weigh-ins 2" or "18 sets" as its figure and its word, singular for one. */
function figureAndWord(part: string): [string, string] {
  const n = /\d+/.exec(part)![0];
  const word = part.replace(n, "").trim().toLowerCase();
  return [n, n === "1" ? word.replace(/s$/, "") : word];
}

/** The sheet's body; Sheet unmounts it on close, so every opening starts with no old file, preview or error. */
function RestoreBody({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const [packed, setPacked] = useState<PackedBody | null>(null);
  // Why a picked file was never sent: not a download, or too large.
  const [refused, setRefused] = useState<string | null>(null);
  const picks = useRef(0);
  const [name, setName] = useState<string | null>(null);

  // It saves nothing, so its failure matters only here.
  const preview = useMutation({ mutationFn: (p: PackedBody) => restoreApi.preview(p), meta: { errorToast: false } });
  const restore = useMutation({
    mutationFn: (p: PackedBody) => restoreApi.restore(p),
    meta: useFormFailure(),
    onSuccess: ({ added, kept }) => {
      void qc.invalidateQueries();
      onDone();
      const n = total(added);
      // Another device can restore the same file between the preview and this.
      const none = staysLine(kept) ?? "Everything in this file is already here";
      toast.success(n === 0 ? none : `Added back ${plural(n, "thing")}`);
    },
  });

  async function onPick(file: File | undefined) {
    // A newer pick can overtake this read; whichever finishes last must not put the older file on screen.
    const pick = ++picks.current;
    preview.reset();
    restore.reset();
    setPacked(null);
    setRefused(null);
    setName(file?.name ?? null);
    if (!file) return;
    const read = await readDownload(file);
    if (pick !== picks.current) return;
    if ("refused" in read) return setRefused(read.refused);
    const body = await packBody(read.text);
    if (pick !== picks.current) return;
    const unsendable = cantSend(body);
    if (unsendable) return setRefused(unsendable);
    setPacked(body);
    preview.mutate(body);
  }

  // Only the second saves anything, so only its failure says whether it did.
  const error = restore.error ? message(restore.error, writeFailureMessage) : preview.error && message(preview.error, failureMessage);
  const parts = preview.data && missingParts(preview.data.added);
  const stays = preview.data && staysLine(preview.data.kept);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col items-start">
        <label htmlFor="restore-file" className="lbl">
          Your download
        </label>
        {/* The real input stays for the keyboard and screen readers; the word after it is what's seen. */}
        <input
          id="restore-file"
          type="file"
          accept="application/json,.json"
          // A restore still running would finish after a new pick and close the sheet on a file it never sent.
          disabled={restore.isPending}
          onChange={(e) => {
            void onPick(e.target.files?.[0]);
            // Or the same file, picked again after a failure, is no change.
            e.target.value = "";
          }}
          className="peer sr-only"
        />
        <label
          htmlFor="restore-file"
          className={buttonClass(
            "ghost",
            "max-w-full cursor-pointer [overflow-wrap:anywhere] peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-disabled:cursor-default peer-disabled:text-muted",
          )}
        >
          {name ?? "Choose a file"}
        </label>
      </div>

      {refused && <FormError>{refused}</FormError>}
      {preview.isPending && <p className="text-muted">Checking the file…</p>}
      {error && <FormError>{error}</FormError>}

      {parts && parts.length === 0 && (
        <p className="text-muted">{stays ? `${stays}. Everything else in this file is already here.` : "Everything in this file is already here."}</p>
      )}
      {parts && parts.length > 0 && (
        <>
          <ul className="grid grid-cols-[minmax(70px,max-content)_minmax(0,1fr)] gap-x-4 gap-y-3">
            {parts.map((part) => {
              const [n, word] = figureAndWord(part);
              return (
                <li key={part} className="col-span-2 grid grid-cols-subgrid items-end">
                  <span className="figure text-[58px]">{n}</span> <span className="leading-none">{word}</span>
                </li>
              );
            })}
          </ul>
          <p className="text-muted">
            {stays && `${stays}. `}Everything else in the file is already here. Nothing in your account will change or be removed.
          </p>
          <SheetAction>
            <Button loading={restore.isPending} onClick={() => packed && restore.mutate(packed)}>
              Add them back
            </Button>
          </SheetAction>
        </>
      )}
    </div>
  );
}

/** Restore from a download: a preview of what's missing, then one button. */
export function RestoreSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Restore from a download">
      <RestoreBody onDone={onClose} />
    </Sheet>
  );
}
