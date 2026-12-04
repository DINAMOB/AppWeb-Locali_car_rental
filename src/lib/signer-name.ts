import { z } from "zod";

const part = z.string().trim().min(1).max(60);

/**
 * The signer's name, typed in two boxes (owner request: first name and last name apart), kept as
 * one line on the signature: "First Last". Null when either box is empty or too long.
 */
export function parseSignerName(formData: FormData): string | null {
  const first = part.safeParse(formData.get("firstName"));
  const last = part.safeParse(formData.get("lastName"));
  return first.success && last.success ? `${first.data} ${last.data}` : null;
}
