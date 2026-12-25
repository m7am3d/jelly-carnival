// The toy paint blaster in the player's hand: chunky plastic, a see-through tank of sloshing paint, a soft springy kick. Lives in the camera's space (-z ahead).
import * as THREE from 'three';

const { sin, cos, PI, min, max, abs, random, exp, hypot, sqrt, sign, tan, atan2, asin } = Math, TAU = PI * 2;
const rand = (a, b) => a + random() * (b - a), clamp = (v, a, b) => min(b, max(a, v)), mix = (a, b, k) => a + (b - a) * k, smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const WHITE = '#f6f3ee', TRIMS = { sun: ['#ff7a12', '#12b5bd'], violet: ['#7d2cff', '#8fe010'] }, NOSE = -0.285, TIP = NOSE - 0.11, TANK = [0, 0.112, 0.022], TANK_R = [0.060, 0.056, 0.104];

/* ---------- the light of the place (the same for every blaster) ---------- */
const uSky = { value: new THREE.Color(1, 1, 1) }, uWin = { value: new THREE.Vector2(0.10, 0.34) }, FULL = 4.1, SUNNY = '#ffe3b4'; // what the plastic mirrors; the last two are the carnival's sun, for which everything here is tuned
export function setLight({ dir, colour, strength } = {}) {
  if (dir) { const [x, y, z] = dir.isVector3 ? dir.toArray() : dir, l = hypot(x, y, z) || 1; uWin.value.set(x / l * 0.45, z / l * 1.15).divideScalar(1.15 + y / l); }
  const c = new THREE.Color(colour ?? SUNNY), w = new THREE.Color(SUNNY); c.setRGB(c.r / w.r, c.g / w.g, c.b / w.b); const m = max(c.r, c.g, c.b, 1e-3), k = clamp(0.45 + 0.55 * (strength ?? FULL) / FULL, 0.45, 1.15); uSky.value.setRGB(...[c.r, c.g, c.b].map(v => (0.45 + 0.55 * v / m) * k));
}
const HUES = `vec3 hue(float h){const vec3 K[6]=vec3[6](${['#ff4d9d', '#ff8420', '#ffd21a', '#58d532', '#29b6ff', '#a55bff'].map(c => { const v = new THREE.Color(c); return `vec3(${[v.r, v.g, v.b].map(x => (x ** 1.35).toFixed(4))})`; })});h=fract(h)*6.;int i=int(h)%6;return mix(K[i],K[(i+1)%6],smoothstep(.25,.75,fract(h)));}\n`;

/* ---------- building ---------- */
function rounded(points, f) { // a line of [z, r] with its corners turned into small arcs of size f (or a third value per point)
  const out = [], n = points.length;
  points.forEach((p, i) => { if (!i || i === n - 1) { out.push([p[0], p[1]]); return; } const a = points[i - 1], b = points[i + 1], la = hypot(a[0] - p[0], a[1] - p[1]), lb = hypot(b[0] - p[0], b[1] - p[1]), r = min(p[2] ?? f, la * 0.48, lb * 0.48);
    for (let k = 0; k <= 5; k++) { const t = k / 5, A = [p[0] + (a[0] - p[0]) / la * r, p[1] + (a[1] - p[1]) / la * r], B = [p[0] + (b[0] - p[0]) / lb * r, p[1] + (b[1] - p[1]) / lb * r]; out.push([0, 1].map(j => (1 - t) ** 2 * A[j] + 2 * t * (1 - t) * p[j] + t * t * B[j])); } });
  return out;
}
const surface = (nu, rows, f) => { const p = [], ix = []; for (let v = 0; v < rows; v++) for (let u = 0; u < nu; u++) p.push(...f(u / nu * TAU, v)); for (let v = 0; v < rows - 1; v++) for (let u = 0; u < nu; u++) { const a = v * nu + u, b = v * nu + (u + 1) % nu; ix.push(a, b, a + nu, b, b + nu, a + nu); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return g; };
function faceOut(g, inside) { // turn the triangles round if they look inwards
  const p = g.attributes.position.array, ix = g.index.array; g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(); let v = 0;
  for (let i = 0; i < ix.length; i += 3) { a.fromArray(p, ix[i] * 3).sub(c); b.fromArray(p, ix[i + 1] * 3).sub(c); d.fromArray(p, ix[i + 2] * 3).sub(c); v += a.dot(b.cross(d)); }
  if ((v < 0) !== !!inside) for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } g.computeVertexNormals();
}
const lathe = (points, f = 0.008, nu = 48) => { const q = rounded(points, f); return surface(nu, q.length, (a, v) => [cos(a) * q[v][1], sin(a) * q[v][1], q[v][0]]); }; // around z, front to back
const superPoint = (a, rx, ry, e) => { const c = cos(a), s = sin(a), k = (abs(c) ** e + abs(s) ** e) ** (-1 / e); return [c * k * rx, s * k * ry]; };
function pillow(rx, ry, rz, e = 3, nu = 40, nv = 22) { return surface(nu, nv + 1, (a, v) => { const b = -PI / 2 + v / nv * PI, cz = sin(b), cr = cos(b), k = (abs(cz) ** e + abs(cr) ** e) ** (-1 / e), [x, y] = superPoint(a, rx, ry, e); return [x * cr * k, y * cr * k, cz * k * rz]; }); } // a rounded box
function loft(sections, e = 2.6, nu = 40) { // sections [z, x, y, rx, ry], smoothly joined
  const curve = k => { const n = sections.length, i = min(Math.floor(k), n - 2), t = k - i, g = j => sections[clamp(j, 0, n - 1)], a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2); return b.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)); };
  const rows = (sections.length - 1) * 6 + 1; return surface(nu, rows, (a, v) => { const [z, x, y, rx, ry] = curve(v / 6), p = superPoint(a, max(rx, 0), max(ry, 0), e); return [x + p[0], y + p[1], z]; });
}

const GLOSS = `{ // plastic: soft windows of light and a bright rim
  vec3 eye=normalize(vViewPosition);float rim=pow(1.-max(dot(eye,normal),0.),3.);vec3 r=(vec4(reflect(-eye,normal),0.)*viewMatrix).xyz;
  vec2 w=r.xz/(1.15+r.y)-uWin;float box=smoothstep(.24,.12,max(abs(w.x)*.8,abs(w.y)*1.35));float up=normal.y*.5+.5;
  totalEmissiveRadiance+=diffuseColor.rgb*(.10+.10*up+rim*.25)+uSky*vec3(1.,.98,.95)*(box*mix(.55,1.5,vWet)+rim*.16);if(uRain*vNose>0.)totalEmissiveRadiance+=diffuseColor.rgb*uRain*(.18+.5*rim);}`;
const TONE = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

function buildShell(trim) {
  const [ORANGE, TEAL] = TRIMS[trim] ?? TRIMS.sun; // named after the first blaster's colours
  const parts = [], add = (g, colour, move, wet = 0, nose = 0) => { faceOut(g, wet); if (move) g.applyMatrix4(move); parts.push({ g, c: new THREE.Color(colour), wet, nose }); };
  const M = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
  add(lathe([[-0.338, 0.030], [-0.348, 0.060], [-0.392, 0.069, 0.016], [-0.404, 0.052, 0.010], [-0.400, 0.037, 0.006], [-0.360, 0.031]], 0.012, 56), ORANGE, null, 0, 1); // the lip
  add(lathe([[-0.401, 0.0372], [-0.392, 0.0355], [-0.370, 0.030, 0.012], [-0.366, 0.0001]], 0.006, 40), '#ffffff', null, 1, 1); // wet paint inside
  add(lathe([[-0.285, 0.040], [-0.292, 0.056], [-0.342, 0.058], [-0.350, 0.040]].reverse(), 0.012, 56), TEAL, null, 0, 1);
  add(lathe([[-0.302, 0.044], [-0.294, 0.050], [-0.225, 0.048], [-0.125, 0.062], [-0.085, 0.063]], 0.03, 56), WHITE);
  add(lathe([[-0.128, 0.050], [-0.124, 0.071], [-0.088, 0.074], [-0.080, 0.05]], 0.010, 56), TEAL);
  add(loft([[-0.105, 0, -0.004, 0.050, 0.052], [-0.090, 0, -0.006, 0.064, 0.066], [-0.02, 0, -0.012, 0.067, 0.074], [0.06, 0, -0.012, 0.067, 0.074], [0.125, 0, -0.006, 0.062, 0.066], [0.14, 0, -0.004, 0.05, 0.052]], 2.5, 56), WHITE); // body
  add(pillow(0.058, 0.026, 0.112, 3.2, 48, 26), ORANGE, M(0, 0.064, 0.022)); // the tank sits in this
  add(pillow(0.029, 0.013, 0.041, 2.7, 40, 22), TEAL, M(0, 0.147, 0.088, 0.68, 0, 0)); // filler cap
  add(lathe([[0.116, 0.05], [0.120, 0.074], [0.160, 0.076], [0.166, 0.05]], 0.014, 56), ORANGE);
  add(lathe([[0.155, 0.05], [0.162, 0.062], [0.30, 0.070], [0.40, 0.066, 0.05], [0.42, 0.0001]], 0.02, 56), WHITE);
  { const g = loft([[-0.09, 0, 0, 0.012, 0.014], [-0.086, 0, 0, 0.030, 0.040], [0, 0, 0, 0.034, 0.044], [0.10, 0, 0.004, 0.036, 0.047], [0.20, 0, 0.012, 0.040, 0.054], [0.214, 0, 0.012, 0.030, 0.040], [0.218, 0, 0.012, 0.001, 0.001]], 2.7, 36); add(g, TEAL, M(0, -0.10, 0.085, PI / 2 - 0.28, 0, 0)); } // handle
  { const t = new THREE.TorusGeometry(0.036, 0.010, 12, 40); add(t, ORANGE, M(0, -0.088, 0.004, 0, PI / 2, 0)); add(pillow(0.009, 0.022, 0.011, 2.6, 20, 12), WHITE, M(0, -0.092, 0.012, 0.3, 0, 0)); } // trigger ring
  for (const s of [-1, 1]) { add(pillow(0.014, 0.036, 0.040, 3.4, 36, 20), TEAL, M(s * 0.063, -0.012, 0.012)); add(lathe([[-0.02, 0.0001], [-0.012, 0.0215], [0.012, 0.0235], [0.014, 0.01]], 0.007, 8 * 5), ORANGE, M(s * 0.078, -0.012, 0.012, 0, s < 0 ? PI / 2 : -PI / 2, 0)); }
  for (const s of [-1, 1]) add(pillow(0.006, 0.010, 0.050, 2.6, 16, 12), ORANGE, M(s * 0.068, -0.012, 0.255)); // stripes on the stock
  // soft contact shadows: how close the other parts are, along the normal
  const caps = [[0, 0, -0.39, 0, 0, -0.36, 0.066], [0, 0, -0.34, 0, 0, -0.295, 0.057], [0, 0, -0.29, 0, 0, -0.18, 0.049], [0, -0.004, -0.09, 0, -0.008, 0.12, 0.066], [0, 0, -0.112, 0, 0, -0.098, 0.066], [0, 0.066, -0.05, 0, 0.066, 0.09, 0.027], [-0.034, 0.066, -0.06, -0.034, 0.066, 0.1, 0.022], [0.034, 0.066, -0.06, 0.034, 0.066, 0.1, 0.022], [0, 0.112, -0.03, 0, 0.112, 0.075, 0.056], [0, 0, 0.13, 0, 0, 0.155, 0.074], [0, 0, 0.17, 0, 0, 0.38, 0.066], [0, -0.05, 0.075, 0, -0.27, 0.14, 0.036], [-0.058, -0.03, -0.005, -0.058, 0.006, 0.03, 0.018], [0.058, -0.03, -0.005, 0.058, 0.006, 0.03, 0.018]];
  const near = (x, y, z) => { let d = 1; for (const [ax, ay, az, bx, by, bz, r] of caps) { const ux = bx - ax, uy = by - ay, uz = bz - az, t = clamp(((x - ax) * ux + (y - ay) * uy + (z - az) * uz) / (ux * ux + uy * uy + uz * uz), 0, 1); d = min(d, hypot(x - ax - ux * t, y - ay - uy * t, z - az - uz * t) - r); } return d; };
  const P = [], N = [], C = [], E = [], I = [];
  for (const { g, c, wet, nose } of parts) {
    const p = g.attributes.position, n = g.attributes.normal, base = P.length / 3;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i); let o = 0; if (!wet) for (const d of [0.008, 0.018, 0.034]) o += max(0, d - max(near(x + nx * d, y + ny * d, z + nz * d), 0)) / d / 3;
      const k = 1 - 0.62 * min(1, o * 1.25); P.push(x, y, z); N.push(nx, ny, nz); C.push(c.r * mix(k, 1, 0.25 * (1 - k)), c.g * k, c.b * k); E.push(wet, nose); }
    for (const i of g.index.array) I.push(base + i); g.dispose();
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('extra', new THREE.Float32BufferAttribute(E, 2)); g.setIndex(I); return g;
}

const TANK_V = 'uniform float uFat;varying vec3 vP,vN,vE;void main(){vec3 p=position*uFat;vP=p;vN=normalMatrix*normal;vec4 c=modelViewMatrix*vec4(p,1.);vE=c.xyz;gl_Position=projectionMatrix*c;}';
// the paint in the tank: cut off at a plane that tilts and ripples; what is seen of the far wall below the plane is the surface seen from above
const LIQUID_F = `${HUES}uniform highp mat4 projectionMatrix,modelViewMatrix;uniform vec3 uPaint,uUp,uEye,uSky;uniform float uRain,uLevel,uTime,uWave;varying vec3 vP,vN,vE;
float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float top(vec3 p){return dot(p,uUp)-uLevel-uWave*(sin(p.z*70.-uTime*17.)*.55+sin(p.x*95.+uTime*21.)*.45)*.007-.0009*sin(p.z*60.+uTime*2.6);}
vec3 pal(vec3 p){return uRain<.01?uPaint:mix(uPaint,hue(p.z*5.5+.13*sin(p.y*46.+uTime*1.5+p.z*20.)+.12*sin(p.x*52.-uTime*1.9)-uTime*.16),uRain);}
void main(){vec3 P=pal(vP);gl_FragDepth=gl_FragCoord.z;vec3 n=normalize(vN),e=normalize(-vE),c=P*1.08;float d=top(vP);if(d>0.)discard;
  if(gl_FrontFacing){float dep=clamp(-d/.075,0.,1.),face=max(dot(n,e),0.);c*=mix(1.12,.84,dep)*(.72+.38*face);c+=P*P*.35*pow(1.-face,2.);
    float line=smoothstep(.0055,.001,-d);c=mix(c,mix(P,vec3(1.),.45)*1.25,line*.75);
    for(int L=0;L<2;L++){float s=L==0?62.:104.;vec2 u=vec2(vP.z+vP.x*.35,vP.y-uTime*(L==0?.0125:.019))*s,g=floor(u),f=fract(u)-.5;float h=hs(g+float(L)*7.);if(h>.74){vec2 o=(vec2(hs(g+3.),hs(g+5.))-.5)*.42;o.x+=.05*sin(uTime*3.+h*40.);float r=length(f-o),R=.10+.19*hs(g+9.);
      float keep=smoothstep(.003,.010,-d);c=mix(c,mix(P,vec3(1.),.22)*1.12,(smoothstep(R,R*.86,r)*.38+smoothstep(R*.24,.0,abs(r-R*.84))*.4)*keep);c+=vec3(.55)*smoothstep(R*.34,R*.12,length(f-o-vec2(R*.34,R*.36)))*keep;}}
    c+=vec3(1.,.98,.9)*.25*smoothstep(.90,.99,dot(n,normalize(vec3(-.35,.35,.85))));
  }else{vec3 ray=normalize(vP-uEye);float w=1./max(-dot(ray,uUp),.05);vec3 s=vP+ray*(dot(vP,uUp)-uLevel)*w;s+=ray*top(s)*w;P=pal(s);vec3 m=pow(abs(s)/vec3(${TANK_R.map(r => (r * 0.95).toFixed(5))}),vec3(2.5));if(m.x+m.y+m.z<1.02){vec4 z=projectionMatrix*modelViewMatrix*vec4(s,1.);gl_FragDepth=z.z/z.w*.5+.5;}float r=sin(s.z*70.-uTime*17.)*uWave+.25*sin(s.z*60.+uTime*2.6),x=sin(s.x*95.+uTime*21.)*uWave;
    c=mix(P,vec3(1.),.16)*(1.02+.16*r+.1*x);c+=vec3(1.)*smoothstep(.55,1.,sin(s.z*40.+s.x*18.+r*1.5))*.10;c*=1.-.25*smoothstep(.012,0.,-d);}
  c=max(mix(vec3(dot(c,vec3(.3,.6,.1))),c,1.2),0.)*mix(vec3(1.),uSky,.6);gl_FragColor=vec4(c,1.);${TONE}}`;
const GLASS_F = `uniform vec3 uSky;varying vec3 vP,vN,vE;void main(){vec3 n=normalize(vN),e=normalize(-vE);float f=pow(1.-max(dot(n,e),0.),2.6);vec3 r=reflect(-e,n);
  float win=smoothstep(.30,.16,max(abs(r.x+.30)*1.15,abs(r.y-.62)*2.2)),win2=smoothstep(.12,.05,max(abs(r.x-.18),abs(r.y-.66)*1.8)),low=smoothstep(.10,.0,abs(r.y+.55))*smoothstep(.75,.2,abs(r.x));
  float a=clamp(f*.46+win*.62+win2*.5+low*.14+.045,0.,.92);vec3 c=mix(vec3(.80,.93,1.),vec3(1.12),clamp(win+win2,0.,1.))*uSky;gl_FragColor=vec4(c,1.);${TONE}gl_FragColor=vec4(gl_FragColor.rgb*a,a);}`;
const PUFF_V = `uniform float uTime;attribute vec4 i0,i1,i2;varying vec2 q;varying vec3 vM;varying float vHue;void main(){vHue=i2.w;float t=uTime-i0.w,k=t/i1.w;if(t<0.||k>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
  bool fog=i2.y>.5;float d=fog?7.:2.5,u=(1.-exp(-d*t))/d;vec3 p=i0.xyz+i1.xyz*u;if(!fog)p.y-=2.2*t*t;vec4 c=modelViewMatrix*vec4(p,1.);float s=fog?i2.x*(.4+1.3*sqrt(k)):i2.x*(1.-k*k);q=position.xy*2.;c.xy+=q*s;vM=vec3(k,i2.y,i2.z);gl_Position=projectionMatrix*c;}`;
const PUFF_F = `${HUES}uniform vec3 uPaint,uSky;varying vec2 q;varying vec3 vM;varying float vHue;void main(){vec3 P=vHue>0.?hue(vHue):uPaint;float r=dot(q,q);if(r>1.)discard;vec3 c;float a;
  if(vM.y>.5){a=pow(1.-r,1.7)*(1.-vM.x)*(1.-vM.x)*.42*(.8+.2*sin(q.x*5.+vM.z*30.)*sin(q.y*5.));c=mix(P,vec3(1.),.3)*(1.05+.2*q.y);}
  else{vec3 n=vec3(q,sqrt(1.-r));a=smoothstep(1.,.8,r);c=P*(.62+.5*max(dot(n,normalize(vec3(.4,.8,.5))),0.))+smoothstep(.93,.97,dot(n,normalize(vec3(.3,.6,.75))));}
  gl_FragColor=vec4(c*mix(vec3(1.),uSky,.6),1.);${TONE}gl_FragColor=vec4(gl_FragColor.rgb*a,a);}`;

const HALO_V = 'varying vec2 q;uniform float uSize;void main(){q=position.xy*2.;vec4 c=modelViewMatrix*vec4(0.,0.,0.,1.);c.xy+=q*uSize;gl_Position=projectionMatrix*c;}';
const HALO_F = `${HUES}varying vec2 q;uniform float uRain,uTime;void main(){float r=length(q),x=max(1.-r,0.),a=x*sqrt(x)*uRain;vec3 c=hue(atan(q.y,q.x)/6.2832+uTime*.22);gl_FragColor=vec4(c*1.3+.25*x,1.);${TONE}gl_FragColor=vec4(gl_FragColor.rgb*a,0.);}`; // light around the nose while the rainbow lasts

/* ---------- the blaster ---------- */
// Its highest points, and how far below the horizon of the view they have to stay (metres down per metre ahead), so that no jelly is ever hidden behind it
const TOPS = [[0, 0.07, -0.395], [0.05, 0.05, -0.395], [-0.05, 0.05, -0.395], [0.069, 0, -0.385], [-0.069, 0, -0.385], [0, 0.072, -0.355], [0, 0.074, -0.10], [0, 0.166, -0.05], [0, 0.169, 0.02], [0.045, 0.155, -0.04], [-0.045, 0.155, -0.04], [0.045, 0.155, 0.08], [-0.045, 0.155, 0.08], [0, 0.172, 0.07], [0.025, 0.170, 0.09], [-0.025, 0.170, 0.09], [0, 0.160, 0.125], [0, 0.077, 0.14], [0, 0.072, 0.35], [0.07, 0, 0.35], [-0.07, 0, 0.35]].map(p => new THREE.Vector3(...p)), SIGHT = 0.150;

export function makeBlaster({ renderer, calm = false, side = 'right', trim = 'sun' } = {}) {
  const hand = side === 'left' ? -1 : 1;
  const group = new THREE.Group(), gun = new THREE.Group(); group.name = 'blaster'; gun.rotation.order = 'YXZ'; gun.scale.setScalar(0.74); group.add(gun);
  const uPaint = { value: new THREE.Color(1, 0.47, 0.004) }, uNose = { value: new THREE.Vector2(1, 1) }, uTime = { value: 0 }, uRain = { value: 0 }, wish = uPaint.value.clone();
  const shellMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34 }); shellMaterial.customProgramCacheKey = () => 'toy blaster';
  shellMaterial.onBeforeCompile = s => { Object.assign(s.uniforms, { uPaint, uNose, uTime, uRain, uSky, uWin });
    s.vertexShader = 'attribute vec2 extra;uniform vec2 uNose;varying float vWet,vNose,vAng;\n' + s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed=position;vWet=extra.x;vNose=extra.y;vAng=position.z*2.5+.12*sin(atan(position.y,position.x)*2.);if(extra.y>.5){transformed.xy*=uNose.x;transformed.z=-.285+(transformed.z+.285)*uNose.y;}');
    s.fragmentShader = HUES + 'uniform vec3 uPaint,uSky;uniform vec2 uWin;uniform float uRain,uTime;varying float vWet,vNose,vAng;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,uPaint,vWet);if(uRain*vNose>0.)diffuseColor.rgb=mix(diffuseColor.rgb,hue(vAng+uTime*mix(.22,.5,vWet)),uRain*.9);').replace('#include <emissivemap_fragment>', GLOSS); };
  const shell = new THREE.Mesh(buildShell(trim), shellMaterial);
  const tankShape = pillow(...TANK_R, 2.5, 48, 32), glue = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, transparent: true, depthWrite: false };
  const U = { uPaint, uTime, uRain, uSky, uUp: { value: new THREE.Vector3(0, 1, 0) }, uEye: { value: new THREE.Vector3() }, uLevel: { value: 0 }, uWave: { value: 0 }, uFat: { value: 0.95 } };
  const liquid = new THREE.Mesh(tankShape, new THREE.ShaderMaterial({ uniforms: U, vertexShader: TANK_V, fragmentShader: LIQUID_F, side: THREE.DoubleSide })), glass = new THREE.Mesh(tankShape, new THREE.ShaderMaterial({ uniforms: { uFat: { value: 1 }, uSky }, vertexShader: TANK_V, fragmentShader: GLASS_F, ...glue }));
  liquid.position.set(...TANK); glass.position.set(...TANK); glass.renderOrder = 20; gun.add(shell, liquid, glass);

  const COUNT = 48, FL = 12, data = new Float32Array(COUNT * FL).fill(-1e3), buffer = new THREE.InstancedInterleavedBuffer(data, FL).setUsage(THREE.DynamicDrawUsage), pg = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1);
  pg.index = quad.index; pg.setAttribute('position', quad.attributes.position); for (let i = 0; i < 3; i++) pg.setAttribute('i' + i, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)); pg.instanceCount = COUNT;
  const puff = new THREE.Mesh(pg, new THREE.ShaderMaterial({ uniforms: { uPaint, uTime, uSky }, vertexShader: PUFF_V, fragmentShader: PUFF_F, ...glue })); puff.renderOrder = 21; puff.visible = false; group.add(puff); let nextPuff = 0, puffUntil = 0;
  const uSize = { value: 0.13 }, halo = new THREE.Mesh(quad, new THREE.ShaderMaterial({ uniforms: { uRain, uTime, uSize }, vertexShader: HALO_V, fragmentShader: HALO_F, ...glue })); halo.position.z = TIP; halo.renderOrder = 19; halo.visible = false; gun.add(halo);
  for (const m of [shell, liquid, glass, puff, halo]) m.frustumCulled = false;

  let now = 0, yaw = 0, pitch = 0, yawV = 0, pitchV = 0, kick = 0, kickV = 0, nose = 0, noseV = 0, tiltX = 0, tiltXV = 0, tiltZ = 0, tiltZV = 0, wave = 0, full = 1, fullTo = 1, gulp = 0, dip = 0, first = true, rain = 0;
  const dir = new THREE.Vector3(0, 0, -1), at = new THREE.Vector3(), D = new THREE.Vector3(), Q = new THREE.Quaternion(), tip = new THREE.Vector3(), up = U.uUp.value;

  function place(dt, camera) {
    const v = tan(camera.fov * PI / 360), h = v * camera.aspect; // the same place in the picture for every shape of window
const px = hand * dir.x / max(-dir.z, 0.2), py = dir.y / max(-dir.z, 0.2); dip += (smooth(0.12, 0.42, px) * smooth(-0.06, -0.26, py) - dip) * (1 - exp(-dt * 7)); // out of the way when the player aims at its corner
    at.set(hand * (0.285 * min(h / 0.829, 1.25) + 0.02 * dip), -0.202 - (v - 0.466) * 0.32 - 0.07 * dip, -0.48); D.copy(dir).multiplyScalar(12).sub(at).normalize();
    const y = atan2(-D.x, -D.z), p = asin(clamp(D.y, -1, 1)), w = 17; if (first) { yaw = y; pitch = p; first = false; }
    for (let left = min(dt, 0.1); left > 1e-6; left -= 1 / 120) { const s = min(left, 1 / 120); // springs
      yawV += ((y - yaw) * w * w - yawV * 2 * w * 0.9) * s; yaw += yawV * s; pitchV += ((p - pitch) * w * w - pitchV * 2 * w * 0.9) * s; pitch += pitchV * s;
      kickV += (-kick * 420 - kickV * 24) * s; kick += kickV * s; noseV += (-nose * 900 - noseV * 22) * s; nose += noseV * s;
      const ax = clamp(yawV * 0.10, -0.5, 0.5), az = clamp(pitchV * 0.12 - kickV * 0.10, -0.6, 0.6); tiltXV += ((ax - tiltX) * 130 - tiltXV * 3.4) * s; tiltX += tiltXV * s; tiltZV += ((az - tiltZ) * 110 - tiltZV * 3.2) * s; tiltZ += tiltZV * s; }
    wave = min(1.4, wave * exp(-dt * 2.6) + (abs(yawV) + abs(pitchV)) * dt * 0.8);
    const bob = calm ? 0 : 1; gun.position.set(at.x + sin(now * 0.9) * 0.0016 * bob - yawV * 0.0035, at.y + sin(now * 1.7) * 0.0022 * bob - pitchV * 0.003, at.z); gun.rotation.set(pitch + kick * 0.9, yaw, clamp(yawV * 0.035, -0.16, 0.16) + kick * 0.25 * hand);
    gun.translateZ(kick); uNose.value.set(1 + nose * 0.55, 1 - nose); gun.updateMatrix();
    let low = 0; for (const q of TOPS) { tip.copy(q).applyMatrix4(gun.matrix); low = min(low, SIGHT * tip.z - tip.y); } gun.position.y += low; gun.updateMatrix(); // never higher in the picture than the feet of the jellies
  }
  function update(dt, time, camera) {
    now += dt; uTime.value = now; place(dt, camera); const k = 1 - exp(-dt * 7); uPaint.value.lerp(wish, k); uRain.value += (rain - uRain.value) * k; if (!rain && uRain.value < 0.01) uRain.value = 0; halo.visible = uRain.value > 0; uSize.value = 0.115 + (calm ? 0 : 0.012 * sin(now * 4)); full += (fullTo - full) * (1 - exp(-dt * 5)); gulp *= exp(-dt * 7);
    gun.updateWorldMatrix(true, true); Q.setFromRotationMatrix(gun.matrixWorld).invert(); up.set(0, 1, 0).applyQuaternion(Q); up.x += tiltX * 0.9; up.z += tiltZ; up.normalize();
    U.uLevel.value = mix(-0.047, 0.027, clamp(full, 0, 1)) - gulp * 0.009; U.uWave.value = wave; camera.getWorldPosition(U.uEye.value); liquid.worldToLocal(U.uEye.value); puff.visible = now < puffUntil;
  }
  function fire() {
    kickV += calm ? 0.45 : 1.05; noseV += calm ? 3 : 8.5; gulp = 1; wave = min(1.4, wave + 0.75); tiltZV += 1.1;
    tip.set(0, 0, TIP).applyMatrix4(gun.matrix); D.set(0, 0, -1).applyQuaternion(gun.quaternion);
    for (let i = calm ? 6 : 17; i > 0; i--) { const fog = i <= (calm ? 2 : 6), v = fog ? rand(0.5, 1.7) : rand(0.6, 2.2), w = fog ? 0.35 : 0.75, life = fog ? rand(0.16, 0.3) : rand(0.22, 0.45); data.set([tip.x, tip.y, tip.z, now, D.x * v + rand(-w, w), D.y * v + rand(-w, w) + (fog ? 0 : 0.3), D.z * v + rand(-w, w) * 0.5, life, fog ? rand(0.03, 0.055) : rand(0.0025, 0.0085), fog ? 1 : 0, random(), rain ? 0.001 + random() * 0.998 : 0], nextPuff * FL); nextPuff = (nextPuff + 1) % COUNT; }
    buffer.needsUpdate = true; puffUntil = now + 0.5;
  }
  const muzzle = out => { gun.updateWorldMatrix(true, false); return out.set(0, 0, NOSE + (TIP - NOSE) * uNose.value.y).applyMatrix4(gun.matrixWorld); };
  return { group, update, aim: d => { if (d.lengthSq() > 1e-6) dir.copy(d).normalize(); }, fire, paint: c => { wish.set(c); wish.setRGB(wish.r ** 1.4, wish.g ** 1.32, wish.b ** 1.4); wave = min(1.4, wave + 0.3); }, rainbow: on => { rain = on ? 1 : 0; wave = min(1.4, wave + 0.6); }, level: v => { fullTo = clamp(v, 0, 1); }, muzzle };
}
