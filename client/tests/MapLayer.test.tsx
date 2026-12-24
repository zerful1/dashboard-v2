import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { MapLayer } from "../src/layout/MapLayer";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";

vi.mock("@/auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "u1", email: "a@b.com", demo: false }, loading: false }) }));
afterEach(() => vi.restoreAllMocks());

function Page() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Whole map</button>
      <button onClick={() => setOpen(false)}>close it</button>
      {open && <MapLayer index={2} view={{ w: 393, h: 852 }} wide={false} day={null} onDay={() => {}} onClose={() => setOpen(false)} />}
    </>
  );
}

describe("the map on a phone", () => {
  it("takes focus to the open page, and gives it back to the button that opened it", async () => {
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => Promise.reject(new Error(`unmocked path: ${path}`)));
    render(
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter>
          <Page />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const opener = screen.getByRole("button", { name: "Whole map" });
    await userEvent.click(opener);
    expect(document.activeElement).toHaveAttribute("aria-current", "page");
    // Closed without a click, as Escape and Back do: a click would move focus itself.
    screen.getByText("close it").click();
    await vi.waitFor(() => expect(opener).toHaveFocus());
  });
});
