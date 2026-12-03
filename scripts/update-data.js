#!/usr/bin/env node
/*
 * Builds data/events.json from official live sources:
 *   Spain
 *   - DGT (Dirección General de Tráfico) road incidents, DATEX II feed
 *   - AEMET weather warnings, via the MeteoAlarm feed for Spain
 *   Europe
 *   - National weather warnings for ~37 countries via MeteoAlarm, grouped per country
 *   United States
 *   - National Weather Service alerts of Severe or Extreme severity
 *   Worldwide
 *   - USGS earthquakes (magnitude 4.5+, last 3 days)
 *   - GDACS disaster alerts: floods, wildfires, tropical cyclones, volcanoes
 *   - NASA EONET: severe storms, volcanoes and other natural events
 *
 * Run with:  node scripts/update-data.js
 * The GitHub Actions workflow in .github/workflows/update-data.yml runs it on a schedule.
 * No dependencies: needs Node 18+ (built-in fetch).
 */
const fs = require('fs');
const path = require('path');

const DGT_URL = 'https://nap.dgt.es/datex2/v3/dgt/SituationPublication/datex2_v37.xml';
const METEO_URL = 'https://feeds.meteoalarm.org/feeds/meteoalarm-legacy-atom-spain';
const METEO_EU = slug => `https://feeds.meteoalarm.org/feeds/meteoalarm-legacy-atom-${slug}`;
const NWS_URL = 'https://api.weather.gov/alerts/active?status=actual&severity=Extreme,Severe';
const USGS_URL = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson';
const GDACS_URL = 'https://www.gdacs.org/xml/rss.xml';
const EONET_URL = 'https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=10';
const OUT = path.join(__dirname, '..', 'data', 'events.json');
const UA = 'MapaCivico-data-updater/1.0';

// ---------- helpers ----------
async function get(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: '*/*' }, redirect: 'follow', signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return res.text();
}
const unescape = s => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
// First value of <prefix:name>…</prefix:name> inside an XML fragment.
function tag(xml, name) {
  const m = xml.match(new RegExp(`<(?:[a-z0-9]+:)?${name}>([^<]*)<`));
  return m ? unescape(m[1].trim()) : null;
}
const round = n => Math.round(n * 1e5) / 1e5;

// ---------- DGT road incidents ----------
// What each DATEX value means, in Spanish and English.
const CAUSE = {
  roadworks: ['obras', 'roadworks'],
  accident: ['accidente', 'accident'],
  vehicleStuck: ['vehículo averiado u obstáculo', 'broken-down vehicle'],
  vehicleOnFire: ['vehículo incendiado', 'vehicle on fire'],
  vehicleCarryingHazardousMaterials: ['vehículo con mercancías peligrosas', 'vehicle carrying hazardous goods'],
  objectOnTheRoad: ['obstáculo en la calzada', 'object on the road'],
  rockfalls: ['desprendimientos', 'rockfall'],
  flooding: ['inundación', 'flooding'],
  landslips: ['corrimiento de tierras', 'landslide'],
  avalanches: ['alud', 'avalanche'],
  fallenTrees: ['árboles caídos', 'fallen trees'],
  forestFire: ['incendio forestal', 'forest fire'],
  grassFire: ['incendio', 'fire'],
  seriousFire: ['incendio', 'fire'],
  smokeOrFumes: ['humo', 'smoke'],
  stormDamage: ['daños por temporal', 'storm damage'],
  fog: ['niebla', 'fog'],
  frost: ['hielo', 'ice'],
  snowfall: ['nieve', 'snow'],
  heavyRain: ['lluvia intensa', 'heavy rain'],
  strongWinds: ['viento fuerte', 'strong wind'],
  damagedRoadSurface: ['firme en mal estado', 'damaged road surface'],
};
const NATURAL = new Set(['rockfalls', 'flooding', 'landslips', 'avalanches', 'fallenTrees', 'forestFire', 'grassFire', 'seriousFire', 'stormDamage']);
const CLOSED = new Set(['roadClosed', 'carriagewayClosures']);

function detailedCause(rec) {
  const m = rec.match(/<sit:detailedCauseType>\s*<sit:[A-Za-z]+>([^<]+)</);
  if (m) return m[1];
  // Records without a <cause> block describe themselves directly.
  for (const t of ['environmentalObstructionType', 'poorEnvironmentType', 'accidentType', 'vehicleObstructionType', 'obstructionType', 'infrastructureDamageType']) {
    const v = tag(rec, t);
    if (v) return v;
  }
  return tag(rec, 'causeType');
}

function parseDgt(xml, now) {
  const events = [];
  const records = xml.match(/<sit:situationRecord [\s\S]*?<\/sit:situationRecord>/g) || [];
  for (const rec of records) {
    const id = (rec.match(/<sit:situationRecord [^>]*\bid="([^"]+)"/) || [])[1];
    if (!id || tag(rec, 'validityStatus') !== 'active') continue;

    const mgmt = tag(rec, 'roadOrCarriagewayOrLaneManagementType');
    const cause = detailedCause(rec);
    const closed = CLOSED.has(mgmt);
    const natural = NATURAL.has(cause);
    // Keep full closures, natural hazards and unexpected incidents. Routine roadworks
    // that only narrow or close a lane are skipped: there are hundreds and they rarely block travel.
    if (!closed && !natural && (cause === 'roadworks' || !CAUSE[cause])) continue;

    const pts = [...rec.matchAll(/<loc:latitude>([-\d.]+)<\/loc:latitude>\s*<loc:longitude>([-\d.]+)<\/loc:longitude>/g)]
      .map(m => [round(+m[1]), round(+m[2])])
      .filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1]));
    if (!pts.length) continue;

    const road = tag(rec, 'roadName') || '';
    const town = tag(rec, 'municipality') || '';
    const province = tag(rec, 'province') || '';
    const km = tag(rec, 'kilometerPoint');
    const place = [town, province && province !== town ? province : ''].filter(Boolean).join(', ');
    const [causeEs, causeEn] = CAUSE[cause] || ['incidencia', 'incident'];

    const type = natural ? 'disaster' : closed ? 'closure' : 'warning';
    const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
    const where = [road, place && `(${place})`].filter(Boolean).join(' ');
    const title = closed
      ? `Carretera cortada: ${where}`.trim()
      : `${cap(causeEs)}: ${where}`.trim();
    const title_en = closed
      ? `Road closed: ${where}`.trim()
      : `${cap(causeEn)}: ${where}`.trim();
    const bits = (lang) => [
      closed ? (lang === 'es' ? `Motivo: ${causeEs}.` : `Cause: ${causeEn}.`) : '',
      mgmt === 'carriagewayClosures' ? (lang === 'es' ? 'Calzada cortada en un sentido.' : 'One carriageway closed.') : '',
      mgmt === 'roadClosed' ? (lang === 'es' ? 'Corte total.' : 'Fully closed.') : '',
      km ? `Km ${km}.` : '',
      lang === 'es' ? 'Fuente: DGT.' : 'Source: DGT.',
    ].filter(Boolean).join(' ');

    const start = tag(rec, 'overallStartTime');
    const end = tag(rec, 'overallEndTime');
    const ev = {
      id: 'dgt-' + id, type, source: 'dgt',
      title, title_en, description: bits('es'), description_en: bits('en'),
      city: place || road,
      start: new Date(start || now).toISOString(),
      // Open-ended incidents are assumed active until the next refresh says otherwise.
      end: end ? new Date(end).toISOString() : new Date(now + 6 * 3600e3).toISOString(),
      radius: type === 'disaster' ? 300 : type === 'closure' ? 30 : 150,
    };
    if (new Date(ev.end) < now) continue;
    const distinct = pts.filter((p, i) => i === 0 || p[0] !== pts[0][0] || p[1] !== pts[0][1]);
    // The feed only gives the two ends of a stretch. For long non-closure stretches a
    // straight line across the map would be misleading, so those are shown as a pin.
    const km2 = distinct.length > 1 ? Math.hypot((distinct[0][0] - distinct[1][0]) * 111, (distinct[0][1] - distinct[1][1]) * 85) : 0;
    if (distinct.length > 1 && (type === 'closure' || km2 <= 3)) {
      // DATEX lists "to" before "from": reverse so the line runs from -> to.
      ev.path = distinct.slice(0, 2).reverse();
      if (type !== 'closure') ev.point = ev.path[0];
    } else {
      ev.point = pts[pts.length - 1];
      if (type === 'closure') ev.path = [pts[0], [round(pts[0][0] + 0.0004), round(pts[0][1] + 0.0004)]];
    }
    events.push(ev);
  }
  return events;
}

// ---------- AEMET weather warnings (MeteoAlarm) ----------
// Province code (INE) -> [name, lat, lng]. Warnings are grouped and pinned per province.
const PROVINCES = {
  '01': ['Álava', 42.85, -2.67], '02': ['Albacete', 38.99, -1.86], '03': ['Alicante', 38.35, -0.49], '04': ['Almería', 36.84, -2.46],
  '05': ['Ávila', 40.66, -4.70], '06': ['Badajoz', 38.88, -6.97], '07': ['Illes Balears', 39.57, 2.65], '08': ['Barcelona', 41.39, 2.17],
  '09': ['Burgos', 42.34, -3.70], '10': ['Cáceres', 39.48, -6.37], '11': ['Cádiz', 36.53, -6.29], '12': ['Castellón', 39.99, -0.04],
  '13': ['Ciudad Real', 38.99, -3.93], '14': ['Córdoba', 37.88, -4.78], '15': ['A Coruña', 43.36, -8.41], '16': ['Cuenca', 40.07, -2.14],
  '17': ['Girona', 41.98, 2.82], '18': ['Granada', 37.18, -3.60], '19': ['Guadalajara', 40.63, -3.17], '20': ['Gipuzkoa', 43.32, -1.98],
  '21': ['Huelva', 37.26, -6.95], '22': ['Huesca', 42.14, -0.41], '23': ['Jaén', 37.77, -3.79], '24': ['León', 42.60, -5.57],
  '25': ['Lleida', 41.62, 0.62], '26': ['La Rioja', 42.47, -2.45], '27': ['Lugo', 43.01, -7.56], '28': ['Madrid', 40.42, -3.70],
  '29': ['Málaga', 36.72, -4.42], '30': ['Murcia', 37.99, -1.13], '31': ['Navarra', 42.82, -1.64], '32': ['Ourense', 42.34, -7.86],
  '33': ['Asturias', 43.36, -5.85], '34': ['Palencia', 42.01, -4.53], '35': ['Las Palmas', 28.12, -15.43], '36': ['Pontevedra', 42.43, -8.64],
  '37': ['Salamanca', 40.97, -5.66], '38': ['Santa Cruz de Tenerife', 28.47, -16.25], '39': ['Cantabria', 43.46, -3.81], '40': ['Segovia', 40.95, -4.12],
  '41': ['Sevilla', 37.39, -5.99], '42': ['Soria', 41.76, -2.47], '43': ['Tarragona', 41.12, 1.25], '44': ['Teruel', 40.34, -1.11],
  '45': ['Toledo', 39.86, -4.02], '46': ['Valencia', 39.47, -0.38], '47': ['Valladolid', 41.65, -4.72], '48': ['Bizkaia', 43.26, -2.93],
  '49': ['Zamora', 41.50, -5.75], '50': ['Zaragoza', 41.65, -0.89], '51': ['Ceuta', 35.89, -5.32], '52': ['Melilla', 35.29, -2.94],
};
const LEVEL = { Yellow: ['amarillo', 'Yellow', 1], Orange: ['naranja', 'Orange', 2], Red: ['rojo', 'Red', 3] };
const PHENOMENON = [
  [/rain.?flood/i, 'lluvias e inundaciones', 'rain and flooding'], [/flood/i, 'inundaciones', 'flooding'], [/rain/i, 'lluvias', 'rain'],
  [/wind/i, 'viento', 'wind'], [/snow|ice/i, 'nieve o hielo', 'snow or ice'], [/thunder/i, 'tormentas', 'thunderstorms'],
  [/fog/i, 'niebla', 'fog'], [/high.?temp|heat/i, 'temperaturas altas', 'high temperatures'],
  [/low.?temp|cold/i, 'temperaturas bajas', 'low temperatures'], [/coast/i, 'fenómenos costeros', 'coastal event'],
  [/forest|fire/i, 'riesgo de incendios', 'fire risk'], [/avalanche/i, 'aludes', 'avalanches'],
];

function parseMeteo(xml, now) {
  const groups = new Map();
  for (const entry of xml.match(/<entry>[\s\S]*?<\/entry>/g) || []) {
    if (tag(entry, 'status') !== 'Actual' || tag(entry, 'message_type') === 'Cancel') continue;
    const title = tag(entry, 'title') || '';
    const level = LEVEL[(title.match(/^(Yellow|Orange|Red)\b/) || [])[1]];
    // AEMET identifiers end "...ES.<timestamp>.<CCPPZZ>…": PP is the province code.
    const prov = ((tag(entry, 'identifier') || '').match(/ES\.\d{12}\.\d{2}(\d{2})\d{2}/) || [])[1];
    const expires = new Date(tag(entry, 'expires') || 0).getTime();
    if (!level || !PROVINCES[prov] || !(expires > now)) continue;
    const ph = PHENOMENON.find(p => p[0].test(title)) || [null, 'fenómenos adversos', 'severe weather'];
    const key = `${prov}-${level[1]}-${ph[2]}`;
    const g = groups.get(key) || { prov, level, ph, zones: new Set(), start: Infinity, end: 0 };
    g.zones.add(tag(entry, 'areaDesc') || '');
    g.start = Math.min(g.start, new Date(tag(entry, 'onset') || tag(entry, 'effective') || now).getTime());
    g.end = Math.max(g.end, expires);
    groups.set(key, g);
  }
  // Several warnings in one province are spread around its centre so the pins don't stack.
  const perProvince = {};
  return [...groups.entries()].map(([key, g]) => {
    const [name, lat, lng] = PROVINCES[g.prov];
    const n = perProvince[g.prov] = (perProvince[g.prov] || 0) + 1;
    const angle = (n - 1) * 2.1, off = n === 1 ? 0 : 0.18;
    const zones = [...g.zones].filter(Boolean).join('; ');
    return {
      id: 'aemet-' + key.replace(/\s+/g, '-'),
      type: g.level[2] === 3 ? 'disaster' : 'warning', source: 'aemet',
      title: `Aviso ${g.level[0]} por ${g.ph[1]}: ${name}`,
      title_en: `${g.level[1]} warning for ${g.ph[2]}: ${name}`,
      description: `Zonas: ${zones}. Fuente: AEMET (MeteoAlarm).`,
      description_en: `Areas: ${zones}. Source: AEMET (MeteoAlarm).`,
      city: name,
      start: new Date(g.start).toISOString(), end: new Date(g.end).toISOString(),
      point: [round(lat + Math.sin(angle) * off), round(lng + Math.cos(angle) * off)],
      radius: 20000,
    };
  });
}

// ---------- Europe: national weather warnings (MeteoAlarm) ----------
// The feeds name warning areas but give no coordinates, so warnings are grouped per
// country and phenomenon and pinned near the country's centre. [slug, ES name, EN name, lat, lng]
const EUROPE = [
  ['austria', 'Austria', 'Austria', 47.6, 14.1], ['belgium', 'Bélgica', 'Belgium', 50.6, 4.6],
  ['bosnia-herzegovina', 'Bosnia y Herzegovina', 'Bosnia and Herzegovina', 44.2, 17.8], ['bulgaria', 'Bulgaria', 'Bulgaria', 42.7, 25.3],
  ['croatia', 'Croacia', 'Croatia', 45.2, 15.5], ['cyprus', 'Chipre', 'Cyprus', 35.0, 33.2], ['czechia', 'Chequia', 'Czechia', 49.8, 15.5],
  ['denmark', 'Dinamarca', 'Denmark', 56.0, 9.5], ['estonia', 'Estonia', 'Estonia', 58.7, 25.5], ['finland', 'Finlandia', 'Finland', 62.5, 26.0],
  ['france', 'Francia', 'France', 46.6, 2.4], ['germany', 'Alemania', 'Germany', 51.1, 10.4], ['greece', 'Grecia', 'Greece', 39.3, 22.3],
  ['hungary', 'Hungría', 'Hungary', 47.2, 19.4], ['iceland', 'Islandia', 'Iceland', 64.9, -18.6], ['ireland', 'Irlanda', 'Ireland', 53.3, -8.0],
  ['israel', 'Israel', 'Israel', 31.4, 35.0], ['italy', 'Italia', 'Italy', 42.8, 12.6], ['latvia', 'Letonia', 'Latvia', 56.9, 24.9],
  ['lithuania', 'Lituania', 'Lithuania', 55.3, 23.9], ['luxembourg', 'Luxemburgo', 'Luxembourg', 49.8, 6.1], ['malta', 'Malta', 'Malta', 35.9, 14.4],
  ['moldova', 'Moldavia', 'Moldova', 47.2, 28.5], ['montenegro', 'Montenegro', 'Montenegro', 42.8, 19.2],
  ['netherlands', 'Países Bajos', 'Netherlands', 52.2, 5.5], ['republic-of-north-macedonia', 'Macedonia del Norte', 'North Macedonia', 41.6, 21.7],
  ['norway', 'Noruega', 'Norway', 61.5, 9.0], ['poland', 'Polonia', 'Poland', 52.1, 19.4], ['portugal', 'Portugal', 'Portugal', 39.6, -8.0],
  ['romania', 'Rumanía', 'Romania', 45.9, 25.0], ['serbia', 'Serbia', 'Serbia', 44.0, 20.9], ['slovakia', 'Eslovaquia', 'Slovakia', 48.7, 19.5],
  ['slovenia', 'Eslovenia', 'Slovenia', 46.1, 14.8], ['sweden', 'Suecia', 'Sweden', 61.0, 15.0], ['switzerland', 'Suiza', 'Switzerland', 46.8, 8.2],
  ['united-kingdom', 'Reino Unido', 'United Kingdom', 53.5, -1.8], ['ukraine', 'Ucrania', 'Ukraine', 49.0, 31.4],
];

function parseMeteoCountry(xml, now, [slug, nameEs, nameEn, lat, lng]) {
  const groups = new Map();
  const located = [];
  const seen = new Set();
  for (const entry of xml.match(/<entry>[\s\S]*?<\/entry>/g) || []) {
    if (tag(entry, 'status') !== 'Actual' || tag(entry, 'message_type') === 'Cancel') continue;
    const title = tag(entry, 'title') || '';
    const level = LEVEL[(title.match(/^(Yellow|Orange|Red)\b/) || [])[1]];
    const expires = new Date(tag(entry, 'expires') || 0).getTime();
    if (!level || !(expires > now)) continue;
    const ph = PHENOMENON.find(p => p[0].test(title)) || [null, 'fenómenos adversos', 'severe weather'];
    const key = `${level[1]}-${ph[2]}`;
    // Some countries (the UK, Sweden…) include each area's outline: those get their own pin in the right place.
    const outline = (entry.match(/<cap:polygon>([^<]+)</) || [])[1];
    if (outline && located.length < 80) {
      const pts = outline.trim().split(/\s+/).map(c => c.split(',').map(Number)).filter(c => Number.isFinite(c[0]) && Number.isFinite(c[1]));
      const area = tag(entry, 'areaDesc') || nameEn;
      const id = `meteo-${slug}-${key}-${area}`.replace(/[^A-Za-z0-9]+/g, '-').slice(0, 90);
      if (pts.length && !seen.has(id)) {
        seen.add(id);
        const spanKm = Math.max(...pts.map(c => c[0])) - Math.min(...pts.map(c => c[0]));
        located.push({
          id, type: level[2] === 3 ? 'disaster' : 'warning', source: 'meteoalarm', blocks: false,
          title: `Aviso ${level[0]} por ${ph[1]}: ${area}`, title_en: `${level[1]} warning for ${ph[2]}: ${area}`,
          description: `${nameEs}. Fuente: servicio meteorológico nacional (MeteoAlarm).`,
          description_en: `${nameEn}. Source: national weather service (MeteoAlarm).`,
          city: nameEs,
          start: new Date(Math.min(new Date(tag(entry, 'onset') || tag(entry, 'effective') || now).getTime(), now)).toISOString(),
          end: new Date(expires).toISOString(),
          point: [round(pts.reduce((t, c) => t + c[0], 0) / pts.length), round(pts.reduce((t, c) => t + c[1], 0) / pts.length)],
          radius: Math.round(Math.max(2000, Math.min(60000, spanKm * 111000 / 2))),
        });
      }
      if (pts.length) continue;
    }
    const g = groups.get(key) || { level, ph, areas: new Set(), start: Infinity, end: 0 };
    g.areas.add(tag(entry, 'areaDesc') || '');
    g.start = Math.min(g.start, new Date(tag(entry, 'onset') || tag(entry, 'effective') || now).getTime());
    g.end = Math.max(g.end, expires);
    groups.set(key, g);
  }
  // Most severe first, so the main pin sits on the country's centre and the rest ring around it.
  const sorted = [...groups.entries()].sort((a, b) => b[1].level[2] - a[1].level[2]);
  return located.concat(sorted.map(([key, g], i) => {
    const areas = [...g.areas].filter(Boolean);
    const shown = areas.slice(0, 6).join('; ');
    const more = areas.length - 6;
    const angle = i * 1.3, off = i === 0 ? 0 : 0.5 + 0.12 * i;
    return {
      id: `meteo-${slug}-${key.replace(/\s+/g, '-')}`,
      type: g.level[2] === 3 ? 'disaster' : 'warning', source: 'meteoalarm', blocks: false,
      title: `Aviso ${g.level[0]} por ${g.ph[1]}: ${nameEs}`,
      title_en: `${g.level[1]} warning for ${g.ph[2]}: ${nameEn}`,
      description: `${areas.length} zona${areas.length === 1 ? '' : 's'}: ${shown}${more > 0 ? ` y ${more} más` : ''}. Fuente: servicio meteorológico nacional (MeteoAlarm).`,
      description_en: `${areas.length} area${areas.length === 1 ? '' : 's'}: ${shown}${more > 0 ? ` and ${more} more` : ''}. Source: national weather service (MeteoAlarm).`,
      city: nameEs,
      start: new Date(Math.min(g.start, now)).toISOString(), end: new Date(g.end).toISOString(),
      point: [round(lat + Math.sin(angle) * off), round(lng + Math.cos(angle) * off * 1.5)],
      radius: 60000,
    };
  }));
}

async function fetchEurope(now) {
  const events = [];
  let ok = 0;
  for (const country of EUROPE) {
    try {
      events.push(...parseMeteoCountry(await get(METEO_EU(country[0])), now, country));
      ok++;
    } catch (err) {
      console.error(`  ${country[2]}: ${err.message}`);
    }
  }
  if (!ok) throw new Error('no European feed could be read');
  console.log(`  (${ok} of ${EUROPE.length} countries read)`);
  return events;
}

// ---------- United States: National Weather Service alerts ----------
const US_STATES = {
  AL: [32.8, -86.8], AK: [64.0, -152.0], AZ: [34.2, -111.7], AR: [34.9, -92.4], CA: [37.2, -119.4], CO: [39.0, -105.5], CT: [41.6, -72.7],
  DE: [39.0, -75.5], DC: [38.9, -77.0], FL: [28.6, -82.4], GA: [32.7, -83.4], HI: [20.3, -156.4], ID: [44.4, -114.6], IL: [40.0, -89.2],
  IN: [39.9, -86.3], IA: [42.1, -93.5], KS: [38.5, -98.4], KY: [37.5, -85.3], LA: [31.1, -92.0], ME: [45.4, -69.2], MD: [39.0, -76.8],
  MA: [42.3, -71.8], MI: [44.3, -85.4], MN: [46.3, -94.3], MS: [32.7, -89.7], MO: [38.4, -92.5], MT: [47.0, -109.6], NE: [41.5, -99.8],
  NV: [39.3, -116.6], NH: [43.7, -71.6], NJ: [40.2, -74.7], NM: [34.4, -106.1], NY: [42.9, -75.5], NC: [35.6, -79.4], ND: [47.5, -100.5],
  OH: [40.3, -82.8], OK: [35.6, -97.5], OR: [43.9, -120.6], PA: [40.9, -77.8], RI: [41.7, -71.6], SC: [33.9, -80.9], SD: [44.4, -100.2],
  TN: [35.9, -86.4], TX: [31.5, -99.3], UT: [39.3, -111.7], VT: [44.1, -72.7], VA: [37.5, -78.9], WA: [47.4, -120.5], WV: [38.6, -80.6],
  WI: [44.6, -89.9], WY: [43.0, -107.5], PR: [18.2, -66.4],
};
const NWS_ES = [
  [/flash flood/i, 'inundación repentina'], [/flood/i, 'inundación'], [/tornado/i, 'tornado'], [/hurricane/i, 'huracán'],
  [/tropical storm/i, 'tormenta tropical'], [/blizzard/i, 'ventisca'], [/ice storm/i, 'tormenta de hielo'],
  [/winter storm/i, 'tormenta invernal'], [/thunderstorm/i, 'tormenta severa'], [/wind/i, 'viento fuerte'],
  [/red flag|fire/i, 'riesgo de incendio'], [/heat/i, 'calor extremo'], [/cold|freez|chill/i, 'frío extremo'],
  [/tsunami/i, 'tsunami'], [/storm surge/i, 'marejada ciclónica'], [/dust/i, 'tormenta de polvo'], [/snow/i, 'nieve'],
];

function ringCentre(geometry) {
  const ring = geometry.type === 'Polygon' ? geometry.coordinates[0] : geometry.type === 'MultiPolygon' ? geometry.coordinates[0][0] : null;
  if (!ring || !ring.length) return null;
  const lat = ring.reduce((s, p) => s + p[1], 0) / ring.length, lng = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  return [round(lat), round(lng)];
}

function parseNws(text, now) {
  const events = [];
  const perState = {};
  for (const f of JSON.parse(text).features || []) {
    const p = f.properties;
    const end = new Date(p.ends || p.expires || 0).getTime();
    if (!(end > now)) continue;
    const state = ((p.geocode && p.geocode.UGC) || []).map(u => u.slice(0, 2)).find(s => US_STATES[s]);
    let point = f.geometry ? ringCentre(f.geometry) : null;
    if (!point) {
      if (!state) continue; // marine zones with no outline are skipped
      const n = perState[state] = (perState[state] || 0) + 1;
      const angle = (n - 1) * 1.9, off = n === 1 ? 0 : 0.35 + 0.08 * n;
      point = [round(US_STATES[state][0] + Math.sin(angle) * off), round(US_STATES[state][1] + Math.cos(angle) * off * 1.3)];
    }
    const es = (NWS_ES.find(e => e[0].test(p.event)) || [])[1];
    const areas = (p.areaDesc || '').split(';').map(s => s.trim()).filter(Boolean);
    const where = areas.slice(0, 2).join('; ') + (areas.length > 2 ? '…' : '');
    events.push({
      id: 'nws-' + String(p.id || f.id).split('/').pop().replace(/[^A-Za-z0-9.-]/g, ''),
      type: p.severity === 'Extreme' ? 'disaster' : 'warning', source: 'nws', blocks: false,
      title: `${es ? 'Aviso de ' + es : p.event}: ${where}`, title_en: `${p.event}: ${where}`,
      description: `${p.headline || p.event}. Fuente: Servicio Meteorológico Nacional de EE. UU. (NWS).`,
      description_en: `${p.headline || p.event}. Source: US National Weather Service.`,
      city: state ? `${where}` : where,
      start: new Date(Math.min(new Date(p.onset || p.effective || now).getTime(), now)).toISOString(),
      end: new Date(end).toISOString(),
      point, radius: 40000,
    });
  }
  return events;
}

// ---------- Worldwide natural events ----------
// These pins mark an approximate centre, so they never block route planning (blocks: false).
const iso = ms => new Date(ms).toISOString();

function parseUsgs(text, now) {
  return JSON.parse(text).features
    .filter(f => f.properties.type === 'earthquake' && now - f.properties.time < 3 * 864e5)
    .map(f => {
      const p = f.properties, [lng, lat, depth] = f.geometry.coordinates;
      const mag = Number(p.mag).toFixed(1);
      const tsunami = p.tsunami ? ['Posible tsunami. ', 'Possible tsunami. '] : ['', ''];
      return {
        id: 'usgs-' + f.id, type: 'disaster', source: 'usgs', blocks: false,
        title: `Terremoto M${mag}: ${p.place}`, title_en: `Earthquake M${mag}: ${p.place}`,
        description: `${tsunami[0]}Profundidad: ${Math.round(depth)} km. Fuente: USGS.`,
        description_en: `${tsunami[1]}Depth: ${Math.round(depth)} km. Source: USGS.`,
        city: p.place, start: iso(p.time), end: iso(p.time + 3 * 864e5),
        point: [round(lat), round(lng)],
        radius: Math.round(1000 * Math.min(300, 10 * Math.pow(2, p.mag - 4.5))),
      };
    });
}

const GDACS_TYPE = {
  FL: ['Inundación', 'Flood', 15000], WF: ['Incendio forestal', 'Wildfire', 8000],
  TC: ['Ciclón tropical', 'Tropical cyclone', 150000], VO: ['Volcán', 'Volcano', 20000],
};
const GDACS_LEVEL = { Green: ['verde', 'Green'], Orange: ['naranja', 'Orange'], Red: ['roja', 'Red'] };

function parseGdacs(xml, now) {
  const events = [];
  const field = (item, name) => {
    const m = item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
    return m ? unescape(m[1].trim()) : '';
  };
  for (const item of xml.match(/<item>[\s\S]*?<\/item>/g) || []) {
    const kind = GDACS_TYPE[field(item, 'gdacs:eventtype')]; // earthquakes come from USGS, droughts are skipped
    const level = GDACS_LEVEL[field(item, 'gdacs:alertlevel')];
    const lat = +field(item, 'geo:lat'), lng = +field(item, 'geo:long');
    if (!kind || !level || field(item, 'gdacs:iscurrent') !== 'true' || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const from = new Date(field(item, 'gdacs:fromdate')).getTime() || now;
    const to = new Date(field(item, 'gdacs:todate')).getTime() || now;
    const place = field(item, 'gdacs:eventname') || field(item, 'gdacs:country') || '';
    events.push({
      id: 'gdacs-' + field(item, 'guid'), type: 'disaster', source: 'gdacs', blocks: false,
      title: `${kind[0]}: ${place}`.replace(/: $/, ''), title_en: `${kind[1]}: ${place}`.replace(/: $/, ''),
      description: `Alerta ${level[0]} de GDACS. ${field(item, 'description')} Fuente: GDACS.`,
      description_en: `GDACS ${level[1]} alert. ${field(item, 'description')} Source: GDACS.`,
      city: field(item, 'gdacs:country'),
      start: iso(Math.min(from, now)), end: iso(Math.max(to, now + 6 * 3600e3)),
      point: [round(lat), round(lng)], radius: kind[2],
    });
  }
  return events;
}

const EONET_TYPE = {
  severeStorms: ['Tormenta severa', 'Severe storm', 100000], volcanoes: ['Volcán', 'Volcano', 20000],
  landslides: ['Deslizamiento de tierra', 'Landslide', 5000], floods: ['Inundación', 'Flood', 15000],
  dustHaze: ['Polvo en suspensión', 'Dust and haze', 50000], snow: ['Nevada extrema', 'Extreme snow', 30000],
  tempExtremes: ['Temperaturas extremas', 'Extreme temperatures', 50000],
};

function parseEonet(text, now) {
  const events = [];
  for (const ev of JSON.parse(text).events || []) {
    const kind = EONET_TYPE[(ev.categories[0] || {}).id]; // wildfires come from GDACS; icebergs are skipped
    const last = [...ev.geometry].reverse().find(g => g.type === 'Point');
    if (!kind || !last) continue;
    const when = new Date(last.date).getTime();
    if (now - when > 10 * 864e5) continue;
    events.push({
      id: 'eonet-' + ev.id, type: 'disaster', source: 'eonet', blocks: false,
      title: `${kind[0]}: ${ev.title}`, title_en: `${kind[1]}: ${ev.title}`,
      description: 'Fuente: NASA EONET.', description_en: 'Source: NASA EONET.',
      city: '', start: iso(Math.min(when, now)), end: iso(now + 24 * 3600e3),
      point: [round(last.coordinates[1]), round(last.coordinates[0])], radius: kind[2],
    });
  }
  return events;
}

// ---------- main ----------
(async () => {
  const now = Date.now();
  const sources = [];
  let events = [];
  const feeds = [
    ['DGT', DGT_URL, parseDgt], ['AEMET', METEO_URL, parseMeteo],
    ['Europe', null, null], ['NWS', NWS_URL, parseNws],
    ['USGS', USGS_URL, parseUsgs], ['GDACS', GDACS_URL, parseGdacs], ['NASA', EONET_URL, parseEonet],
  ];
  for (const [name, url, parse] of feeds) {
    try {
      const list = name === 'Europe' ? await fetchEurope(now) : parse(await get(url), now);
      events = events.concat(list);
      sources.push({ name, ok: true, count: list.length });
      console.log(`${name}: ${list.length} events`);
    } catch (err) {
      sources.push({ name, ok: false, count: 0 });
      console.error(`${name} failed: ${err.message}`);
    }
  }
  if (!sources.some(s => s.ok)) {
    console.error('All sources failed; keeping the existing data file.');
    process.exit(1);
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ generated: new Date(now).toISOString(), sources, events }));
  const byType = {};
  events.forEach(e => { byType[e.type] = (byType[e.type] || 0) + 1; });
  console.log(`Wrote ${events.length} events to data/events.json`, byType);
})();
