import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { clientPath } from "./clientRoot";

/** The pages are static files Vercel serves, never through Express/helmet. */
const vercel = JSON.parse(readFileSync(resolve(clientPath(".."), "vercel.json"), "utf8")) as {
  regions?: string[];
  headers?: { source: string; headers: { key: string; value: string }[] }[];
};

/** The headers a path is served with, lower-cased by name. */
function headersFor(path: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rule of vercel.headers ?? []) {
    if (!new RegExp(`^${rule.source}$`).test(path)) continue;
    for (const h of rule.headers) out[h.key.toLowerCase()] = h.value;
  }
  return out;
}

describe("the app shell's headers", () => {
  it.each(["/", "/login", "/gym", "/reset-password", "/static/js/index.abc.js"])("covers %s", (path) => {
    const h = headersFor(path);
    expect(h["x-content-type-options"]).toBe("nosniff");
    // Clickjacking: the app is never meant to be embedded, by anyone.
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    // /reset-password carries its token in the address.
    expect(h["referrer-policy"]).toBe("no-referrer");
  });

  it("leaves /api to helmet", () => {
    expect(headersFor("/api/weight")).toEqual({});
  });

  it("still lets the barcode scanner use the camera", () => {
    // camera=() would switch the scanner off on every device, and no test that mocks getUserMedia would notice.
    expect(headersFor("/nutrition")["permissions-policy"]).toContain("camera=(self)");
  });

  it("runs only this app's own scripts, plus the WebAssembly barcode decoder", () => {
    const csp = policy("/");
    expect(csp["default-src"]).toEqual(["'self'"]);
    // 'wasm-unsafe-eval' alone: without it scanning breaks on every iPhone; 'unsafe-inline' or 'unsafe-eval' would undo the policy.
    expect(csp["script-src"]).toEqual(["'self'", "'wasm-unsafe-eval'"]);
  });

  it("shows the page names, which are pictures the app makes in memory", () => {
    // Without blob: every page's name is blank on the deployed site and fine locally.
    expect(policy("/")["img-src"]).toEqual(["'self'", "data:", "blob:"]);
  });

  it("lets the toasts add their stylesheet", () => {
    // sonner writes a <style> element at run time, which has no fixed hash to allow.
    expect(policy("/")["style-src"]).toEqual(["'self'", "'unsafe-inline'"]);
  });
});

/** The content policy a path is served with, by directive. */
function policy(path: string): Record<string, string[]> {
  const csp = headersFor(path)["content-security-policy"] ?? "";
  return Object.fromEntries(
    csp.split(";").map((d) => {
      const [name = "", ...values] = d.trim().split(/\s+/);
      return [name, values];
    }),
  );
}

describe("where the API runs", () => {
  it("is beside the database, in London", () => {
    // Vercel's default is Washington DC, an ocean from a database every request queries several times.
    expect(vercel.regions).toEqual(["lhr1"]);
  });
});
