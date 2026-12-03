(() => {
  const { t } = I18N;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Category config. `blocks`: routes should avoid it. `timed`: has start/end. `line`: drawn as a street segment.
  const TYPES = {
    demonstration: { color: '#ff5252', icon: '✊', blocks: true, timed: true, radius: 120 },
    closure:       { color: '#ff9800', icon: '⛔', blocks: true, timed: true, radius: 30, line: true },
    store_open:    { color: '#3ddc84', icon: '🛍️', timed: false, radius: 0, small: true },
    store_closed:  { color: '#8b93a1', icon: '🔒', timed: false, radius: 0, small: true },
    disaster:      { color: '#d264ff', icon: '🌋', blocks: true, timed: true, radius: 500, area: true },
    warning:       { color: '#ffd60a', icon: '⚠️', timed: true, radius: 1000, area: true },
  };
  const COLORS = Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [k, v.color]));
  const ROUTE_COLORS = ['#4da3ff', '#c58aff', '#4dd0e1', '#bcaaa4'];
  const CASING = '#0b0d10';

  // ---------- Map ----------
  // Opens on the whole world the first time, then wherever the person last looked.
  const WORLD = [[-45, -125], [62, 150]];
  const map = L.map('map', { zoomControl: false, minZoom: 2, worldCopyJump: true }).fitBounds(WORLD);
  let savedView = null;
  try { savedView = JSON.parse(localStorage.getItem('mapView') || 'null'); } catch (_) { /* ignore */ }
  if (savedView && Number.isFinite(savedView.lat) && Number.isFinite(savedView.lng) && Number.isFinite(savedView.zoom)) {
    map.setView([savedView.lat, savedView.lng], savedView.zoom);
  } else {
    savedView = null;
  }
  map.on('moveend', () => {
    if (!userMoved) return; // only remember views the person chose
    const c = map.getCenter();
    try { localStorage.setItem('mapView', JSON.stringify({ lat: c.lat, lng: c.lng, zoom: map.getZoom() })); } catch (_) { /* ignore */ }
  });
  // Re-fit once layout has settled (mobile browsers can report a wrong size at first paint),
  // keeping Spain clear of the side panel / bottom sheet. Stops as soon as the user touches the map.
  let userMoved = !!savedView;
  ['pointerdown', 'wheel', 'touchstart'].forEach(ev =>
    document.getElementById('map').addEventListener(ev, () => { userMoved = true; }, { passive: true }));
  function fitWorld() {
    if (userMoved) return;
    map.invalidateSize();
    const mobile = window.innerWidth <= 720;
    const panel = document.getElementById('panel').getBoundingClientRect();
    map.fitBounds(WORLD, {
      paddingTopLeft: [mobile ? 0 : panel.width + 24, 0],
      paddingBottomRight: [0, mobile ? panel.height : 0],
      animate: false,
    });
  }
  window.addEventListener('load', fitWorld);
  setTimeout(fitWorld, 400);
  setTimeout(fitWorld, 1500);
  L.control.zoom({ position: 'topright' }).addTo(map);
  // Basemaps: standard OpenStreetMap tiles (no API key). The dark style is the same
  // tiles recoloured with a CSS filter (see .tiles-dark in styles.css).
  const ATTRIB = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' +
    ' · Rutas: <a href="https://routing.openstreetmap.de/">FOSSGIS OSRM</a>';
  const osm = className => L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: ATTRIB, className,
  });
  const basemaps = { dark: osm('tiles-dark'), streets: osm('') };
  let baseKey = 'streets'; // light, colourful street map by default
  try { baseKey = localStorage.getItem('basemap.v2') || 'streets'; } catch (_) { /* ignore */ }
  (basemaps[baseKey] || basemaps.streets).addTo(map);
  const layerControl = L.control.layers({}, {}, { position: 'topright' }).addTo(map);
  function labelBasemaps() {
    Object.entries(basemaps).forEach(([k, l]) => { layerControl.removeLayer(l); layerControl.addBaseLayer(l, t('base_' + k)); });
  }
  labelBasemaps();
  map.on('baselayerchange', e => {
    const k = Object.keys(basemaps).find(key => basemaps[key] === e.layer);
    try { localStorage.setItem('basemap.v2', k); } catch (_) { /* ignore */ }
  });

  const eventsLayer = L.layerGroup().addTo(map); // lines and areas
  // Pins are grouped into numbered bubbles when zoomed out. A bubble is red when it
  // contains something that blocks travel (protest, blocked road, disaster), blue otherwise.
  const pinsLayer = L.markerClusterGroup({
    showCoverageOnHover: false, maxClusterRadius: 55, spiderfyOnMaxZoom: true,
    iconCreateFunction: cluster => {
      const kids = cluster.getAllChildMarkers();
      const alert = kids.some(m => TYPES[m.options.evType]?.blocks);
      const n = kids.length, size = n < 10 ? 38 : n < 50 ? 44 : 52;
      return L.divIcon({
        className: '', iconSize: [size, size], iconAnchor: [size / 2, size / 2],
        html: `<div class="cluster ${alert ? 'alert' : ''}" style="width:${size}px;height:${size}px">${n}</div>`,
      });
    },
  }).addTo(map);
  const routeLayer = L.layerGroup().addTo(map);
  const endpointsLayer = L.layerGroup().addTo(map);
  const reportLayer = L.layerGroup().addTo(map);
  const eventLayers = new Map(); // id -> leaflet layer (for focusing)

  // ---------- Helpers ----------
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  function fmtRange(ev) {
    if (!ev.start) return ev.hours || '';
    const s = new Date(ev.start), e = new Date(ev.end);
    const locale = I18N.lang === 'es' ? 'es-ES' : 'en-GB';
    const dFmt = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' });
    const tFmt = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' });
    const sameDay = s.toDateString() === e.toDateString();
    return sameDay
      ? `${dFmt.format(s)} · ${tFmt.format(s)}–${tFmt.format(e)}`
      : `${dFmt.format(s)} ${tFmt.format(s)} – ${dFmt.format(e)} ${tFmt.format(e)}`;
  }

  const isLive = (ev, now = Date.now()) => !!ev.start && new Date(ev.start) <= now && now <= new Date(ev.end);
  const overlaps = (ev, a, b) => !!ev.start && new Date(ev.start) <= b && new Date(ev.end) >= a;
  const metaLine = ev => [ev.city || t(ev.type), fmtRange(ev)].filter(Boolean).join(' · ');

  function inTimeWindow(ev, mode) {
    const now = new Date();
    if (mode === 'all' || !ev.start) return true; // stores have no time window
    if (mode === 'now') return isLive(ev, now);
    if (mode === 'today') {
      const a = new Date(now); a.setHours(0, 0, 0, 0);
      const b = new Date(now); b.setHours(23, 59, 59, 999);
      return overlaps(ev, a, b);
    }
    return overlaps(ev, now, new Date(now.getTime() + 7 * 864e5)); // week
  }

  // Things already happening: newest first. Things still to come: soonest first.
  const startRank = ev => { const d = new Date(ev.start) - Date.now(); return d <= 0 ? -d : 1e15 + d; };
  function filteredEvents() {
    const types = $$('#typeFilters input:checked').map(i => i.value);
    const time = $('#timeFilter').value;
    return DataStore.all()
      .filter(e => TYPES[e.type] && types.includes(e.type) && inTimeWindow(e, time))
      .sort((a, b) => (isLive(b) - isLive(a)) || (!a.start - !b.start) ||
        (a.start ? startRank(a) - startRank(b) : a.title.localeCompare(b.title)));
  }

  // ---------- Events rendering ----------
  function popupHtml(ev) {
    return `<h3>${esc(ev.title)}</h3>
      <div class="popup-meta"><b style="color:${COLORS[ev.type]}">${esc(t(ev.type))}</b>${ev.city ? ' · ' + esc(ev.city) : ''}${isLive(ev) ? ` · <b style="color:${COLORS.demonstration}">${t('live')}</b>` : ''}</div>
      ${fmtRange(ev) ? `<p>${esc(fmtRange(ev))}</p>` : ''}
      ${ev.description ? `<p>${esc(ev.description)}</p>` : ''}
      ${ev.source === 'user' ? `<button class="popup-del" data-del="${esc(ev.id)}">${t('del')}</button>` : ''}`;
  }

  function drawEvent(ev) {
    const T = TYPES[ev.type];
    const group = L.featureGroup();
    const color = T.color;
    const hasPath = ev.path && ev.path.length > 1;
    if (hasPath) {
      if (T.line) {
        L.polyline(ev.path, { color: CASING, weight: 10, opacity: .9 }).addTo(group);
        L.polyline(ev.path, { color, weight: 6, dashArray: '10 8' }).addTo(group);
      } else {
        L.polyline(ev.path, { color, weight: 8, opacity: .3 }).addTo(group);
        L.polyline(ev.path, { color, weight: 3 }).addTo(group);
      }
    }
    const p = ev.point || (T.line ? ev.path[Math.floor((ev.path.length - 1) / 2)] : ev.path[0]);
    const radius = ev.radius ?? T.radius;
    if (!hasPath && radius > 0) {
      L.circle(p, { radius, color, weight: T.area ? 2 : 1, fillOpacity: T.area ? .16 : .12, dashArray: ev.type === 'warning' ? '6 6' : null }).addTo(group);
    }
    const size = T.small ? 24 : 30;
    const marker = L.marker(p, {
      evType: ev.type,
      icon: L.divIcon({
        className: '', iconSize: [size, size], iconAnchor: [size / 2, size / 2],
        html: `<div class="pin ${T.small ? 'small' : ''} ${isLive(ev) ? 'live' : ''}" style="--c:${color}">${T.icon}</div>`,
      }),
      keyboard: true, title: ev.title, zIndexOffset: T.small ? 0 : 500,
    });
    const html = popupHtml(ev);
    marker.bindPopup(html).addTo(pinsLayer);
    group.bindPopup(html).addTo(eventsLayer);
    eventLayers.set(ev.id, { group, marker });
  }

  function renderEvents() {
    eventsLayer.clearLayers();
    pinsLayer.clearLayers();
    eventLayers.clear();
    currentEvents = filteredEvents();
    currentEvents.forEach(drawEvent);
    const meta = DataStore.meta();
    const notice = $('#dataNotice');
    if (meta.live && meta.generated) {
      const when = new Date(meta.generated);
      const locale = I18N.lang === 'es' ? 'es-ES' : 'en-GB';
      const sameDay = when.toDateString() === new Date().toDateString();
      const time = new Intl.DateTimeFormat(locale, sameDay
        ? { hour: '2-digit', minute: '2-digit' }
        : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(when);
      notice.textContent = t('liveNotice', time, Math.floor((Date.now() - when) / 3600e3));
      notice.style.borderLeftColor = 'var(--safe)';
    } else {
      notice.textContent = t('demoNotice');
      notice.style.borderLeftColor = '';
    }
    renderList();
  }

  // The list shows what is inside the visible part of the map, so it follows you as you move.
  let currentEvents = [];
  const anchor = ev => ev.point || ev.path[Math.floor((ev.path.length - 1) / 2)];
  function renderList() {
    const bounds = map.getBounds().pad(0.05);
    const list = currentEvents.filter(ev => bounds.contains(anchor(ev)));
    $('#eventCount').textContent = t('eventCount', list.length, currentEvents.length);
    const ul = $('#eventList');
    ul.innerHTML = list.length ? '' : `<li class="hint">${t(currentEvents.length ? 'noneInView' : 'noEvents')}</li>`;
    const LIST_MAX = 150; // the map shows everything; the list stays short enough to scroll
    for (const ev of list.slice(0, LIST_MAX)) {
      const li = document.createElement('li');
      li.className = 'event-item';
      li.tabIndex = 0;
      li.innerHTML = `<span class="dot" style="background:${COLORS[ev.type]}"></span><div>
        <h4>${esc(ev.title)}${isLive(ev) ? `<span class="badge live">${t('live')}</span>` : ''}${ev.source === 'user' ? `<span class="badge user">${t('userReport')}</span>` : ''}</h4>
        <div class="meta">${esc(t(ev.type))} · ${esc(metaLine(ev))}</div></div>`;
      const focus = () => focusEvent(ev.id);
      li.addEventListener('click', focus);
      li.addEventListener('keydown', e => { if (e.key === 'Enter') focus(); });
      ul.appendChild(li);
    }
    if (list.length > LIST_MAX) {
      const li = document.createElement('li');
      li.className = 'hint';
      li.textContent = t('moreItems', list.length - LIST_MAX);
      ul.appendChild(li);
    }
  }

  let listTimer;
  map.on('moveend', () => { clearTimeout(listTimer); listTimer = setTimeout(renderList, 150); });

  function focusEvent(id) {
    const entry = eventLayers.get(id);
    if (!entry) return;
    userMoved = true;
    const { group, marker } = entry;
    const bounds = L.latLngBounds([marker.getLatLng()]);
    if (group.getLayers().length) bounds.extend(group.getBounds());
    map.fitBounds(bounds.pad(0.6), { maxZoom: 16, animate: false });
    pinsLayer.zoomToShowLayer(marker, () => marker.openPopup());
    if (window.innerWidth <= 720) setSheet('collapsed');
  }

  map.on('popupopen', e => {
    const btn = e.popup.getElement().querySelector('[data-del]');
    if (btn) btn.addEventListener('click', () => {
      DataStore.removeUserEvent(btn.dataset.del);
      map.closePopup();
      renderEvents();
      toast(t('deleted'));
    });
  });

  function buildTypeControls() {
    const checked = new Set($$('#typeFilters input:checked').map(i => i.value));
    const first = !$('#typeFilters').children.length;
    $('#typeFilters').innerHTML = Object.entries(TYPES).map(([k, v]) =>
      `<label class="chip" style="--c:${v.color}"><input type="checkbox" value="${k}" ${first || checked.has(k) ? 'checked' : ''}><span>${v.icon} ${t('p_' + k)}</span></label>`).join('');
    const sel = $('#reportType');
    const cur = sel.value || 'demonstration';
    sel.innerHTML = Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v.icon} ${t(k)}</option>`).join('');
    sel.value = cur;
  }
  $('#typeFilters').addEventListener('change', renderEvents);
  $('#timeFilter').addEventListener('change', renderEvents);

  // ---------- Tabs & bottom sheet ----------
  let activeTab = 'events';
  function setTab(name) {
    activeTab = name;
    $$('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
    $$('.tab-panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + name));
    reportLayer.clearLayers();
    if (name === 'report') drawReportDraft();
    cancelPick();
  }
  $$('.tab').forEach(b => b.addEventListener('click', () => { setTab(b.dataset.tab); setSheet(''); }));

  function setSheet(state) {
    const p = $('#panel');
    p.classList.remove('collapsed', 'expanded');
    if (state) p.classList.add(state);
    setTimeout(() => map.invalidateSize(), 300);
  }
  $('#panelHandle').addEventListener('click', () => {
    const p = $('#panel');
    setSheet(p.classList.contains('collapsed') ? '' : p.classList.contains('expanded') ? 'collapsed' : 'expanded');
  });

  // ---------- Geocoding (Nominatim) ----------
  async function geocode(q) {
    const url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=' +
      I18N.lang + '&q=' + encodeURIComponent(q);
    const res = await fetch(url);
    if (!res.ok) return [];
    return (await res.json()).map(r => ({
      label: r.display_name, latlng: [+r.lat, +r.lon],
      bbox: r.boundingbox && [[+r.boundingbox[0], +r.boundingbox[2]], [+r.boundingbox[1], +r.boundingbox[3]]],
    }));
  }

  function attachAutocomplete(input, list, onPick) {
    let timer, results = [];
    const close = () => { list.hidden = true; };
    input.addEventListener('input', () => {
      clearTimeout(timer);
      const q = input.value.trim();
      if (q.length < 3) return close();
      timer = setTimeout(async () => {
        try { results = await geocode(q); } catch (_) { results = []; }
        list.innerHTML = results.length
          ? results.map((r, i) => `<li data-i="${i}">${esc(r.label)}</li>`).join('')
          : `<li class="hint">${t('notFound')}</li>`;
        list.hidden = false;
      }, 450); // respect Nominatim's usage policy: no per-keystroke requests
    });
    list.addEventListener('mousedown', e => {
      const li = e.target.closest('li[data-i]');
      if (!li) return;
      e.preventDefault();
      const r = results[+li.dataset.i];
      input.value = r.label.split(',').slice(0, 3).join(',');
      close();
      onPick(r);
    });
    input.addEventListener('blur', () => setTimeout(close, 150));
    input.closest('form')?.addEventListener('submit', e => {
      e.preventDefault();
      if (results[0]) { onPick(results[0]); close(); }
    });
  }

  attachAutocomplete($('#placeInput'), $('#placeSuggestions'), r => {
    userMoved = true;
    if (r.bbox) map.fitBounds(r.bbox, { maxZoom: 16 }); else map.setView(r.latlng, 15);
  });

  // ---------- Geolocation ----------
  let meMarker;
  function locate() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject();
      navigator.geolocation.getCurrentPosition(
        pos => resolve([pos.coords.latitude, pos.coords.longitude]),
        reject, { enableHighAccuracy: true, timeout: 10000 });
    });
  }
  $('#locateBtn').addEventListener('click', async () => {
    try {
      const p = await locate();
      if (meMarker) meMarker.remove();
      meMarker = L.circleMarker(p, { radius: 8, color: '#fff', weight: 3, fillColor: '#1565c0', fillOpacity: 1 }).addTo(map);
      map.setView(p, 15);
    } catch (_) { toast(t('geoError')); }
  });

  // ---------- Route planner ----------
  const ends = { from: null, to: null };
  let mode = 'car';
  let picking = null;

  function setEnd(which, latlng, label) {
    ends[which] = latlng;
    if (label !== undefined) $(`#${which}Input`).value = label;
    drawEnds();
  }

  function drawEnds() {
    endpointsLayer.clearLayers();
    for (const which of ['from', 'to']) {
      if (!ends[which]) continue;
      const m = L.marker(ends[which], {
        draggable: true,
        icon: L.divIcon({ className: '', iconSize: [22, 22], iconAnchor: [11, 11],
          html: `<div class="end-pin ${which}">${which === 'from' ? 'A' : 'B'}</div>` }),
      }).addTo(endpointsLayer);
      m.on('dragend', () => {
        const ll = m.getLatLng();
        setEnd(which, [ll.lat, ll.lng], `${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}`);
        if (ends.from && ends.to) planRoute();
      });
    }
  }

  ['from', 'to'].forEach(which => {
    const input = $(`#${which}Input`);
    attachAutocomplete(input, $(`.suggestions[data-for="${which}Input"]`), r => {
      setEnd(which, r.latlng);
      map.setView(r.latlng, Math.max(map.getZoom(), 14));
    });
    input.addEventListener('input', () => { ends[which] = null; drawEnds(); });
  });

  function startPick(which) {
    picking = which;
    const b = $('#pickBanner');
    b.textContent = t(which === 'from' ? 'pickFrom' : 'pickTo');
    b.hidden = false;
    if (window.innerWidth <= 720) setSheet('collapsed');
  }
  function cancelPick() { picking = null; $('#pickBanner').hidden = true; }
  $('#pickBanner').addEventListener('click', cancelPick);
  $$('[data-pick]').forEach(b => b.addEventListener('click', () => startPick(b.dataset.pick)));

  $('#fromGps').addEventListener('click', async () => {
    try { setEnd('from', await locate(), t('myPos')); map.setView(ends.from, 14); }
    catch (_) { toast(t('geoError')); }
  });
  $('#swapBtn').addEventListener('click', () => {
    const fv = $('#fromInput').value;
    $('#fromInput').value = $('#toInput').value;
    $('#toInput').value = fv;
    [ends.from, ends.to] = [ends.to, ends.from];
    drawEnds();
  });
  $$('#modeSel button').forEach(b => b.addEventListener('click', () => {
    $$('#modeSel button').forEach(x => x.classList.toggle('active', x === b));
    mode = b.dataset.mode;
  }));

  let lastPlan = null;
  async function planRoute() {
    if (!ends.from || !ends.to) return toast(t('needEnds'));
    const btn = $('#routeBtn');
    btn.disabled = true;
    btn.textContent = t('searching');
    routeLayer.clearLayers();
    // Events relevant to a trip starting now: anything active in the next 3 hours.
    const now = new Date();
    const relevant = DataStore.all().filter(e => TYPES[e.type]?.blocks && e.blocks !== false && overlaps(e, now, new Date(now.getTime() + 3 * 3600e3)))
      .map(e => ({ ...e, radius: e.radius ?? TYPES[e.type].radius }));
    try {
      lastPlan = await Routing.plan(ends.from, ends.to, mode, relevant);
      renderRoutes(0, true);
    } catch (err) {
      console.error(err);
      $('#routeResults').innerHTML = `<p class="notice">${t('routeError')}</p>`;
    } finally {
      btn.disabled = false;
      btn.textContent = t('findRoute');
    }
  }
  $('#routeBtn').addEventListener('click', planRoute);

  function fmtDur(s) {
    const m = Math.round(s / 60);
    return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
  }
  const fmtDist = m => m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;

  function renderRoutes(selected, fit) {
    if (!lastPlan) return;
    const { routes, clean } = lastPlan;
    routeLayer.clearLayers();
    // Draw unselected first so the selected route sits on top.
    const order = routes.map((r, i) => i).sort((a, b) => (a === selected) - (b === selected));
    for (const i of order) {
      const r = routes[i], sel = i === selected;
      const color = ROUTE_COLORS[i % ROUTE_COLORS.length];
      L.polyline(r.coords, { color: CASING, weight: sel ? 10 : 7, opacity: sel ? 1 : .6 }).addTo(routeLayer);
      const line = L.polyline(r.coords, { color, weight: sel ? 6 : 4, opacity: sel ? 1 : .5 }).addTo(routeLayer);
      line.on('click', () => renderRoutes(i, false));
      if (sel) {
        for (const c of r.conflicts) {
          L.circleMarker(c.at, { radius: 7, color: '#fff', weight: 2, fillColor: COLORS.demonstration, fillOpacity: 1 })
            .bindTooltip(esc(c.event.title)).addTo(routeLayer);
        }
        if (fit) map.fitBounds(line.getBounds().pad(0.15));
      }
    }

    const html = [`<p class="notice" style="border-left-color:${clean ? 'var(--safe)' : 'var(--demo)'}">${t('routeSummary', clean)}<br><small>${t('considered')}</small></p>`];
    routes.forEach((r, i) => {
      const label = i === 0 ? t('recommended') : r.kind === 'detour' ? t('detour') : t('alternative');
      const ok = r.conflicts.length === 0;
      html.push(`<div class="route-card ${i === selected ? 'selected' : ''}" data-i="${i}" style="border-left:6px solid ${ROUTE_COLORS[i % ROUTE_COLORS.length]}">
        <div class="row"><strong>${fmtDur(r.duration)}</strong><span>${fmtDist(r.distance)}</span></div>
        <div class="row"><span>${label}</span><span class="status ${ok ? 'ok' : 'bad'}">${ok ? '✓ ' + t('routeOk') : '⚠ ' + t('routeBad', r.conflicts.length)}</span></div>
        ${ok ? '' : `<ul>${r.conflicts.map(c => `<li>${esc(c.event.title)}</li>`).join('')}</ul>`}
      </div>`);
    });
    const box = $('#routeResults');
    box.innerHTML = html.join('');
    $$('.route-card', box).forEach(c => c.addEventListener('click', () => renderRoutes(+c.dataset.i, true)));
  }

  // ---------- Report ----------
  let reportType = 'demonstration';
  let reportPoints = [];

  function drawReportDraft() {
    reportLayer.clearLayers();
    const color = COLORS[reportType];
    reportPoints.forEach(p => L.circleMarker(p, { radius: 6, color, fillOpacity: 1 }).addTo(reportLayer));
    if (reportPoints.length > 1) L.polyline(reportPoints, { color, weight: 5, dashArray: '8 6' }).addTo(reportLayer);
    $('#reportPoints').textContent = reportPoints.length ? t('points', reportPoints.length) : t('pointsNone');
  }

  function syncReportType() {
    reportType = $('#reportType').value || 'demonstration';
    const timed = TYPES[reportType].timed;
    $('#reportDates').hidden = !timed;
    $$('#reportDates input').forEach(i => { i.required = timed; });
    drawReportDraft();
  }
  $('#reportType').addEventListener('change', syncReportType);
  $('#reportClear').addEventListener('click', () => { reportPoints = []; drawReportDraft(); });

  function toLocalInput(d) {
    const off = d.getTimezoneOffset() * 60000;
    return new Date(d - off).toISOString().slice(0, 16);
  }
  function resetReportForm() {
    const f = $('#reportForm');
    const keepType = $('#reportType').value;
    f.reset();
    if (keepType) $('#reportType').value = keepType;
    const s = new Date(); s.setMinutes(0, 0, 0);
    f.start.value = toLocalInput(s);
    f.end.value = toLocalInput(new Date(s.getTime() + 3 * 3600e3));
    reportPoints = [];
    syncReportType();
  }

  $('#reportForm').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    const T = TYPES[reportType];
    if (reportPoints.length < (T.line ? 2 : 1)) return toast(t('needPoints', reportType));
    const ev = {
      type: reportType,
      title: f.title.value.trim(),
      description: f.description.value.trim(),
      city: '',
      radius: T.radius,
    };
    if (T.timed) {
      const start = new Date(f.start.value), end = new Date(f.end.value);
      if (!(end > start)) return toast(t('badDates'));
      ev.start = start.toISOString();
      ev.end = end.toISOString();
    }
    if (T.line) ev.path = reportPoints;
    else {
      ev.point = reportPoints[0];
      if (reportType === 'demonstration' && reportPoints.length > 1) ev.path = reportPoints;
    }
    DataStore.addUserEvent(ev);
    resetReportForm();
    renderEvents();
    toast(t('saved'));
  });

  // ---------- Map clicks ----------
  map.on('click', e => {
    const ll = [e.latlng.lat, e.latlng.lng];
    if (picking) {
      const which = picking;
      cancelPick();
      setEnd(which, ll, `${ll[0].toFixed(5)}, ${ll[1].toFixed(5)}`);
      if (window.innerWidth <= 720) setSheet('');
      return;
    }
    if (activeTab === 'report') {
      reportPoints.push(ll);
      drawReportDraft();
    }
  });

  // ---------- Premium subscription ----------
  // Payments are handled by a PayPal subscription link set in js/config.js. No feature is
  // locked behind it yet: verifying who has paid needs user accounts and a server.
  const SUB = (window.APP_CONFIG && window.APP_CONFIG.subscription) || {};
  // Inside the App Store / Google Play apps, subscriptions must use the stores' own
  // payment systems, so the web payment link is hidden there.
  const isNativeApp = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  if (isNativeApp) $('#premiumBtn').hidden = true;
  function refreshPremium() {
    $('#premiumPrice').textContent = SUB.price || '3 €';
    const btn = $('#subscribeBtn');
    btn.disabled = !SUB.paymentLink;
    btn.textContent = t(SUB.paymentLink ? 'subscribe' : 'subscribeSoon');
    const manage = $('#manageLink');
    manage.hidden = !SUB.manageLink;
    if (SUB.manageLink) manage.href = SUB.manageLink;
  }
  $('#premiumBtn').addEventListener('click', () => { refreshPremium(); $('#premiumDialog').showModal(); });
  $('#premiumClose').addEventListener('click', () => $('#premiumDialog').close());
  $('#premiumDialog').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });
  $('#subscribeBtn').addEventListener('click', () => { if (SUB.paymentLink) window.location.href = SUB.paymentLink; });
  // PayPal can send people back to "...?subscribed=1" after paying.
  if (new URLSearchParams(location.search).has('subscribed')) {
    setTimeout(() => toast(t('thanks')), 600);
    history.replaceState(null, '', location.pathname);
  }

  // ---------- Language ----------
  function refreshLangButton() { $('#langBtn').textContent = I18N.lang === 'es' ? 'EN' : 'ES'; }
  $('#langBtn').addEventListener('click', () => {
    I18N.setLang(I18N.lang === 'es' ? 'en' : 'es');
    refreshLangButton();
    labelBasemaps();
    refreshPremium();
    buildTypeControls();
    renderEvents();
    if (activeTab === 'report') drawReportDraft();
    if (lastPlan) renderRoutes(Math.max(0, $$('.route-card').findIndex(c => c.classList.contains('selected'))), false);
  });

  // ---------- Boot ----------
  (async () => {
    I18N.apply();
    refreshLangButton();
    buildTypeControls();
    resetReportForm();
    await DataStore.init();
    renderEvents();
    // Keep "live" status fresh.
    let popupOpen = false;
    map.on('popupopen', () => { popupOpen = true; });
    map.on('popupclose', () => { popupOpen = false; });
    setInterval(() => { if (!popupOpen) renderEvents(); }, 60e3);
    // Pick up fresh live data every 5 minutes.
    setInterval(async () => { await DataStore.init(); if (!popupOpen) renderEvents(); }, 5 * 60e3);
  })();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
