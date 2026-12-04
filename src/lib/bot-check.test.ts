import { describe, expect, it } from "vitest";
import { ELAPSED_FIELD, HONEYPOT_FIELD, isLikelyBot } from "./bot-check";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
};

describe("isLikelyBot", () => {
  it("lets a person through", () => {
    expect(isLikelyBot(form({ [ELAPSED_FIELD]: "45000", [HONEYPOT_FIELD]: "" }))).toBe(false);
  });
  it("catches the hidden field filled", () => {
    expect(isLikelyBot(form({ [ELAPSED_FIELD]: "45000", [HONEYPOT_FIELD]: "x" }))).toBe(true);
  });
  it("catches a form sent too fast or without the timer", () => {
    expect(isLikelyBot(form({ [ELAPSED_FIELD]: "800" }))).toBe(true);
    expect(isLikelyBot(form({}))).toBe(true);
  });
});
