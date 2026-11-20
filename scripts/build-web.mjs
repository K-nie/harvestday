// Copies the web app into www/ for the Android and iOS builds (Capacitor's webDir).
import { cpSync, rmSync, mkdirSync } from 'node:fs';
const out = 'www';
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
for (const p of ['index.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'fonts', 'icons']) cpSync(p, `${out}/${p}`, { recursive: true });
console.log('Web app copied to www/');
