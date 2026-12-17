import { supportsIdTokenSignIn } from "@better-auth/core/oauth2";
import { google } from "@better-auth/core/social-providers";
import { describe, expect, it } from "vitest";
import { googleProviderOptions } from "./google-provider";

describe("googleProviderOptions", () => {
  it("refuses the id_token sign-in, which would skip the second step", () => {
    expect(supportsIdTokenSignIn(google(googleProviderOptions("id", "secret")))).toBe(false);
  });

  it("would accept it without the option (what the option turns off)", () => {
    expect(supportsIdTokenSignIn(google({ clientId: "id", clientSecret: "secret" }))).toBe(true);
  });
});
