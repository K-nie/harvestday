// Seed-bag scanning: read the text on the bag with on-device text recognition, then
// match it against Ghana's released varieties. No AI model of our own is involved.
//
// Text recognition, best first:
//   1. Android app: Google ML Kit through the Capacitor plugin
//      @pantrist/capacitor-plugin-ml-kit-text-recognition. Runs on the phone, offline,
//      free; the small model comes with Google Play services.
//   2. Browsers with the Shape Detection API TextDetector (some Chrome builds).
//   3. Web preview only: Tesseract.js, loaded on demand when online. The image is
//      still read inside the browser; only the program and language file download.
//   iOS has no reader yet (the ML Kit plugins need CocoaPods and this project uses
//   Swift Package Manager); a small Apple Vision plugin is the planned route. Until
//   then, and whenever reading fails, the farmer types the name and the same matcher
//   suggests the closest variety.
import { GH_VARIETIES, GROUPS } from './varieties-gh.js';

// ---------- matching (pure, tested in test/seedscan.test.mjs) ----------

// Letters OCR often confuses with digits inside words.
const DIGIT_AS_LETTER = { 0: 'O', 1: 'I', 5: 'S', 8: 'B', 6: 'G', 2: 'Z' };
const squash = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
function lettersOnly(word) {
  const w = word.toUpperCase();
  const letters = (w.match(/[A-Z]/g) || []).length;
  // a word that is mostly letters had its stray digits misread
  return letters >= w.replace(/[^A-Z0-9]/g, '').length * 0.6 ? w.replace(/[0-9]/g, (d) => DIGIT_AS_LETTER[d] || d) : w;
}
export function normalise(text) {
  return String(text || '').replace(/[|]/g, 'I').split(/\s+/).map(lettersOnly).join(' ');
}

function levenshtein(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

// Best similarity (0..1) of `needle` against any stretch of `hay` of about its length.
function bestWindow(hay, needle) {
  if (!needle) return { score: 0 };
  if (hay.includes(needle)) return { score: 1, at: hay.indexOf(needle) };
  let best = { score: 0 };
  for (let len = Math.max(3, needle.length - 2); len <= needle.length + 2; len++) {
    for (let i = 0; i + len <= hay.length; i++) {
      const d = levenshtein(hay.slice(i, i + len), needle);
      const score = 1 - d / needle.length;
      if (score > best.score) best = { score, at: i };
    }
  }
  return best;
}

// below this a hit is more likely chance than the name
const MIN_SCORE = 0.78;

/** Varieties whose name appears in the text, best first: [{ variety, score }] */
export function matchVarieties(text, list = GH_VARIETIES) {
  const hay = squash(normalise(text));
  if (!hay) return [];
  const out = [];
  for (const v of list) {
    let best = { score: 0 };
    for (const name of [v.name, ...(v.aliases || [])]) {
      const n = squash(name);
      // short names need an exact hit, or "ETUBI" would match random letters
      const w = n.length < 6 ? (hay.includes(n) ? { score: 1 } : { score: 0 }) : bestWindow(hay, n);
      if (w.score > best.score) best = w;
    }
    if (best.score >= MIN_SCORE) out.push({ variety: v, score: Math.round(best.score * 100) / 100 });
  }
  return out.sort((a, b) => b.score - a.score || b.variety.name.length - a.variety.name.length);
}

/** Lot or batch number, if printed: "LOT No: GH-23-0412" → "GH-23-0412" */
export function findLot(text) {
  const re = /\b(?:LOT|BATCH)\s*(?:NO\.?|NUMBER|N[O0]|#)?\s*[:.\-]?\s*([A-Z0-9][A-Z0-9\-\/]{2,19})/gi;
  // a lot number has at least one digit, so "lot here" is not one
  for (let m; (m = re.exec(String(text || '')));) if (/\d/.test(m[1])) return m[1].toUpperCase();
  return null;
}

/** Maturity printed on the bag: { group, days } where either may be null */
export function findMaturity(text) {
  const t = normalise(text).toUpperCase();
  let group = null;
  if (/EXTRA[\s-]*EARLY/.test(t)) group = 'extra-early';
  else if (/\bEARLY\b/.test(t)) group = 'early';
  else if (/\b(INTERMEDIATE|MEDIUM)\b/.test(t)) group = 'intermediate';
  else if (/\bLATE\b/.test(t)) group = 'late';
  // "MATURITY: 105-110 DAYS" or "110 DAYS"; ignore "germination 7 days" and the like
  let days = null;
  const re = /\b(\d{2,3})(?:\s*(?:-|–|TO)\s*(\d{2,3}))?\s*DAYS\b/g;
  for (let m; (m = re.exec(String(text || '').toUpperCase()));) {
    const a = +m[1], b = m[2] ? +m[2] : a;
    const mid = Math.round((a + b) / 2);
    if (mid >= 70 && mid <= 150) { days = mid; break; }
  }
  if (!group && days) group = days <= 85 ? 'extra-early' : days <= 97 ? 'early' : days <= 112 ? 'intermediate' : 'late';
  return { group, days };
}

/** Everything the scan screen needs from the recognised text. */
export function readBag(text) {
  const matches = matchVarieties(text);
  const maturity = findMaturity(text);
  const best = matches[0] || null;
  return {
    variety: best?.variety || null,
    score: best?.score || 0,
    others: matches.slice(1, 4).map((m) => m.variety),
    lot: findLot(text),
    maturity,
    cls: best?.variety.cls || (maturity.group ? GROUPS[maturity.group].cls : null),
    text: String(text || '').trim(),
  };
}

/** Suggestions while the farmer types a name: closest varieties, best first. */
export function suggest(typed, n = 4) {
  const q = squash(typed);
  if (q.length < 2) return [];
  return GH_VARIETIES.map((v) => {
    let s = 0;
    for (const name of [v.name, ...(v.aliases || [])]) {
      const nm = squash(name);
      const sc = nm.startsWith(q) ? 1 + q.length / nm.length : 1 - levenshtein(nm.slice(0, q.length + 1), q) / Math.max(q.length, 1);
      s = Math.max(s, sc);
    }
    return { v, s };
  }).filter((x) => x.s > 0.5).sort((a, b) => b.s - a.s).slice(0, n).map((x) => x.v);
}

// ---------- reading text from a photo ----------

const nativeOcr = () => {
  const C = globalThis.Capacitor;
  return C?.isNativePlatform?.() && C.Plugins?.CapacitorPluginMlKitTextRecognition ? C.Plugins.CapacitorPluginMlKitTextRecognition : null;
};

/** Which reader this phone has: 'mlkit', 'textdetector', 'web', or null (type the name). */
export function readerKind() {
  if (nativeOcr()) return 'mlkit';
  if (typeof globalThis.TextDetector === 'function') return 'textdetector';
  if (globalThis.Capacitor?.isNativePlatform?.()) return null; // iOS app: not yet
  return globalThis.navigator?.onLine ? 'web' : null;
}

const blobToBase64 = (blob) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(',')[1]);
  r.onerror = rej; r.readAsDataURL(blob);
});

const TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
let tessLoading = null;
function loadTesseract() {
  if (globalThis.Tesseract) return Promise.resolve(globalThis.Tesseract);
  tessLoading ||= new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = TESSERACT; s.crossOrigin = 'anonymous';
    s.onload = () => res(globalThis.Tesseract); s.onerror = () => { tessLoading = null; rej(new Error('Could not load the text reader.')); };
    document.head.append(s);
  });
  return tessLoading;
}

/** Recognise the text in a photo (Blob). Resolves to a string; throws if no reader works. */
export async function recognise(blob, { onProgress } = {}) {
  const kind = readerKind();
  if (kind === 'mlkit') {
    const r = await nativeOcr().detectText({ base64Image: await blobToBase64(blob), rotation: 0 });
    return r.text || '';
  }
  if (kind === 'textdetector') {
    const bmp = await createImageBitmap(blob);
    const found = await new globalThis.TextDetector().detect(bmp);
    return found.map((t) => t.rawValue).join('\n');
  }
  if (kind === 'web') {
    const T = await loadTesseract();
    const r = await T.recognize(blob, 'eng', { logger: (m) => m.status === 'recognizing text' && onProgress?.(m.progress) });
    return r.data.text || '';
  }
  throw Object.assign(new Error('No text reader on this phone.'), { code: 'none' });
}
