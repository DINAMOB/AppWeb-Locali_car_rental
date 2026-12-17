import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import { RENTAL_POLICY } from "./rental-policy";

// The rental terms (CGL, messages/<locale>.json > Terms) are plain text staff can republish: they
// cannot take parameters. These checks keep their figures in line with RENTAL_POLICY, which the
// booking flow enforces. Change both together.

const P = RENTAL_POLICY;
const text = (m: typeof fr) => m.Terms.sections;

describe("rental terms and RENTAL_POLICY", () => {
  it("states the driver limits of the policy (art. 1)", () => {
    expect(text(fr).drivers.p2).toContain(`au moins ${P.minDriverAge} ans`);
    expect(text(fr).drivers.p2).toContain(`depuis au moins ${P.minLicenseYears} ans`);
    expect(text(fr).drivers.p2).toContain(`moins de ${P.youngDriverMinAge} ans`);
    expect(text(fr).drivers.p2).toContain(`moins de ${P.youngDriverMinLicenseYears} an`);
    expect(text(en).drivers.p2).toContain(`at least ${P.minDriverAge} years old`);
    expect(text(en).drivers.p2).toContain(`at least ${P.minLicenseYears} years`);
    expect(text(en).drivers.p2).toContain(`under ${P.youngDriverMinAge}`);
    expect(text(en).drivers.p2).toContain(`less than ${P.youngDriverMinLicenseYears} year`);
  });

  it("states the cancellation and no-show rules of the policy (art. 11)", () => {
    expect(text(fr).deposit.p5).toContain(`${P.cancellationNoticeHours} heures`);
    expect(text(fr).deposit.p5).toContain(`${P.cancellationFeePercent} %`);
    expect(text(fr).deposit.p7).toContain(`${P.noShowGraceHours} heure`);
    expect(text(fr).deposit.p7).toContain(`${P.cancellationFeePercent} %`);
    expect(text(en).deposit.p5).toContain(`${P.cancellationNoticeHours} hours`);
    expect(text(en).deposit.p5).toContain(`${P.cancellationFeePercent}%`);
    expect(text(en).deposit.p7).toContain(`${P.noShowGraceHours} hour`);
  });

  it("states the online booking limits of the policy", () => {
    expect(text(fr).booking.p3).toContain(`${P.maxUpcomingOnlineBookings} réservations à venir`);
    expect(text(fr).booking.p3).toContain(`${P.maxOnlineRentalDays} jours`);
    expect(text(fr).booking.p3).toContain(`${P.onlineHorizonMonths} mois`);
    expect(text(en).booking.p3).toContain(`${P.maxUpcomingOnlineBookings} upcoming bookings`);
    expect(text(en).booking.p3).toContain(`${P.maxOnlineRentalDays} days`);
    expect(text(en).booking.p3).toContain(`${P.onlineHorizonMonths} months`);
  });

  it("describes everything at the counter (D32): no wait for the deposit, no automatic cancellation", () => {
    const fr32 = [...Object.values(text(fr).booking), ...Object.values(text(fr).deposit)].join(" ");
    const en32 = [...Object.values(text(en).booking), ...Object.values(text(en).deposit)].join(" ");
    for (const banned of [
      "caduque",
      "en attente du dépôt",
      "en attente tant que",
      "espace client quelques jours",
    ]) {
      expect(fr32).not.toContain(banned);
    }
    for (const banned of ["lapses", "waiting for its security deposit", "remains pending until"]) {
      expect(en32).not.toContain(banned);
    }
    expect(text(fr).deposit.p7).toContain("jamais annulée automatiquement");
    expect(text(en).deposit.p7).toContain("never cancelled automatically");
  });

  it("makes a timely cancellation a right, not something staff may refuse", () => {
    expect(text(fr).deposit.p5).toContain("de droit");
    expect(text(en).deposit.p5).toContain("cannot refuse it");
    for (const m of [fr, en]) {
      expect(m.Admin.cancelRequest).not.toHaveProperty("reject");
      expect(m.Email).not.toHaveProperty("cancellationRequestRejected");
    }
  });

  it("has no fixed deposit or excess amount: they are the vehicle's", () => {
    for (const m of [fr, en]) {
      const deposit = Object.values(text(m).deposit).join(" ");
      const insurance = text(m).insurance.p1;
      for (const amount of ["900", "1 200", "1,200", "1 000", "1,000", "1 900", "2 200"]) {
        expect(deposit).not.toContain(amount);
        expect(insurance).not.toContain(amount);
      }
    }
  });

  it("keeps no copy of the licence: originals are checked", () => {
    expect(text(fr).drivers.p1).not.toMatch(/annex/i);
    expect(text(en).drivers.p1).not.toMatch(/attached/i);
    expect(fr.Contract.change.driverLine).not.toMatch(/annex/i);
    expect(en.Contract.change.driverLine).not.toMatch(/attached/i);
  });

  it("numbers the articles in order", () => {
    for (const m of [fr, en]) {
      const numbers = Object.values(text(m))
        .map((s) => /^Article (\d+)/.exec(s.title)?.[1])
        .filter((n): n is string => !!n)
        .map(Number);
      expect(numbers).toEqual(numbers.map((_, i) => i + 1));
    }
  });
});
