/**
 * Publisher details shown on the legal notice page (/legal), see docs/legal.md section 1.
 * `null` = not known yet: the page shows "to be completed" in red. Fill in from the
 * Kbis/statutes before launch. The hosting provider depends on the deployment and comes
 * from env (LEGAL_HOST_*), not from here.
 */
export const LEGAL_INFO = {
  companyName: null as string | null, // e.g. "Locali SAS"
  legalForm: null as string | null, // e.g. "SAS au capital de 1 000 €"
  address: null as string | null,
  registration: null as string | null, // e.g. "RCS Saint-Denis 000 000 000"
  vatNumber: null as string | null,
  email: null as string | null,
  phone: null as string | null,
  publicationDirector: null as string | null,
  /** Consumer mediator (mandatory, art. L612-1 code de la consommation). */
  mediatorName: null as string | null,
  mediatorWebsite: null as string | null,
};
