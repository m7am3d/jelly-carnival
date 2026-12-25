import * as THREE from 'three';
import * as S from './stage.js';
import { Hands } from './hands.js';
import { Round, LEVELS, RUSH, REWARD, POWER } from './play.js';

const $ = id => document.getElementById(id), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), rand = (a, b) => a + Math.random() * (b - a), ease = (k, dt) => 1 - Math.exp(-k * dt), V = (...a) => new THREE.Vector3(...a);
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(S.FOV, 16 / 9, 0.05, 400), HALF = Math.tan(S.FOV * Math.PI / 360); scene.add(camera);
const hands = new Hands($('cam'));
let mode = 'menu', input = 'mouse', T = 0, round = null, comp = null, level = 'easy', fire = 'close', players = 1, together = false, both = false, place = 'carnival', scenery, post, paint, king, treat, jellies = [];
let countT = 0, lastBeep = 0, heldFor = 0, pause = 0, endT = 0, sayT = 0, shake = 0, size = [0, 0], ratio = 1.5, quality = 2, slow = 0;
const mouse = { x: 0, y: 0 }, eye = V(...S.EYE), best = {}, code = {}, places = {}, blasters = {};
// a gun = one player's +, blaster and paint; who = whose points in the round
const gun = (who, el) => ({ who, el, raw: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, dir: V(0, 0, -1), lock: null, pull: 0, cool: 0, lost: 0, colourAt: who * 3, blaster: null }), pair = [gun(0, $('aim')), gun(1, $('aim2'))], one = pair[0]; let guns = [one];

/* ---------- picture size and pace ---------- */
function fit() { const w = innerWidth, h = innerHeight; if (w === size[0] && h === size[1]) return; size = [w, h]; const r = Math.min(devicePixelRatio, ratio); renderer.setPixelRatio(r); renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = 2 * Math.atan(Math.max(HALF, HALF * 16 / 9 / camera.aspect)) * 180 / Math.PI; camera.updateProjectionMatrix(); post?.setSize(w, h, r); }
function pace(dt) { // drop resolution, then effects, when frames keep running long
  slow = clamp(slow + (dt > 0.021 ? dt : -dt * 2), 0, 3); if (slow < 2 || document.hidden) return; slow = 0;
  if (ratio > 1.25) ratio = 1.25; else if (quality > 0) post.setQuality(--quality); else if (ratio > 0.8) ratio = 0.8; else return; size = [0, 0];
}

/* ---------- sound ---------- */
let ac, out, tuneOut, noTune = store.get('jelly-tune') === 'off', playing = null, wantTune = '', air = {}; const takes = {}, last = {}, tunes = {}, songs = {}, SONGS = { carnival: () => import('./assets/music.js'), reef: () => import('./assets/music_reef.js'), candy: () => import('./assets/music_candy.js') };
const noises = import('./assets/sounds.js').catch(e => { console.warn('sounds', e); return null; }), fetchSongs = p => songs[p] ||= SONGS[p]().catch(e => { console.warn('music', e); songs[p] = null; return null; }); fetchSongs('carnival'); // the tunes of the other places are fetched when they are chosen
const decode = b64 => ac.decodeAudioData(Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer);
function audio() {
  if (ac) return ac.resume(); ac = new (window.AudioContext || window.webkitAudioContext)(); out = ac.createDynamicsCompressor(); out.threshold.value = -12; out.ratio.value = 4; out.attack.value = 0.004; out.release.value = 0.18; out.connect(ac.destination); tuneOut = ac.createGain(); tuneOut.gain.value = noTune ? 0 : 1; tuneOut.connect(out);
  noises.then(fx => { if (!fx) return; for (const n in fx.default) fx.default[n].forEach(async (b, i) => { (takes[n] ||= [])[i] = await decode(b); }); for (const n in fx.loops) decode(fx.loops[n].data).then(b => { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.loop = true; s.loopStart = 0.12; s.loopEnd = 0.12 + fx.loops[n].d; g.gain.value = 0; s.connect(g).connect(out); s.start(0, 0.12); air[n] = g; breathe(); }); }); learn('carnival'); learn(place);
}
const breathe = () => { for (const n in air) air[n].gain.setTargetAtTime(n === (place === 'carnival' ? 'fair' : place) ? 0.15 : 0, ac.currentTime, 0.8); }; // the air of the place
const learn = p => fetchSongs(p).then(f => { if (!f || !ac) return; for (const n in f.default) { const key = p + ' ' + n; if (tunes[key]) continue; tunes[key] = { d: f.default[n].loop }; decode(f.default[n].data).then(b => { tunes[key].buffer = b; if (wantTune && song(wantTune) !== playing?.t) tune(wantTune); }); } });
const song = n => [tunes[place + ' ' + n], tunes['carnival ' + n]].find(t => t?.buffer); // menu and win are the same everywhere
function tune(name) { // loops go round and round, the winning flourish plays once
  wantTune = name; if (!ac) return; if (playing) { playing.g.gain.setTargetAtTime(0, ac.currentTime, 0.1); playing.s.stop(ac.currentTime + 0.7); playing = null; } const t = song(name); if (!t) return;
  const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = t.buffer; if (t.d) { s.loop = true; s.loopStart = 0.15; s.loopEnd = 0.15 + t.d; } g.gain.value = { menu: 0.32, play: 0.35, rush: 0.38, win: 0.45 }[name]; s.connect(g).connect(tuneOut); s.start(0, t.d ? 0.3 : 0); playing = { s, g, t };
}
function sound(name, vol, { rate = rand(0.95, 1.05), pan = 0, take, at = 0 } = {}) {
  const list = takes[name]?.filter(Boolean); if (!list?.length || vol < 0.02) return; let i = Math.floor(Math.random() * list.length); if (i === last[name]) i = (i + 1) % list.length; i = take ?? i; last[name] = i; if (!list[i]) return; (heard[name] ||= 0, heard[name]++);
  const s = ac.createBufferSource(), g = ac.createGain(), p = ac.createStereoPanner(); s.buffer = list[i]; s.playbackRate.value = rate; g.gain.value = vol; p.pan.value = clamp(pan, -0.8, 0.8); s.connect(g).connect(p).connect(out); s.start(ac.currentTime + at);
}
const heard = {};
function note(f, d = 0.35, vol = 0.3, at = 0) { // a soft wooden note for the countdown
  if (!ac) return; const t = ac.currentTime + at; for (const [m, v, k] of [[1, 1, d], [3.93, 0.3, d * 0.3], [2, 0.25, d * 0.7]]) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f * m; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0008, t + k); o.connect(g).connect(out); o.start(t); o.stop(t + k + 0.05); }
}
const near = p => clamp(1.15 - p[2] / -42, 0.45, 1), side = p => clamp(p[0] / (Math.abs(p[2]) * 0.8), -0.8, 0.8);

/* ---------- words on the screen ---------- */
const say = (a, b = '', secs = 1.2) => { $('callA').textContent = a; $('callB').textContent = b; $('call').classList.add('on'); sayT = T + secs; };
const teach = (a, b) => { if ($('coachA').textContent !== a) $('coachA').textContent = a; if ($('coachB').textContent !== b) $('coachB').textContent = b; };
const bodyClass = c => { document.body.className = [c, input === 'camera' && c ? 'cam' : '', c === 'playing' || c === 'ready' ? 'aiming' : '', both && c ? 'two' : ''].join(' ').trim(); };
const lit = (box, n) => [...$(box).children].forEach((s, i) => s.classList.toggle('on', i < n));
const player = () => `Player ${comp.turn + 1}`, times = w => w.streak >= 10 ? 3 : w.streak >= 5 ? 2 : 1, seen = V(), shown = {};
const put = (id, v) => { if (shown[id] !== v) { shown[id] = v; $(id).textContent = v; } };
function float(p, text, big) { seen.set(...p).project(camera); const d = document.createElement('div'); d.className = 'points' + (big ? ' big' : ''); d.textContent = text; d.style.left = clamp((seen.x + 1) / 2, 0.06, 0.94) * 100 + '%'; d.style.top = clamp((1 - seen.y) / 2, 0.2, 0.9) * 100 + '%'; document.body.append(d); setTimeout(() => d.remove(), 950); }
function points(id, v) { if (shown[id] === v) return; shown[id] = v; const e = $(id); e.textContent = v; if (v) { e.classList.remove('up'); void e.offsetWidth; e.classList.add('up'); } }
function hud() {
  const [a, b] = round.who, K = round.king, up = K.on && K.state !== 'leave', m = times(a); points('total', a.score); put('streak', m > 1 ? `Points ×${m}` : both ? 'Player 1' : comp ? player() : a.streak > 1 ? `${a.streak} in a row` : ''); if (b) { points('total2', b.score); put('streak2', times(b) > 1 ? `Points ×${times(b)}` : 'Player 2'); }
  const l = Math.ceil(round.left); put('time', l); $('time').className = l <= RUSH ? 'last' : ''; if (shown.stars !== round.stars) { shown.stars = round.stars; lit('stars', round.stars); }
  chip('king', up, K.hits / K.need); for (const p of ['rainbow', 'slow']) chip(p, round[p] > 0, round[p] / POWER[p]);
}
function chip(id, on, full) { if (shown[id] !== on) { shown[id] = on; $(id).hidden = !on; } if (on) $(id).querySelector('b').style.transform = `scaleX(${full})`; }
function engine() {
  const h = hands.list[0], n = hands.list.filter(h => h.seen).length; put('found', both ? n === 2 ? 'Both found' : n ? `Player ${h.seen ? 2 : 1}?` : 'Two hands?' : !h.seen ? 'Looking for your hand' : h.shut ? 'Hand closed' : 'Hand open'); put('rate', `${Math.round(hands.fps)} per second`); $('shut').hidden = both; if (!both) $('shut').firstChild.style.transform = `scaleX(${h.seen ? clamp((h.closed - h.low) / 0.4, 0, 1) : 0})`;
}

/* ---------- jellies ---------- */
function show(j) { const o = jellies[j.slot]; o.reset(j.golden ? 'golden' : j.colour, j.seed); o.clean?.(); o.balloon(!!j.lane, S.PAINTS[j.seed % 6], S.PLACES[place].ride); o.group.scale.setScalar(j.r); o.set({ mood: j.golden ? 'wow' : 'happy', wave: j.lane ? 0 : Math.random() < 0.5 ? 1 : 0, hold: !!j.lane, look: null }); if (j.spot) o.push(0, 0.8, 0); }
/* ---------- the magnet: with the camera the + slides onto a jelly when the hand comes near it ---------- */
function magnet(g, dt) { // raw = where the hand points; aim = where the + is
  const { raw, aim } = g, other = guns.find(o => o !== g), reach = round && input === 'camera' && mode === 'play' ? round.L.pull : 0; let best = null, least = reach, bx = 0, by = 0;
  if (reach) for (const j of round.things) { if (!round.open(j)) continue; seen.set(...round.middle(j)); const size = j.r / (seen.distanceTo(camera.position) * Math.tan(camera.fov * Math.PI / 360)); seen.project(camera); const x = seen.x / 0.95, y = seen.y / 0.93; if (Math.abs(x) > 1.04) continue; let d = Math.max(0, Math.hypot((x - raw.x) * camera.aspect, y - raw.y) - size * 0.6); if (j === g.lock) d *= 0.6; else if (other && j === other.lock && j.what !== 'king') d += 0.12; if (d < least) { least = d; best = j; bx = x; by = y; } }
  g.lock = best; g.pull = best ? 1 - THREE.MathUtils.smoothstep(least, reach * 0.6, reach) : 0; const k = ease(best ? 20 : 45, dt); aim.x += (raw.x + (bx - raw.x) * g.pull - aim.x) * k; aim.y += (raw.y + (by - raw.y) * g.pull - aim.y) * k; if (hands.list[g.who]) hands.list[g.who].eager = g.pull > 0.5;
}
const target = g => g.pull > 0.5 && g.lock && round.open(g.lock) ? g.lock : round.under(camera.position.toArray(), g.dir.toArray());
const facing = (o, p) => { o.group.position.set(...p); o.group.rotation.y = Math.atan2(camera.position.x - p[0], camera.position.z - p[2]) * 0.85; };
function pose(dt) {
  for (const j of round ? round.all : []) { const o = jellies[j.slot]; o.group.visible = j.on; if (!j.on) continue; facing(o, j.p); o.update(dt, T, camera); }
  const K = round?.king, G = round?.treat; king.group.visible = !!K?.on; if (K?.on) { facing(king, K.p); king.update(dt, T, camera); } treat.group.visible = !!G?.on; if (G?.on) { treat.group.position.set(...G.p); treat.update(dt, T, camera); }
}

/* ---------- shooting ---------- */
const colour = g => S.PAINTS[g.colourAt % S.PAINTS.length], CLASH = { yellow: 0, pink: 1, blue: 2, green: 3, orange: 4, purple: 5, golden: 0 }, muzzle = V(), away = V(), local = V(), right = V();
const refill = g => { g.colourAt++; g.blaster.paint(colour(g)); }, aimBlaster = g => g.blaster.aim(local.copy(g.dir).applyQuaternion(camera.quaternion.clone().invert()));
function shoot(g, at) { // at = where the + was when the hand began to close
  if (mode !== 'play' || g.cool > 0 || round.over) return; g.cool = 0.2; if (at) { g.raw.x = at.x; g.raw.y = at.y; magnet(g, 1); line(g); }
  const j = target(g), big = j?.what === 'king', rain = round.rainbow > 0, mine = round; if (j?.what === 'jelly' && CLASH[j.golden ? 'golden' : j.colour] === g.colourAt % 6) refill(g); const c = colour(g); // paint in the jelly's own colour would hardly show
  round.fire(j, g.who); aimBlaster(g); g.blaster.fire(); g.blaster.muzzle(muzzle); sound('shoot', 0.4, { pan: both ? g.who - 0.5 : 0 }); g.el.classList.add('shot'); setTimeout(() => g.el.classList.remove('shot'), 70);
  if (j) { const id = j.seed, off = V(); if (big) off.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(rand(-0.6, 0.6) * j.r).addScaledVector(camera.up, rand(-0.45, 0.55) * j.r); const goal = () => V(...mine.middle(j)).add(off); paint.shoot({ from: muzzle.clone(), to: goal, colour: c, rainbow: rain, time: 0.1 + muzzle.distanceTo(goal()) / 75, size: big ? 1.2 : 0.9, onLand: () => { if (mine === round && j.seed === id) landed(g, j, c, rain, goal()); } }); return; }
  const wall = scenery.hit(camera.position, g.dir), end = wall ? wall.p.clone() : camera.position.clone().addScaledVector(g.dir, 45); paint.shoot({ from: muzzle.clone(), to: end, colour: c, rainbow: rain, time: 0.1 + muzzle.distanceTo(end) / 75, size: 0.9, onLand: () => { if (mine !== round) return; round.land(null, g.who); if (!wall) return; paint.splash({ p: wall.p, n: wall.n, colour: c, rainbow: rain, size: 0.55, power: 0.6 }); paint.mark({ p: wall.p, n: wall.n, colour: c, rainbow: rain, size: 0.55 }); sound('splat_wall', 0.4 * near(end.toArray()), { pan: side(end.toArray()) }); } });
}
function splashed(j, c, rain, at) { // a jelly is hit: paint on it, a giggle, and its balloon bursts
  const o = jellies[j.slot], p = round.middle(j), pan = side(p), n = near(p), ride = S.PLACES[place].ride; away.copy(camera.position).sub(at).normalize(); const hitAt = at.clone().addScaledVector(away, j.r * 0.85).addScaledVector(camera.up, rand(-0.2, 0.35) * j.r);
  o.group.updateMatrixWorld(); o.splash(o.group.worldToLocal(hitAt.clone()), c, 0.7); o.push(rand(-0.4, 0.4), 0.3, -1); o.set({ mood: 'giggle', wave: 0, hold: false }); paint.splash({ p: hitAt, n: away, colour: c, rainbow: rain, size: j.r * 1.5, power: 1 });
  sound('splat_jelly', 0.8 * n, { pan, rate: rand(0.85, 1) }); sound('giggle', 0.65 * n, { pan, at: 0.12, rate: rand(1.06, 1.2) }); if (j.lane) { o.balloon(false); paint.pop({ p: V(p[0], p[1] + j.r * (ride === 'bubble' ? 0 : 2.6), p[2]), colour: S.PAINTS[j.seed % 6], kind: ride }); sound({ balloon: 'pop', bubble: 'pop_bubble', lantern: 'glow' }[ride], 0.6, { pan }); } return hitAt;
}
function landed(g, j, c, rain, at) {
  const r = round.land(j, g.who, rain); if (!r) return; const p = round.middle(j), pan = side(p); float([p[0], p[1] + j.r * (r.type === 'king' ? rand(0.2, 0.8) : 1), p[2]], `+${r.points}`, j.golden || r.mult > 2);
  if (r.type === 'hit') { const hitAt = splashed(j, c, rain, at); if (j.golden) { sound('golden', 0.7, { rate: 1 }); paint.confetti({ p: hitAt, n: away }); say('Golden jelly', '', 1.1); } }
  if (r.type === 'king') { away.copy(camera.position).sub(at).normalize(); const hitAt = at.clone().addScaledVector(away, j.r * 0.8); king.group.updateMatrixWorld(); king.splash(king.group.worldToLocal(hitAt.clone()), c, 0.6); king.push(rand(-0.4, 0.4), 0.3, -1); king.level(j.hits / j.need); paint.splash({ p: hitAt, n: away, colour: c, rainbow: rain, size: 1.7, power: 1.2 }); sound('king_hit', 0.75); if (r.full) { king.set({ mood: 'full' }); sound('king_full', 0.8); } else { king.set({ mood: 'giggle' }); if (j.hits % 3 === 1) sound('king_laugh', 0.6, { at: 0.15 }); } }
  if (r.type === 'treat') { paint.pop({ p: V(...p), colour: c, kind: 'bubble', size: 1.3 }); sound('pop_bubble', 0.7, { pan }); sound('treat', 0.6, { rate: 1 }); const [a, b, s] = { rainbow: ['Rainbow paint', 'One splash hits the neighbours too', 'rainbow'], slow: ['Slow jellies', 'Take your time', 'slow_on'], time: [`${POWER.time} seconds more`, '', 'time'] }[j.kind]; say(a, b, 1.4); sound(s, 0.6, { rate: 1, at: 0.15 }); mood(); }
  if (r.also.length) { paint.wave({ p: V(...p), r: 3, colours: S.PAINTS, to: r.also.map(o => V(...round.middle(o.j))) }); for (const o of r.also) { const q = round.middle(o.j); splashed(o.j, S.PAINTS[o.j.seed % 6], true, V(...q)); float([q[0], q[1] + o.j.r, q[2]], `+${o.points}`); } }
  if (r.stepUp) { if (!round.king.on || both) say(`Points ×${r.mult}`, `${both ? `Player ${g.who + 1}, ` : ''}${r.streak} in a row`, 1.1); sound('combo', 0.6, { take: r.mult - 2, rate: wantTune === 'rush' ? 1.122 : 1 }); sound('refill', 0.3); refill(g); } if (!calm) { shake = 0.5; post.kick(0.4); }
}
const mood = () => { const rain = !!round && round.rainbow > 0; post.mood({ slow: round?.slow > 0 ? 1 : 0, rainbow: rain ? 1 : 0 }); for (const g of guns) if (g.rain !== rain) { g.rain = rain; g.blaster.rainbow(rain); } };
function happen(e) {
  const j = e.j, p = j?.p, pan = p ? side(p) : 0; if (e.type === 'arrive') { show(j); sound(j.lane ? 'peek' : 'boing', 0.32 * near(p), { pan }); if (j.golden) sound('golden', 0.35, { rate: 1 }); else if (j.spot && Math.random() < 0.35) sound('peek', 0.3 * near(p), { pan, at: 0.35 }); }
  if (e.type === 'tease') { jellies[j.slot].set({ mood: 'cheeky' }); sound('raspberry', 0.5, { pan }); paint.glass(S.COLOURS[j.colour]); }
  if (e.type === 'treat') { treat.set(j.kind); sound('peek', 0.4, { pan: -0.7 * j.dir }); if (round.treats.length === 2) say('A bonus bubble', 'Splash it', 1.3); }
  if (e.type === 'end') { mood(); if (e.power === 'slow') sound('slow_off', 0.5, { rate: 1 }); }
  if (e.type === 'king') { king.reset(1); king.level(0); king.set({ mood: 'happy' }); sound('king_up', 0.9, { rate: 1 }); say('The king jelly', 'Splash the king all over', 1.7); if (!calm) shake = 1; }
  if (e.type === 'burst') { const q = V(...S.PLACES[place].KING.p); q.y += 0.95 * j.r; paint.burst({ p: q, r: j.r }); sound('king_burst', 0.9, { rate: 1 }); say('The king burst!', `${REWARD} points${both ? ' to share' : ''}`, 1.8); if (!calm) { shake = 1.6; post.kick(1); } }
  if (e.type === 'escape') { king.set({ mood: 'cheeky' }); sound('raspberry', 0.5); }
  if (e.type === 'over') finish();
}

/* ---------- a game ---------- */
function arm() { guns = both ? pair : [one]; const need = both ? [['left', 'left', 'sun'], ['second', 'right', 'violet']] : [['right', 'right', 'sun']]; for (const s in blasters) blasters[s].group.visible = false; guns.forEach((g, i) => { const [s, side, trim] = need[i]; if (!blasters[s]) { blasters[s] = code.blaster.makeBlaster({ renderer, calm, side, trim }); camera.add(blasters[s].group); } g.blaster = blasters[s]; g.rain = false; g.blaster.rainbow(false); g.blaster.paint(colour(g)); }); hands.list.forEach((h, i) => { h.onFire = at => { if (mode === 'ready' && T > pause && T - h.sinceT > 0.5 && hands.list.every(o => o.seen)) count(); else if (guns[i]) shoot(guns[i], at); }; }); }
function start(how) { input = how; both = how === 'camera' && hands.list.length > 1; arm(); comp = players > 1 && !both ? { n: players, turn: 0, scores: [] } : null; ready(0.6); }
function ready(wait) { mode = 'ready'; heldFor = 0; pause = T + wait; round = null; mood(); paint.clear(); for (const o of jellies) o.group.visible = false; hands.clear(); hands.follow = false; bodyClass('ready'); $('menu').hidden = $('end').hidden = true; $('coach').hidden = false; $('call').classList.remove('on'); if (wantTune !== 'menu') tune('menu'); }
function coach(dt) { // the start is the first practice: open hand up, then close it (or hold it still for Automatic)
  const who = comp ? `${player()}, ` : '', a = t => who ? who + t[0].toLowerCase() + t.slice(1) : t; if (T < pause) return teach(comp && comp.turn ? `${player()}, your turn` : 'Get ready', ''); if (input === 'mouse') return teach(a('Click to start'), fire === 'close' ? 'Move the + with the mouse and click to fire.' : 'Move the + with the mouse. Keep it on a jelly and it fires by itself.');
  const H = hands.list, lost = H.findIndex(h => !h.seen), all = f => H.some(f); if (both && lost >= 0) { heldFor = 0; return teach(H.every(h => !h.seen) ? 'Each hold up one open hand' : `Player ${lost + 1}, hold up your open hand`, 'Player 1 stands on the left, player 2 on the right, with some space between you.'); }
  if (lost >= 0) { heldFor = 0; return teach(a('Hold up your open hand'), 'About 1 to 3 metres from the camera, palm forward, only one player in the picture.'); }
  if (all(h => h.size > 0.4)) { heldFor = 0; return teach(a('Move back a little'), 'Your hand is very close to the camera, so it has little room to move.'); } if (all(h => h.size < 0.03)) { heldFor = 0; return teach(a('Come a little closer'), 'The camera sees your hand very small.'); }
  if (fire === 'auto') { heldFor = H.every(h => h.steady) ? heldFor + dt : 0; teach(both ? 'Hold your hands still' : a('Hold your hand still'), 'Then move it near a jelly: the + slides onto it and fires by itself.'); if (heldFor > 0.9) count(); } else if (H.every(h => T - h.sinceT > 0.6)) teach(a('Close your hand to start'), 'That is also how you fire. Open it again for the next shot.'); else teach(both ? 'Good, there are your hands' : a('Good, there is your hand'), '');
}
function count() { hands.centre(); hands.follow = true; mode = 'count'; countT = 3.6; lastBeep = 0; bodyClass('playing'); $('coach').hidden = true; round = new Round(level, jellies.length, { place, shooters: guns.length }); for (const k in shown) delete shown[k]; hud(); mood(); for (const g of guns) { g.colourAt = comp ? comp.turn : g.who * 3; g.cool = g.lost = 0; g.lock = null; g.blaster.paint(colour(g)); } if (wantTune !== 'menu') tune('menu'); }
function finish() {
  mode = 'over'; endT = T + 2.6; bodyClass('playing'); for (const g of guns) g.el.style.display = 'none'; mood(); tune('win'); sound('cheer', 0.4, { at: 0.5 }); say('Time is up', both ? round.who.map((w, i) => `Player ${i + 1}: ${w.score}`).join('   ') : `${round.score} points`, 2.4); for (let i = 0; i < 3; i++) paint.confetti({ p: V((i - 1) * 4, 2.4, -9), n: V(0, 1, 0) }); const key = `jelly2-best-${place}-${fire}-${level}`; best.was = +store.get(key) || 0; if (!both && round.score > best.was) store.set(key, round.score);
}
function results() {
  endT = 0; for (const g of pair) g.el.style.display = ''; const r = round; wipe(); if (comp) { comp.scores.push({ who: comp.turn + 1, score: r.score }); if (++comp.turn < comp.n) return ready(5); }
  bodyClass(''); hands.stop(); $('end').hidden = false; const list = (comp ? comp.scores : both ? r.who.map((w, i) => ({ who: i + 1, score: w.score })) : []).sort((a, b) => b.score - a.score), king = r.king.burst ? 'The king burst.' : 'The king got away.'; lit('endStars', r.stars); $('endStars').hidden = $('endScore').hidden = !!list.length; $('rank').hidden = !list.length;
  if (list.length) { const top = list.filter(p => p.score === list[0].score); $('endTitle').textContent = top.length > 1 ? 'A draw' : `Player ${top[0].who} wins`; $('rank').replaceChildren(...list.map((p, i) => { const li = document.createElement('li'); for (const t of [i + 1, `Player ${p.who}`, `${p.score} points`]) { const s = document.createElement('span'); s.textContent = t; li.append(s); } return li; })); $('endNote').textContent = both ? king : ''; }
  else { $('endTitle').textContent = r.score > best.was && best.was ? 'New best score' : ['Well played', 'Good splashing', 'Great splashing', 'Fantastic'][r.stars]; $('endScore').textContent = r.score; const next = r.L.stars[r.stars]; $('endNote').textContent = `${r.hits} splashes, ${r.who[0].best} in a row. ${king}` + (next ? `\n${next - r.score} more points for the next star.` : '') + (best.was > r.score ? `\nYour best is ${best.was}.` : ''); }
}
const wipe = () => document.querySelectorAll('.points').forEach(d => d.remove());
function toMenu() { wipe(); hands.stop(); comp = null; round = null; both = false; arm(); mood(); endT = 0; mode = 'menu'; for (const g of pair) g.el.style.display = ''; paint.clear(); for (const o of jellies) o.group.visible = false; bodyClass(''); $('end').hidden = $('coach').hidden = true; $('menu').hidden = false; $('note').textContent = ''; $('call').classList.remove('on'); if (wantTune !== 'menu') tune('menu'); }

/* ---------- the places ---------- */
async function build(p, bar) { const P = S.PLACES[p]; return places[p] ||= await (await import(P.file))[P.make](renderer, bar); }
function enter(p) { // the scenery, its light on everything, its air and its tunes
  place = p; scenery = places[p]; for (const k in places) places[k].group.visible = k === p; scene.add(scenery.group); scene.background = scenery.background ?? null; scene.environment = scenery.environment ?? null; scene.fog = scenery.fog ?? null; const light = { dir: S.PLACES[p].SUN, ...scenery.light }; for (const m of [code.jelly, code.blaster, code.paint]) m.setLight(light); paint.hit = scenery.hit; paint.clear(); post.look(scenery.look || {}); king.group.scale.setScalar(S.PLACES[p].KING.r);
  pick('place', p); store.set('jelly-place', p); if (ac) { breathe(); learn(p); } else fetchSongs(p);
  const all = [...jellies, king, treat, ...Object.values(blasters)], was = all.map(o => o.group.visible); jellies.forEach((o, i) => o.balloon(i % 2 > 0, '#ffffff', S.PLACES[p].ride)); for (const o of all) o.group.visible = true; step(1 / 60, true); post.render(); all.forEach((o, i) => { o.group.visible = was[i]; }); // everything is drawn once now, so nothing has to be prepared in the middle of a round
}
let going = false; async function setPlace(p) {
  if (going || !S.PLACES[p] || p === place) return; going = true;
  try { if (!places[p]) { $('loadA').textContent = `Opening ${S.PLACES[p].name}`; $('bar').style.width = '4%'; $('load').hidden = false; await new Promise(r => setTimeout(r, 60)); await build(p, x => { $('bar').style.width = 4 + x * 90 + '%'; }); } enter(p); } catch (e) { console.error(e); $('note').textContent = `${S.PLACES[p].name} could not be opened.`; places[p] = undefined; delete places[p]; }
  $('load').hidden = true; going = false;
}

/* ---------- controls ---------- */
const pick = (kind, v) => document.querySelectorAll(`[data-${kind}]`).forEach(b => b.setAttribute('aria-pressed', b.dataset[kind] === String(v)));
const setLevel = v => { level = LEVELS[v] ? v : 'easy'; store.set('jelly-level', level); pick('level', level); }, setPlayers = n => { players = clamp(+n || 1, 1, 5); store.set('jelly-players', players); pick('players', players); $('turns').hidden = players !== 2; }, setTogether = v => { together = v === true || v === 'same'; store.set('jelly-turns', together ? 'same' : 'turns'); pick('turns', together ? 'same' : 'turns'); };
const setFire = v => { fire = v === 'close' ? 'close' : 'auto'; store.set('jelly-shoot', fire); pick('fire', fire); $('how').textContent = fire === 'close' ? 'Close your hand to fire. Open it again for the next shot.' : 'Move the + near a jelly and it fires by itself. Closing your hand fires too.'; };
const setTune = off => { noTune = off; store.set('jelly-tune', off ? 'off' : 'on'); $('tune').textContent = off ? 'Music on' : 'Music off'; tuneOut?.gain.setTargetAtTime(off ? 0 : 1, ac.currentTime, 0.05); };
for (const [kind, set] of [['fire', setFire], ['level', setLevel], ['players', setPlayers], ['turns', setTogether], ['place', setPlace]]) document.querySelectorAll(`[data-${kind}]`).forEach(b => b.onclick = () => { audio(); set(b.dataset[kind]); });
const fullScreen = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(e => { console.warn('Full screen refused: ' + e.message); $('full').textContent = 'Not allowed, click again'; setTimeout(() => { if (!document.fullscreenElement) $('full').textContent = 'Full screen'; }, 2500); }); };
$('full').hidden = !document.fullscreenEnabled; $('full').onclick = e => { fullScreen(); e.currentTarget.blur(); }; addEventListener('fullscreenchange', () => { $('full').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; }); $('tune').onclick = e => { setTune(!noTune); e.currentTarget.blur(); };
$('camBtn').onclick = async () => {
  audio(); const b = $('camBtn'), msg = $('note'); b.disabled = true;
  hands.players(players === 2 && together ? 2 : 1); try { msg.textContent = 'Allow the camera when your browser asks.'; await hands.openCamera(); msg.textContent = 'Loading hand tracking…'; await hands.load(); start('camera'); }
  catch (e) { console.warn(e); hands.stop(); msg.textContent = e.name === 'NotAllowedError' ? 'The camera is blocked here. Allow it for this page and try again, or play with the mouse.' : e.name === 'NotFoundError' ? 'No camera found. You can play with the mouse.' : 'Hand tracking could not start. You can play with the mouse.'; }
  b.disabled = false;
};
$('keyBtn').onclick = () => { audio(); hands.stop(); start('mouse'); }; $('again').onclick = async () => { if (input === 'camera') { $('end').hidden = true; $('menu').hidden = false; $('camBtn').click(); } else start(input); }; $('back').onclick = $('quit').onclick = toMenu;
const click = () => { if (input !== 'mouse') return; if (mode === 'ready' && T > pause) count(); else if (fire === 'close') shoot(one); };
addEventListener('pointermove', e => { mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = 1 - e.clientY / innerHeight * 2; }); $('view').addEventListener('pointerdown', e => { mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = 1 - e.clientY / innerHeight * 2; if (input === 'mouse') Object.assign(one.aim, mouse), line(one); click(); });
addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey || e.repeat) return; if (e.code === 'KeyF') fullScreen(); if (e.code === 'KeyM') setTune(!noTune); if (e.code === 'Space' && (mode === 'ready' || mode === 'play')) { e.preventDefault(); click(); } if (e.code === 'Escape' && mode !== 'menu') toMenu(); });

/* ---------- every frame ---------- */
function line(g) { g.dir.set(g.aim.x * 0.95, g.aim.y * 0.93, 0.5).unproject(camera).sub(camera.position).normalize(); }
function step(dt, still) {
  T += dt; for (const h of hands.list) { if (h.seen && !h.was) h.sinceT = T; h.was = h.seen; }
  for (const g of guns) { g.cool -= dt; const goal = input === 'camera' ? hands.list[g.who].aim : mouse; g.raw.x = goal.x; g.raw.y = goal.y; if (mode !== 'menu') magnet(g, dt); else { g.aim.x = Math.sin(T * 0.5) * 0.4; g.aim.y = Math.sin(T * 0.37) * 0.25; } }
  const ax = guns.reduce((a, g) => a + g.aim.x, 0) / guns.length, ay = guns.reduce((a, g) => a + g.aim.y, 0) / guns.length; shake *= Math.exp(-dt * 9); camera.position.set(eye.x + (calm ? 0 : ax * 0.1 + Math.sin(T * 61) * shake * 0.012), eye.y + (calm ? 0 : Math.sin(T * 0.9) * 0.015 + Math.sin(T * 83) * shake * 0.012), eye.z); camera.lookAt(S.LOOK[0] + ax * 0.35, S.LOOK[1] + ay * 0.2, S.LOOK[2]); camera.updateMatrixWorld(); for (const g of guns) line(g);
  if (mode === 'ready') coach(dt);
  if (mode === 'count') { countT -= dt; const n = Math.ceil(countT - 0.6); if (n !== lastBeep && n <= 3) { lastBeep = n; if (n > 0) { say(String(n), '', 0.95); note(523, 0.4, 0.4); } } if (countT <= 0.6) { mode = 'play'; round.t = 0; say('Splash them!', '', 1.2); note(1047, 0.9, 0.45); tune('play'); } }
  if (mode === 'play') {
    for (const e of round.step(dt)) happen(e); if (mode === 'play' && round.left < RUSH && wantTune === 'play') { tune('rush'); say('10 seconds', '', 1); }
    for (const g of guns) {
      const j = target(g), ok = input === 'mouse' || hands.list[g.who].near; g.el.classList.toggle('on', !!j); let f = 0; if (fire === 'auto' && mode === 'play') { if (round.hold(ok && g.cool <= 0 ? j : null, dt, g.who)) shoot(g); f = round.who[g.who].held; } g.el.querySelector('.ring').style.strokeDashoffset = 264 * (1 - f);
      g.lost = ok ? 0 : g.lost + dt; g.el.classList.toggle('lost', !ok); if (g.lost > 1.2 && T > sayT) say(both ? `Player ${g.who + 1}, show your hand` : 'Show your open hand', 'Hold it up where the camera can see it.', 0.8);
    } hud();
  } else if (mode === 'over' && round) { for (const e of round.step(dt)) happen(e); if (endT && T > endT) results(); }
  for (const g of guns) g.el.style.transform = `translate(${(g.aim.x * 0.95 + 1) / 2 * size[0]}px,${(1 - g.aim.y * 0.93) / 2 * size[1]}px)`; if (sayT && T > sayT) { $('call').classList.remove('on'); sayT = 0; }
  if (!still) pose(dt); for (const g of guns) { if (!still) g.blaster.group.visible = mode !== 'menu' || camera.aspect > 1.2; aimBlaster(g); g.blaster.level(0.55 + 0.35 * Math.sin(T * 0.1 + g.who) ** 2); g.blaster.update(dt, T, camera); } paint.update(dt, T, camera); scenery.update(dt, T, camera);
  if (input === 'camera' && (mode === 'ready' || mode === 'count' || mode === 'play')) engine();
}

(async () => {
  window.jelly = { frozen: false }; const bar = p => { $('bar').style.width = 4 + p * 94 + '%'; };
  const first = S.PLACES[store.get('jelly-place')] ? store.get('jelly-place') : 'carnival'; $('loadA').textContent = `Opening ${S.PLACES[first].name}`; [code.post, code.jelly, code.blaster, code.paint, code.treats] = await Promise.all(['./post.js', './jelly.js', './blaster.js', './paint.js', './treats.js'].map(f => import(f))); bar(0.1);
  await build(first, p => bar(0.1 + p * 0.6)); const kinds = Object.keys(S.COLOURS); jellies = Array.from({ length: 12 }, (_, i) => code.jelly.makeJelly({ colour: kinds[i % 6], seed: i })); king = code.jelly.makeKing({ seed: 1 }); treat = code.treats.makeTreat({ calm }); treat.set('rainbow'); treat.group.scale.setScalar(1.15); for (const o of [...jellies, king, treat]) scene.add(o.group); bar(0.85);
  paint = code.paint.makePaint({ scene, camera, renderer, calm, hit: places[first].hit }); post = code.post.makePost(renderer, scene, camera); fit(); arm(); enter(first); bar(1); await new Promise(r => setTimeout(r));
  setFire(store.get('jelly-shoot')); setLevel(store.get('jelly-level')); setPlayers(store.get('jelly-players')); setTogether(store.get('jelly-turns')); setTune(noTune); toMenu(); $('load').hidden = true; try { sessionStorage.removeItem('jelly-mend'); } catch {}
  let before = performance.now(); Object.assign(window.jelly, { hands, step, start, count, finish, toMenu, setLevel, setFire, setPlayers, setTogether, setPlace, shoot: at => shoot(one, at), post, renderer, scene, camera, takes, tunes, heard, mouse, aim: one.aim, pair, paint, places, blasters, king, treat, jellies, S, THREE });
  Object.defineProperty(window.jelly, 'state', { get: () => ({ mode, T, round, comp, both, place, input, level, fire, players, together, quality, ratio, wantTune, ac }) });
  renderer.setAnimationLoop(t => { fit(); const dt = Math.min(0.05, (t - before) / 1000); before = t; hands.tick(dt); if (dt > 0 && !window.jelly.frozen) { step(dt); pace(dt); post.render(); } });
  if (location.hash === '#check') hands.load().then(() => { $('note').textContent = 'Hand tracking works here.'; }, e => { $('note').textContent = 'Hand tracking failed: ' + (e.message || e); });
})().catch(e => { console.error(e); $('load').hidden = false; $('loadA').textContent = 'This browser could not start the 3D view.'; });
