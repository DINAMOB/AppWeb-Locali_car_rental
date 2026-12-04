import { describe, expect, it } from "vitest";
import { parseAmendmentContent, parseAmendmentForm } from "./contract-amendment";

const form = (entries: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
};

describe("parseAmendmentForm", () => {
  it("adds a driver only with the three documents", () => {
    expect(
      parseAmendmentForm(
        form({
          driverName: " Jean  Payet ",
          driverLicenseNumber: "12 34 56",
          driverIdNumber: "x9-12a",
        }),
      ),
    ).toEqual({
      content: {
        additionalDriver: { name: "Jean Payet", licenseNumber: "123456", idNumber: "X912A" },
        pickupPlace: null,
        returnPlace: null,
        clause: null,
      },
    });
    expect(parseAmendmentForm(form({ driverName: "Jean Payet" }))).toEqual({
      error: "driverIncomplete",
    });
  });

  it("refuses driver documents that cannot be real numbers", () => {
    const driver = {
      driverName: "Jean Payet",
      driverLicenseNumber: "123456",
      driverIdNumber: "X912A",
    };
    expect(parseAmendmentForm(form({ ...driver, driverLicenseNumber: "x" }))).toEqual({
      error: "driverLicenseInvalid",
    });
    expect(parseAmendmentForm(form({ ...driver, driverIdNumber: "ab/12" }))).toEqual({
      error: "driverIdInvalid",
    });
  });

  it("keeps places and the clause, with its line breaks", () => {
    expect(
      parseAmendmentForm(
        // Browsers send \r\n: stored as \n.
        form({
          returnPlace: "Aéroport Roland-Garros",
          clause: "Siège bébé fourni.\r\nSans frais.",
        }),
      ),
    ).toEqual({
      content: {
        additionalDriver: null,
        pickupPlace: null,
        returnPlace: "Aéroport Roland-Garros",
        clause: "Siège bébé fourni.\nSans frais.",
      },
    });
  });

  it("refuses an amendment that changes nothing", () => {
    expect(parseAmendmentForm(form({ pickupPlace: "   ", clause: "" }))).toEqual({
      error: "amendmentEmpty",
    });
  });
});

describe("parseAmendmentContent", () => {
  it("reads a stored amendment and refuses anything else", () => {
    const content = { additionalDriver: null, pickupPlace: "A", returnPlace: null, clause: null };
    expect(parseAmendmentContent(content)).toEqual(content);
    expect(parseAmendmentContent({ pickupPlace: 3 })).toBeNull();
  });
});
