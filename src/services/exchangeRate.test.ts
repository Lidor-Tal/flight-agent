import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fetchIlsRate } from "./exchangeRate.js";

describe("fetchIlsRate", () => {
  beforeEach(() => {
    global.fetch = vi.fn();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("מחזיר את השער והתאריך", async () => {
    (global.fetch as any).mockResolvedValue({
      ok: true,
      json: async () => ({ date: "2026-12-29", rates: { ILS: 3.5393 } }),
    });
    expect(await fetchIlsRate()).toEqual({ rate: 3.5393, date: "2026-12-29" });
  });

  it("מחזיר undefined בכל כישלון, בלי לזרוק", async () => {
    (global.fetch as any).mockRejectedValueOnce(new Error("network"));
    expect(await fetchIlsRate()).toBeUndefined();

    (global.fetch as any).mockResolvedValueOnce({ ok: false, status: 500 });
    expect(await fetchIlsRate()).toBeUndefined();

    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ rates: {} }),
    });
    expect(await fetchIlsRate()).toBeUndefined();
  });
});
