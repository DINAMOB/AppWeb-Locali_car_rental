import { describe, expect, it } from "vitest";
import { forwardedClientIp } from "./client-ip";

describe("forwardedClientIp", () => {
  it("reads the only address Caddy writes", () => {
    expect(forwardedClientIp("203.0.113.7", 1)).toBe("203.0.113.7");
  });

  it("ignores addresses the browser put before the proxy's own", () => {
    expect(forwardedClientIp("1.2.3.4, 203.0.113.7", 1)).toBe("203.0.113.7");
    expect(forwardedClientIp("1.2.3.4, 203.0.113.7, 10.0.0.2", 2)).toBe("203.0.113.7");
  });

  it("trusts nothing without a proxy", () => {
    expect(forwardedClientIp("203.0.113.7", 0)).toBeNull();
  });

  it("gives nothing when the chain is shorter than the proxies", () => {
    expect(forwardedClientIp(null, 1)).toBeNull();
    expect(forwardedClientIp(" , ", 1)).toBeNull();
    expect(forwardedClientIp("203.0.113.7", 2)).toBeNull();
  });
});
