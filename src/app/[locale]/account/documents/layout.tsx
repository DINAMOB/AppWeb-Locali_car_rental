import { StaffToConsole } from "@/components/staff-to-console";

// Customer pages: a team member is sent to the back office (two separate environments).
export default function Layout({ children }: LayoutProps<"/[locale]/account/documents">) {
  return (
    <>
      <StaffToConsole />
      {children}
    </>
  );
}
