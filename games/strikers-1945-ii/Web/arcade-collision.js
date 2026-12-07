// The arcade uses axis-aligned ellipse hit areas. A projectile radius expands
// both ellipse axes, matching the game's existing forgiving collision shape.
// This is an expanded ellipse, not an exact circle/ellipse Minkowski sum.
const EPSILON = 32 * Number.EPSILON;

function validEllipse(r, e) {
  return e && Number.isFinite(r) && r >= 0 &&
    Number.isFinite(e.x) && Number.isFinite(e.y) &&
    Number.isFinite(e.rx) && Number.isFinite(e.ry) && e.rx >= 0 && e.ry >= 0 &&
    Number.isFinite(e.rx + r) && Number.isFinite(e.ry + r) && e.rx + r > 0 && e.ry + r > 0;
}

/**
 * First contact over one simulation step, or null when there is no contact.
 * Target prevX/prevY are its position at the start of the same step; missing
 * coordinates use its current position. The returned x/y are the projectile's
 * world-space centre at contact, including when the target itself is moving.
 * A projectile already inside or on the boundary returns t = 0.
 */
export function sweepEllipse(x0, y0, x1, y1, r, e) {
  if (!validEllipse(r, e) || !Number.isFinite(x0) || !Number.isFinite(y0) ||
      !Number.isFinite(x1) || !Number.isFinite(y1)) return null;
  const previousX = Number.isFinite(e.prevX) ? e.prevX : e.x;
  const previousY = Number.isFinite(e.prevY) ? e.prevY : e.y;
  const rx = e.rx + r, ry = e.ry + r;
  const ax = (x0 - previousX) / rx, ay = (y0 - previousY) / ry;
  if (Math.hypot(ax, ay) <= 1 + EPSILON) return { t: 0, x: x0, y: y0 };

  // Work in the target's frame and scale the ellipse into a unit circle.
  const dx = ((x1 - x0) - (e.x - previousX)) / rx;
  const dy = ((y1 - y0) - (e.y - previousY)) / ry;
  const length = Math.hypot(dx, dy);
  if (!Number.isFinite(length) || length === 0) return null;
  const ux = dx / length, uy = dy / length;
  const along = -(ax * ux + ay * uy);
  if (along < 0) return null; // Outside the ellipse and travelling away.
  const across = ax * uy - ay * ux;
  const halfChordSquared = 1 - across * across;
  if (halfChordSquared < -EPSILON) return null;

  // Projection avoids subtracting two nearly equal, large discriminant terms
  // when a fast projectile crosses a small target within a single frame.
  const entry = (along - Math.sqrt(Math.max(0, halfChordSquared))) / length;
  if (!Number.isFinite(entry) || entry < -EPSILON || entry > 1 + EPSILON) return null;
  const t = Math.max(0, Math.min(1, entry));
  return { t, x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t };
}

function worldRegion(actor, region) {
  if (!region) return null;
  return {
    x: actor.x + region.x, y: actor.y + region.y,
    prevX: (Number.isFinite(actor.prevX) ? actor.prevX : actor.x) + region.x,
    prevY: (Number.isFinite(actor.prevY) ? actor.prevY : actor.y) + region.y,
    rx: region.rx, ry: region.ry,
  };
}

/**
 * Earliest contact with an actor's local hit-region union. An explicit region
 * array replaces the outer ellipse, so gaps stay empty and [] has no hit area.
 * Returns the same {t,x,y} shape as sweepEllipse; equal-time ties are stable.
 */
export function sweepActor(x0, y0, x1, y1, r, e) {
  if (!e) return null;
  if (!Array.isArray(e.hitRegions)) return sweepEllipse(x0, y0, x1, y1, r, e);
  let first = null;
  for (const region of e.hitRegions) {
    const hit = sweepEllipse(x0, y0, x1, y1, r, worldRegion(e, region));
    if (hit && (!first || hit.t < first.t)) first = hit;
    if (first?.t === 0) break;
  }
  return first;
}

function overlapsEllipse(x, y, r, e) {
  return !!validEllipse(r, e) &&
    Math.hypot((x - e.x) / (e.rx + r), (y - e.y) / (e.ry + r)) <= 1 + EPSILON;
}

/** Current-position overlap only; an actor's previous path is not its hit area. */
export function overlapsActor(x, y, r, e) {
  if (!e || !Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (!Array.isArray(e.hitRegions)) return overlapsEllipse(x, y, r, e);
  return e.hitRegions.some(region => overlapsEllipse(x, y, r, worldRegion(e, region)));
}
