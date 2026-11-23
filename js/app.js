(() => {
  const { t } = I18N;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const COLORS = { demonstration: '#c62828', closure: '#ef6c00' };
  const ROUTE_COLORS = ['#1565c0', '#6a1b9a', '#00838f', '#5d4037'];

  // ---------- Map ----------
  const map = L.map('map', { zoomControl: false }).fitBounds([[36.0, -9.3], [43.8, 3.3]]);
  L.control.zoom({ position: 'topright' }).addTo(map);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Rutas: <a href="https://routing.openstreetmap.de/">FOSSGIS OSRM</a>',
  }).addTo(map);

  const eventsLayer = L.layerGroup().addTo(map);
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
    const s = new Date(ev.start), e = new Date(ev.end);
    const locale = I18N.lang === 'es' ? 'es-ES' : 'en-GB';
    const dFmt = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' });
    const tFmt = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' });
    const sameDay = s.toDateString() === e.toDateString();
    return sameDay
      ? `${dFmt.format(s)} · ${tFmt.format(s)}–${tFmt.format(e)}`
      : `${dFmt.format(s)} ${tFmt.format(s)} – ${dFmt.format(e)} ${tFmt.format(e)}`;
  }

  const isLive = (ev, now = Date.now()) => new Date(ev.start) <= now && now <= new Date(ev.end);
  const overlaps = (ev, a, b) => new Date(ev.start) <= b && new Date(ev.end) >= a;

  function inTimeWindow(ev, mode) {
    const now = new Date();
    if (mode === 'all') return true;
    if (mode === 'now') return isLive(ev, now);
    if (mode === 'today') {
      const a = new Date(now); a.setHours(0, 0, 0, 0);
      const b = new Date(now); b.setHours(23, 59, 59, 999);
      return overlaps(ev, a, b);
    }
    return overlaps(ev, now, new Date(now.getTime() + 7 * 864e5)); // week
  }

  function filteredEvents() {
    const types = $$('#typeFilters input:checked').map(i => i.value);
    const time = $('#timeFilter').value;
    return DataStore.all()
      .filter(e => types.includes(e.type) && inTimeWindow(e, time))
      .sort((a, b) => (isLive(b) - isLive(a)) || new Date(a.start) - new Date(b.start));
  }

  // ---------- Events rendering ----------
  function popupHtml(ev) {
    return `<h3>${esc(ev.title)}</h3>
      <div class="popup-meta">${esc(t(ev.type))} · ${esc(ev.city || '')}${isLive(ev) ? ` · <b style="color:${COLORS.demonstration}">${t('live')}</b>` : ''}</div>
      <p>${esc(fmtRange(ev))}</p>
      ${ev.description ? `<p>${esc(ev.description)}</p>` : ''}
      ${ev.source === 'user' ? `<button class="popup-del" data-del="${esc(ev.id)}">${t('del')}</button>` : ''}`;
  }

  function drawEvent(ev) {
    const group = L.featureGroup();
    const color = COLORS[ev.type];
    if (ev.path && ev.path.length > 1) {
      if (ev.type === 'closure') {
        L.polyline(ev.path, { color: '#fff', weight: 10, opacity: .9 }).addTo(group);
        L.polyline(ev.path, { color, weight: 6, dashArray: '10 8' }).addTo(group);
      } else {
        L.polyline(ev.path, { color, weight: 7, opacity: .35 }).addTo(group);
        L.polyline(ev.path, { color, weight: 3 }).addTo(group);
      }
    }
    if (ev.type === 'demonstration') {
      const p = ev.point || ev.path[0];
      if (!ev.path || ev.path.length < 2) {
        L.circle(p, { radius: ev.radius || 100, color, weight: 1, fillOpacity: .12 }).addTo(group);
      }
      L.marker(p, {
        icon: L.divIcon({
          className: '', iconSize: [26, 26], iconAnchor: [13, 13],
          html: `<div class="demo-pin ${isLive(ev) ? 'live' : ''}">✊</div>`,
        }),
        keyboard: true, title: ev.title,
      }).addTo(group);
    }
    group.bindPopup(popupHtml(ev));
    group.addTo(eventsLayer);
    eventLayers.set(ev.id, group);
  }

  function renderEvents() {
    eventsLayer.clearLayers();
    eventLayers.clear();
    const list = filteredEvents();
    list.forEach(drawEvent);

    $('#eventCount').textContent = t('eventCount', list.length);
    const ul = $('#eventList');
    ul.innerHTML = list.length ? '' : `<li class="hint">${t('noEvents')}</li>`;
    for (const ev of list) {
      const li = document.createElement('li');
      li.className = `event-item ${ev.type}`;
      li.tabIndex = 0;
      li.innerHTML = `<span class="dot"></span><div>
        <h4>${esc(ev.title)}${isLive(ev) ? `<span class="badge live">${t('live')}</span>` : ''}${ev.source === 'user' ? `<span class="badge user">${t('userReport')}</span>` : ''}</h4>
        <div class="meta">${esc(ev.city || t(ev.type))} · ${esc(fmtRange(ev))}</div></div>`;
      const focus = () => focusEvent(ev.id);
      li.addEventListener('click', focus);
      li.addEventListener('keydown', e => { if (e.key === 'Enter') focus(); });
      ul.appendChild(li);
    }
  }

  function focusEvent(id) {
    const layer = eventLayers.get(id);
    if (!layer) return;
    map.fitBounds(layer.getBounds().pad(0.6), { maxZoom: 16 });
    layer.openPopup();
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
    const url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=es&limit=6&accept-language=' +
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
    const relevant = DataStore.all().filter(e => overlaps(e, now, new Date(now.getTime() + 3 * 3600e3)));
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
      L.polyline(r.coords, { color: '#fff', weight: sel ? 9 : 6, opacity: sel ? 1 : .6 }).addTo(routeLayer);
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

  $$('#reportType button').forEach(b => b.addEventListener('click', () => {
    $$('#reportType button').forEach(x => x.classList.toggle('active', x === b));
    reportType = b.dataset.type;
    drawReportDraft();
  }));
  $('#reportClear').addEventListener('click', () => { reportPoints = []; drawReportDraft(); });

  function toLocalInput(d) {
    const off = d.getTimezoneOffset() * 60000;
    return new Date(d - off).toISOString().slice(0, 16);
  }
  function resetReportForm() {
    const f = $('#reportForm');
    f.reset();
    const s = new Date(); s.setMinutes(0, 0, 0);
    f.start.value = toLocalInput(s);
    f.end.value = toLocalInput(new Date(s.getTime() + 3 * 3600e3));
    reportPoints = [];
    drawReportDraft();
  }

  $('#reportForm').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    const need = reportType === 'closure' ? 2 : 1;
    if (reportPoints.length < need) return toast(t('needPoints', reportType));
    const start = new Date(f.start.value), end = new Date(f.end.value);
    if (!(end > start)) return toast(t('badDates'));
    const ev = {
      type: reportType,
      title: f.title.value.trim(),
      description: f.description.value.trim(),
      city: '',
      start: start.toISOString(), end: end.toISOString(),
      radius: reportType === 'closure' ? 30 : 120,
    };
    if (reportType === 'closure') ev.path = reportPoints;
    else { ev.point = reportPoints[0]; if (reportPoints.length > 1) ev.path = reportPoints; }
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

  // ---------- Language ----------
  function refreshLangButton() { $('#langBtn').textContent = I18N.lang === 'es' ? 'EN' : 'ES'; }
  $('#langBtn').addEventListener('click', () => {
    I18N.setLang(I18N.lang === 'es' ? 'en' : 'es');
    refreshLangButton();
    renderEvents();
    if (activeTab === 'report') drawReportDraft();
    if (lastPlan) renderRoutes(Math.max(0, $$('.route-card').findIndex(c => c.classList.contains('selected'))), false);
  });

  // ---------- Boot ----------
  (async () => {
    I18N.apply();
    refreshLangButton();
    resetReportForm();
    await DataStore.init();
    renderEvents();
    // Keep "live" status fresh.
    let popupOpen = false;
    map.on('popupopen', () => { popupOpen = true; });
    map.on('popupclose', () => { popupOpen = false; });
    setInterval(() => { if (!popupOpen) renderEvents(); }, 60e3);
  })();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
