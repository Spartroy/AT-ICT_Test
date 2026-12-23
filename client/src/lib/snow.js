/**
 * "Let it snow" on a fixed canvas.
 *  - flakes drift down and pile up into smooth drifts on buttons, cards, inputs and along the bottom of the screen
 *  - sweeping the pointer through a drift brushes snow off, which falls under gravity
 *  - pressing on a drift scoops a snowball; dragging it through snow makes it bigger; letting go throws it
 *  - balls roll, bounce and stack; stack a smaller ball on a bigger one and it becomes a snowman
 * createSnow(canvas) starts it and returns a stop function.
 */
const LEDGES = 'button:not(.snow-toggle), .btn, [role="button"], [role="tab"], input:not([type="checkbox"]):not([type="radio"]), textarea, select, .card, .atp .hero, .flip, header.nav';
const BARS = '.tabbar, .mbar';  // fixed bottom bars on phones: the ground sits on top of them
const BIN = 6;                  // px width of one column of a drift
const BALL_MAX = 44;            // biggest snowball radius
const BALLS_MAX = 14;
const GRAVITY = 1300;

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createSnow(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  let w = 0;
  let h = 0;
  let floor = 0;
  let want = 0;
  let frame = 0;
  let last = performance.now();
  let scanned = 0;
  let flakes = [];
  let balls = [];
  let held = null;
  let swallowClick = false;
  const ledges = new Map(); // element -> { rect, bins, max }
  let ground = { rect: { left: 0, right: 0, top: 0 }, bins: [], max: 26 };
  const pointer = { x: -999, y: -999, vx: 0, vy: 0, t: 0 };

  const flake = (anywhere) => ({ x: rand(0, w), y: anywhere ? rand(-h, 0) : rand(-60, -8), r: rand(1.2, 3.4), speed: rand(28, 62), sway: rand(8, 26), phase: rand(0, 6.28), loose: false, vx: 0, vy: 0, life: 1 });
  const chunk = (x, y, vx, vy, r = rand(1.5, 3.2)) => { if (flakes.length < 320) flakes.push({ ...flake(false), x, y, vx, vy, r, loose: true, life: rand(1.2, 2.4) }); };

  // ---------------------------------------------------------------- drifts
  const binsFor = (width) => new Array(Math.max(1, Math.ceil(width / BIN))).fill(0);
  const binAt = (s, x) => clamp(Math.floor((x - s.rect.left) / BIN), 0, s.bins.length - 1);
  const over = (s, x) => x >= s.rect.left && x <= s.rect.right;
  const surfaces = () => [ground, ...ledges.values()];
  const heightAt = (s, x) => (over(s, x) ? s.bins[binAt(s, x)] : 0);

  const deposit = (s, x, amount) => {
    const i = binAt(s, x);
    [[-2, 0.1], [-1, 0.2], [0, 0.4], [1, 0.2], [2, 0.1]].forEach(([d, k]) => {
      const j = i + d;
      if (j >= 0 && j < s.bins.length) s.bins[j] = Math.min(s.max, s.bins[j] + amount * k);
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
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    want = Math.max(30, Math.min(100, Math.round((w * h) / 15000)));
    floor = h;
    ground = { rect: { left: 0, right: w, top: h }, bins: binsFor(w), max: w < 700 ? 18 : 28 };
    flakes = [];
    while (flakes.length < want) flakes.push(flake(true));
    scanned = 0;
  };

  /** Things on screen that nothing covers, so snow never settles on a hidden element. */
  const scan = () => {
    const seen = new Set();
    document.querySelectorAll(LEDGES).forEach(el => {
      const rect = el.getBoundingClientRect();
      if (rect.width < 30 || rect.height < 20 || rect.top < 10 || rect.top > h - 30 || rect.right < 0 || rect.left > w) return;
      const hit = document.elementFromPoint(clamp(rect.left + rect.width / 2, 0, w - 1), rect.top + 4);
      if (!hit || !el.contains(hit)) return;
      seen.add(el);
      const s = ledges.get(el);
      if (!s || s.bins.length !== Math.ceil(rect.width / BIN)) ledges.set(el, { rect, bins: binsFor(rect.width), max: rect.width > 220 ? 18 : 11 });
      else s.rect = rect;
    });
    ledges.forEach((_, el) => { if (!seen.has(el)) ledges.delete(el); });
    floor = h;
    document.querySelectorAll(BARS).forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.height && r.top > h / 2 && r.top < floor) floor = r.top;
    });
    ground.rect = { left: 0, right: w, top: floor };
  };

  // ---------------------------------------------------------------- snowballs
  const burst = (b) => {
    for (let i = 0; i < Math.min(26, b.r); i += 1) chunk(b.x + rand(-b.r, b.r) * 0.6, b.y + rand(-b.r, b.r) * 0.6, rand(-220, 220), rand(-260, 40));
    balls = balls.filter(o => o !== b);
  };
  const grow = (b, amount) => {
    const r = Math.min(BALL_MAX, Math.sqrt(b.r * b.r + amount * 2.2));
    b.r = r;
  };

  const physics = (b, dt) => {
    if (b === held) {
      const px = b.x;
      const py = b.y;
      b.x = pointer.x;
      b.y = pointer.y;
      const moved = Math.hypot(b.x - px, b.y - py);
      if (moved > 0.5) surfaces().forEach(s => {
        if (over(s, b.x) && b.y + b.r > s.rect.top - heightAt(s, b.x) && b.y < s.rect.top + 6) grow(b, carve(s, b.x, b.r * 0.6, 2.5));
      });
      return;
    }
    b.wob = Math.max(0, (b.wob || 0) - dt);
    // riding on another ball (snowman) or resting on a drift: stay with it, following scrolling
    if (b.on) {
      if (b.on.ball) {
        const base = b.on.ball;
        if (balls.includes(base) && base !== held && Math.hypot(base.vx, base.vy) < 260) {
          b.x = base.x + b.on.dx;
          b.y = base.y - (base.r + b.r) * 0.86;
          return;
        }
        b.on = null;
      } else {
        const s = b.on.el ? ledges.get(b.on.el) : ground;
        const x = s && (b.on.el ? s.rect.left + b.on.dx : b.x);
        if (s && over(s, x)) { b.x = x; b.y = s.rect.top - heightAt(s, x) * 0.5 - b.r; return; }
        b.on = null;
      }
    }
    const prevBottom = b.y + b.r;
    b.vy += GRAVITY * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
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
      if (!taken && dy < 0 && Math.abs(dx) < o.r * 0.85 && b.r <= o.r * 1.12 && Math.hypot(b.vx, b.vy) < 750) {
        b.on = { ball: o, dx: clamp(dx, -o.r * 0.15, o.r * 0.15) };
        b.vx = 0;
        b.vy = 0;
        b.wob = 0.4;
        return;
      }
      const nx = dx / d;
      const ny = dy / d;
      const hit = (b.vx - o.vx) * nx + (b.vy - o.vy) * ny;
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
      const top = s.rect.top - heightAt(s, b.x) * 0.5;
      if ((el && prevBottom > top + 6) || b.y + b.r < top || b.vy < 0) continue;
      if (b.vy > 1700) { burst(b); return; }
      b.y = top - b.r;
      if (b.vy > 170) { b.vy *= -0.22; b.vx *= 0.75; }
      else {
        b.vy = 0;
        b.vx *= 1 - 3.2 * dt;
        if (Math.abs(b.vx) > 40) grow(b, carve(s, b.x, b.r * 0.5, 1.5)); // rolling picks up snow
        else { b.vx = 0; b.on = { el, dx: b.x - s.rect.left }; }
      }
      return;
    }
    if (b.y - b.r > h + 80) balls = balls.filter(o => o !== b);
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
  const driftUnder = (x, y) => surfaces().find(s => over(s, x) && heightAt(s, x) >= 2.5 && y >= s.rect.top - heightAt(s, x) - 8 && y <= s.rect.top + 3);
  const ballUnder = (x, y) => [...balls].reverse().find(b => Math.hypot(b.x - x, b.y - y) <= b.r + 6);

  const down = (e) => {
    if (e.button > 0 || held) return;
    move(e.clientX, e.clientY);
    pointer.vx = 0;
    pointer.vy = 0;
    let b = ballUnder(e.clientX, e.clientY);
    if (!b) {
      const s = driftUnder(e.clientX, e.clientY);
      if (!s) return;
      b = { x: e.clientX, y: e.clientY, r: 8, vx: 0, vy: 0, on: null };
      grow(b, carve(s, e.clientX, 18, 7));
      balls.push(b);
      if (balls.length > BALLS_MAX) burst(balls[0]);
    }
    b.on = null;
    balls = balls.filter(o => o !== b).concat(b);
    held = b;
    swallowClick = true;
    e.preventDefault();
    e.stopPropagation();
    document.body.style.cursor = 'grabbing';
  };
  const up = () => {
    if (!held) return;
    const fresh = performance.now() - pointer.t < 90;
    if (pointer.x > -900) { held.x = pointer.x; held.y = pointer.y; } // released between two frames
    held.vx = fresh ? pointer.vx * 0.8 : 0;
    held.vy = fresh ? pointer.vy * 0.8 : 0;
    surfaces().forEach(s => {
      const top = s.rect.top - heightAt(s, held.x) * 0.5;
      if (over(s, held.x) && held.y <= s.rect.top + 4 && held.y + held.r > top) held.y = top - held.r;
    });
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

  // ---------------------------------------------------------------- drawing
  const drawDrift = (s) => {
    const { bins, rect } = s;
    let i = 0;
    while (i < bins.length) {
      if (bins[i] < 0.6) { i += 1; continue; }
      let j = i;
      while (j + 1 < bins.length && bins[j + 1] >= 0.6) j += 1;
      const x0 = rect.left + i * BIN;
      const x1 = Math.min(rect.right, rect.left + (j + 1) * BIN);
      ctx.beginPath();
      ctx.moveTo(x0, rect.top + 2);
      for (let k = i; k <= j; k += 1) {
        const x = Math.min(rect.right, rect.left + k * BIN + BIN / 2);
        const y = rect.top - bins[k];
        const nx = k < j ? rect.left + (k + 1) * BIN + BIN / 2 : x1;
        const ny = k < j ? rect.top - bins[k + 1] : rect.top + 1;
        ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
      }
      ctx.lineTo(x1, rect.top + 2);
      ctx.quadraticCurveTo((x0 + x1) / 2, rect.top + 4, x0, rect.top + 2);
      ctx.fillStyle = '#eef2f6';
      ctx.fill();
      ctx.strokeStyle = 'rgba(120, 155, 195, 0.35)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      i = j + 1;
    }
  };

  const dot = (x, y, r, color) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fillStyle = color; ctx.fill(); };
  const drawBall = (b) => {
    const x = b.x + Math.sin((b.wob || 0) * 28) * (b.wob || 0) * 6;
    const g = ctx.createRadialGradient(x - b.r * 0.35, b.y - b.r * 0.4, b.r * 0.15, x, b.y, b.r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#d9e3ee');
    dot(x, b.y, b.r, g);
    ctx.strokeStyle = 'rgba(120, 155, 195, 0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
  };

  /** Faces, buttons, arms and a hat for stacked balls. */
  const dress = () => {
    balls.forEach(base => {
      if (base.on?.ball) return;
      const stack = [base];
      let top = base;
      for (;;) {
        const next = balls.find(k => k.on?.ball === top);
        if (!next || stack.includes(next)) break;
        stack.push(next);
        top = next;
      }
      if (stack.length < 2) return;
      const head = stack[stack.length - 1];
      const body = stack[stack.length - 2];
      const r = head.r;
      const { x, y } = head;
      dot(x - r * 0.32, y - r * 0.18, Math.max(1.6, r * 0.11), '#1a1a1a');
      dot(x + r * 0.32, y - r * 0.18, Math.max(1.6, r * 0.11), '#1a1a1a');
      ctx.beginPath(); // carrot nose
      ctx.moveTo(x, y - r * 0.02);
      ctx.lineTo(x + r * 0.95, y + r * 0.16);
      ctx.lineTo(x, y + r * 0.22);
      ctx.fillStyle = '#f08a24';
      ctx.fill();
      for (let k = -2; k <= 2; k += 1) dot(x + k * r * 0.17, y + r * (0.55 - Math.abs(k) * 0.07), Math.max(1, r * 0.06), '#1a1a1a');
      [-0.3, 0.05, 0.4].forEach(f => dot(body.x, body.y + body.r * f, Math.max(1.4, body.r * 0.09), '#1a1a1a'));
      ctx.strokeStyle = '#7a4a24'; // twig arms
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(2, body.r * 0.1);
      [-1, 1].forEach(side => {
        const sx = body.x + side * body.r * 0.85;
        const ex = body.x + side * body.r * 1.75;
        const ey = body.y - body.r * 0.55;
        ctx.beginPath();
        ctx.moveTo(sx, body.y - body.r * 0.1);
        ctx.lineTo(ex, ey);
        ctx.moveTo((sx + ex) / 2 + side * body.r * 0.15, (body.y - body.r * 0.1 + ey) / 2);
        ctx.lineTo((sx + ex) / 2 + side * body.r * 0.35, ey - body.r * 0.15);
        ctx.stroke();
      });
      if (stack.length >= 3) { // the full three-ball snowman earns an AT-ICT crimson hat
        ctx.fillStyle = '#ca133e';
        ctx.fillRect(x - r * 0.62, y - r * 1.65, r * 1.24, r * 0.82);
        ctx.fillRect(x - r, y - r * 0.92, r * 2, r * 0.2);
        ctx.fillStyle = '#f1c44f';
        ctx.fillRect(x - r * 0.62, y - r * 1.12, r * 1.24, r * 0.16);
      }
    });
  };

  // ---------------------------------------------------------------- loop
  const step = (now) => {
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    if (now - scanned > 500) { scan(); scanned = now; }
    ledges.forEach((s, el) => { s.rect = el.getBoundingClientRect(); });
    if (now - pointer.t > 90) { pointer.vx = 0; pointer.vy = 0; }
    ctx.clearRect(0, 0, w, h);

    // drifts keep building even between visible flakes
    surfaces().forEach(s => {
      const width = s.rect.right - s.rect.left;
      if (Math.random() < dt * width * 0.035) deposit(s, s.rect.left + rand(0, width), rand(2, 4.5));
      relax(s);
    });

    // a quick sweep through a drift brushes it off
    const speed = Math.hypot(pointer.vx, pointer.vy);
    if (!held && speed > 110) {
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
        if (f.y >= floor - f.r) { deposit(ground, f.x, f.r * 1.5); return false; }
      } else {
        const prevY = f.y;
        f.phase += dt;
        f.y += f.speed * dt;
        f.x += Math.sin(f.phase) * f.sway * dt;
        if (f.x < -6) f.x = w + 6;
        if (f.x > w + 6) f.x = -6;
        const near = Math.hypot(f.x - pointer.x, f.y - pointer.y) < 36;
        if (near) { f.loose = true; f.vx = (f.x - pointer.x) * 5 + pointer.vx * 0.25; f.vy = -rand(20, 110); }
        const landed = surfaces().find(s => over(s, f.x) && prevY <= s.rect.top - heightAt(s, f.x) && f.y >= s.rect.top - heightAt(s, f.x));
        if (landed) { deposit(landed, f.x, f.r * 2); return false; }
        if (f.y > h + 8) return false;
        falling += 1;
      }
      ctx.globalAlpha = 0.92;
      dot(f.x, f.y, f.r, '#fff');
      ctx.strokeStyle = 'rgba(110, 150, 200, 0.5)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      return true;
    });
    ctx.globalAlpha = 1;
    if (falling < want && Math.random() < dt * want * 0.18) flakes.push(flake(false));

    surfaces().forEach(drawDrift);
    balls.slice().forEach(b => physics(b, dt));
    balls.forEach(drawBall);
    dress();
    frame = requestAnimationFrame(step);
  };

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
  resize();
  frame = requestAnimationFrame(step);

  return () => {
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
  };
}
