import { describe, it, expect, vi, afterEach } from "vitest";
import { render, waitFor, act } from "@testing-library/react";
import { onlineManager, QueryClientProvider } from "@tanstack/react-query";
import { shiftISO, toLocalISO } from "@dashboard/shared";
import { LandProvider, useLand } from "../src/land/LandProvider";
import { landFrom, type Land } from "../src/land/field";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

const today = toLocalISO();
const entries = Array.from({ length: 30 }, (_, i) => ({
  id: `w${i}`, user_id: "u1", date: shiftISO(today, -i), weight_kg: 80 + (i % 7), notes: null, created_at: "",
}));

afterEach(() => {
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
});

describe("LandProvider", () => {
  it("does not keep the invented land of a start with no signal once the weigh-ins arrive", async () => {
    onlineManager.setOnline(false);
    vi.spyOn(apiModule, "api").mockImplementation(async () => entries as never);
    let land: Land | null = null;
    const Read = () => {
      land = useLand();
      return null;
    };
    render(
      <QueryClientProvider client={createQueryClient()}>
        <LandProvider>
          <Read />
        </LandProvider>
      </QueryClientProvider>,
    );
    // Something to draw meanwhile.
    expect(land).not.toBeNull();
    expect(land).not.toEqual(landFrom(entries, today));
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(land).toEqual(landFrom(entries, today)));
  });
});
