/**
 * "Let it snow" on a fixed canvas.
 *  - light snowfall that piles up on large surfaces (cards, panels) and along the bottom, following rounded corners
 *  - sweeping the pointer through a drift brushes snow off
 *  - pressing on a drift scoops a grainy snowball; rolling it grows it; letting go throws it
 *  - stack a smaller ball on a bigger one for a snowman; snowmen fight each other, and big ones hit the screen
 *  - melt() melts everything away
 * createSnow(canvas) returns { stop, melt(done), unmelt }.
 */
const LEDGES = '.card, .hero, .stat, .flip, .rp-hero, [class*="card"], [class*="panel"]';
const BARS = '.tabbar, .mbar';  // fixed bottom bars on phones: the ground sits on top of them
const BIN = 6;                  // px width of one column of a drift
const BALL_MAX = 44;            // biggest snowball radius
const BALLS_MAX = 14;
const GRAVITY = 1300;
const SHOT_GRAVITY = 900;

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const backOut = (p) => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2;
/** Small seeded generator, so a ball keeps the same lumps and grain while it grows. */
const seeded = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

export function createSnow(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return { stop: () => {}, melt: (done) => done?.(), unmelt: () => {} };
  let w = 0;
  let h = 0;
  let dpr = 1;
  let floor = 0;
  let want = 0;
  let frame = 0;
  let clock = performance.now();
  let last = clock;
  let scanned = 0;
  let flakes = [];
  let balls = [];
  let shots = [];       // snowballs in flight between snowmen
  let piles = [];       // what is left of destroyed snowmen
  let tap = null;       // last press on a snowman, to spot a double-click
  let lunge = null;     // a snowball flying at the screen
  let splat = null;     // the mess it leaves on the screen
  let nextLunge = 0;
  let melting = null;   // { time, done }
  let held = null;
  let swallowClick = false;
  const memory = new WeakMap(); // element -> drift, kept through scrolling so snow never starts over
  let ledges = new Map();
  const ground = { rect: { left: 0, right: 0, top: 0 }, bins: [], max: 20, radius: 0 };
  const pointer = { x: -999, y: -999, vx: 0, vy: 0, t: 0 };

  const flake = (anywhere) => ({ x: rand(0, w), y: anywhere ? rand(-h, 0) : rand(-60, -8), r: rand(1.2, 3), speed: rand(28, 60), sway: rand(8, 26), phase: rand(0, 6.28), loose: false, vx: 0, vy: 0, life: 1 });
  const chunk = (x, y, vx, vy, r = rand(1.5, 3.2)) => { if (flakes.length < 320) flakes.push({ ...flake(false), x, y, vx, vy, r, loose: true }); };

  // ---------------------------------------------------------------- drifts
  const binsFor = (width) => new Array(Math.max(1, Math.ceil(width / BIN))).fill(0);
  const binAt = (s, x) => clamp(Math.floor((x - s.rect.left) / BIN), 0, s.bins.length - 1);
  const over = (s, x) => !s.hidden && x >= s.rect.left && x <= s.rect.right;
  const surfaces = () => [ground, ...ledges.values()];
  const heightAt = (s, x) => (over(s, x) ? s.bins[binAt(s, x)] : 0);
  const inset = (s, x) => Math.max(0, Math.min(x - s.rect.left, s.rect.right - x));
  /** How far the surface drops below its top edge at x, on a rounded corner. */
  const curve = (s, x) => {
    const R = s.radius;
    const d = inset(s, x);
    return R && d < R ? R - Math.sqrt(R * R - (R - d) ** 2) : 0;
  };
  const baseAt = (s, x) => s.rect.top + curve(s, x);
  const topAt = (s, x) => baseAt(s, x) - heightAt(s, x);
  /** Steep parts of a corner hold less snow. */
  const capAt = (s, i) => {
    if (s === ground) return s.max;
    const x = s.rect.left + i * BIN + BIN / 2;
    return s.max * clamp(inset(s, x) / Math.max(10, s.radius * 1.3), 0.08, 1);
  };

  const deposit = (s, x, amount) => {
    const i = binAt(s, x);
    [[-2, 0.1], [-1, 0.2], [0, 0.4], [1, 0.2], [2, 0.1]].forEach(([d, k]) => {
      const j = i + d;
      if (j >= 0 && j < s.bins.length) s.bins[j] = Math.min(capAt(s, j), s.bins[j] + amount * k);
    });
  };
  /** Removes up to `depth` px from the columns within `reach` of x and says how much was taken. */
  const carve = (s, x, reach, depth) => {
    let taken = 0;
    for (let i = binAt(s, x - reach); i <= binAt(s, x + reach); i += 1) {
      const t = Math.min(s.bins[i], depth);
      s.bins[i] -= t;
      taken += t;
    }
    return taken;
  };
  const relax = (s) => { // steep sides slump into a smooth drift
    const b = s.bins;
    for (let i = 0; i < b.length - 1; i += 1) {
      const d = b[i] - b[i + 1];
      if (Math.abs(d) > 2.5) { const move = d * 0.12; b[i] -= move; b[i + 1] += move; }
    }
  };

  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    want = clamp(Math.round((w * h) / 24000), 20, 65);
    floor = h;
    // phones resize while scrolling (the address bar), so what has fallen is kept
    const bins = binsFor(w);
    ground.bins.forEach((v, i) => { if (i < bins.length) bins[i] = v; });
    ground.bins = bins;
    ground.max = w < 700 ? 13 : 20;
    ground.rect = { left: 0, right: w, top: h };
    if (!flakes.length) while (flakes.length < want) flakes.push(flake(true));
    scanned = 0;
  };

  /** Large, visible surfaces. Ones scrolled out of view keep their snow. */
  const scan = () => {
    const found = new Map();
    document.querySelectorAll(LEDGES).forEach(el => {
      const rect = el.getBoundingClientRect();
      if (rect.width < 240 || rect.height < 90 || (rect.width > w - 24 && w > 700)) return;
      for (let p = el.parentElement; p; p = p.parentElement) if (found.has(p)) return; // no drifts inside drifts
      let s = memory.get(el);
      if (!s) {
        const css = window.getComputedStyle(el);
        const painted = css.backgroundColor !== 'rgba(0, 0, 0, 0)' || css.backgroundImage !== 'none' || parseFloat(css.borderTopWidth) > 0 || el.matches('.flip');
        if (!painted) return;
        const inner = el.matches('.flip') ? el.querySelector('video, .plan-face, [class*="face"]') || el : el;
        s = { rect, bins: binsFor(rect.width), max: 13, radius: parseFloat(window.getComputedStyle(inner).borderTopLeftRadius) || (el.matches('.flip') ? 24 : 0) };
        if (s.radius < 8) return;
        memory.set(el, s);
      }
      if (s.bins.length !== binsFor(rect.width).length) {
        const bins = binsFor(rect.width);
        s.bins.forEach((v, i) => { if (i < bins.length) bins[i] = v; });
        s.bins = bins;
      }
      s.rect = rect;
      s.hidden = false;
      if (rect.top >= 0 && rect.top < h - 8) { // covered by a menu, dialog or header?
        const hit = document.elementFromPoint(clamp(rect.left + rect.width / 2, 0, w - 1), rect.top + 6);
        s.hidden = !hit || !el.contains(hit);
      }
      found.set(el, s);
    });
    ledges = found;
    floor = h;
    document.querySelectorAll(BARS).forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.height && r.top > h / 2 && r.top < floor) floor = r.top;
    });
    ground.rect = { left: 0, right: w, top: floor };
  };

  // ---------------------------------------------------------------- snowballs
  const spray = (x, y, r, n) => { for (let i = 0; i < n; i += 1) chunk(x + rand(-r, r) * 0.6, y + rand(-r, r) * 0.6, rand(-220, 220), rand(-260, 40)); };
  const burst = (b) => {
    spray(b.x, b.y, b.r, Math.min(26, b.r));
    balls = balls.filter(o => o !== b);
  };
  const grow = (b, amount) => { b.r = Math.min(BALL_MAX, Math.sqrt(b.r * b.r + amount * 2.2)); };
  const newBall = (x, y, r) => ({ x, y, r, vx: 0, vy: 0, on: null, seed: Math.floor(rand(1, 2e9)), spin: 0 });

  const stackOn = (b, o) => {
    b.on = { ball: o, dx: clamp(b.x - o.x, -o.r * 0.15, o.r * 0.15) };
    b.fromX = b.x;
    b.fromY = b.y;
    b.settle = 0;
    b.vx = 0;
    b.vy = 0;
    b.wob = 0.3;
  };

  const physics = (b, dt) => {
    if (b === held) {
      if (!b.moved) b.moved = Math.hypot(pointer.x - b.grabX, pointer.y - b.grabY) > 5;
      if (!b.moved) return;
      const px = b.x;
      const py = b.y;
      b.x = pointer.x;
      b.y = pointer.y;
      b.spin += (b.x - px) / b.r;
      const moved = Math.hypot(b.x - px, b.y - py);
      if (moved > 0.5 && Math.abs(b.x - px) > Math.abs(b.y - py)) surfaces().forEach(s => {
        if (over(s, b.x) && b.y + b.r > topAt(s, b.x) && b.y < s.rect.top + 6) grow(b, carve(s, b.x, b.r * 0.6, 2.5));
      });
      return;
    }
    b.wob = Math.max(0, (b.wob || 0) - dt);
    // riding on another ball (snowman) or resting on a drift: stay with it, following scrolling
    if (b.on) {
      if (b.on.ball) {
        const base = b.on.ball;
        if (balls.includes(base) && !(base === held && held.moved) && Math.hypot(base.vx, base.vy) < 260) {
          const tx = base.x + b.on.dx;
          const ty = base.y - (base.r + b.r) * 0.86;
          b.settle = Math.min(1, (b.settle ?? 1) + dt / 0.45);
          const p = b.settle < 1 ? backOut(b.settle) : 1; // glide into place
          b.x = tx + (b.fromX - tx || 0) * (1 - p);
          b.y = ty + (b.fromY - ty || 0) * (1 - p);
          return;
        }
        b.on = null;
      } else {
        const s = b.on.el ? ledges.get(b.on.el) : ground;
        const x = s && (b.on.el ? s.rect.left + b.on.dx : b.x);
        if (s && !s.hidden && x >= s.rect.left && x <= s.rect.right) { b.x = x; b.y = baseAt(s, x) - heightAt(s, x) * 0.5 - b.r; return; }
        if (s && s.hidden) return;
        b.on = null;
      }
    }
    const prevBottom = b.y + b.r;
    b.vy += GRAVITY * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.spin += (b.vx * dt) / b.r;
    if (b.x < b.r || b.x > w - b.r) { b.vx *= -0.55; b.x = clamp(b.x, b.r, w - b.r); }

    // other balls: stack when dropped gently on top, otherwise bounce apart
    for (const o of balls) {
      if (o === b || o === held || o.on?.ball === b) continue;
      const dx = b.x - o.x;
      const dy = b.y - o.y;
      const d = Math.hypot(dx, dy) || 1;
      const min = (b.r + o.r) * 0.88;
      if (d >= min) continue;
      const taken = balls.some(k => k !== b && k.on?.ball === o);
      if (!taken && dy < 0 && Math.abs(dx) < o.r * 0.85 && b.r <= o.r * 1.25 && Math.hypot(b.vx, b.vy) < 750) {
        stackOn(b, o);
        return;
      }
      const nx = dx / d;
      const ny = dy / d;
      const hit = (b.vx - o.vx) * nx + (b.vy - o.vy) * ny;
      if (b.thrown && hit < -350) {
        const man = stackOf(o);
        if (man.length && !man.includes(b)) { collapse(man); burst(b); return; }
      }
      b.x += nx * (min - d);
      b.y += ny * (min - d);
      if (hit < 0) {
        b.vx -= nx * hit * 0.8;
        b.vy -= ny * hit * 0.8;
        if (!o.on) { o.vx += nx * hit * 0.6; o.vy += ny * hit * 0.4; } else if (hit < -500) { o.on = null; o.vx += nx * hit * 0.5; }
        if (hit < -1100) { burst(b); return; }
      }
    }

    for (const [el, s] of [[null, ground], ...ledges]) {
      if (!over(s, b.x)) continue;
      const top = baseAt(s, b.x) - heightAt(s, b.x) * 0.5;
      if ((el && prevBottom > top + 6) || b.y + b.r < top || b.vy < 0) continue;
      if (b.vy > 1700) { burst(b); return; }
      b.y = top - b.r;
      if (el && curve(s, b.x) > 1) b.vx += (b.x < s.rect.left + s.radius ? -1 : 1) * GRAVITY * 0.5 * dt; // rolls off a rounded corner
      if (b.vy > 170) { b.vy *= -0.22; b.vx *= 0.75; }
      else {
        b.vy = 0;
        b.thrown = false;
        b.vx *= 1 - 3.2 * dt;
        if (Math.abs(b.vx) > 40) grow(b, carve(s, b.x, b.r * 0.5, 1.5)); // rolling picks up snow
        else { b.vx = 0; b.on = { el, dx: b.x - s.rect.left }; }
      }
      return;
    }
    if (b.y - b.r > h + 80) balls = balls.filter(o => o !== b);
  };

  // ---------------------------------------------------------------- snowmen
  /** Stacks of two or more balls, bottom first. */
  const snowmen = () => balls.filter(b => !b.on?.ball && b !== held).map(base => {
    const stack = [base];
    for (;;) {
      const next = balls.find(k => k.on?.ball === stack[stack.length - 1]);
      if (!next || stack.includes(next)) return stack;
      stack.push(next);
    }
  }).filter(stack => stack.length > 1);

  const think = (men) => {
    men.forEach(stack => {
      const base = stack[0];
      if (base.built !== stack.length) { base.built = stack.length; base.builtAt = clock; base.nextThrow = clock + rand(1500, 3000); base.lungeAt = clock + 3500; }
      const head = stack[stack.length - 1];
      const body = stack[stack.length - 2];
      if (clock - base.builtAt < 900 || head.settle < 1) return;

      const big = stack.length >= 3 || (base.r >= 25 && head.r >= 17);
      if (big && !base.lunged && !lunge && !splat && clock > base.lungeAt && clock > nextLunge) {
        base.lunged = true;
        base.swingAt = clock;
        base.side = head.x > w / 2 ? -1 : 1;
        nextLunge = clock + 40000;
        lunge = { time: 0, x: body.x + base.side * body.r * 1.7, y: body.y - body.r * 0.6, tx: w * rand(0.4, 0.6), ty: h * rand(0.38, 0.52), ball: newBall(0, 0, 40) };
        return;
      }

      const others = men.filter(o => o !== stack);
      if (others.length && clock > base.nextThrow) {
        const foe = others[Math.floor(Math.random() * others.length)];
        const target = foe[foe.length - 1];
        base.side = target.x > body.x ? 1 : -1;
        base.swingAt = clock;
        base.nextThrow = clock + rand(1800, 3800);
        const x = body.x + base.side * body.r * 1.7;
        const y = body.y - body.r * 0.6;
        const T = clamp(Math.abs(target.x - x) / 450, 0.55, 1.2);
        shots.push({ x, y, vx: (target.x - x) / T, vy: (target.y - y) / T - 0.5 * SHOT_GRAVITY * T, left: T, foe, ball: newBall(x, y, clamp(head.r * 0.32, 5, 10)) });
      }
    });
  };

  const fly = (dt) => {
    shots = shots.filter(s => {
      s.left -= dt;
      s.vy += SHOT_GRAVITY * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.left > 0) { drawBall({ ...s.ball, x: s.x, y: s.y, spin: s.left * 9 }, s.ball); return true; }
      spray(s.x, s.y, 14, 9);
      s.foe.forEach(b => { b.wob = 0.45; });
      return false;
    });
  };

  // ---------------------------------------------------------------- drawing
  const dot = (g, x, y, r, color) => { g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fillStyle = color; g.fill(); };

  /** A lumpy, grainy ball, drawn once per size and reused. */
  const sprite = (r, seed) => {
    const size = Math.ceil(r * 2 + 8);
    const c = document.createElement('canvas');
    c.width = size * dpr;
    c.height = size * dpr;
    const g = c.getContext('2d');
    g.scale(dpr, dpr);
    const next = seeded(seed % 2147483646 || 1);
    const m = size / 2;
    const n = clamp(Math.round(r), 14, 36);
    const pts = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * 6.2832;
      const k = r * (0.94 + next() * 0.11);
      return [m + Math.cos(a) * k, m + Math.sin(a) * k];
    });
    g.beginPath();
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % n];
      if (!i) g.moveTo((pts[n - 1][0] + p[0]) / 2, (pts[n - 1][1] + p[1]) / 2);
      g.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    });
    g.fillStyle = '#eef3f8';
    g.fill();
    g.strokeStyle = 'rgba(125, 158, 196, 0.45)';
    g.lineWidth = 0.8;
    g.stroke();
    for (let i = 0; i < r * 2; i += 1) { // packed crumbs, some past the edge
      const a = next() * 6.2832;
      const d = Math.sqrt(next()) * r;
      dot(g, m + Math.cos(a) * d, m + Math.sin(a) * d, 0.7 + next() * Math.max(0.8, r * 0.07), next() > 0.45 ? 'rgba(255,255,255,0.95)' : 'rgba(160,186,214,0.34)');
    }
    for (let i = 0; i < n / 2; i += 1) {
      const a = next() * 6.2832;
      dot(g, m + Math.cos(a) * r * 0.97, m + Math.sin(a) * r * 0.97, 0.8 + next() * 1.4, '#f4f8fc');
    }
    return { c, size };
  };

  const drawBall = (b, cache = b) => {
    if (!cache.sprite || Math.abs(cache.spriteR - b.r) > 1) { cache.sprite = sprite(b.r, b.seed); cache.spriteR = b.r; }
    const { c, size } = cache.sprite;
    const k = b.r / cache.spriteR;
    const x = b.x + Math.sin((b.wob || 0) * 28) * (b.wob || 0) * 6;
    ctx.save();
    ctx.translate(x, b.y);
    ctx.rotate(b.spin || 0);
    ctx.drawImage(c, (-size * k) / 2, (-size * k) / 2, size * k, size * k);
    ctx.restore();
    const shade = ctx.createRadialGradient(x - b.r * 0.35, b.y - b.r * 0.4, b.r * 0.2, x, b.y, b.r);
    shade.addColorStop(0, 'rgba(255,255,255,0.55)');
    shade.addColorStop(0.55, 'rgba(255,255,255,0)');
    shade.addColorStop(1, 'rgba(125,158,196,0.3)');
    dot(ctx, x, b.y, b.r * 0.95, shade);
  };

  const drawDrift = (s) => {
    const { bins, rect } = s;
    if (s.hidden || rect.top > h + 40 || rect.top < -60) return;
    let i = 0;
    while (i < bins.length) {
      if (bins[i] < 0.6) { i += 1; continue; }
      let j = i;
      while (j + 1 < bins.length && bins[j + 1] >= 0.6) j += 1;
      const x0 = rect.left + i * BIN;
      const x1 = Math.min(rect.right, rect.left + (j + 1) * BIN);
      const mid = (k) => Math.min(rect.right, rect.left + k * BIN + BIN / 2);
      const pts = [];
      for (let k = i; k <= j; k += 1) pts.push([mid(k), baseAt(s, mid(k)) - bins[k]]);
      ctx.beginPath();
      ctx.moveTo(x0, baseAt(s, x0) + 1);
      pts.forEach((p, k) => {
        const q = pts[k + 1] || [x1, baseAt(s, x1) + 1];
        ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
      });
      ctx.lineTo(x1, baseAt(s, x1) + 1);
      for (let x = x1; x > x0; x -= 3) ctx.lineTo(x, baseAt(s, x) + 1.5); // underside follows the corner
      ctx.closePath();
      ctx.fillStyle = '#eef2f6';
      ctx.fill();
      ctx.strokeStyle = 'rgba(120, 155, 195, 0.3)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      for (let k = i; k <= j; k += 1) { // a few grains, fixed to the drift so they do not shimmer
        if (bins[k] < 4) continue;
        dot(ctx, mid(k) + ((k * 7) % 5) - 2, baseAt(s, mid(k)) - bins[k] * (0.2 + ((k * 13) % 10) / 18), 0.9, (k % 2) ? '#fff' : 'rgba(160,186,214,0.45)');
      }
      i = j + 1;
    }
  };

  /** Faces, buttons, arms and a hat, popping in when a stack is made. */
  const dress = (stack) => {
    const base = stack[0];
    const head = stack[stack.length - 1];
    const body = stack[stack.length - 2];
    const age = (clock - (base.builtAt || clock)) / 1000;
    const pop = (delay) => { const p = clamp((age - delay) / 0.45, 0, 1); return p <= 0 ? 0 : backOut(p); };
    const at = (x, y, s, paint) => { if (s <= 0) return; ctx.save(); ctx.translate(x, y); ctx.scale(s, s); paint(); ctx.restore(); };
    const r = head.r;
    const swing = Math.max(0, 1 - (clock - (base.swingAt || -1e9)) / 420);

    [-1, 1].forEach(side => at(body.x, body.y, pop(0.25), () => { // twig arms
      const R = body.r;
      ctx.translate(side * R * 0.8, -R * 0.1);
      ctx.rotate(-side * (side === base.side ? Math.sin(swing * 3.1416) * 1.1 : 0));
      ctx.strokeStyle = '#7a4a24';
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(2, R * 0.1);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(side * R * 0.95, -R * 0.45);
      ctx.moveTo(side * R * 0.6, -R * 0.29);
      ctx.lineTo(side * R * 0.75, -R * 0.62);
      ctx.stroke();
    }));
    [-0.3, 0.05, 0.4].forEach((f, i) => at(body.x, body.y + body.r * f, pop(0.35 + i * 0.07), () => dot(ctx, 0, 0, Math.max(1.4, body.r * 0.09), '#1a1a1a')));
    [-1, 1].forEach(side => at(head.x + side * r * 0.32, head.y - r * 0.18, pop(0.05), () => dot(ctx, 0, 0, Math.max(1.6, r * 0.11), '#1a1a1a')));
    at(head.x, head.y, pop(0.18), () => { // carrot nose
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.02);
      ctx.lineTo(r * 0.95, r * 0.16);
      ctx.lineTo(0, r * 0.22);
      ctx.fillStyle = '#f08a24';
      ctx.fill();
    });
    for (let k = -2; k <= 2; k += 1) at(head.x + k * r * 0.17, head.y + r * (0.55 - Math.abs(k) * 0.07), pop(0.3 + (k + 2) * 0.05), () => dot(ctx, 0, 0, Math.max(1, r * 0.06), '#1a1a1a'));
    const p = clamp((age - 0.5) / 0.6, 0, 1); // a knit winter cap, dropped on from above
    if (p > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, p * 2);
      drawCap(head.x, head.y - r * 0.55 - (1 - backOut(p)) * r * 3, r);
      ctx.restore();
    }
  };

  const drawCap = (x, y, r, tilt = 0) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.beginPath();
    ctx.moveTo(-r * 0.9, 0);
    ctx.bezierCurveTo(-r * 0.95, -r * 1.25, r * 0.95, -r * 1.25, r * 0.9, 0);
    ctx.fillStyle = '#ca133e';
    ctx.fill();
    ctx.fillStyle = '#f1c44f'; // stripe
    ctx.fillRect(-r * 0.76, -r * 0.46, r * 1.52, r * 0.14);
    ctx.fillStyle = '#a80f33'; // folded ribbed edge
    ctx.fillRect(-r * 0.96, -r * 0.2, r * 1.92, r * 0.3);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = Math.max(1, r * 0.05);
    ctx.beginPath();
    for (let k = -3; k <= 3; k += 1) { ctx.moveTo(k * r * 0.26, -r * 0.18); ctx.lineTo(k * r * 0.26, r * 0.08); }
    ctx.stroke();
    dot(ctx, 0, -r * 0.98, r * 0.27, '#f4f8fc'); // pom-pom
    for (let k = 0; k < 9; k += 1) dot(ctx, Math.cos(k * 0.7) * r * 0.23, -r * 0.98 + Math.sin(k * 0.7) * r * 0.23, r * 0.08, '#fff');
    ctx.restore();
  };

  // ---------------------------------------------------------------- destroyed snowmen
  /** The whole stack a ball belongs to, bottom first; empty if it is a lone ball. */
  const stackOf = (ball) => {
    let base = ball;
    while (base.on?.ball && balls.includes(base.on.ball)) base = base.on.ball;
    const stack = [base];
    for (;;) {
      const next = balls.find(k => k.on?.ball === stack[stack.length - 1]);
      if (!next || stack.includes(next)) return stack.length > 1 ? stack : [];
      stack.push(next);
    }
  };

  const collapse = (stack) => {
    const base = stack[0];
    const el = base.on && !base.on.ball ? base.on.el : null;
    const sf = el ? ledges.get(el) : ground;
    stack.forEach(b => spray(b.x, b.y, b.r, Math.min(22, b.r)));
    balls = balls.filter(b => !stack.includes(b));
    piles.push({ el: sf ? el : null, dx: base.x - (sf || ground).rect.left, half: base.r * 2.1, tall: base.r * (1.1 + stack.length * 0.18), head: stack[stack.length - 1].r, seed: base.seed, age: 0, from: base.y - stack[stack.length - 1].y });
    if (piles.length > 6) piles.shift();
  };

  /** Where a pile sits right now, following the card it is on. */
  const pileSpot = (p) => {
    const sf = p.el ? ledges.get(p.el) : ground;
    if (!sf || sf.hidden) return null;
    const x = sf.rect.left + p.dx;
    return { x, y: baseAt(sf, x) - heightAt(sf, x) * 0.5 + 2 };
  };

  const drawPile = (p, dt) => {
    p.age += dt;
    const at = pileSpot(p);
    if (!at) return;
    if (!p.art) { // a heap of the same lumpy snow the balls are made of
      const next = seeded(p.seed % 2147483646 || 1);
      const c = document.createElement('canvas');
      const wide = Math.ceil(p.half * 2 + 12);
      const high = Math.ceil(p.tall + 8);
      c.width = wide * dpr;
      c.height = high * dpr;
      const g = c.getContext('2d');
      g.scale(dpr, dpr);
      for (let i = 0; i < 11; i += 1) {
        const off = i < 1 ? 0 : (next() - 0.5) * 2;
        const r = i < 1 ? p.tall * 0.8 : p.tall * (0.3 + next() * 0.35) * (1 - Math.abs(off) * 0.4);
        const lump = sprite(r, Math.floor(next() * 2e9) + 1);
        g.drawImage(lump.c, wide / 2 + off * (p.half - r) - lump.size / 2, high - r * 0.55 - lump.size / 2, lump.size, lump.size);
      }
      p.art = { c, wide, high };
    }
    const k = backOut(clamp(p.age / 0.55, 0, 1)); // slumps out and settles
    const { c, wide, high } = p.art;
    const sx = 0.55 + 0.45 * k;
    const tall = p.shrink ?? 1;
    ctx.drawImage(c, at.x - (wide * sx) / 2, at.y - high * k * tall, wide * sx, high * k * tall);
    const fall = clamp(p.age / 0.5, 0, 1) ** 2; // the cap and carrot drop onto the heap
    const top = at.y - p.tall * tall * 0.92;
    const y = top - p.from * (1 - fall);
    drawCap(at.x - p.half * 0.2, y + 3, p.head * 0.9, -0.35 * fall);
    ctx.beginPath();
    ctx.moveTo(at.x + p.half * 0.2, y + 2);
    ctx.lineTo(at.x + p.half * 0.2 + p.head * 0.95, y + p.head * 0.28);
    ctx.lineTo(at.x + p.half * 0.2, y + p.head * 0.26);
    ctx.fillStyle = '#f08a24';
    ctx.fill();
  };

  const pileUnder = (x, y) => piles.find(p => {
    const at = pileSpot(p);
    return at && Math.abs(x - at.x) < p.half && y > at.y - p.tall * (p.shrink ?? 1) - 6 && y < at.y + 4;
  });

  // ---------------------------------------------------------------- the throw at the screen
  const makeSplat = (x, y) => {
    const R = Math.min(w, h) * 0.52;
    const size = Math.ceil(R * 2.6);
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    const m = size / 2;
    const blob = (bx, by, r) => { // packed, lumpy clumps like the balls themselves
      const { c: clump, size: across } = sprite(r, Math.floor(rand(1, 2e9)));
      g.drawImage(clump, bx - across / 2, by - across / 2, across, across);
    };
    blob(m, m, R * 0.62);
    for (let i = 0; i < 46; i += 1) { const a = rand(0, 6.28); const d = rand(0.3, 0.95) * R; blob(m + Math.cos(a) * d, m + Math.sin(a) * d * 0.85, rand(0.08, 0.26) * R); }
    for (let i = 0; i < 90; i += 1) { const a = rand(0, 6.28); const d = rand(0.8, 1.25) * R; dot(g, m + Math.cos(a) * d, m + Math.sin(a) * d, rand(2, 9), 'rgba(240,246,252,0.95)'); }
    for (let i = 0; i < 2200; i += 1) { const a = rand(0, 6.28); const d = Math.sqrt(Math.random()) * R * 0.85; dot(g, m + Math.cos(a) * d, m + Math.sin(a) * d, rand(0.6, 2.6), Math.random() > 0.5 ? '#fff' : 'rgba(160,186,214,0.45)'); }
    splat = { c, x: x - m, y: y - m, age: 0, top: y - m };
  };

  const screen = (dt) => {
    if (lunge) {
      lunge.time += dt;
      const p = Math.min(1, lunge.time / 0.95);
      const near = p * p * p; // comes at you faster and faster
      const r = 9 + near * Math.min(w, h) * 0.3;
      drawBall({ ...lunge.ball, x: lunge.x + (lunge.tx - lunge.x) * p, y: lunge.y + (lunge.ty - lunge.y) * p - Math.sin(p * 3.1416) * 90, r, spin: p * 5 }, lunge.ball);
      if (p >= 1) { makeSplat(lunge.tx, lunge.ty); spray(lunge.tx, lunge.ty, 160, 40); lunge = null; }
    }
    if (splat) {
      splat.age += dt;
      const slide = Math.max(0, splat.age - 3);
      splat.y = splat.top + slide * slide * h * 0.9 + Math.min(splat.age, 3) * 5; // holds, then slides off
      const hit = splat.age < 0.14 ? 0.82 + (splat.age / 0.14) * 0.18 : 1;
      const s = splat.c.width * hit;
      const pad = (splat.c.width - s) / 2;
      ctx.drawImage(splat.c, splat.x + pad, splat.y + pad, s, s * (1 + Math.min(0.35, slide * 0.4)));
      if (splat.y > h) splat = null;
    }
  };

  // ---------------------------------------------------------------- melting
  const meltStep = (dt) => {
    melting.time += dt;
    surfaces().forEach(s => {
      for (let i = 0; i < s.bins.length; i += 1) s.bins[i] = Math.max(0, s.bins[i] * (1 - 0.7 * dt) - 3 * dt);
      if (!s.hidden && Math.random() < dt * 3) { const x = rand(s.rect.left, s.rect.right); if (heightAt(s, x) > 2) chunk(x, baseAt(s, x) + 2, 0, 30, 1.6); }
    });
    balls.forEach(b => { b.r = Math.max(0, b.r - (8 + b.r * 0.7) * dt); });
    balls = balls.filter(b => b.r > 3);
    piles.forEach(p => { p.shrink = (p.shrink ?? 1) - dt * 0.5; });
    piles = piles.filter(p => p.shrink > 0.05);
    shots = [];
    lunge = null;
    if (splat && splat.age < 3) splat.age = 3;
    canvas.style.opacity = String(clamp((2.4 - melting.time) / 0.9, 0, 1));
    if (melting.time >= 2.4) { const { done } = melting; melting = null; cancelAnimationFrame(frame); frame = 0; done?.(); return true; }
    return false;
  };

  // ---------------------------------------------------------------- loop
  const step = (now) => {
    const dt = Math.min(0.033, Math.max(0, (now - last) / 1000));
    last = now;
    clock = now;
    if (now - scanned > 500) { scan(); scanned = now; }
    ledges.forEach((s, el) => { s.rect = el.getBoundingClientRect(); });
    if (now - pointer.t > 90) { pointer.vx = 0; pointer.vy = 0; }
    ctx.clearRect(0, 0, w, h);
    if (melting && meltStep(dt)) return;

    surfaces().forEach(s => {
      const width = s.rect.right - s.rect.left;
      if (!melting && Math.random() < dt * width * 0.018) deposit(s, s.rect.left + rand(0, width), rand(1.5, 3.5));
      relax(s);
    });

    // a quick sweep through a drift brushes it off
    const speed = Math.hypot(pointer.vx, pointer.vy);
    if (!held && !melting && speed > 110) {
      const s = driftUnder(pointer.x, pointer.y);
      if (s) {
        const taken = carve(s, pointer.x, 14, 6);
        for (let i = 0; i < Math.min(5, taken / 4); i += 1) chunk(pointer.x + rand(-10, 10), pointer.y, pointer.vx * 0.2 + rand(-60, 60), rand(-150, -30));
      }
    }

    let falling = 0;
    flakes = flakes.filter(f => {
      if (f.loose) {
        f.vy += GRAVITY * 0.7 * dt;
        f.vx *= 1 - 1.4 * dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        if (f.y >= floor - f.r) { if (!melting) deposit(ground, f.x, f.r); return false; }
      } else {
        const prevY = f.y;
        f.phase += dt;
        f.y += f.speed * dt;
        f.x += Math.sin(f.phase) * f.sway * dt;
        if (f.x < -6) f.x = w + 6;
        if (f.x > w + 6) f.x = -6;
        if (Math.hypot(f.x - pointer.x, f.y - pointer.y) < 36) { f.loose = true; f.vx = (f.x - pointer.x) * 5 + pointer.vx * 0.25; f.vy = -rand(20, 110); }
        const landed = !melting && surfaces().find(s => over(s, f.x) && prevY <= topAt(s, f.x) && f.y >= topAt(s, f.x));
        if (landed) { deposit(landed, f.x, f.r * 1.4); return false; }
        if (f.y > h + 8) return false;
        falling += 1;
      }
      ctx.globalAlpha = 0.9;
      dot(ctx, f.x, f.y, f.r, '#fff');
      ctx.strokeStyle = 'rgba(110, 150, 200, 0.5)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      return true;
    });
    ctx.globalAlpha = 1;
    if (!melting && falling < want && Math.random() < dt * want * 0.15) flakes.push(flake(false));

    surfaces().forEach(drawDrift);
    piles.forEach(p => drawPile(p, dt));
    balls.slice().forEach(b => physics(b, dt));
    balls.forEach(b => drawBall(b));
    const men = snowmen();
    men.forEach(dress);
    if (!melting) think(men);
    fly(dt);
    screen(dt);
    frame = requestAnimationFrame(step);
  };

  // ---------------------------------------------------------------- pointer
  const move = (x, y) => {
    const t = performance.now();
    const gap = Math.max(16, t - pointer.t) / 1000;
    if (t - pointer.t < 120) { pointer.vx = clamp((x - pointer.x) / gap, -1800, 1800); pointer.vy = clamp((y - pointer.y) / gap, -1800, 1800); }
    pointer.x = x;
    pointer.y = y;
    pointer.t = t;
  };
  const driftUnder = (x, y) => surfaces().find(s => over(s, x) && heightAt(s, x) >= 2.5 && y >= topAt(s, x) - 8 && y <= baseAt(s, x) + 3);
  const ballUnder = (x, y) => [...balls].reverse().find(b => Math.hypot(b.x - x, b.y - y) <= b.r + 6);

  const down = (e) => {
    if (e.button > 0 || held || melting) return;
    move(e.clientX, e.clientY);
    pointer.vx = 0;
    pointer.vy = 0;
    let b = ballUnder(e.clientX, e.clientY);
    if (b) {
      const now = performance.now();
      if (tap && tap.ball === b && now - tap.t < 450 && tap.man.every(k => balls.includes(k))) {
        collapse(tap.man);
        tap = null;
        swallowClick = true;
        e.preventDefault();
        e.stopPropagation();
        setTimeout(() => { swallowClick = false; }, 80);
        return;
      }
      const man = stackOf(b);
      tap = man.length ? { ball: b, man, t: now } : null;
    } else {
      const pile = pileUnder(e.clientX, e.clientY);
      const s = !pile && driftUnder(e.clientX, e.clientY);
      if (!pile && !s) return;
      b = newBall(e.clientX, e.clientY, 8);
      if (pile) {
        b.r = 14;
        pile.shrink = (pile.shrink ?? 1) - 0.25;
        if (pile.shrink < 0.3) piles = piles.filter(p => p !== pile);
      } else grow(b, carve(s, e.clientX, 18, 7));
      balls.push(b);
      if (balls.length > BALLS_MAX) burst(balls[0]);
    }
    b.grabX = e.clientX;
    b.grabY = e.clientY;
    b.moved = false;
    b.thrown = false;
    held = b;
    swallowClick = true;
    e.preventDefault();
    e.stopPropagation();
    document.body.style.cursor = 'grabbing';
  };
  const up = () => {
    if (!held) return;
    if (!held.moved && Math.hypot(pointer.x - held.grabX, pointer.y - held.grabY) <= 5) { // just a click
      held = null;
      document.body.style.cursor = '';
      setTimeout(() => { swallowClick = false; }, 80);
      return;
    }
    held.on = null;
    tap = null;
    const fresh = performance.now() - pointer.t < 90;
    if (pointer.x > -900) { held.x = pointer.x; held.y = pointer.y; } // released between two frames
    held.vx = fresh ? pointer.vx * 0.8 : 0;
    held.vy = fresh ? pointer.vy * 0.8 : 0;
    surfaces().forEach(s => {
      const top = baseAt(s, held.x) - heightAt(s, held.x) * 0.5;
      if (over(s, held.x) && held.y <= s.rect.top + 4 && held.y + held.r > top) held.y = top - held.r;
    });
    // let go just above a smaller-or-equal fit: snap on, even if a card edge is behind them
    const under = Math.hypot(held.vx, held.vy) < 750 && balls.find(o => o !== held && o.on?.ball !== held
      && !balls.some(k => k !== held && k.on?.ball === o) && held.r <= o.r * 1.25
      && Math.abs(held.x - o.x) < o.r * 0.85 && held.y < o.y && o.y - held.y < (held.r + o.r) * 1.25);
    if (under) stackOn(held, under);
    held.thrown = !under && Math.hypot(held.vx, held.vy) > 450;
    held = null;
    document.body.style.cursor = '';
    setTimeout(() => { swallowClick = false; }, 80);
  };
  const onMove = (e) => move(e.clientX, e.clientY);
  const onTouchMove = (e) => {
    const t = e.touches[0];
    if (t) move(t.clientX, t.clientY);
    if (held && e.cancelable) e.preventDefault(); // carry the ball instead of scrolling the page
  };
  const onTouchStart = (e) => { if (held && e.cancelable) e.preventDefault(); };
  const onClick = (e) => { if (swallowClick) { e.preventDefault(); e.stopPropagation(); swallowClick = false; } };
  const away = () => { if (!held) { pointer.x = -999; pointer.y = -999; } };

  const passive = { passive: true };
  const active = { passive: false };
  window.addEventListener('resize', resize);
  window.addEventListener('pointerdown', down, true);
  window.addEventListener('pointermove', onMove, passive);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
  window.addEventListener('touchstart', onTouchStart, active);
  window.addEventListener('touchmove', onTouchMove, active);
  window.addEventListener('touchend', up, passive);
  window.addEventListener('click', onClick, true);
  document.documentElement.addEventListener('mouseleave', away);
  canvas.style.opacity = '1';
  resize();
  frame = requestAnimationFrame(step);

  return {
    melt(done) {
      up();
      melting = { time: 0, done };
    },
    unmelt() {
      melting = null;
      canvas.style.opacity = '1';
      if (!frame) { last = performance.now(); frame = requestAnimationFrame(step); }
    },
    stop() {
      cancelAnimationFrame(frame);
      document.body.style.cursor = '';
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', up);
      window.removeEventListener('click', onClick, true);
      document.documentElement.removeEventListener('mouseleave', away);
    },
  };
}
