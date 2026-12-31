import type { ReactNode } from "react";
import { Beside, Gate } from "./Gate";

/** The frame of every screen outside the app: the name, one line of what this is, and what to do about it. */
export function AuthShell({
  title,
  subtitle,
  alert = false,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  /** The title reports a failure: said again each time, so a retry that fails too is heard. */
  alert?: boolean;
  children?: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Gate>
      <div className="mx-auto flex min-h-dvh w-full max-w-[1680px] flex-col pr-[max(1.5rem,env(safe-area-inset-right))] pl-[max(1.5rem,env(safe-area-inset-left))] pt-[max(46px,env(safe-area-inset-top))] pb-10 lg:justify-center lg:px-(--m) lg:py-[60px]">
        <Beside rows={["Dash", "board"]}>
          <p className="sr-only">Dashboard</p>
          <div role={alert ? "alert" : undefined}>
            <h1 className="place text-[1.3125rem] leading-[1.15] text-balance lg:text-[1.75rem]">{title}</h1>
            {subtitle && <p className="mt-2 text-muted">{subtitle}</p>}
          </div>
          {children && <div className="mt-[22px]">{children}</div>}
          {footer && <div className="mt-6 text-muted">{footer}</div>}
        </Beside>
      </div>
    </Gate>
  );
}
