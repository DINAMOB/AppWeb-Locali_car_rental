import { describe, expect, it } from "vitest";
import { mrzCheckDigit, readIdentity, readLicense } from "./id-scan";

const TODAY = "2026-12-28";

describe("mrzCheckDigit", () => {
  it("follows the ICAO 9303 examples", () => {
    expect(mrzCheckDigit("520727")).toBe(3);
    expect(mrzCheckDigit("L898902C3")).toBe(6);
  });
});

describe("readIdentity", () => {
  it("reads a passport", () => {
    const text =
      "PASSEPORT\nP<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<\nL898902C36UTO7408122F1204159ZE184226B<<<<<10";
    expect(readIdentity(text, TODAY)).toEqual({
      lastName: "Eriksson",
      firstName: "Anna",
      birthDate: "1974-08-12",
      idDocumentNumber: "L898902C3",
    });
  });
  it("reads a card of three lines, spaces and letters taken for digits included", () => {
    const text =
      "I<UTOD231458907<<<<<<<<<<<<<<<\n74O8122F1204159UTO<<<<<<<<<<<6\nERIKSSON<<ANNA<MARIA<<<<<<<<<<";
    expect(readIdentity(text, TODAY)).toEqual({
      lastName: "Eriksson",
      firstName: "Anna",
      birthDate: "1974-08-12",
      idDocumentNumber: "D23145890",
    });
  });
  it("reads a French card from before 2021", () => {
    const number = "880692310285";
    const a = "IDFRABERTHIER".padEnd(30, "<") + "923102";
    const b = `${number}${mrzCheckDigit(number)}${"CORINNE".padEnd(14, "<")}650630${mrzCheckDigit("650630")}F2`;
    expect(readIdentity(`${a}\n${b}`, TODAY)).toEqual({
      lastName: "Berthier",
      firstName: "Corinne",
      birthDate: "1965-06-30",
      idDocumentNumber: number,
    });
  });
  it("leaves out what the check digits refuse", () => {
    const text =
      "P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<\nL898902C36UTO7408132F1204159ZE184226B<<<<<10";
    expect(readIdentity(text, TODAY)).toEqual({});
    expect(readIdentity("rien à lire ici", TODAY)).toEqual({});
  });
});

describe("readLicense", () => {
  it("reads the number and the expiry on the front, never the day the card was made", () => {
    const front =
      "PERMIS DE CONDUIRE\n1. MARTIN\n2. PAUL\n3. 14.07.1981 PARIS\n4a. 01.03.2013 4c. PREFECTURE\n4b. 01.03.2028\n5. 13AA00002\n7.";
    expect(readLicense(front, TODAY)).toEqual({
      licenseNumber: "13AA00002",
      licenseExpiresOn: "2028-03-01",
    });
  });
  it("reads the day obtained on the back, line B only", () => {
    const back = "9. 10. 11. 12.\nAM 01.01.99 \nB1 02.02.01 01.03.28\nB 05.06.99 01.03.28\nBE\n";
    expect(readLicense(back, TODAY)).toEqual({ licenseIssuedOn: "1999-06-05" });
  });
  it("reads the days whose dots were lost", () => {
    expect(readLicense("AM 010190 010338\nB1 020291 010338\nB 050695 010338\n", TODAY)).toEqual({
      licenseIssuedOn: "1995-06-05",
    });
  });
  it("reads nothing it is not sure of", () => {
    expect(readLicense("B 45.13.20", TODAY)).toEqual({});
  });
});
