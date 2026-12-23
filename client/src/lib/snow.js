/**
 * Light snow on a fixed canvas. Flakes settle on the top edge of buttons; the mouse (or a finger) knocks them loose and
 * they fall under gravity to the bottom of the screen. createSnow(canvas) starts it and returns a stop function.
 */
const BUTTONS = 'button:not(.snow-toggle), .btn, [role="button"], [role="tab"]';
const BIN = 6;           // px width of one slot of a pile
const PILE_MAX = 9;      // px a pile can grow above its button
const STUCK_MAX = 220;   // settled flakes on the whole screen
const REACH = 36;        // px radius of the pointer
const GRAVITY = 900;     // px/s² for knocked flakes

const rand = (a, b) => a + Math.random() * (b - a);

export function createSnow(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  let w = 0;
  let h = 0;
  let frame = 0;
  let last = performance.now();
  let scanned = 0;
  let stuckCount = 0;
  let flakes = [];
  const ledges = new Map(); // button element -> { rect, bins }
  const pointer = { x: -999, y: -999, vx: 0, vy: 0, t: 0 };

  const falling = (anywhere) => ({
    x: rand(0, w), y: anywhere ? rand(-h, 0) : rand(-60, -8),
    r: rand(1.4, 3.6), vy: 0, vx: 0, speed: rand(28, 62), sway: rand(8, 26), phase: rand(0, 6.28),
    state: 'fall', el: null, rest: 0, alpha: 1
  });

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // a gentle amount: about 35 flakes on a phone, never more than 90
    const want = Math.max(28, Math.min(90, Math.round((w * h) / 17000)));
    const loose = flakes.filter(f => f.state !== 'fall');
    const fall = flakes.filter(f => f.state === 'fall').slice(0, want);
    while (fall.length < want) fall.push(falling(true));
    flakes = loose.concat(fall);
    scanned = 0;
  };

  /** Buttons that are on screen and not covered by anything, so snow never settles on a hidden one. */
  const scan = () => {
    const seen = new Set();
    document.querySelectorAll(BUTTONS).forEach(el => {
      const rect = el.getBoundingClientRect();
      if (rect.width < 30 || rect.height < 20 || rect.top < 12 || rect.top > h - 8 || rect.right < 0 || rect.left > w) return;
      const hit = document.elementFromPoint(Math.min(w - 1, Math.max(0, rect.left + rect.width / 2)), rect.top + 4);
      if (!hit || !el.contains(hit)) return;
      seen.add(el);
      const ledge = ledges.get(el);
      if (!ledge || ledge.bins.length !== Math.ceil(rect.width / BIN)) ledges.set(el, { rect, bins: new Array(Math.ceil(rect.width / BIN)).fill(0) });
      else ledge.rect = rect;
    });
    ledges.forEach((_, el) => { if (!seen.has(el)) ledges.delete(el); });
  };

  const release = (f, vx, vy) => {
    if (f.state === 'stuck') {
      stuckCount -= 1;
      const ledge = ledges.get(f.el);
      if (ledge && ledge.bins[f.bin] !== undefined) ledge.bins[f.bin] = Math.max(0, ledge.bins[f.bin] - f.r);
    }
    f.state = 'loose';
    f.el = null;
    f.vx = vx;
    f.vy = vy;
  };

  const knock = (f) => {
    const dx = f.x - pointer.x;
    const dy = f.y - pointer.y;
    const d = Math.hypot(dx, dy);
    if (d > REACH + f.r) return false;
    const push = 1 - d / (REACH + f.r);
    const nx = d ? dx / d : rand(-1, 1);
    release(f, nx * (60 + 160 * push) + pointer.vx * 0.25 + rand(-25, 25), -rand(50, 150) * push + pointer.vy * 0.15);
    return true;
  };

  const settle = (f, prevY) => {
    if (stuckCount >= STUCK_MAX) return false;
    for (const [el, ledge] of ledges) {
      const { rect, bins } = ledge;
      if (f.x < rect.left + 3 || f.x > rect.right - 3) continue;
      const bin = Math.min(bins.length - 1, Math.floor((f.x - rect.left) / BIN));
      const top = rect.top - bins[bin];
      if (prevY > top || f.y < top || bins[bin] >= PILE_MAX) continue;
      f.state = 'stuck';
      f.el = el;
      f.bin = bin;
      f.dx = f.x - rect.left;
      f.dy = -bins[bin] - f.r * 0.6;
      bins[bin] += f.r;
      stuckCount += 1;
      return true;
    }
    return false;
  };

  const step = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (now - scanned > 500) { scan(); scanned = now; }
    ledges.forEach((ledge, el) => { ledge.rect = el.getBoundingClientRect(); });
    if (now - pointer.t > 80) { pointer.vx = 0; pointer.vy = 0; }

    ctx.clearRect(0, 0, w, h);
    let respawn = 0;
    flakes = flakes.filter(f => {
      if (f.state === 'stuck') {
        const ledge = ledges.get(f.el);
        if (!ledge) release(f, rand(-20, 20), 0); // its button went away
        else {
          f.x = ledge.rect.left + f.dx;
          f.y = ledge.rect.top + f.dy;
          knock(f);
        }
      } else if (f.state === 'fall') {
        const prevY = f.y;
        f.phase += dt;
        f.y += f.speed * dt;
        f.x += Math.sin(f.phase) * f.sway * dt;
        if (f.x < -6) f.x = w + 6;
        if (f.x > w + 6) f.x = -6;
        if (!knock(f) && settle(f, prevY)) respawn += 1;
        if (f.y > h + 8) Object.assign(f, falling(false));
      } else if (f.state === 'loose') {
        f.vy += GRAVITY * dt;
        f.vx *= 1 - 1.4 * dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        if (f.x < f.r || f.x > w - f.r) { f.vx *= -0.5; f.x = Math.min(w - f.r, Math.max(f.r, f.x)); }
        if (f.y >= h - f.r) {
          f.y = h - f.r;
          if (f.vy > 120) { f.vy *= -0.28; f.vx *= 0.6; } // a small bounce
          else { f.state = 'rest'; f.rest = rand(1.6, 3.2); }
        }
      } else {
        f.rest -= dt;
        if (f.rest < 0) f.alpha -= dt * 1.5;
        if (f.alpha <= 0) return false;
      }

      ctx.globalAlpha = f.alpha * 0.92;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, 6.2832);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.lineWidth = 0.8; // a cool rim so flakes still show on white sections
      ctx.strokeStyle = 'rgba(110, 150, 200, 0.55)';
      ctx.stroke();
      return true;
    });
    ctx.globalAlpha = 1;
    // each flake that settled or was knocked off is replaced from the top, within the same gentle total
    const want = Math.max(28, Math.min(90, Math.round((w * h) / 17000)));
    const inAir = flakes.reduce((n, f) => n + (f.state === 'fall' ? 1 : 0), 0);
    if (inAir < want && (respawn || Math.random() < dt * 4)) flakes.push(falling(false));
    frame = requestAnimationFrame(step);
  };

  const move = (x, y) => {
    const t = performance.now();
    const gap = Math.max(16, t - pointer.t) / 1000;
    const clamp = (v) => Math.max(-600, Math.min(600, v));
    if (t - pointer.t < 120) { pointer.vx = clamp((x - pointer.x) / gap); pointer.vy = clamp((y - pointer.y) / gap); }
    pointer.x = x;
    pointer.y = y;
    pointer.t = t;
  };
  const onPointer = (e) => move(e.clientX, e.clientY);
  const onTouch = (e) => { const t = e.touches[0]; if (t) move(t.clientX, t.clientY); };
  const away = () => { pointer.x = -999; pointer.y = -999; };

  const opts = { passive: true };
  window.addEventListener('resize', resize);
  window.addEventListener('pointermove', onPointer, opts);
  window.addEventListener('pointerdown', onPointer, opts);
  window.addEventListener('touchmove', onTouch, opts);
  window.addEventListener('touchend', away, opts);
  document.documentElement.addEventListener('mouseleave', away);
  resize();
  frame = requestAnimationFrame(step);

  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', resize);
    window.removeEventListener('pointermove', onPointer);
    window.removeEventListener('pointerdown', onPointer);
    window.removeEventListener('touchmove', onTouch);
    window.removeEventListener('touchend', away);
    document.documentElement.removeEventListener('mouseleave', away);
  };
}
