import { Link } from "@/i18n/navigation";

type Item = { href: string; label: string };

/** Sidebar for the account and admin areas. Navigation only: access is checked by each page. */
export function SectionNav({ title, items }: { title: string; items: Item[] }) {
  return (
    <aside className="w-full shrink-0 md:w-48 print:hidden">
      <p className="mb-3 font-semibold">{title}</p>
      <ul className="flex flex-wrap gap-3 md:flex-col md:gap-2">
        {items.map((item) => (
          <li key={item.href}>
            <Link href={item.href} className="hover:underline">
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </aside>
  );
}
