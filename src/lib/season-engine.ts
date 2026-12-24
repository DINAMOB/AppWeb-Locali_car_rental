import type { SeasonName } from "./client-environment";

// What falls on the customer pages with a seasonal theme (D69): one canvas over the window, never
// clickable. Snow settles into a drift that grows; needles, baubles, eggs… come to rest on it and
// get buried. Colours come from globals.css (--season-*), so they follow the light and dark themes.

type Shape = "flake" | "needle" | "ball" | "petal" | "paper" | "egg" | "bat";
type Piece = {
  shape: Shape;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  angle: number;
  spin: number;
  sway: number;
  color: string;
  /** Set once at rest: when, to fade the oldest. */
  resting?: number;
};
export type SeasonEngine = { burst: (from: DOMRect) => void; stop: () => void };

type Kind = { shape: Shape; size: [number, number]; count: number };
type Season = {
  /** What falls by itself: pieces in the air on a wide screen (fewer on a phone). */
  air: Kind;
  /** What the toy drops. */
  drop: Kind[];
};
const SEASONS: Record<SeasonName, Season> = {
  CHRISTMAS: {
    air: { shape: "flake", size: [1.2, 3.6], count: 90 },
    drop: [
      { shape: "needle", size: [6, 11], count: 46 },
      { shape: "ball", size: [4, 6], count: 2 },
    ],
  },
  NEW_YEAR: {
    air: { shape: "paper", size: [4, 7], count: 14 },
    drop: [{ shape: "paper", size: [5, 9], count: 60 }],
  },
  EASTER: {
    air: { shape: "petal", size: [4, 7], count: 14 },
    drop: [
      { shape: "egg", size: [7, 10], count: 7 },
      { shape: "petal", size: [4, 7], count: 14 },
    ],
  },
  SUMMER: {
    air: { shape: "petal", size: [4, 8], count: 14 },
    drop: [
      { shape: "petal", size: [5, 9], count: 30 },
      { shape: "ball", size: [6, 8], count: 2 },
    ],
  },
  HALLOWEEN: {
    air: { shape: "petal", size: [5, 9], count: 14 },
    drop: [
      { shape: "bat", size: [9, 15], count: 9 },
      { shape: "petal", size: [5, 9], count: 16 },
    ],
  },
};

const COLUMN = 6;
const MAX_RESTING = 260;
/** Snow already on the ground when the page opens, then the most it can reach (px). */
export const SNOW_START = 5;
export const snowLimit = (width: number) => (width < 768 ? 26 : 58);
const SNOW_KEY = "locali_season_snow";

const between = ([a, b]: readonly [number, number]) => a + Math.random() * (b - a);

/**
 * A flake lands on a column: the drift rises there and slides onto its neighbours, less and less
 * as it nears the limit. Pure, on the array of heights.
 */
export function settle(heights: Float32Array, at: number, volume: number, limit: number): void {
  const n = heights.length;
  const i = Math.min(n - 1, Math.max(0, at));
  const rise = volume * Math.max(0, 1 - heights[i] / limit);
  for (let k = -3; k <= 3; k++) {
    if (i + k >= 0 && i + k < n) heights[i + k] += rise * (0.28 - Math.abs(k) * 0.05);
  }
  // Snow slides from a slope steeper than about 1 in 3.
  for (let k = Math.max(1, i - 6); k < Math.min(n, i + 7); k++) {
    const gap = heights[k] - heights[k - 1];
    const extra = Math.abs(gap) - 2;
    if (extra > 0) {
      const move = (Math.sign(gap) * extra) / 2;
      heights[k] -= move;
      heights[k - 1] += move;
    }
  }
}

export function startSeason(canvas: HTMLCanvasElement, theme: SeasonName): SeasonEngine {
  const ctx = canvas.getContext("2d");
  if (!ctx) return { burst: () => {}, stop: () => {} };
  const season = SEASONS[theme];
  const snowy = theme === "CHRISTMAS";
  let width = 0;
  let height = 0;
  let ground = 0;
  let heights = new Float32Array(1);
  let pieces: Piece[] = [];
  let colors: Record<string, string[]> = {};
  let frame = 0;
  let last = 0;
  let ticks = 0;

  const colorOf = (name: string) => {
    const list = colors[name] ?? ["currentColor"];
    return list[Math.floor(Math.random() * list.length)];
  };
  function readColors() {
    const style = getComputedStyle(document.documentElement);
    colors = Object.fromEntries(
      ["air", "drop", "ball", "snow", "edge"].map((k) => [
        k,
        style
          .getPropertyValue(`--season-${k}`)
          .split(",")
          .map((c) => c.trim())
          .filter(Boolean),
      ]),
    );
  }
  /** The bar at the foot of a phone: things settle on top of it, not behind it. */
  function readGround() {
    const bar = document.querySelector("[data-public-tabs]")?.getBoundingClientRect();
    ground = bar && bar.height > 0 ? bar.top : height;
  }
  function saved(): number {
    try {
      return Number(sessionStorage.getItem(SNOW_KEY)) || SNOW_START;
    } catch {
      return SNOW_START;
    }
  }
  function resize() {
    const was = heights;
    const wasWidth = width;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const ratio = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx!.setTransform(ratio, 0, 0, ratio, 0, 0);
    readGround();
    if (width === wasWidth) return; // a phone's address bar only changes the height
    const limit = snowLimit(width);
    const level = Math.min(saved(), limit * 0.9);
    heights = Float32Array.from({ length: Math.ceil(width / COLUMN) + 1 }, (_, i) =>
      wasWidth
        ? Math.min(was[Math.floor((i / (width / COLUMN)) * (was.length - 1))] ?? level, limit)
        : snowy
          ? level * (1 + 0.35 * Math.sin(i / 9) + 0.2 * Math.sin(i / 3.7))
          : 0,
    );
    pieces = pieces.filter((p) => p.x < width);
  }
  const floorAt = (x: number) =>
    ground - (heights[Math.min(heights.length - 1, Math.max(0, Math.round(x / COLUMN)))] ?? 0);

  function airborne(first: boolean): Piece {
    const size = between(season.air.size);
    const flake = season.air.shape === "flake";
    return {
      shape: season.air.shape,
      x: Math.random() * width,
      y: first ? Math.random() * height * 0.9 : -12,
      vx: 0,
      vy: flake ? 26 + size * 16 : 34 + Math.random() * 26,
      size,
      angle: Math.random() * 6.3,
      spin: flake ? 0 : (Math.random() - 0.5) * 2.4,
      sway: Math.random() * 6.3,
      color: colorOf("air"),
    };
  }

  function burst(box: DOMRect) {
    // Standing on the ground, it is shaken hard enough to throw things out around it.
    const low = box.bottom > ground - 40;
    for (const kind of season.drop) {
      const count = Math.round(kind.count * (width < 768 ? 0.7 : 1));
      for (let i = 0; i < count; i++) {
        // From the branches (a triangle), or from the top for what pops or flies out.
        const down = kind.shape === "needle" ? 0.15 + Math.random() * 0.7 : Math.random() * 0.45;
        const spread = kind.shape === "needle" ? down : 0.5;
        const flies = kind.shape === "bat" || kind.shape === "paper";
        pieces.push({
          shape: kind.shape,
          x: box.left + box.width * (0.5 + (Math.random() - 0.5) * spread),
          y: box.top + box.height * down,
          vx:
            (Math.random() - 0.5) * (flies ? 420 : low ? 460 : 130) +
            (flies && box.left < 200 ? 170 : 20),
          vy: flies ? -160 - Math.random() * 420 : -Math.random() * (low ? 260 : 70),
          size: between(kind.size),
          angle: Math.random() * 6.3,
          spin: (Math.random() - 0.5) * 7,
          sway: Math.random() * 6.3,
          color: colorOf(kind.shape === "ball" ? "ball" : "drop"),
        });
      }
    }
  }

  function move(p: Piece, dt: number, now: number) {
    if (p.shape === "bat") {
      p.vy -= 60 * dt;
      p.x += (p.vx + Math.sin(now / 260 + p.sway) * 70) * dt;
      p.y += p.vy * dt;
      return;
    }
    if (p.shape === "flake") {
      p.x += Math.sin(now / 1100 + p.sway) * 14 * dt;
    } else {
      const top = p.shape === "ball" || p.shape === "egg" ? 620 : p.shape === "needle" ? 260 : 90;
      p.vy += (p.vy < top ? 700 : 0) * dt * (top / 620);
      if (p.vy > top) p.vy = top;
      p.vx *= 1 - 0.9 * dt;
      p.x += (p.vx + (top < 300 ? Math.sin(now / 500 + p.sway) * 22 : 0)) * dt;
      p.angle += p.spin * dt;
    }
    p.y += p.vy * dt;
    if (p.x < 2) p.x = 2;
    if (p.x > width - 2) p.x = width - 2;
  }

  function land(p: Piece, now: number) {
    const floor = floorAt(p.x);
    const round = p.shape === "ball" || p.shape === "egg";
    if (p.y < floor - (round ? p.size * 0.7 : 1)) return;
    if (p.shape === "flake") {
      settle(heights, Math.round(p.x / COLUMN), p.size * 3.6, snowLimit(width));
      Object.assign(p, airborne(false));
      return;
    }
    if (round && p.vy > 90) {
      p.vy *= -0.38; // a bauble bounces, then rolls to rest
      p.y = floor - p.size * 0.7 - 1;
      p.vx += (Math.random() - 0.5) * 60;
      return;
    }
    p.resting = now;
    // Needles and leaves lie down, a little one on another.
    p.y = floor - (round ? p.size * 0.6 : Math.random() * 5);
    if (!round) p.angle = (Math.random() - 0.5) * 0.9;
  }

  function draw(p: Piece, now: number) {
    const c = ctx!;
    c.save();
    c.translate(p.x, p.y);
    c.rotate(p.angle);
    c.fillStyle = p.color;
    c.strokeStyle = p.color;
    c.beginPath();
    if (p.shape === "flake") c.arc(0, 0, p.size, 0, 6.3);
    else if (p.shape === "needle") {
      c.lineWidth = 1.8;
      c.lineCap = "round";
      c.moveTo(-p.size / 2, 0);
      c.quadraticCurveTo(0, -1.5, p.size / 2, 0);
      c.stroke();
      c.restore();
      return;
    } else if (p.shape === "ball") c.arc(0, 0, p.size, 0, 6.3);
    else if (p.shape === "egg") c.ellipse(0, 0, p.size * 0.78, p.size, 0, 0, 6.3);
    else if (p.shape === "petal") {
      c.moveTo(-p.size, 0);
      c.quadraticCurveTo(0, -p.size * 0.9, p.size, 0);
      c.quadraticCurveTo(0, p.size * 0.6, -p.size, 0);
    } else if (p.shape === "paper") {
      // Turning over as it falls.
      const flat = p.resting ? 0.5 : Math.cos(now / 180 + p.sway);
      c.rect(-p.size / 2, (-p.size / 3) * flat, p.size, (p.size / 1.5) * flat);
    } else {
      c.rotate(-p.angle);
      const wing = Math.sin(now / 70 + p.sway) * p.size * 0.6;
      c.moveTo(0, p.size * 0.35);
      c.quadraticCurveTo(-p.size * 0.6, -wing * 0.3, -p.size * 1.3, wing);
      c.quadraticCurveTo(-p.size * 0.6, -p.size * 0.5, 0, -p.size * 0.25);
      c.quadraticCurveTo(p.size * 0.6, -p.size * 0.5, p.size * 1.3, wing);
      c.quadraticCurveTo(p.size * 0.6, -wing * 0.3, 0, p.size * 0.35);
    }
    c.fill();
    c.restore();
  }

  function drift() {
    const c = ctx!;
    c.beginPath();
    c.moveTo(0, ground - heights[0]);
    for (let i = 1; i < heights.length; i++) {
      const x = (i - 0.5) * COLUMN;
      c.quadraticCurveTo(
        (i - 1) * COLUMN,
        ground - heights[i - 1],
        x,
        ground - (heights[i] + heights[i - 1]) / 2,
      );
    }
    c.lineTo(width, ground - heights[heights.length - 1]);
    c.lineWidth = 2;
    c.strokeStyle = colorOf("edge");
    c.stroke();
    c.lineTo(width, ground);
    c.lineTo(0, ground);
    c.closePath();
    c.fillStyle = colorOf("snow");
    c.fill();
  }

  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    // Every half second: the phone's bar may have come or gone, the theme may have changed.
    if (ticks++ % 30 === 0) {
      readGround();
      readColors();
    }
    const wanted = Math.round(season.air.count * Math.min(1, Math.max(0.35, width / 1440)));
    const air = pieces.filter((p) => !p.resting && p.shape === season.air.shape).length;
    const first = ticks < 3;
    for (let i = air; i < wanted; i++) {
      if (first || Math.random() < 0.02) pieces.push(airborne(first));
    }
    ctx!.clearRect(0, 0, width, height);
    for (const p of pieces) {
      if (!p.resting) {
        move(p, dt, now);
        land(p, now);
      }
    }
    pieces = pieces.filter((p) => p.y > -260 && p.y < height + 20);
    const resting = pieces.filter((p) => p.resting).sort((a, b) => a.resting! - b.resting!);
    if (resting.length > MAX_RESTING) {
      const gone = new Set(resting.slice(0, resting.length - MAX_RESTING));
      pieces = pieces.filter((p) => !gone.has(p));
    }
    for (const p of resting) draw(p, now);
    if (snowy) drift();
    for (const p of pieces) if (!p.resting) draw(p, now);
  }

  function keepSnow() {
    if (!snowy) return;
    const level = heights.reduce((sum, h) => sum + h, 0) / heights.length;
    try {
      sessionStorage.setItem(SNOW_KEY, level.toFixed(1));
    } catch {}
  }
  function onVisibility() {
    cancelAnimationFrame(frame);
    if (document.hidden) keepSnow();
    else {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  readColors();
  resize();
  const watch = new ResizeObserver(resize);
  watch.observe(canvas);
  document.addEventListener("visibilitychange", onVisibility);
  addEventListener("pagehide", keepSnow);
  frame = requestAnimationFrame(tick);
  return {
    burst,
    stop() {
      cancelAnimationFrame(frame);
      keepSnow();
      watch.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      removeEventListener("pagehide", keepSnow);
    },
  };
}
