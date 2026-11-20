import { encode } from "uqr";

/**
 * QR code drawn as an SVG, one path for all dark modules. Dark on light in both themes
 * (scan tokens): an iPhone camera or an authenticator app reads it from the screen.
 * `label` is the accessible name; the data itself is never read out.
 */
export function QrCode({ value, label }: { value: string; label: string }) {
  const { data, size } = encode(value, { ecc: "M", border: 2 });
  let d = "";
  data.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) d += `M${x} ${y}h1v1h-1z`;
    }),
  );
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      className="bg-scan-background text-scan rounded-control size-48"
    >
      <path d={d} fill="currentColor" />
    </svg>
  );
}
