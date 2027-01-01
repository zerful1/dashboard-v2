import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/auth/AuthProvider";
import { failureMessage } from "@/lib/queryClient";
import { Button, buttonClass } from "@/components/ui/Button";
import { Decor } from "@/components/ui/Decor";
import { FormError } from "@/components/ui/FormError";
import { useRem } from "@/hooks/useRem";
import { useViewport } from "@/hooks/useViewport";
import { useWide } from "@/hooks/useWide";
import { CutTitle } from "@/land/CutTitle";
import { isSideways } from "@/land/PlaceName";
import { GATE_BOX } from "@/land/places";
import { pageEdge } from "@/layout/edge";
import { Gate } from "@/layout/Gate";
import { cn } from "@/lib/cn";

const DOES = [
  "Logs gym sessions set by set, and suggests the next set from your history",
  "Counts the sets each muscle has had, draws them on a body, and names the muscles left out",
  "Tracks body weight with a trend line and a projected goal date",
  "Logs food by search or barcode against calorie and protein targets",
  "Reviews each week, and keeps daily habits",
  "Shows the last year on a map, one row a week, and lets you mark time off so a holiday doesn't break a streak",
];

const STACK = ["TypeScript", "React 19", "TanStack Query", "Tailwind 4", "Node, Express", "PostgreSQL, Supabase", "Vercel"];

const WORTH_A_LOOK = [
  "Every query is scoped to its user, with an ownership test per table",
  "Works offline from a per-user cache; a failed save says so instead of vanishing",
  "The demo is kept read-only by the server, not just the buttons",
  "Dates stay as plain strings end to end, so daylight saving can't shift a day",
  "Inside the app, the hills behind each page are drawn from your last 17 weeks of weigh-ins",
];

/** The text with its hyphenated words kept whole: "weigh-" and "ins" came out on two lines. */
const whole = (text: string) =>
  text.split(/(\S+-\S+)/).map((part, i) => (i % 2 ? <span key={i} className="whitespace-nowrap">{part}</span> : part));

/** The public project page, outside ProtectedRoute; it reads only the session. */
export function AboutPage() {
  const { user, loading, enterDemo } = useAuth();
  const navigate = useNavigate();
  const view = useViewport();
  const wide = useWide();
  const rem = useRem();
  const [demoBusy, setDemoBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A navigation keeps the scroll, so without this a small phone opens here past the title.
  // Braces matter: newer browsers return a promise from scrollTo, and React would call it as the clean-up.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  async function onDemo() {
    setError(null);
    setDemoBusy(true);
    try {
      await enterDemo();
      // Pushed, not replaced as the login page does: Back returns here.
      void navigate("/");
    } catch (err) {
      setError(failureMessage(err));
    } finally {
      setDemoBusy(false);
    }
  }

  return (
    <Gate>
      <div className="relative mx-auto w-full max-w-[1680px] pr-[max(1.5rem,env(safe-area-inset-right))] pl-[max(1.5rem,env(safe-area-inset-left))] pt-[max(46px,env(safe-area-inset-top))] pb-16 lg:px-(--m) lg:pt-[70px]">
        <h1 className="sr-only">Dashboard</h1>
        <Decor>
          <CutTitle rows={["Dashboard"]} box={GATE_BOX} width={wide ? Math.min(view.w, 1680) - 2 * pageEdge(Math.min(view.w, 1680)) : view.w - (isSideways(view) ? 120 : 3 * rem)} most={wide ? 128 : 110} />
        </Decor>

        {/* On a phone the parts are stops down one road, as Home's are; on a desktop, columns. */}
        <div className="relative mt-[30px] grid grid-cols-1 gap-10 before:absolute before:-top-6 before:-bottom-16 before:left-[10.5px] before:w-[1.5px] before:bg-muted lg:grid-cols-4 lg:gap-x-[clamp(36px,4vw,72px)] lg:gap-y-[54px] lg:before:hidden">
          <Stop here className="lg:col-span-4 lg:max-w-[860px]">
            <p className="text-[1.3125rem] large-text:text-[1.125rem] leading-tight font-[650] font-stretch-[108%] lg:text-[30px]">
              {whole(
                "A personal tracker for training, body weight, food and habits: my own single-user app, rebuilt as a full-stack, multi-user web app.",
              )}
            </p>

            {/* Only a quiet spinner while the session is checked, at the row's own height: a signed-in visitor must not
                see the demo flash before "Open the app". A check that failed outright offers the signed-out actions, as
                /login does. */}
            <div className="mt-5 flex min-h-14 flex-wrap items-center gap-x-6 gap-y-2">
              {loading ? (
                <span
                  role="status"
                  aria-label="Checking your session"
                  className="h-4 w-4 animate-spin rounded-full border-2 border-muted border-t-transparent"
                />
              ) : user ? (
                <Link to="/" className={buttonClass("primary")}>
                  Open the app
                </Link>
              ) : (
                <>
                  <Button loading={demoBusy} onClick={onDemo}>
                    Try the demo
                  </Button>
                  <Link to="/login" className={buttonClass("ghost")}>
                    Sign in
                  </Link>
                </>
              )}
            </div>
            {error && (
              <div className="mt-3">
                <FormError>{error}</FormError>
              </div>
            )}
          </Stop>

          <Stop title="What it does">
            <Points items={DOES} />
          </Stop>
          <Stop title="Built with">
            <ul className="figure text-[1.625rem] leading-[1.2] font-[350]">
              {STACK.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </Stop>
          <Stop title="Worth a look">
            <Points items={WORTH_A_LOOK} />
          </Stop>
          <Stop title="How it was built">
            <p>
              {whole(
                "Designed and directed by me, built with Claude Code as an AI pair programmer. Every change started as a written spec, was built test-first and reviewed before merging.",
              )}
            </p>
          </Stop>
        </div>
      </div>
    </Gate>
  );
}

/** One part of the page, with its stop on the phone's road; `here` is the first, filled as the current stop is on Home. */
function Stop({ title, here = false, className, children }: { title?: string; here?: boolean; className?: string; children: ReactNode }) {
  return (
    <section className={cn("relative pl-11 [overflow-wrap:anywhere] large-text:pl-7 lg:pl-0", className)}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" className="absolute top-1 left-[3.25px] lg:hidden">
        <circle cx="8" cy="8" r="7" fill={here ? "var(--color-text)" : "var(--color-bg)"} stroke={here ? "var(--color-text)" : "var(--color-muted)"} strokeWidth="1.5" />
      </svg>
      {title && <h2 className="place mb-2.5 text-[1.1875rem]">{title}</h2>}
      {children}
    </section>
  );
}

function Points({ items }: { items: string[] }) {
  return (
    <ul>
      {items.map((t) => (
        <li key={t} className="py-[7px] lg:border-t lg:border-raised lg:py-[11px]">
          {whole(t)}
        </li>
      ))}
    </ul>
  );
}
