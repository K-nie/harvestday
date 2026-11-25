// Copies the web app into www/ for the Android and iOS builds (Capacitor's webDir),
// and stamps the version (see scripts/version.mjs) into the web app and both native projects.
import { cpSync, rmSync, mkdirSync } from 'node:fs';
import { writeVersion } from './version.mjs';
const out = 'www';
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
for (const p of ['index.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'fonts', 'icons']) cpSync(p, `${out}/${p}`, { recursive: true });
const v = writeVersion(out);
console.log(`Web app copied to www/ (version ${v.name}, build ${v.build}, ${v.commit})`);
