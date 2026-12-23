import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { useSent } from "../src/hooks/useSent";

function Page({ take }: { take: (day: string) => void }) {
  useSent("day", take);
  const navigate = useNavigate();
  const { state } = useLocation();
  return (
    <>
      <p>{JSON.stringify(state)}</p>
      <button onClick={() => void navigate("/food", { state: { day: "2026-08-02" } })}>again</button>
    </>
  );
}

describe("useSent", () => {
  it("takes what a link sent once, forgets it, and takes the next one on the same page", async () => {
    const take = vi.fn();
    render(
      <MemoryRouter initialEntries={[{ pathname: "/food", state: { day: "2026-08-01" } }]}>
        <Page take={take} />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText("null")).toBeInTheDocument());
    expect(take.mock.calls).toEqual([["2026-08-01"]]);
    await userEvent.click(screen.getByRole("button", { name: "again" }));
    await waitFor(() => expect(take.mock.calls).toEqual([["2026-08-01"], ["2026-08-02"]]));
    await waitFor(() => expect(screen.getByText("null")).toBeInTheDocument());
  });
});
