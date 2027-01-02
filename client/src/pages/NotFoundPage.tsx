import { Link } from "react-router-dom";
import { buttonClass } from "@/components/ui/Button";
import { Beside } from "@/layout/Gate";

/** The catch-all inside the protected routes, so the trail stays around a missing address. */
export function NotFoundPage() {
  return (
    // Up into the space the page's own name would have had, which a missing address has not got.
    <div className="-mx-5 -mt-[66px] px-6 lg:mx-0 lg:mt-0 lg:px-0">
      <Beside rows={["Not", "found"]}>
        <h1 className="place text-[1.3125rem] leading-[1.15] lg:text-[1.75rem]">Page not found</h1>
        <p className="mt-2 text-muted">That address doesn&apos;t match anything in this app.</p>
        <Link to="/" className={buttonClass("ghost", "mt-6")}>
          Back to Home
        </Link>
      </Beside>
    </div>
  );
}
