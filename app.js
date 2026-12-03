/**
 * Wedding Invitation – Application Logic
 * =======================================
 * Depends on WEDDING_CONFIG from config.js (loaded first).
 */
document.addEventListener('DOMContentLoaded', () => {
  const C = typeof WEDDING_CONFIG !== 'undefined' ? WEDDING_CONFIG : null;
  if (!C) { console.error('WEDDING_CONFIG missing'); return; }

  /* ── State ──────────────────────────────────────── */
  const state = {
    envelopeOpened: false, // every load starts with the sealed envelope
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  };

  /* ══════════════════════════════════════════════════
     LOADING SCREEN
     ══════════════════════════════════════════════════ */
  (function initLoader() {
    const el = document.getElementById('loading-screen');
    if (!el) return;
    const hide = () => {
      el.classList.add('fade-out');
      setTimeout(() => { el.style.display = 'none'; }, 600);
    };
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => setTimeout(hide, 400));
    } else {
      window.addEventListener('load', hide);
    }
    setTimeout(hide, 3000); // fallback
  })();

  /* ══════════════════════════════════════════════════
     ENVELOPE
     ══════════════════════════════════════════════════ */
  (function initEnvelope() {
    const section  = document.getElementById('envelope-section');
    const envelope = section?.querySelector('.envelope');
    const seal     = section?.querySelector('.wax-seal');
    const flap     = section?.querySelector('.envelope-flap');
    const shine    = section?.querySelector('.env-shine');
    const beam     = section?.querySelector('.env-beam');
    const rays     = section?.querySelector('.env-rays');
    const bloom    = section?.querySelector('.env-bloom');
    const white    = section?.querySelector('.env-white');
    const hero     = document.getElementById('hero-section');
    const qnav     = document.getElementById('quick-nav');
    if (!section || !envelope) return;

    // The real 3D envelope (envelope3d.js). Without WebGL2 the CSS one below stays in charge.
    const gl3d = window.createEnvelope3D?.(section, envelope) || null;
    const glState = { t: -1, rx: 10, ry: 0, lift: 0 };

    function finish() {
      const heroVid = document.getElementById('heroVideo');
      if (heroVid && heroVid.paused) heroVid.play().catch(e=>console.log('Video autoplay prevented', e));
      section.classList.add('is-done');
      document.documentElement.classList.remove('env-lock');
      setTimeout(() => { section.style.display = 'none'; gl3d?.destroy(); }, 600);
      if (qnav) { qnav.classList.remove('hidden'); qnav.classList.add('visible'); }
      showDemoNotice();
      setTimeout(warmVenue, 1800);
    }

    // The map and the venue picture load while the guest is still on the first screen,
    // not in the middle of the scroll that reaches them.
    function warmVenue() {
      const map = document.getElementById('venue-map');
      if (map) map.loading = 'eager';
      document.querySelector('.garden-image')?.decode?.().catch(() => {});
      // wake the geese's video decoder now: doing it as the picture scrolls in drops frames
      const geese = document.getElementById('geese-video');
      geese?.play().then(() => {
        const box = document.querySelector('.shared-garden-container').getBoundingClientRect();
        if (box.top > window.innerHeight || box.bottom < 0) geese.pause();
      }).catch(() => {});
    }

    // 3D presence: a slow drift on its own, leaning towards the pointer or finger
    (function tiltEnvelope() {
      if (state.reducedMotion) {
        window.addEventListener('resize', () => gl3d?.render(glState));
        return;
      }
      let aim = null, rx = 11, ry = -12;
      const lean = e => {
        const x = Math.max(-1, Math.min(1, (e.clientX / window.innerWidth) * 2 - 1));
        const y = Math.max(-1, Math.min(1, (e.clientY / window.innerHeight) * 2 - 1));
        aim = { rx: 6 - y * 13, ry: x * 20 };
      };
      section.addEventListener('pointermove', lean);
      section.addEventListener('pointerdown', lean);
      ['pointerleave', 'pointerup', 'pointercancel'].forEach(t => section.addEventListener(t, () => { aim = null; }));
      (function frame(now) {
        if (section.classList.contains('is-done')) return;
        const t = (now || 0) / 1000;
        const goal = state.envelopeOpened ? { rx: 4, ry: 0 } : aim || { rx: 10 + Math.sin(t * .9) * 4, ry: Math.sin(t * .6) * 14 };
        rx += (goal.rx - rx) * .07;
        ry += (goal.ry - ry) * .07;
        envelope.style.setProperty('--rx', rx.toFixed(2) + 'deg');
        envelope.style.setProperty('--ry', ry.toFixed(2) + 'deg');
        envelope.style.setProperty('--sheen', (50 - ry * 2.6).toFixed(1) + '%');
        Object.assign(glState, { rx: rx * .8, ry: ry * .8 });
        gl3d?.render(glState);
        requestAnimationFrame(frame);
      })();
    })();

    /* The opening, written as one function of time so every part stays in step:
       the seal is pressed and rides the flap as it peels open with a bend in the paper, light wakes
       inside, a beam rises out of it, everything turns white and the white fades into the site. */
    const PACE = 1.85;                      // the choreography below, played in about 2.9s
    const FADE_AT = 3800, FADE_MS = 1500;
    const OPEN_MS = FADE_AT + FADE_MS;
    const clamp = v => Math.max(0, Math.min(1, v));
    const span = (t, a, b) => clamp((t - a) / (b - a));
    const inOut = p => p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
    const out = p => 1 - Math.pow(1 - p, 3);
    const mix = (a, b, p) => a + (b - a) * p;

    function measure() {
      const eh = envelope.offsetHeight;
      const box = envelope.getBoundingClientRect();
      const drop = eh * .14;                                          // room for the open flap
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2 - eh / 2 + drop + eh * .16;  // the mouth of the envelope
      section.style.setProperty('--ox', x.toFixed(1) + 'px');
      section.style.setProperty('--oy', y.toFixed(1) + 'px');
      return { eh, drop, d: envelope.offsetWidth * .04 };
    }

    function pose(t, m) {
      // 1. a press on the seal; the wax holds and stays on the flap
      const press = Math.sin(span(t, 0, 340) * Math.PI);
      seal.style.transform = `translate(-50%, -50%) translateZ(${m.d * .6 - press * m.d * .45}px) scale(${1 - press * .06})`;

      // 2. the flap: a hesitant peel, a swing, a small settle; its tip lags and then catches up
      const peel = out(span(t, 420, 700)) * 22;
      const swing = inOut(span(t, 680, 1520));
      const settle = Math.sin(span(t, 1520, 1900) * Math.PI) * -6;
      const angle = peel + swing * (182 - 22) + settle;
      const bend = -Math.sin(span(t, 480, 1600) * Math.PI) * 34 + Math.sin(span(t, 1600, 2000) * Math.PI) * 7;
      const behind = span(angle, 120, 180);
      flap.style.transform = `translateZ(${mix(m.d * .85, m.d * .05, behind)}px) rotateX(${angle}deg)`;
      flap.querySelector('.flap-tip').style.transform = `rotateX(${bend}deg)`;
      const turn = Math.sin(Math.min(angle, 180) * Math.PI / 180);
      flap.style.setProperty('--shade', (1 - turn * .34 + Math.max(0, -bend) * .002).toFixed(3));
      section.classList.toggle('flap-turned', angle > 92);
      const lift = span(angle, 0, 75);
      flapShadow.style.opacity = String(1 - lift);
      flapShadow.style.transform = `translateZ(${m.d * .66}px) translateY(${lift * 9}%) scaleY(${1 + lift * .12})`;

      // 3. light wakes inside the envelope, 4. a beam rises out of it
      const lower = inOut(span(t, 420, 1600)) * m.drop;
      envelope.style.setProperty('--lift', lower.toFixed(1) + 'px');
      Object.assign(glState, { t, lift: lower });
      gl3d?.render(glState);
      shine.style.opacity = String(inOut(span(t, 1100, 1900)));
      const rise = out(span(t, 1550, 2500));
      const widen = inOut(span(t, 2450, 3300));
      beam.style.opacity = String(span(t, 1550, 1850));
      beam.style.transform = `scale(${(mix(.3, 1, rise) * mix(1, 2.6, widen)).toFixed(3)}, ${rise.toFixed(3)})`;
      rays.style.opacity = String(rise * .75);
      rays.style.transform = `rotate(${mix(-5, 5, span(t, 1550, 3600)).toFixed(2)}deg) scale(${mix(.4, 1.1, rise).toFixed(3)})`;
      bloom.style.opacity = String(span(t, 1400, 1850));
      bloom.style.transform = `scale(${(rise * .6 + Math.pow(span(t, 2350, 3400), 2) * 9).toFixed(3)})`;
      // 5. everything turns white, 6. and the white fades into the site
      white.style.opacity = String(inOut(span(t, 2750, 3450)));
      section.style.opacity = String(1 - inOut(span(t, FADE_AT, OPEN_MS)));
    }

    const flapShadow = section?.querySelector('.env-flapshadow');

    function open() {
      if (state.envelopeOpened) return;
      state.envelopeOpened = true;

      if (state.reducedMotion) { finish(); return; }

      // Remotion burst layer (assets/remotion-player.js) listens for this
      document.dispatchEvent(new CustomEvent('wedding:envelope-open'));

      section.classList.add('is-opening');
      section.style.transition = 'none';   // opacity follows pose(), frame by frame
      const m = measure();
      const start = performance.now();
      let done = false;
      const end = () => { if (done) return; done = true; pose(OPEN_MS, m); finish(); };
      (function step(now) {
        if (done) return;
        const t = ((now || start) - start) * PACE;
        if (t >= OPEN_MS) return end();
        pose(Math.max(0, t), m);
        requestAnimationFrame(step);
      })();
      setTimeout(end, OPEN_MS / PACE + 300); // rAF pauses in background tabs
    }

    // A refresh starts over: no restored scroll position and no jump to a section
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    // The page waits at the top, still, until the invitation is opened
    document.documentElement.classList.add('env-lock');
    window.scrollTo({ top: 0, behavior: 'instant' });
    envelope.addEventListener('click', open);
    envelope.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
    });
  })();

  /* ══════════════════════════════════════════════════
     HERO VIDEO LOOP
     gate-loop.mp4 blooms, holds, closes again — native `loop` is seamless.
     With reduced motion, stop once on the full bloom.
     ══════════════════════════════════════════════════ */
  (function initHeroLoop() {
    const video = document.getElementById('heroVideo');
    if (!video || !state.reducedMotion) return;
    video.addEventListener('timeupdate', function stopAtBloom() {
      if (video.currentTime < 5) return;
      video.pause();
      video.removeEventListener('timeupdate', stopAtBloom);
    });
  })();

  /* ══════════════════════════════════════════════════
     SCROLL ANIMATIONS (IntersectionObserver)
     ══════════════════════════════════════════════════ */
  (function initScrollAnimations() {
    const els = document.querySelectorAll('[data-animate]');
    if (state.reducedMotion) {
      els.forEach(el => el.classList.add('is-visible'));
      return;
    }
    const obs = new IntersectionObserver((entries, o) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          o.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    els.forEach(el => obs.observe(el));
  })();

  /* ══════════════════════════════════════════════════
     COUNTDOWN
     ══════════════════════════════════════════════════ */
  (function initCountdown() {
    const dEl = document.getElementById('cd-days');
    const hEl = document.getElementById('cd-hours');
    const mEl = document.getElementById('cd-minutes');
    const sEl = document.getElementById('cd-seconds');
    if (!dEl) return;

    // Build target date in Israel timezone regardless of visitor timezone
    function getTargetMs() {
      // Create a formatter that reports Israel time components
      const fmt = new Intl.DateTimeFormat('en-US', {
        timeZone: C.date.timezone,
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
      });
      // Target is 2027-02-24 18:00 Israel time
      // We can calculate the offset by comparing a known Date to its Israel representation
      const target = C.countdownTarget; // "2027-02-24T18:00:00"
      // Parse as "this string means Israel time"
      const parts = target.match(/(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/);
      if (!parts) return Date.now();
      // Create a temporary date to find Israel's UTC offset at that moment
      // Approximate: Feb 24 in Israel is IST (UTC+2)
      const approx = new Date(Date.UTC(+parts[1], +parts[2]-1, +parts[3], +parts[4]-2, +parts[5], +parts[6]));
      // Verify using Intl – get Israel's representation of approx
      const check = fmt.format(approx);
      const cp = check.match(/(\d{2})\/(\d{2})\/(\d{4}),?\s*(\d{2}):(\d{2}):(\d{2})/);
      if (cp) {
        const diff = (+cp[4]) - (+parts[4]); // hours difference
        return new Date(approx.getTime() - diff * 3600000).getTime();
      }
      return approx.getTime();
    }

    const targetMs = getTargetMs();

    function pad(n) { return n < 10 ? '0' + n : '' + n; }

    function tick() {
      const dist = Math.max(0, targetMs - Date.now());
      const d = Math.floor(dist / 86400000);
      const h = Math.floor((dist % 86400000) / 3600000);
      const m = Math.floor((dist % 3600000) / 60000);
      const s = Math.floor((dist % 60000) / 1000);

      update(dEl, pad(d));
      update(hEl, pad(h));
      update(mEl, pad(m));
      update(sEl, pad(s));
    }

    function update(el, val) {
      if (el.textContent === val) return;
      el.textContent = val;
      if (!state.reducedMotion) {
        el.classList.add('tick');
        setTimeout(() => el.classList.remove('tick'), 350);
      }
    }

    tick();
    setInterval(tick, 1000);
  })();

  /* ══════════════════════════════════════════════════
     TIMELINE (Scroll based progress)
     ══════════════════════════════════════════════════ */
  (function initTimeline() {
    const timelineSection = document.getElementById('timeline-container');
    const fillLine = document.getElementById('timeline-fill');
    const items = document.querySelectorAll('.timeline-item');
    if (!timelineSection || !fillLine || !items.length) return;

    // The timeline is one station: arriving fills the line and lights the hours in turn.
    fillLine.style.transition = 'transform 1.5s cubic-bezier(.4,0,.2,1) .15s';
    let timers = [];
    new IntersectionObserver(([e]) => {
      if (e.intersectionRatio >= 0.6) {
        fillLine.style.transform = 'scaleY(1)';
        timers = [...items].map((item, n) => setTimeout(() => item.classList.add('active'), 200 + n * 520));
      } else if (e.intersectionRatio === 0) {
        timers.forEach(clearTimeout);
        fillLine.style.transform = 'scaleY(0)';
        items.forEach(item => item.classList.remove('active'));
      }
    }, { threshold: [0, 0.6] }).observe(timelineSection);
  })();
  (function initCalendar() {
    const btn = document.getElementById('calendar-btn');
    const dropdown = document.getElementById('calendar-dropdown');
    const googleLink = document.getElementById('cal-google');
    const icsLink = document.getElementById('cal-ics');
    if (!btn || !dropdown) return;

    // Toggle dropdown
    btn.addEventListener('click', e => {
      e.stopPropagation();
      dropdown.classList.toggle('hidden');
    });
    document.addEventListener('click', () => dropdown.classList.add('hidden'));

    // Google Calendar link
    if (googleLink) {
      const cal = C.calendar;
      const toGCal = d => d.replace(/[-:]/g, '');
      const url = `https://calendar.google.com/calendar/render?action=TEMPLATE`
        + `&text=${encodeURIComponent(cal.title)}`
        + `&dates=${toGCal(cal.startDateTime)}/${toGCal(cal.endDateTime)}`
        + `&details=${encodeURIComponent(cal.description)}`
        + `&location=${encodeURIComponent(cal.location)}`
        + `&ctz=${C.date.timezone}`;
      googleLink.href = url;
    }

    // ICS file download
    if (icsLink) {
      icsLink.addEventListener('click', e => {
        e.preventDefault();
        const cal = C.calendar;
        // Israel is UTC+2 on the wedding date; UTC times need no timezone block in the file
        const toIcs = d => new Date(d + '+02:00').toISOString().replace(/[-:]|\.\d{3}/g, '');
        const text = s => s.replace(/([\\;,])/g, '\\$1');
        const ics = [
          'BEGIN:VCALENDAR',
          'VERSION:2.0',
          'PRODID:-//WeddingInvitation//HE',
          'BEGIN:VEVENT',
          `UID:wedding-${C.date.iso}@invitation`,
          `DTSTAMP:${toIcs(cal.startDateTime)}`,
          `DTSTART:${toIcs(cal.startDateTime)}`,
          `DTEND:${toIcs(cal.endDateTime)}`,
          `SUMMARY:${text(cal.title)}`,
          `DESCRIPTION:${text(cal.description)}`,
          `LOCATION:${text(cal.location)}`,
          'END:VEVENT',
          'END:VCALENDAR',
        ].join('\r\n');
        const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'wedding.ics';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000); // iOS reads the file after the click
      });
    }
  })();

  /* ══════════════════════════════════════════════════
     TIMELINE REVEAL
     ══════════════════════════════════════════════════ */
  // Handled by scroll animations above (timeline-item has [data-animate])

  /* ══════════════════════════════════════════════════
     GEESE VIDEO (Green Screen Removal via Canvas)
     ══════════════════════════════════════════════════ */
  (function initGeeseVideo() {
    const video = document.getElementById('geese-video');
    const canvas = document.getElementById('geese-canvas');
    if (!video || !canvas) return;
    
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let width, height;

    // Keying is per-pixel work on the main thread: half resolution, only when the
    // video has a new frame, and never more than one loop — keeps scrolling smooth.
    const lite = window.matchMedia('(pointer: coarse), (max-width: 820px)').matches;
    const MAX_W = lite ? 320 : 480;
    const STEP = 1 / (lite ? 15 : 25);
    let scrolledAt = 0;
    if (lite) window.addEventListener('scroll', () => { scrolledAt = performance.now(); }, { passive: true });
    function initDimensions() {
      if (!video.videoWidth) return;
      const k = Math.min(1, MAX_W / video.videoWidth);
      width = Math.round(video.videoWidth * k);
      height = Math.round(video.videoHeight * k);
      canvas.width = width;
      canvas.height = height;
    }

    if (video.readyState >= 1) { // HAVE_METADATA
      initDimensions();
    } else {
      video.addEventListener('loadedmetadata', initDimensions);
    }

    let looping = false;
    let lastTime = -1;
    function startLoop() {
      if (looping) return;
      looping = true;
      requestAnimationFrame(processFrame);
    }

    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          video.play().then(startLoop).catch(e => console.warn('Geese video autoplay failed', e));
        } else {
          video.pause();
        }
      });
    }, { threshold: 0.1 });
    
    observer.observe(document.querySelector('.shared-garden-container'));

    function processFrame() {
      if (video.paused || video.ended) { looping = false; return; }
      requestAnimationFrame(processFrame);
      if (!width) { initDimensions(); return; }
      if (lite && lastTime >= 0 && performance.now() - scrolledAt < 160) return; // scrolling comes first
      if (video.currentTime - lastTime >= 0 && video.currentTime - lastTime < STEP) return;
      lastTime = video.currentTime;

      ctx.drawImage(video, 0, 0, width, height);
      const frame = ctx.getImageData(0, 0, width, height);
      const px = frame.data;

      // Remove green screen
      for (let i = 0; i < px.length; i += 4) {
        const r = px[i], g = px[i + 1], b = px[i + 2];
        if (g > 150 && r < g * 0.7 && b < g * 0.7) { px[i + 3] = 0; continue; }
        // spill: take the green rim off the outlines, fading the greenest pixels
        const spill = g - Math.max(r, b);
        if (spill > 6) {
          px[i + 1] = g - spill;
          if (spill > 30) px[i + 3] = Math.max(0, 255 - (spill - 30) * 5);
        }
      }

      ctx.putImageData(frame, 0, 0);
    }
  })();

  /* ══════════════════════════════════════════════════
     VENUE NAV BUTTONS
     ══════════════════════════════════════════════════ */
  (function initVenueNav() {
    const waze = document.getElementById('btn-waze');
    const gmaps = document.getElementById('btn-gmaps');
    if (waze) waze.href = C.venue.wazeLink;
    if (gmaps) gmaps.href = C.venue.googleMapsLink;
  })();

  /* ══════════════════════════════════════════════════
     RSVP FORM
     ══════════════════════════════════════════════════ */
  (function initRSVP() {
    const form       = document.getElementById('rsvp-form');
    if (!form) return;
    const $          = id => document.getElementById(id);
    const nameIn     = $('rsvp-name');
    const phoneIn    = $('rsvp-phone');
    const notesIn    = $('rsvp-notes');
    const guestsGrp  = $('guests-group');
    const guestsIn   = $('rsvp-guests');
    const submitBtn  = $('rsvp-submit');
    const successDiv = $('rsvp-success');
    const errorDiv   = $('rsvp-error');
    const radios     = form.querySelectorAll('input[name="attending"]');
    const chips      = form.querySelectorAll('.chip');
    const steps      = form.querySelectorAll('.step');
    const card       = form.closest('.rsvp-card');
    const attendance = () => form.querySelector('input[name="attending"]:checked')?.value;

    // Phone validation (Israeli formats)
    function validPhone(v) {
      const clean = v.replace(/[\s\-()]/g, '');
      return /^(\+972|972|0)(5[0-9]|[23489]|7[0-9])\d{7}$/.test(clean);
    }

    const fields = {
      attending: { el: radios[0], box: $('attend-block'), ok: () => !!attendance(), msg: 'סמנו אם אתם מגיעים' },
      name:      { el: nameIn,  box: nameIn.closest('.rsvp-block'),  ok: () => nameIn.value.trim().length >= 2, msg: 'כתבו שם מלא, לפחות שתי אותיות' },
      phone:     { el: phoneIn, box: phoneIn.closest('.rsvp-block'), ok: () => validPhone(phoneIn.value.trim()), msg: 'מספר טלפון ישראלי, למשל 050-1234567' },
    };

    function check(key, show) {
      const f = fields[key], ok = f.ok();
      f.box.classList.toggle('is-valid', ok);
      if (ok || show) {
        f.box.classList.toggle('is-invalid', !ok);
        $('err-' + key).textContent = ok ? '' : f.msg;
        if (f.el.type !== 'radio') f.el.setAttribute('aria-invalid', String(!ok));
      }
      return ok;
    }

    [['name', nameIn], ['phone', phoneIn]].forEach(([key, el]) => {
      el.addEventListener('input', () => check(key, false));
      el.addEventListener('blur', () => { if (el.value.trim()) check(key, true); });
    });

    // Guests stepper
    function setGuests(n) {
      const v = Math.max(1, Math.min(20, Math.round(n) || 1));
      guestsIn.value = v;
      steps[0].disabled = v <= 1;
      steps[1].disabled = v >= 20;
    }
    steps.forEach(b => b.addEventListener('click', () => {
      setGuests(+guestsIn.value + +b.dataset.step);
      guestsIn.classList.remove('bump'); void guestsIn.offsetWidth; guestsIn.classList.add('bump');
    }));
    guestsIn.addEventListener('change', () => setGuests(+guestsIn.value));
    setGuests(1);

    chips.forEach(c => c.addEventListener('click', () => {
      const on = c.getAttribute('aria-pressed') !== 'true';
      c.setAttribute('aria-pressed', String(on));
      c.textContent = (on && c.dataset.on) || c.dataset.diet; // the answer sent is always data-diet
    }));

    // Attendance opens the details that only matter to those who come
    function updateAttendance() {
      const yes = attendance() === 'yes';
      guestsGrp.classList.toggle('is-open', yes);
      guestsGrp.inert = !yes;
      guestsIn.required = yes;
      if (attendance()) check('attending', false);
    }
    radios.forEach(r => r.addEventListener('change', updateAttendance));
    updateAttendance();

    function setBusy(busy) {
      submitBtn.disabled = busy;
      submitBtn.querySelector('.btn-text').textContent = busy ? 'שולחים…' : 'שליחת אישור';
      submitBtn.querySelector('.btn-spinner').classList.toggle('hidden', !busy);
    }

    form.addEventListener('submit', e => {
      e.preventDefault();
      const bad = Object.keys(fields).filter(k => !check(k, true));
      if (bad.length) {
        shake(submitBtn);
        const f = fields[bad[0]];
        f.el.focus({ preventScroll: true });
        f.box.scrollIntoView({ behavior: state.reducedMotion ? 'auto' : 'smooth', block: 'center' });
        return;
      }

      setBusy(true);
      errorDiv.classList.add('hidden');

      const yes = attendance() === 'yes';
      const diet = yes ? [...chips].filter(c => c.getAttribute('aria-pressed') === 'true').map(c => c.dataset.diet) : [];
      const data = {
        name: nameIn.value.trim(),
        phone: phoneIn.value.trim(),
        attending: yes,
        guests: yes ? +guestsIn.value : 0,
        notes: [diet.join(', '), notesIn.value.trim()].filter(Boolean).join(' | '),
        ts: new Date().toISOString(),
      };

      if (C.rsvp.backendEnabled) {
        fetch(C.rsvp.endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        })
        .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(() => showSuccess(data))
        .catch(() => showError());
      } else {
        // Demo mode
        setTimeout(() => {
          console.log('[DEMO] RSVP data:', data);
          showSuccess(data);
        }, 1200);
      }
    });

    function showSuccess(data) {
      const first = data.name.split(/\s+/)[0];
      $('success-title').textContent = data.attending ? `איזה כיף, ${first}!` : `תודה שעדכנתם, ${first}`;
      $('success-text').textContent = data.attending ? 'שמרנו לכם מקום ברחבה. נתראה בחתונה.' : 'נתגעגע אליכם ביום הגדול.';
      const rows = data.attending
        ? [['אורחים', String(data.guests)], ['מתי', `${C.date.dayOfWeek}, ${C.date.display}`], ['איפה', `${C.venue.name}, ${C.venue.city}`]]
        : [];
      $('success-summary').replaceChildren(...rows.map(([k, v]) => {
        const row = document.createElement('div');
        const dt = document.createElement('dt'), dd = document.createElement('dd');
        dt.textContent = k; dd.textContent = v;
        row.append(dt, dd);
        return row;
      }));
      $('success-actions').classList.toggle('hidden', !data.attending);
      $('success-cal').href = $('cal-google')?.href || '#';
      $('success-waze').href = C.venue.wazeLink;
      $('success-demo').classList.toggle('hidden', C.rsvp.backendEnabled);
      form.classList.add('hidden');
      card.classList.add('is-done');
      successDiv.classList.remove('hidden');
      successDiv.focus({ preventScroll: true });
      card.scrollIntoView({ behavior: state.reducedMotion ? 'auto' : 'smooth', block: 'center' });
    }
    function showError() {
      setBusy(false);
      errorDiv.classList.remove('hidden');
    }
    function shake(el) {
      el.classList.add('shake');
      setTimeout(() => el.classList.remove('shake'), 500);
    }
    $('rsvp-retry')?.addEventListener('click', () => errorDiv.classList.add('hidden'));
    $('rsvp-edit')?.addEventListener('click', () => {
      setBusy(false);
      successDiv.classList.add('hidden');
      card.classList.remove('is-done');
      form.classList.remove('hidden');
    });
  })();

  /* ══════════════════════════════════════════════════
     QUICK NAVIGATION
     ══════════════════════════════════════════════════ */
  (function initQuickNav() {
    const qnav = document.getElementById('quick-nav');
    const rsvp = document.getElementById('rsvp-section');
    if (!qnav || !rsvp) return;

    // Hide quick nav when RSVP section is visible (to not cover form)
    const obs = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          qnav.classList.add('qnav-hidden');
        } else {
          qnav.classList.remove('qnav-hidden');
        }
      });
    }, { threshold: 0.15 });
    obs.observe(rsvp);

    // Smooth scroll for nav links
    qnav.querySelectorAll('a[href^="#"]').forEach(a => {
      a.addEventListener('click', e => {
        e.preventDefault();
        const target = document.querySelector(a.getAttribute('href'));
        if (target) target.scrollIntoView({ behavior: 'smooth' });
      });
    });
  })();

  /* ══════════════════════════════════════════════════
     DEMO NOTICE
     ══════════════════════════════════════════════════ */
  function showDemoNotice() {
    if (C.rsvp.backendEnabled) return;
    const notice = document.getElementById('demo-notice');
    if (notice) notice.classList.remove('hidden');
  }

  /* ══════════════════════════════════════════════════
     HERO PARALLAX (subtle)
     ══════════════════════════════════════════════════ */
  if (!state.reducedMotion) {
    let ticking = false;
    window.addEventListener('scroll', () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const hero = document.getElementById('hero-section');
        if (hero) {
          const y = window.scrollY;
          const text = hero.querySelector('.hero-text');
          const lake = hero.querySelector('.lake-container');
          if (text) text.style.transform = `translateY(${y * 0.15}px)`;
          if (lake) lake.style.transform = `translateY(${y * -0.08}px)`;
        }
        ticking = false;
      });
    }, { passive: true });
  }
});
