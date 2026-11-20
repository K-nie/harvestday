// Painted maize-field landscape for the hero background. Drawn on a canvas so the app
// needs no photo download and works offline. If the farmer has taken a field photo,
// the app uses that photo instead.
import { rng } from './engine.js';

export function paintField(w, h, { seed = 11, dpr = 1 } = {}) {
  const c = document.createElement('canvas');
  c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  const r = rng(seed);
  const hz = h * 0.47; // horizon

  // sky: overcast, cool, lighter near the horizon
  let sky = g.createLinearGradient(0, 0, 0, hz);
  sky.addColorStop(0, '#5f7469'); sky.addColorStop(0.55, '#8fa197'); sky.addColorStop(1, '#c9d3c2');
  g.fillStyle = sky; g.fillRect(0, 0, w, hz + 2);
  // soft clouds
  g.filter = 'blur(18px)';
  for (let i = 0; i < 14; i++) {
    const x = r() * w, y = r() * hz * 0.7, rad = 40 + r() * 90;
    g.fillStyle = `rgba(${r() < 0.5 ? '230,236,228' : '70,86,80'},${0.12 + r() * 0.18})`;
    g.beginPath(); g.ellipse(x, y, rad * 1.8, rad * 0.55, 0, 0, Math.PI * 2); g.fill();
  }
  g.filter = 'none';

  // two hazy hill lines and a dark tree line
  const ridge = (base, amp, color, bumps, blur) => {
    g.filter = blur ? `blur(${blur}px)` : 'none';
    g.fillStyle = color; g.beginPath(); g.moveTo(0, h);
    const ph = r() * 10;
    for (let x = 0; x <= w; x += 4) {
      const y = base - amp * (0.5 + 0.5 * Math.sin(x / (w / bumps) + ph)) - amp * 0.35 * Math.sin(x / 23 + ph * 2);
      g.lineTo(x, y);
    }
    g.lineTo(w, h); g.closePath(); g.fill(); g.filter = 'none';
  };
  ridge(hz - 6, 26, '#7d9284', 2.2, 3);
  ridge(hz + 2, 18, '#5b7563', 3.1, 2);
  // trees: many small crowns along the horizon
  g.filter = 'blur(1.1px)';
  for (let i = 0; i < 420; i++) {
    const x = r() * w, s = 2 + r() * r() * 14;
    const y = hz + 6 - s * (0.6 + r() * 0.8) - (x / w < 0.6 ? 10 * Math.sin(x / 40) : 0) * 0.3;
    g.fillStyle = r() < 0.5 ? '#23402d' : '#2d4c36';
    g.beginPath(); g.ellipse(x, y, s * 0.8, s * 1.4, 0, 0, Math.PI * 2); g.fill();
  }
  g.filter = 'none';

  // field base
  let field = g.createLinearGradient(0, hz, 0, h);
  field.addColorStop(0, '#7f9f4a'); field.addColorStop(0.35, '#5f8a33'); field.addColorStop(1, '#25471d');
  g.fillStyle = field; g.fillRect(0, hz + 4, w, h - hz);

  // crop rows converging to a vanishing point
  const vx = w * 0.62, vy = hz - 40;
  for (let i = -40; i <= 60; i++) {
    const bx = w * 0.5 + i * (w / 14);
    g.strokeStyle = i % 2 ? 'rgba(20,45,15,0.22)' : 'rgba(190,220,120,0.10)';
    g.lineWidth = 6;
    g.beginPath(); g.moveTo(vx + (bx - vx) * 0.04, hz + 6); g.lineTo(bx, h); g.stroke();
  }
  // maize leaves: strokes that get bigger towards the viewer
  for (let i = 0; i < 2600; i++) {
    const t = Math.pow(r(), 0.75);
    const y = hz + 6 + t * (h - hz);
    const x = r() * w;
    const s = 1.5 + t * t * 26;
    const light = 0.35 + r() * 0.5;
    g.strokeStyle = `rgba(${Math.round(60 + 110 * light)},${Math.round(110 + 90 * light)},${Math.round(30 + 40 * light)},${0.35 + 0.4 * t})`;
    g.lineWidth = Math.max(0.6, s * 0.12);
    g.lineCap = 'round';
    const a = -Math.PI / 2 + (r() - 0.5) * 2.2;
    g.beginPath(); g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * s * 0.6, y + Math.sin(a) * s * 0.9, x + Math.cos(a) * s * 1.2 + (r() - 0.5) * s * 0.4, y + Math.sin(a) * s * 0.4 + s * 0.3);
    g.stroke();
  }
  // a few tassels catching light near the horizon band
  for (let i = 0; i < 50; i++) {
    const t = r() * 0.25, y = hz + 8 + t * (h - hz) * 0.6, x = r() * w;
    g.strokeStyle = `rgba(232,214,140,${0.25 + r() * 0.35})`; g.lineWidth = 0.8 + t * 2;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 3, y - 2 - t * 6); g.stroke();
  }
  // haze over the horizon and a deep-green fade at the bottom
  let haze = g.createLinearGradient(0, hz - 50, 0, hz + 60);
  haze.addColorStop(0, 'rgba(200,214,196,0)'); haze.addColorStop(0.5, 'rgba(200,214,196,0.35)'); haze.addColorStop(1, 'rgba(200,214,196,0)');
  g.fillStyle = haze; g.fillRect(0, hz - 50, w, 110);
  let fade = g.createLinearGradient(0, h * 0.62, 0, h);
  fade.addColorStop(0, 'rgba(14,34,22,0)'); fade.addColorStop(1, 'rgba(14,34,22,1)');
  g.fillStyle = fade; g.fillRect(0, h * 0.62, w, h * 0.38);
  return c;
}
