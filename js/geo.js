/* Small geometry helpers (local equirectangular projection — fine at city scale). */
window.Geo = (() => {
  const R = 6371000;
  const rad = d => d * Math.PI / 180;

  // Project [lat,lng] to metres relative to a reference latitude.
  function proj(p, lat0) {
    return [rad(p[1]) * R * Math.cos(rad(lat0)), rad(p[0]) * R];
  }

  function distance(a, b) {
    const lat0 = (a[0] + b[0]) / 2;
    const A = proj(a, lat0), B = proj(b, lat0);
    return Math.hypot(A[0] - B[0], A[1] - B[1]);
  }

  // Distance between point P and segment AB, in metres.
  function pointSegment(p, a, b) {
    const lat0 = p[0];
    const P = proj(p, lat0), A = proj(a, lat0), B = proj(b, lat0);
    const dx = B[0] - A[0], dy = B[1] - A[1];
    const len2 = dx * dx + dy * dy;
    let t = len2 ? ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(P[0] - (A[0] + t * dx), P[1] - (A[1] + t * dy));
  }

  // Minimum distance between two polylines (densely sampled route vs. short event path).
  function polylineDistance(route, path) {
    let best = Infinity, at = null;
    for (const p of route) {
      for (let i = 0; i < path.length - 1; i++) {
        const d = pointSegment(p, path[i], path[i + 1]);
        if (d < best) { best = d; at = p; }
      }
      if (path.length === 1) {
        const d = distance(p, path[0]);
        if (d < best) { best = d; at = p; }
      }
    }
    return { distance: best, at };
  }

  // Insert extra vertices so no segment is longer than `step` metres.
  function densify(line, step = 25) {
    const out = [line[0]];
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i];
      const n = Math.ceil(distance(a, b) / step);
      for (let k = 1; k <= n; k++) {
        out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
      }
    }
    return out;
  }

  // Point offset from `p` by `metres` perpendicular to the direction a->b (side = ±1).
  function perpendicularOffset(p, a, b, metres, side) {
    const lat0 = p[0];
    const A = proj(a, lat0), B = proj(b, lat0);
    let dx = B[0] - A[0], dy = B[1] - A[1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    const nx = -dy * side, ny = dx * side;
    const dLat = (ny * metres) / R * 180 / Math.PI;
    const dLng = (nx * metres) / (R * Math.cos(rad(lat0))) * 180 / Math.PI;
    return [p[0] + dLat, p[1] + dLng];
  }

  return { distance, pointSegment, polylineDistance, densify, perpendicularOffset };
})();
