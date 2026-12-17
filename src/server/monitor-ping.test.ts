import { afterEach, describe, expect, it, vi } from "vitest";
import { monitorPingUrl, pingMonitor, reportHasError } from "./monitor-ping";

describe("monitorPingUrl", () => {
  it("adds /fail on failure only", () => {
    expect(monitorPingUrl("https://hc.example/abc", true)).toBe("https://hc.example/abc");
    expect(monitorPingUrl("https://hc.example/abc", false)).toBe("https://hc.example/abc/fail");
    expect(monitorPingUrl("https://hc.example/abc/", false)).toBe("https://hc.example/abc/fail");
  });
});

describe("reportHasError", () => {
  it("spots a failed cron step", () => {
    expect(reportHasError({ released: 2, drafts: { purged: 1 } })).toBe(false);
    expect(reportHasError({ released: 2, reminded: { error: true } })).toBe(true);
  });
});

describe("pingMonitor", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("does nothing without a URL", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await pingMonitor(undefined, true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never throws when the monitor is unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("ECONNREFUSED")));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(pingMonitor("https://hc.example/abc", false)).resolves.toBeUndefined();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("calls the failure address", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("OK"));
    vi.stubGlobal("fetch", fetchMock);
    await pingMonitor("https://hc.example/abc", false);
    expect(fetchMock.mock.calls[0][0]).toBe("https://hc.example/abc/fail");
  });
});
