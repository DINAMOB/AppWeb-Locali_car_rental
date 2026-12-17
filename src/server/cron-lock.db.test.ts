import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { withCronLock } from "./cron-lock";

// The lock that keeps two runs of a scheduled task from sending the same emails twice.

afterAll(() => prisma.$disconnect());

describe("withCronLock", () => {
  it("skips a second run while the first holds the lock, then lets the next one in", async () => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let started!: () => void;
    const running = new Promise<void>((resolve) => (started = resolve));

    const first = withCronLock("test-lock", async () => {
      started();
      await held;
      return "first";
    });
    await running;
    let ranSecond = false;
    const second = await withCronLock("test-lock", async () => {
      ranSecond = true;
      return "second";
    });
    expect(second).toBeNull();
    expect(ranSecond).toBe(false);

    release();
    expect(await first).toBe("first");
    // Lock released with the connection: the next run goes ahead.
    expect(await withCronLock("test-lock", async () => "third")).toBe("third");
  });

  it("does not block a task of another name", async () => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let started!: () => void;
    const running = new Promise<void>((resolve) => (started = resolve));
    const first = withCronLock("test-lock-a", async () => {
      started();
      await held;
    });
    await running;
    expect(await withCronLock("test-lock-b", async () => "other")).toBe("other");
    release();
    await first;
  });
});
