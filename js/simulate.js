// Simulated weather, used only when the weather services can't be reached and
// nothing is cached (for example inside a sandboxed preview). The app labels it
// clearly on screen. It is a seasonal climate with random day-to-day noise.
import { addDays, rng, diffDays } from './engine.js';

function seasonWetness(lat, doy) {
  const bump = (center, width) => Math.exp(-0.5 * (((doy - center + 365 + 182) % 365 - 182) / width) ** 2);
  if (lat < -5) return bump(15, 55);                 // southern Africa: Nov to Mar
  if (lat > 5) return bump(215, 45);                 // Sahel / West Africa: Jun to Sep
  return Math.max(bump(105, 28), 0.8 * bump(310, 28)); // equatorial: long and short rains
}

export function simulatedWeather({ lat, lon, today, sowing, years = 11, heatSpell = true }) {
  const r = rng(Math.round((lat + 90) * 1000 + (lon + 180) * 7));
  const start = `${+(sowing < today ? sowing : today).slice(0, 4) - years}-01-01`;
  const end = addDays(today, 16);
  const n = diffDays(end, start);
  const daily = {};
  let wetPrev = false;
  for (let i = 0; i <= n; i++) {
    const d = addDays(start, i);
    const doy = diffDays(d, d.slice(0, 4) + '-01-01');
    const wet = seasonWetness(lat, doy);
    const hot = lat < -5 ? Math.exp(-0.5 * ((((doy - 320 + 365 + 182) % 365) - 182) / 40) ** 2) : 0.5;
    const pWet = 0.04 + 0.5 * wet + (wetPrev ? 0.15 * wet : 0);
    const isWet = r() < pWet;
    wetPrev = isWet;
    const rain = isWet ? -Math.log(1 - r()) * (6 + 10 * wet) : 0;
    const tmax = 27 + 4 * hot - 3 * wet - (isWet ? 2 : 0) + 1.6 * (r() + r() + r() - 1.5);
    const tmin = 13 + 3 * hot + 3 * wet + 1.2 * (r() + r() - 1);
    const src = d > today ? 'fcst' : 'obs';
    daily[d] = { tmax: +tmax.toFixed(1), tmin: +tmin.toFixed(1), rain: +rain.toFixed(1), src, pop: src === 'fcst' ? Math.round(100 * Math.min(0.95, pWet + (isWet ? 0.3 : 0))) : undefined };
  }
  if (heatSpell) {
    // a short hot spell in the forecast, so the heat alert can be seen
    for (let k = 7; k <= 10; k++) {
      const d = addDays(today, k);
      if (daily[d]) Object.assign(daily[d], { tmax: 35.5 + (k % 2), rain: 0, pop: 5 });
    }
  }
  return { daily, soil: { awc: 130, clay: 24, sand: 48, src: 'simulated loam' }, elevation: null };
}
