import Image from "next/image";
import homeHero from "../../public/brand/home-hero.jpg";

/*
 * Home hero photo: Réunion coast road seen from a drone (Unsplash licence: free use, no
 * credit required). To change it: put a landscape photo (~2000 px wide, JPEG or WebP) in
 * public/brand/ and import it above; Next resizes it for each screen. Imported, not a path:
 * the build then inlines a tiny blurred copy, shown at once while the photo loads.
 */

/**
 * The home hero's full-bleed photo (DESIGN.md, "Plein phare"), darkened at the top so the
 * header and the search panel sit on it, with the place named in the corner. Decorative.
 */
export function HeroPhoto({ place }: { place: string }) {
  return (
    <div aria-hidden="true" className="absolute inset-0">
      <Image
        src={homeHero}
        placeholder="blur"
        alt=""
        fill
        // LCP element: fetched first (priority is deprecated in Next 16).
        loading="eager"
        fetchPriority="high"
        sizes="100vw"
        className="object-cover"
      />
      <div className="from-inverse/80 absolute inset-0 bg-linear-to-b via-transparent via-45% to-transparent" />
      <p className="wrap text-inverse-foreground absolute inset-x-0 bottom-3 text-right text-xs font-semibold tracking-[0.06em] uppercase [text-shadow:0_1px_6px_rgb(0_0_0_/_0.6)]">
        {place}
      </p>
    </div>
  );
}
