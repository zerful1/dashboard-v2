import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { BARCODE, hitToChoice, itemToChoice, type FoodChoice } from "@dashboard/shared";
import { nutritionApi } from "@/api/nutrition";
import { ApiError } from "@/lib/api";
import { announce } from "@/lib/announce";
import { failureMessage } from "@/lib/queryClient";
import { useOnline } from "@/hooks/useOnline";
import { useSaid } from "@/hooks/useSaid";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { Spinner } from "@/components/ui/Spinner";
import { useBarcodeCamera, type CameraState } from "./useBarcodeCamera";

const CAMERA_TEXT: Record<CameraState, string> = {
  starting: "Starting the camera…",
  scanning: "Point the camera at a barcode.",
  denied: "Camera access was refused. Type the barcode below instead.",
  unavailable: "No camera here. Type the barcode below instead.",
};

type Status =
  | { kind: "scanning" }
  | { kind: "looking" }
  | { kind: "missing"; code: string; message: string }
  | { kind: "failed"; message: string };

/** A barcode's food as a choice; one already in the library comes back as saved. */
export async function barcodeChoice(code: string): Promise<FoodChoice> {
  const r = await nutritionApi.barcode(code);
  return r.source === "library" ? itemToChoice(r.item) : hitToChoice(r.hit);
}

/** The camera lives only while scanning: unmounting it releases the stream. */
function CameraView({ onCode, ignore }: { onCode: (code: string) => void; ignore: string | null }) {
  const video = useRef<HTMLVideoElement>(null);
  const state = useBarcodeCamera(video, onCode, ignore);
  // Only what changes what to do next.
  useSaid(state === "denied" || state === "unavailable" ? CAMERA_TEXT[state] : "");
  return (
    <div>
      {(state === "starting" || state === "scanning") && (
        <div className="relative mt-3">
          <video ref={video} aria-label="Camera" muted playsInline autoPlay className="block aspect-[4/3] w-full rounded-card bg-black object-cover" />
          {/* Corners to aim by. */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-[16%] inset-y-[24%]">
            <i className="absolute top-0 left-0 size-[30px] border-t-2 border-l-2 border-accent" />
            <i className="absolute top-0 right-0 size-[30px] border-t-2 border-r-2 border-accent" />
            <i className="absolute bottom-0 left-0 size-[30px] border-b-2 border-l-2 border-accent" />
            <i className="absolute right-0 bottom-0 size-[30px] border-r-2 border-b-2 border-accent" />
          </div>
        </div>
      )}
      <p className="mt-3 font-semibold">{CAMERA_TEXT[state]}</p>
    </div>
  );
}

/** Scan or type a barcode, then go to the amount step; an unknown code offers the Custom form with it attached. */
export function ScanTab({ onFound, onAddYourself, ignore = null }: {
  onFound: (choice: FoodChoice, code: string) => void;
  onAddYourself: (barcode: string) => void;
  /** The packet just added, which the camera may still be pointed at. Typing its code still works. */
  ignore?: string | null;
}) {
  const online = useOnline();
  const [status, setStatus] = useState<Status>({ kind: "scanning" });
  const [typed, setTyped] = useState("");
  const codeId = useId();
  // An answer belongs to the lookup that asked: a newer lookup, or leaving the tab, makes it stale.
  const latest = useRef(0);
  useEffect(() => () => void latest.current++, []);

  async function lookUp(code: string) {
    const ask = ++latest.current;
    setStatus({ kind: "looking" });
    try {
      const choice = await barcodeChoice(code);
      if (ask !== latest.current) return;
      onFound(choice, code);
    } catch (err) {
      if (ask !== latest.current) return;
      const missing = err instanceof ApiError && err.status === 404;
      const message = missing ? "That barcode isn't in Open Food Facts" : failureMessage(err);
      setStatus(missing ? { kind: "missing", code, message } : { kind: "failed", message });
      announce(message);
    }
  }

  function submitTyped(e: FormEvent) {
    e.preventDefault();
    const code = typed.trim();
    if (BARCODE.test(code)) void lookUp(code);
  }

  if (!online) return <p className="pt-[18px] text-muted">Scanning needs a connection.</p>;

  return (
    <div className="space-y-3">
      {status.kind === "scanning" && <CameraView ignore={ignore} onCode={(code) => void lookUp(code)} />}
      {status.kind === "looking" && <Spinner label="Looking up the barcode" />}
      {status.kind === "missing" && (
        <div className="space-y-2 pt-3">
          <p className="font-semibold">{status.message}</p>
          <div className="flex flex-wrap gap-x-6">
            <Button variant="ghost" onClick={() => onAddYourself(status.code)}>Add it yourself</Button>
            <Button variant="subtle" className="px-0 underline underline-offset-[6px]" onClick={() => setStatus({ kind: "scanning" })}>Scan again</Button>
          </div>
        </div>
      )}
      {status.kind === "failed" && (
        <div className="space-y-2 pt-3">
          <p className="text-muted">{status.message}</p>
          <Button variant="ghost" onClick={() => setStatus({ kind: "scanning" })}>Scan again</Button>
        </div>
      )}
      <form onSubmit={submitTyped} className="flex items-end gap-4">
        <div className="min-w-0 flex-1">
          <Field label="Type the barcode" htmlFor={codeId}>
            <Input id={codeId} inputMode="numeric" value={typed} onChange={(e) => setTyped(e.target.value)} />
          </Field>
        </div>
        <Button type="submit" variant="ghost" disabled={!BARCODE.test(typed.trim())}>Look up</Button>
      </form>
    </div>
  );
}
