import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "sonner";
import { TargetsSheet } from "../src/features/nutrition/TargetsSheet";
import { useTargets } from "../src/hooks/useTargets";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";
import { pressEnter } from "./pressEnter";
import type { NutritionTarget, Profile, TdeeHint } from "@dashboard/shared";

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

const PROFILE: Profile = {
  user_id: "u1", timezone: "Europe/London", updated_at: "",
  height_cm: null, birth_year: null, sex: null, activity_level: null, map_body: null,
};
const cut: NutritionTarget = {
  id: "t", user_id: "u1", effective_from: "2026-06-09", goal_mode: "cut",
  calories: 2402, protein_g: 180, fat_g: 93, carbs_g: 210, created_at: "",
};

function mockApi(hint: Omit<TdeeHint, "short_days"> & { short_days?: number }, profile: Profile = PROFILE, patchFails = false) {
  const calls: { path: string; init?: RequestInit }[] = [];
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
    calls.push({ path, init });
    if (path.startsWith("/api/nutrition/tdee")) return { short_days: 0, ...hint } as never;
    if (path === "/api/profile" && init?.method === "PATCH") {
      if (patchFails) throw new ApiError(400, "Validation failed");
      return { ...profile, ...JSON.parse(String(init.body)) } as never;
    }
    if (path === "/api/profile") return profile as never;
    throw new Error(`unexpected ${path}`);
  });
  return calls;
}

function renderSheet(addTarget = { mutate: vi.fn(), isPending: false }, targets = [cut]) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TargetsSheet open onClose={() => {}} today="2026-09-23" targets={targets} addTarget={addTarget as never} />
    </QueryClientProvider>,
  );
  return addTarget;
}

afterEach(() => vi.restoreAllMocks());

describe("TargetsSheet", () => {
  it("starts from the current target and saves a new dated row", async () => {
    mockApi({ formula: null, adaptive: null, days_logged: 3 });
    const addTarget = renderSheet();
    expect(screen.getByLabelText("Calories (kcal)")).toHaveValue("2402");
    expect(screen.getByText("Macros add up to 2,397 kcal")).toBeInTheDocument();

    await userEvent.clear(screen.getByLabelText("Calories (kcal)"));
    await userEvent.type(screen.getByLabelText("Calories (kcal)"), "2300");
    await userEvent.click(screen.getByRole("button", { name: "Save targets" }));
    expect(addTarget.mutate).toHaveBeenCalledWith(
      { effective_from: "2026-09-23", goal_mode: "cut", calories: 2300, protein_g: 180, fat_g: 93, carbs_g: 210 },
      { onSuccess: expect.any(Function) },
    );
  });

  // The button stayed grey and never said what it was waiting for.
  it("names the macros still to fill in, once the calories are", async () => {
    mockApi({ formula: null, adaptive: null, days_logged: 0 });
    renderSheet(undefined, []);
    expect(screen.queryByText(/Fill in/)).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Calories (kcal)"), "2200");
    expect(screen.getByText("Fill in protein, carbs and fat to save")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Protein (g)"), "170");
    expect(screen.getByText("Fill in carbs and fat to save")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Carbs (g)"), "210");
    await userEvent.type(screen.getByLabelText("Fat (g)"), "75");
    expect(screen.getByText("Macros add up to 2,195 kcal")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save targets" })).toBeEnabled();
  });

  // Two forms in one sheet: Enter among the body details must not save the targets.
  it("saves on Enter what the box belongs to, and says the details were saved", async () => {
    const success = vi.spyOn(toast, "success").mockReturnValue(1);
    const calls = mockApi({ formula: null, adaptive: null, days_logged: 3 });
    const addTarget = renderSheet();
    await userEvent.click(screen.getByText("Body details (for the estimate)"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save details" })).toBeEnabled());
    await userEvent.type(screen.getByLabelText("Height (cm)"), "180");
    pressEnter();
    await waitFor(() => expect(success).toHaveBeenCalledWith("Saved"));
    expect(calls.filter((c) => c.init?.method === "PATCH")).toHaveLength(1);
    expect(addTarget.mutate).not.toHaveBeenCalled();

    await userEvent.clear(screen.getByLabelText("Calories (kcal)"));
    await userEvent.type(screen.getByLabelText("Calories (kcal)"), "2300");
    pressEnter();
    expect(addTarget.mutate.mock.calls.map(([t]) => t.calories)).toEqual([2300]);
  });

  // Saving closed the sheet at once, so a save that failed took what had been typed with it.
  it.each([["fails", true], ["works", false]])("when the save %s, stays open with what was typed: %s", async (_how, fails) => {
    let answer!: () => void;
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
      if (path.startsWith("/api/nutrition/tdee")) return { formula: null, adaptive: null, days_logged: 0, short_days: 0 } as never;
      if (path === "/api/nutrition/targets" && init?.method === "POST") {
        await new Promise<void>((resolve) => (answer = resolve));
        if (fails) throw new ApiError(0, "Offline");
        return { ...cut, id: "t2", ...JSON.parse(String(init.body)) } as never;
      }
      if (path === "/api/nutrition/targets") return [cut] as never;
      if (path === "/api/profile") return PROFILE as never;
      throw new Error(`unexpected ${path}`);
    });
    const onClose = vi.fn();
    function Page() {
      const { targets, addTarget } = useTargets();
      return <TargetsSheet open onClose={onClose} today="2026-09-23" targets={targets} addTarget={addTarget} />;
    }
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Page />
      </QueryClientProvider>,
    );
    const kcal = screen.getByLabelText("Calories (kcal)");
    await waitFor(() => expect(kcal).toHaveValue("2402"));
    await type("Calories (kcal)", "2300");
    await userEvent.click(screen.getByRole("button", { name: "Save targets" }));
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => answer());
    await waitFor(() => expect(screen.getByRole("button", { name: "Save targets" })).toBeEnabled());
    expect(kcal).toHaveValue("2300");
    expect(onClose).toHaveBeenCalledTimes(fails ? 0 : 1);
  });

  it("says why a figure can't be saved", async () => {
    mockApi({ formula: null, adaptive: null, days_logged: 0 });
    renderSheet();
    await type("Calories (kcal)", "24020");
    expect(screen.getByLabelText("Calories (kcal)")).toHaveAccessibleDescription("Up to 10,000 kcal");
    expect(screen.getByRole("button", { name: "Save targets" })).toBeDisabled();
    await type("Calories (kcal)", "2402");
    await type("Protein (g)", "180.5");
    expect(screen.getByLabelText("Protein (g)")).toHaveAccessibleDescription("Whole numbers only");
    expect(screen.getByRole("button", { name: "Save targets" })).toBeDisabled();
  });

  const type = async (label: string, value: string) => {
    await userEvent.clear(screen.getByLabelText(label));
    await userEvent.type(screen.getByLabelText(label), value);
  };

  it("says when a cut isn't below maintenance or a bulk above it, and still saves", async () => {
    mockApi({ formula: { kcal: 9000, weight_kg: 80, age: 30 }, adaptive: { kcal: 2650, days_logged: 21, weigh_ins: 18 }, days_logged: 21 });
    const addTarget = renderSheet();
    await screen.findByText("≈ 2,650 kcal maintenance");
    // 2,402 is a real cut.
    expect(screen.queryByText(/is set to/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Bulk" }));
    expect(screen.getByText("Bulk is set to 2,402 kcal, but maintenance is about 2,650 kcal.")).toHaveClass("text-caution");
    // At maintenance is neither.
    await type("Calories (kcal)", "2650");
    expect(screen.getByText(/^Bulk is set to 2,650 kcal/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Maintain" }));
    expect(screen.queryByText(/is set to/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cut" }));
    expect(screen.getByText("Cut is set to 2,650 kcal, but maintenance is about 2,650 kcal.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save targets" }));
    expect(addTarget.mutate).toHaveBeenCalledWith(expect.objectContaining({ goal_mode: "cut", calories: 2650 }), expect.anything());
  });

  it("claims no mismatch without an estimate", async () => {
    mockApi({ formula: null, adaptive: null, days_logged: 0 });
    renderSheet();
    await screen.findByText(/Add your body details/);
    await type("Calories (kcal)", "9000");
    expect(screen.queryByText(/is set to/)).not.toBeInTheDocument();
  });

  it("turns the macro sum amber only when more than 10% from the calories", async () => {
    mockApi({ formula: null, adaptive: null, days_logged: 0 });
    renderSheet();
    const sum = () => screen.getByText(/^(Macros add up to|Fill in)/);
    expect(sum()).toHaveClass("text-muted");
    await type("Protein (g)", "100");
    await type("Carbs (g)", "100");
    await type("Fat (g)", "20");
    // 980 kcal of macros: 109 short of 1,089 is just past 10%, 108 short of 1,088 just inside.
    await type("Calories (kcal)", "1089");
    expect(sum()).toHaveClass("text-caution");
    await type("Calories (kcal)", "1088");
    expect(sum()).toHaveClass("text-muted");
    // A box being retyped is not a mismatch.
    await userEvent.clear(screen.getByLabelText("Protein (g)"));
    expect(sum()).toHaveClass("text-muted");
  });

  it("will not save without calories", async () => {
    mockApi({ formula: null, adaptive: null, days_logged: 0 });
    renderSheet();
    await userEvent.clear(screen.getByLabelText("Calories (kcal)"));
    expect(screen.getByRole("button", { name: "Save targets" })).toBeDisabled();
  });

  const estimate = () => screen.getByText("An estimate, not medical advice.").parentElement!.textContent;

  it("shows the estimate from the user's own data instead of the formula once it exists", async () => {
    mockApi({
      formula: { kcal: 2759, weight_kg: 80, age: 30 },
      adaptive: { kcal: 2650, days_logged: 21, weigh_ins: 18 },
      days_logged: 21,
    });
    renderSheet();
    await waitFor(() => expect(screen.getByText("≈ 2,650 kcal maintenance")).toBeInTheDocument());
    expect(estimate()).toMatch(/last 21 logged days and 18 weigh-ins/);
    expect(screen.queryByText(/Estimated from your height/)).not.toBeInTheDocument();
  });

  it("says which days the estimate leaves out", async () => {
    mockApi({ formula: null, adaptive: { kcal: 2597, days_logged: 20, weigh_ins: 22 }, days_logged: 20, short_days: 4 });
    renderSheet();
    await screen.findByText("22 weigh-ins");
    expect(estimate()).toBe("From your last 20 logged days and 22 weigh-ins. 4\u00a0days with under half your usual calories are left out. An estimate, not medical advice.");
    expect(screen.queryByText(/as a full day/)).toBeNull();
  });

  it("falls back to the formula, then to asking for details", async () => {
    mockApi({ formula: { kcal: 2759, weight_kg: 80, age: 30 }, adaptive: null, days_logged: 5 });
    renderSheet();
    await waitFor(() => expect(screen.getByText("≈ 2,759 kcal maintenance")).toBeInTheDocument());
    expect(screen.getByText(/Estimated from your height, age \(30\), sex and activity at 80.0 kg/)).toBeInTheDocument();
  });

  // "Estimating…" stayed for good.
  it("says when the estimate couldn't be loaded, and still takes targets", async () => {
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path.startsWith("/api/nutrition/tdee")) throw new ApiError(500, "boom");
      if (path === "/api/profile") return PROFILE as never;
      throw new Error(`unexpected ${path}`);
    });
    renderSheet();
    expect(await screen.findByText("Couldn't load your maintenance estimate")).toBeInTheDocument();
    expect(screen.queryByText("Estimating…")).toBeNull();
    expect(screen.getByRole("button", { name: "Save targets" })).toBeEnabled();
  });

  it("always says it is an estimate", async () => {
    mockApi({ formula: null, adaptive: null, days_logged: 0 });
    renderSheet();
    await waitFor(() => expect(screen.getByText(/Add your body details/)).toBeInTheDocument());
    expect(screen.getByText(/not medical advice/)).toBeInTheDocument();
  });

  it("saves body details to the profile", async () => {
    const calls = mockApi({ formula: null, adaptive: null, days_logged: 0 });
    renderSheet();
    await userEvent.click(screen.getByText("Body details (for the estimate)"));
    await userEvent.type(screen.getByLabelText("Height (cm)"), "180");
    await userEvent.type(screen.getByLabelText("Birth year"), "1996");
    await userEvent.click(screen.getByRole("button", { name: "Male" }));
    await userEvent.selectOptions(screen.getByLabelText("Activity"), "moderate");
    await userEvent.click(screen.getByRole("button", { name: "Save details" }));
    await waitFor(() => {
      const patch = calls.find((c) => c.init?.method === "PATCH");
      expect(JSON.parse(String(patch!.init!.body))).toEqual({
        height_cm: 180, birth_year: 1996, sex: "male", activity_level: "moderate",
      });
    });
  });

  // "19" was called wrong while 1996 was still being typed.
  it("waits for a birth year to be typed before calling it wrong", async () => {
    const calls = mockApi({ formula: null, adaptive: null, days_logged: 0 });
    renderSheet();
    await userEvent.click(screen.getByText("Body details (for the estimate)"));
    const year = screen.getByLabelText("Birth year");
    await userEvent.type(year, "19");
    expect(screen.queryByText(/Enter a year/)).toBeNull();
    // Enter, or leaving the box, is the end of typing.
    pressEnter();
    expect(screen.getByText(/Enter a year/)).toBeInTheDocument();
    expect(calls.some((c) => c.init?.method === "PATCH")).toBe(false);
    await userEvent.type(year, "96", { initialSelectionStart: 2, initialSelectionEnd: 2 });
    expect(year).toHaveValue("1996");
    expect(screen.queryByText(/Enter a year/)).toBeNull();
    await userEvent.clear(year);
    await userEvent.type(year, "18");
    await userEvent.tab();
    expect(screen.getByText(/Enter a year/)).toBeInTheDocument();
  });

  // When the band hides an implausible estimate, the "after 14 days" hint is wrong.
  it("says why its own numbers aren't used after 14 days, rather than promising them", async () => {
    mockApi({ formula: { kcal: 2759, weight_kg: 80, age: 30 }, adaptive: null, days_logged: 21 });
    renderSheet();
    expect(await screen.findByText(/don't give a believable estimate yet/)).toBeInTheDocument();
    expect(screen.queryByText(/After 14 logged days/)).not.toBeInTheDocument();
  });

  it("says the same when there is no formula to fall back to", async () => {
    mockApi({ formula: null, adaptive: null, days_logged: 21 });
    renderSheet();
    expect(await screen.findByText(/don't give a believable estimate yet/)).toBeInTheDocument();
    expect(screen.queryByText(/log food for 14 days/)).not.toBeInTheDocument();
  });

  // The form sends all four details, so saving before the profile loads would clear the ones not yet shown.
  it("waits for the profile before saving details", async () => {
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path.startsWith("/api/nutrition/tdee")) return { formula: null, adaptive: null, days_logged: 0 } as never;
      if (path === "/api/profile") return new Promise(() => {}) as never;
      throw new Error(`unexpected ${path}`);
    });
    renderSheet();
    await userEvent.click(screen.getByText("Body details (for the estimate)"));
    await userEvent.type(screen.getByLabelText("Height (cm)"), "180");
    expect(screen.getByRole("button", { name: "Save details" })).toBeDisabled();
  });

  // With no targets yet, every render passed a fresh [] and the reset effect wiped what had been typed.
  it("keeps what's typed when the page re-renders before any target exists", async () => {
    mockApi({ formula: null, adaptive: null, days_logged: 0 });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const sheet = () => (
      <QueryClientProvider client={client}>
        <TargetsSheet open onClose={() => {}} today="2026-09-23" targets={[]} addTarget={{ mutate: vi.fn(), isPending: false } as never} />
      </QueryClientProvider>
    );
    const { rerender } = render(sheet());
    await userEvent.type(screen.getByLabelText("Calories (kcal)"), "2200");
    rerender(sheet());
    expect(screen.getByLabelText("Calories (kcal)")).toHaveValue("2200");
  });

  // Every new answer was copied into the boxes, over whatever was being typed.
  it("keeps the details being typed when the profile comes again", async () => {
    let now = PROFILE;
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path.startsWith("/api/nutrition/tdee")) return { formula: null, adaptive: null, days_logged: 0 } as never;
      if (path === "/api/profile") return now as never;
      throw new Error(`unexpected ${path}`);
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <TargetsSheet open onClose={() => {}} today="2026-09-23" targets={[cut]} addTarget={{ mutate: vi.fn(), isPending: false } as never} />
      </QueryClientProvider>,
    );
    await userEvent.click(screen.getByText("Body details (for the estimate)"));
    await userEvent.type(screen.getByLabelText("Height (cm)"), "18");
    // Changed on another device meanwhile.
    now = { ...PROFILE, birth_year: 1996 };
    await act(() => client.refetchQueries({ queryKey: ["profile"] }));
    await waitFor(() => expect(screen.getByLabelText("Birth year")).toHaveValue("1996"));
    expect(screen.getByLabelText("Height (cm)")).toHaveValue("18");
  });

  // Details could not be cleared, an unreadable height was dropped while the rest saved.
  it("clears a body detail left blank", async () => {
    const calls = mockApi(
      { formula: null, adaptive: null, days_logged: 0 },
      { ...PROFILE, height_cm: 180, birth_year: 1996, sex: "male", activity_level: "moderate" },
    );
    renderSheet();
    await userEvent.click(screen.getByText("Body details (for the estimate)"));
    await waitFor(() => expect(screen.getByLabelText("Height (cm)")).toHaveValue("180"));
    await userEvent.clear(screen.getByLabelText("Height (cm)"));
    await userEvent.click(screen.getByRole("button", { name: "Save details" }));
    await waitFor(() => {
      const patch = calls.find((c) => c.init?.method === "PATCH");
      expect(JSON.parse(String(patch!.init!.body))).toEqual({ height_cm: null, birth_year: 1996, sex: "male", activity_level: "moderate" });
    });
  });

  it("says a height it can't read is wrong, instead of dropping it", async () => {
    mockApi({ formula: null, adaptive: null, days_logged: 0 });
    renderSheet();
    await userEvent.click(screen.getByText("Body details (for the estimate)"));
    await userEvent.type(screen.getByLabelText("Height (cm)"), "1.8m");
    expect(screen.getByText("Enter a height between 100 and 250 cm")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save details" })).toBeDisabled();
  });

  it("shows a refused save beside the details", async () => {
    mockApi({ formula: null, adaptive: null, days_logged: 0 }, PROFILE, true);
    renderSheet();
    await userEvent.click(screen.getByText("Body details (for the estimate)"));
    await userEvent.type(screen.getByLabelText("Height (cm)"), "180");
    await userEvent.click(screen.getByRole("button", { name: "Save details" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Validation failed");
  });
});
