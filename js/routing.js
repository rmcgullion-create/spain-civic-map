/*
 * Routing that avoids disruptions.
 *
 * Uses the public OSRM instances at routing.openstreetmap.de (car / bike / foot).
 * OSRM can't take "avoid this polygon" constraints, so we:
 *   1. ask for the main route plus alternatives,
 *   2. score each against active events (distance to closure / march geometry),
 *   3. if every candidate conflicts, request detours through via-points pushed
 *      sideways around the first conflicting event,
 *   4. rank by number of conflicts, then travel time.
 */
window.Routing = (() => {
  const BASE = 'https://routing.openstreetmap.de';
  const PROFILE = { car: 'routed-car', bike: 'routed-bike', foot: 'routed-foot' };
  const BUFFER = { car: 25, bike: 20, foot: 15 }; // extra metres beyond event radius

  async function osrm(mode, points, alternatives) {
    const coords = points.map(p => `${p[1].toFixed(6)},${p[0].toFixed(6)}`).join(';');
    const url = `${BASE}/${PROFILE[mode]}/route/v1/driving/${coords}` +
      `?overview=full&geometries=geojson&alternatives=${alternatives ? 3 : 'false'}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('OSRM ' + res.status);
    const json = await res.json();
    if (json.code !== 'Ok') throw new Error('OSRM ' + json.code);
    return json.routes.map(r => ({
      coords: r.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
      distance: r.distance,
      duration: r.duration,
    }));
  }

  function eventGeometry(ev) {
    return ev.path && ev.path.length ? ev.path : [ev.point];
  }

  function conflictsFor(route, events, mode) {
    const dense = Geo.densify(route.coords, 20);
    const hits = [];
    for (const ev of events) {
      const { distance, at } = Geo.polylineDistance(dense, eventGeometry(ev));
      if (distance <= (ev.radius || 50) + BUFFER[mode]) hits.push({ event: ev, at });
    }
    return hits;
  }

  function sameRoute(a, b) {
    return Math.abs(a.distance - b.distance) / Math.max(a.distance, 1) < 0.01 &&
      Math.abs(a.duration - b.duration) / Math.max(a.duration, 1) < 0.01;
  }

  function detourVias(route, hit) {
    const geom = eventGeometry(hit.event);
    // Direction of travel near the conflict.
    const i = route.coords.findIndex(p => p === hit.at || Geo.distance(p, hit.at) < 30);
    const a = route.coords[Math.max(0, i - 3)] || route.coords[0];
    const b = route.coords[Math.min(route.coords.length - 1, i + 3)] || route.coords.at(-1);
    // Centre of the event's geometry.
    const c = [
      geom.reduce((s, p) => s + p[0], 0) / geom.length,
      geom.reduce((s, p) => s + p[1], 0) / geom.length,
    ];
    let extent = 0;
    for (const p of geom) extent = Math.max(extent, Geo.distance(p, c));
    const base = extent + (hit.event.radius || 50) + 250;
    const vias = [];
    for (const m of [base, base * 2]) {
      for (const side of [1, -1]) vias.push(Geo.perpendicularOffset(c, a, b, m, side));
    }
    return vias;
  }

  /**
   * @returns {Promise<{routes: Array, clean: boolean}>}
   */
  async function plan(from, to, mode, events) {
    let candidates = (await osrm(mode, [from, to], true)).map((r, i) => ({
      ...r, kind: i === 0 ? 'main' : 'alternative',
    }));
    for (const r of candidates) r.conflicts = conflictsFor(r, events, mode);

    if (!candidates.some(r => r.conflicts.length === 0)) {
      const best = [...candidates].sort((x, y) => x.conflicts.length - y.conflicts.length)[0];
      const vias = detourVias(best, best.conflicts[0]);
      const detours = await Promise.allSettled(vias.map(v => osrm(mode, [from, v, to], false)));
      for (const d of detours) {
        if (d.status !== 'fulfilled' || !d.value[0]) continue;
        const r = { ...d.value[0], kind: 'detour' };
        r.conflicts = conflictsFor(r, events, mode);
        candidates.push(r);
      }
    }

    candidates.sort((x, y) => x.conflicts.length - y.conflicts.length || x.duration - y.duration);
    const unique = [];
    for (const r of candidates) {
      if (!unique.some(u => sameRoute(u, r))) unique.push(r);
    }
    // Drop absurd detours (> 2x the fastest option).
    const fastest = Math.min(...unique.map(r => r.duration));
    const routes = unique.filter((r, i) => i === 0 || r.duration <= fastest * 2).slice(0, 4);
    return { routes, clean: routes[0].conflicts.length === 0 };
  }

  return { plan };
})();
