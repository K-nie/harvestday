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
// Checked on 1 Dec 2026 against GeoNames (via the cities.json and all-the-cities packages) and
// the countries-states-cities dataset: 76 towns now use the gazetteer position; none of them
// had been more than 3.2 km off. Regions were checked against a list of Ghana's districts.
// Not yet checked, as no gazetteer copy we could reach has them (50):
// Abetifi, Ada Foah, Akuse, Amasaman, Asankragwa, Asesewa, Assin Fosu, Breman Asikuma, Buipe, Bunkpurugu, Daboya, Dodowa, Donkorkrom, Ejisu, Enchi, Gambaga, Garu, Gushegu, Hwidiem, Juaso, Karaga, Kenyasi, Kpeve, Kumawu, Kumbungu, Kuntanase, Lawra, Madina, Mankranso, Nadowli, Nandom, Nkawie, Nkwanta, Nsuta, Offinso, Paga, Peki, Saboba, Sandema, Sogakope, Somanya, Tatale, Tolon, Tongo, Tumu, Walewale, Wechiau, Yeji, Zabzugu, Zebilla.
// Assin Fosu: GeoNames puts 'Assin Foso' at 1.65 W, about 40 km west of the value here; check it.
// [name, region, lat, lon]
const T = [
  ['Accra', 'GA', 5.556, -0.197], ['Tema', 'GA', 5.67, -0.017], ['Madina', 'GA', 5.683, -0.165], ['Ashaiman', 'GA', 5.7, -0.035],
  ['Dodowa', 'GA', 5.882, -0.098], ['Ada Foah', 'GA', 5.783, 0.63], ['Amasaman', 'GA', 5.702, -0.3],
  ['Kumasi', 'AS', 6.688, -1.624], ['Ejura', 'AS', 7.386, -1.356], ['Mampong', 'AS', 7.063, -1.4], ['Obuasi', 'AS', 6.202, -1.668],
  ['Konongo', 'AS', 6.617, -1.217], ['Bekwai', 'AS', 6.452, -1.579], ['Offinso', 'AS', 6.933, -1.667], ['Nkawie', 'AS', 6.73, -1.8],
  ['Agogo', 'AS', 6.8, -1.082], ['Juaso', 'AS', 6.583, -1.117], ['Effiduase', 'AS', 6.847, -1.396], ['Kumawu', 'AS', 6.9, -1.27],
  ['Nsuta', 'AS', 7.02, -1.38], ['Tepa', 'AS', 7.006, -2.166], ['Mankranso', 'AS', 6.82, -1.86], ['Ejisu', 'AS', 6.717, -1.467],
  ['Kuntanase', 'AS', 6.53, -1.47],
  ['Sunyani', 'BO', 7.34, -2.327], ['Berekum', 'BO', 7.453, -2.584], ['Dormaa Ahenkro', 'BO', 7.274, -2.873], ['Wenchi', 'BO', 7.741, -2.123],
  ['Techiman', 'BE', 7.591, -1.939], ['Kintampo', 'BE', 8.056, -1.731], ['Nkoranza', 'BE', 7.571, -1.709], ['Atebubu', 'BE', 7.755, -0.981],
  ['Yeji', 'BE', 8.217, -0.65],
  ['Goaso', 'AH', 6.804, -2.517], ['Bechem', 'AH', 7.09, -2.025], ['Duayaw Nkwanta', 'AH', 7.175, -2.1], ['Kenyasi', 'AH', 6.98, -2.38],
  ['Hwidiem', 'AH', 6.93, -2.35],
  ['Koforidua', 'EA', 6.094, -0.259], ['Nkawkaw', 'EA', 6.546, -0.763], ['Akim Oda', 'EA', 5.927, -0.986], ['Kade', 'EA', 6.094, -0.836],
  ['Nsawam', 'EA', 5.809, -0.35], ['Somanya', 'EA', 6.105, -0.015], ['Akuse', 'EA', 6.1, 0.12], ['Begoro', 'EA', 6.387, -0.377],
  ['Donkorkrom', 'EA', 7.07, -0.08], ['Akropong', 'EA', 5.975, -0.085], ['Suhum', 'EA', 6.041, -0.45], ['Asamankese', 'EA', 5.86, -0.663],
  ['Mpraeso', 'EA', 6.593, -0.735], ['Kibi', 'EA', 6.165, -0.554], ['Abetifi', 'EA', 6.67, -0.75], ['Asesewa', 'EA', 6.4, -0.15],
  ['Cape Coast', 'CE', 5.105, -1.247], ['Winneba', 'CE', 5.351, -0.623], ['Kasoa', 'CE', 5.534, -0.417], ['Agona Swedru', 'CE', 5.537, -0.7],
  ['Dunkwa-on-Offin', 'CE', 5.96, -1.778], ['Twifo Praso', 'CE', 5.614, -1.55], ['Assin Fosu', 'CE', 5.7, -1.27], ['Mankessim', 'CE', 5.272, -1.015],
  ['Breman Asikuma', 'CE', 5.58, -1.0], ['Elmina', 'CE', 5.085, -1.351],
  ['Sekondi-Takoradi', 'WE', 4.934, -1.715], ['Tarkwa', 'WE', 5.304, -1.99], ['Axim', 'WE', 4.866, -2.242], ['Prestea', 'WE', 5.434, -2.143],
  ['Asankragwa', 'WE', 5.81, -2.43],
  ['Sefwi Wiawso', 'WN', 6.206, -2.489], ['Bibiani', 'WN', 6.463, -2.319], ['Enchi', 'WN', 5.82, -2.82], ['Juaboso', 'WN', 6.333, -2.842],
  ['Ho', 'VO', 6.601, 0.471], ['Hohoe', 'VO', 7.152, 0.474], ['Kpando', 'VO', 6.995, 0.293], ['Keta', 'VO', 5.918, 0.988],
  ['Aflao', 'VO', 6.12, 1.19], ['Sogakope', 'VO', 6.0, 0.6], ['Akatsi', 'VO', 6.132, 0.799], ['Kpeve', 'VO', 6.68, 0.33],
  ['Dzodze', 'VO', 6.237, 0.996], ['Peki', 'VO', 6.53, 0.23],
  ['Dambai', 'OT', 8.066, 0.179], ['Nkwanta', 'OT', 8.27, 0.52], ['Kete Krachi', 'OT', 7.794, -0.05], ['Jasikan', 'OT', 7.409, 0.443],
  ['Kadjebi', 'OT', 7.526, 0.467],
  ['Tamale', 'NO', 9.401, -0.839], ['Yendi', 'NO', 9.443, -0.01], ['Savelugu', 'NO', 9.624, -0.825], ['Tolon', 'NO', 9.43, -1.07],
  ['Kumbungu', 'NO', 9.55, -1.0], ['Gushegu', 'NO', 9.93, -0.22], ['Karaga', 'NO', 9.93, -0.43], ['Bimbilla', 'NO', 8.855, 0.059],
  ['Zabzugu', 'NO', 9.27, 0.37], ['Saboba', 'NO', 9.7, 0.32], ['Tatale', 'NO', 9.36, 0.53], ['Kpandai', 'NO', 8.469, -0.011],
  ['Damongo', 'SA', 9.083, -1.819], ['Bole', 'SA', 9.03, -2.507], ['Salaga', 'SA', 8.551, -0.519], ['Buipe', 'SA', 8.78, -1.47],
  ['Sawla', 'SA', 9.273, -2.414], ['Daboya', 'SA', 9.53, -1.38],
  ['Walewale', 'NE', 10.35, -0.8], ['Nalerigu', 'NE', 10.527, -0.37], ['Gambaga', 'NE', 10.53, -0.43], ['Chereponi', 'NE', 10.138, 0.282],
  ['Bunkpurugu', 'NE', 10.5, 0.1],
  ['Bolgatanga', 'UE', 10.786, -0.851], ['Navrongo', 'UE', 10.896, -1.092], ['Bawku', 'UE', 11.062, -0.242], ['Zebilla', 'UE', 10.95, -0.47],
  ['Paga', 'UE', 10.99, -1.11], ['Sandema', 'UE', 10.73, -1.29], ['Garu', 'UE', 10.85, -0.18], ['Tongo', 'UE', 10.7, -0.82],
  ['Wa', 'UW', 10.061, -2.502], ['Tumu', 'UW', 10.88, -1.98], ['Lawra', 'UW', 10.65, -2.9], ['Nandom', 'UW', 10.85, -2.76],
  ['Jirapa', 'UW', 10.537, -2.702], ['Nadowli', 'UW', 10.37, -2.67], ['Wechiau', 'UW', 9.83, -2.68],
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
