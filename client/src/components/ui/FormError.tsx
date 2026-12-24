import type { ReactNode } from "react";

/** Failed-submission banner; each auth page keeps its own handler so ForgotPassword's defence stays on. */
export function FormError({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="border-l-2 border-negative py-0.5 pl-3 text-negative"
    >
      {children}
    </p>
  );
}
