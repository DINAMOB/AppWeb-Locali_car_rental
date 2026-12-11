import { describe, expect, it } from "vitest";
import { draftCutoff, MAX_DRAFT_QUERY_LENGTH, readDraftQuery } from "./booking-draft";

const CLIENT = "11111111-2222-4333-8444-555555555555";
const CAR = "66666666-7777-4888-9999-000000000000";

describe("readDraftQuery", () => {
  it("keeps the booking parameters only", () => {
    const draft = readDraftQuery(
      `?client=${CLIENT}&vehicle=${CAR}&start=2026-12-20&startTime=09:00&end=2026-12-22&endTime=09:00&option=a&option=b&step=3&q=dupont&invalid=1&sav=1`,
    );
    expect(draft).toEqual({
      clientId: CLIENT,
      vehicleId: CAR,
      query: `client=${CLIENT}&vehicle=${CAR}&start=2026-12-20&startTime=09%3A00&end=2026-12-22&endTime=09%3A00&option=a&option=b&sav=1`,
    });
  });

  it("needs a customer", () => {
    expect(readDraftQuery("start=2026-12-20")).toBeNull();
    expect(readDraftQuery("client=not-an-id")).toBeNull();
  });

  it("drops a vehicle that is not an id", () => {
    expect(readDraftQuery(`client=${CLIENT}&vehicle=x`)).toEqual({
      clientId: CLIENT,
      vehicleId: null,
      query: `client=${CLIENT}`,
    });
  });

  it("refuses an oversized query", () => {
    expect(
      readDraftQuery(`client=${CLIENT}&rate=${"9".repeat(MAX_DRAFT_QUERY_LENGTH)}`),
    ).toBeNull();
  });
});

describe("draftCutoff", () => {
  it("is 30 days before now", () => {
    expect(draftCutoff(new Date("2026-12-31T00:00:00Z")).toISOString()).toBe(
      "2026-12-01T00:00:00.000Z",
    );
  });
});
