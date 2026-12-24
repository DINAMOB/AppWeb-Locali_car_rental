/** Fields of the publisher details, in display order. */
export const LEGAL_FIELDS = [
  "companyName",
  "legalForm",
  "address",
  "registration",
  "vatNumber",
  "email",
  "phone",
  "publicationDirector",
  /** Consumer mediator (mandatory, art. L612-1 code de la consommation). */
  "mediatorName",
  "mediatorWebsite",
  /**
   * Bank details printed on an invoice still to pay (partner invoices, a balance due), copied at
   * issue. Never shown on the public legal notice (owner request 2026-12-24).
   */
  "bankBeneficiary",
  "bankIban",
  "bankBic",
  "bankIntermediaryBic",
  "bankReference",
] as const;

export type LegalField = (typeof LEGAL_FIELDS)[number];

/** `null` = not known yet: the legal notice shows "to be completed" in red. */
export type LegalInfo = Record<LegalField, string | null>;

/**
 * Publisher details shown on the legal notice page (/legal), see docs/legal.md section 1, and
 * copied as the seller onto contracts and invoices when they are issued.
 * Staff edit them from /admin/legal (LegalSettings row, src/server/legal-documents.ts); these
 * values apply until the first save. The hosting provider depends on the deployment and comes
 * from env (LEGAL_HOST_*), not from here.
 * Source: RNE registration certificate of LOCALI (INPI, 28 Aug 2026) and the agency's CGL.
 */
export const LEGAL_INFO: LegalInfo = {
  companyName: "LOCALI",
  legalForm: "SAS au capital de 1 000 €",
  address: "36 route des Ananas, Sainte-Clotilde, 97490 Saint-Denis, La Réunion",
  registration: "RCS Saint-Denis 930 838 719 · SIRET 930 838 719 00019 · APE 7711A",
  // Intra-EU VAT number derived from the SIREN (key 47): to check on the EU VIES service.
  vatNumber: "FR47930838719",
  email: "contact@locali.re",
  phone: "0692 20 01 44",
  publicationDirector: "Romain Trulès de Villecourt, président",
  mediatorName: null,
  mediatorWebsite: null,
  bankBeneficiary: null,
  bankIban: null,
  bankBic: null,
  bankIntermediaryBic: null,
  bankReference: null,
};
