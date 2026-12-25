// The rules of one 60 second round: who pops up where, what a shot hits, points. No drawing here; step() and fire() return what happened.
import { SPOTS, LANES, COLOURS, EYE } from './stage.js';
export const SECONDS = 60, RUSH = 10; // hold: how long the + rests on a jelly before Automatic fires; pull: how near the hand must come for the + to slide onto a jelly, in half screen heights
export const LEVELS = { // most at once, seconds they stay, seconds between arrivals, how fast balloons fly, how generous the aim is
  easy: { most: 3, stay: 5.2, gap: 1.0, fly: 2.1, help: 1.75, hold: 0.32, pull: 0.42, cheeky: 0, stars: [300, 900, 1700] },
  normal: { most: 4, stay: 3.6, gap: 0.75, fly: 3.0, help: 1.4, hold: 0.36, pull: 0.32, cheeky: 0.2, stars: [500, 1300, 2400] },
  fast: { most: 5, stay: 2.5, gap: 0.55, fly: 4.2, help: 1.15, hold: 0.4, pull: 0.22, cheeky: 0.3, stars: [500, 1400, 2800] }
};
const KINDS = Object.keys(COLOURS), sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], size = a => Math.sqrt(dot(a, a));
const back = t => { const u = t - 1; return 1 + 2.4 * u * u * u + 1.4 * u * u; }; // comes up a little too far and settles
export const times = streak => streak >= 10 ? 3 : streak >= 5 ? 2 : 1;

export class Round {
  constructor(level, slots = 12, random = Math.random) {
    Object.assign(this, { L: LEVELS[level], rnd: random, t: 0, score: 0, streak: 0, best: 0, shots: 0, hits: 0, lastHit: -9, next: 0.2, flyNext: 5, held: 0, target: null, over: false });
    this.golden = [16 + random() * 10, 38 + random() * 10]; this.recent = []; this.all = Array.from({ length: slots }, (_, slot) => ({ slot, on: false }));
  }
  get left() { return Math.max(0, SECONDS - this.t); }
  get mult() { return times(this.streak); }

  arrive(events, kind) {
    const j = this.all.find(j => !j.on); if (!j) return; const r = this.rnd, busy = this.all.filter(j => j.on), push = 1 - 0.3 * this.t / SECONDS; // livelier towards the end
    Object.assign(j, { on: true, state: 'up', t: 0, colour: KINDS[Math.floor(r() * 6)], seed: Math.floor(r() * 1e6), golden: kind === 'golden', caught: 0, lane: null, spot: null });
    if (kind === 'fly') {
      const free = LANES.filter(l => !busy.some(b => b.lane === l)); if (!free.length) return j.on = false; const l = j.lane = free[Math.floor(r() * free.length)], half = (EYE[2] - l.z) * 0.83 + 1.6; j.dir = r() < 0.5 ? 1 : -1; j.x = -j.dir * half; j.end = half; j.r = l.r; j.pts = l.pts; j.stay = 99; j.state = 'fly'; j.p = [j.x, l.y, l.z]; j.up = 1;
    } else {
      const free = SPOTS.filter(s => !busy.some(b => b.spot === s) && !this.recent.includes(s.id)); if (!free.length) return j.on = false; const s = j.spot = free[Math.floor(r() * free.length)]; this.recent.push(s.id); if (this.recent.length > 3) this.recent.shift();
      j.r = s.r; j.pts = j.golden ? 50 : s.pts; j.stay = this.L.stay * push * (j.golden ? 0.75 : 0.85 + r() * 0.4); j.cheeky = !j.golden && r() < this.L.cheeky; j.up = 0; j.p = s.p.map((v, i) => v + s.from[i]);
    }
    events.push({ type: 'arrive', j }); return j;
  }
  step(dt) {
    const E = []; this.t += dt; const L = this.L, t = this.t; if (t >= SECONDS && !this.over) { this.over = true; E.push({ type: 'over' }); }
    if (!this.over) {
      if ((this.next -= dt) <= 0 && this.all.filter(j => j.on && j.state !== 'leave' && !j.caught).length < L.most) { this.arrive(E); this.next = L.gap * (1 - 0.3 * t / SECONDS) * (0.7 + this.rnd() * 0.6); }
      if ((this.flyNext -= dt) <= 0) { this.arrive(E, 'fly'); this.flyNext = 7 + this.rnd() * 4; }
      if (this.golden.length && t > this.golden[0]) { this.golden.shift(); this.arrive(E, 'golden'); }
    }
    for (const j of this.all) {
      if (!j.on) continue; j.t += dt; const s = j.spot;
      if (j.state === 'fly') { j.x += j.dir * L.fly * dt; j.p = [j.x, j.lane.y + Math.sin(j.t * 1.7) * 0.35, j.lane.z]; if (j.x * j.dir > j.end) { j.on = false; E.push({ type: 'gone', j }); } }
      else if (j.state === 'fall') { j.fall = (j.fall || 0) + 5 * dt; j.p = [j.x += j.dir * dt, j.p[1] - j.fall * dt, j.lane.z]; if (j.p[1] < -6 || j.t > 2.6) { j.on = false; E.push({ type: 'gone', j }); } }
      else {
        if (j.state === 'up') { j.up = back(Math.min(1, j.t / 0.38)); if (j.t > 0.38) { j.state = 'stay'; j.t = 0; j.up = 1; } }
        else if (j.state === 'stay') { if (j.cheeky && !j.teased && j.t > j.stay * 0.7 && !j.caught) { j.teased = true; E.push({ type: 'tease', j }); } if ((j.t > j.stay || this.over) && !j.caught) { j.state = 'leave'; j.t = 0; E.push({ type: 'leave', j }); } }
        else if (j.state === 'laugh') { if (j.t > 1.0) { j.state = 'leave'; j.t = 0; } }
        else { j.up = 1 - Math.min(1, j.t / 0.32) ** 2; if (j.t > 0.32) { j.on = false; E.push({ type: 'gone', j }); } }
        j.p = s.p.map((v, i) => v + s.from[i] * (1 - j.up));
      }
    }
    if (this.streak && t - this.lastHit > 5) { this.streak = 0; E.push({ type: 'cool' }); }
    return E;
  }
  middle(j) { return [j.p[0], j.p[1] + j.r * 0.85, j.p[2]]; }
  open(j) { return j.on && !j.caught && j.state !== 'laugh' && j.state !== 'fall' && j.up >= 0.45; }
  // the jelly the + is on (or nearly on): the closest one to the line of aim, measured in its own size
  under(from, dir, help = this.L.help) {
    let best = null, least = 1; for (const j of this.all) { if (!this.open(j)) continue; const v = sub(this.middle(j), from), along = dot(v, dir); if (along < 1) continue; const off = size([v[0] - dir[0] * along, v[1] - dir[1] * along, v[2] - dir[2] * along]), k = off / (j.r * help + along * 0.006); if (k < least) { least = k; best = j; } } return best;
  }
  hold(j, dt) { // Automatic: fills while the + stays on one jelly; true = fire now
    if (j && j === this.target) this.held += dt / this.L.hold; else { this.held = j && this.target && this.held > 0 ? Math.min(this.held * 0.3, 0.3) : 0; this.target = j; } if (!j) this.held = 0; if (this.held < 1) return false; this.held = 0; return true;
  }
  fire(j) { this.shots++; if (j) j.caught++; }
  land(j) { // the ball of paint arrives: on a jelly, or (null) on something else
    if (this.over && !j) return null; if (!j) { const had = this.streak; this.streak = 0; return { type: 'miss', had }; } if (!j.on) return null;
    this.hits++; this.streak++; this.best = Math.max(this.best, this.streak); this.lastHit = this.t; const m = this.mult, points = j.pts * m; this.score += points; j.t = 0; j.state = j.lane ? 'fall' : 'laugh'; j.up = 1; return { type: 'hit', j, points, mult: m, stepUp: this.streak === 5 || this.streak === 10 };
  }
  get stars() { return this.L.stars.filter(s => this.score >= s).length; }
}
