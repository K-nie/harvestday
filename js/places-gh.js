// Towns in Ghana, so a farmer can pick a place instead of typing coordinates.
// Works offline. Positions are town centres, good to within a few km; the weather
// data is on a grid of 10 to 25 km, so a field within a few km of the town gets
// the same weather. When online, villages not in this list are found with the
// Open-Meteo place search (no key, no account).
const R = {
  GA: 'Greater Accra', AS: 'Ashanti', BO: 'Bono', BE: 'Bono East', AH: 'Ahafo', EA: 'Eastern', CE: 'Central',
  WE: 'Western', WN: 'Western North', VO: 'Volta', OT: 'Oti', NO: 'Northern', SA: 'Savannah', NE: 'North East',
  UE: 'Upper East', UW: 'Upper West',
};
// [name, region, lat, lon]
const T = [
  ['Accra', 'GA', 5.556, -0.197], ['Tema', 'GA', 5.669, -0.017], ['Madina', 'GA', 5.683, -0.165], ['Ashaiman', 'GA', 5.694, -0.03],
  ['Dodowa', 'GA', 5.882, -0.098], ['Ada Foah', 'GA', 5.783, 0.63], ['Amasaman', 'GA', 5.702, -0.3],
  ['Kumasi', 'AS', 6.688, -1.624], ['Ejura', 'AS', 7.385, -1.356], ['Mampong', 'AS', 7.063, -1.4], ['Obuasi', 'AS', 6.202, -1.666],
  ['Konongo', 'AS', 6.617, -1.217], ['Bekwai', 'AS', 6.457, -1.577], ['Offinso', 'AS', 6.933, -1.667], ['Nkawie', 'AS', 6.73, -1.8],
  ['Agogo', 'AS', 6.8, -1.083], ['Juaso', 'AS', 6.583, -1.117], ['Effiduase', 'AS', 6.85, -1.4], ['Kumawu', 'AS', 6.9, -1.27],
  ['Nsuta', 'AS', 7.02, -1.38], ['Tepa', 'AS', 7.0, -2.17], ['Mankranso', 'AS', 6.82, -1.86], ['Ejisu', 'AS', 6.717, -1.467],
  ['Kuntanase', 'AS', 6.53, -1.47],
  ['Sunyani', 'BO', 7.336, -2.327], ['Berekum', 'BO', 7.454, -2.584], ['Dormaa Ahenkro', 'BO', 7.28, -2.87], ['Wenchi', 'BO', 7.739, -2.104],
  ['Techiman', 'BE', 7.583, -1.933], ['Kintampo', 'BE', 8.056, -1.731], ['Nkoranza', 'BE', 7.567, -1.7], ['Atebubu', 'BE', 7.75, -0.983],
  ['Yeji', 'BE', 8.217, -0.65],
  ['Goaso', 'AH', 6.8, -2.517], ['Bechem', 'AH', 7.083, -2.033], ['Duayaw Nkwanta', 'AH', 7.17, -2.1], ['Kenyasi', 'AH', 6.98, -2.38],
  ['Hwidiem', 'AH', 6.93, -2.35],
  ['Koforidua', 'EA', 6.094, -0.259], ['Nkawkaw', 'EA', 6.551, -0.766], ['Akim Oda', 'EA', 5.926, -0.988], ['Kade', 'EA', 6.083, -0.833],
  ['Nsawam', 'EA', 5.808, -0.35], ['Somanya', 'EA', 6.105, -0.015], ['Akuse', 'EA', 6.1, 0.12], ['Begoro', 'EA', 6.383, -0.383],
  ['Donkorkrom', 'EA', 7.07, -0.08], ['Akropong', 'EA', 5.97, -0.09], ['Suhum', 'EA', 6.04, -0.45], ['Asamankese', 'EA', 5.86, -0.66],
  ['Mpraeso', 'EA', 6.59, -0.73], ['Kibi', 'EA', 6.17, -0.55], ['Abetifi', 'EA', 6.67, -0.75], ['Asesewa', 'EA', 6.4, -0.15],
  ['Cape Coast', 'CE', 5.105, -1.247], ['Winneba', 'CE', 5.35, -0.633], ['Kasoa', 'CE', 5.534, -0.424], ['Agona Swedru', 'CE', 5.533, -0.7],
  ['Dunkwa-on-Offin', 'CE', 5.967, -1.783], ['Twifo Praso', 'CE', 5.61, -1.55], ['Assin Fosu', 'CE', 5.7, -1.27], ['Mankessim', 'CE', 5.27, -1.02],
  ['Breman Asikuma', 'CE', 5.58, -1.0], ['Elmina', 'CE', 5.08, -1.35],
  ['Sekondi-Takoradi', 'WE', 4.934, -1.714], ['Tarkwa', 'WE', 5.3, -1.983], ['Axim', 'WE', 4.866, -2.241], ['Prestea', 'WE', 5.43, -2.14],
  ['Asankragwa', 'WE', 5.81, -2.43],
  ['Sefwi Wiawso', 'WN', 6.205, -2.486], ['Bibiani', 'WN', 6.463, -2.319], ['Enchi', 'WN', 5.82, -2.82], ['Juaboso', 'WN', 6.33, -2.83],
  ['Ho', 'VO', 6.6, 0.47], ['Hohoe', 'VO', 7.15, 0.473], ['Kpando', 'VO', 6.996, 0.293], ['Keta', 'VO', 5.918, 0.988],
  ['Aflao', 'VO', 6.117, 1.183], ['Sogakope', 'VO', 6.0, 0.6], ['Akatsi', 'VO', 6.12, 0.8], ['Kpeve', 'VO', 6.68, 0.33],
  ['Dzodze', 'VO', 6.23, 1.0], ['Peki', 'VO', 6.53, 0.23],
  ['Dambai', 'OT', 8.07, 0.18], ['Nkwanta', 'OT', 8.27, 0.52], ['Kete Krachi', 'OT', 7.8, -0.04], ['Jasikan', 'OT', 7.4, 0.47],
  ['Kadjebi', 'OT', 7.53, 0.47],
  ['Tamale', 'NO', 9.403, -0.84], ['Yendi', 'NO', 9.443, -0.01], ['Savelugu', 'NO', 9.624, -0.825], ['Tolon', 'NO', 9.43, -1.07],
  ['Kumbungu', 'NO', 9.55, -1.0], ['Gushegu', 'NO', 9.93, -0.22], ['Karaga', 'NO', 9.93, -0.43], ['Bimbilla', 'NO', 8.85, 0.05],
  ['Zabzugu', 'NO', 9.27, 0.37], ['Saboba', 'NO', 9.7, 0.32], ['Tatale', 'NO', 9.36, 0.53], ['Kpandai', 'NO', 8.47, -0.02],
  ['Damongo', 'SA', 9.083, -1.817], ['Bole', 'SA', 9.03, -2.48], ['Salaga', 'SA', 8.55, -0.52], ['Buipe', 'SA', 8.78, -1.47],
  ['Sawla', 'SA', 9.28, -2.42], ['Daboya', 'SA', 9.53, -1.38],
  ['Walewale', 'NE', 10.35, -0.8], ['Nalerigu', 'NE', 10.53, -0.37], ['Gambaga', 'NE', 10.53, -0.43], ['Chereponi', 'NE', 10.13, 0.27],
  ['Bunkpurugu', 'NE', 10.5, 0.1],
  ['Bolgatanga', 'UE', 10.786, -0.851], ['Navrongo', 'UE', 10.895, -1.093], ['Bawku', 'UE', 11.061, -0.242], ['Zebilla', 'UE', 10.95, -0.47],
  ['Paga', 'UE', 10.99, -1.11], ['Sandema', 'UE', 10.73, -1.29], ['Garu', 'UE', 10.85, -0.18], ['Tongo', 'UE', 10.7, -0.82],
  ['Wa', 'UW', 10.06, -2.501], ['Tumu', 'UW', 10.88, -1.98], ['Lawra', 'UW', 10.65, -2.9], ['Nandom', 'UW', 10.85, -2.76],
  ['Jirapa', 'UW', 10.53, -2.7], ['Nadowli', 'UW', 10.37, -2.67], ['Wechiau', 'UW', 9.83, -2.68],
];
export const PLACES = T.map(([name, r, lat, lon]) => ({ name, region: R[r], lat, lon }));

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

// Places whose name (or region) starts with or contains what was typed, best first.
export function searchPlaces(q, max = 6) {
  const n = norm(q);
  if (n.length < 2) return [];
  const score = (p) => {
    const a = norm(p.name);
    if (a === n) return 0;
    if (a.startsWith(n)) return 1;
    if (a.split(' ').some((w) => w.startsWith(n))) return 2;
    if (n.length >= 3 && a.includes(n)) return 3;
    if (norm(p.region).startsWith(n)) return 4;
    return 9;
  };
  return PLACES.map((p) => [score(p), p]).filter(([s]) => s < 9).sort((x, y) => x[0] - y[0] || x[1].name.localeCompare(y[1].name)).slice(0, max).map(([, p]) => p);
}

const km = (a, b) => {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  return 6371 * Math.hypot(dLat, dLon);
};

// The nearest town to a GPS position, with its distance in km, or null outside Ghana.
export function nearestPlace(lat, lon) {
  let best = null, d = Infinity;
  for (const p of PLACES) { const k = km(p, { lat, lon }); if (k < d) { d = k; best = p; } }
  return best && d <= 60 ? { ...best, km: d } : null;
}

// Online search for villages not in the list. Resolves to [] when offline.
export async function searchOnline(q, { timeoutMs = 6000 } = {}) {
  if (norm(q).length < 3 || (typeof navigator !== 'undefined' && navigator.onLine === false)) return [];
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const u = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q.trim())}&count=8&language=en&format=json&countryCode=GH`;
    const r = await fetch(u, { signal: ctl.signal });
    if (!r.ok) return [];
    const j = await r.json();
    return (j.results || []).map((x) => ({
      name: x.name, region: String(x.admin1 || '').replace(/ Region$/, ''), lat: +x.latitude.toFixed(3), lon: +x.longitude.toFixed(3),
      elev: Number.isFinite(x.elevation) ? Math.round(x.elevation) : null, online: true,
    }));
  } catch { return []; } finally { clearTimeout(t); }
}

export const placeLabel = (p) => (p.region ? `${p.name}, ${p.region}` : p.name);
