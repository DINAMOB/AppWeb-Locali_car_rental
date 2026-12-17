import type { ContractContent } from "./contract";
import type { AmendmentContent } from "./contract-amendment";

/**
 * The contract as attached to an email (D61): no licence number, identity number or birth date,
 * of the driver or of a driver added by amendment (docs/legal.md: those never travel by email).
 * The address and the drawn signatures stay. `withheld` is the text shown in their place
 * (Pdf.withheld). Pure, never mutates its arguments: the frozen content stays as signed.
 */
export function maskContractForEmail<A extends { content: AmendmentContent | null }>(
  content: ContractContent,
  amendments: A[],
  withheld: string,
): { content: ContractContent; amendments: A[] } {
  const hide = (value: string | null | undefined) =>
    value === undefined ? undefined : value === null ? null : withheld;
  const driver: ContractContent["driver"] = {
    ...content.driver,
    birthDate: hide(content.driver.birthDate) ?? null,
    licenseNumber: hide(content.driver.licenseNumber) ?? null,
    ...(content.driver.idNumber !== undefined && { idNumber: hide(content.driver.idNumber) }),
  };
  return {
    content: { ...content, driver },
    amendments: amendments.map((a) =>
      a.content?.additionalDriver
        ? {
            ...a,
            content: {
              ...a.content,
              additionalDriver: {
                ...a.content.additionalDriver,
                licenseNumber: withheld,
                idNumber: withheld,
              },
            },
          }
        : a,
    ),
  };
}
