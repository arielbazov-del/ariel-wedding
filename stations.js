/**
 * Station-by-station scrolling: one wheel notch, swipe or arrow key moves to the next screen.
 * The RSVP form is the exception: inside it the page scrolls freely, and stations
 * take over again only when a new gesture starts at its top or bottom edge.
 * Any other section taller than the screen gets extra stops.
 * While a text field is focused the page scrolls normally, so the keyboard never fights it.
 */
(function () {
  'use strict';
  const SECTIONS = '.scene-asset-container, .scene-invitation, #countdown-section, #timeline-section, #venue-section, #rsvp-section, #footer-section';
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const envelope = document.getElementById('envelope-section');
  const ready = () => !document.documentElement.classList.contains('env-lock') && (!envelope || envelope.style.display === 'none' || envelope.classList.contains('is-done'));
  const typing = () => !!document.activeElement?.matches?.('textarea, select, input:not([type="radio"]):not([type="checkbox"])');
  const zoomed = () => (window.visualViewport?.scale || 1) > 1.02;

  const form = document.getElementById('rsvp-section');
  // the scroll range in which the form moves freely, or null if it fits on one screen
  function freeZone() {
    if (!form) return null;
    const top = Math.round(form.getBoundingClientRect().top + window.scrollY);
    const end = top + form.offsetHeight - window.innerHeight;
    return end - top > 24 ? { top, end } : null;
  }
  const roomInForm = (dir) => {
    const z = freeZone();
    const y = window.scrollY;
    return !!z && y > z.top - 6 && y < z.end + 6 && (dir > 0 ? y < z.end - 6 : y > z.top + 6);
  };

  function stops() {
    const vh = window.innerHeight;
    const max = document.documentElement.scrollHeight - vh;
    const list = [];
    document.querySelectorAll(SECTIONS).forEach((el) => {
      const top = el.getBoundingClientRect().top + window.scrollY;
      const extra = el.offsetHeight - vh;
      list.push(top);
      if (el === form && extra > 24) list.push(top + extra); // top and bottom only: free in between
      else if (extra > 24) {
        const pages = Math.ceil(extra / (vh * 0.85));
        for (let i = 1; i <= pages; i++) list.push(top + extra * i / pages);
      }
    });
    return list.map((y) => Math.round(Math.max(0, Math.min(max, y)))).sort((a, b) => a - b);
  }

  window.weddingStops = stops; // the side thread draws one diamond per station

  let target = null;
  let since = 0;
  const moving = () => {
    if (target === null) return false;
    if (Math.abs(window.scrollY - target) < 3 || performance.now() - since > 1100) target = null;
    return target !== null;
  };
  function step(dir) {
    if (moving()) return;
    const y = window.scrollY;
    const list = stops();
    const next = dir > 0 ? list.find((s) => s > y + 8) : [...list].reverse().find((s) => s < y - 8);
    if (next === undefined) return;
    target = next;
    since = performance.now();
    window.scrollTo({ top: next, behavior: calm ? 'auto' : 'smooth' });
  }

  // A free flick that runs out of the form comes back to its edge: leaving takes a gesture of its own.
  // (Only momentum that already carried most of the way to the next station finishes the trip.)
  let freed = false;
  let touching = false;
  let settleTimer = 0;
  function settle() {
    if (!freed || touching || typing() || moving()) return;
    freed = false;
    const z = freeZone();
    const y = window.scrollY;
    if (!z || (y > z.top - 3 && y < z.end + 3)) return;
    const below = y > z.end;
    const edge = below ? z.end : z.top;
    const list = stops();
    const beyond = below ? list.find((s) => s > z.end + 8) : [...list].reverse().find((s) => s < z.top - 8);
    const next = beyond !== undefined && Math.abs(y - edge) > Math.abs(beyond - edge) * 0.6 ? beyond : edge;
    target = next;
    since = performance.now();
    window.scrollTo({ top: next, behavior: calm ? 'auto' : 'smooth' });
  }
  const settleSoon = () => { clearTimeout(settleTimer); settleTimer = setTimeout(settle, 180); };
  window.addEventListener('scroll', () => { if (freed) settleSoon(); }, { passive: true });

  // Mouse wheel and trackpad: a whole burst of events (momentum included) counts once.
  let lastWheel = 0;
  let lastSize = 0;
  let lastStep = 0;
  window.addEventListener('wheel', (e) => {
    if (!ready() || e.ctrlKey || typing()) return;
    if (!moving() && roomInForm(Math.sign(e.deltaY))) {
      lastWheel = performance.now(); // the same burst must not also jump a station at the edge
      lastSize = Math.abs(e.deltaY);
      freed = true;
      settleSoon();
      // the wheel stops at the form's edge instead of spilling past it
      const z = freeZone();
      const reach = window.scrollY + e.deltaY * (e.deltaMode === 1 ? 16 : 1);
      const edge = reach > z.end ? z.end : reach < z.top ? z.top : null;
      if (edge !== null && e.cancelable) { e.preventDefault(); window.scrollTo({ top: edge, behavior: 'instant' }); }
      return;
    }
    e.preventDefault();
    const now = performance.now();
    const size = Math.abs(e.deltaY);
    const fresh = now - lastWheel > 180 || (now - lastStep > 1200 && size > lastSize * 1.4);
    lastWheel = now;
    lastSize = size;
    if (size < 4 || !fresh || moving()) return;
    lastStep = now;
    step(Math.sign(e.deltaY));
  }, { passive: false });

  // Finger: moves as soon as the swipe is clear, once per touch.
  let from = null;
  let free = null; // decided on the first movement of each touch
  window.addEventListener('touchstart', (e) => {
    from = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    free = null;
    touching = true;
  }, { passive: true });
  const lift = (e) => { if (e.touches.length) return; touching = false; if (freed) settleSoon(); };
  window.addEventListener('touchend', lift, { passive: true });
  window.addEventListener('touchcancel', lift, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (!ready() || typing() || zoomed() || e.touches.length > 1) return;
    if (free === null && from) {
      const first = from.y - e.touches[0].clientY;
      if (!first) return;
      free = !moving() && roomInForm(Math.sign(first));
      if (free) freed = true;
    }
    if (free) return; // the browser scrolls the form itself
    if (e.cancelable) e.preventDefault();
    if (!from) return;
    const dy = from.y - e.touches[0].clientY;
    const dx = from.x - e.touches[0].clientX;
    if (Math.abs(dy) < 28 || Math.abs(dy) < Math.abs(dx)) return;
    from = null;
    step(Math.sign(dy));
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if (!ready() || typing() || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === ' ' && document.activeElement?.matches?.('button, a, input, [role="button"]')) return;
    if (document.activeElement?.matches?.('input') && e.key.startsWith('Arrow')) return;
    const dir = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1, ' ': e.shiftKey ? -1 : 1 }[e.key];
    if (!dir) return;
    if (!moving() && roomInForm(dir)) { freed = true; settleSoon(); return; }
    e.preventDefault();
    step(dir);
  });
})();
