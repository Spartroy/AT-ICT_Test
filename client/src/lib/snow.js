/**
 * "Let it snow" on a fixed canvas.
 *  - light snowfall that piles up on large surfaces (cards, panels) and along the bottom, following rounded corners
 *  - sweeping the pointer through a drift brushes snow off
 *  - pressing on a drift scoops a grainy snowball; rolling it grows it; letting go throws it
 *  - stack a smaller ball on a bigger one for a snowman; snowmen fight each other, and big ones hit the screen
 *  - hard landings and knocked-down snowmen slump back into the drift, where the snow can be scooped again
 *  - melt() melts everything away
 * createSnow(canvas) returns { stop, melt(done), unmelt }.
 */
const LEDGES = '.card, .hero, .stat, .flip, .rp-hero, [class*="card"], [class*="panel"]';
const BARS = '.tabbar, .mbar';  // fixed bottom bars on phones: the ground sits on top of them
const BIN = 6;                  // px width of one column of a drift
const BALL_MAX = 44;            // biggest snowball radius
const BALLS_MAX = 14;
const GRAVITY = 1300;      // loose crumbs
const BALL_GRAVITY = 2000; // snowballs fall with a bit of weight
const SHOT_GRAVITY = 1600;
const SMASH = 900;         // landing speed that breaks a ball into the drift
const FOLLOW = 18;         // how tightly a carried ball trails the hand (higher is tighter)
const SNOW = '#e9eef4';
const INK = '#1d1a24';     // cartoon outline of a finished snowman
const SPRITE_R = 48;       // balls are drawn once at this size and scaled, so growing never flickers

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, p) => a + (b - a) * p;
const easeOut = (p) => 1 - (1 - p) ** 3;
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
  let slumps = [];      // snow still spreading into a drift after a smash or a collapse
  let sinkers = [];     // the balls of a knocked-down snowman, sinking into their own mound
  let caps = [];        // caps left lying where a snowman fell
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

  const flake = (anywhere) => ({ x: rand(0, w), y: anywhere ? rand(-h, 0) : rand(-60, -8), r: rand(0.8, 2), speed: rand(24, 52), sway: rand(8, 26), phase: rand(0, 6.28), loose: false, vx: 0, vy: 0, life: 1 });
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
      if (j >= 0 && j < s.bins.length && s.bins[j] < capAt(s, j)) s.bins[j] = Math.min(capAt(s, j), s.bins[j] + amount * k);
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
  const relax = (s, dt) => { // steep sides slump into a smooth drift, at the same pace on any screen
    const b = s.bins;
    const rate = Math.min(0.25, dt * 8);
    for (let i = 0; i < b.length - 1; i += 1) {
      const d = b[i] - b[i + 1];
      if (Math.abs(d) > 3.5) { const move = (d - Math.sign(d) * 3.5) * rate; b[i] -= move; b[i + 1] += move; }
    }
  };

  // ---------------------------------------------------------------- snow settling back into a drift
  /** A mound that rises, spreads and flattens. A crater has a notch with a raised rim either side. */
  const slump = (el, dx, keys, crater = false) => { slumps.push({ el, dx, keys, crater, age: 0, added: new Map() }); };
  const slumpStep = (dt) => {
    slumps = slumps.filter(m => {
      const s = m.el ? ledges.get(m.el) : ground;
      if (!s) return false;
      m.age += dt;
      // keys are [time, height, width]; ease between the two around the current age
      const last = m.keys[m.keys.length - 1];
      let to = m.keys.findIndex(k => k[0] > m.age);
      if (to < 0) to = m.keys.length - 1;
      const a = m.keys[Math.max(0, to - 1)];
      const b = m.keys[to];
      const p = easeOut(clamp((m.age - a[0]) / Math.max(0.001, b[0] - a[0]), 0, 1));
      const high = lerp(a[1], b[1], p);
      const half = Math.max(BIN, lerp(a[2], b[2], p) / 2);
      const next = new Map();
      for (let i = Math.floor((m.dx - half) / BIN); i <= Math.floor((m.dx + half) / BIN); i += 1) {
        if (i < 0 || i >= s.bins.length) continue;
        const u = (i * BIN + BIN / 2 - m.dx) / half;
        if (Math.abs(u) >= 1) continue;
        let v = high * (0.5 + 0.5 * Math.cos(u * Math.PI));
        if (m.crater) v *= 1 - 0.85 * Math.exp(-((u / 0.24) ** 2));
        next.set(i, v);
      }
      new Set([...m.added.keys(), ...next.keys()]).forEach(i => {
        s.bins[i] = Math.max(0, s.bins[i] + (next.get(i) || 0) - (m.added.get(i) || 0));
      });
      m.added = next;
      return m.age < last[0];
    });
  };

  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    want = clamp(Math.round((w * h) / 20000), 24, 80);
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
  const spray = (x, y, r, n) => { for (let i = 0; i < n; i += 1) chunk(x + rand(-r, r) * 0.6, y + rand(-r, r) * 0.6, rand(-220, 220), rand(-320, 40)); };
  const burst = (b) => {
    spray(b.x, b.y, b.r, Math.min(26, b.r));
    balls = balls.filter(o => o !== b);
  };
  /** A hard landing: crumbs fly and the ball's snow stays behind as a cratered mound. */
  const smash = (b, el, s) => {
    burst(b);
    slump(el, b.x - s.rect.left, [[0, 0, b.r * 2], [0.09, b.r * 1.05, b.r * 3], [0.3, b.r * 0.8, b.r * 3.8]], true);
  };
  const grow = (b, amount) => { b.r = Math.min(BALL_MAX, Math.sqrt(b.r * b.r + amount * 2.2)); };
  const newBall = (x, y, r) => ({ x, y, r, vx: 0, vy: 0, on: null, seed: Math.floor(rand(1, 2e9)), spin: 0 });

  const stackOn = (b, o) => {
    b.on = { ball: o, dx: clamp(b.x - o.x, -o.r * 0.15, o.r * 0.15) };
    // a third ball becomes the head, so an oversized one is packed down to fit
    b.fit = o.on?.ball ? Math.min(b.r, o.r * 0.85) : b.r;
    b.fromX = b.x - o.x;
    b.fromY = b.y - o.y;
    b.settle = 0;
    b.vx = 0;
    b.vy = 0;
  };

  /** The ball `b` would sit on if let go here: the free top of a stack below it, three balls at most. */
  const seatFor = (b, reach) => balls.find(o => {
    if (o === b || o === held || o.on?.ball === b || level(o) > 1) return false;
    if (balls.some(k => k !== b && k.on?.ball === o)) return false;
    const snowman = level(o) === 1;
    if (!snowman && b.r > o.r * 1.25) return false;
    const gap = o.y - b.y;
    return Math.abs(b.x - o.x) < Math.max(o.r, b.r * 0.8) && gap > o.r * 0.3 && gap < b.r + o.r * (1 + reach * 4);
  });

  /** The carried ball trails the hand like a weight, rides on top of the snow and collects it. */
  const carry = (b, dt) => {
    if (!b.moved) b.moved = Math.hypot(pointer.x - b.grabX, pointer.y - b.grabY) > 5;
    if (!b.moved) return;
    const k = 1 - Math.exp(-FOLLOW * dt);
    const px = b.x;
    const py = b.y;
    b.x += (pointer.x - b.x) * k;
    b.y += (pointer.y - b.y) * k;
    surfaces().forEach(s => {
      if (!over(s, b.x) || py > s.rect.top) return; // only surfaces the ball is above
      const top = baseAt(s, b.x) - heightAt(s, b.x) * 0.5;
      if (b.y + b.r < top) return;
      b.y = Math.min(b.y, top - b.r * 0.9);
      const along = Math.abs(b.x - px);
      if (along > 0.3) grow(b, carve(s, b.x, b.r * 0.6, Math.min(3, along * 0.6)));
    });
    b.spin += (b.x - px) / b.r;
  };

  const physics = (b, dt) => {
    if (b === held) { carry(b, dt); return; }
    b.wob = Math.max(0, (b.wob || 0) - dt);
    // riding on another ball (snowman) or resting on a drift: stay with it, following scrolling
    if (b.on) {
      if (b.on.ball) {
        const base = b.on.ball;
        if (balls.includes(base) && !(base === held && held.moved) && Math.hypot(base.vx, base.vy) < 260) {
          if (b.fit && b.r > b.fit) b.r = Math.max(b.fit, b.r - 60 * dt);
          const tx = b.on.dx;
          const ty = -(base.r + b.r) * 0.78;
          b.settle = Math.min(1, (b.settle ?? 1) + dt / 0.22);
          const p = 1 - (1 - b.settle) ** 2; // sinks into place, no overshoot
          b.x = base.x + lerp(b.fromX ?? tx, tx, p);
          b.y = base.y + lerp(b.fromY ?? ty, ty, p);
          return;
        }
        b.on = null;
      } else {
        const s = b.on.el ? ledges.get(b.on.el) : ground;
        const x = s && (b.on.el ? s.rect.left + b.on.dx : b.x);
        if (s && !s.hidden && x >= s.rect.left && x <= s.rect.right) {
          b.x = x;
          b.sink = lerp(b.sink ?? heightAt(s, x), heightAt(s, x), Math.min(1, dt * 10)); // ease over new snow
          b.y = baseAt(s, x) - b.sink * 0.5 - b.r;
          return;
        }
        if (s && s.hidden) return;
        b.on = null;
      }
    }
    const prevBottom = b.y + b.r;
    b.vy += BALL_GRAVITY * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.spin += (b.vx * dt) / b.r;
    if (b.x < b.r || b.x > w - b.r) { b.vx *= -0.55; b.x = clamp(b.x, b.r, w - b.r); }

    // dropped gently over a snowman or a ball: take the top spot
    if (b.vy > 0 && Math.hypot(b.vx, b.vy) < 1100) {
      const seat = seatFor(b, 0.15);
      if (seat) { stackOn(b, seat); return; }
    }

    // other balls bounce apart
    for (const o of balls) {
      if (o === b || o === held || o.on?.ball === b) continue;
      const dx = b.x - o.x;
      const dy = b.y - o.y;
      const d = Math.hypot(dx, dy) || 1;
      const min = (b.r + o.r) * 0.88;
      if (d >= min) continue;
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
        if (!o.on) { o.vx += nx * hit * 0.6; o.vy += ny * hit * 0.4; } else if (hit < -800) { o.on = null; o.vx += nx * hit * 0.5; }
        if (hit < -1500) { burst(b); return; }
      }
    }

    for (const [el, s] of [[null, ground], ...ledges]) {
      if (!over(s, b.x)) continue;
      const top = baseAt(s, b.x) - heightAt(s, b.x) * 0.5;
      if ((el && prevBottom > baseAt(s, b.x) + 6) || b.y + b.r < top || b.vy < 0) continue;
      if (b.vy > SMASH) { smash(b, el, s); return; }
      b.y = top - b.r;
      if (el && curve(s, b.x) > 1) b.vx += (b.x < s.rect.left + s.radius ? -1 : 1) * GRAVITY * 0.5 * dt; // rolls off a rounded corner
      if (b.vy > 260) { b.vy *= -0.14; b.vx *= 0.75; }
      else {
        b.vy = 0;
        b.thrown = false;
        b.vx *= 1 - 3.2 * dt;
        if (Math.abs(b.vx) > 40) grow(b, carve(s, b.x, b.r * 0.5, 1.5)); // rolling picks up snow
        else { b.vx = 0; b.sink = heightAt(s, b.x); b.on = { el, dx: b.x - s.rect.left }; }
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
        const T = clamp(Math.abs(target.x - x) / 700, 0.4, 0.8);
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

  const edge = 'rgba(112, 146, 188, 0.4)';

  /** A soft, slightly uneven ball of the same snow as the drifts. */
  const sprite = (r, seed) => {
    const size = Math.ceil(r * 2.2 + 8);
    const c = document.createElement('canvas');
    c.width = size * dpr;
    c.height = size * dpr;
    const g = c.getContext('2d');
    g.scale(dpr, dpr);
    const next = seeded(seed % 2147483646 || 1);
    const m = size / 2;
    const waves = [[2, 0.03], [3, 0.022], [5, 0.01]].map(([f, a]) => [f, a, next() * 6.2832]);
    g.beginPath();
    for (let i = 0; i <= 64; i += 1) {
      const a = (i / 64) * 6.2832;
      const k = r * waves.reduce((sum, [f, amp, phase]) => sum + amp * Math.sin(f * a + phase), 1);
      g[i ? 'lineTo' : 'moveTo'](m + Math.cos(a) * k, m + Math.sin(a) * k);
    }
    g.closePath();
    g.fillStyle = SNOW;
    g.fill();
    g.strokeStyle = edge;
    g.lineWidth = Math.max(0.8, r / 40);
    g.stroke();
    for (let i = 0; i < 26; i += 1) { // faint speckles, so rolling can be seen
      const a = next() * 6.2832;
      const d = Math.sqrt(next()) * r * 0.85;
      dot(g, m + Math.cos(a) * d, m + Math.sin(a) * d, r * (0.012 + next() * 0.022), 'rgba(150,175,205,0.22)');
    }
    return { c, size };
  };

  const drawBall = (b, cache = b) => {
    if (!cache.sprite) cache.sprite = sprite(SPRITE_R, b.seed);
    const { c, size } = cache.sprite;
    const k = b.r / SPRITE_R;
    const x = b.x + Math.sin((b.wob || 0) * 28) * (b.wob || 0) * 6;
    ctx.save();
    ctx.translate(x, b.y);
    ctx.rotate(b.spin || 0);
    ctx.drawImage(c, (-size * k) / 2, (-size * k) / 2, size * k, size * k);
    ctx.restore();
    const shade = ctx.createRadialGradient(x - b.r * 0.3, b.y - b.r * 0.35, b.r * 0.35, x, b.y, b.r); // light does not roll with the ball
    shade.addColorStop(0, 'rgba(140,165,195,0)');
    shade.addColorStop(0.65, 'rgba(140,165,195,0)');
    shade.addColorStop(1, 'rgba(140,165,195,0.2)');
    dot(ctx, x, b.y, b.r * 0.96, shade);
  };

  /** A ball, the crease where it sits on another, or the snow gathered round its foot. */
  const drawPlaced = (b) => {
    const base = b.on?.ball;
    if (base && b !== held) { // soft crease at the neck
      ctx.save();
      ctx.beginPath();
      ctx.arc(base.x, base.y, base.r * 0.96, 0, 6.2832);
      ctx.clip();
      dot(ctx, b.x, b.y + b.r * 0.14, b.r * 1.02, `rgba(130,155,188,${0.2 * (b.settle ?? 1)})`);
      ctx.restore();
    }
    drawBall(b);
    if (b.on && !base && b !== held && !balls.some(k => k.on?.ball === b)) {
      const y = b.y + b.r;
      ctx.beginPath();
      ctx.moveTo(b.x - b.r * 1.25, y + 1);
      ctx.bezierCurveTo(b.x - b.r * 0.7, y, b.x - b.r * 0.75, y - b.r * 0.26, b.x, y - b.r * 0.2);
      ctx.bezierCurveTo(b.x + b.r * 0.75, y - b.r * 0.26, b.x + b.r * 0.7, y, b.x + b.r * 1.25, y + 1);
      ctx.closePath();
      ctx.fillStyle = SNOW;
      ctx.fill();
    }
  };
  /** How high up a stack a ball is, so upper balls are drawn in front. */
  const level = (b) => { let n = 0; for (let o = b.on?.ball; o && n < BALLS_MAX; o = o.on?.ball) n += 1; return n; };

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
      ctx.fillStyle = SNOW;
      ctx.fill();
      ctx.strokeStyle = edge;
      ctx.lineWidth = 0.8;
      ctx.stroke();
      i = j + 1;
    }
  };

  // each snowman gets one outfit: santa hat, top hat or beanie, with its own scarf
  const OUTFITS = [
    { hat: 'santa', scarf: ['#d8252f', '#2f9e44'] },
    { hat: 'top', scarf: ['#1f5fbf', '#f2c52e'] },
    { hat: 'beanie', scarf: ['#c92a3a', '#2a2530'] },
  ];
  const outfit = (seed) => OUTFITS[seed % OUTFITS.length];

  const ink = (width) => { ctx.strokeStyle = INK; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke(); };
  const paint = (color, width) => { ctx.fillStyle = color; ctx.fill(); ink(width); };

  /** One ball of a finished snowman: white, shaded down the left, freckled, boldly outlined. */
  const toonBall = (b) => {
    const x = b.x + Math.sin((b.wob || 0) * 28) * (b.wob || 0) * 6;
    const { y, r } = b;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 6.2832);
    ctx.fillStyle = '#b9c3d1';
    ctx.fill();
    ctx.clip();
    dot(ctx, x + r * 0.22, y - r * 0.1, r * 0.98, '#f6f9fd');
    const next = seeded(b.seed % 2147483646 || 1);
    for (let i = 0; i < 7; i += 1) {
      const a = next() * 6.2832;
      const d = (0.35 + next() * 0.5) * r;
      dot(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.03 + next() * 0.05), 'rgba(150, 196, 232, 0.55)');
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 6.2832);
    ink(Math.max(1.6, r * 0.085));
  };

  /** A jointed stick arm ending in a three-fingered hand. `raise` swings it up. */
  const arm = (body, side, raise) => {
    const R = body.r;
    const line = Math.max(2.2, R * 0.13);
    const shoulder = [body.x + side * R * 0.62, body.y - R * 0.3];
    const elbow = [shoulder[0] + side * R * 0.55, shoulder[1] + R * (0.3 - raise * 0.6)];
    const hand = [elbow[0] + side * R * 0.34, elbow[1] + R * (0.3 - raise * 1.1)];
    const angle = Math.atan2(hand[1] - elbow[1], hand[0] - elbow[0]);
    const bones = () => {
      ctx.beginPath();
      ctx.moveTo(shoulder[0], shoulder[1]);
      ctx.lineTo(elbow[0], elbow[1]);
      ctx.lineTo(hand[0], hand[1]);
      [-0.75, 0, 0.75].forEach(f => { ctx.moveTo(hand[0], hand[1]); ctx.lineTo(hand[0] + Math.cos(angle + f) * R * 0.24, hand[1] + Math.sin(angle + f) * R * 0.24); });
    };
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    bones();
    ink(line + Math.max(2, R * 0.09));
    bones();
    ctx.strokeStyle = '#8a5230';
    ctx.lineWidth = line;
    ctx.stroke();
  };

  /** A checked scarf round the neck with one end hanging down. */
  const scarf = (head, body, look, colors) => {
    const r = head.r;
    const x = head.x;
    const y = (head.y + r * 0.9 + body.y - body.r * 0.9) / 2;
    const half = r * 0.92;
    const thick = r * 0.34;
    const side = look < 0 ? -1 : 1;
    const line = Math.max(1.4, r * 0.08);
    const cloth = (shape, stripes) => {
      shape();
      ctx.fillStyle = colors[0];
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = colors[1];
      stripes();
      ctx.restore();
      shape();
      ink(line);
    };
    const tx = x + side * r * 0.26;
    cloth(() => { // the hanging end
      ctx.beginPath();
      ctx.moveTo(tx - r * 0.2, y);
      ctx.lineTo(tx + r * 0.2, y);
      ctx.lineTo(tx + r * 0.27 + side * r * 0.04, y + r * 0.95);
      ctx.lineTo(tx - r * 0.2 + side * r * 0.04, y + r * 0.98);
      ctx.closePath();
    }, () => { for (let k = 0; k < 2; k += 1) ctx.fillRect(tx - r * 0.4, y + r * (0.3 + k * 0.4), r * 0.8, r * 0.2); });
    cloth(() => { // the wrap
      ctx.beginPath();
      ctx.moveTo(x - half, y - thick * 0.75);
      ctx.quadraticCurveTo(x, y + thick * 0.1, x + half, y - thick * 0.75);
      ctx.quadraticCurveTo(x + half * 1.14, y - thick * 0.1, x + half * 0.96, y + thick * 0.35);
      ctx.quadraticCurveTo(x, y + thick * 1.25, x - half * 0.96, y + thick * 0.35);
      ctx.quadraticCurveTo(x - half * 1.14, y - thick * 0.1, x - half, y - thick * 0.75);
      ctx.closePath();
    }, () => { for (let k = -2; k <= 2; k += 1) ctx.fillRect(x + k * r * 0.44 - r * 0.1, y - thick * 2, r * 0.2, thick * 4); });
  };

  /** Faces, scarf, buttons, arms and a hat, popping in when a stack is made. */
  const dress = (stack) => {
    const base = stack[0];
    const head = stack[stack.length - 1];
    const body = stack[stack.length - 2];
    const look0 = outfit(base.seed);
    const age = (clock - (base.builtAt || clock)) / 1000;
    const pop = (delay) => { const p = clamp((age - delay * 0.5) / 0.25, 0, 1); return p <= 0 ? 0 : backOut(p); };
    const at = (x, y, s, draw) => { if (s <= 0) return; ctx.save(); ctx.translate(x, y); ctx.scale(s, s); draw(); ctx.restore(); };
    const r = head.r;
    const swing = Math.max(0, 1 - (clock - (base.swingAt || -1e9)) / 420);
    const hurt = stack.some(b => b.wob > 0);
    // watch the pointer when it is around, otherwise whoever was last thrown at
    const aim = swing > 0 || pointer.x < -900 ? (base.side || 1) : clamp((pointer.x - head.x) / 140, -1, 1);
    head.look = lerp(head.look || 0, aim, 0.12);
    const look = head.look;

    ctx.save();
    ctx.globalAlpha = clamp(age / 0.25, 0, 1); // the soft balls firm up into the drawn snowman
    stack.forEach(toonBall);
    ctx.restore();

    [-0.15, 0.25, 0.62].forEach((f, i) => at(body.x + look * body.r * 0.3, body.y + body.r * f, pop(0.35 + i * 0.07), () => {
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(1.8, body.r * 0.1), 0, 6.2832);
      paint('#4a4652', Math.max(1, body.r * 0.05));
    }));

    const fx = head.x + look * r * 0.24;
    [-1, 1].forEach(side => at(fx + side * r * 0.3, head.y - r * 0.12, pop(0.05), () => {
      const e = Math.max(1.8, r * 0.12);
      if (hurt) { // squeezed shut: > <
        ctx.beginPath();
        ctx.moveTo(side * e, -e);
        ctx.lineTo(-side * e * 0.6, 0);
        ctx.lineTo(side * e, e);
        ink(Math.max(1.4, r * 0.08));
        return;
      }
      dot(ctx, 0, 0, e, INK);
      dot(ctx, e * 0.3, -e * 0.3, e * 0.35, '#fff');
    }));

    at(head.x, head.y, pop(0.3), () => scarfAt(stack, look, look0));

    at(fx, head.y + r * 0.14, pop(0.08), () => { // carrot nose, pointing where it looks
      const side = look < 0 ? -1 : 1;
      const len = r * (0.45 + Math.abs(look) * 0.65);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.14);
      ctx.quadraticCurveTo(side * len * 0.6, -r * 0.1, side * len, r * 0.07);
      ctx.quadraticCurveTo(side * len * 0.5, r * 0.17, 0, r * 0.14);
      ctx.quadraticCurveTo(-side * r * 0.1, 0, 0, -r * 0.14);
      paint('#f5891f', Math.max(1.2, r * 0.07));
    });

    ctx.save();
    ctx.globalAlpha = clamp((age - 0.1) / 0.2, 0, 1);
    if (pop(0.25) > 0) [-1, 1].forEach(side => arm(body, side, side === (base.side || 1) ? Math.sin(swing * 3.1416) : 0));
    ctx.restore();

    const p = clamp((age - 0.5) / 0.6, 0, 1); // the hat is dropped on from above
    if (p > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, p * 2);
      drawCap(head.x + look * r * 0.06, head.y - r * 0.6 - (1 - backOut(p)) * r * 3, r, look0.hat, look * 0.06);
      ctx.restore();
    }
  };
  /** The scarf sits in page coordinates, so it is drawn outside the pop transform. */
  const scarfAt = (stack, look, style) => {
    const head = stack[stack.length - 1];
    ctx.translate(-head.x, -head.y);
    scarf(head, stack[stack.length - 2], look, style.scarf);
  };

  const drawCap = (x, y, r, kind = 'santa', tilt = 0) => {
    const line = Math.max(1.4, r * 0.08);
    const band = (top, height, half, color) => {
      ctx.beginPath();
      ctx.moveTo(-half, top);
      ctx.quadraticCurveTo(0, top - r * 0.12, half, top);
      ctx.quadraticCurveTo(half + height * 0.6, top + height / 2, half, top + height);
      ctx.quadraticCurveTo(0, top + height - r * 0.12, -half, top + height);
      ctx.quadraticCurveTo(-half - height * 0.6, top + height / 2, -half, top);
      paint(color, line);
    };
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    if (kind === 'top') {
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.08, r * 0.24, 0, 0, 6.2832);
      paint('#35313a', line);
      ctx.beginPath();
      ctx.moveTo(-r * 0.66, 0);
      ctx.lineTo(-r * 0.74, -r * 1.02);
      ctx.quadraticCurveTo(0, -r * 1.22, r * 0.74, -r * 1.02);
      ctx.lineTo(r * 0.66, 0);
      ctx.quadraticCurveTo(0, r * 0.16, -r * 0.66, 0);
      paint('#35313a', line);
      band(-r * 0.36, r * 0.24, r * 0.66, '#8f1f24');
    } else {
      const santa = kind === 'santa';
      ctx.beginPath();
      ctx.moveTo(-r * 0.86, 0);
      ctx.bezierCurveTo(-r * 0.9, -r * (santa ? 1.05 : 1.2), r * (santa ? 0.6 : 0.9), -r * (santa ? 1.25 : 1.2), r * 0.86, 0);
      ctx.closePath();
      paint(santa ? '#d3202a' : '#8d2a50', line);
      band(-r * 0.14, r * 0.34, r * 0.9, santa ? '#f3eee2' : '#73203f');
      ctx.beginPath();
      ctx.arc(santa ? -r * 0.92 : -r * 0.3, santa ? r * 0.02 : -r * 0.95, r * 0.24, 0, 6.2832);
      paint(santa ? '#f3eee2' : '#1f4d78', line);
    }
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
    const surface = sf || ground;
    const where = sf ? el : null;
    const dx = base.x - surface.rect.left;
    const r = base.r;
    const n = stack.length;
    stack.forEach(b => spray(b.x, b.y, b.r, Math.min(10, b.r * 0.5)));
    balls = balls.filter(b => !stack.includes(b));
    // the head sinks into the body, then one dome spreads and flattens
    stack.forEach(b => sinkers.push({ el: where, ball: { ...b, on: null }, dx: b.x - surface.rect.left, up: baseAt(surface, b.x) - b.y, age: 0 }));
    slump(where, dx, [[0, 0, r * 2], [0.16, r * (0.8 + n * 0.2), r * 3.4], [0.65, r * (0.5 + n * 0.1), r * 5.4]]);
    const head = stack[n - 1];
    caps.push({ el: where, dx: dx - r * 0.4, kind: outfit(base.seed).hat, age: 0, from: baseAt(surface, head.x) - head.y, head: head.r });
    if (caps.length > 6) caps.shift();
  };

  const drawSinkers = (dt) => {
    sinkers = sinkers.filter(k => {
      const s = k.el ? ledges.get(k.el) : ground;
      k.age += dt;
      const p = k.age / 0.16;
      if (!s || p >= 1) return false;
      const x = s.rect.left + k.dx;
      drawBall({ ...k.ball, x, y: baseAt(s, x) - k.up * (1 - p * p), r: k.ball.r * (1 - 0.3 * p) }, k.ball);
      return true;
    });
  };

  /** The cap drops onto the mound, lies there a while, then fades. */
  const drawFallenCaps = (dt) => {
    caps = caps.filter(c => {
      const s = c.el ? ledges.get(c.el) : ground;
      c.age += dt;
      if (!s) return false;
      if (s.hidden) return c.age < 8;
      const x = s.rect.left + c.dx;
      const fall = clamp(c.age / 0.3, 0, 1) ** 2;
      const rest = baseAt(s, x) - heightAt(s, x) * 0.9;
      ctx.save();
      ctx.globalAlpha = clamp(8 - c.age, 0, 1);
      drawCap(x, lerp(baseAt(s, x) - c.from - c.head * 0.55, rest, fall), c.head * 0.9, c.kind, -0.35 * fall);
      ctx.restore();
      return c.age < 8;
    });
  };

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
    slumps = [];
    sinkers = [];
    caps = [];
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
      if (!slumps.some(m => (m.el ? ledges.get(m.el) : ground) === s)) relax(s, dt);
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
      ctx.globalAlpha = f.loose ? 0.95 : 0.7;
      dot(ctx, f.x, f.y, f.r, SNOW);
      ctx.strokeStyle = edge;
      ctx.lineWidth = 0.7;
      ctx.stroke();
      return true;
    });
    ctx.globalAlpha = 1;
    if (!melting && falling < want && Math.random() < dt * want * 0.15) flakes.push(flake(false));

    balls.slice().forEach(b => physics(b, dt));
    drawSinkers(dt);
    slumpStep(dt);
    surfaces().forEach(drawDrift);
    drawFallenCaps(dt);
    balls.slice().sort((a, b) => level(a) - level(b)).forEach(drawPlaced);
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
      const s = driftUnder(e.clientX, e.clientY);
      if (!s) return;
      b = newBall(e.clientX, e.clientY, 8);
      grow(b, carve(s, e.clientX, 18, 7));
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
    if (pointer.x > -900) { held.x = lerp(held.x, pointer.x, 0.5); held.y = lerp(held.y, pointer.y, 0.5); } // catch up with the hand
    held.vx = fresh ? pointer.vx : 0;
    held.vy = fresh ? pointer.vy : 0;
    surfaces().forEach(s => {
      const top = baseAt(s, held.x) - heightAt(s, held.x) * 0.5;
      if (over(s, held.x) && held.y <= s.rect.top + 4 && held.y + held.r > top) held.y = top - held.r;
    });
    // let go just above a ball or a snowman: snap on, even if a card edge is behind them
    const under = Math.hypot(held.vx, held.vy) < 750 && seatFor(held, 0.25);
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
