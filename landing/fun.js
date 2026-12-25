// lynxr fun layer (first screen only)
// - phone: no mouse, so lynxr morphs into a gif on his own (2s on, a varied rest with blinks), and a tap on the background bursts 4-5
// - eyes follow the mouse
// - the cursor throws out emojis, gifs and app shots that drift, spin and hang in the air (frenzy-style)
// - scroll down and everything gets sucked into lynxr; scroll back up and it comes back out
// - hover lynxr: he squishes, stretches into the gif's own shape and becomes it; click for the next one
// - once you scroll: no trail, no gif morph
{
  const fine = matchMedia('(hover:hover) and (pointer:fine)').matches;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const guy = document.querySelector('.center .gguy');
  if (guy) {
    const b = document.body;
    const EYES = guy.querySelector('.look').outerHTML;

    // ---- build: wrap > svg ball + gif body + eye overlay + round hit area ----
    // desktop gets the full rig (gif body, eye overlay, hit area); phone keeps the plain svg
    let wrap = guy, imgs = [];
    if (fine || !calm) { // phones get the rig too: there he morphs into a gif on his own
    wrap = document.createElement('div');
    wrap.className = 'guywrap';
    guy.parentNode.insertBefore(wrap, guy);
    wrap.appendChild(guy);
    const ball = document.createElement('div');
    ball.className = 'gifball';
    ball.innerHTML = '<img alt="" decoding="async"><img alt="" decoding="async">';
    wrap.appendChild(ball);
    const geyes = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    geyes.setAttribute('viewBox', '0 0 200 200');
    geyes.setAttribute('class', 'geyes');
    geyes.setAttribute('aria-hidden', 'true');
    geyes.innerHTML = EYES;
    wrap.appendChild(geyes);
    const hit = document.createElement('div');
    hit.className = 'guyhit';
    wrap.appendChild(hit);
    imgs = [...ball.querySelectorAll('img')];
    }
    const looks = () => wrap.querySelectorAll('.look');

    // ---- blinking, the app's own (mobile LynxrGuy): ^^ lies flat into --. each eye keeps its width and only slims to .8, so it is
    // never squashed skinny. 70ms down, 50 shut, 70 up; every 1.5-3.5s, 3 in 10 of them twice; never while he is a gif ----
    const eyes = [...wrap.querySelectorAll('.blink')].map(g => [g.querySelector('[stroke-width]'), [...g.querySelectorAll('polyline')].map(p => [p, p.getAttribute('points').split(' ').map(q => q.split(',').map(Number))])]);
    const open = o => eyes.forEach(([g, lines]) => {
      g.setAttribute('stroke-width', 22.5 * (.8 + .2 * o));
      lines.forEach(([p, pts]) => p.setAttribute('points', pts.map(([x, y]) => `${x},${(205 + (y - 205) * o).toFixed(2)}`).join(' ')));
    });
    let blinkT, blinking = false;
    const busy = () => /\bgif(mode|leave)\b/.test(b.className) || document.hidden;
    const wait = () => { clearTimeout(blinkT); blinkT = setTimeout(() => busy() ? wait() : blink(Math.random() < .3), 1500 + Math.random() * 2000); };
    const blink = again => {
      if (calm || blinking) return;
      blinking = true; clearTimeout(blinkT);
      const from = performance.now();
      const step = now => {
        const t = Math.max(0, now - from);
        open(t < 70 ? 1 - t / 70 : t < 120 ? 0 : Math.min(1, (t - 120) / 70));
        if (t < 190) return requestAnimationFrame(step);
        blinking = false;
        if (again) setTimeout(() => blink(false), 70); else wait();
      };
      requestAnimationFrame(step);
    };
    if (!calm) wait();
    const atTop = () => scrollY < 12;

    // ---- eyes follow the mouse ----
    let idle;
    if (fine) addEventListener('pointermove', e => {
      const r = guy.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 420), max = 11; // svg units
      const t = `translate(${(dx / d) * max * k}px, ${(dy / d) * max * k * 0.8}px)`;
      looks().forEach(l => l.style.transform = t);
      b.classList.add('tracking');
      clearTimeout(idle);
      idle = setTimeout(() => { b.classList.remove('tracking'); looks().forEach(l => l.style.transform = ''); }, 3500);
    }, { passive: true });

    // ---- gif list: junsa's yes-picks from the picker page win, else the default list ----
    let picks = [];
    
    const all = picks.length ? picks : (window.LYNXR_GIFS || []);
    const nf = picks.length ? 0 : (window.LYNXR_GIFS_FAVS || 0);
    const mix = a => a.slice().sort(() => Math.random() - .5);
    const favs = mix(all.slice(0, nf));
    const GIFS = [favs[0], ...mix([...favs.slice(1), ...all.slice(nf)])].filter(Boolean);
    // first visit: the gifs come from giphy and take a moment. only fly ones that have fully loaded, so nothing pops in blank
    // (emojis fill in until then). phones get giphy's 200px-wide copy, about a tenth of the bytes.
    const small = u => fine ? u : u.replace(/^https:\/\/i\.giphy\.com\/([^/.]+)\.webp$/, 'https://i.giphy.com/media/$1/200w.webp');
    const ready = [], keep = []; let wi = 0; // keep: hold the loaded images so the browser doesn't drop them and re-read them mid-flight
    const load = u => new Promise((ok, no) => { const im = new Image(); keep.push(im); im.onload = () => (im.decode ? im.decode().catch(() => {}) : Promise.resolve()).then(() => ok(u)); im.onerror = no; im.src = u; });
    const warm = () => {
      if (wi >= Math.min(GIFS.length, fine ? 24 : 16)) return; // enough for one visit (reshuffled every load), so nobody downloads all of them
      const u = GIFS[wi++], s = small(u);
      load(s).catch(() => s === u ? Promise.reject() : load(u)).then(x => ready.push(x), () => {}).finally(() => setTimeout(warm, ready.length < 6 ? 0 : 400));
    };

    // ---- cursor trail: emojis, gifs, app shots ----
    // any emoji: built from the main emoji blocks (faces, people, animals, food, objects, travel, sports...)
    // minus a few that don't belong on a landing page (cigarette, weapons, syringe, 18+, poop, bomb, religious)
    const SKIP = new Set([0x1F6AC,0x1F52B,0x1F52A,0x1F489,0x1F51E,0x1F4A9,0x1F4A3,0x1F54B,0x1F54C,0x1F54D,0x1F54E,0x1F52F,0x1F6D0,0x1F4FF,0x1F595]);
    const EMO = [];
    [[0x1F300,0x1F320],[0x1F32D,0x1F335],[0x1F337,0x1F37C],[0x1F37E,0x1F393],[0x1F3A0,0x1F3CA],[0x1F3CF,0x1F3D3],[0x1F3E0,0x1F3F0],
     [0x1F400,0x1F43E],[0x1F440,0x1F440],[0x1F442,0x1F4FC],[0x1F4FF,0x1F53D],[0x1F54B,0x1F54E],[0x1F550,0x1F567],[0x1F5FB,0x1F64F],
     [0x1F680,0x1F6C5],[0x1F6CC,0x1F6CC],[0x1F6D0,0x1F6D2],[0x1F6D5,0x1F6D7],[0x1F6EB,0x1F6EC],[0x1F6F4,0x1F6FC],
     [0x1F90C,0x1F93A],[0x1F93C,0x1F945],[0x1F947,0x1F9FF],[0x1FA70,0x1FA74],[0x1FA80,0x1FA86],[0x1FA90,0x1FAA8]]
      .forEach(([a, z]) => { for (let c = a; c <= z; c++) if (!SKIP.has(c)) EMO.push(String.fromCodePoint(c)); });
    if ((window.LYNXR_EMOJI_PICKS || []).length) EMO.splice(0, EMO.length, ...window.LYNXR_EMOJI_PICKS); // baked-in picks (gifs.js)
    const REELS = (window.LYNXR_REELS || []).length ? window.LYNXR_REELS
      : ['33_rec-hook','34_hook-pick','35_auto-next','36_rec-product','38_edit','40_posted'].map(n => ({ poster: `/landing/img/${n}.jpg` }));
    const startWarm = () => { warm(); warm(); REELS.forEach(r => { if (r.poster) { const im = new Image(); keep.push(im); im.onload = () => { r.ok = true; }; im.src = r.poster; } }); }; // two gifs at a time, after the page itself has loaded
    if (document.readyState === 'complete') setTimeout(startWarm, 0); else addEventListener('load', startWarm, { once: true });
    const layer = document.createElement('div');
    layer.className = 'flylayer';
    layer.setAttribute('aria-hidden', 'true');
    b.appendChild(layer);
    const items = [];
    let lx = -999, ly = -999, gi = 0, ri = (Math.random() * 20) | 0, raf = 0, last = 0;
    const rnd = (a, z) => a + Math.random() * (z - a);

    const bag = [];
    const spawn = (x, y, burst = 0, calmPop = false) => { // calmPop: phone auto-pops drift slowly
      const el = document.createElement('div');
      // an even mix (owner, 2026-12-22: "even amount of emojis, gifs, and app screenshots"): a shuffled bag of one each,
      // refilled when empty. a gif that hasn't loaded yet is swapped for a screenshot, so nothing flies in blank.
      if (!bag.length) bag.push(...['emo', 'gif', 'reel'].sort(() => Math.random() - .5));
      let type = bag.pop();
      const shots = REELS.filter(r => r.ok || r.src); // app shots also wait until they've loaded
      if (type === 'gif' && !ready.length) type = 'reel';
      if (type === 'reel' && !shots.length) type = 'emo';
      el.className = 'fly ' + type;
      // the device's own emoji (Apple's on iPhone and Mac: owner, 2026-12-22 "i still want the emojis to be the apple ones, but
      // higher quality"). They were blurry because a 96px glyph got scaled up to 1.8x; now the glyph is drawn big
      // (160px desktop, 120px phone: Apple's largest emoji bitmaps) and only ever scaled down.
      if (type === 'emo') el.textContent = EMO[(Math.random() * EMO.length) | 0];
      else if (type === 'reel') {
        const r = shots[ri++ % shots.length];
        if (r.src && layer.querySelectorAll('video').length < (fine ? 6 : 2)) { // cap live videos (phones: 2), the rest show the poster
          const v = document.createElement('video');
          v.muted = true; v.loop = true; v.autoplay = true; v.playsInline = true; v.preload = 'auto';
          if (r.poster) v.poster = r.poster;
          v.src = r.src; el.appendChild(v); v.play?.().catch(() => {});
        } else { const im = new Image(); im.alt = ''; im.src = r.poster || ''; el.appendChild(im); }
      } else {
        const im = new Image();
        im.alt = ''; im.decoding = 'async';
        im.src = ready[gi++ % ready.length];
        el.appendChild(im);
      }
      const z = rnd(.78, 1.15), ang = burst ? burst : rnd(0, Math.PI * 2), sp = burst ? rnd(520, 820) * Math.max(.55, Math.min(1, innerWidth / 1200)) : calmPop ? rnd(50, 150) : rnd(120, 420); // phones: shorter, so bursts stay on screen
      if (z < .86 && fine) el.style.filter = `blur(${((.86 - z) * 16).toFixed(1)}px)`; // far away = soft
      layer.appendChild(el);
      items.push({ el, x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 60, r: rnd(-25, 25), vr: rnd(-90, 90),
        z, k: (Math.random() < .25 ? rnd(1.35, 1.8) : rnd(.8, 1.15)) * (type === 'emo' ? (fine ? .6 : .5) : 1), // size mix: mostly medium, a few big ones (emoji glyphs are drawn big, then scaled down)
        dr: burst ? .3 : .12, // bursts glide much further before slowing
        born: performance.now(), life: rnd(2400, 3800), ph: rnd(0, 6.28), w: el.offsetWidth, h: el.offsetHeight });
      // too many on screen (spam clicks): the oldest ones fade out quickly instead of piling up
      const live = items.filter(q => !q.out);
      for (let n = 0; n < live.length - 22; n++) { live[n].out = true; live[n].life = Math.min(live[n].life, performance.now() - live[n].born); }
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); }
    };

    const markEl = document.querySelector('.mark');
    const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    let wasIn = false;
    function step() {
      const now = performance.now(); // same clock as spawn (rAF's timestamp can lag behind it)
      const dt = Math.min(.05, (now - last) / 1000); last = now;
      const drag = Math.pow(.12, dt);
      const p = Math.max(0, Math.min(1, scrollY / (innerHeight * .3))), e = ease(p);
      const gr = guy.getBoundingClientRect(), cx = gr.left + gr.width / 2, cy = gr.top + gr.height / 2;
      const mr = p === 0 && markEl ? markEl.getBoundingClientRect() : null; // keep the "lynxr" wordmark clear
      for (let n = items.length - 1; n >= 0; n--) {
        const it = items[n], age = Math.max(0, now - it.born);
        if (p === 0) { // free flight only while you're at the top
          it.t = (it.t || 0) + dt; // simulated age, so slow frames still snap new items clear
          const dg = Math.pow(it.dr || .12, dt);
          it.vx *= dg; it.vy *= dg;
          const v = Math.hypot(it.vx, it.vy); // never fully stop: keep drifting outward a little
          if (v < 38 && v > 0) { it.vx *= 38 / v; it.vy *= 38 / v; }
          it.x += it.vx * dt; it.y += it.vy * dt; it.r += it.vr * dt; it.vr *= drag;
          if (mr) { // nothing drifts over the wordmark: it gets pushed out the shortest way (down or sideways)
            const sc = it.z * it.k, ra = it.r * Math.PI / 180, c = Math.abs(Math.cos(ra)), sn = Math.abs(Math.sin(ra));
            const hw = (it.w * c + it.h * sn) / 2 * sc + 6, hh = (it.w * sn + it.h * c) / 2 * sc + 6; // rotated box + bob
            const L = mr.left - 12, R = mr.right + 12, B = mr.bottom + 12;
            if (it.x + hw > L && it.x - hw < R && it.y - hh < B) {
              const pd = B - (it.y - hh), pl = it.x + hw - L, pr = R - (it.x - hw), m = Math.min(pd, pl, pr);
              let tx = it.x, ty = it.y;
              if (m === pd) { ty = B + hh; it.vy = Math.abs(it.vy) * .4; }
              else if (m === pl) { tx = L - hw; it.vx = -Math.abs(it.vx) * .4; }
              else { tx = R + hw; it.vx = Math.abs(it.vx) * .4; }
              const f = it.t <= .12 ? 1 : 1 - Math.pow(.0005, dt); // snap while still fading in, then slide
              it.x += (tx - it.x) * f; it.y += (ty - it.y) * f;
            }
          }
        } else it.born += dt * 1000; // nothing expires while it's being pulled in
        const o = Math.min(1, age / 180) * (age > it.life ? Math.max(0, 1 - (age - it.life) / (it.out ? 220 : 600)) : 1);
        if (o <= 0 && age > it.life) { it.el.remove(); items.splice(n, 1); continue; }
        const bob = Math.sin(now / 900 + it.ph) * 6;
        const x = it.x + (cx - it.x) * e, y = it.y + bob + (cy - it.y - bob) * e;
        const s = it.z * it.k * (1 - e * .92);
        it.el.style.opacity = (o * (1 - Math.max(0, e - .75) * 4)).toFixed(3);
        it.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%) rotate(${(it.r * (1 - e)).toFixed(1)}deg) scale(${s.toFixed(3)})`;
      }
      // he gulps when everything lands in him
      const isIn = p > .97 && items.length > 0;
      if (isIn && !wasIn) { wrap.classList.remove('pop'); void wrap.offsetWidth; wrap.classList.add('pop'); }
      wasIn = isIn;
      raf = items.length ? requestAnimationFrame(step) : 0;
    }
    addEventListener('scroll', () => { if (items.length && !raf) { last = performance.now(); raf = requestAnimationFrame(step); } }, { passive: true });

    let nextAt = 0, heat = 0, lastBurst = 0;
    // below the "get the app" button is a quiet zone: no trail, no burst, so the footer links are easy to click
    const ctaEl = document.querySelector('.cta .pill') || document.querySelector('.cta');
    const quiet = y => ctaEl && y > ctaEl.getBoundingClientRect().bottom + 8;
    if (!calm && fine) addEventListener('pointermove', e => {
      if (!atTop() || wrap.matches(':hover') || quiet(e.clientY)) return; // first screen only, and not while he's a gif
      if (Math.hypot(e.clientX - lx, e.clientY - ly) < 70) return;
      const now = performance.now();
      if (now < nextAt) return; // only 2-3 things a second
      nextAt = now + rnd(340, 480);
      lx = e.clientX; ly = e.clientY;
      spawn(lx, ly);
    }, { passive: true });

    // click the background: a burst of 6 pops out from the click, like frenzy
    if (!calm) addEventListener(fine ? 'pointerdown' : 'click', e => { // phone: click, so starting a scroll doesn't burst
      if (!atTop() || e.button !== 0 || quiet(e.clientY) || e.target.closest('a,button,.cta,.guyhit,.endcta,.qr')) return;
      // spam clicks: each quick click gives a smaller burst (4-5, then 3, 2), back to 6 after a short rest
      const now = performance.now();
      heat = Math.max(0, heat - (now - lastBurst) / 450) + 1; lastBurst = now;
      const n = heat < 1.6 ? 4 + (Math.random() < .5 ? 1 : 0) : heat < 2.6 ? 3 : 2; // 4-5 per click, fewer when spammed
      const a0 = Math.random() * Math.PI * 2;
      for (let k = 0; k < n; k++) spawn(e.clientX, e.clientY, a0 + k * Math.PI * 2 / n + rnd(-.3, .3));
    });

    // phone: no cursor, so every second 3-4 things pop up somewhere above the button
    if (false) { // retired 2026-12-22: phones now get lynxr morphing into gifs instead of floating items (below)
      const pop = () => {
        if (!atTop() || document.hidden) return;
        const top = innerHeight * .1, bot = ctaEl ? ctaEl.getBoundingClientRect().top - 20 : innerHeight * .8;
        const n = 1 + (Math.random() < .5 ? 1 : 0); // 1-2 at a time
        for (let k = 0; k < n; k++) setTimeout(() => spawn(rnd(innerWidth * .1, innerWidth * .9), rnd(top, Math.max(top + 40, bot)), 0, true), k * rnd(200, 400));
      };
      pop(); setInterval(pop, 1300);
    }

    // ---- hover: he becomes the gif; click: next gif ----
    let i = 0, front = 0, leaveT;
    const fit = img => { // his body stretches to the gif's aspect ratio
      const base = wrap.offsetWidth * 0.92, r = (img.naturalWidth || 1) / (img.naturalHeight || 1);
      let w, h;
      if (r >= 1) { w = Math.min(base * 1.6, base * r); h = w / r; } else { h = base * 1.2; w = h * r; }
      wrap.style.setProperty('--gw', w.toFixed(0) + 'px');
      wrap.style.setProperty('--gh', h.toFixed(0) + 'px');
    };
    const show = n => {
      const next = imgs[1 - front];
      next.onload = () => { fit(next); next.classList.add('on'); imgs[front].classList.remove('on'); front = 1 - front; };
      next.src = GIFS[n % GIFS.length];
      new Image().src = GIFS[(n + 1) % GIFS.length]; // preload the one after
    };
    const close = () => {
      if (!b.classList.contains('gifmode')) return;
      b.classList.remove('gifmode'); b.classList.add('gifleave');
      clearTimeout(leaveT); leaveT = setTimeout(() => b.classList.remove('gifleave'), 560);
    };
    if (GIFS.length && fine) {
      imgs[front].onload = () => fit(imgs[front]);
      imgs[front].src = GIFS[0]; imgs[front].classList.add('on'); // first gif loads up front
      new Image().src = GIFS[1 % GIFS.length];
      const open = () => {
        if (!atTop()) return;
        fit(imgs[front]); clearTimeout(leaveT); b.classList.remove('gifleave'); b.classList.add('gifmode');
      };
      wrap.addEventListener('pointerenter', () => {
        if (imgs[front].complete && imgs[front].naturalWidth) open();
        else imgs[front].onload = () => { fit(imgs[front]); if (wrap.matches(':hover')) open(); };
      });
      wrap.addEventListener('pointerleave', close);
      addEventListener('scroll', () => { if (!atTop()) close(); }, { passive: true });
      wrap.addEventListener('click', () => {
        if (!b.classList.contains('gifmode')) return;
        i++; show(i);
        wrap.classList.remove('pop'); void wrap.offsetWidth; wrap.classList.add('pop');
      });
    }

    // ---- phone: no hover, so he morphs on his own (owner, 2026-12-22: "have the lynxr morph into a gif for about 2 seconds
    // and then go back for 2 seconds and then vary the time in between. and incorporate blinks and on load have it wait .75
    // seconds and then morph"). 0.75s after load he becomes a gif for 2s, goes back to himself for a varied 1.6-3.8s
    // (blinking while he's himself), then the next gif. Only on the first screen and while the tab is visible.
    if (GIFS.length && !fine && !calm) {
      let k = 0;
      const pick = () => ready.length ? ready[k++ % ready.length] : small(GIFS[k++ % GIFS.length]); // loaded ones first
      const load = () => new Promise(ok => {
        const im = imgs[1 - front];
        im.onload = () => { fit(im); im.classList.add('on'); imgs[front].classList.remove('on'); front = 1 - front; ok(true); };
        im.onerror = () => ok(false);
        im.src = pick();
      });
      const later = (f, ms) => setTimeout(f, ms);
      const cycle = async () => {
        if (!atTop() || document.hidden) return later(cycle, 700);
        if (!(await load()) || !atTop() || document.hidden) return later(cycle, 700);
        fit(imgs[front]); clearTimeout(leaveT); b.classList.remove('gifleave'); b.classList.add('gifmode');
        later(() => {
          close();
          const rest = rnd(1600, 3800);
          later(() => blink(false), 650);                           // a blink once he's back
          if (rest > 2700) later(() => blink(false), rest - 700);   // and a second one on the longer rests
          later(cycle, rest);
        }, 2000);
      };
      later(cycle, 750);
      addEventListener('scroll', () => { if (!atTop()) close(); }, { passive: true });
    }
  }
}
