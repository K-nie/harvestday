// Getting the phone's position for a field, asking the person first.
// In the Android and iOS apps this goes through the Capacitor Geolocation plugin,
// which shows the system permission prompt. On the web the browser shows its own.
// Errors come back with a code the screen can explain: denied, off, unavailable,
// timeout or insecure.

const native = () => {
  const C = globalThis.Capacitor;
  return C?.isNativePlatform?.() && C.Plugins?.Geolocation ? C.Plugins.Geolocation : null;
};

const fail = (code, message) => Object.assign(new Error(message || code), { code });

// 'granted', 'prompt' or 'denied', without asking; null when it can't be told.
export async function permissionState() {
  const G = native();
  try {
    if (G) {
      const p = await G.checkPermissions();
      return p.location === 'granted' || p.coarseLocation === 'granted' ? 'granted' : p.location === 'denied' ? 'denied' : 'prompt';
    }
    if (navigator.permissions?.query) return (await navigator.permissions.query({ name: 'geolocation' })).state;
  } catch { /* not supported here */ }
  return null;
}

export async function getPosition() {
  const G = native();
  if (G) {
    let p;
    try { p = await G.checkPermissions(); }
    catch (e) { throw fail(/disabled|services/i.test(e.message) ? 'off' : 'unavailable', e.message); }
    if (p.location !== 'granted' && p.coarseLocation !== 'granted') {
      // shows the system prompt; on iOS and Android it only shows once a "Don't allow" is given
      try { p = await G.requestPermissions({ permissions: ['location', 'coarseLocation'] }); }
      catch (e) { throw fail(/disabled|services/i.test(e.message) ? 'off' : 'denied', e.message); }
      if (p.location !== 'granted' && p.coarseLocation !== 'granted') throw fail('denied');
    }
    try {
      const pos = await G.getCurrentPosition({ enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
      return pos.coords;
    } catch (e) { throw fail(/timeout/i.test(e.message) ? 'timeout' : /disabled|services/i.test(e.message) ? 'off' : 'unavailable', e.message); }
  }
  if (!globalThis.isSecureContext) throw fail('insecure');
  if (!navigator.geolocation) throw fail('unavailable');
  if ((await permissionState()) === 'denied') throw fail('denied');
  return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(
    (pos) => resolve(pos.coords),
    (e) => reject(fail(e.code === 1 ? 'denied' : e.code === 3 ? 'timeout' : 'unavailable', e.message)),
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 }));
}

// Plain words for each failure, with what to do next.
export function explain(code, { app = false } = {}) {
  switch (code) {
    case 'denied': return app
      ? 'Location is turned off for HarvestDay. To use it, allow Location for HarvestDay in your phone Settings. Or type the coordinates below.'
      : 'Location is blocked for this page. Allow it in the browser settings for this site, or type the coordinates below.';
    case 'off': return 'Location is switched off on this phone. Turn it on in Settings, or type the coordinates below.';
    case 'timeout': return 'Could not find your position in time. Step outside and try again, or type the coordinates below.';
    case 'insecure': return 'This page can only use your location over a secure (https) link. Type the coordinates below.';
    default: return 'This phone did not give a location. Type the coordinates below.';
  }
}
