/*
 * Event data store.
 *
 * DEMO_EVENTS are illustrative sample events whose dates are generated relative
 * to "now" so the demo always looks current. Replace `loadRemoteEvents` with a
 * real feed (e.g. a JSON endpoint you maintain) to use live data.
 *
 * Event shape:
 *   {
 *     id, type: 'demonstration' | 'closure' | 'store_open' | 'store_closed' | 'disaster' | 'warning',
 *     title, description, city,
 *     start, end            // ISO strings (omit for stores)
 *     hours                 // optional opening-hours text for stores
 *     point: [lat, lng]     // gathering point (demonstrations)
 *     path:  [[lat, lng]…]  // march route or closed street segment
 *     radius                // metres of disruption around point/path
 *     source: 'demo' | 'user' | 'remote'
 *   }
 */
window.DataStore = (() => {
  const H = 3600e3;
  const now = Date.now();
  const rel = (hours) => new Date(now + hours * H).toISOString();
  const day = (offsetDays, hh, mm = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    d.setHours(hh, mm, 0, 0);
    return d.toISOString();
  };

  const DEMO_EVENTS = [
    // ---- Madrid ----
    {
      id: 'demo-mad-1', type: 'demonstration', city: 'Madrid',
      title: 'Marcha por la vivienda digna',
      description: 'Recorrido de Atocha a Colón por el Paseo del Prado y Recoletos.',
      start: rel(-1), end: rel(2.5),
      point: [40.4066, -3.6892],
      path: [[40.4066, -3.6892], [40.4110, -3.6922], [40.4153, -3.6942], [40.4193, -3.6931], [40.4222, -3.6918], [40.4250, -3.6905]],
      radius: 120,
    },
    {
      id: 'demo-mad-2', type: 'closure', city: 'Madrid',
      title: 'Corte de Gran Vía (Plaza de España – Callao)',
      description: 'Cerrado al tráfico rodado por evento. Desvíos por Princesa y San Bernardo.',
      start: rel(-3), end: rel(6),
      path: [[40.4234, -3.7122], [40.4224, -3.7095], [40.4210, -3.7071], [40.4200, -3.7058]],
      radius: 30,
    },
    {
      id: 'demo-mad-3', type: 'demonstration', city: 'Madrid',
      title: 'Concentración en la Puerta del Sol',
      description: 'Concentración convocada por asociaciones vecinales.',
      start: day(1, 19), end: day(1, 21),
      point: [40.4169, -3.7035], radius: 150,
    },
    // ---- Barcelona ----
    {
      id: 'demo-bcn-1', type: 'demonstration', city: 'Barcelona',
      title: 'Manifestación por el clima',
      description: 'De Plaça de Catalunya a Diagonal por el Passeig de Gràcia.',
      start: day(0, 18), end: day(0, 21),
      point: [41.3870, 2.1700],
      path: [[41.3870, 2.1700], [41.3905, 2.1667], [41.3938, 2.1636], [41.3962, 2.1610]],
      radius: 120,
    },
    {
      id: 'demo-bcn-2', type: 'closure', city: 'Barcelona',
      title: 'Via Laietana cortada por obras',
      description: 'Cierre total entre Urquinaona y Jaume I. Desvío por Pau Claris y Passeig de Lluís Companys.',
      start: day(-2, 7), end: day(5, 20),
      path: [[41.3891, 2.1734], [41.3862, 2.1757], [41.3836, 2.1779], [41.3815, 2.1806]],
      radius: 30,
    },
    // ---- Valencia ----
    {
      id: 'demo-vlc-1', type: 'demonstration', city: 'Valencia',
      title: 'Concentración en la Plaza del Ayuntamiento',
      description: 'Concentración pacífica. Se esperan cortes puntuales en el entorno.',
      start: rel(-0.5), end: rel(1.5),
      point: [39.4699, -0.3763], radius: 180,
    },
    {
      id: 'demo-vlc-2', type: 'closure', city: 'Valencia',
      title: 'Calle Colón peatonalizada temporalmente',
      description: 'Sin acceso para vehículos durante el fin de semana.',
      start: day(2, 9), end: day(3, 22),
      path: [[39.4710, -0.3714], [39.4690, -0.3707], [39.4669, -0.3702]],
      radius: 30,
    },
    // ---- Sevilla ----
    {
      id: 'demo-sev-1', type: 'closure', city: 'Sevilla',
      title: 'Avenida de la Constitución cortada',
      description: 'Cierre por acto institucional.',
      start: day(0, 10), end: day(0, 23),
      path: [[37.3889, -5.9952], [37.3866, -5.9946], [37.3842, -5.9940]],
      radius: 30,
    },
    {
      id: 'demo-sev-2', type: 'demonstration', city: 'Sevilla',
      title: 'Concentración en Plaza Nueva',
      description: 'Concentración sindical.',
      start: day(3, 12), end: day(3, 14),
      point: [37.3890, -5.9960], radius: 120,
    },
    // ---- Bilbao ----
    {
      id: 'demo-bio-1', type: 'demonstration', city: 'Bilbao',
      title: 'Marcha por la Gran Vía',
      description: 'De Sabino Arana a Plaza Circular.',
      start: day(2, 17, 30), end: day(2, 20),
      point: [43.2630, -2.9350],
      path: [[43.2630, -2.9350], [43.2627, -2.9310], [43.2622, -2.9280], [43.2615, -2.9255]],
      radius: 120,
    },
    // ---- Zaragoza ----
    {
      id: 'demo-zar-1', type: 'demonstration', city: 'Zaragoza',
      title: 'Concentración en la Plaza del Pilar',
      description: 'Concentración vecinal.',
      start: day(4, 12), end: day(4, 14),
      point: [41.6560, -0.8783], radius: 150,
    },
    // ---- Málaga ----
    {
      id: 'demo-agp-1', type: 'closure', city: 'Málaga',
      title: 'Calle Larios: acceso restringido',
      description: 'Montaje de evento. Solo acceso peatonal.',
      start: day(1, 8), end: day(1, 23),
      path: [[36.7213, -4.4214], [36.7200, -4.4210], [36.7187, -4.4206]],
      radius: 30,
    },
    // ---- Stores (status near disruptions) ----
    { id: 'demo-st-1', type: 'store_open', city: 'Madrid', title: 'Supermercado del Prado',
      description: 'Abierto con normalidad. Acceso por la calle lateral.', hours: '09:00–21:30', point: [40.4120, -3.6960] },
    { id: 'demo-st-2', type: 'store_closed', city: 'Madrid', title: 'Farmacia Recoletos',
      description: 'Cerrada durante la marcha.', point: [40.4215, -3.6925] },
    { id: 'demo-st-3', type: 'store_closed', city: 'Madrid', title: 'Librería Gran Vía',
      description: 'Cerrada por el corte de la calle.', point: [40.4212, -3.7075] },
    { id: 'demo-st-4', type: 'store_open', city: 'Madrid', title: 'Café Callao',
      description: 'Abierto. Solo acceso peatonal.', hours: '08:00–23:00', point: [40.4199, -3.7050] },
    { id: 'demo-st-5', type: 'store_open', city: 'Barcelona', title: 'Mercat del Barri',
      description: 'Abierto con normalidad.', hours: '08:00–20:30', point: [41.3817, 2.1716] },
    { id: 'demo-st-6', type: 'store_closed', city: 'Barcelona', title: 'Botiga Passeig de Gràcia',
      description: 'Cierre anticipado por la manifestación.', point: [41.3920, 2.1650] },
    { id: 'demo-st-7', type: 'store_closed', city: 'Valencia', title: 'Horno de la Plaza',
      description: 'Cerrado durante la concentración.', point: [39.4703, -0.3768] },
    { id: 'demo-st-8', type: 'store_open', city: 'Valencia', title: 'Farmacia Colón 24h',
      description: 'Abierta 24 horas.', hours: '24 h', point: [39.4695, -0.3712] },
    // ---- Natural disasters ----
    { id: 'demo-dis-1', type: 'disaster', city: 'Sierra de Guadarrama', title: 'Incendio forestal',
      description: 'Incendio activo. Carreteras de acceso cortadas; evita la zona.',
      start: rel(-5), end: rel(30), point: [40.7800, -3.9500], radius: 3000 },
    { id: 'demo-dis-2', type: 'disaster', city: 'Murcia', title: 'Inundación junto al río',
      description: 'Calles anegadas en la ribera. No cruces zonas inundadas.',
      start: rel(-2), end: rel(12), point: [37.9800, -1.1300], radius: 800 },
    // ---- Warnings ----
    { id: 'demo-warn-1', type: 'warning', city: 'A Coruña', title: 'Aviso naranja por temporal costero',
      description: 'Olas de 5 a 6 metros y rachas de viento fuertes.',
      start: rel(-1), end: rel(20), point: [43.3700, -8.4000], radius: 20000 },
    { id: 'demo-warn-2', type: 'warning', city: 'Jaca', title: 'Aviso amarillo por nevadas',
      description: 'Acumulaciones de nieve en cotas altas. Lleva cadenas.',
      start: day(1, 6), end: day(2, 12), point: [42.5700, -0.5500], radius: 15000 },
    { id: 'demo-warn-3', type: 'warning', city: 'Córdoba', title: 'Aviso amarillo por lluvias',
      description: 'Precipitaciones intensas por la tarde.',
      start: day(0, 12), end: day(0, 23), point: [37.8800, -4.7800], radius: 15000 },
  ].map(e => ({ ...e, source: 'demo' }));

  const USER_KEY = 'userEvents.v1';

  function loadUserEvents() {
    try { return JSON.parse(localStorage.getItem(USER_KEY) || '[]'); } catch (_) { return []; }
  }
  function saveUserEvents(list) {
    try { localStorage.setItem(USER_KEY, JSON.stringify(list)); return true; } catch (_) { return false; }
  }

  /**
   * Live event feed, rebuilt on a schedule by scripts/update-data.js from DGT and AEMET.
   * Shape: { generated: ISO date, sources: [...], events: [...] }.
   * If it can't be loaded, the app falls back to the demo data above.
   */
  // Inside the packaged phone app the bundled copy is only a snapshot from build time,
  // so the app asks the website for the current file first.
  const isNativeApp = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  const siteUrl = (window.APP_CONFIG && window.APP_CONFIG.siteUrl) || '';
  const REMOTE_URLS = isNativeApp && siteUrl ? [siteUrl + 'data/events.json', 'data/events.json'] : ['data/events.json'];

  let remote = [];
  let generated = null;

  async function loadRemoteEvents() {
    for (const url of REMOTE_URLS) {
      try {
        const res = await fetch(url, { cache: 'no-cache' });
        if (!res.ok) continue;
        const json = await res.json();
        const list = Array.isArray(json) ? json : json.events || [];
        if (!list.length) continue;
        remote = list.map(e => ({ ...e, source: e.source || 'remote' }));
        generated = json.generated || null;
        return;
      } catch (_) { /* try the next source, or keep whatever we had */ }
    }
  }

  // Feed events carry Spanish text plus optional *_en versions.
  const localize = e => (I18N.lang === 'en' && (e.title_en || e.description_en))
    ? { ...e, title: e.title_en || e.title, description: e.description_en || e.description }
    : e;

  return {
    /** Loads (or reloads) the live feed. */
    async init() { await loadRemoteEvents(); },
    /** { live, generated }: whether real data is showing and when it was built. */
    meta() { return { live: remote.length > 0, generated }; },
    all() { return [...(remote.length ? remote.map(localize) : DEMO_EVENTS), ...loadUserEvents()]; },
    addUserEvent(ev) {
      const list = loadUserEvents();
      list.push({ ...ev, id: 'user-' + Date.now(), source: 'user' });
      return saveUserEvents(list);
    },
    removeUserEvent(id) {
      saveUserEvents(loadUserEvents().filter(e => e.id !== id));
    },
  };
})();
