import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { shiftISO } from "@dashboard/shared";
import type { Lie } from "./camera";
import type { Overflight } from "./overflight";
import { startScene, type Frame, type Scene, type Words } from "./scene";
import type { Helm } from "./useHelm";

const FADE_MS = 220;

/** The start and end of the scene: the hills are made and dived into, and on the way back let go. */
export function useScene({ map, ground, marks, start }: Overflight, { safe, scroller, scene, setAuto, at, follow }: Helm, { onFrame, lie, landing, onDay, onGone, onFail }: {
  onFrame: (frame: Frame) => Words;
  lie: () => Lie;
  landing: boolean;
  onDay: (day: string) => void;
  onGone: () => void;
  onFail: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const names = useRef<HTMLUListElement>(null);
  const [shown, setShown] = useState(false);

  /** Down into the hills and off, whether for the first time or called back on its way up. */
  const leave = (s: Scene) => {
    scroller.current!.focus({ preventScroll: true });
    setShown(true);
    setAuto(safe);
    s.dive(true);
    s.cruise(safe);
  };

  // Asked for afresh: the map may be closer by the time it lands.
  const lies = useRef(lie);
  useLayoutEffect(() => {
    lies.current = lie;
  });
  useEffect(() => {
    let made: Scene | null = null;
    const begin = () => {
      if (!host.current || !names.current) return;
      const canvas = document.createElement("canvas");
      canvas.className = "h-full w-full";
      host.current.replaceChildren(canvas);
      const stands = [...names.current.children].map((el, i) => ({ ...marks[i]!, el: el as HTMLElement, name: el.firstElementChild as HTMLElement, pole: !!marks[i]!.figure }));
      made = startScene({ canvas, ground, marks: stands, lie: () => lies.current(), sway: safe, start, onFrame, onArrive: () => setAuto(false) });
      if (!made) return onFail();
      scene.current = made;
      follow(start);
      leave(made);
    };
    // After the next paint: making the hills takes a moment, and the word that was pressed should light first.
    let later: ReturnType<typeof setTimeout>;
    const frame = requestAnimationFrame(() => (later = setTimeout(begin)));
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(later);
      made?.stop();
      scene.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one flight, over the land it began with
  }, []);

  const was = useRef(landing);
  useEffect(() => {
    if (was.current === landing) return;
    was.current = landing;
    if (!scene.current) return onGone();
    if (!landing) return leave(scene.current);
    setAuto(false);
    scene.current.cruise(false);
    // The map comes out from under it on the day it was over, or stays as it was if that is where it began.
    if (at.current.day !== Math.round(start * 7 + 3)) onDay(shiftISO(map.start, at.current.day));
    scene.current.dive(false, () => setShown(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each change of mind
  }, [landing]);
  useEffect(() => {
    if (shown || !landing) return;
    const gone = setTimeout(onGone, FADE_MS);
    return () => clearTimeout(gone);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once it has faded
  }, [shown, landing]);

  return { host, names, shown };
}
