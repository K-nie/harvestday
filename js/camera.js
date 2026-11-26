// Guided camera: a full-screen live view with an outline of what to fit in the frame
// and, faintly, the last photo of the same shot so each visit lines up with the one
// before. If the live view can't start (no permission, old phone, no https), the
// phone's own camera app is used instead through a file picker.
//
// openCamera() resolves to { source } (a canvas or a File) or null when cancelled.

const OUTLINES = {
  plant: '<rect x="30" y="8" width="40" height="118" rx="10"/><path d="M50 122V22M50 60c-8-4-14-10-16-18M50 76c9-4 15-10 17-18M50 94c-8-3-13-8-15-14M50 44c6-3 10-8 11-14"/><path d="M14 124h72" stroke-dasharray="3 3"/>',
  tassel: '<path d="M50 120V64M50 64l-10-30M50 64l10-30M50 64V24M50 72l-18-22M50 72l18-22"/><circle cx="50" cy="52" r="34"/>',
  ear: '<ellipse cx="50" cy="74" rx="17" ry="38" transform="rotate(-12 50 74)"/><path d="M44 38c-6-10-6-20 0-28M50 37c0-10 3-20 9-27M47 37c-3-10-1-19 4-26"/>',
  cob: '<rect x="14" y="30" width="72" height="80" rx="6" stroke-dasharray="4 3"/><circle cx="50" cy="70" r="24"/><circle cx="50" cy="70" r="12"/>',
  bag: '<rect x="10" y="40" width="80" height="60" rx="6"/><path d="M22 62h56M22 78h40" stroke-dasharray="4 3"/>',
  card: '<rect x="26" y="44" width="48" height="52" rx="5"/><circle cx="40" cy="70" r="6"/><circle cx="60" cy="70" r="6"/>',
  spot: '<path d="M4 64h92" stroke-dasharray="4 3"/><path d="M36 8v124M64 8v124" stroke-dasharray="2 5"/>',
};

export const outlineSvg = (kind, cls = 'cam-outline') =>
  `<svg class="${cls}" viewBox="0 0 100 140" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><g fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${OUTLINES[kind] || OUTLINES.plant}</g></svg>`;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function stop(stream) { stream?.getTracks().forEach((t) => t.stop()); }

/**
 * @param {object} o
 * @param {string} o.title   what to photograph, shown on top
 * @param {string} o.how     one line of guidance
 * @param {string} o.outline key of OUTLINES
 * @param {string} [o.ghost] data URL of the previous photo of this shot
 * @param {string} [o.step]  e.g. "2 of 3"
 */
export function openCamera({ title, how, outline = 'plant', ghost = null, step = '' }) {
  return new Promise((resolve) => {
    const prevFocus = document.activeElement;
    const el = document.createElement('div');
    el.className = 'cam';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', title);
    el.innerHTML = `
      <div class="cam-top"><div><b>${esc(title)}</b>${step ? `<span>${esc(step)}</span>` : ''}</div><button type="button" class="cam-x" aria-label="Cancel">✕</button></div>
      <div class="cam-view">
        <video playsinline muted autoplay></video>
        ${ghost ? `<img class="cam-ghost" src="${ghost}" alt="">` : ''}
        ${outlineSvg(outline)}
        <div class="cam-msg" hidden></div>
      </div>
      <div class="cam-bottom">
        <p>${esc(how)}</p>
        <div class="cam-row">
          ${ghost ? '<button type="button" class="cam-side" data-ghost aria-pressed="true">Last photo<br>on</button>' : '<span class="cam-side-gap"></span>'}
          <button type="button" class="cam-shutter" aria-label="Take photo" disabled><i></i></button>
          <label class="cam-side">Phone<br>camera<input type="file" accept="image/*" capture="environment" hidden></label>
        </div>
      </div>`;
    document.body.append(el);
    document.body.classList.add('cam-open');
    const video = el.querySelector('video'), shutter = el.querySelector('.cam-shutter'), msg = el.querySelector('.cam-msg');
    const file = el.querySelector('input[type=file]');
    let stream = null, done = false;
    const finish = (val) => {
      if (done) return; done = true;
      stop(stream); el.remove(); document.body.classList.remove('cam-open');
      window.removeEventListener('popstate', onBack);
      prevFocus?.focus?.({ preventScroll: true });
      // take our history entry off first, so a sheet opened next isn't popped by it
      if (history.state?.cam) {
        window.addEventListener('popstate', () => resolve(val), { once: true });
        history.back();
      } else resolve(val);
    };
    // the phone's Back button cancels the camera
    history.pushState({ cam: true }, '');
    const onBack = () => { if (!done) { done = true; stop(stream); el.remove(); document.body.classList.remove('cam-open'); resolve(null); } };
    window.addEventListener('popstate', onBack);

    el.querySelector('.cam-x').onclick = () => finish(null);
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape') finish(null); });
    el.querySelector('[data-ghost]')?.addEventListener('click', (e) => {
      const b = e.currentTarget, on = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', String(on)); b.innerHTML = `Last photo<br>${on ? 'on' : 'off'}`;
      el.querySelector('.cam-ghost').hidden = !on;
    });
    file.onchange = () => { if (file.files[0]) finish({ source: file.files[0] }); };
    shutter.onclick = () => {
      if (!video.videoWidth) return;
      const c = document.createElement('canvas');
      c.width = video.videoWidth; c.height = video.videoHeight;
      c.getContext('2d').drawImage(video, 0, 0);
      finish({ source: c });
    };
    const fallback = (why) => {
      msg.hidden = false;
      msg.innerHTML = `<p>${esc(why)}</p><p>Tap <b>Phone camera</b> below to take the photo with your camera app.</p>`;
      el.querySelector('.cam-side:last-child').classList.add('lime');
    };
    el.querySelector('.cam-x').focus({ preventScroll: true });
    if (!navigator.mediaDevices?.getUserMedia || !globalThis.isSecureContext) { fallback('The live camera is not available here.'); return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false })
      .then((s) => {
        if (done) { stop(s); return; }
        stream = s; video.srcObject = s;
        video.onloadedmetadata = () => { shutter.disabled = false; shutter.focus({ preventScroll: true }); };
      })
      .catch((e) => fallback(e?.name === 'NotAllowedError' ? 'HarvestDay is not allowed to use the camera. You can allow it in your phone settings.' : 'The live camera could not start.'));
  });
}
