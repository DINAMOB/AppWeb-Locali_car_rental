import Image from "next/image";
import homeHero from "../../public/brand/home-hero.jpg";

/**
 * Home hero photo: Réunion coast road seen from a drone (Unsplash licence: free use, no
 * credit required). To change it: put a landscape photo (~2000 px wide, JPEG or WebP) in
 * public/brand/ and import it above; Next resizes it for each screen. Imported, not a path:
 * the build then inlines a tiny blurred copy, shown at once while the photo loads.
 */

/**
 * Photo filling the hero, under an ink veil calibrated for the worst case (an all-white
 * photo): white text stays above 12:1. Decorative: the caption names the place.
 */
export function HomeBackground() {
  return (
    <div aria-hidden="true" className="absolute inset-0">
      {/* Quality 50: under the 85 % veil the loss does not show, the file is much lighter. */}
      <Image
        src={homeHero}
        placeholder="blur"
        alt=""
        fill
        // LCP element: fetched first (priority is deprecated in Next 16).
        loading="eager"
        fetchPriority="high"
        quality={50}
        sizes="100vw"
        className="object-cover"
      />

      <div className="from-inverse/60 via-inverse/85 to-inverse/85 absolute inset-0 bg-linear-to-b via-20%" />
    </div>
  );
}
