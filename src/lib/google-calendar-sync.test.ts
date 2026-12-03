import { describe, expect, it } from "vitest";
import { googleEventId, planGoogleSync, toGoogleEvent } from "./google-calendar-sync";

const departure = {
  uid: "booking-1-start@locali",
  summary: "Départ : Clio (AB-123-CD), LOC-ABC123",
  url: "https://locali.re/fr/admin/bookings/1",
  start: new Date("2026-12-10T06:00:00Z"),
  end: new Date("2026-12-10T06:30:00Z"),
};

describe("googleEventId", () => {
  it("is stable and uses only characters Google accepts", () => {
    const id = googleEventId(departure.uid);
    expect(id).toBe(googleEventId(departure.uid));
    expect(id).toMatch(/^[0-9a-v]{5,1024}$/);
    expect(id).not.toBe(googleEventId("booking-1-end@locali"));
  });
});

describe("toGoogleEvent", () => {
  it("sends timed events in the agency time zone", () => {
    expect(toGoogleEvent(departure)).toMatchObject({
      summary: departure.summary,
      description: departure.url,
      start: { dateTime: "2026-12-10T06:00:00.000Z", timeZone: "Indian/Reunion" },
    });
  });

  it("sends a day as an all-day event ending the next day", () => {
    expect(toGoogleEvent({ uid: "x", summary: "CT", day: "2026-12-31" })).toMatchObject({
      start: { date: "2026-12-31" },
      end: { date: "2027-01-01" },
    });
  });
});

describe("planGoogleSync", () => {
  const wanted = toGoogleEvent(departure);

  it("writes a new event and deletes one the site no longer lists", () => {
    const old = { ...toGoogleEvent({ ...departure, uid: "gone" }) };
    expect(planGoogleSync([wanted], [old])).toEqual({ write: [wanted], remove: [old.id] });
  });

  it("leaves an unchanged event alone, even with Google's +04:00 times", () => {
    const fromGoogle = {
      ...wanted,
      start: { dateTime: "2026-12-10T10:00:00+04:00", timeZone: "Indian/Reunion" },
      end: { dateTime: "2026-12-10T10:30:00+04:00" },
    };
    expect(planGoogleSync([wanted], [fromGoogle])).toEqual({ write: [], remove: [] });
  });

  it("rewrites a moved event", () => {
    const moved = toGoogleEvent({ ...departure, start: new Date("2026-12-11T06:00:00Z") });
    expect(planGoogleSync([moved], [wanted]).write).toEqual([moved]);
  });
});
