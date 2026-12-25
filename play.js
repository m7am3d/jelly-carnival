// The rules of one round: who pops up where, what a shot hits, points, treats and the king. No drawing here; step() and land() return what happened.
import { PLACES, COLOURS, EYE } from './stage.js';
export const SECONDS = 75, RUSH = 10, KING_AT = 52, POWER = { rainbow: 8, slow: 6, time: 5 }, REWARD = 200;
export const LEVELS = { // most at once, seconds they stay, seconds between arrivals, how fast things fly, how generous a mouse shot is, how long the + rests on a jelly before Automatic fires, how near the hand must come for the + to slide onto a jelly (half screen heights), hits for the king
  easy: { most: 3, stay: 5.2, gap: 1.0, fly: 2.1, help: 1.75, hold: 0.32, pull: 0.42, cheeky: 0, king: 9, stars: [500, 1200, 2400] },
  normal: { most: 4, stay: 3.6, gap: 0.75, fly: 3.0, help: 1.4, hold: 0.36, pull: 0.32, cheeky: 0.2, king: 15, stars: [600, 1700, 3400] },
  fast: { most: 5, stay: 2.5, gap: 0.55, fly: 4.2, help: 1.15, hold: 0.4, pull: 0.22, cheeky: 0.3, king: 20, stars: [600, 2200, 4200] }
};
const KINDS = Object.keys(COLOURS), sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], size = a => Math.sqrt(dot(a, a));
const back = t => { const u = t - 1; return 1 + 2.4 * u * u * u + 1.4 * u * u; }; // comes up a little too far and settles
export const times = streak => streak >= 10 ? 3 : streak >= 5 ? 2 : 1;

export class Round {
  constructor(level, slots = 12, { place = 'carnival', shooters = 1, random = Math.random } = {}) {
    Object.assign(this, { L: LEVELS[level], place: PLACES[place], rnd: random, t: 0, extra: 0, clock: 0, next: 0.2, flyNext: 5, rainbow: 0, slow: 0, over: false, came: 0 });
    this.who = Array.from({ length: shooters }, () => ({ score: 0, streak: 0, best: 0, shots: 0, hits: 0, lastHit: -9, held: 0, target: null }));
    this.golden = [16 + random() * 8, 36 + random() * 8]; this.recent = []; this.all = Array.from({ length: slots }, (_, slot) => ({ what: 'jelly', slot, on: false }));
    this.king = { what: 'king', on: false, seed: 1, r: this.place.KING.r, hits: 0, need: Math.round(this.L.king * (shooters > 1 ? 1.6 : 1)), pts: 10 }; this.treat = { what: 'treat', on: false, r: 0.95, seed: 0 };
    const kinds = Object.keys(POWER); for (let i = 2; i > 0; i--) { const k = Math.floor(random() * (i + 1)); [kinds[i], kinds[k]] = [kinds[k], kinds[i]]; } this.treats = [[11 + random() * 3, kinds[0]], [26 + random() * 4, kinds[1]], [42 + random() * 3, kinds[2]]];
  }
  get left() { return Math.max(0, SECONDS + this.extra - this.t); }
  get score() { return this.who.reduce((a, w) => a + w.score, 0); }
  get hits() { return this.who.reduce((a, w) => a + w.hits, 0); }
  get shots() { return this.who.reduce((a, w) => a + w.shots, 0); }
  get things() { return [...this.all, this.king, this.treat]; }

  arrive(events, kind) {
    const j = this.all.find(j => !j.on); if (!j) return; const r = this.rnd, busy = this.all.filter(j => j.on), push = 1 - 0.3 * this.t / SECONDS, P = this.place; // livelier towards the end
    Object.assign(j, { on: true, state: 'up', t: 0, colour: KINDS[Math.floor(r() * 6)], seed: Math.floor(r() * 1e6), golden: kind === 'golden', caught: 0, lane: null, spot: null, teased: false, fall: 0 });
    if (kind === 'fly') {
      const free = P.LANES.filter(l => !busy.some(b => b.lane === l) && !(this.king.on && l.z > P.KING.p[2])); /* the near lane would cut through the king's crown */ if (!free.length) return j.on = false; const l = j.lane = free[Math.floor(r() * free.length)], half = (EYE[2] - l.z) * 0.83 + 1.6; j.dir = r() < 0.5 ? 1 : -1; j.x = -j.dir * half; j.end = half; j.r = l.r; j.pts = l.pts; j.stay = 99; j.state = 'fly'; j.p = [j.x, l.y, l.z]; j.up = 1;
    } else {
      const kept = this.king.on, free = P.SPOTS.filter(s => !busy.some(b => b.spot === s) && !this.recent.includes(s.id) && !(kept && Math.abs(s.p[0] - P.KING.p[0]) < 3.2 && s.p[2] > P.KING.p[2] && s.p[2] < -9)); if (!free.length) return j.on = false; const s = j.spot = free[Math.floor(r() * free.length)]; this.recent.push(s.id); if (this.recent.length > 3) this.recent.shift(); // nobody pops up right in front of the king
      j.r = s.r; j.pts = j.golden ? 50 : s.pts; j.stay = this.L.stay * push * (j.golden ? 0.75 : 0.85 + r() * 0.4); j.cheeky = !j.golden && r() < this.L.cheeky; j.up = 0; j.p = s.p.map((v, i) => v + s.from[i]);
    }
    this.came++; events.push({ type: 'arrive', j }); return j;
  }
  step(dt) {
    const E = [], L = this.L, K = this.king, G = this.treat; this.t += dt; const t = this.t; if (this.left <= 0 && !this.over) { this.over = true; E.push({ type: 'over' }); }
    for (const p of ['rainbow', 'slow']) if (this[p] > 0 && (this[p] -= dt) <= 0) { this[p] = 0; E.push({ type: 'end', power: p }); }
    const d = this.slow > 0 ? dt * 0.38 : dt, after = K.burst; // after the king has burst everybody comes out to play
    if (!this.over) {
      const two = this.who.length > 1, all = L.most + (two ? 2 : 0), most = K.on ? Math.min(two ? 3 : 2, all) : after ? all + 2 : all, gap = L.gap * (after ? 0.6 : 1) * (two ? 0.65 : 1); // two players need more to do
      if ((this.next -= d) <= 0 && this.all.filter(j => j.on && j.state !== 'leave' && !j.caught).length < most) { this.arrive(E, after && this.rnd() < 0.25 ? 'golden' : undefined); this.next = gap * (1 - 0.3 * Math.min(1, t / SECONDS)) * (0.7 + this.rnd() * 0.6); }
      if ((this.flyNext -= d) <= 0) { this.arrive(E, 'fly'); this.flyNext = 7 + this.rnd() * 4; }
      if (this.golden.length && t > this.golden[0]) { this.golden.shift(); this.arrive(E, 'golden'); }
      if (this.treats.length && t > this.treats[0][0] && !G.on) { const dir = this.rnd() < 0.5 ? 1 : -1, end = 10.6; Object.assign(G, { on: true, kind: this.treats.shift()[1], t: 0, dir, x: -dir * end, end, caught: 0, seed: G.seed + 1, p: [-dir * end, 3.5, -10.6] }); E.push({ type: 'treat', j: G }); }
      if (!K.on && !after && t > KING_AT) { Object.assign(K, { on: true, state: 'up', t: 0, up: 0, caught: 0 }); E.push({ type: 'king', j: K }); }
    }
    if (G.on) { G.t += d; G.x += G.dir * L.fly * 0.95 * d; G.p = [G.x, 3.5 + Math.sin(G.t * 1.9) * 0.4, -10.6]; if (G.x * G.dir > G.end) { G.on = false; E.push({ type: 'gone', j: G }); } }
    if (K.on) {
      K.t += d; if (K.state === 'up') { K.up = back(Math.min(1, K.t / 0.9)); if (K.t > 0.9) { K.state = 'stay'; K.t = 0; K.up = 1; } }
      else if (K.state === 'stay') { if (this.over) { K.state = 'leave'; K.t = 0; E.push({ type: 'escape', j: K }); } }
      else if (K.state === 'full') { if ((K.wait -= dt) <= 0) { K.on = false; K.burst = true; this.next = 0.8; E.push({ type: 'burst', j: K }); } }
      else { K.up = 1 - Math.min(1, K.t / 0.7) ** 2; if (K.t > 0.7) K.on = false; }
      const s = this.place.KING, sway = K.state === 'stay' ? K.sway = (K.sway || 0) + d : K.sway || 0; K.p = s.p.map((v, i) => v + s.from[i] * (1 - K.up)); K.p[0] += Math.sin(sway * 0.8) * 0.9;
    }
    for (const j of this.all) {
      if (!j.on) continue; j.t += j.state === 'laugh' || j.state === 'fall' ? dt : d; const s = j.spot;
      if (j.state === 'fly') { j.x += j.dir * L.fly * d; j.p = [j.x, j.lane.y + Math.sin(j.t * 1.7) * 0.35, j.lane.z]; if (j.x * j.dir > j.end) { j.on = false; E.push({ type: 'gone', j }); } }
      else if (j.state === 'fall') { j.fall = (j.fall || 0) + 5 * dt; j.p = [j.x += j.dir * dt, j.p[1] - j.fall * dt, j.lane.z]; if (j.p[1] < -6 || j.t > 2.6) { j.on = false; E.push({ type: 'gone', j }); } }
      else {
        if (j.state === 'up') { j.up = back(Math.min(1, j.t / 0.38)); if (j.t > 0.38) { j.state = 'stay'; j.t = 0; j.up = 1; } }
        else if (j.state === 'stay') { if (j.cheeky && !j.teased && j.t > j.stay * 0.7 && !j.caught) { j.teased = true; E.push({ type: 'tease', j }); } if ((j.t > j.stay || this.over) && !j.caught) { j.state = 'leave'; j.t = 0; E.push({ type: 'leave', j }); } }
        else if (j.state === 'laugh') { if (j.t > 1.0) { j.state = 'leave'; j.t = 0; } }
        else { j.up = 1 - Math.min(1, j.t / 0.32) ** 2; if (j.t > 0.32) { j.on = false; E.push({ type: 'gone', j }); } }
        j.p = s.p.map((v, i) => v + s.from[i] * (1 - j.up));
      }
    }
    for (const w of this.who) if (w.streak && t - w.lastHit > 5) w.streak = 0;
    return E;
  }
  middle(j) { return j.what === 'treat' ? j.p : [j.p[0], j.p[1] + j.r * 0.85, j.p[2]]; }
  open(j) { return j.on && (j.what === 'king' ? j.state === 'stay' || j.state === 'up' && j.up > 0.6 : !j.caught && (j.what === 'treat' || j.state !== 'laugh' && j.state !== 'fall' && j.up >= 0.45)); }
  // the jelly the + is on (or nearly on): the closest one to the line of aim, measured in its own size
  under(from, dir, help = this.L.help) {
    let best = null, least = 1; for (const j of this.things) { if (!this.open(j)) continue; const v = sub(this.middle(j), from), along = dot(v, dir); if (along < 1) continue; const off = size([v[0] - dir[0] * along, v[1] - dir[1] * along, v[2] - dir[2] * along]), k = off / (j.r * (j.what === 'king' ? 1.05 : help) + along * 0.006); if (k < least) { least = k; best = j; } } return best;
  }
  hold(j, dt, who = 0) { // Automatic: fills while the + stays on one jelly; true = fire now
    const w = this.who[who]; if (j && j === w.target) w.held += dt / this.L.hold; else { w.held = j && w.target && w.held > 0 ? Math.min(w.held * 0.3, 0.3) : 0; w.target = j; } if (!j) w.held = 0; if (w.held < 1) return false; w.held = 0; return true;
  }
  fire(j, who = 0) { this.who[who].shots++; if (j) j.caught++; }
  near(j) { const a = sub(this.middle(j), EYE), la = size(a); return this.all.filter(o => o !== j && this.open(o) && (() => { const b = sub(this.middle(o), EYE); return dot(a, b) / (la * size(b)) > 0.955; })()); } // those within about 17 degrees
  land(j, who = 0, rainbow = false) { // the ball of paint arrives: on something, or (null) on the scenery
    const w = this.who[who]; if (this.over && !j) return null; if (!j) { const had = w.streak; w.streak = 0; return { type: 'miss', had }; } if (!j.on) return null; if (j.what === 'king' && j.state !== 'stay' && j.state !== 'up') return null;
    w.hits++; w.streak++; w.best = Math.max(w.best, w.streak); w.lastHit = this.t; const m = times(w.streak), out = { j, mult: m, streak: w.streak, stepUp: w.streak === 5 || w.streak === 10, also: [] };
    if (j.what === 'treat') { j.on = false; if (j.kind === 'time') this.extra += POWER.time; else this[j.kind] = POWER[j.kind]; out.points = 20 * m; out.type = 'treat'; }
    else if (j.what === 'king') { j.hits = Math.min(j.need, j.hits + (rainbow ? 2 : 1)); out.points = j.pts * m; out.type = 'king'; if (j.hits >= j.need) { j.state = 'full'; j.wait = 1.1; out.full = true; for (const x of this.who) x.score += REWARD / this.who.length; } }
    else { out.points = j.pts * m; out.type = 'hit'; this.laugh(j); }
    if (rainbow) for (const o of this.near(j)) { o.caught++; this.laugh(o); const points = o.pts * m; out.also.push({ j: o, points }); w.score += points; w.hits++; }
    w.score += out.points; return out;
  }
  laugh(j) { j.t = 0; j.state = j.lane ? 'fall' : 'laugh'; j.up = 1; }
  get stars() { return this.L.stars.filter(s => this.score >= s * (this.who.length > 1 ? 1.6 : 1)).length; }
}
