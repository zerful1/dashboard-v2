import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, act, waitFor } from "@testing-library/react";
import { Announcer } from "../src/components/ui/Announcer";
import { OfflineBanner } from "../src/components/ui/OfflineBanner";

function setOnLine(value: boolean) {
  Object.defineProperty(window.navigator, "onLine", {
    value,
    configurable: true,
  });
}

afterEach(() => {
  setOnLine(true);
  vi.restoreAllMocks();
});

describe("OfflineBanner", () => {
  it("renders nothing while online", () => {
    setOnLine(true);
    const { container } = render(<OfflineBanner />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders on mount when already offline", () => {
    // Opening the app already offline fires no 'offline' event.
    setOnLine(false);
    render(<OfflineBanner />);
    expect(screen.getByText(/offline/i)).toBeInTheDocument();
  });

  it("appears when the connection drops and clears when it returns", () => {
    setOnLine(true);
    render(<OfflineBanner />);
    expect(screen.queryByText(/offline/i)).toBeNull();

    act(() => {
      setOnLine(false);
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByText(/offline/i)).toBeInTheDocument();

    act(() => {
      setOnLine(true);
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.queryByText(/offline/i)).toBeNull();
  });

  it("is read out from the place that is always on the page", async () => {
    setOnLine(false);
    render(<Announcer />);
    render(<OfflineBanner />);
    // Politely: being offline is worth knowing, not interrupting for.
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/offline.*won’t save/i));
  });

  it("says changes will not save, not merely that you are offline", () => {
    // The load-bearing half: writes are NOT queued, so a set logged offline is lost.
    setOnLine(false);
    render(<OfflineBanner />);
    expect(screen.getByText(/won’t save/i)).toBeInTheDocument();
  });

  it("stops listening once unmounted", () => {
    setOnLine(true);
    const remove = vi.spyOn(window, "removeEventListener");
    const { unmount } = render(<OfflineBanner />);
    unmount();
    const events = remove.mock.calls.map((c) => c[0]);
    expect(events).toContain("online");
    expect(events).toContain("offline");
  });
});
