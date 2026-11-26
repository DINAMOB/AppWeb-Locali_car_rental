/**
 * A person's name only: it goes into Locali emails sent to the address typed. Never a link, an
 * address or a phone number someone could slip into a "Locali" email to a stranger (phishing).
 */
export function isPlainPersonName(name: string): boolean {
  const n = name.trim();
  return n.length >= 2 && n.length <= 80 && !/https?:|www\.|@|\.[a-z]{2,}\b|\d{4,}/i.test(n);
}
