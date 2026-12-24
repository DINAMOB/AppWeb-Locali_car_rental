/**
 * What a visitor typed on the booking page, kept while they switch to another car or tick an
 * option: the page is drawn again and the form with it. In the memory of this tab only: gone with
 * a reload, never written to the browser's storage nor sent anywhere (personal data, D56).
 */
let kept: Record<string, string> = {};

/** Never kept: the terms are accepted for one order, the rest belongs to the page. */
const IGNORED = /^(acceptTerms|start|end|option|code|expectedTotalCents|createAccount)/;

export function keepDetails(data: FormData, skip: readonly string[] = []) {
  kept = Object.fromEntries(
    [...data.entries()].filter(
      (entry): entry is [string, string] =>
        typeof entry[1] === "string" && !IGNORED.test(entry[0]) && !skip.includes(entry[0]),
    ),
  );
}

export const keptDetails = (): Record<string, string> => kept;

export function forgetDetails() {
  kept = {};
}
