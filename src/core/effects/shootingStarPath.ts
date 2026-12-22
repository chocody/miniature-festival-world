/*
 * MFW-176 (backlog 17.36): the way of a shooting star over the screen, in CSS px from the top left of the scene. Pure. Screen space is
 * what the visitor taps and where the HUD lies, so the way can be kept clear of it exactly. Never stored (invariant A).
 */

export interface ScreenRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface ShootingStarObstacle extends ScreenRect {
  /** Avoided if there is a way around it; else the star passes behind it (the countdown digits). */
  readonly soft?: boolean;
}

/** From (x0, y0) by (dx, dy), bulging up by `bow` in the middle. */
export interface ShootingStarPath {
  x0: number;
  y0: number;
  dx: number;
  dy: number;
  bow: number;
}

export interface MutableScreenPoint {
  x: number;
  y: number;
}

export interface ShootingStarPathSpec {
  readonly margin: number;
  readonly length: { readonly min: number; readonly max: number };
  readonly widthShare: number;
  readonly angleDeg: { readonly min: number; readonly max: number };
  readonly bow: number;
  readonly tries: number;
  readonly samples: number;
}

export const createShootingStarPath = (): ShootingStarPath => ({ x0: 0, y0: 0, dx: 0, dy: 0, bow: 0 });

/** The point at `u` (0 = start, 1 = end). Allocation-free. */
export function shootingStarPointAt(p: Readonly<ShootingStarPath>, u: number, out: MutableScreenPoint): MutableScreenPoint {
  out.x = p.x0 + p.dx * u;
  out.y = p.y0 + p.dy * u - 4 * p.bow * u * (1 - u);
  return out;
}

const point: MutableScreenPoint = { x: 0, y: 0 };

function isClear(p: ShootingStarPath, obstacles: readonly ShootingStarObstacle[], spec: ShootingStarPathSpec, withSoft: boolean): boolean {
  for (let i = 0; i <= spec.samples; i++) {
    shootingStarPointAt(p, i / spec.samples, point);
    for (const o of obstacles) {
      if (o.soft && !withSoft) continue;
      const m = spec.margin;
      if (point.x > o.left - m && point.x < o.right + m && point.y > o.top - m && point.y < o.bottom + m) return false;
    }
  }
  return true;
}

/**
 * Finds a free way in the sky (`width` × `floorY`, the part above the hills) and writes it into `out`. Long ways are tried first. False =
 * no room now. `random` as Math.random.
 */
export function planShootingStarPath(
  out: ShootingStarPath,
  width: number,
  floorY: number,
  obstacles: readonly ShootingStarObstacle[],
  spec: ShootingStarPathSpec,
  random: () => number,
): boolean {
  const m = spec.margin;
  const longest = Math.min(spec.length.max, width * spec.widthShare);
  for (const withSoft of [true, false]) {
    if (!withSoft && !obstacles.some((o) => o.soft)) break;
    for (let i = 0; i < spec.tries; i++) {
      const length = longest + (spec.length.min - longest) * (i / Math.max(1, spec.tries - 1));
      const angle = ((spec.angleDeg.min + (spec.angleDeg.max - spec.angleDeg.min) * random()) * Math.PI) / 180;
      const dx = length * Math.cos(angle);
      const dy = length * Math.sin(angle);
      const bow = length * spec.bow;
      const roomX = width - 2 * m - dx;
      const roomY = floorY - 2 * m - dy - bow;
      const toRight = random() < 0.5;
      const x = random();
      const y = random();
      if (roomX < 0 || roomY < 0) continue;
      out.x0 = m + roomX * x + (toRight ? 0 : dx);
      out.y0 = m + bow + roomY * y;
      out.dx = toRight ? dx : -dx;
      out.dy = dy;
      out.bow = bow;
      if (isClear(out, obstacles, spec, withSoft)) return true;
    }
  }
  return false;
}

/** Is (x, y) within `radius` of the way between `fromU` and `toU`? The bow is small, so the way counts as straight there. */
export function hitsShootingStar(p: Readonly<ShootingStarPath>, fromU: number, toU: number, x: number, y: number, radius: number): boolean {
  shootingStarPointAt(p, fromU, point);
  const ax = point.x;
  const ay = point.y;
  shootingStarPointAt(p, toU, point);
  const bx = point.x - ax;
  const by = point.y - ay;
  const lengthSq = bx * bx + by * by;
  const t = lengthSq > 0 ? Math.min(1, Math.max(0, ((x - ax) * bx + (y - ay) * by) / lengthSq)) : 0;
  return Math.hypot(x - ax - bx * t, y - ay - by * t) <= radius;
}
