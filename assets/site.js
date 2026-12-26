(() => {
  const root = document.documentElement;
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let still = reduced.matches;

  /* ---- Inks: [sheet, plate 1, plate 2]. Every sheet moves along one each tick. ---- */
  const INKS = [
    ['#ffe500', '#ff2e88', '#00a3ff'],   // indigo type on yellow
    ['#ff7ac0', '#00c2ff', '#7a3cff'],   // blue on pink
    ['#3fe0c5', '#ff5a2e', '#c81e9c'],   // crimson on mint
    ['#ff8a3c', '#ff2e88', '#3c50ff'],   // purple on orange
    ['#7fd4ff', '#ffe500', '#d80f5a'],   // red on sky
  ];
  const sheets = $$('.sheet');
  let tick = 0;
  function ink() {
    sheets.forEach((s, i) => {
      const [bg, p1, p2] = INKS[(i + tick) % INKS.length];
      s.style.setProperty('--bg', bg);
      s.style.setProperty('--p1', p1);
      s.style.setProperty('--p2', p2);
    });
  }
  ink();

  /* ---- Halftone mask, drawn once ---- */
  (() => {
    const n = 1200, c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = c.height = n;
    const step = 30;
    for (let y = step / 2; y < n; y += step)
      for (let x = step / 2; x < n; x += step) {
        const d = Math.hypot(x - n / 2, y - n / 2) / (n / 2);
        if (d > .97) continue;
        g.beginPath();
        g.arc(x, y, step * .62 * clamp((y / n) * 1.15, .05, 1), 0, 7);
        g.fill();
      }
    c.toBlob(b => root.style.setProperty('--ht', `url(${URL.createObjectURL(b)})`));
  })();

  /* ---- Split each heading into two printing plates of letters ---- */
  const lines = [];
  $$('.big').forEach(h => {
    h.setAttribute('aria-label', h.textContent.replace(/\s+/g, ' ').trim());
    $$('.ln', h).forEach(ln => {
      const text = ln.textContent;
      ln.textContent = '';
      ln.setAttribute('aria-hidden', 'true');
      const plates = [0, 1].map(() => {
        const p = document.createElement('span');
        p.className = 'plate';
        for (const ch of text) {
          const s = document.createElement('span');
          s.className = 'ch';
          if (/o/i.test(ch) && 'disc' in h.dataset) s.classList.add('disc');
          else s.textContent = ch === ' ' ? '\u00a0' : ch;
          p.append(s);
        }
        ln.append(p);
        return p;
      });
      lines.push({ ln, plates, h: +h.dataset.h, sheet: h.closest('.sheet') });
    });
  });

  /* ---- Fit: pick the size from the wanted height, then the width axis to fill the line ---- */
  let cap = .72, lastW = 0;
  function metrics() {
    const g = document.createElement('canvas').getContext('2d');
    g.font = '900 200px Anybody';
    const m = g.measureText('H');
    cap = m.actualBoundingBoxAscent / 200;
    const mid = (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 400;
    root.style.setProperty('--cap', cap.toFixed(4));
    root.style.setProperty('--drop', (cap / 2 - mid).toFixed(4));
  }
  function fit() {
    for (const { ln, plates, h } of lines) {
      const W = ln.parentElement.clientWidth * .985;
      const want = h * innerHeight / cap;
      const at = w => {
        ln.style.fontStretch = w + '%';
        return plates[0].offsetWidth / 200;   // width in em
      };
      ln.style.fontSize = '200px';
      let lo = 50, hi = 150;
      if (at(lo) * want >= W) hi = lo;
      else if (at(hi) * want <= W) lo = hi;
      else for (let i = 0; i < 8; i++) {
        const m = (lo + hi) / 2;
        at(m) * want > W ? hi = m : lo = m;
      }
      const size = W / at(lo);
      ln.style.fontSize = size + 'px';
      // narrow screens: stretch the narrowest cut upwards, like tall wood type
      ln.style.setProperty('--tall', clamp(want / size, 1, 1.7).toFixed(3));
    }
  }

  /* ---- Stave: five waves, two identical halves so the drift loops ---- */
  document.querySelector('.stave').innerHTML = [0, 1, 2, 3, 4].map(i => {
    let d = '';
    for (let x = 0; x <= 2400; x += 20)
      d += `${x ? 'L' : 'M'}${x} ${(120 + i * 90 + Math.sin(x / 1200 * Math.PI * 2) * 90).toFixed(1)}`;
    return `<path d="${d}"/>`;
  }).join('');

  /* ---- Skills tape: repeat each row so it can loop ---- */
  const tapes = $$('.tape ul').map((ul, i) => {
    const items = [...ul.children];
    const w = () => ul.scrollWidth;
    const base = items.length;
    for (let k = 0; k < 5; k++)
      items.forEach(li => {
        const c = li.cloneNode(true);
        c.setAttribute('aria-hidden', 'true');
        ul.append(c);
      });
    return { ul, base, x: 0, dir: i % 2 ? 1 : -1, period: 0, measure() { this.period = w() / 6; } };
  });

  /* ---- Scroll-linked movement ---- */
  const career = document.querySelector('.career');
  const pulls = $$('.pull');
  let mx = 0, my = 0, tx = 0, ty = 0, lastY = scrollY, then = 0;

  function place() {
    const vh = innerHeight, vw = innerWidth;
    const free = !reduced.matches;
    for (const l of lines) {
      if (l.sheet.classList.contains('pull') || !free) continue;
      const r = l.ln.getBoundingClientRect();
      if (r.bottom < -vh * .3 || r.top > vh * 1.3) continue;
      const d = (r.top + r.height / 2 - vh / 2) / vh;
      const away = Math.max(0, Math.abs(d) - .3);
      // the first screen starts in register, so only spread it on the way out
      const s = l.sheet.classList.contains('hero') ? (scrollY > 0 && d < 0 ? away : 0) : away;
      l.ln.style.setProperty('--dx', (Math.sign(d) * s * vw * .7).toFixed(1) + 'px');
    }
    if (free) {
      const c = career.getBoundingClientRect();
      const t = clamp(-c.top / (c.height - vh), 0, 1);
      [[.18, .42], [.6, .84]].forEach(([a, b], i) =>
        pulls[i + 1].style.setProperty('--wipe', (100 - clamp((t - a) / (b - a), 0, 1) * 100).toFixed(2) + '%'));
    }
  }

  function frame(now) {
    const dt = Math.min(50, now - then); then = now;
    const dy = scrollY - lastY; lastY = scrollY;
    if (dy) place();
    if (!still) {
      mx += (tx - mx) * .08; my += (ty - my) * .08;
      root.style.setProperty('--mx', mx.toFixed(2) + 'px');
      root.style.setProperty('--my', my.toFixed(2) + 'px');
    }
    const moving = (still ? 0 : dt * .09) + (reduced.matches ? 0 : Math.abs(dy) * .5);
    if (moving) for (const t of tapes) {
      if (!t.period) continue;
      t.x = (t.x + moving) % t.period;
      t.ul.style.transform = `translate3d(${t.dir < 0 ? -t.x : t.x - t.period}px,0,0)`;
    }
    requestAnimationFrame(frame);
  }
  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    tx = (e.clientX / innerWidth - .5) * 26;
    ty = (e.clientY / innerHeight - .5) * 18;
  }, { passive: true });

  /* ---- Letters spin, on hover and by themselves ---- */
  function spin(l, i) {
    if (still || l.sheet.dataset.broken) return;
    l.plates.forEach((p, k) => {
      const c = p.children[i];
      if (!c || c.getAnimations().length) return;
      c.animate({ rotate: ['0deg', k ? '-360deg' : '360deg'] }, { duration: 1100, easing: 'cubic-bezier(.3,1.4,.4,1)' });
    });
  }
  lines.forEach(l => l.plates.forEach(p => [...p.children].forEach((c, i) =>
    c.addEventListener('pointerenter', () => spin(l, i)))));
  setInterval(() => {
    if (still || document.hidden) return;
    const seen = lines.filter(l => {
      const r = l.ln.getBoundingClientRect();
      return r.top < innerHeight && r.bottom > 0;
    });
    const l = seen[Math.random() * seen.length | 0];
    if (l) spin(l, Math.random() * l.plates[0].children.length | 0);
  }, 1300);
  setInterval(() => { if (!still && !document.hidden) { tick++; ink(); } }, 5000);

  /* ---- Chaos: the letters come off and fall to the floor ---- */
  const chaos = document.querySelector('.chaos');
  const robots = document.querySelector('.robots');
  let falls = [];
  chaos.addEventListener('click', () => {
    if (robots.dataset.broken) {
      falls.forEach(({ c, a, end }) => {
        a.cancel();
        c.animate({ transform: [end, 'none'] }, { duration: reduced.matches ? 0 : 900, easing: 'cubic-bezier(.3,1.5,.5,1)' });
      });
      falls = [];
      delete robots.dataset.broken;
      chaos.textContent = 'Cause chaos';
      return;
    }
    robots.dataset.broken = '1';
    chaos.textContent = 'Fix it';
    const box = robots.getBoundingClientRect();
    const ground = robots.querySelector('.row').getBoundingClientRect().top - 12;
    lines.filter(l => l.sheet === robots).forEach(l => {
      const tall = +l.ln.style.getPropertyValue('--tall') || 1;
      [...l.plates[0].children].forEach((_, i) => {
        const vx0 = (Math.random() - .5) * 1500, vy0 = -Math.random() * 1100 - 200, w0 = (Math.random() - .5) * 900;
        l.plates.forEach((p, k) => {
          const c = p.children[i];
          c.getAnimations().forEach(a => a.cancel());
          const r = c.getBoundingClientRect();
          const floor = ground - r.bottom, left = box.left - r.left, right = box.right - r.right;
          let x = 0, y = 0, a = 0, vx = vx0 * (k ? 1.08 : 1), vy = vy0, w = w0 * (k ? 1.15 : 1);
          const frames = [], dt = 1 / 60;
          for (let f = 0; f <= 180; f++) {
            if (f % 3 === 0) frames.push(`translate(${x.toFixed(1)}px,${(y / tall).toFixed(1)}px) rotate(${a.toFixed(1)}deg)`);
            vy += 2600 * dt; x += vx * dt; y += vy * dt; a += w * dt;
            if (y > floor) { y = floor; vy *= -.5; vx *= .75; w *= .65; }
            if (x < left) { x = left; vx = Math.abs(vx) * .7; }
            if (x > right) { x = right; vx = -Math.abs(vx) * .7; }
          }
          const end = frames[frames.length - 1];
          falls.push({ c, end, a: c.animate({ transform: frames }, { duration: reduced.matches ? 0 : 3000, fill: 'forwards' }) });
        });
      });
    });
  });

  /* ---- Stop / start everything that moves by itself ---- */
  const press = document.querySelector('.press');
  function setStill(v) {
    still = v;
    root.classList.toggle('still', v);
    press.textContent = v ? 'Start the press' : 'Stop the press';
  }
  press.hidden = false;
  press.addEventListener('click', () => setStill(!still));
  reduced.addEventListener('change', () => { setStill(reduced.matches); layout(); });
  setStill(still);

  function layout() {
    metrics(); fit();
    tapes.forEach(t => t.measure());
    place();
  }
  let timer;
  addEventListener('resize', () => {
    // mobile toolbars change the height constantly; only refit when it matters
    if (innerWidth === lastW && matchMedia('(pointer: coarse)').matches) return place();
    lastW = innerWidth;
    clearTimeout(timer); timer = setTimeout(layout, 80);
  });
  lastW = innerWidth;
  layout();
  document.fonts.load('900 100px Anybody').then(layout);
  requestAnimationFrame(t => { then = t; frame(t); });
})();
