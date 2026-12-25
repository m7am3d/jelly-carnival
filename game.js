import * as THREE from 'three';
import * as S from './stage.js';
import { Hands } from './hands.js';
import { Round, LEVELS, SECONDS, RUSH } from './play.js';

const $ = id => document.getElementById(id), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), rand = (a, b) => a + Math.random() * (b - a), ease = (k, dt) => 1 - Math.exp(-k * dt), V = (...a) => new THREE.Vector3(...a);
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(S.FOV, 16 / 9, 0.05, 400), HALF = Math.tan(S.FOV * Math.PI / 360); scene.add(camera);
const hands = new Hands($('cam'));
let mode = 'menu', input = 'mouse', T = 0, round = null, comp = null, level = 'easy', fire = 'close', players = 1, carnival, post, blaster, paint, jellies = [];
let countT = 0, lastBeep = 0, heldFor = 0, pause = 0, endT = 0, cool = 0, colourAt = 0, sayT = 0, lostFor = 0, shake = 0, size = [0, 0], ratio = 1.5, quality = 2, slow = 0;
const mouse = { x: 0, y: 0 }, aim = { x: 0, y: 0 }, dir = V(0, 0, -1), eye = V(...S.EYE), best = {};

/* ---------- picture size and pace ---------- */
function fit() { const w = innerWidth, h = innerHeight; if (w === size[0] && h === size[1]) return; size = [w, h]; const r = Math.min(devicePixelRatio, ratio); renderer.setPixelRatio(r); renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = 2 * Math.atan(Math.max(HALF, HALF * 16 / 9 / camera.aspect)) * 180 / Math.PI; camera.updateProjectionMatrix(); post?.setSize(w, h, r); }
function pace(dt) { // drop resolution, then effects, when frames keep running long
  slow = clamp(slow + (dt > 0.021 ? dt : -dt * 2), 0, 3); if (slow < 2 || document.hidden) return; slow = 0;
  if (ratio > 1.25) ratio = 1.25; else if (quality > 0) post.setQuality(--quality); else if (ratio > 0.8) ratio = 0.8; else return; size = [0, 0];
}

/* ---------- sound ---------- */
let ac, out, tuneOut, noTune = store.get('jelly-tune') === 'off', playing = null, wantTune = '', fair = null; const takes = {}, last = {}, tunes = {};
const files = Promise.all([import('./assets/sounds.js'), import('./assets/music.js')]).catch(e => { console.warn('sounds', e); return null; });
const decode = b64 => ac.decodeAudioData(Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer);
function audio() {
  if (ac) return ac.resume(); ac = new (window.AudioContext || window.webkitAudioContext)(); out = ac.createDynamicsCompressor(); out.threshold.value = -12; out.ratio.value = 4; out.attack.value = 0.004; out.release.value = 0.18; out.connect(ac.destination); tuneOut = ac.createGain(); tuneOut.gain.value = noTune ? 0 : 1; tuneOut.connect(out);
  files.then(f => { if (!f) return; const [fx, music] = f; for (const n in fx.default) fx.default[n].forEach(async (b, i) => { (takes[n] ||= [])[i] = await decode(b); }); decode(fx.loops.fair.data).then(b => { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.loop = true; s.loopStart = 0.12; s.loopEnd = 0.12 + fx.loops.fair.d; g.gain.value = 0; g.gain.setTargetAtTime(0.15, ac.currentTime, 1); s.connect(g).connect(out); s.start(0, 0.12); fair = g; }); for (const n in music.default) decode(music.default[n].data).then(buffer => { tunes[n] = { buffer, d: music.default[n].loop }; if (wantTune === n) tune(n); }); });
}
function tune(name) { // loops go round and round, the winning flourish plays once
  wantTune = name; if (!ac) return; if (playing) { playing.g.gain.setTargetAtTime(0, ac.currentTime, 0.1); playing.s.stop(ac.currentTime + 0.7); playing = null; } const t = tunes[name]; if (!t) return;
  const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = t.buffer; if (t.d) { s.loop = true; s.loopStart = 0.15; s.loopEnd = 0.15 + t.d; } g.gain.value = { menu: 0.32, play: 0.35, rush: 0.38, win: 0.45 }[name]; s.connect(g).connect(tuneOut); s.start(0, t.d ? 0.3 : 0); playing = { s, g, name };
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
const bodyClass = c => { document.body.className = [c, input === 'camera' && c ? 'cam' : '', c === 'playing' || c === 'ready' ? 'aiming' : ''].join(' ').trim(); };
const lit = (box, n) => [...$(box).children].forEach((s, i) => s.classList.toggle('on', i < n));
const player = () => `Player ${comp.turn + 1}`, seen = V(), shown = {};
const put = (id, v) => { if (shown[id] !== v) { shown[id] = v; $(id).textContent = v; } };
function float(p, text, big) { seen.set(...p).project(camera); const d = document.createElement('div'); d.className = 'points' + (big ? ' big' : ''); d.textContent = text; d.style.left = clamp((seen.x + 1) / 2, 0.06, 0.94) * 100 + '%'; d.style.top = clamp((1 - seen.y) / 2, 0.2, 0.9) * 100 + '%'; document.body.append(d); setTimeout(() => d.remove(), 950); }
function hud() {
  if (shown.total !== round.score) { shown.total = round.score; $('total').textContent = round.score; if (round.score) { $('total').classList.remove('up'); void $('total').offsetWidth; $('total').classList.add('up'); } }
  const m = round.mult; put('streak', m > 1 ? `Points ×${m}` : comp ? player() : round.streak > 1 ? `${round.streak} in a row` : ''); const l = Math.ceil(round.left); put('time', l); $('time').className = l <= RUSH ? 'last' : ''; if (shown.stars !== round.stars) { shown.stars = round.stars; lit('stars', round.stars); }
}
function engine() { put('found', !hands.seen ? 'Looking for your hand' : hands.shut ? 'Hand closed' : 'Hand open'); put('rate', `${Math.round(hands.fps)} per second`); $('shut').firstChild.style.transform = `scaleX(${hands.seen ? clamp((hands.closed - hands.low) / 0.5, 0, 1) : 0})`; }

/* ---------- jellies ---------- */
function show(j) { const o = jellies[j.slot]; o.reset(j.golden ? 'golden' : j.colour, j.seed); o.clean?.(); o.balloon?.(!!j.lane, S.PAINTS[j.seed % 6]); o.group.scale.setScalar(j.r); o.set({ mood: j.golden ? 'wow' : 'happy', wave: j.lane ? 0 : Math.random() < 0.5 ? 1 : 0, hold: !!j.lane, look: null }); if (j.spot) o.push(0, 0.8, 0); }
/* ---------- the magnet: with the camera the + slides onto a jelly when the hand comes near it ---------- */
let lock = null, pull = 0; const raw = { x: 0, y: 0 };
function magnet(dt) { // raw = where the hand points; aim = where the + is
  let best = null, least = round && input === 'camera' && mode === 'play' ? round.L.pull : 0, bx = 0, by = 0; const reach = least; if (reach) for (const j of round.all) { if (!round.open(j)) continue; seen.set(...round.middle(j)); const size = j.r / (seen.distanceTo(camera.position) * Math.tan(camera.fov * Math.PI / 360)); seen.project(camera); const x = seen.x / 0.95, y = seen.y / 0.93; let d = Math.max(0, Math.hypot((x - raw.x) * camera.aspect, y - raw.y) - size * 0.6); if (j === lock) d *= 0.6; if (d < least) { least = d; best = j; bx = x; by = y; } }
  lock = best; pull = best ? 1 - THREE.MathUtils.smoothstep(least, reach * 0.6, reach) : 0; const k = ease(best ? 20 : 45, dt); aim.x += (raw.x + (bx - raw.x) * pull - aim.x) * k; aim.y += (raw.y + (by - raw.y) * pull - aim.y) * k; hands.eager = pull > 0.5;
}
const target = () => pull > 0.5 ? lock : round.under(camera.position.toArray(), dir.toArray());
const look = V();
function pose(dt) { look.copy(dir).multiplyScalar(9).add(camera.position); for (const j of round ? round.all : []) { const o = jellies[j.slot]; o.group.visible = j.on; if (!j.on) continue; o.group.position.set(...j.p); o.group.rotation.y = Math.atan2(camera.position.x - j.p[0], camera.position.z - j.p[2]) * 0.85; o.update(dt, T, camera); } }

/* ---------- shooting ---------- */
const colour = () => S.PAINTS[colourAt % S.PAINTS.length], CLASH = { yellow: 0, pink: 1, blue: 2, green: 3, orange: 4, purple: 5, golden: 0 }, muzzle = V(), away = V(), local = V();
function shoot(at) { // at = where the + was when the hand began to close
  if (mode !== 'play' || cool > 0 || round.over) return; cool = 0.2; if (at) { raw.x = at.x; raw.y = at.y; magnet(1); line(); }
  const j = target(); if (j && CLASH[j.golden ? 'golden' : j.colour] === colourAt % 6) { colourAt++; blaster.paint(colour()); } const c = colour(); // paint in the jelly's own colour would hardly show
  round.fire(j); blaster.aim(local.copy(dir).applyQuaternion(camera.quaternion.clone().invert())); blaster.fire(); blaster.muzzle(muzzle); sound('shoot', 0.4); $('aim').classList.add('shot'); setTimeout(() => $('aim').classList.remove('shot'), 70);
  if (j) { const id = j.seed; const goal = () => V(...round.middle(j)); const way = muzzle.distanceTo(goal()); const mine = round; paint.shoot({ from: muzzle.clone(), to: goal, colour: c, time: 0.1 + way / 75, size: 0.9, onLand: () => { if (mine !== round || j.seed !== id) return; landed(j, c); } }); return; }
  const wall = carnival.hit(camera.position, dir), end = wall ? wall.p.clone() : camera.position.clone().addScaledVector(dir, 45), mine = round; paint.shoot({ from: muzzle.clone(), to: end, colour: c, time: 0.1 + muzzle.distanceTo(end) / 75, size: 0.9, onLand: () => { if (mine !== round) return; round.land(null); if (!wall) return; paint.splash({ p: wall.p, n: wall.n, colour: c, size: 0.55, power: 0.6 }); paint.mark({ p: wall.p, n: wall.n, colour: c, size: 0.55 }); sound('splat_wall', 0.4 * near(end.toArray()), { pan: side(end.toArray()) }); } });
}
function landed(j, c) {
  const r = round.land(j); if (!r) return; const o = jellies[j.slot], p = round.middle(j), pv = V(...p); away.copy(camera.position).sub(pv).normalize(); const hitAt = pv.clone().addScaledVector(away, j.r * 0.85).addScaledVector(camera.up, rand(-0.2, 0.35) * j.r);
  o.group.updateMatrixWorld(); o.splash(o.group.worldToLocal(hitAt.clone()), c, 0.7); o.push(rand(-0.4, 0.4), 0.3, -1); o.set({ mood: 'giggle', wave: 0, hold: false }); paint.splash({ p: hitAt, n: away, colour: c, size: j.r * 1.5, power: 1 }); const pan = side(p), n = near(p);
  sound('splat_jelly', 0.8 * n, { pan, rate: rand(0.85, 1) }); sound('giggle', 0.65 * n, { pan, at: 0.12, rate: rand(1.06, 1.2) }); if (j.lane) { o.balloon?.(false); paint.pop({ p: V(p[0], p[1] + j.r * 2.6, p[2]), colour: S.PAINTS[j.seed % 6] }); sound('pop', 0.6, { pan }); }
  float([p[0], p[1] + j.r, p[2]], `+${r.points}`, j.golden || r.mult > 2); if (j.golden) { sound('golden', 0.7, { rate: 1 }); paint.confetti({ p: hitAt, n: away }); say('Golden jelly', '', 1.1); }
  if (r.stepUp) { say(`Points ×${r.mult}`, `${round.streak} in a row`, 1.1); sound('combo', 0.6, { take: r.mult - 2, rate: wantTune === 'rush' ? 1.122 : 1 }); sound('refill', 0.3); colourAt++; blaster.paint(colour()); } if (!calm) { shake = 0.5; post.kick(0.4); }
}
function happen(e) {
  const j = e.j, p = j?.p, pan = p ? side(p) : 0; if (e.type === 'arrive') { show(j); sound(j.lane ? 'peek' : 'boing', 0.32 * near(p), { pan }); if (j.golden) sound('golden', 0.35, { rate: 1 }); else if (j.spot && Math.random() < 0.35) sound('peek', 0.3 * near(p), { pan, at: 0.35 }); }
  if (e.type === 'tease') { jellies[j.slot].set({ mood: 'cheeky' }); sound('raspberry', 0.5, { pan }); paint.glass(S.COLOURS[j.colour]); }
  if (e.type === 'over') finish();
}

/* ---------- a game ---------- */
function start(how) { input = how; comp = players > 1 ? { n: players, turn: 0, scores: [] } : null; ready(0.6); }
function ready(wait) { mode = 'ready'; heldFor = 0; pause = T + wait; round = null; paint.clear(); for (const o of jellies) o.group.visible = false; hands.clear(); hands.follow = false; bodyClass('ready'); $('menu').hidden = $('end').hidden = true; $('coach').hidden = false; $('call').classList.remove('on'); if (wantTune !== 'menu') tune('menu'); }
function coach(dt) { // the start is the first practice: open hand up, then close it (or hold it still for Automatic)
  const who = comp ? `${player()}, ` : '', a = t => who ? who + t[0].toLowerCase() + t.slice(1) : t; if (T < pause) return teach(comp && comp.turn ? `${player()}, your turn` : 'Get ready', ''); if (input === 'mouse') return teach(a('Click to start'), fire === 'close' ? 'Move the + with the mouse and click to fire.' : 'Move the + with the mouse. Keep it on a jelly and it fires by itself.');
  if (!hands.seen) { heldFor = 0; return teach(a('Hold up your open hand'), 'About 1 to 2 metres from the camera, palm forward, only one player in the picture.'); }
  if (hands.size > 0.4) { heldFor = 0; return teach(a('Move back a little'), 'Your hand is very close to the camera, so it has little room to move.'); } if (hands.size < 0.05) { heldFor = 0; return teach(a('Come a little closer'), 'The camera sees your hand very small.'); }
  if (fire === 'auto') { heldFor = hands.steady ? heldFor + dt : 0; teach(a('Hold your hand still'), 'Then move it near a jelly: the + slides onto it and fires by itself.'); if (heldFor > 0.9) count(); } else if (T - hands.sinceT > 0.6) teach(a('Close your hand to start'), 'That is also how you fire. Open it again for the next shot.'); else teach(a('Good, there is your hand'), '');
}
function count() { hands.centre(); hands.follow = true; mode = 'count'; countT = 3.6; lastBeep = 0; bodyClass('playing'); $('coach').hidden = true; round = new Round(level, jellies.length); for (const k in shown) delete shown[k]; hud(); colourAt = comp ? comp.turn : 0; blaster.paint(colour()); if (wantTune !== 'menu') tune('menu'); }
function finish() {
  mode = 'over'; endT = T + 2.6; bodyClass('playing'); $('aim').style.display = 'none'; tune('win'); sound('cheer', 0.4, { at: 0.5 }); say('Time is up', `${round.score} points`, 2.4); for (let i = 0; i < 3; i++) paint.confetti({ p: V((i - 1) * 4, 2.4, -9), n: V(0, 1, 0) }); const key = `jelly-best-${fire}-${level}`; best.was = +store.get(key) || 0; if (round.score > best.was) store.set(key, round.score);
}
function results() {
  endT = 0; $('aim').style.display = ''; const r = round; wipe(); if (comp) { comp.scores.push({ who: comp.turn + 1, score: r.score }); if (++comp.turn < comp.n) return ready(5); }
  bodyClass(''); hands.stop(); $('end').hidden = false; lit('endStars', r.stars); $('endStars').hidden = $('endScore').hidden = !!comp; $('rank').hidden = !comp;
  if (comp) { const list = [...comp.scores].sort((a, b) => b.score - a.score), top = list.filter(p => p.score === list[0].score); $('endTitle').textContent = top.length > 1 ? 'A draw' : `Player ${top[0].who} wins`; $('rank').replaceChildren(...list.map((p, i) => { const li = document.createElement('li'); for (const t of [i + 1, `Player ${p.who}`, `${p.score} points`]) { const s = document.createElement('span'); s.textContent = t; li.append(s); } return li; })); $('endNote').textContent = ''; }
  else { $('endTitle').textContent = r.score > best.was && best.was ? 'New best score' : ['Well played', 'Good splashing', 'Great splashing', 'Fantastic'][r.stars]; $('endScore').textContent = r.score; const next = r.L.stars[r.stars]; $('endNote').textContent = `${r.hits} jellies splashed, ${r.best} in a row.` + (next ? `\n${next - r.score} more points for the next star.` : '') + (best.was > r.score ? `\nYour best is ${best.was}.` : ''); }
}
const wipe = () => document.querySelectorAll('.points').forEach(d => d.remove());
function toMenu() { wipe(); hands.stop(); comp = null; round = null; endT = 0; mode = 'menu'; $('aim').style.display = ''; paint?.clear(); for (const o of jellies) o.group.visible = false; bodyClass(''); $('end').hidden = $('coach').hidden = true; $('menu').hidden = false; $('note').textContent = ''; $('call').classList.remove('on'); if (wantTune !== 'menu') tune('menu'); }

/* ---------- controls ---------- */
const pick = (kind, v) => document.querySelectorAll(`[data-${kind}]`).forEach(b => b.setAttribute('aria-pressed', b.dataset[kind] === String(v)));
const setLevel = v => { level = LEVELS[v] ? v : 'easy'; store.set('jelly-level', level); pick('level', level); }, setPlayers = n => { players = clamp(+n || 1, 1, 5); store.set('jelly-players', players); pick('players', players); };
const setFire = v => { fire = v === 'close' ? 'close' : 'auto'; store.set('jelly-shoot', fire); pick('fire', fire); $('how').textContent = fire === 'close' ? 'Close your hand to fire. Open it again for the next shot.' : 'Move the + near a jelly and it fires by itself. Closing your hand fires too.'; };
const setTune = off => { noTune = off; store.set('jelly-tune', off ? 'off' : 'on'); $('tune').textContent = off ? 'Music on' : 'Music off'; tuneOut?.gain.setTargetAtTime(off ? 0 : 1, ac.currentTime, 0.05); };
for (const [kind, set] of [['fire', setFire], ['level', setLevel], ['players', setPlayers]]) document.querySelectorAll(`[data-${kind}]`).forEach(b => b.onclick = () => { audio(); set(b.dataset[kind]); });
const fullScreen = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(e => { console.warn('Full screen refused: ' + e.message); $('full').textContent = 'Not allowed, click again'; setTimeout(() => { if (!document.fullscreenElement) $('full').textContent = 'Full screen'; }, 2500); }); };
$('full').hidden = !document.fullscreenEnabled; $('full').onclick = e => { fullScreen(); e.currentTarget.blur(); }; addEventListener('fullscreenchange', () => { $('full').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; }); $('tune').onclick = e => { setTune(!noTune); e.currentTarget.blur(); };
$('camBtn').onclick = async () => {
  audio(); const b = $('camBtn'), msg = $('note'); b.disabled = true;
  try { msg.textContent = 'Allow the camera when your browser asks.'; await hands.openCamera(); msg.textContent = 'Loading hand tracking…'; await hands.load(); start('camera'); }
  catch (e) { console.warn(e); hands.stop(); msg.textContent = e.name === 'NotAllowedError' ? 'The camera is blocked here. Allow it for this page and try again, or play with the mouse.' : e.name === 'NotFoundError' ? 'No camera found. You can play with the mouse.' : 'Hand tracking could not start. You can play with the mouse.'; }
  b.disabled = false;
};
$('keyBtn').onclick = () => { audio(); hands.stop(); start('mouse'); }; $('again').onclick = async () => { if (input === 'camera') { $('end').hidden = true; $('menu').hidden = false; $('camBtn').click(); } else start(input); }; $('back').onclick = $('quit').onclick = toMenu;
hands.onFire = at => { if (mode === 'ready' && T > pause && T - hands.sinceT > 0.5) count(); else shoot(at); };
const click = () => { if (input !== 'mouse') return; if (mode === 'ready' && T > pause) count(); else if (fire === 'close') shoot(); };
addEventListener('pointermove', e => { mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = 1 - e.clientY / innerHeight * 2; }); $('view').addEventListener('pointerdown', e => { mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = 1 - e.clientY / innerHeight * 2; if (input === 'mouse') Object.assign(aim, mouse), line(); click(); });
addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey || e.repeat) return; if (e.code === 'KeyF') fullScreen(); if (e.code === 'KeyM') setTune(!noTune); if (e.code === 'Space' && (mode === 'ready' || mode === 'play')) { e.preventDefault(); click(); } if (e.code === 'Escape' && mode !== 'menu') toMenu(); });

/* ---------- every frame ---------- */
function line() { dir.set(aim.x * 0.95, aim.y * 0.93, 0.5).unproject(camera).sub(camera.position).normalize(); }
function step(dt) {
  T += dt; cool -= dt; if (hands.seen && !hands.was) hands.sinceT = T; hands.was = hands.seen;
  const goal = input === 'camera' ? hands.aim : mouse; raw.x = goal.x; raw.y = goal.y; if (mode !== 'menu') magnet(dt); else { aim.x = Math.sin(T * 0.5) * 0.4; aim.y = Math.sin(T * 0.37) * 0.25; }
  shake *= Math.exp(-dt * 9); camera.position.set(eye.x + (calm ? 0 : aim.x * 0.1 + Math.sin(T * 61) * shake * 0.012), eye.y + (calm ? 0 : Math.sin(T * 0.9) * 0.015 + Math.sin(T * 83) * shake * 0.012), eye.z); camera.lookAt(S.LOOK[0] + aim.x * 0.35, S.LOOK[1] + aim.y * 0.2, S.LOOK[2]); camera.updateMatrixWorld(); line();
  if (mode === 'ready') coach(dt);
  if (mode === 'count') { countT -= dt; const n = Math.ceil(countT - 0.6); if (n !== lastBeep && n <= 3) { lastBeep = n; if (n > 0) { say(String(n), '', 0.95); note(523, 0.4, 0.4); } } if (countT <= 0.6) { mode = 'play'; round.t = 0; say('Splash them!', '', 1.2); note(1047, 0.9, 0.45); tune('play'); } }
  if (mode === 'play') {
    for (const e of round.step(dt)) happen(e); if (mode === 'play' && round.left < RUSH && wantTune === 'play') { tune('rush'); say('10 seconds', '', 1); }
    const j = target(), ok = input === 'mouse' || hands.near; $('aim').classList.toggle('on', !!j); let f = 0; if (fire === 'auto' && mode === 'play') { if (round.hold(ok && cool <= 0 ? j : null, dt)) shoot(); f = round.held; } $('aim').querySelector('.ring').style.strokeDashoffset = 264 * (1 - f);
    lostFor = ok ? 0 : lostFor + dt; $('aim').classList.toggle('lost', !ok); if (lostFor > 1.2 && T > sayT) say('Show your open hand', 'Hold it up where the camera can see it.', 0.8); hud();
  } else if (mode === 'over' && round) { for (const e of round.step(dt)) happen(e); if (endT && T > endT) results(); }
  $('aim').style.transform = `translate(${(aim.x * 0.95 + 1) / 2 * size[0]}px,${(1 - aim.y * 0.93) / 2 * size[1]}px)`; if (sayT && T > sayT) { $('call').classList.remove('on'); sayT = 0; }
  pose(dt); blaster.group.visible = mode !== 'menu' || camera.aspect > 1.2; blaster.aim(local.copy(dir).applyQuaternion(camera.quaternion.clone().invert())); blaster.level?.(0.55 + 0.35 * Math.sin(T * 0.1) ** 2); blaster.update(dt, T, camera); paint.update(dt, T, camera); carnival.update(dt, T, camera);
  if (input === 'camera' && (mode === 'ready' || mode === 'count' || mode === 'play')) engine();
}

(async () => {
  window.jelly = { frozen: false }; const bar = p => { $('bar').style.width = 4 + p * 94 + '%'; };
  const [car, pos, jel, bla, pai] = await Promise.all(['./carnival.js', './post.js', './jelly.js', './blaster.js', './paint.js'].map(f => import(f))); bar(0.1);
  carnival = await car.makeCarnival(renderer, p => bar(0.1 + p * 0.6)); scene.add(carnival.group); scene.background = carnival.background ?? null; scene.environment = carnival.environment ?? null; if (carnival.fog) scene.fog = carnival.fog; const kinds = Object.keys(S.COLOURS);
  jellies = Array.from({ length: 12 }, (_, i) => jel.makeJelly({ colour: kinds[i % 6], seed: i })); for (const o of jellies) scene.add(o.group); bar(0.85); blaster = bla.makeBlaster({ renderer, calm }); camera.add(blaster.group); paint = pai.makePaint({ scene, camera, renderer, calm, hit: carnival.hit }); post = pos.makePost(renderer, scene, camera); fit(); renderer.compile(scene, camera); bar(1); await new Promise(r => setTimeout(r));
  setFire(store.get('jelly-shoot')); setLevel(store.get('jelly-level')); setPlayers(store.get('jelly-players')); setTune(noTune); toMenu(); step(1 / 60); for (const o of jellies) o.group.visible = true; post.render(); for (const o of jellies) o.group.visible = false; $('load').hidden = true; try { sessionStorage.removeItem('jelly-mend'); } catch {}
  let before = performance.now(); Object.assign(window.jelly, { hands, step, start, count, finish, toMenu, setLevel, setFire, setPlayers, shoot, post, renderer, scene, camera, takes, tunes, heard, mouse, aim, paint, carnival, blaster, jellies, S, THREE });
  Object.defineProperty(window.jelly, 'state', { get: () => ({ mode, T, round, comp, input, level, fire, players, quality, ratio, wantTune, ac }) });
  renderer.setAnimationLoop(t => { fit(); const dt = Math.min(0.05, (t - before) / 1000); before = t; hands.tick(dt); if (dt > 0 && !window.jelly.frozen) { step(dt); pace(dt); post.render(); } });
  if (location.hash === '#check') hands.load().then(() => { $('note').textContent = 'Hand tracking works here.'; }, e => { $('note').textContent = 'Hand tracking failed: ' + (e.message || e); });
})().catch(e => { console.error(e); $('load').hidden = false; $('loadA').textContent = 'This browser could not start the 3D view.'; });
