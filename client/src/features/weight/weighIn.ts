import { LIMITS } from "@dashboard/shared";
import { kg1, numberIn, refusal } from "@/lib/number";

/** A typed weigh-in as kg, or null when it can't be saved; one rule for Weight and Home. */
export const parseWeighIn = (raw: string) => numberIn(raw, LIMITS.bodyKg);

/** Why it can't be. */
export const weighInRefusal = (raw: string) => refusal(raw, LIMITS.bodyKg, "kg");

/** Grey in an empty box: the last weigh-in, or a figure nobody could take for one. */
export const weighInHint = (latest: number | null | undefined) => (latest == null ? "0.0" : kg1(latest));
