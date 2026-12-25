// Treats: a big soap bubble with a chunky toy inside. rainbow = a star in all colours, slow = a sleepy snail, time = a cheerful alarm clock.
import * as THREE from 'three';

const { sin, cos, PI, abs, min, max, exp, atan2 } = Math, TAU = PI * 2, clamp = (v, a, b) => min(b, max(a, v));

/* ---------- shapes ---------- */
const surface = (nu, rows, f, closed = true) => { const p = [], ix = [], w = closed ? nu : nu + 1; for (let v = 0; v < rows; v++) for (let u = 0; u < w; u++) p.push(...f(u / nu, v / (rows - 1))); for (let v = 0; v < rows - 1; v++) for (let u = 0; u < nu; u++) { const a = v * w + u, b = v * w + (u + 1) % w; ix.push(a, b, a + w, b, b + w, a + w); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return g; };
const pillow = (rx, ry, rz, e = 2.4, nu = 28, nv = 18) => surface(nu, nv + 1, (u, v) => { const s = (a, b) => (abs(a) ** e + abs(b) ** e) ** (-1 / e), a = u * TAU, b = (v - 0.5) * PI, ca = cos(a), sa = sin(a), k = s(ca, sa), cb = cos(b), sb = sin(b), m = s(cb, sb); return [ca * k * cb * m * rx, sa * k * cb * m * ry, sb * m * rz]; }); // a rounded box or an egg
const tube = (path, radius, n = 24, nu = 12) => { // a tube with round ends along path(0..1)
  const at = path.map ? null : path, p = new THREE.Vector3(), t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(); return surface(nu, n + 9, (u, v) => { const i = v * (n + 8), end = i < 4 ? 1 - i / 4 : i > n + 4 ? (i - n - 4) / 4 : 0, k = clamp((i - 4) / n, 0, 1), r = radius(k); p.set(...at(k)); t.set(...at(min(k + 0.01, 1))).sub(a.set(...at(max(k - 0.01, 0)))).normalize(); b.set(0, 0, 1); if (abs(t.z) > 0.9) b.set(1, 0, 0); a.crossVectors(b, t).normalize(); b.crossVectors(t, a);
    const c = cos(end * PI / 2), s = sin(end * PI / 2) * (i < 4 ? -1 : 1), x = cos(u * TAU) * c * r, y = sin(u * TAU) * c * r; return [p.x + a.x * x + b.x * y + t.x * s * r, p.y + a.y * x + b.y * y + t.y * s * r, p.z + a.z * x + b.z * y + t.z * s * r]; }); };
const arc = (x, y, z, r, from, to, thick, squash = 1) => tube(k => { const a = from + (to - from) * k; return [x + cos(a) * r, y + sin(a) * r * squash, z]; }, () => thick, 14, 8);
const line = (a, b, r, r2 = r) => tube(k => a.map((v, i) => v + (b[i] - v) * k), k => r + (r2 - r) * k, 6, 12);
class Kit { // coloured pieces, joined into one
  P = []; N = []; C = []; E = []; I = [];
  add(g, colour, { at = [0, 0, 0], turn = [0, 0, 0], rainbow = 0, float = 0 } = {}) {
    const p = g.attributes.position; let v = 0; const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), mid = new THREE.Vector3(), ix = g.index.array; for (let i = 0; i < p.count; i++) mid.add(a.fromBufferAttribute(p, i)); mid.divideScalar(p.count);
    for (let i = 0; i < ix.length; i += 3) { a.fromBufferAttribute(p, ix[i]).sub(mid); b.fromBufferAttribute(p, ix[i + 1]).sub(mid); d.fromBufferAttribute(p, ix[i + 2]).sub(mid); v += a.dot(b.cross(d)); } if (v < 0) { for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } g.computeVertexNormals(); }
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn)).setPosition(...at)); const base = this.P.length / 3, c = new THREE.Color(colour); c.setRGB(c.r ** 1.4, c.g ** 1.4, c.b ** 1.4); this.P.push(...p.array); this.N.push(...g.attributes.normal.array); for (let i = 0; i < p.count; i++) { this.C.push(c.r, c.g, c.b); this.E.push(rainbow, float); } for (const i of ix) this.I.push(base + i); g.dispose(); return this;
  }
  done() { const g = new THREE.BufferGeometry(); for (const [n, a, s] of [['position', this.P, 3], ['normal', this.N, 3], ['color', this.C, 3], ['extra', this.E, 2]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); g.setIndex(this.I); return g; }
}
const INK = '#2a1838', eye = (k, x, y, z, s = 1) => k.add(pillow(0.062 * s, 0.085 * s, 0.03, 2, 18, 12), INK, { at: [x, y, z] }).add(pillow(0.021 * s, 0.024 * s, 0.012, 2, 10, 8), '#ffffff', { at: [x + 0.018 * s, y + 0.032 * s, z + 0.026] });

const TOYS = {
  rainbow() { // a puffy star with a smile
    const k = new Kit(), R = a => 0.50 * (1 + 0.30 * cos(5 * (a - PI / 2)) + 0.05 * cos(10 * (a - PI / 2)));
    k.add(surface(80, 25, (u, v) => { const a = u * TAU, b = (v - 0.5) * PI, c = cos(b) ** 0.75, r = R(a) * c; return [cos(a) * r, sin(a) * r, sin(b) * 0.25 * (1 - 0.35 * c * c * (R(a) / 0.65))]; }), '#ffffff', { rainbow: 1 });
    eye(k, -0.125, 0.06, 0.215, 1.1); eye(k, 0.125, 0.06, 0.215, 1.1); k.add(arc(0, -0.05, 0.222, 0.11, PI * 1.12, PI * 1.88, 0.024), INK); return k.done();
  },
  slow() { // seen from the side, its head to the right, a nightcap on, fast asleep
    const k = new Kit(), SKIN = '#ffc65c', CAP = '#3d7bff';
    k.add(tube(t => [-0.62 + 1.02 * t, -0.42 + 0.02 * sin(t * PI), 0], t => 0.05 + 0.105 * sin(min(t * 1.25, 1) * PI / 2), 22, 18), SKIN); // foot
    k.add(tube(t => [0.30 + 0.13 * sin(t * PI / 2), -0.40 + 0.40 * t, 0], t => 0.15 - 0.012 * t, 14, 18), SKIN).add(pillow(0.215, 0.205, 0.20, 2.1), SKIN, { at: [0.45, 0.06, 0] });
    for (const z of [0.12, -0.12]) k.add(line([0.55, 0.18, z], [0.66, 0.36, z * 1.3], 0.030, 0.024), SKIN).add(pillow(0.05, 0.05, 0.05, 2, 14, 10), '#ff8a3c', { at: [0.67, 0.385, z * 1.3] });
    k.add(arc(0.43, 0.085, 0.195, 0.055, PI * 1.1, PI * 1.9, 0.017), INK).add(arc(0.585, 0.085, 0.150, 0.045, PI * 1.1, PI * 1.9, 0.017), INK).add(arc(0.53, -0.025, 0.178, 0.045, PI * 1.15, PI * 1.85, 0.014), INK).add(pillow(0.04, 0.026, 0.014, 2, 12, 8), '#ff7d8e', { at: [0.375, 0.0, 0.185] }); // closed eyes, a smile, a cheek
    k.add(tube(t => { const a = -0.55 * PI + t * TAU * 1.9, r = 0.30 * (1 - t) ** 0.9 + 0.015; return [-0.20 + cos(a) * r, -0.02 + sin(a) * r, 0]; }, t => 0.195 * (1 - t) ** 0.62 + 0.055, 90, 18), '#c44dff'); // the shell winds inwards, and gets thicker to the sides in the middle
    for (const z of [1, -1]) k.add(tube(t => { const a = -0.45 * PI + t * TAU * 1.75, r = 0.315 * (1 - t) ** 0.9 + 0.01; return [-0.20 + cos(a) * r, -0.02 + sin(a) * r, z * (0.185 * (1 - t) ** 0.62 + 0.068)]; }, t => 0.040 * (1 - t) + 0.016, 80, 10), '#ffe14a');
    k.add(tube(t => [0.43 - 0.36 * t ** 1.3, 0.20 + 0.36 * sin(t * PI * 0.72), 0], t => 0.175 * (1 - t) ** 0.8 + 0.03, 20, 18), CAP).add(arcRing(0.44, 0.205, 0.168, 0.046), '#ffffff', { turn: [0, 0, 0.12] }).add(pillow(0.075, 0.075, 0.075, 2, 16, 12), '#ffffff', { at: [0.055, 0.46, 0] });
    [[0.62, 0.52, 0.085], [0.62, 0.52, 0.085], [0.62, 0.52, 0.085]].forEach(([x, y, s], i) => { const f = 1 + i / 3; for (const [a, b] of [[[-s, s], [s, s]], [[s, s], [-s, -s]], [[-s, -s], [s, -s]]]) k.add(line([x + a[0], y + a[1], 0], [x + b[0], y + b[1], 0], 0.034), '#4a4dff', { float: f }); });
    return k.done();
  },
  time() { // round and red, two bells, ringing with joy
    const k = new Kit(), RED = '#ff3d5e', GOLD = '#ffc21a', disc = (r, z0, z1, f) => surface(48, 9, (u, v) => { const a = u * TAU, q = [[0, z0], [r - f, z0], [r - f * 0.3, z0 + f * 0.3], [r, z0 + f], [r, (z0 + z1) / 2], [r, z1 - f], [r - f * 0.3, z1 - f * 0.3], [r - f, z1], [0, z1]][Math.round(v * 8)]; return [cos(a) * q[0], sin(a) * q[0], q[1]]; });
    k.add(disc(0.47, -0.17, 0.17, 0.07), RED).add(new THREE.TorusGeometry(0.415, 0.062, 14, 48), RED, { at: [0, 0, 0.16] }).add(disc(0.385, 0.05, 0.185, 0.01), '#fffaf0');
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, b = i % 3 === 0; k.add(pillow(b ? 0.026 : 0.017, b ? 0.045 : 0.017, 0.012, 2.4, 10, 8), b ? RED : '#8a7f9c', { at: [sin(a) * 0.315, cos(a) * 0.315, 0.19], turn: [0, 0, -a] }); }
    k.add(line([0, 0.075, 0.215], [0.185, 0.235, 0.215], 0.026, 0.02), INK).add(line([0, 0.075, 0.215], [-0.125, 0.185, 0.215], 0.030, 0.025), INK).add(pillow(0.048, 0.048, 0.035, 2, 16, 10), GOLD, { at: [0, 0.075, 0.225] });
    eye(k, -0.155, -0.03, 0.19, 0.95); eye(k, 0.155, -0.03, 0.19, 0.95); k.add(arc(0, -0.085, 0.2, 0.125, PI * 1.1, PI * 1.9, 0.026), INK);
    for (const s of [-1, 1]) { k.add(surface(28, 12, (u, v) => { const b = v * PI / 2 * 1.02, r = 0.205 * sin(b) ** 0.9, a = u * TAU; return [cos(a) * r, 0.165 * cos(b) , sin(a) * r]; }), GOLD, { at: [s * 0.30, 0.44, 0], turn: [0, 0, -s * 0.55] }).add(pillow(0.036, 0.036, 0.036, 2, 12, 8), RED, { at: [s * 0.39, 0.60, 0] }).add(line([s * 0.24, -0.38, 0], [s * 0.36, -0.60, 0], 0.052, 0.062), GOLD); }
    k.add(tube(t => { const a = PI * (1 - t); return [cos(a) * 0.12, 0.50 + sin(a) * 0.17, 0]; }, () => 0.026, 18, 10), '#ffffff').add(line([0, 0.44, 0], [0, 0.56, 0], 0.022), '#ffffff').add(pillow(0.058, 0.045, 0.045, 2.2, 14, 10), RED, { at: [0, 0.57, 0] }); return k.done();
  }
};
function arcRing(x, y, r, thick) { const g = new THREE.TorusGeometry(r, thick, 12, 32); g.rotateX(PI / 2); g.translate(x, y, 0); return g; }

/* ---------- looks ---------- */
const HUES = `vec3 hue(float h){const vec3 K[6]=vec3[6](${['#ff4d9d', '#ff8420', '#ffd21a', '#58d532', '#29b6ff', '#a55bff'].map(c => { const v = new THREE.Color(c); return `vec3(${[v.r, v.g, v.b].map(x => (x ** 1.35).toFixed(4))})`; })});h=fract(h)*6.;int i=int(h)%6;return mix(K[i],K[(i+1)%6],smoothstep(.3,.7,fract(h)));}\n`;
const TOY = `{vec3 eye=normalize(vViewPosition);float rim=pow(1.-max(dot(eye,normal),0.),3.);totalEmissiveRadiance+=diffuseColor.rgb*(.12+.35*rim)+vec3(1.,.98,.95)*(smoothstep(.945,.975,dot(normal,vec3(-.40,.58,.71)))*.9+rim*.14);}`;
const SKIN_V = 'uniform float uTime,uCalm;varying vec3 vP,vN,vE;void main(){vec3 p=position;float w=uCalm*(.022*sin(p.y*3.1+uTime*2.1)+.018*sin(p.x*3.7-uTime*1.7)+.014*sin(p.z*4.1+uTime*2.6));p*=1.+w;vP=position;vN=normalMatrix*position;vec4 c=modelViewMatrix*vec4(p,1.);vE=c.xyz;gl_Position=projectionMatrix*c;}';
// a soap skin: bands of colour that flow and grow stronger towards the edge, two windows, and a pale haze behind the toy that lifts it off the scenery
const SKIN_F = `${HUES}uniform float uTime;varying vec3 vP,vN,vE;void main(){vec3 n=normalize(vN),e=normalize(-vE);float d=dot(n,e),f=1.-abs(d);vec3 c;float a,cover;
  float flow=f*1.1+.16*sin(vP.y*3.+uTime*.55+sin(vP.x*2.6+uTime*.4)*1.4)+.10*sin(vP.x*4.-vP.z*3.-uTime*.5);vec3 film=mix(hue(flow+uTime*.05),vec3(1.),.06);
  if(!gl_FrontFacing){a=.20+.22*f;c=mix(vec3(.80,.92,1.),film,.30+.5*f)*.9;cover=.85;}
  else{float edge=smoothstep(.45,1.,f);vec2 w=vec2(n.x+.42,n.y-.50),m=mat2(.77,-.64,.64,.77)*w;float win=smoothstep(.02,-.02,length(m*vec2(1.,2.3))-.24),low=smoothstep(.02,-.02,length((mat2(.77,-.64,.64,.77)*(n.xy-vec2(.47,-.55)))*vec2(1.,2.6))-.13),dot2=smoothstep(.015,-.015,length(n.xy-vec2(-.66,.16))-.045);
    a=.02+.66*edge*edge+.16*f*f;c=film*(1.+.35*edge)+.35*smoothstep(.93,.99,f);float l=min(win*.8+low*.5+dot2*.7,1.);c=mix(c,vec3(1.35),l);a=max(a,l*.82);cover=mix(.6,1.,l);
    for(float i=0.;i<4.;i++){float t=uTime*.45+i*.25,b=floor(t)*1.7+i*2.4,k=fract(t);vec2 o=vec2(cos(b),sin(b))*(.55+.25*fract(b*3.7)),g=abs(n.xy-o);float s=sin(k*3.1416),z=s*s*smoothstep(.17*s+.001,0.,g.x+g.y+18.*g.x*g.y);c=mix(c,vec3(1.8,1.7,1.4),z);a=max(a,z);} // glints that come and go
  }
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor=vec4(gl_FragColor.rgb*a,a*cover);}`;

const shapes = {}; let ballShape = null;
export function makeTreat({ calm = false } = {}) {
  const group = new THREE.Group(), sway = new THREE.Group(), uTime = { value: Math.random() * 20 }; group.name = 'treat'; group.add(sway);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3 }); material.customProgramCacheKey = () => 'treat toy';
  material.onBeforeCompile = s => { s.uniforms.uTime = uTime; // the letters z rise one after another out of the sleeper
    s.vertexShader = 'attribute vec2 extra;uniform float uTime;varying float vRain,vBand;\n' + s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed=position;vRain=extra.x;vBand=position.y*.80+position.x*.38;
      if(extra.y>.5){float k=fract(uTime*.26+extra.y),z=smoothstep(0.,.25,k)*(1.-smoothstep(.75,1.,k))*(.55+.75*k);transformed=vec3(.62,.52,0.)+(transformed-vec3(.62,.52,0.))*z+vec3(-.02-.42*k+.05*sin(k*9.),-.10+.42*k,.05);}`);
    s.fragmentShader = HUES + 'uniform float uTime;varying float vRain,vBand;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nif(vRain>.5)diffuseColor.rgb=hue(.62-vBand+uTime*.10);').replace('#include <emissivemap_fragment>', TOY); };
  const toy = new THREE.Mesh(undefined, material), skin = new THREE.Mesh(ballShape ??= surface(48, 31, (u, v) => { const a = u * TAU, b = (v - 0.5) * PI; return [cos(a) * cos(b), sin(b), -sin(a) * cos(b)]; }), new THREE.ShaderMaterial({ uniforms: { uTime, uCalm: { value: calm ? 0 : 1 } }, vertexShader: SKIN_V, fragmentShader: SKIN_F, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
  toy.name = 'toy'; skin.name = 'skin'; skin.renderOrder = 4; sway.add(toy, skin); let kind = ''; const eyeAt = new THREE.Vector3();
  const set = name => { if (!TOYS[name] || name === kind) return; kind = name; toy.geometry = shapes[name] ??= TOYS[name](); toy.scale.setScalar({ rainbow: 1.32, slow: 1.12, time: 1.16 }[name]); };
  set('rainbow');
  function update(dt, T, camera) {
    uTime.value += dt; const t = uTime.value, k = calm ? 0.35 : 1; eyeAt.setFromMatrixPosition(camera.matrixWorld); group.worldToLocal(eyeAt); // turned to the player, looking a little to both sides
    sway.position.set(sin(t * 0.7) * 0.05 * k, sin(t * 1.5) * 0.09 * k, 0); toy.rotation.set(sin(t * 1.1) * 0.10 * k, atan2(eyeAt.x, eyeAt.z) + sin(t * 1.25) * 0.5 * k, 0); toy.position.set(kind === 'slow' ? -0.03 : 0, (kind === 'slow' ? 0.02 : -0.02) + sin(t * 1.5 - 0.7) * 0.03 * k, 0);
    if (kind === 'time') { const ring = calm ? 0 : exp(-((t % 2.4) * 2.2)) * sin(t * 38); toy.rotation.z = ring * 0.10; } else toy.rotation.z = sin(t * (kind === 'slow' ? 0.8 : 1.6)) * (kind === 'slow' ? 0.06 : 0.14) * k;
  }
  return { group, set, update, get kind() { return kind; } };
}
