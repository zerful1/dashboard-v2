import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(cleanup);

// Every file starts at noon on the same day, and the clock runs on from there. On the real one the calendar decided what
// passed: ten tests failed on 1 January 2027, since a date in another year is written with its year.
const ahead = new Date(2026, 11, 16, 12).getTime() - Date.now();
globalThis.Date = new Proxy(Date, {
  construct: (real, args, target) => Reflect.construct(real, args.length ? args : [real.now() + ahead], target) as Date,
  get: (real, key) => (key === "now" ? () => real.now() + ahead : (Reflect.get(real, key) as unknown)),
});

// jsdom's Blob has no text(); read through FileReader so code under test can call it as written.
if (!Blob.prototype.text) {
  Blob.prototype.text = function (this: Blob) {
    return new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result as string);
      r.onerror = () => reject(r.error);
      r.readAsText(this);
    });
  };
}
