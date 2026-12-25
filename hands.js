// Webcam -> one hand, or two hands of two players -> where each points and when it closes. Hands is the camera and the model, hands.list holds one Hand per player.
// aim {x, y} -1..1 (right and up are positive), closed 0..1, onFire({ x, y }) once each time an open hand closes, with the place it pointed at just before.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), TURN = 2 * Math.PI;
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [9, 10], [10, 11], [11, 12], [13, 14], [14, 15], [15, 16], [0, 17], [17, 18], [18, 19], [19, 20], [5, 9], [9, 13], [13, 17]], FINGERS = [5, 9, 13, 17];
const WHOLE = { x: 0, y: 0, w: 1 }, PARTS = [WHOLE, { x: 0.25, y: 0.12, w: 0.5 }, WHOLE, { x: 0, y: 0.2, w: 0.5 }, WHOLE, { x: 0.5, y: 0.2, w: 0.5 }]; // where a hand is looked for: the whole picture, and halves of it for a hand far away
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

class Calm { // One-Euro filter: still when held still, quick when it moves
  constructor(still, quick, speed = 4) { Object.assign(this, { still, quick, speed, on: false, v: 0, rate: 0 }); }
  put(v, dt) { if (!this.on) { this.on = true; this.rate = 0; return this.v = this.was = v; } const k = hz => 1 / (1 + 1 / (TURN * hz * dt)); this.rate += ((v - this.was) / dt - this.rate) * k(this.speed); this.was = v; return this.v += (v - this.v) * k(this.still + this.quick * Math.abs(this.rate)); }
}

// how closed the hand is, 0..1, from three signs that fail in different cases: bent fingers in the picture, fingertips coming down to the palm, fingertips close to the wrist in space
export function closing(pic, space) {
  const mean = f => FINGERS.map(f).reduce((a, b) => a + b) / 4, ux = pic[9].x - pic[0].x, uy = pic[9].y - pic[0].y, n = ux * ux + uy * uy + 1e-9, flat = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const straight = mean(m => flat(pic[m + 3], pic[m]) / (flat(pic[m + 1], pic[m]) + flat(pic[m + 2], pic[m + 1]) + flat(pic[m + 3], pic[m + 2]) + 1e-6)), along = mean(m => ((pic[m + 3].x - pic[m].x) * ux + (pic[m + 3].y - pic[m].y) * uy) / n), reach = mean(m => far(space[m + 3], space[0])) / (far(space[9], space[0]) + 1e-6);
  return (clamp((0.97 - straight) / 0.22, 0, 1) + clamp((0.62 - along) / 0.75, 0, 1) + clamp((1.6 - reach) / 0.42, 0, 1)) / 3;
}

class Hand {
  constructor(boss) { this.boss = boss; this.aim = { x: 0, y: 0 }; this.goal = { x: 0, y: 0 }; this.onFire = null; this.clear(); }
  clear() { this.seen = this.shut = this.armed = false; this.closed = 0; this.low = 0.15; this.missed = this.wide = 0; this.follow ??= false; this.trail = []; this.fx = new Calm(1.3, 1.1); this.fy = new Calm(1.3, 1.1); this.size = 0; this.mid = this.unit = null; this.spot = null; this.since = 0; this.points = this.box = null; this.seenAt = -9999; this.eager = false; this.flash = 0; this.sizes = []; this.odd = 0; this.opens = []; }

  /* ---------- what the hand says ---------- */
  move(dt) { const k = 1 - Math.exp(-dt * 30); this.aim.x += (this.goal.x - this.aim.x) * k; this.aim.y += (this.goal.y - this.aim.y) * k; this.flash = Math.max(0, this.flash - dt * 4); }
  read(l, w, now, k) { // from here all lengths are in picture heights; k = the picture's width in them
    const slow = clamp((now - (this.before || now)) / (1 + this.missed) / 40, 1, 3); // few pictures per second: the hand gets further between two of them
    const foreign = l && this.follow && this.size && (() => { const u = Math.max(Math.hypot((l[9].x - l[0].x) * k, l[9].y - l[0].y), 1.15 * Math.hypot((l[17].x - l[5].x) * k, l[17].y - l[5].y)) / this.size, leap = Math.hypot((l[9].x - this.spot?.x) * k, l[9].y - this.spot?.y) / this.size; return (u > 1.45 || u < 0.5 || leap > 3.2 * slow + this.missed) && this.missed < 45; })(); // too big, too small or too far away at once: somebody else's hand
    if (!l || !w || foreign) { this.missed++; this.points = null; if (performance.now() - this.seenAt > 200) { this.seen = false; this.since = 0; } if (this.missed > 45) { this.spot = null; this.trail = []; this.fx.on = this.fy.on = false; } return; }
    const pic = l.map(p => ({ x: p.x * k, y: p.y, z: p.z * k })), x = (pic[0].x * 3 + pic[5].x + pic[9].x + pic[17].x) / 6, y = (pic[0].y * 3 + pic[5].y + pic[9].y + pic[17].y) / 6;
    const long = Math.max(Math.hypot(pic[9].x - pic[0].x, pic[9].y - pic[0].y), 1.15 * Math.hypot(pic[17].x - pic[5].x, pic[17].y - pic[5].y)); this.sizes.push(long); if (this.sizes.length > 45) this.sizes.shift(); this.size = [...this.sizes].sort((a, b) => a - b)[Math.floor(this.sizes.length * 0.7)]; // the palm's length, not fooled by a tilted hand
    const leap = this.spot ? Math.hypot(x - this.spot.x * k, y - this.spot.y) / this.size : 0;
    const dt = clamp((now - (this.before || now - 33)) / 1000, 0.008, 0.12); this.before = now; if (this.missed > 8) this.fx.on = this.fy.on = false; this.missed = 0; this.seenAt = performance.now(); this.points = l; if (!this.seen) this.since = now; this.seen = true; this.spot = { x: x / k, y, r: Math.max(0.12, this.size * 3.4 * Math.min(1.8, slow)) };
    // the + : how far the palm is from the middle of the player's own comfortable box; the box comes along when the hand goes past its edge
    const c = this.closed = clamp(closing(pic, w), 0, 1), unit = this.unit ||= this.size, px = this.fx.put(x / unit, dt), py = this.fy.put(y / unit, dt); this.mid ||= { x: px, y: py }; const s = this.size, rx = Math.max(0.12, Math.min(2.4 * s, (k - 1.2 * s) / 2)), ry = Math.max(0.1, Math.min(1.5 * s, (1 - 1.6 * s) / 2)), RX = rx / unit, RY = ry / unit; this.mid.x = clamp(this.mid.x, px - RX, px + RX); this.mid.y = clamp(this.mid.y, py - RY, py + RY);
    this.mid.x = clamp(this.mid.x, (0.6 * s + rx) / unit, (k - 0.6 * s - rx) / unit); this.mid.y = clamp(this.mid.y, (1.15 * s + ry) / unit, (1 - 0.45 * s - ry) / unit); this.box = { x: this.mid.x * unit / k, y: this.mid.y * unit, rx: rx / k, ry }; // the whole box stays where the camera can see the hand, also close by and with the hand held low
    const lead = 0.045, ax = clamp(-(px + this.fx.rate * lead - this.mid.x) / RX, -1, 1), ay = clamp(-(py + this.fy.rate * lead - this.mid.y) / RY, -1, 1); this.trail.push({ t: now, x: ax, y: ay, c }); if (this.trail.length > 40) this.trail.shift();
    // somebody walking past in front: the open hand suddenly jumps or is bigger than a moment ago. For a while it cannot fire
    if (c < this.low + 0.12) { const o = this.opens, mid3 = a => [...a].sort((p, q) => p - q)[1]; o.push(long); if (o.length > 14) o.shift(); if (this.follow && o.length > 13 && mid3(o.slice(-3)) > 1.19 * mid3(o.slice(0, 3))) this.odd = now + 1600; } if (this.follow && leap > 1.7 * slow) this.odd = Math.max(this.odd, now + 700);
    // closing: compared with how this player's open hand looks
    this.low = clamp(c < this.low ? this.low + (c - this.low) * 0.3 : this.low + (c - this.low) * (this.shut ? 0 : 0.01), 0.02, 0.4); const bent = c > this.low + 0.16; if (!bent) this.bentAt = now; const going = bent && (this.shut || now - this.bentAt < 230); // a hand that merely stays half closed keeps aiming
    if (bent && !going) this.low = Math.min(0.4, this.low + 0.012);
    if (!going) { this.goal.x = ax; this.goal.y = ay; } else if (this.shut) { this.goal.x += (ax - this.goal.x) * 0.5; this.goal.y += (ay - this.goal.y) * 0.5; } // the + rests while the hand is closing
    if (c < this.low + 0.2) { if (++this.wide > 2) { this.armed = true; this.shut = false; } } else this.wide = 0; // clearly open for three pictures: ready again
    const sure = this.trail.length > 1 && this.trail[this.trail.length - 2].c > this.low + 0.12; // a sudden jump needs a second picture
    if (this.armed && sure && now > this.odd && c > this.low + (this.eager ? 0.3 : 0.4)) { this.armed = false; this.shut = true; this.flash = 1; let i = this.trail.length - 1; while (i > 0 && this.trail[i].c > this.low + 0.12 && now - this.trail[i].t < 260) i--; const p = this.trail[i]; this.goal.x = this.aim.x = p.x; this.goal.y = this.aim.y = p.y; this.onFire?.({ x: p.x, y: p.y }); }
  }
  get near() { return this.seen || performance.now() - this.seenAt < 500; } // a hand lost for a moment is still there
  get steady() { const now = this.trail.at(-1)?.t, t = this.trail.filter(p => now - p.t < 400); return this.seen && t.length > 2 && now - this.trail[0].t > 380 && Math.max(...t.map(p => p.x)) - Math.min(...t.map(p => p.x)) < 0.3 && Math.max(...t.map(p => p.c)) < this.low + 0.2; }
  centre() { if (this.fx.on) this.mid = { x: this.fx.v, y: this.fy.v }; } // where the hand is now becomes the middle of the screen
}

export class Hands {
  constructor(canvas) { this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.zone = document.createElement('canvas'); this.list = [new Hand(this)]; this.fps = this.cost = 0; this.part = WHOLE; this.turn = 0; this.shown = ['#ff1f2d', '#8a35ff']; }
  players(n) { while (this.list.length < n) this.list.push(new Hand(this)); this.list.length = n; this.model?.setOptions({ maxNumHands: n }); this.clear(); }
  clear() { this.part = WHOLE; for (const h of this.list) h.clear(); } centre() { for (const h of this.list) h.centre(); } set follow(v) { for (const h of this.list) h.follow = v; }

  /* ---------- the model ---------- */
  async load() {
    if (this.model) return;
    await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'hand/hands.js'; s.onload = ok; s.onerror = () => no(new Error('tracker script')); document.head.append(s); });
    const packed = {}; await Promise.all(['hand_landmark_lite.tflite', 'hands_solution_packed_assets.data', 'hands.binarypb'].map(async f => { const b64 = (await import(`./hand/${f}.js`)).default, parts = []; for (let i = 0; i < b64.length; i += 1 << 20) { parts.push(Uint8Array.from(atob(b64.slice(i, i + (1 << 20))), c => c.charCodeAt(0))); await new Promise(r => setTimeout(r)); } packed[f] = URL.createObjectURL(new Blob(parts)); }));
    const m = new window.Hands({ locateFile: f => packed[f] || new URL('hand/' + f, location.href).href });
    m.setOptions({ modelComplexity: 0, maxNumHands: this.list.length, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 }); m.onResults(r => this.share(r)); await m.initialize(); this.model = m;
  }

  /* ---------- the camera ---------- */
  async openCamera() {
    const ask = (width, height, rate) => navigator.mediaDevices.getUserMedia({ video: { width: { ideal: width }, height: { ideal: height }, frameRate: { ideal: rate }, facingMode: 'user' } });
    await this.start(await ask(1280, 720, 60).catch(e => { if (e.name === 'NotAllowedError' || e.name === 'NotFoundError') throw e; return ask(640, 480, 30); }));
  }
  async start(stream) { this.stop(); const v = document.createElement('video'); v.muted = v.playsInline = true; v.srcObject = stream; await v.play(); this.stream = stream; this.video = v; this.fresh = true; this.taken = performance.now() - 45; const next = (now, m) => { if (this.video !== v) return; const t = performance.now(); this.fresh = true; this.taken = clamp(m?.captureTime ?? (m?.expectedDisplayTime ?? t) - 45, t - 140, t - 8); v.requestVideoFrameCallback(next); }; v.requestVideoFrameCallback?.(next); }
  stop() { this.stream?.getTracks().forEach(t => t.stop()); this.stream = this.video = null; this.clear(); }
  async tick(dt) { // once per drawn frame: moves the + on, then reads the camera's picture if there is a new one
    for (const h of this.list) h.move(dt);
    const v = this.video, t0 = performance.now(); if (!v || !this.model || this.busy || v.readyState < 2 || (v.requestVideoFrameCallback ? !this.fresh : v.currentTime === this.last) || t0 - (this.stamp || 0) < Math.min(this.cost * 2, 30)) return;
    this.busy = true; this.fresh = false; this.last = v.currentTime; this.shot = v.requestVideoFrameCallback ? this.taken : t0 - 45; this.stamp = t0;
    try { await this.model.send({ image: this.picture(v) }); } catch (e) { console.warn('hands', e); }
    this.busy = false; const t1 = performance.now(); this.cost += (t1 - t0 - this.cost) * 0.2; this.fps += (1000 / Math.max(1, t1 - (this.done || 0)) - this.fps) * 0.1; this.done = t1; this.draw(v);
  }
  picture(v) { // everything away from the player's hand is painted over, so other people's hands cannot take the + away
    const z = this.zone, w = v.videoWidth, h = v.videoHeight, g = this.zctx ||= z.getContext('2d'); if (z.width !== w || z.height !== h) { z.width = w; z.height = h; } const one = this.list.length === 1 && this.list[0], s = one?.spot, q = this.part;
    if (!one) this.part = WHOLE; else if (!s) this.part = PARTS[this.turn++ % PARTS.length]; else if (q.w < 1 && one.size > 0.075) this.part = WHOLE; else if (q.w < 1 && (Math.abs(s.x - q.x - 0.25) > 0.11 || Math.abs(s.y - q.y - 0.25) > 0.11)) this.part = { x: clamp(s.x - 0.25, 0, 0.5), y: clamp(s.y - 0.25, 0, 0.5), w: 0.5 }; // the enlarged part goes along with the hand
    const { x: X, y: Y, w: W } = this.part; g.drawImage(v, X * v.videoWidth, Y * v.videoHeight, W * v.videoWidth, W * v.videoHeight, 0, 0, w, h);
    if (this.list.every(p => p.spot)) { // with two players: only what is near one of the two hands stays
      const boxes = this.list.map(({ spot, missed }) => { const r = spot.r * (1 + missed * 0.25) * h / W, x = (spot.x - X) / W * w, y = (spot.y - Y) / W * h, l = clamp(x - r, 0, w), t = clamp(y - r, 0, h); return [l, t, clamp(x + r, 0, w) - l, clamp(y + r, 0, h) - t]; });
      g.save(); g.beginPath(); g.rect(0, 0, w, h); g.clip(); g.fillStyle = '#6f6a66'; g.fillRect(0, 0, w, h); for (const b of boxes) if (b[2] > 1 && b[3] > 1) g.drawImage(v, X * v.videoWidth + b[0] * W, Y * v.videoHeight + b[1] * W, b[2] * W, b[3] * W, ...b); g.restore();
    }
    return z;
  }

  share(r) { // which hand belongs to whom: the one nearest to where the player's hand was; a new hand on the left of the screen is player 1's
    const q = this.part, L = (r.multiHandLandmarks || []).map(l => q.w === 1 ? l : l.map(p => ({ x: q.x + p.x * q.w, y: q.y + p.y * q.w, z: p.z * q.w }))), W = r.multiHandWorldLandmarks || [], now = this.shot, k = this.zone.width / this.zone.height || 16 / 9, two = this.list.length > 1, free = new Set(L.map((_, i) => i));
    let got = this.list.map(() => -1); if (!two) return this.list[0].read(L[0], W[0], now, k); const at = L.map(l => ({ x: (l[0].x + l[9].x) / 2, y: (l[0].y + l[9].y) / 2 }));
    if (at.length > 1 && Math.hypot((at[0].x - at[1].x) * k, at[0].y - at[1].y) < 0.3 * Math.hypot((L[0][9].x - L[0][0].x) * k, L[0][9].y - L[0][0].y)) free.delete(1); // the same hand found twice
    const pairs = []; this.list.forEach((h, p) => { if (h.spot) for (const i of free) pairs.push([Math.hypot((at[i].x - h.spot.x) * k, at[i].y - h.spot.y), p, i]); }); pairs.sort((a, b) => a[0] - b[0]); for (const [d, p, i] of pairs) if (got[p] < 0 && free.has(i) && d < Math.max(0.3, this.list[p].size * 4)) { got[p] = i; free.delete(i); }
    const [a, b] = this.list, fresh = [...free].sort((i, j) => at[j].x - at[i].x); // the picture is mirrored on the screen: its right side is the players' left
    if (!a.spot && !b.spot) { if (fresh.length > 1) got = [fresh[0], fresh[1]]; else if (fresh.length) got[at[fresh[0]].x > 0.5 ? 0 : 1] = fresh[0]; } else if (fresh.length) { const p = a.spot ? 1 : 0; if (!this.list[p].spot && got[p] < 0) got[p] = fresh[p ? fresh.length - 1 : 0]; }
    this.list.forEach((h, p) => h.read(L[got[p]], W[got[p]], now, k));
  }

  /* ---------- the small live picture ---------- */
  draw(v) {
    const c = this.canvas, g = this.ctx, w = c.width, h = c.height; if (!c.offsetParent) return; g.save(); g.translate(w, 0); g.scale(-1, 1); const s = Math.max(w / v.videoWidth, h / v.videoHeight), dw = v.videoWidth * s, dh = v.videoHeight * s, ox = (w - dw) / 2, oy = (h - dh) / 2; g.drawImage(v, ox, oy, dw, dh);
    this.list.forEach((o, i) => { const b = o.box; if (b && o.spot) { g.strokeStyle = '#ffffffb0'; g.lineWidth = 3; g.beginPath(); g.roundRect(ox + (b.x - b.rx) * dw, oy + (b.y - b.ry) * dh, 2 * b.rx * dw, 2 * b.ry * dh, 12); g.stroke(); } // moving the hand inside this frame moves the + over the whole screen
    const l = o.points; if (l) { const X = p => ox + p.x * dw, Y = p => oy + p.y * dh, u = Math.max(0.5, o.size * dh / 34); g.lineCap = 'round'; g.lineWidth = 2.6 * u; g.strokeStyle = '#fff'; g.beginPath(); for (const [a, b] of BONES) { g.moveTo(X(l[a]), Y(l[a])); g.lineTo(X(l[b]), Y(l[b])); } g.stroke(); g.fillStyle = '#ff8a1f'; for (const p of l) { g.beginPath(); g.arc(X(p), Y(p), 2.7 * u, 0, 7); g.fill(); } const m = { x: (l[0].x * 3 + l[5].x + l[9].x + l[17].x) / 6, y: (l[0].y * 3 + l[5].y + l[9].y + l[17].y) / 6 }; g.fillStyle = this.shown[i]; g.beginPath(); g.arc(X(m), Y(m), (5.5 + 6 * o.flash) * u, 0, 7); g.fill(); } });
    g.restore();
  }
}
