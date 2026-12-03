import { describe, expect, it } from "vitest";
import { checkRateLimit } from "../src/lib/rate-limit";

describe("rate-limit", () => {
  it("allows requests up to the window cap and blocks excess requests", () => {
    const key = `test-rl-${Date.now()}`;
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);

    const blocked = checkRateLimit(key, 2, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });
});
