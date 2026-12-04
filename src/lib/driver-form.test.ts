import { describe, expect, it } from "vitest";
import { normalizeLicenseNumber, parseDriverForm } from "./driver-form";

const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return fd;
};

const TODAY = "2026-10-30";

const ok = {
  phone: " +262 692  12 34 56 ",
  birthDate: "1990-05-10",
  addressLine: " 12 rue de Paris ",
  postalCode: "97400",
  city: "Saint-Denis",
  country: "France",
  licenseNumber: "12ab 345 678",
  idDocumentNumber: " x4rt bpfw4 ",
  licenseIssuedOn: "2012-06-01",
  licenseExpiresOn: "",
};

const err = (fields: Partial<typeof ok>) => {
  const r = parseDriverForm(form({ ...ok, ...fields }), TODAY);
  return r.ok ? null : r.error;
};

describe("normalizeLicenseNumber", () => {
  it("uppercases and removes spaces", () => {
    expect(normalizeLicenseNumber(" 12ab 345 678 ")).toBe("12AB345678");
  });
  it("rejects other characters and odd lengths", () => {
    expect(normalizeLicenseNumber("12-345-678")).toBeNull();
    expect(normalizeLicenseNumber("12345")).toBeNull();
    expect(normalizeLicenseNumber("1".repeat(21))).toBeNull();
  });
});

describe("parseDriverForm", () => {
  it("reads a complete form, dates as calendar days", () => {
    expect(parseDriverForm(form(ok), TODAY)).toEqual({
      ok: true,
      value: {
        phone: "+262 692 12 34 56",
        birthDate: new Date("1990-05-10T00:00:00Z"),
        addressLine: "12 rue de Paris",
        postalCode: "97400",
        city: "Saint-Denis",
        country: "France",
        licenseNumber: "12AB345678",
        idDocumentNumber: "X4RTBPFW4",
        licenseIssuedOn: new Date("2012-06-01T00:00:00Z"),
        licenseExpiresOn: null,
      },
    });
  });
  it("leaves the licence and identity numbers empty for the counter", () => {
    const r = parseDriverForm(form({ ...ok, licenseNumber: " ", idDocumentNumber: "" }), TODAY);
    expect(r.ok && [r.value.licenseNumber, r.value.idDocumentNumber]).toEqual([null, null]);
  });
  it("reads an expiry date", () => {
    const r = parseDriverForm(form({ ...ok, licenseExpiresOn: "2033-06-01" }), TODAY);
    expect(r.ok && r.value.licenseExpiresOn).toEqual(new Date("2033-06-01T00:00:00Z"));
  });
  it("defaults the country to France only when the field is absent", () => {
    const fd = form(ok);
    fd.delete("country");
    const r = parseDriverForm(fd, TODAY);
    expect(r.ok && r.value.country).toBe("France");
    expect(err({ country: " " })).toBe("invalidCountry");
  });
  it("wants five digits for a French postcode, any short code elsewhere", () => {
    const r = parseDriverForm(form({ ...ok, postalCode: " 974 00 " }), TODAY);
    expect(r.ok && r.value.postalCode).toBe("97400");
    expect(err({ postalCode: "9740" })).toBe("invalidPostalCode");
    expect(err({ postalCode: "abcde" })).toBe("invalidPostalCode");
    expect(err({ postalCode: "97400", country: "La Réunion" })).toBeNull();
    expect(err({ postalCode: "974", country: "Réunion" })).toBe("invalidPostalCode");
    expect(err({ postalCode: "SW1A 1AA", country: "Royaume-Uni" })).toBeNull();
    expect(err({ postalCode: "1000", country: "Belgique" })).toBeNull();
  });
  it("accepts the usual phone notations", () => {
    expect(err({ phone: "0692.12.34.56" })).toBeNull();
    expect(err({ phone: "06-92-12-34-56" })).toBeNull();
  });
  it("names the faulty field", () => {
    expect(err({ phone: "" })).toBe("invalidPhone");
    expect(err({ phone: "12345" })).toBe("invalidPhone");
    expect(err({ phone: "0692 12 34 5x" })).toBe("invalidPhone");
    expect(err({ phone: "1".repeat(21) })).toBe("invalidPhone");
    expect(err({ birthDate: "" })).toBe("invalidBirthDate");
    expect(err({ birthDate: "1990-02-30" })).toBe("invalidBirthDate");
    expect(err({ birthDate: "10/05/1990" })).toBe("invalidBirthDate");
    expect(err({ addressLine: " " })).toBe("invalidAddress");
    expect(err({ addressLine: "a".repeat(201) })).toBe("invalidAddress");
    expect(err({ postalCode: "" })).toBe("invalidPostalCode");
    expect(err({ city: "" })).toBe("invalidCity");
    expect(err({ licenseNumber: "AB/123456" })).toBe("invalidLicenseNumber");
    expect(err({ idDocumentNumber: "AB/12" })).toBe("invalidIdNumber");
    expect(err({ licenseIssuedOn: "" })).toBe("invalidIssueDate");
    expect(err({ licenseExpiresOn: "2033-13-01" })).toBe("invalidExpiryDate");
  });
  it("refuses impossible ages", () => {
    expect(err({ birthDate: TODAY })).toBe("invalidBirthDate");
    expect(err({ birthDate: "2027-01-01" })).toBe("invalidBirthDate");
    expect(err({ birthDate: "2010-10-31", licenseIssuedOn: "2026-10-30" })).toBe(
      "invalidBirthDate",
    ); // 15
    expect(err({ birthDate: "1915-10-30" })).toBe("invalidBirthDate"); // 111
    expect(err({ birthDate: "1915-10-31" })).toBeNull(); // 110
  });
  it("refuses a licence issued in the future or before the 16th birthday", () => {
    expect(err({ licenseIssuedOn: "2026-10-31" })).toBe("invalidIssueDate");
    expect(err({ licenseIssuedOn: TODAY })).toBeNull();
    expect(err({ licenseIssuedOn: "2006-05-09" })).toBe("invalidIssueDate");
    expect(err({ licenseIssuedOn: "2006-05-10" })).toBeNull();
  });
  it("wants the expiry after the issue date", () => {
    expect(err({ licenseExpiresOn: "2012-06-01" })).toBe("invalidExpiryDate");
    expect(err({ licenseExpiresOn: "2012-06-02" })).toBeNull();
  });
});
