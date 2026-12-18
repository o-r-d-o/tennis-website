/* =========================================================
   Ordo · tennis site — page logic
   (the 3D scenes live in scenes.js)
   ========================================================= */

/* ASSETS: every file the site loads. Swap these paths for hosted URLs. */
const ASSETS = (window.ASSETS = {
  heroPhoto: 'assets/hero-player.jpg',
  // lead photo on The Ordo Times front page (shown in full colour)
  paperPhoto: 'assets/paper-photo.webp',

  // Optional: a finished newspaper image for the last section (use one with an Ordo masthead).
  // Leave null to use the newspaper built in HTML.
  newspaperImage: null,

  // 3D models (.glb). Leave null to use the built-in stand-ins.
  productModel: null, // e.g. 'assets/ordo.glb'
  athleteModel: null, // e.g. 'assets/athlete.glb'

  // Clip for the "In action" section. FIFA blocks this YouTube clip from playing on
  // other websites, so the viewfinder opens it on YouTube at the start time.
  // To play footage you own here, set file (e.g. 'assets/ordo-pov.mp4'): it then plays
  // muted and loops from start to end, and poster (optional) replaces the YouTube thumbnail.
  video: { id: 'XND4YbEH_P0', start: 3, end: 18, file: null, poster: null },
});

(() => {
  'use strict';

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const root = document.documentElement;
  const body = document.body;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const hasGSAP = typeof window.gsap !== 'undefined';
  const hasST = hasGSAP && typeof window.ScrollTrigger !== 'undefined';
  if (hasST) gsap.registerPlugin(ScrollTrigger);

  const clamp01 = v => Math.max(0, Math.min(1, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const tween = (ms, fn, ease = easeOut) => new Promise(done => {
    const t0 = performance.now();
    const step = now => {
      const t = clamp01((now - t0) / ms);
      fn(ease(t));
      if (t < 1) requestAnimationFrame(step); else done();
    };
    requestAnimationFrame(step);
  });

  if (!finePointer) root.classList.add('is-touch');
  root.classList.add('intro-js'); // main.js runs the intro, so the CSS failsafe is not needed
  // always start at the top, so the opening animation and the hero line up
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

  /* ---------- apply ASSETS ---------- */
  $$('[data-asset]').forEach(el => {
    const v = ASSETS[el.dataset.asset];
    if (v && el.getAttribute('src') !== v) el.setAttribute('src', v);
  });

  /* =========================================================
     Smooth scrolling (Lenis) + anchor links
     ========================================================= */
  let lenis = null;
  if (!reduceMotion && window.Lenis) {
    lenis = new Lenis({ lerp: 0.09, smoothWheel: true });
    if (hasGSAP) {
      if (hasST) lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add(t => lenis.raf(t * 1000));
      gsap.ticker.lagSmoothing(0);
    } else {
      const raf = t => { lenis.raf(t); requestAnimationFrame(raf); };
      requestAnimationFrame(raf);
    }
  }

  function scrollToTarget(target, { offset = 0, onDone } = {}) {
    if (lenis) {
      lenis.scrollTo(target, { offset, duration: 1.6, easing: t => 1 - Math.pow(1 - t, 4), onComplete: onDone });
      return;
    }
    const y = typeof target === 'number' ? target : target.getBoundingClientRect().top + scrollY + offset;
    window.scrollTo({ top: y, behavior: reduceMotion ? 'auto' : 'smooth' });
    if (onDone) setTimeout(onDone, reduceMotion ? 0 : 900);
  }

  const finale = $('#finale');
  const finaleEndY = () => finale.offsetTop + finale.offsetHeight - innerHeight;
  function goToStay() {
    scrollToTarget(finaleEndY(), { onDone: () => { const i = $('#stayEmail'); if (i) i.focus({ preventScroll: true }); } });
  }

  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || a.id === 'logo') return;
    const id = a.getAttribute('href').slice(1);
    e.preventDefault();
    if (!id) return; // placeholder links
    if (id === 'stay') return goToStay();
    const t = document.getElementById(id);
    if (t) scrollToTarget(t, { offset: id === 'features' ? -110 : 0 });
  });

  /* ---------- nav background after scrolling ---------- */
  const nav = $('#nav');
  const onScrollNav = () => nav.classList.toggle('is-scrolled', scrollY > 40);
  addEventListener('scroll', onScrollNav, { passive: true });
  onScrollNav();

  /* =========================================================
     Effects: balls, chalk dust, shake
     ========================================================= */
  const fx = $('#fx');
  const fxDust = $('#fxDust');

  function makeBall(size) {
    const d = document.createElement('div');
    d.className = 'fx-ball';
    d.style.width = d.style.height = size + 'px';
    d.style.marginLeft = d.style.marginTop = -size / 2 + 'px';
    d.innerHTML = '<svg viewBox="0 0 100 100"><use href="#ball-art"/></svg>';
    fx.appendChild(d);
    return d;
  }

  function dustBurst(x, y, { count = 16, spread = 90, size = 6, dir = null, arc = 1.8, felt = 0 } = {}) {
    for (let i = 0; i < count; i++) {
      const p = document.createElement('span');
      p.className = Math.random() < felt ? 'dust dust--felt' : 'dust';
      const s = size * (0.35 + Math.random());
      p.style.width = p.style.height = s + 'px';
      p.style.left = x + 'px';
      p.style.top = y + 'px';
      fxDust.appendChild(p);
      const ang = dir === null ? Math.random() * Math.PI * 2 : dir + (Math.random() - 0.5) * arc;
      const dist = spread * (0.3 + Math.random() * 0.9);
      const dx = Math.cos(ang) * dist;
      const dy = Math.sin(ang) * dist + spread * 0.15;
      const anim = p.animate(
        [
          { transform: 'translate(-50%,-50%) scale(1)', opacity: 0.95 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(${0.25 + Math.random() * 0.5})`, opacity: 0 },
        ],
        { duration: 650 + Math.random() * 750, easing: 'cubic-bezier(.12,.7,.2,1)', fill: 'forwards' }
      );
      anim.onfinish = () => p.remove();
    }
  }

  function ballMark(x, y) {
    const m = document.createElement('span');
    m.className = 'ball-mark';
    m.style.left = x + 'px';
    m.style.top = y + 'px';
    fxDust.appendChild(m);
    m.animate(
      [{ transform: 'scale(.3)', opacity: 0.9 }, { transform: 'scale(1)', opacity: 0.7, offset: 0.25 }, { transform: 'scale(1.15)', opacity: 0 }],
      { duration: 1500, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'forwards' }
    ).onfinish = () => m.remove();
  }

  // a jolt that dies away: each kick is smaller than the one before
  function shake(els, amp = 6, duration = 160) {
    const kicks = [[-1, 0.5], [0.85, -0.65], [-0.6, 0.45], [0.4, -0.3], [-0.2, 0.15]];
    const frames = [{ translate: '0 0' }, ...kicks.map(([x, y]) => ({ translate: `${x * amp}px ${y * amp}px` })), { translate: '0 0' }];
    els.forEach(el => el.animate(frames, { duration, easing: 'linear' }));
  }

  // the moment of contact: a white flash and two rings racing out from the hit
  function impactBurst(x, y, size) {
    const flash = document.createElement('span');
    flash.className = 'impact-flash';
    flash.style.cssText = `left:${x}px;top:${y}px;width:${size * 5}px;height:${size * 5}px`;
    fxDust.appendChild(flash);
    flash.animate(
      [{ transform: 'translate(-50%,-50%) scale(.35)', opacity: 1 }, { transform: 'translate(-50%,-50%) scale(1.25)', opacity: 0 }],
      { duration: 320, easing: 'cubic-bezier(.1,.8,.3,1)', fill: 'forwards' }
    ).onfinish = () => flash.remove();
    [[7.5, 0, 'impact-ring'], [5, 70, 'impact-ring impact-ring--felt']].forEach(([k, delay, cls]) => {
      const ring = document.createElement('span');
      ring.className = cls;
      ring.style.cssText = `left:${x}px;top:${y}px;width:${size * k}px;height:${size * k}px`;
      fxDust.appendChild(ring);
      ring.animate(
        [{ transform: 'translate(-50%,-50%) scale(.15)', opacity: 1 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 0 }],
        { duration: 560, delay, easing: 'cubic-bezier(.15,.75,.3,1)', fill: 'both' }
      ).onfinish = () => ring.remove();
    });
  }

  /* =========================================================
     Opening animation: ball hits the logo into the nav bar
     ========================================================= */
  const logo = $('#logo');
  const intro = $('#intro');
  const hero = $('#hero');
  let heroRevealed = false;

  function revealHero() {
    if (heroRevealed) return;
    heroRevealed = true;
    hero.classList.add('is-revealed');
  }

  function finishIntro() {
    body.classList.remove('is-intro');
    body.classList.add('intro-done');
    // the hero photo stays in full colour from here on
    hero.classList.add('is-colour');
    hero.classList.remove('is-flooding');
    // let the last bits of chalk and felt land before dust goes back to its usual blend
    setTimeout(() => fxDust.classList.remove('is-plain'), 1600);
    if (intro) intro.remove();
    if (hasGSAP) gsap.set(logo, { clearProps: 'transform,opacity,filter' });
    $$('.fx-ball', fx).forEach(b => b.remove());
    if (lenis) lenis.start();
    revealHero();
    if (hasST) ScrollTrigger.refresh();
  }

  function runIntro() {
    if (reduceMotion || !hasGSAP || !intro) { finishIntro(); return; }

    body.classList.add('is-intro');
    if (lenis) lenis.stop();
    window.scrollTo(0, 0);

    const r = logo.getBoundingClientRect();
    const vw = innerWidth, vh = innerHeight;
    const cx = vw / 2, cy = vh / 2;
    const S = Math.min(vw * 0.5, 640) / r.width;            // logo scale while it sits in the middle
    const startX = cx - (r.left + r.width / 2);
    const startY = cy - (r.top + r.height / 2);
    gsap.set(logo, { x: startX, y: startY, scale: S * 0.92, opacity: 0, filter: 'blur(10px)', transformOrigin: '50% 55%' });

    const narrow = vw < 700;
    const ballSize = Math.round(Math.max(narrow ? 62 : 56, Math.min(92, vw * 0.064)));
    const ball = makeBall(ballSize);
    ball.classList.add('fx-ball--intro');
    const halfW = (r.width * S) / 2;
    // contact point: the right edge of the final "o"
    const hit = { x: cx + halfW * 0.93 + ballSize * 0.3, y: cy + r.height * S * 0.06 };
    // on narrow screens there is little room to the right, so the ball is lobbed in
    // from low on the right edge, high over the logo, and drops onto it
    const from = narrow
      ? { x: vw + ballSize, y: cy + vh * 0.34 }
      : { x: vw + ballSize * 1.5, y: cy + vh * 0.16 };
    const ctrl = narrow
      ? { x: hit.x + (from.x - hit.x) * 0.55, y: hit.y - vh * 0.42 }
      : { x: (from.x + hit.x) / 2 + vw * 0.04, y: Math.min(from.y, hit.y) - vh * 0.3 };
    const flight = { t: 0 };
    let trailTick = 0;
    const placeBall = () => {
      const t = flight.t, u = 1 - t;
      const x = u * u * from.x + 2 * u * t * ctrl.x + t * t * hit.x;
      const y = u * u * from.y + 2 * u * t * ctrl.y + t * t * hit.y;
      gsap.set(ball, { x, y });
      // a short fading trail behind the ball, so its path reads at a glance
      if (t > 0 && t < 0.97 && ++trailTick % 2 === 0 && x < vw + ballSize / 2) {
        const g = makeBall(ballSize);
        g.classList.add('fx-ghost');
        gsap.set(g, { x, y, rotation: gsap.getProperty(ball, 'rotation') });
        g.animate([{ opacity: 0.32 }, { opacity: 0 }], { duration: 300, easing: 'ease-out', fill: 'forwards' }).onfinish = () => g.remove();
      }
    };
    placeBall();

    const impact = () => {
      fxDust.classList.add('is-plain');
      const cx0 = hit.x - ballSize * 0.45;
      impactBurst(cx0, hit.y, ballSize);
      dustBurst(cx0, hit.y, { count: 48, spread: Math.max(150, ballSize * 3.4), size: 8, dir: 0, arc: 2.8, felt: 0.4 });
      dustBurst(cx0, hit.y, { count: 20, spread: Math.max(90, ballSize * 1.8), size: 5, felt: 0.4 });
      shake([nav, fx], narrow ? 14 : 18, 340);
    };

    // colour: the hit opens a hole in the black screen that grows out from the point of
    // impact, and the photo's real colour floods out just behind its edge
    const origin = { x: hit.x - ballSize * 0.45, y: hit.y };
    const band = Math.round(Math.min(vw, vh) * 0.14);       // the grey ring between black and colour
    const reach = Math.hypot(Math.max(origin.x, vw - origin.x), Math.max(origin.y, vh - origin.y)) + band + 200;
    const open = { r: 0 };
    const setOpen = () => {
      intro.style.setProperty('--hole', open.r.toFixed(1) + 'px');
      hero.style.setProperty('--flood', (open.r - band).toFixed(1) + 'px');
    };
    const startOpen = () => {
      [intro, hero].forEach(el => {
        el.style.setProperty('--hx', origin.x.toFixed(1) + 'px');
        el.style.setProperty('--hy', origin.y.toFixed(1) + 'px');
      });
      setOpen();
      intro.classList.add('is-opening');
      hero.classList.add('is-flooding');
    };

    // timeline (seconds): logo appears and holds in the middle, the ball flies in from the
    // right and hits it, then the logo flies up to the top left while the colour opens up
    // the ball comes in faster and accelerates into the logo; at contact everything
    // freezes for a split second (HOLD) so the hit lands hard, then the ball climbs away
    const T_IN = 0, T_BALL = 1.05, FLY = narrow ? 0.8 : 0.66, T_HIT = T_BALL + FLY, HOLD = 0.09;
    const T_AWAY = T_HIT + HOLD, T_LOGO = T_AWAY + 0.03, T_OPEN = T_HIT + 0.05;
    const RISE = 0.5;                                         // how long the ball takes to climb after the hit
    const tl = gsap.timeline({ onComplete: finishIntro });
    tl.to(logo, { opacity: 1, scale: S, filter: 'blur(0px)', duration: 0.8, ease: 'power2.out' }, T_IN)
      .to(flight, { t: 1, duration: FLY, ease: 'power2.in', onUpdate: placeBall }, T_BALL)
      .to(ball, { rotation: -720, duration: FLY, ease: 'power1.in' }, T_BALL)
      // impact: flash, rings, dust, a hard squash and a heavy shake
      .add(impact, T_HIT)
      .to(ball, { scaleX: 0.44, scaleY: 1.5, duration: 0.045, ease: 'power3.out' }, T_HIT)
      .to(ball, { scaleX: 1, scaleY: 1, duration: 0.5, ease: 'elastic.out(1.1, 0.4)' }, T_AWAY)
      .to(logo, { x: startX - Math.min(90, vw * 0.07), rotation: -12, scaleX: S * 0.88, scaleY: S * 1.04, duration: 0.06, ease: 'power3.out' }, T_HIT)
      // the same logo flies up into its place at the top left
      .to(logo, { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0, duration: 1, ease: 'power3.inOut' }, T_LOGO)
      // the ball climbs away, a touch slower, then drops out of the frame
      .to(ball, { x: `+=${narrow ? vw * 0.06 : vw * 0.2}`, duration: RISE + 0.75, ease: 'power2.out' }, T_AWAY)
      .to(ball, { y: `-=${vh * 0.18}`, duration: RISE, ease: 'power2.out' }, T_AWAY)
      .to(ball, { y: vh + ballSize * 2, duration: 0.75, ease: 'power2.in' }, T_AWAY + RISE)
      .to(ball, { rotation: '+=540', duration: RISE + 0.75, ease: 'power1.out' }, T_AWAY)
      // the black screen opens from the hit, and colour floods in as the ball climbs
      .add(startOpen, T_OPEN)
      .to(open, { r: reach, duration: 1.3, ease: 'power1.in', onUpdate: setOpen }, T_OPEN)
      .add(revealHero, T_HIT + 0.75);

    // skip only on purpose: the Skip button, Esc, Enter or Space (a stray click no longer skips it)
    const skip = () => { if (tl.isActive()) tl.progress(1); };
    const skipBtn = $('#introSkip');
    if (skipBtn) skipBtn.addEventListener('click', skip, { once: true });
    const onKey = e => { if (['Escape', 'Enter', ' '].includes(e.key)) { removeEventListener('keydown', onKey); skip(); } };
    addEventListener('keydown', onKey);
    setTimeout(() => { if (!body.classList.contains('intro-done')) tl.progress(1); }, 9000); // failsafe
  }

  // start the intro only once the page is on screen and the logo font has loaded,
  // so it never plays (or gets skipped) in a hidden tab
  function startIntro() {
    const fontsReady = document.fonts && document.fonts.ready
      ? Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))])
      : Promise.resolve();
    const whenVisible = () => new Promise(res => {
      if (document.visibilityState === 'visible') return res();
      const onVis = () => {
        if (document.visibilityState !== 'visible') return;
        document.removeEventListener('visibilitychange', onVis);
        res();
      };
      document.addEventListener('visibilitychange', onVis);
    });
    // when the site is shown inside another page (like a shared link viewer), wait until
    // it is actually on screen and drawing frames, so the ball hit is never played unseen
    const whenOnScreen = () => new Promise(res => {
      const io = new IntersectionObserver(([en]) => {
        if (!en.isIntersecting) return;
        io.disconnect();
        res();
      }, { threshold: 0.5 });
      io.observe(intro || document.body);
    });
    const whenDrawing = () => new Promise(res => {
      let last = 0, steady = 0;
      const tick = now => {
        steady = last && now - last < 100 ? steady + 1 : 0;
        last = now;
        if (steady >= 3) res(); else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    fontsReady.then(whenVisible).then(whenOnScreen).then(whenDrawing).then(() => runIntro());
  }

  /* logo click: back to top + a short replay of the ball hit */
  let replaying = false;
  logo.addEventListener('click', e => {
    e.preventDefault();
    scrollToTarget(0);
    if (reduceMotion || !hasGSAP || replaying || body.classList.contains('is-intro')) return;
    replaying = true;
    const r = logo.getBoundingClientRect();
    const size = 22;
    const ball = makeBall(size);
    const hit = { x: r.right + size * 0.35, y: r.top + r.height * 0.55 };
    const from = { x: hit.x + Math.min(380, innerWidth * 0.45), y: hit.y + 70 };
    const ctrl = { x: (from.x + hit.x) / 2, y: hit.y - 70 };
    const f = { t: 0 };
    const place = () => {
      const t = f.t, u = 1 - t;
      gsap.set(ball, { x: u * u * from.x + 2 * u * t * ctrl.x + t * t * hit.x, y: u * u * from.y + 2 * u * t * ctrl.y + t * t * hit.y });
    };
    place();
    gsap.timeline({ onComplete: () => { ball.remove(); replaying = false; } })
      .to(f, { t: 1, duration: 0.42, ease: 'none', onUpdate: place }, 0)
      .to(ball, { rotation: -300, duration: 0.42, ease: 'none' }, 0)
      .add(() => { dustBurst(hit.x - 6, hit.y, { count: 12, spread: 40, size: 4, dir: 0, arc: 2.4 }); shake([nav], 3); }, 0.42)
      .to(ball, { scaleX: 0.6, scaleY: 1.3, duration: 0.05 }, 0.42)
      .to(ball, { scaleX: 1, scaleY: 1, duration: 0.3, ease: 'elastic.out(1,.5)' }, 0.47)
      .fromTo(logo, { rotation: 0, x: 0 }, { keyframes: [{ x: -7, rotation: -7, duration: 0.08 }, { x: 0, rotation: 0, duration: 0.6, ease: 'elastic.out(1,.35)' }] }, 0.42)
      .to(ball, { x: `+=${120}`, duration: 0.8, ease: 'power1.out' }, 0.45)
      .to(ball, { y: `-=${40}`, duration: 0.2, ease: 'power2.out' }, 0.45)
      .to(ball, { y: innerHeight + 60, duration: 0.7, ease: 'power2.in' }, 0.65);
  });

  /* =========================================================
     Hero: colour spotlight, slow push-in, cursor parallax
     ========================================================= */
  const heroMedia = $('#heroMedia');
  const heroColor = $('#heroColor');
  const spot = { x: innerWidth * 0.55, y: innerHeight * 0.4, tx: innerWidth * 0.55, ty: innerHeight * 0.4, r: 0, tr: 0 };
  const par = { x: 0, y: 0, tx: 0, ty: 0 };
  let heroVisible = true;
  const heroStart = performance.now();

  function spotTo(e) {
    const rect = heroColor.getBoundingClientRect();
    spot.tx = e.clientX - rect.left;
    spot.ty = e.clientY - rect.top;
  }
  hero.addEventListener('pointermove', e => {
    spotTo(e);
    if (e.pointerType === 'mouse') {
      spot.tr = 130;
      par.tx = e.clientX / innerWidth - 0.5;
      par.ty = e.clientY / innerHeight - 0.5;
    }
  });
  hero.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { spot.tr = 0; par.tx = par.ty = 0; } });
  // touch: press and hold reveals colour
  hero.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') return;
    spotTo(e);
    spot.x = spot.tx; spot.y = spot.ty;
    spot.tr = 115;
  });
  ['pointerup', 'pointercancel'].forEach(t => hero.addEventListener(t, e => { if (e.pointerType !== 'mouse') spot.tr = 0; }));
  hero.addEventListener('contextmenu', e => { if (e.target.closest('.hero-media')) e.preventDefault(); });

  new IntersectionObserver(([en]) => { heroVisible = en.isIntersecting; }).observe(hero);

  function heroTick(now) {
    if (!heroVisible) return;
    spot.x = lerp(spot.x, spot.tx, 0.2);
    spot.y = lerp(spot.y, spot.ty, 0.2);
    spot.r = lerp(spot.r, spot.tr, 0.12);
    heroColor.style.setProperty('--mx', spot.x.toFixed(1) + 'px');
    heroColor.style.setProperty('--my', spot.y.toFixed(1) + 'px');
    heroColor.style.setProperty('--r', spot.r.toFixed(1) + 'px');
    if (reduceMotion) return;
    par.x = lerp(par.x, par.tx, 0.05);
    par.y = lerp(par.y, par.ty, 0.05);
    const push = 1 + 0.06 * easeInOut(clamp01((now - heroStart) / 24000));
    heroMedia.style.setProperty('--px', (-par.x * 22).toFixed(2) + 'px');
    heroMedia.style.setProperty('--py', (-par.y * 14).toFixed(2) + 'px');
    heroMedia.style.setProperty('--push', push.toFixed(4));
  }

  // hero drifts slower than the page as you scroll away
  if (hasST && !reduceMotion) {
    gsap.to(heroMedia, { yPercent: 14, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true } });
    gsap.to('.hero-content', { yPercent: -20, opacity: 0.2, ease: 'none', scrollTrigger: { trigger: hero, start: 'center center', end: 'bottom top', scrub: true } });
  }

  /* =========================================================
     Text reveals
     ========================================================= */
  function splitWords(el) {
    let i = 0;
    const walk = node => {
      Array.from(node.childNodes).forEach(child => {
        if (child.nodeType === 3) {
          const frag = document.createDocumentFragment();
          child.textContent.split(/(\s+)/).forEach(part => {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
            const w = document.createElement('span');
            w.className = 'w';
            const wi = document.createElement('span');
            wi.className = 'wi';
            wi.style.setProperty('--i', i++);
            wi.textContent = part;
            w.appendChild(wi);
            frag.appendChild(w);
          });
          child.replaceWith(frag);
        } else if (child.nodeType === 1) {
          walk(child);
        }
      });
    };
    walk(el);
  }
  $$('.reveal-words').forEach(splitWords);

  const revealIO = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (!en.isIntersecting) return;
      en.target.classList.add('is-in');
      revealIO.unobserve(en.target);
    });
  }, { threshold: 0.18, rootMargin: '0px 0px -6% 0px' });
  $$('.reveal, .reveal-words').forEach(el => revealIO.observe(el));

  /* =========================================================
     Custom cursor + magnetic buttons + chalk puffs
     ========================================================= */
  const cursor = $('#cursor');
  const cursorLabel = $('#cursorLabel');
  const cur = { x: -100, y: -100, cx: -100, cy: -100 };

  if (finePointer) {
    root.classList.add('has-cursor');
    addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse') return;
      cur.x = e.clientX; cur.y = e.clientY;
      const inFrame = e.target.closest && e.target.closest('.vf-frame') && $('#vfFrame iframe');
      cursor.classList.toggle('is-visible', !inFrame);
    }, { passive: true });
    document.documentElement.addEventListener('mouseleave', () => cursor.classList.remove('is-visible'));
    addEventListener('blur', () => cursor.classList.remove('is-visible'));
    addEventListener('pointerover', e => {
      const t = e.target;
      const link = t.closest('a, button, input, label, .feature');
      const lab = t.closest('[data-cursor]');
      if (lab && !link) {
        cursor.classList.add('is-label');
        cursorLabel.textContent = lab.dataset.cursor;
      } else {
        cursor.classList.remove('is-label');
      }
      cursor.classList.toggle('is-link', !!link && !t.closest('input'));
    });
    addEventListener('pointerdown', () => cursor.classList.add('is-down'));
    addEventListener('pointerup', () => cursor.classList.remove('is-down'));

    if (!reduceMotion) {
      $$('.magnetic').forEach(btn => {
        btn.addEventListener('pointermove', e => {
          const r = btn.getBoundingClientRect();
          const dx = e.clientX - (r.left + r.width / 2);
          const dy = e.clientY - (r.top + r.height / 2);
          btn.style.transform = `translate(${dx * 0.28}px, ${dy * 0.38}px)`;
        });
        btn.addEventListener('pointerleave', () => { btn.style.transform = ''; });
      });
    }
  }

  function cursorTick() {
    if (!finePointer) return;
    cur.cx = lerp(cur.cx, cur.x, 0.24);
    cur.cy = lerp(cur.cy, cur.y, 0.24);
    cursor.style.transform = `translate3d(${cur.cx.toFixed(1)}px, ${cur.cy.toFixed(1)}px, 0)`;
  }

  document.addEventListener('click', e => {
    if (body.classList.contains('is-intro')) return;
    if (e.target.closest('a, button, input, label, form, canvas, iframe, .vf-frame, .paper, .stage, .product-stage')) return;
    ballMark(e.clientX, e.clientY);
    dustBurst(e.clientX, e.clientY, { count: 12, spread: 36, size: 4 });
  });

  /* =========================================================
     Scoreboard: LOVE · 15 · 30 · 40 · GAME
     ========================================================= */
  const SCORES = ['LOVE', '15', '30', '40', 'GAME'];
  const SECTIONS = ['hero', 'player', 'product', 'action', 'finale'].map(id => document.getElementById(id));
  const scoreBtn = $('#score');
  const scoreValue = $('#scoreValue');
  const scoreDots = $$('.score-dots i');
  let scoreIdx = 0;

  function setScore(i) {
    if (i === scoreIdx || i < 0) return;
    scoreIdx = i;
    scoreDots.forEach((d, k) => { d.classList.toggle('is-on', k < i); d.classList.toggle('is-current', k === i); });
    if (reduceMotion) { scoreValue.textContent = SCORES[i]; return; }
    scoreValue.animate([{ transform: 'rotateX(0deg)', opacity: 1 }, { transform: 'rotateX(90deg)', opacity: 0.2 }], { duration: 150, easing: 'ease-in' })
      .onfinish = () => {
        scoreValue.textContent = SCORES[i];
        scoreValue.animate([{ transform: 'rotateX(-90deg)', opacity: 0.2 }, { transform: 'rotateX(0deg)', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2,.9,.3,1.3)' });
      };
  }
  scoreDots[0].classList.add('is-current');
  const scoreIO = new IntersectionObserver(entries => {
    entries.forEach(en => { if (en.isIntersecting) setScore(SECTIONS.indexOf(en.target)); });
  }, { rootMargin: '-50% 0px -50% 0px' });
  SECTIONS.forEach(s => scoreIO.observe(s));
  scoreBtn.addEventListener('click', () => {
    const next = SECTIONS[scoreIdx + 1];
    if (next) scrollToTarget(next); else scrollToTarget(0);
  });

  /* =========================================================
     Feature tiles
     ========================================================= */
  function sector(cx, cy, r, deg) {
    if (deg < 0.5) return `M${cx} ${cy}Z`;
    const a1 = ((-90 - deg / 2) * Math.PI) / 180;
    const a2 = ((-90 + deg / 2) * Math.PI) / 180;
    const x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
    const x2 = cx + r * Math.cos(a2), y2 = cy + r * Math.sin(a2);
    return `M${cx} ${cy}L${x1.toFixed(2)} ${y1.toFixed(2)}A${r} ${r} 0 ${deg > 180 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}Z`;
  }

  const VIZ = {
    battery(tile) {
      const fill = $('.bat-fill', tile), num = $('.count', tile);
      return tween(1300, t => { fill.setAttribute('width', (86 * t).toFixed(1)); num.textContent = Math.round(10 * t); }, easeInOut);
    },
    fov(tile) {
      const arc = $('.fov-arc', tile), num = $('.count', tile);
      return tween(1300, t => { arc.setAttribute('d', sector(60, 64, 52, 110 * t)); num.textContent = Math.round(110 * t); }, easeInOut);
    },
    shot(tile) {
      const ball = $('.shot-ball', tile), shadow = $('.shot-shadow', tile), trail = $('.shot-trail', tile), target = $('.shot-target', tile);
      const P0 = [24, 60], P1 = [50, -8], P2 = [80, 19];
      target.classList.remove('is-hit');
      return tween(1000, t => {
        const u = 1 - t;
        ball.setAttribute('cx', (u * u * P0[0] + 2 * u * t * P1[0] + t * t * P2[0]).toFixed(2));
        ball.setAttribute('cy', (u * u * P0[1] + 2 * u * t * P1[1] + t * t * P2[1]).toFixed(2));
        shadow.setAttribute('cx', lerp(P0[0], P2[0], t).toFixed(2));
        shadow.setAttribute('cy', lerp(P0[1], P2[1], t).toFixed(2));
        trail.style.strokeDashoffset = (1 - t).toFixed(3);
      }, t => t).then(() => { void target.getBoundingClientRect(); target.classList.add('is-hit'); });
    },
    mics() { return Promise.resolve(); },
  };

  const tiles = $$('.feature');
  let activeFeature = null;
  function activateFeature(key) {
    if (key === activeFeature) return;
    activeFeature = key;
    tiles.forEach(t => {
      const on = t.dataset.feature === key;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (key) VIZ[key]($(`.feature[data-feature="${key}"]`));
    document.dispatchEvent(new CustomEvent('ordo:feature', { detail: key }));
  }
  tiles.forEach(tile => {
    const key = tile.dataset.feature;
    tile.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') activateFeature(key); });
    tile.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') activateFeature(null); });
    tile.addEventListener('focus', () => activateFeature(key));
    tile.addEventListener('blur', () => { if (activeFeature === key) activateFeature(null); });
    tile.addEventListener('click', e => {
      if (e.pointerType === 'mouse') return;
      activateFeature(activeFeature === key ? null : key);
    });
  });
  // play every visual once when the tiles first come into view
  new IntersectionObserver((entries, io) => {
    if (!entries[0].isIntersecting) return;
    io.disconnect();
    tiles.forEach((t, i) => setTimeout(() => { const k = t.dataset.feature; if (activeFeature !== k) VIZ[k](t); }, 250 + i * 160));
  }, { threshold: 0.35 }).observe($('#features'));

  /* =========================================================
     In action: the FIFA clip. FIFA blocks it from playing inside other
     websites, so the viewfinder opens it on YouTube at 0:03.
     Set ASSETS.video.file to play your own footage here instead.
     ========================================================= */
  const V = ASSETS.video;
  const viewfinder = $('#viewfinder');
  const vfFrame = $('#vfFrame');
  const vfPoster = $('#vfPoster');
  const vfPosterImg = $('#vfPosterImg');
  const vfTc = $('#vfTc');
  let vfVisible = false;
  let vfVideo = null;
  const vfStart = performance.now();

  vfPoster.href = `https://www.youtube.com/watch?v=${V.id}&t=${V.start}s`;
  const noThumb = () => viewfinder.classList.add('no-thumb');
  if (V.poster) {
    vfPosterImg.addEventListener('error', noThumb, { once: true });
    vfPosterImg.src = V.poster;
  } else {
    // YouTube's own thumbnail; where a host blocks other sites' images, a designed poster shows instead
    let triedHq = false;
    const tryHq = () => {
      if (triedHq) { noThumb(); return; }
      triedHq = true;
      vfPosterImg.src = `https://i.ytimg.com/vi/${V.id}/hqdefault.jpg`;
    };
    vfPosterImg.addEventListener('load', () => { if (vfPosterImg.naturalWidth <= 120) tryHq(); });
    vfPosterImg.addEventListener('error', tryHq);
    vfPosterImg.src = `https://i.ytimg.com/vi/${V.id}/maxresdefault.jpg`;
  }

  function videoFallback(msg) {
    vfFrame.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'vf-fallback';
    box.innerHTML = `<p></p><a class="btn btn-solid" target="_blank" rel="noopener" href="https://www.youtube.com/watch?v=${V.id}&t=${V.start}s">Watch on YouTube</a>`;
    box.querySelector('p').textContent = msg;
    vfFrame.appendChild(box);
    viewfinder.classList.remove('is-playing');
  }

  // your own clip: muted, inline, looping between start and end
  function startFileVideo() {
    const v = document.createElement('video');
    v.src = V.file;
    v.muted = true;
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.preload = 'auto';
    v.addEventListener('loadedmetadata', () => { v.currentTime = V.start || 0; v.play().catch(() => {}); });
    v.addEventListener('timeupdate', () => { if (V.end && v.currentTime >= V.end) v.currentTime = V.start || 0; });
    v.addEventListener('ended', () => { v.currentTime = V.start || 0; v.play().catch(() => {}); });
    v.addEventListener('error', () => videoFallback('The video file could not load.'));
    v.addEventListener('click', () => { v.muted = !v.muted; });
    vfFrame.appendChild(v);
    vfVideo = v;
    vfPoster.classList.add('is-hidden');
    viewfinder.classList.add('is-playing');
  }
  if (V.file) {
    vfPoster.removeAttribute('target');
    vfPoster.setAttribute('aria-label', 'Play the clip');
    vfPoster.addEventListener('click', e => { e.preventDefault(); if (!vfVideo) startFileVideo(); });
  }

  new IntersectionObserver(([en]) => {
    vfVisible = en.isIntersecting;
    // your own clip starts by itself (muted) and pauses when it scrolls away
    if (V.file && !reduceMotion) {
      if (vfVisible) { if (!vfVideo) startFileVideo(); else vfVideo.play().catch(() => {}); }
      else if (vfVideo) vfVideo.pause();
    }
  }).observe(viewfinder);
  function timecodeTick(now) {
    if (!vfVisible) return;
    const secs = vfVideo ? vfVideo.currentTime || 0 : (now - vfStart) / 1000;
    const f = Math.floor((secs % 1) * 25);
    const s = Math.floor(secs) % 60, m = Math.floor(secs / 60) % 60, h = Math.floor(secs / 3600);
    const p = n => String(n).padStart(2, '0');
    vfTc.textContent = `${p(h)}:${p(m)}:${p(s)}:${p(f)}`;
  }

  /* =========================================================
     Final section: the front page -> its photo becomes the footer background
     Scroll progress P (0..1 through the section):
       0.00-0.30  read the paper: it pans from the masthead down to the photo
       0.30-0.66  zoom into the photo until it fills the screen (blur + darken)
       0.60-0.80  the footer fades in, then stays fully on screen to the end
     ========================================================= */
  const paper = $('#paper');
  const paperTilt = $('#paperTilt');
  const paperZoom = $('#paperZoom');
  const finaleShade = $('#finaleShade');
  const siteFooter = $('#siteFooter');
  const unders = $$('.np-under');
  const coarse = !finePointer;
  let layout = null;
  let finaleP = -1;
  let finaleVisible = false;
  const tilt = { x: 0, y: 0, tx: 0, ty: 0, amount: 1 };

  if (ASSETS.newspaperImage) {
    paper.classList.add('paper--image');
    paper.innerHTML = '';
    const img = document.createElement('img');
    img.id = 'paperPhoto';
    img.alt = 'The Ordo Times: Ordo, the new wearable changing how tennis is played.';
    img.src = ASSETS.newspaperImage;
    img.addEventListener('load', () => layoutPaper());
    paper.appendChild(img);
  }

  // make each headline line fill the column width, like a real front page
  function fitHeadline() {
    const h = $('#npHeadline');
    if (!h) return;
    const lines = $$('span', h);
    h.style.fontSize = '100px';
    const avail = h.clientWidth;
    const widest = Math.max(...lines.map(l => l.scrollWidth));
    if (!widest || !avail) return;
    const max = paper.classList.contains('paper--narrow') ? 70 : 96;
    h.style.fontSize = Math.min(max, (100 * avail) / widest).toFixed(1) + 'px';
  }

  function layoutPaper() {
    const vw = innerWidth, vh = innerHeight;
    const navH = nav.offsetHeight;
    const isImage = paper.classList.contains('paper--image');
    const narrow = !isImage && vw / vh < 0.8;
    paper.classList.toggle('paper--narrow', narrow);
    const W = narrow ? 640 : 1000;
    paper.style.width = W + 'px';
    paper.style.height = '';
    let H;
    if (isImage) {
      const img = $('#paperPhoto');
      const ratio = img && img.naturalWidth ? img.naturalHeight / img.naturalWidth : 1.3;
      H = Math.round(W * ratio);
      paper.style.height = H + 'px';
    } else {
      fitHeadline();
      H = paper.offsetHeight;
    }

    // scale: a little larger than the screen so it reads as a close-up of a real paper
    const s = narrow
      ? (vw * 0.95) / W
      : Math.min(Math.max((vh * 1.12) / H, (vw * 0.6) / W), (vw * 1.08) / W);
    paper.style.transform = `scale(${s})`;
    const left = (vw - W * s) / 2;
    paperTilt.style.width = W * s + 'px';
    paperTilt.style.height = H * s + 'px';
    paperTilt.style.left = left + 'px';
    paperTilt.style.setProperty('--s', s.toFixed(4));

    // the photo, in screen pixels relative to the top-left of the scaled paper
    const target = isImage ? paper : $('.np-photo-frame');
    let x = 0, y = 0, el = target;
    while (el && el !== paper) { x += el.offsetLeft; y += el.offsetTop; el = el.offsetParent; }
    const pw = (isImage ? W : target.offsetWidth) * s;
    const ph = (isImage ? H : target.offsetHeight) * s;
    const Lx = left + (x * s) + pw / 2;
    const Ly = (y * s) + ph / 2;

    const yTop = navH + Math.min(28, vh * 0.03);           // masthead just under the nav bar
    const yPhoto = vh / 2 + navH / 4 - Ly;                  // photo centred on screen
    layout = {
      vw, vh, Lx, Ly, yTop,
      yPhoto: Math.min(yTop, yPhoto),
      Z1: Math.max(vw / pw, vh / ph) * 1.08,
    };
    finaleP = -1; // force a redraw
    updateFinale();
  }

  function renderFinale(P) {
    if (!layout) return;
    const { vw, vh, Lx, Ly, yTop, yPhoto, Z1 } = layout;
    const pan = easeInOut(clamp01(P / 0.3));
    // gentle start and finish (smoothstep), and the scale grows evenly to the eye
    // (exponentially), so the zoom moves from the first scroll instead of stalling then rushing
    const zt = clamp01((P - 0.3) / 0.36);
    const q = zt * zt * (3 - 2 * zt);
    const Z = Math.pow(Z1, q);
    const ty0 = lerp(yTop, yPhoto, pan);
    // during the zoom, move the photo's centre to the screen centre
    const tx = lerp(0, vw / 2 - Z * Lx, q);
    const ty = lerp(ty0, vh / 2 - Z * Ly, q);
    paperZoom.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${Z.toFixed(4)})`;
    const blur = ((coarse ? 3 : 5.5) * q) / Z;
    paperZoom.style.filter = q > 0.002 ? `blur(${blur.toFixed(2)}px) brightness(${(1 - 0.25 * q).toFixed(3)})` : 'none';
    unders.forEach(u => { u.style.opacity = (1 - clamp01(q * 2.2)).toFixed(3); });
    finaleShade.style.opacity = q.toFixed(3);
    // the paper can be played with while it is being read, not once it zooms away
    const quiet = q > 0.04;
    paper.classList.toggle('is-quiet', quiet);
    if (quiet) hideLoupe();
    npHint.style.opacity = (clamp01((P - 0.01) / 0.04) * (1 - clamp01((P - 0.24) / 0.06))).toFixed(3);
    tilt.amount = 1 - q;
    const f = clamp01((P - 0.6) / 0.2);
    siteFooter.style.setProperty('--f', f.toFixed(3));
    siteFooter.classList.toggle('is-live', f > 0.5);
  }

  // progress is read from the section's position every frame, so it can't drift from the scroll
  function updateFinale() {
    const r = finale.getBoundingClientRect();
    const range = r.height - innerHeight;
    const P = range > 0 ? clamp01(-r.top / range) : 1;
    if (Math.abs(P - finaleP) < 0.0002) return;
    finaleP = P;
    renderFinale(P);
  }
  new IntersectionObserver(([en]) => { finaleVisible = en.isIntersecting; if (finaleVisible) updateFinale(); }).observe(finale);

  /* ---------- playing with the paper ---------- */
  const npFrame = $('#npFrame');
  const npLoupe = $('#npLoupe');
  const npPhoto = $('#paperPhoto');
  const npHint = $('#npHint');
  const LOUPE_ZOOM = 2.6;
  let looking = false;

  let lastPt = null;        // where the mouse (or the holding finger) is, in screen pixels
  let touchLook = false;

  // screen point -> the photo frame's own pixels. The paper is zoomed, tilted in 3D and
  // scaled, so this builds the full transform and inverts it (the photo is a flat plane,
  // which makes screen -> photo a 2D projective map). Exact even while the paper leans.
  const cssMatrix = el => {
    const t = getComputedStyle(el).transform;
    return t && t !== 'none' ? new DOMMatrix(t) : new DOMMatrix();
  };
  function screenToFrame(X, Y) {
    const st = paperZoom.parentElement.getBoundingClientRect();
    const tw = paperTilt.offsetWidth / 2, th = paperTilt.offsetHeight / 2;
    let fx = 0, fy = 0, el = npFrame;
    while (el && el !== paper) { fx += el.offsetLeft; fy += el.offsetTop; el = el.offsetParent; }
    const m = new DOMMatrix().translate(st.left, st.top)
      .multiply(cssMatrix(paperZoom))
      .translate(paperTilt.offsetLeft + tw, paperTilt.offsetTop + th)
      .multiply(cssMatrix(paperTilt))
      .translate(-tw, -th)
      .multiply(cssMatrix(paper))
      .translate(fx, fy);
    const a = m.m11, b = m.m21, c = m.m41, d = m.m12, e = m.m22, f = m.m42, g = m.m14, h = m.m24, i = m.m44;
    const u = (e * i - f * h) * X - (b * i - c * h) * Y + (b * f - c * e);
    const v = -(d * i - f * g) * X + (a * i - c * g) * Y - (a * f - c * d);
    const w = (d * h - e * g) * X - (a * h - b * g) * Y + (a * e - b * d);
    return { x: u / w, y: v / w };
  }

  // magnifying glass: sits exactly under the pointer and shows the cover-fitted photo enlarged
  function placeLoupe() {
    if (!lastPt || !npPhoto || !npPhoto.naturalWidth || paper.classList.contains('is-quiet') || !clip.hidden) { hideLoupe(); return; }
    const fw = npFrame.offsetWidth, fh = npFrame.offsetHeight;   // paper pixels, before scaling
    let { x: lx, y: ly } = screenToFrame(lastPt.x, lastPt.y);
    if (touchLook) {
      lx = Math.max(0, Math.min(fw, lx));
      ly = Math.max(0, Math.min(fh, ly));
    } else if (!(lx >= 0 && lx <= fw && ly >= 0 && ly <= fh)) { hideLoupe(); return; }
    const iw = npPhoto.naturalWidth, ih = npPhoto.naturalHeight;
    const c = Math.max(fw / iw, fh / ih);
    const dw = iw * c, dh = ih * c;
    const cs = getComputedStyle(npFrame);
    const ox = (fw - dw) * (parseFloat(cs.getPropertyValue('--ox')) / 100 || 0.5);
    const oy = (fh - dh) * (parseFloat(cs.getPropertyValue('--oy')) / 100 || 0.5);
    const half = npLoupe.offsetWidth / 2;
    npLoupe.style.left = lx.toFixed(1) + 'px';
    npLoupe.style.top = ly.toFixed(1) + 'px';
    npLoupe.style.backgroundSize = `${(dw * LOUPE_ZOOM).toFixed(1)}px ${(dh * LOUPE_ZOOM).toFixed(1)}px`;
    npLoupe.style.backgroundPosition = `${(half - (lx - ox) * LOUPE_ZOOM).toFixed(1)}px ${(half - (ly - oy) * LOUPE_ZOOM).toFixed(1)}px`;
    if (!looking) {
      looking = true;
      npLoupe.style.backgroundImage = `url("${npPhoto.currentSrc || npPhoto.src}")`;
      npFrame.classList.add('is-looking');
      root.classList.add('is-magnifying');
    }
  }
  function hideLoupe() {
    if (!looking) return;
    looking = false;
    npFrame.classList.remove('is-looking');
    root.classList.remove('is-magnifying');
  }
  // touch: press and hold the photo to bring up the glass, then slide to look around
  let holdTimer = null, holdStart = null;
  npFrame.addEventListener('touchstart', e => {
    const t = e.touches[0];
    holdStart = { x: t.clientX, y: t.clientY };
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => { touchLook = true; lastPt = holdStart; placeLoupe(); }, 320);
  }, { passive: true });
  npFrame.addEventListener('touchmove', e => {
    const t = e.touches[0];
    if (touchLook) { e.preventDefault(); lastPt = { x: t.clientX, y: t.clientY }; placeLoupe(); return; }
    if (holdStart && Math.hypot(t.clientX - holdStart.x, t.clientY - holdStart.y) > 10) clearTimeout(holdTimer);
  }, { passive: false });
  ['touchend', 'touchcancel'].forEach(t => npFrame.addEventListener(t, () => {
    clearTimeout(holdTimer);
    touchLook = false;
    lastPt = null;
    hideLoupe();
  }));
  npFrame.addEventListener('contextmenu', e => e.preventDefault());

  // stories: a highlighter mark on each headline, and a click opens the story as a cutting
  const clip = $('#clip');
  const clipBody = $('#clipBody');
  const clipClose = $('#clipClose');
  let clipReturn = null;
  // (a space after each line break keeps the words apart when the breaks are hidden in the cutting)
  $$('.np-story .np-kicker, .np-story .np-big').forEach(k => { k.innerHTML = `<span class="np-hl">${k.innerHTML.replace(/<br>/g, '<br> ')}</span>`; });
  function openClip(story) {
    const copy = story.cloneNode(true);
    copy.className = 'clip-story';
    copy.removeAttribute('data-cursor');
    copy.removeAttribute('tabindex');
    copy.removeAttribute('role');
    copy.removeAttribute('aria-label');
    $$('.np-cont', copy).forEach(n => n.remove());
    clipBody.replaceChildren(copy);
    clip.hidden = false;
    requestAnimationFrame(() => requestAnimationFrame(() => clip.classList.add('is-open')));
    clipReturn = story;
    lastPt = null;
    hideLoupe();
    if (lenis) lenis.stop();
    root.classList.add('is-reading');
    clipClose.focus({ preventScroll: true });
  }
  function closeClip() {
    if (clip.hidden) return;
    clip.classList.remove('is-open');
    setTimeout(() => { clip.hidden = true; clipBody.replaceChildren(); }, 320);
    if (lenis) lenis.start();
    root.classList.remove('is-reading');
    if (clipReturn) clipReturn.focus({ preventScroll: true });
  }
  $$('.np-story').forEach(story => {
    const title = $('.np-kicker, .np-big', story);
    story.tabIndex = 0;
    story.setAttribute('role', 'button');
    story.setAttribute('aria-label', 'Read the story: ' + (title ? title.textContent.trim() : 'The Ordo Times'));
    story.addEventListener('click', () => openClip(story));
    story.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openClip(story); } });
  });
  clipClose.addEventListener('click', closeClip);
  clip.addEventListener('click', e => { if (e.target === clip) closeClip(); });
  addEventListener('keydown', e => {
    if (clip.hidden) return;
    if (e.key === 'Escape') closeClip();
    if (e.key === 'Tab') { e.preventDefault(); clipClose.focus(); } // the close button is the only control in the card
  });
  if (!finePointer) npHint.textContent = 'Hold the photo to look closer · Tap a story to read it';

  finale.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    lastPt = { x: e.clientX, y: e.clientY };
    placeLoupe();
    // the paper leans towards the cursor, but holds still while you look through the glass
    if (looking) return;
    tilt.tx = e.clientX / innerWidth - 0.5;
    tilt.ty = e.clientY / innerHeight - 0.5;
  });
  finale.addEventListener('pointerleave', e => {
    if (e.pointerType !== 'mouse') return;
    tilt.tx = tilt.ty = 0;
    lastPt = null;
    hideLoupe();
  });

  function finaleTick() {
    if (!finaleVisible) return;
    updateFinale();
    // keep the glass locked under a still cursor while the paper scrolls or settles
    if (lastPt && !touchLook) placeLoupe();
    const a = tilt.amount;
    if (reduceMotion) { paperTilt.style.transform = `rotate(${(-1.2 * a).toFixed(2)}deg)`; return; }
    tilt.x = lerp(tilt.x, tilt.tx, 0.06);
    tilt.y = lerp(tilt.y, tilt.ty, 0.06);
    // a slightly crooked paper that leans gently towards the cursor
    paperTilt.style.transform = `perspective(2000px) rotateX(${(-tilt.y * 4 * a).toFixed(2)}deg) rotateY(${(tilt.x * 5 * a).toFixed(2)}deg) rotate(${(-1.2 * a).toFixed(2)}deg)`;
  }

  /* email sign-up (no backend: confirms in place) */
  const stayForm = $('#stayForm');
  const stayMsg = $('#stayMsg');
  stayForm.addEventListener('submit', e => {
    e.preventDefault();
    const input = $('#stayEmail');
    const ok = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(input.value.trim());
    if (!ok) {
      stayForm.classList.add('is-error');
      stayMsg.textContent = 'Please enter a valid email address.';
      input.focus();
      return;
    }
    const done = document.createElement('p');
    done.className = 'stay-done';
    done.textContent = 'You’re on the list.';
    stayForm.replaceWith(done);
    stayMsg.textContent = '';
    const r = done.getBoundingClientRect();
    dustBurst(r.left + 6, r.top + r.height / 2, { count: 14, spread: 50, size: 4 });
  });
  $('#stayEmail').addEventListener('input', () => { stayForm.classList.remove('is-error'); stayMsg.textContent = ''; });

  /* =========================================================
     Main loop + layout
     ========================================================= */
  function frame(now) {
    heroTick(now);
    cursorTick();
    finaleTick();
    timecodeTick(now);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  let resizeTimer;
  addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { layoutPaper(); }, 120);
  });

  // lay out once fonts are ready so text measurements are right
  layoutPaper();
  addEventListener('scroll', () => { if (finaleVisible) updateFinale(); }, { passive: true });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { layoutPaper(); if (hasST) ScrollTrigger.refresh(); });
  // the photo inside the paper changes the paper's height once it loads
  const npImg = $('#paperPhoto');
  if (npImg && !npImg.complete) npImg.addEventListener('load', () => layoutPaper(), { once: true });
  if (!finePointer) {
    $('#playerHintText').textContent = 'Drag to turn the player';
    $('#productHint').textContent = 'Drag to spin · Tap a feature to explore it';
  }

  startIntro();
})();
