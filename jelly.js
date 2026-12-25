// The friendly wobbly jelly monsters and their king. One draw call each (plus one in the shadow map, plus one for what carries it through the sky):
// body, arms, hands and horns / ears / antennae are one shared mesh that the vertex shader shapes and wobbles from uniforms;
// face, bubbles, inner core and paint are drawn by the fragment shader. A pooled jelly becomes another one by changing numbers only
// (and, for its hat, bow, flower or glasses, by swapping the shared mesh for one that has them; same material, still one draw call).
// The king is the same creature with #define KING: his own shape, face, crown and moustache, and paint that is kept in a texture, so that he can take any number of splashes.
import * as THREE from 'three';
import { COLOURS, PAINTS, SUN } from './stage.js';

const PAINT = 8, BLOBS = 12, TAU = Math.PI * 2;
// deep = the thick middle, edge = where light comes through, trim = horns and antenna balls, iris
const LOOKS = {
  pink: { deep: '#e0186f', edge: '#ff9ccb', trim: '#ffe9a0', iris: '#5a2a86' },
  blue: { deep: '#0a50dc', edge: '#5cd2ff', trim: '#ffd84a', iris: '#174a96' },
  purple: { deep: '#6a1fd0', edge: '#d58cff', trim: '#3fe0c0', iris: '#1c7f86' },
  orange: { deep: '#ee5200', edge: '#ffc04a', trim: '#ffe7a8', iris: '#7a3a10' },
  green: { deep: '#239a10', edge: '#c0fa50', trim: '#ffd23e', iris: '#2c6b1a' },
  yellow: { base: '#ffdc1c', deep: '#ffb000', edge: '#fff27a', trim: '#ff5f98', iris: '#8a4a12' },
  king: { base: '#f52a45', deep: '#b00a34', edge: '#ff9a7c', trim: '#9a22b0', iris: '#1f6fa8' }, // cherry red that turns to plum at the bottom: no paint has his colour
  golden: { base: '#ffb42a', deep: '#c86a00', edge: '#ffe27a', trim: '#fff6d8', iris: '#7a3c08' } // the rare one: honey-gold metal that glows and twinkles
};

// ---------------------------------------------------------------- the light of the place, shared by every jelly
const LIGHT = { uSunC: { value: new THREE.Color(1, 0.97, 0.9) }, uNight: { value: 0 } }, sunW = new THREE.Vector3(...SUN).normalize();
// dir points towards the light, colour is any colour, strength is the intensity of the place's DirectionalLight (the carnival's sun is about 4, the candy night about 2)
export function setLight({ dir = SUN, colour = '#fff4e0', strength = 4 } = {}) {
  if (dir.isVector3) sunW.copy(dir); else sunW.set(...dir); sunW.normalize();
  const k = THREE.MathUtils.clamp(strength / 4, 0, 1.25); LIGHT.uSunC.value.set(colour).multiplyScalar(0.35 + 0.65 * k); LIGHT.uNight.value = 1 - THREE.MathUtils.smoothstep(strength, 1.2, 3.4);
}

// ---------------------------------------------------------------- the shared mesh
// position = a direction (body, hands) or a point on a ring (tubes); a = (part, side, along); part 0 body, 1 arm, 2 hand, 3 topper
// 4 something worn on the head: position and normal are its own, side = colour, along >= 1 = stripes
// 5 something worn on the face: position = place on the face (side 0..2: measured from that eye in eye radii; 3: from the middle of the face; 4: x runs from the left eye to the right one), z = distance from the skin, along = colour
const GEO = {}, HATS = ['hat', 'bow', 'flower', 'glasses', 'monocle'];
function mesh(worn) {
  if (GEO[worn]) return GEO[worn]; const king = worn === 'crown';
  const pos = [], nrm = [], a = [], idx = [];
  const grid = (cols, rows, part, side, f) => {
    const base = pos.length / 3;
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) { const [x, y, z, t] = f(c / cols, r / rows); pos.push(x, y, z); nrm.push(x, y, z); a.push(part, side, t); }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const i = base + r * (cols + 1) + c, k = i + cols + 1; idx.push(i, k, i + 1, i + 1, k, k + 1); }
  };
  const ball = (u, v) => { const th = v * Math.PI, ph = u * TAU; return [Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph), 0]; };
  const ring = (u, v) => [Math.sin(u * TAU), 0, Math.cos(u * TAU), v];
  grid(king ? 76 : 60, king ? 46 : 34, 0, 0, (u, v) => ball(u - 0.16 * Math.sin(u * TAU) / TAU * 2, v)); // more columns towards the back would be wasted: they crowd to the front
  for (const s of [-1, 1]) { grid(14, king ? 14 : 9, 1, s, (u, v) => ring(u, 1 - v)); grid(24, 16, 2, s, ball); if (!king) grid(12, 14, 3, s, (u, v) => ring(u, 1 - v)); }
  // add(geometry, part, side, along, change?): along may be a function of the vertex
  const M4 = new THREE.Matrix4(), add = (g, part, side, along, move) => { if (move) g.applyMatrix4(move); const base = pos.length / 3, P = g.attributes.position, N = g.attributes.normal; for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nrm.push(N.getX(i), N.getY(i), N.getZ(i)); a.push(part, side, typeof along === 'function' ? along(P.getX(i), P.getY(i), P.getZ(i), g.attributes.uv.getX(i), g.attributes.uv.getY(i)) : along); } for (const i of g.index.array) idx.push(base + i); };
  const at = (x, y, z, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) => M4.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)).clone(), blob = (c = 14, r = 10) => new THREE.SphereGeometry(1, c, r);
  if (worn === 'hat') { // a striped party hat with a pompom and a frill
    add(new THREE.CylinderGeometry(0.012, 0.2, 0.46, 28, 5, true), 4, 0, (x, y, z, u, v) => 1 + u + v * 2.5, at(0, 0.2, 0));
    for (let i = 0; i < 9; i++) { const t = i / 9 * TAU; add(blob(8, 6), 4, 3, 0, at(Math.sin(t) * 0.19, 0, Math.cos(t) * 0.19, 0.075, 0.05, 0.075)); }
    add(blob(), 4, 1, 0, at(0, 0.45, 0, 0.078)); for (let i = 0; i < 7; i++) { const t = i * 2.4, y = 1 - (i + 0.5) / 3.5, q = Math.sqrt(1 - y * y); add(blob(8, 6), 4, 1, 0, at(Math.sin(t) * q * 0.05, 0.45 + y * 0.05, Math.cos(t) * q * 0.05, 0.05)); }
  } else if (worn === 'bow') {
    for (const s of [-1, 1]) { const g = new THREE.SphereGeometry(1, 20, 14), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), k = 0.3 + 0.7 * THREE.MathUtils.smoothstep(x * s, -1, 0.5); P.setXYZ(i, x * 0.15 + s * 0.15, P.getY(i) * 0.135 * k * (1 + 0.12 * Math.cos(P.getZ(i) * 9)) + 0.12 + 0.02 * x * s, P.getZ(i) * 0.075 * k); } g.computeVertexNormals(); add(g, 4, 0, 0); add(blob(10, 8), 4, 0, 0, at(s * 0.085, 0.01, 0.045, 0.05, 0.1, 0.028, 0, 0, s * 0.5)); }
    add(blob(), 4, 1, 0, at(0, 0.12, 0.02, 0.06, 0.07, 0.07));
  } else if (worn === 'flower') {
    const tilt = at(0, 0.1, 0.06, 1, 1, 1, 1.25); for (let i = 0; i < 6; i++) { const t = i / 6 * TAU; add(blob(12, 8), 4, 0, 0, tilt.clone().multiply(at(Math.sin(t) * 0.115, 0, Math.cos(t) * 0.115, 0.078, 0.03, 0.082, 0, t))); }
    add(blob(12, 8), 4, 1, 0, tilt.clone().multiply(at(0, 0.02, 0, 0.062, 0.045, 0.062))); for (const s of [-1, 1]) add(blob(10, 6), 4, 4, 0, at(s * 0.14, 0.02, -0.03, 0.1, 0.022, 0.05, 0, 0, s * 0.25));
  } else if (worn === 'glasses' || worn === 'monocle') {
    const eyes = worn === 'glasses' ? [0, 1] : [0]; for (const e of eyes) { add(new THREE.TorusGeometry(1.24, 0.13, 10, 40), 5, e, 0, at(0, 0, 0.045, 1, 1, 0.21)); }
    if (worn === 'glasses') { add(new THREE.TorusGeometry(0.5, 0.05, 8, 14, Math.PI), 5, 4, 0, at(0.5, 0, 0.05, 1, 0.6, 0.6)); for (const e of eyes) { const s = e ? 1 : -1; add(new THREE.CylinderGeometry(0.1, 0.13, 1.1, 8, 6), 5, e, 0, at(s * 1.8, 0.25, 0.03, 1, 1, 0.21, 0, 0, Math.PI / 2)); } }
    else for (let i = 0; i < 6; i++) add(blob(8, 6), 5, 0, 2, at(1.12 + 0.1 * i, -0.72 - 0.21 * i, 0.03, 0.075, 0.075, 0.024));
  } else if (king) {
    // the crown: a chunky gold band that opens upwards, five round-tipped points, jelly stones, a velvet cushion
    const cols = 100, g = new THREE.BufferGeometry(), P = [], I = [], UV = []; const loop = [[1, 0, 0], [1.05, 0.045, 0], [1.05, 0.1, 0], [1, 0.14, 0], [1, 0.2, 0.25], [1.01, 0.2, 0.7], [0.99, 0.22, 1], [0.93, 0.2, 0.96], [0.92, 0.1, 0.4], [0.92, 0, 0]], n = loop.length;
    for (let c = 0; c < cols; c++) { const t = Math.PI + c / cols * TAU, peak = Math.pow(0.5 + 0.5 * Math.cos(5 * t), 1.25) * 0.27; for (const [r, y, k] of loop) { const h = y + k * peak, R = (0.4 + 0.22 * h) * r; P.push(Math.sin(t) * R, h, Math.cos(t) * R); UV.push(0, 0); } }
    for (let c = 0; c < cols; c++) for (let j = 0; j < n; j++) { const i = c * n + j, k = ((c + 1) % cols) * n + j, i2 = c * n + (j + 1) % n, k2 = ((c + 1) % cols) * n + (j + 1) % n; I.push(i, k, i2, i2, k, k2); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setIndex(I); g.computeVertexNormals(); add(g, 4, 2, 0);
    for (let i = 0; i < 5; i++) { const t = i / 5 * TAU, t2 = t + TAU / 10; add(blob(16, 12), 4, i % 2 ? 1 : 0, 0, at(Math.sin(t) * 0.5, 0.51, Math.cos(t) * 0.5, 0.068)); add(blob(16, 10), 4, i % 2 ? 0 : 1, 0, at(Math.sin(t2) * 0.42, 0.075, Math.cos(t2) * 0.42, 0.055, 0.045, 0.03, 0, t2)); add(blob(16, 10), 4, 5, 0, at(Math.sin(t) * 0.43, 0.12, Math.cos(t) * 0.43, 0.062, 0.08, 0.035, 0, t)); }
    add(blob(24, 14), 4, 4, 0, at(0, 0.12, 0, 0.36, 0.17, 0.36));
    // a round nose and a moustache with curled tips
    add(blob(20, 14), 5, 3, 0, at(0, 0.155, 0.03, 0.088, 0.062, 0.07));
    for (const s of [-1, 1]) { const C = new THREE.CatmullRomCurve3([[-0.02, 0.062], [0.1, 0.085], [0.23, 0.035], [0.36, 0.022], [0.46, 0.07], [0.485, 0.145], [0.44, 0.185], [0.4, 0.155]].map(([x, y]) => new THREE.Vector3(x * s, y, 0))), g = new THREE.TubeGeometry(C, 40, 1, 12), Q = g.attributes.position, N = g.attributes.normal; for (let i = 0; i < Q.count; i++) { const t = Math.floor(i / 13) / 40, r = 0.014 * (1 - t ** 8) + 0.052 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.92)), 0.8), c = C.getPointAt(t); Q.setXYZ(i, c.x + N.getX(i) * r, c.y + N.getY(i) * r, 0.042 + N.getZ(i) * r * 1.1 + 0.02 * (1 - t)); } add(g, 5, 3, 3); }
  }
  const g = GEO[worn] = pack(pos, a, idx, nrm); if (king) g.boundingSphere.set(new THREE.Vector3(0, 1.3, 0), 2.6); return g;
}
function pack(pos, a, idx, nrm = pos) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('a', new THREE.Float32BufferAttribute(a, 3));
  g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 2.1); return g;
}

const ROUGH_GLSL = /* glsl */`
float jh(float n){return fract(sin(n*12.9898)*43758.5453);}
vec3 rough(vec3 q){return q+.035*sin(q.yzx*13.+uSeed*7.)+.014*sin(q.zxy*31.+uSeed*3.);} // so that no outline is a clean circle
float thick(float f){return f<=1.?0.:1.-exp(-(f-1.)*1.9);}
`, splatGLSL = n => /* glsl */`
uniform vec4 uSp[${n}],uSpC[${n}],uBl[${n * BLOBS}];uniform int uSpN;
float blob(float d2,float r){float k=max(0.,1.-d2/(4.*r*r));return k*k*1.7778;}
// how much of splash i covers direction q of the body: 1 = its edge. A big blob, smaller ones thrown out around it, and drips that run down the meridians.
// The parts come ready from the processor: direction and radius of a blob, or a drip when w < 0
float splat(vec3 q,int i){
  vec4 s=uSp[i];float reach=dot(q-s.xyz,q-s.xyz);if(reach>8.*s.w*s.w&&(q.y>s.y||(abs(s.y)<.6&&abs(dot(q.xz,vec2(-s.z,s.x)))>1.9*s.w*sqrt(1.-s.y*s.y))))return 0.;
  float f=blob(reach,s.w)*1.25;
  for(int k=0;k<${BLOBS};k++){vec4 b=uBl[i*${BLOBS}+k];
    if(b.w>0.){f+=blob(dot(q-b.xyz,q-b.xyz),b.w);}
    else{ // a drip: x,z = its meridian, y = its top, -w = whole part: width / .004, fraction: length / 2
      float x=dot(q.xz,vec2(-b.z,b.x));if(abs(x)<.2&&dot(q.xz,b.xz)>0.){float len=fract(-b.w)*2.,wd=floor(-b.w)*.004,y0=b.y-len,dy=max(0.,max(q.y-b.y,y0-q.y)),e=q.y-y0;f+=blob(x*x+dy*dy,wd)*.95+blob(x*x+e*e*.7,wd*1.45)*min(1.,len*5.);}}
  }
  return f;
}`,
// the king's paint lies in a round map of all directions, the front in its middle (equal areas): one texture for colour, one for thickness, both with how much is covered in alpha
MAP_GLSL = /* glsl */`
vec2 toMap(vec3 q){return q.xy/sqrt(max(2.*(1.+q.z),1e-3))*.5+.5;}
vec3 fromMap(vec2 p){float r2=min(dot(p,p),1.);return vec3(p*2.*sqrt(1.-r2),1.-2.*r2);}`,
PAINT_GLSL = `${ROUGH_GLSL}
#ifdef KING
${MAP_GLSL}
uniform sampler2D uPaintC,uPaintH;
#else
${splatGLSL(PAINT)}
#endif
`;

const SHAPE_GLSL = /* glsl */`
attribute vec3 a;
uniform vec4 uBody,uBody2,uDef,uLean,uRip[RIPS],uTop,uTop2,uEye[3],uAcc,uAcc2;uniform vec2 uFace,uOpen;uniform vec4 uRipT;uniform vec3 uHand[2];uniform float uArm,uSeed,uPuff;
varying vec3 vQ,vEyeL,vPart;
vec3 jPos,jNrm;
${PAINT_GLSL}
vec3 turn(vec3 q){float c=cos(uFace.x),s=sin(uFace.x);q.xz=mat2(c,s,-s,c)*q.xz;c=cos(uFace.y);s=sin(uFace.y);q.yz=mat2(c,s,-s,c)*q.yz;return q;}
vec3 back(vec3 q){float c=cos(uFace.y),s=sin(uFace.y);q.yz=mat2(c,-s,s,c)*q.yz;c=cos(uFace.x);s=sin(uFace.x);q.xz=mat2(c,-s,s,c)*q.xz;return q;}
// from a direction to the body at rest: wide flat bottom, round top, bottom on y = 0
vec3 rest(vec3 q){float y2=q.y*q.y,k=q.y<0.?uBody.z:uBody.w,v=q.y<0.?1.-uBody.y*y2:1.+uBody.x*y2;vec3 p=vec3(q.x*uBody2.x*(1.+k*y2),uBody2.z*(1.-uBody.y+q.y*v),q.z*uBody2.y*(1.+k*y2));
#ifdef KING
  p.xz*=1.+.1*smoothstep(.25,-.5,q.y)+.05*smoothstep(.35,.8,q.y)-.03*smoothstep(-.3,.3,q.y); // a big belly under a round head
  vec3 f=turn(q),c=vec3(abs(f.x),f.yz)-vec3(.74,-.02,.67);p+=q*(.05+.2*uPuff)*exp(-dot(c,c)*8.); // cheeks
#endif
  return p;}
#ifdef KING
float ripple(vec3 q){float o=0.;for(int i=0;i<RIPS;i++){if(uRip[i].w>.001){float d=acos(clamp(dot(q,uRip[i].xyz),-1.,1.)),t=uRipT[i];o+=uRip[i].w*exp(-1.7*t)*(cos(5.5*d-9.5*t)*exp(-.75*d)*smoothstep(-.1,.5,t*2.6-d+.7)-1.5*exp(-d*d*7.)*exp(-t*5.));}}return o;}
#else
float ripple(vec3 q){float o=0.;for(int i=0;i<RIPS;i++){if(uRip[i].w>.001){float d=acos(clamp(dot(q,uRip[i].xyz),-1.,1.)),t=uRipT[i];o+=uRip[i].w*exp(-3.2*t)*(cos(7.*d-17.*t)*exp(-1.1*d)-1.7*exp(-d*d*5.)*exp(-t*7.));}}return o;}
#endif
// squash, sideways oval, belly, twist and lean, keeping the volume
vec3 bend(vec3 p){float h=p.y/1.8,w=inversesqrt(max(uDef.x,.2))*(1.+uDef.z*sin(clamp(h,0.,1.)*3.1416));p.y*=uDef.x;p.x*=w*(1.+uDef.y);p.z*=w*(1.-uDef.y);
  float tw=uDef.w*h,c=cos(tw),s=sin(tw);p.xz=mat2(c,-s,s,c)*p.xz;float hh=min(h*h,1.6);p.xz+=uLean.xy*hh;p.y-=dot(uLean.xy,uLean.xy)*.28*hh;return p;}
vec3 skin(vec3 q){return bend(rest(q)+q*ripple(q));}
vec3 any90(vec3 n){return normalize(cross(n,abs(n.y)<.95?vec3(0.,1.,0.):vec3(1.,0.,0.)));}
// horns, ears, antennae: a tube round a curved axis
vec3 topTube(float t,vec3 ring,vec3 root,vec3 ax,vec3 X,vec3 Z,float sd){
  float len=uTop.y,R=uTop.z,along,r,fl=1.;
  if(uTop.x<1.5){along=len*t;r=R*sqrt(max(0.,1.-t))*(1.-.3*t);}
  else if(uTop.x<2.5){float u=t*1.45-.45;along=len*(.05+.95*t);r=R*sqrt(max(0.,1.-u*u));fl=.42;}
  else{float b=uTop.w;if(t<.5){along=len*t*2.;r=R*(1.25-t);}else{float an=.35+(t-.5)*2.*2.7916;along=len+b*(.94-cos(an));r=b*sin(an);}}
  float cu=uTop2.y*t*t;vec3 p=root+ax*along+X*sd*cu;p+=X*ring.x*r+Z*ring.z*r*fl;p=bend(p);p.xz+=uLean.zw*t*t;return p;}
vec3 hand(vec3 d,vec3 c,vec3 X,vec3 T,vec3 Z,float sd){
  float b=1.;for(int i=0;i<4;i++){vec4 f=i<3?vec4(normalize(vec3(float(i-1)*.95,1.,.12))*.8,.42):vec4(normalize(vec3(-sd,.05,.25))*.74,.46);
    float m=dot(d,f.xyz),k=f.w*f.w-dot(f.xyz,f.xyz)+m*m;if(m>0.){float t=m+sqrt(max(k,0.));t=mix(.6,t,smoothstep(-.02,.06,k));float q=clamp(.5+(t-b)*4.,0.,1.);b=mix(b,t,q)+q*(1.-q)*.125;}}
  return c+(X*d.x+T*d.y+Z*d.z*.9)*uArm*b;}
void jelly(){
  float e=.03;vPart=vec3(a.x,a.z,a.y);
  if(a.x<.5){
    vec3 q=normalize(position),t1=any90(q),t2=cross(q,t1);jPos=skin(q);
    vec3 A=skin(normalize(q+t1*e)),B=skin(normalize(q+t2*e));jNrm=normalize(cross(A-jPos,B-jPos));if(dot(jNrm,q)<0.)jNrm=-jNrm;
    
#ifndef JELLY_SHADOW
    #ifdef KING
    jPos+=jNrm*textureLod(uPaintH,toMap(q),0.).r*.022;
#else
    float h=0.;vec3 qr=rough(q);for(int i=0;i<uSpN;i++)h=max(h,thick(splat(qr,i)));jPos+=jNrm*h*.035;
#endif
#endif

    vec3 f=turn(q);for(int i=0;i<3;i++){float r=uEye[i].w;if(r>0.){float d=length(f-uEye[i].xyz)/(r*1.18);jPos+=jNrm*r*.34*smoothstep(1.,.15,d);}}
    vQ=q;
  }else if(a.x<2.5){
    float sd=a.y;int i=sd<0.?0:1;vec3 H=uHand[i],S=skin(normalize(vec3(sd*.88,-.12,.5)))*vec3(.78,1.,.78);
    vec3 M=mix(S,H,.5)+vec3(sd*.14,-.04,.08);
    float t=a.z;vec3 T=normalize(mix(M-S,H-M,a.x<1.5?t:1.));if(a.x>1.5&&T.y<0.)T=normalize(vec3(T.x*.7,T.y*.3,T.z-T.y*.9));vec3 X=normalize(cross(T,vec3(0.,.35,1.))),Z=cross(X,T);
    if(a.x<1.5){float r=uArm*mix(1.05,.7,smoothstep(0.,.8,t));jPos=mix(mix(S,M,t),mix(M,H,t),t)+(X*position.x+Z*position.z)*r;jNrm=normalize(mix(normalize(S-vec3(0.,.6,0.)),X*position.x+Z*position.z,smoothstep(.1,.65,t)));}
    else{vec3 q=normalize(position),t1=any90(q),t2=cross(q,t1);jPos=hand(q,H,X,T,Z,sd);vec3 A=hand(normalize(q+t1*e),H,X,T,Z,sd),B=hand(normalize(q+t2*e),H,X,T,Z,sd);
      jNrm=normalize(cross(A-jPos,B-jPos));if(dot(jNrm,X*q.x+T*q.y+Z*q.z)<0.)jNrm=-jNrm;}
    vQ=position;
  }else if(a.x>3.5){ // worn on the head or on the face: a small stiff thing on the soft skin, turned the way the skin turns
    vec3 d,X,Y,Z,P,A,B,p=position,n=normal;
    if(a.x<4.5){float l=length(uAcc.xyz);d=uAcc.xyz/l;X=normalize(vec3(1.,0.,0.)-d*d.x);Z=cross(X,d);P=skin(d);A=skin(normalize(d+X*.12))-P;B=skin(normalize(d+Z*.12))-P;
      Y=normalize(normalize(cross(B,A))+vec3(0.,uAcc2.z,0.));X=normalize(A-Y*dot(A,Y));Z=cross(X,Y);
      p*=uAcc.w;p.xz+=uAcc2.xy*p.y*(.6+p.y);p.y+=l-1.;
#ifdef KING
      p.y-=.09;
#endif
      vQ=d;}
    else{int i=int(a.y+.5);if(i<3){vec3 e=uEye[i].xyz,R=normalize(vec3(e.z,0.,-e.x)),U=cross(e,R);d=normalize(e+(R*p.x+U*p.y*1.14)*uEye[i].w);}
      else{vec2 m=p.xy;if(i==4)m=vec2(mix(uEye[0].x+uEye[0].w*1.2,uEye[1].x-uEye[1].w*1.2,p.x),uEye[0].y+p.y*.12);else m.y+=uAcc2.w*m.x*m.x;d=vec3(m,sqrt(max(.05,1.-dot(m,m))));}
      X=normalize(vec3(d.z,0.,-d.x));Y=cross(d,X);vec3 b=back(d);P=skin(b);A=skin(back(normalize(d+X*e)))-P;B=skin(back(normalize(d+Y*e)))-P;Z=normalize(cross(A,B));X=normalize(A);Y=normalize(B);p.xy=vec2(0.);vQ=b;}
    jPos=P+X*p.x+Y*p.y+Z*p.z;jNrm=normalize(X*n.x+Y*n.y+Z*n.z);
  }else{
    float sd=a.y;bool one=uTop2.z>.5;
    if(uTop.x<.5||(one&&sd<0.)){jPos=vec3(0.,.5,0.);jNrm=vec3(0.,1.,0.);vQ=jNrm;return;}
    if(one)sd=0.;
    vec3 rq=normalize(vec3(sd*uTop2.x,.9,.08)),root=rest(rq)*vec3(.95,.95,.95),ax=normalize(vec3(rq.x*uTop2.w,.8,.0)),X=normalize(cross(ax,vec3(0.,0.,1.))),Z=cross(X,ax);
    X=-X*1.;Z=-Z; if(X.x<0.){X=-X;Z=-Z;}
    float t=min(a.z,.995);jPos=topTube(a.z,position,root,ax,X,Z,sd);
    vec3 r2=normalize(position+vec3(position.z,0.,-position.x)*.05),A=topTube(t+.004,position,root,ax,X,Z,sd)-topTube(t-.012,position,root,ax,X,Z,sd),B=topTube(t-.01,r2,root,ax,X,Z,sd)-topTube(t-.01,position,root,ax,X,Z,sd);
    jNrm=cross(A,B);jNrm=dot(jNrm,jNrm)<1e-14?ax:normalize(jNrm);if(dot(jNrm,X*position.x+Z*position.z+ax*(a.z>.99?1.:0.))<0.)jNrm=-jNrm;
    vQ=normalize((root+ax*a.z*uTop.y)/vec3(uBody2.x,1.,uBody2.y)-vec3(0.,.75,0.));
  }
}`;

const FACE_GLSL = /* glsl */`
#ifdef KING
#define BUBS 1.5
#else
#define BUBS 1.
#endif
uniform mat3 normalMatrix;uniform float uSeed;
uniform vec3 uBase,uDeep,uEdge,uTrim,uIris,uSunV,uLook;
uniform vec4 uEye[3],uMouth,uMouth2,uBrow,uMark;uniform vec2 uFace,uOpen;uniform vec4 uTop;uniform float uTime,uArc,uPupil,uCheek,uGold,uNight,uPuff;uniform vec3 uSunC,uPal[6];
varying vec3 vQ,vEyeL,vPart;
${PAINT_GLSL}
vec3 turn(vec3 q){float c=cos(uFace.x),s=sin(uFace.x);q.xz=mat2(c,s,-s,c)*q.xz;c=cos(uFace.y);s=sin(uFace.y);q.yz=mat2(c,s,-s,c)*q.yz;return q;}
vec3 back(vec3 q){float c=cos(uFace.y),s=sin(uFace.y);q.yz=mat2(c,-s,s,c)*q.yz;c=cos(uFace.x);s=sin(uFace.x);q.xz=mat2(c,-s,s,c)*q.xz;return q;}
float hash3(vec3 p){p=fract(p*vec3(.1031,.11369,.13787));p+=dot(p,p.yzx+19.19);return fract((p.x+p.y)*p.z);}
float cut(float d){float w=max(fwidth(d),1e-4);return clamp(.5+d/min(w,.25),0.,1.);} // 1 inside, one pixel soft
float cap(vec2 p,vec2 b,float r){float h=clamp(dot(p,b)/dot(b,b),0.,1.);return r-length(p-b*h);}
// polished honey-gold: a warm studio mirrored in it, dark amber between bright bands
vec3 goldy(vec3 R){float y=R.y+.08*sin(R.x*5.+R.z*3.);vec3 g=mix(vec3(.5,.13,.0),vec3(.95,.36,.012),smoothstep(-.8,-.12,y));g=mix(g,vec3(.34,.085,.0),smoothstep(-.1,.02,y));g=mix(g,vec3(1.,.42,.018),smoothstep(.04,.34,y));g=mix(g,vec3(1.35,.86,.2),smoothstep(.5,.8,y));return mix(g,vec3(.9,.36,.015),smoothstep(.84,.99,y));}
`;

// everything that decides colour, bump and gloss; runs where three would read its roughness map
const LOOK_GLSL = /* glsl */`
vec3 jN=normalize(vNormal),jV=normalize(vViewPosition),jGlow=vec3(0.),jBump=vec3(0.);float jGloss=1.,jMetal=0.,jH=0.;vec2 jHd=vec2(0.);
roughnessFactor=.13;
{
  float part=floor(vPart.x+.5),nv=clamp(dot(jN,jV),0.,1.);vec3 alb;
  vec3 el=normalize(vEyeL);
  if(part<.5){
    vec3 q=normalize(vQ),rd=normalize(-el-q*.55);
    // a soft core: how close the look-through ray passes to the middle
    float core=smoothstep(.95,.1,length(cross(q-vec3(0.,-.12,0.),rd)));
    vec3 bc=uBase,dc=uDeep;
#ifdef KING
    {float g=smoothstep(.1,-.75,q.y+.06*sin(q.x*5.+uSeed)+.05*sin(q.x*11.-uSeed));bc=mix(uBase,uTrim,g);dc=mix(uDeep,uTrim*.55,g);vec3 b=(q-normalize(vec3(0.,-.42,.9)))*vec3(1.,1.25,1.);bc=mix(bc,mix(uBase,uEdge,.5),.5*smoothstep(.62,.3,length(b)));} // violet below, a lighter belly
#endif
    alb=mix(mix(bc,uEdge,.85),bc,smoothstep(.0,.68,nv));
    float heart=smoothstep(1.02,.25,length((cross(q-vec3(.05,.1,0.),rd))*vec3(1.,1.12,1.)));alb=mix(alb,dc*mix(dc,vec3(1.),.25+.35*uNight),max(core*.5,heart*.7)*smoothstep(-1.15,.2,q.y)); // the thick middle swallows light
    jGlow+=mix(bc,uEdge,.35)*uSunC*(.05+.2*smoothstep(.1,-.8,q.y))*(1.-heart*.6); // and it gathers at the bottom
    // clear jelly shows the world behind it, bent and upside down, most where it is thin
#if defined(USE_ENVMAP)&&defined(ENVMAP_TYPE_PMREM)
    {vec3 w=inverseTransformDirection(refract(-jV,jN,.74),viewMatrix);w.y=-w.y;jGlow+=textureLod(envMap,envMapRotation*w,roughnessToMip(.22)).rgb*pow(mix(bc,uEdge,.45),vec3(1.4))*(.1+.5*pow(1.-nv,1.4));}
#endif
    // little bubbles hanging inside at three depths; they fade when they get smaller than a pixel or two
    float px=length(fwidth(q))*5.*BUBS;float bub=0.;
#ifdef KING
    if(texture(uPaintC,toMap(q)).a>.95)px=1.; // nothing to see under paint
#endif
    if(px<.5)for(int i=0;i<3;i++){float d=.16+.27*float(i),sc=(4.6-.7*float(i))*BUBS;vec3 p=(q+rd*d)*sc+uSeed*3.7+vec3(0.,-uTime*.09,0.),id=floor(p),f=fract(p)-.5;float h=hash3(id+float(i)*17.);
      if(h>.6){vec3 j=(vec3(fract(h*91.7),fract(h*47.3),fract(h*133.1))-.5)*.5;float r=.09+.17*fract(h*71.3);vec3 o=f-j;float l=length(o-rd*dot(o,rd))/r;
        bub+=(smoothstep(1.,.86,l)*(.22+.78*smoothstep(.45,1.,l))+1.6*smoothstep(.42,.1,length((o-rd*dot(o,rd))/r-vec3(-.35,.42,.2))))*(.75-.2*float(i))*(1.-px*2.);}}
    alb=mix(alb,uEdge*1.05,clamp(bub,0.,1.)*.42);jGlow+=uEdge*bub*.07;
    // markings: freckles or big soft spots
    if(uMark.x>.5){vec3 f=q;if(uMark.x<1.5){f=turn(q);float k=0.;for(int i=0;i<3;i++){vec2 c=vec2(.47+.085*float(i),.13+.055*(i==1?1.:-.2));k=max(k,cut(.021-length(vec2(abs(f.x),f.y)-c)));}alb=mix(alb,uDeep*.75,k*.75*step(0.,f.z));}
      else{float k=0.;for(int i=0;i<9;i++){float n=float(i)*2.399+uSeed,y=.93-float(i)*.13;vec3 c=normalize(vec3(sin(n),y,cos(n)*(.4)-.55));k=max(k,smoothstep(0.,.02,.1+.07*jh(n)-length(q-c)));}alb=mix(alb,mix(uEdge,uBase,.25),k*.6);}}
  }else if(part<2.5){alb=mix(mix(uBase,uEdge,.5),uBase,smoothstep(.0,.4,nv));alb=mix(alb,uDeep,.25*smoothstep(.4,1.,nv));}
  else if(part>3.5){ // hats and such
    int k=int((part<4.5?vPart.z:vPart.y)+.5);alb=uPal[k];roughnessFactor=.28;jGloss=.5;
#ifdef KING
    if(part>4.5&&k==0){alb=mix(uEdge,mix(uBase,uEdge,.35),smoothstep(0.,.8,nv));jGloss=1.;roughnessFactor=.13;} // his nose is jelly too
#endif
    if(part<4.5&&vPart.y>.9)alb=mix(alb,uPal[3],cut((abs(fract(vPart.y)-.5)-.25)*.2));
    if(k==2){vec3 g=goldy(inverseTransformDirection(reflect(-jV,jN),viewMatrix));alb=vec3(.7,.26,.012)*(.45+.55*g);jGlow+=g*.55;jMetal=.6;jGloss=.8;roughnessFactor=.2;}
  }else{
    float t=vPart.y;alb=mix(uEdge,uBase,smoothstep(.0,.7,nv));
    if(uTop.x<1.5){float s=t*4.2;alb=mix(uTrim,uTrim*mix(vec3(1.),uBase,.45),smoothstep(.42,.5,abs(fract(s)-.5)));alb=mix(alb,mix(uTrim,vec3(1.),.4),pow(1.-nv,2.));roughnessFactor=.22;}
    else if(uTop.x<2.5){vec3 lc=vec3(vQ.x,vQ.y,0.);alb=mix(alb,uDeep,.25*nv);}
    else if(t>.5){alb=mix(mix(uTrim,vec3(1.),.45),uTrim,smoothstep(0.,.6,nv));jGlow+=uTrim*.12;}
  }
  if(uGold>.5&&part<3.5){vec3 g=goldy(inverseTransformDirection(reflect(-jV,jN),viewMatrix));alb=vec3(.62,.2,.008)*(.4+.6*g);jGlow+=g*(.85+.1*sin(uTime*3.));jMetal=.6;jGloss=.9;}
  // light that went through comes out on the side away from the sun and at thin edges
  float away=clamp(.5-.5*dot(jN,uSunV),0.,1.),rim=pow(1.-nv,2.4);
  vec3 tint=part>3.5?alb*.6:part>2.5&&uTop.x!=2.?uTrim:mix(uBase,uEdge,.6);
  jGlow+=tint*uSunC*(away*away*.36+rim*.2)*(1.-.6*uGold);
  // the light that entered on one side is gathered on the other: a bright crescent low down, opposite the sun
  if(part<3.5)jGlow+=tint*tint*uSunC*pow(clamp(dot(jN,normalize(vec3(-uSunV.xy*1.15,.5))),0.,1.),4.)*1.25*(1.-.7*uGold);
  // at night an outline of its own colour, stronger from above, keeps it readable
  jGlow+=mix(tint,uSunC,.25)*uNight*(.07+.75*pow(1.-nv,2.2)*(.6+.4*jN.y));
  // paint: later splashes lie over earlier ones
  float cover=0.;
  #ifdef KING
  jH=1.;
  if(part<.5){vec2 at=toMap(normalize(vQ)),ax=dFdx(at),ay=dFdy(at);vec4 pc=texture(uPaintC,at);if(pc.a>.02){
    float sx=max(1.,.0026/max(length(ax),1e-6)),sy=max(1.,.0026/max(length(ay),1e-6));jHd=vec2(texture(uPaintH,at+ax*sx).r-texture(uPaintH,at-ax*sx).r,texture(uPaintH,at+ay*sy).r-texture(uPaintH,at-ay*sy).r)*.5/vec2(sx,sy);float m=smoothstep(.3,.7,pc.a),h=texture(uPaintH,at).r/pc.a;vec3 c=pc.rgb/pc.a;alb=mix(alb,c,m);jGlow=mix(jGlow,c*(.05+.16*rim+.25*away*away+uNight*(.1+.3*rim)),m);cover=m;}}
#else
  if(part<.5||(part>2.5&&part<3.5)){vec3 qr=rough(normalize(vQ));for(int i=0;i<uSpN;i++){float f=splat(qr,i);if(f>.6){float m=cut((f-1.)*.5),h=thick(f);vec3 c=uSpC[i].rgb;alb=mix(alb,mix(c*.7,c,smoothstep(0.,.5,h)),m);jGlow=mix(jGlow,c*(.05+.16*rim+.25*away*away+uNight*(.1+.3*rim)),m);jH=mix(jH,h+jH*.3,m);cover=max(cover,m);}}}
#endif
  jMetal*=1.-cover;
  roughnessFactor=mix(roughnessFactor,.09,cover);
  // ------------------------------------------------ the face, always on top of the paint
  if(part<.5){
    vec3 q=turn(normalize(vQ));
    if(q.z>-.1){
      // blush
      if(uCheek>0.){vec2 c=vec2(abs(q.x)-.56,q.y-.06);alb=mix(alb,vec3(1.,.16,.28),uCheek*(1.-cover)*smoothstep(1.,.1,length(c/vec2(.15,.105))));}
      // mouth
      vec2 m=vec2(q.x-uMouth2.y,q.y-uMouth2.x);m.y-=uMouth2.z*m.x;float x=m.x/uMouth.x,x2=min(x*x,1.),s=sqrt(max(0.,1.-mix(x2*x2,x2,smoothstep(.02,.1,uMouth.w)))),k=uMouth.z*(x2-.35),top=k+uMouth.w*s,bot=k-uMouth.y*s;
      float in1=min(top-m.y,m.y-bot);in1=min(in1,(1.-abs(x))*uMouth.x*.9);if(abs(x)>=1.)in1=-length(vec2((abs(x)-1.)*uMouth.x,m.y-k));float ma=cut(in1);
      if(in1>-.06&&q.z>0.){
        float lip=smoothstep(-.05,-.002,in1)*(1.-ma);alb=mix(alb,mix(alb,uDeep*.8,.75),lip*.8);
        jBump+=vec3(0.,1.,0.)*lip*(m.y>(top+bot)*.5?.5:-.35);
        if(ma>0.){
          vec3 vt=turn(el);vec2 pm=m-vt.xy/max(.35,vt.z)*.1;
          float deep=smoothstep(0.,.11,in1);vec3 c=mix(vec3(.2,.012,.045),vec3(.075,.002,.02),deep);
          vec2 tp=(pm-vec2(uMouth.x*.05,bot+(m.y-m.y)-.0+uMouth.y*.08))/vec2(uMouth.x*.66,max(.03,uMouth.y*.62));float bm=k-uMouth.y;tp.y=(pm.y-bm-uMouth.y*.12)/max(.03,uMouth.y*.62);
          float tg=1.-length(tp);float ta=cut(tg);vec3 tc=mix(vec3(.78,.05,.13),vec3(1.,.2,.27),smoothstep(0.,.6,tg));tc*=1.-.22*smoothstep(.1,.0,abs(tp.x))*smoothstep(1.,.2,tp.y+.4);tc+=.3*smoothstep(.2,.05,length((tp-vec2(-.35,.42))*vec2(1.,1.6)));
          c=mix(c,tc,ta);
          if(uMark.y>.5){float n=uMark.y,w=(n>1.5?.036:.05)*min(1.,uMouth.x*5.5);vec2 tt=vec2(n>1.5?abs(m.x)-w*1.2:m.x-w*1.4,m.y-top);float d=min(w-abs(tt.x),tt.y+w*1.35);vec2 cc=vec2(abs(tt.x)-w*.45,-(tt.y+w*.8));if(cc.x>0.&&cc.y>0.)d=w*.55-length(cc);c=mix(c,vec3(1.,.97,.9)*(.8+.2*smoothstep(0.,.03,d)),cut(d)*step(.06,uMouth.y+uMouth.w));}
          c*=mix(.45,1.,smoothstep(0.,.05,top-m.y));
          alb=mix(alb,c,ma);jMetal*=1.-ma;jGlow=mix(jGlow,c*.16,ma);jGloss=mix(jGloss,.18,ma);jH*=1.-ma;roughnessFactor=mix(roughnessFactor,.3,ma);
        }
      }
      // tongue stuck out over the lip
      if(uMouth2.w>.02){vec2 t=m-vec2(uMouth.x*.3,k-uMouth.y*.55);float L=.17*uMouth2.w;float d=cap(t,vec2(.012,-L),.1);d=min(d,.03-t.y);float ta=cut(d);vec3 tc=mix(vec3(.85,.07,.16),vec3(1.,.24,.32),smoothstep(0.,.05,d))*(1.-.2*smoothstep(.012,.0,abs(t.x-.005))*step(-L*.9,t.y));alb=mix(alb,tc,ta);jGlow=mix(jGlow,tc*.12,ta);jGloss=mix(jGloss,.6,ta);jH*=1.-ta;jBump+=vec3(t.x*9.,t.y<-L?(t.y+L)*9.:0.,0.)*ta;}
      // eyes
      for(int i=0;i<3;i++){float r=uEye[i].w;if(r<=0.)continue;vec3 e=uEye[i].xyz;if(dot(q,e)<.6)continue;
        vec3 R=normalize(vec3(e.z,0.,-e.x)),U=cross(e,R);vec2 u=vec2(dot(q,R),dot(q,U))/r;u.y/=1.14;
        float sd=e.x>.02?1.:e.x<-.02?-1.:0.,o=sd<0.?uOpen.x:uOpen.y;if(sd==0.)o=max(uOpen.x,uOpen.y)*.5+min(uOpen.x,uOpen.y)*.5;
        // brow
        float by=1.36+uBrow.x+uBrow.y*sd*.5+(1.-min(o,1.))*-.12;vec2 b=vec2(u.x,u.y-by+u.x*u.x*.42+u.x*sd*uBrow.z);float bw=.1-.035*u.x*u.x,bd=abs(u.x)<.55?bw-abs(b.y):bw-length(vec2(abs(u.x)-.55,b.y));float ba=cut(bd)*uBrow.w*(1.-.5*cover);
#ifdef KING
        ba=cut(bd+.07+.02*sin(u.x*26.))*smoothstep(-.2,.0,1.-abs(u.x));alb=mix(alb,uPal[3],ba);jGlow=mix(jGlow,uPal[3]*.12,ba);jH*=1.-ba;jBump+=U*(u.y-by)*4.*ba;
#else
        alb=mix(alb,uDeep*.38,ba);jGlow*=1.-ba*.8;
#endif
        
        float l=length(u);if(l>1.35)continue;
        float shut=1.-smoothstep(0.,.3,o);jBump+=(R*u.x+U*u.y*.9)*.95*smoothstep(1.12,.9,l)*(1.-.72*shut);
        float cv=mix(-.12-.3*(1.-u.x*u.x),.34-.82*u.x*u.x,uArc);
        float up=mix(cv,1.25,min(o,1.)),lo=mix(cv,-1.25,smoothstep(0.,.28,o));
        float disc=1.-l,ea=cut(disc);
        alb=mix(alb,mix(uBase,uDeep,.45),ea*(1.-cover)*.45*shut*smoothstep(1.,.6,l));
        float vis=min(ea,min(cut(up-u.y),cut(u.y-lo)))*smoothstep(.02,.1,o);
        // white, iris, pupil
        vec3 lk=normalize(uLook-e*vec3(1.,.9,1.)*.9);vec2 g=vec2(dot(lk,R),dot(lk,U));g*=min(1.,.62/max(length(g),.001))*.62;
        vec2 iu=(u*vec2(1.,1.1)-g);float ir=.73*uPupil,il=length(iu)/ir;
        vec3 w=vec3(.93,.95,1.)*mix(.72,1.,smoothstep(0.,.28,disc))*mix(1.,.68,smoothstep(.35,-.05,up-u.y));
        vec3 ic=mix(uIris*.35,uIris*1.5+.05,smoothstep(.35,-.75,iu.y/ir));ic*=1.-.35*smoothstep(.78,1.,il);ic+=uIris*.5*pow(max(0.,sin(atan(iu.y,iu.x)*13.)),4.)*smoothstep(.55,.8,il)*smoothstep(1.,.8,il);
        ic=mix(ic,vec3(.004,.004,.012),cut((.7-il)*ir));
        vec3 c=mix(w,ic,cut((1.-il)*ir));
        // painted lights in the eye keep it alive at any distance
        float hi=max(cut(.235*uPupil-length((iu-vec2(-.2,.27)*uPupil)*vec2(1.08,.95))),cut(.095-length(iu-vec2(.24,-.2)*uPupil)));
        c=mix(c,vec3(1.),hi);
        alb=mix(alb,c,vis);jGlow=mix(jGlow,mix(c*.13,vec3(.85),hi),vis);jMetal*=1.-vis;jH*=1.-vis;roughnessFactor=mix(roughnessFactor,.07,vis);jGloss=mix(jGloss,.35,vis);
        // lid line; it is the whole eye when shut: a happy arch or a blink
        float sl=mix(.6,-1.64,uArc)*u.x,lw=mix(.05,.125,shut);float ld=lw-abs(u.y-up)/sqrt(1.+sl*sl*shut);if(shut>.5){vec2 a0=vec2(-.8,0.);float dm=9.;for(int k=0;k<9;k++){float kx=-.8+.2*float(k);vec2 a1=vec2(kx,mix(-.12-.3*(1.-kx*kx),.34-.82*kx*kx,uArc));if(k>0){vec2 pa=u-a0,ba=a1-a0;dm=min(dm,length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.)));}a0=a1;}ld=lw*(1.-.25*u.x*u.x)-dm;}else ld=min(ld,disc+.02);
        float la=cut(ld)*smoothstep(1.02,.9,o);alb=mix(alb,uDeep*.12,la);jGlow*=1.-la;jGloss*=1.-la*.8;
        float ring=cut(.05-abs(disc))*(1.-shut)*(1.-.6*cover);alb=mix(alb,uDeep*.45,ring*.55*(1.-vis*.5));
      }
    }
  }
  diffuseColor.rgb=alb;
}`;

const BUMP_GLSL = /* glsl */`
if(dot(jBump,jBump)>0.)normal=normalize(normal+normalize(normalMatrix*back(vec3(0.,0.,1.)))*0.+normalMatrix*back(jBump)*(1./length(normalMatrix[0]))*.6);
{ // the thickness of the paint, as a bump
  vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx);float det=dot(sx,r1);float size=length(sx)+length(sy);
  
#ifndef KING
  jHd=vec2(dFdx(jH),dFdy(jH));
#else
  jHd*=jH;
#endif
  vec3 gr=sign(det)*(jHd.x*r1+jHd.y*r2)*uBumpK;float gl=length(gr),mx=abs(det)*1.6;if(gl>mx)gr*=mx/gl;
  normal=normalize(abs(det)*normal-gr);
}`;

// sharp studio lights on top of what the scene reflects: a big soft window up left, a small spark, and a line of sky along the top
const SHINE_GLSL = /* glsl */`
totalEmissiveRadiance+=jGlow;
{vec3 R=inverseTransformDirection(reflect(-jV,normal),viewMatrix);
 vec3 B=normalize(vec3(-.6,.76,.16)),X=normalize(cross(vec3(0.,1.,0.),B)),Y=cross(B,X);float f=dot(R,B);
 if(f>0.){vec2 p=vec2(dot(R,X),dot(R,Y))/f;p.x+=p.y*p.y*.35;vec2 d=abs(p)-vec2(.17,.25);float s=length(max(d,0.))+min(max(d.x,d.y),0.)-.12;totalEmissiveRadiance+=uSunC*mix(1.05,.8,uNight)*jGloss*smoothstep(.035,-.02,s)*(.45+.55*smoothstep(-.35,.35,p.y))*(1.-.35*smoothstep(.02,.0,abs(p.x+.02)-.008));
  p-=vec2(-.2,-.62);totalEmissiveRadiance+=mix(vec3(.8),uSunC,.5)*jGloss*smoothstep(.1,.05,length(p));}
 {float e=clamp(dot(normal,jV),0.,1.);totalEmissiveRadiance+=mix(vec3(.9,.95,1.),uSunC,.5)*jGloss*.5*smoothstep(.2,.3,e)*smoothstep(.46,.36,e)*smoothstep(.74,.95,dot(normalize(normal.xy+1e-5),vec2(.92,.39)));} // a second, thin light along the other side
 float fr=pow(1.-clamp(dot(normal,jV),0.,1.),3.)*(1.-metalnessFactor);totalEmissiveRadiance+=mix(vec3(.55,.75,1.),uSunC*.5,uNight)*jGloss*fr*.3*smoothstep(-.1,.7,R.y);}`;

const head = (king, depth) => `#include <common>\n#define RIPS ${king ? 4 : 2}\n${king ? '#define KING\n' : ''}${depth ? '#define JELLY_SHADOW\n' : ''}`;
const patchVertex = (s, king, depth) => {
  s.vertexShader = s.vertexShader.replace('#include <common>', head(king, depth) + SHAPE_GLSL);
  s.vertexShader = depth ? s.vertexShader.replace('#include <begin_vertex>', 'jelly();vec3 transformed=jPos;')
    : s.vertexShader.replace('#include <beginnormal_vertex>', 'jelly();vec3 objectNormal=jNrm;').replace('#include <begin_vertex>', `vec3 transformed=jPos;
      vEyeL=transpose(mat3(modelMatrix))*(cameraPosition-(modelMatrix*vec4(jPos,1.)).xyz);`);
};
function skinMaterial(u, king) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.13, metalness: 0, envMapIntensity: 0.5 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u); patchVertex(s, king, false);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', head(king) + 'uniform float uBumpK;\n' + FACE_GLSL)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=roughness;\n' + LOOK_GLSL).replace('#include <metalnessmap_fragment>', 'float metalnessFactor=jMetal;').replace('#include <normal_fragment_maps>', BUMP_GLSL).replace('#include <emissivemap_fragment>', SHINE_GLSL);
  };
  m.customProgramCacheKey = () => 'jelly-skin' + king; return m;
}
function shadowMaterial(u, king) {
  const m = new THREE.MeshDepthMaterial(); m.onBeforeCompile = s => { Object.assign(s.uniforms, u); patchVertex(s, king, true); }; m.customProgramCacheKey = () => 'jelly-shadow' + king; return m;
}

// ---------------------------------------------------------------- twinkles round the golden one: a warm halo behind it and seven stars in front, all facing you
let STARS = null;
function starMesh() { const pos = [], a = [], idx = []; for (let i = 0; i < 8; i++) { for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x, y, 0); a.push(i, 0, 0); } idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); } return pack(pos, a, idx); }
const starMaterial = u => new THREE.ShaderMaterial({
  uniforms: { uTime: u.uTime }, transparent: true, depthWrite: false, 
  vertexShader: `attribute vec3 a;uniform float uTime;varying vec2 p;varying float o;
    float h(float n){return fract(sin(n*12.9898)*43758.5453);}
    void main(){float c=uTime*.62+a.x*.377,k=floor(c),t=fract(c),n=a.x*7.1+k*3.3,an=h(n)*6.2832,y=mix(.35,1.85,h(n+1.));o=smoothstep(0.,.8,sin(t*3.1416));
      float r=1.12*sqrt(max(.1,1.-pow(max(0.,y-.7)/1.35,2.)));p=position.xy;float s=o*mix(.26,.46,h(n+2.))*length(modelViewMatrix[0].xyz);
      vec4 v=modelViewMatrix*vec4((h(n)<.5?-1.:1.)*mix(.78,1.1,h(n+4.))*r,y,.55,1.);if(a.x<.5){v=modelViewMatrix*vec4(0.,.85,-.75,1.);s=length(modelViewMatrix[0].xyz)*(2.2+.12*sin(uTime*3.));o=-1.;}else{s*=clamp(-v.z/9.,1.,2.);v.xyz*=1.-.25/max(1.,length(v.xyz));}v.xy+=p*s;gl_Position=projectionMatrix*v;}`,
  fragmentShader: `varying vec2 p;varying float o;void main(){if(o<0.){float l=length(p),e=max(0.,1.-l),ray=.7+.3*sin(atan(p.y,p.x)*14.);gl_FragColor=vec4(1.,.74,.2,min(.9,e*e*3.6*ray));}else{vec2 q=abs(p);float s=max(0.,1.-pow(q.x,.5)-pow(q.y,.5)),g=max(0.,1.-length(p));float k=clamp(s*4.5+g*g*g*.55,0.,1.)*min(1.,o*1.5);gl_FragColor=vec4(mix(vec3(1.,.62,.08),vec3(1.4,1.3,1.),clamp(s*3.,0.,1.)),k);}
    #include <colorspace_fragment>
  }`
});

// ---------------------------------------------------------------- what carries a jelly through the sky: a balloon or a paper lantern on a string (one mesh, one program), or a bubble around it
const RIDE = {}, BUBBLE = { y: 1.06, r: 1.5 };
function rideMesh(kind) { // a = (0 balloon, 1 knot, 2 string, 3 paper, 4 wood, 5 tassel; -; along)
  if (RIDE[kind]) return RIDE[kind];
  const pos = [], nrm = [], a = [], idx = [], grid = (cols, rows, part, f) => { const base = pos.length / 3; for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) { const [x, y, z, nx, ny, nz] = f(c / cols, r / rows); pos.push(x, y, z); nrm.push(nx ?? x, ny ?? y, nz ?? z); a.push(part, 0, 1 - r / rows); } for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const i = base + r * (cols + 1) + c, k = i + cols + 1; idx.push(i, k, i + 1, i + 1, k, k + 1); } };
  // a shape turned round the upright axis: prof(v) = [radius, height] from the top down
  const turned = (cols, rows, part, prof) => grid(cols, rows, part, (u, v) => { const [r, y] = prof(v), [r0, y0] = prof(Math.max(0, v - 0.004)), [r1, y1] = prof(Math.min(1, v + 0.004)), l = Math.hypot(r1 - r0, y1 - y0) || 1, s = Math.sin(u * TAU), c = Math.cos(u * TAU), nr = (y0 - y1) / l, ny = (r1 - r0) / l; return [s * r, y, c * r, s * nr, ny, c * nr]; });
  if (kind === 'balloon') {
    grid(32, 24, 0, (u, v) => [Math.sin(v * Math.PI) * Math.sin(u * TAU), Math.cos(v * Math.PI), Math.sin(v * Math.PI) * Math.cos(u * TAU)]);
    grid(12, 3, 1, (u, v) => { const r = [0.03, 0.05, 0.1, 0.085][Math.round(v * 3)]; return [Math.sin(u * TAU) * r, 0.05 - v * 0.13, Math.cos(u * TAU) * r]; }); // the knot
  } else {
    turned(40, 60, 3, v => { const y = 1 - 2 * v, rib = Math.abs(Math.sin(v * Math.PI * 8)); return [0.3 + 0.52 * Math.pow(Math.max(0, 1 - Math.abs(y) ** 2.4), 0.62) + 0.022 * rib, 0.98 + y * 0.62]; });
    const line = (pts, v) => { const k = Math.min(pts.length - 2, Math.floor(v * (pts.length - 1))), f = v * (pts.length - 1) - k; return [0, 1].map(i => pts[k][i] + (pts[k + 1][i] - pts[k][i]) * f); }, cap = (y, h, r) => turned(24, 10, 4, v => line([[0, y + h], [r * 0.9, y + h], [r, y + h * 0.75], [r, y + h * 0.25], [r * 0.9, y], [0, y]], v)); cap(1.57, 0.11, 0.33); cap(0.27, 0.11, 0.33);
    grid(20, 8, 4, (u, v) => { const t = v * TAU, s = u * Math.PI, R = 0.13 + 0.022 * Math.cos(t); return [Math.cos(s) * R, 1.66 + Math.sin(s) * R, 0.022 * Math.sin(t), Math.cos(s) * Math.cos(t), Math.sin(s) * Math.cos(t), Math.sin(t)]; }); // a ring on top
    turned(12, 20, 5, v => line([[0, 0.3], [0.06, 0.25], [0.03, 0.19], [0.075, 0.12], [0.09, 0.02], [0, 0]], v));
  }
  grid(6, 14, 2, (u, v) => [Math.sin(u * TAU), 0, Math.cos(u * TAU)]);
  const g = pack(pos, a, idx, nrm); g.boundingSphere.center.y = 3; g.boundingSphere.radius = 2.4; return RIDE[kind] = g;
}
function rideMaterial(u) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.12 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 a;uniform vec3 uKnot,uGrip;uniform vec2 uTilt;varying vec3 vStr;vec3 bN;
      vec3 bal(){vStr=vec3(a.x,a.z,position.y);
        if(a.x<1.5||a.x>2.5){vec3 p=position,n=normal;if(a.x<.5){float k=p.y<0.?1.-.16*p.y*p.y:1.;n=normalize(vec3(p.x,p.y*.86,p.z));p=vec3(p.x*k*.72,p.y*(p.y<0.?.95:.8)+.98,p.z*k*.72);}else if(a.x<1.5)n=normalize(vec3(p.x,.02,p.z));
          p.xz+=uTilt*p.y;p.y-=dot(uTilt,uTilt)*.4*p.y;bN=n;return p+uKnot;}
        float t=a.z;vec3 M=mix(uGrip,uKnot,.5)+vec3(uTilt.x*-.35,0.,uTilt.y*-.35);bN=position;return mix(mix(uGrip,M,t),mix(M,uKnot,t),t)+position*.017;}`)
      .replace('#include <beginnormal_vertex>', 'vec3 bP=bal();vec3 objectNormal=bN;').replace('#include <begin_vertex>', 'vec3 transformed=bP;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vStr;uniform vec3 uCol,uSunV,uSunC;uniform float uTime,uNight;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vStr.x<2.5?roughness:vStr.x<3.5?.75:.45;')
      .replace('#include <color_fragment>', `float jGloss=1.;vec3 jV=normalize(vViewPosition),jGlow;{vec3 n=normalize(vNormal);float nv=clamp(dot(n,jV),0.,1.),aw=clamp(.5-.5*dot(n,uSunV),0.,1.);
        if(vStr.x<1.5){diffuseColor.rgb=mix(mix(uCol,vec3(1.),.45),uCol,smoothstep(0.,.6,nv));jGlow=uCol*(aw*aw*.6*uSunC+.05+.12*uNight*(1.-nv));}
        else if(vStr.x<2.5){diffuseColor.rgb=vec3(.95,.92,.85);jGloss=0.;jGlow=vec3(.12);}
        else if(vStr.x<3.5){ // paper with bamboo hoops, lit from inside by a small flame low in the middle
          float hoop=smoothstep(.16,.03,abs(fract(vStr.y*8.+.5)-.5)),low=smoothstep(1.55,.5,vStr.z),fl=1.+.05*sin(uTime*2.7)+.03*sin(uTime*4.3+1.);
          diffuseColor.rgb=uCol*.75*(1.-.45*hoop);jGloss=0.;jGlow=(uCol*(.38+.5*nv)+vec3(1.1,.62,.2)*pow(nv,2.5)*(.35+.65*low))*fl*(1.-.5*hoop)*mix(.62,1.,uNight);}
        else if(vStr.x<4.5){diffuseColor.rgb=vec3(.42,.1,.03);jGloss=.35;jGlow=vec3(.05,.012,.004);}
        else{diffuseColor.rgb=vec3(.95,.5,.08);jGloss=.1;jGlow=vec3(.16,.07,.01);}}`)
      .replace('#include <emissivemap_fragment>', SHINE_GLSL);
  };
  m.customProgramCacheKey = () => 'jelly-ride'; return m;
}
// a soap or air bubble: almost nothing in the middle, rainbow film towards the edge, a window and a small spark mirrored in it
const bubbleMaterial = u => new THREE.ShaderMaterial({
  uniforms: u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  vertexShader: `uniform vec4 uWob;uniform float uTime;varying vec3 vN,vP,vO;
    float w(vec3 q){return 1.+.016*sin(q.y*3.+uTime*1.9)+.013*sin(q.x*4.-uTime*1.5+q.z*2.)+uWob.z*(q.y*q.y-.4)+dot(uWob.xy,q.xz)*.35;}
    void main(){vec3 q=position,n=normalize(q-.5*((w(normalize(q+vec3(.03,0.,0.)))-w(q))*vec3(33.,0.,0.)+(w(normalize(q+vec3(0.,.03,0.)))-w(q))*vec3(0.,33.,0.)));vec4 p=modelViewMatrix*vec4(q*w(q)*${BUBBLE.r}+vec3(0.,${BUBBLE.y},0.),1.);vO=q;vN=normalMatrix*n;vP=-p.xyz;gl_Position=projectionMatrix*p;}`,
  fragmentShader: `uniform vec3 uSunC,uSunV;uniform float uTime,uNight;varying vec3 vN,vP,vO;
    void main(){vec3 n=normalize(vN),v=normalize(vP);float nv=clamp(dot(n,v),0.,1.),f=pow(1.-nv,2.6);vec3 R=reflect(-v,n);
      float t=2.2+1.6*vO.y+.55*sin(vO.x*3.+uTime*.5+vO.y*2.)+2.4*(1.-nv);vec3 film=.55+.45*cos(6.2832*(t*vec3(.42,.5,.6)+vec3(0.,.33,.62)));film=mix(vec3(.55,.85,1.),film,.7);
      vec3 c=film*(f*.55+.018)*mix(1.,.75,uNight);
      vec3 B=normalize(vec3(-.55,.62,.56)),X=normalize(cross(vec3(0.,1.,0.),B)),Y=cross(B,X);float d=dot(n,B);vec2 p=vec2(dot(n,X),dot(n,Y))/max(d,.05);p.x+=p.y*p.y*.5;vec2 q=abs(p)-vec2(.1,.2);float win=smoothstep(.06,-.03,length(max(q,0.))-.06)*step(0.,d);
      c+=uSunC*win*.42;c+=vec3(.6)*smoothstep(.055,.025,length(n.xy-vec2(-.34,.22)*1.35));                   // window and spark
      c+=film*uSunC*.3*smoothstep(.86,.97,dot(n,normalize(vec3(.55,-.62,.46))))*smoothstep(.02,.3,nv);      // the same window seen through, on the far side
      float a=clamp(f*.4+win*.6,0.,.9);gl_FragColor=vec4(c,a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
});

// ---------------------------------------------------------------- the king's paint: finished splashes are kept in one pair of textures, moving ones are drawn over a copy of it; nothing is drawn when nothing moves
const RUNNING = 10, MAP = 768;
class KingPaint {
  constructor(seed) {
    const make = () => new THREE.WebGLRenderTarget(MAP, MAP, { count: 2, depthBuffer: false });
    this.kept = make(); this.shown = make(); this.shown.scissorTest = true; this.area = [0, 0, MAP, MAP]; this.turn = 0; for (const t of [this.kept, this.shown]) t.textures[1].type = THREE.HalfFloatType; this.wipe = true; this.dirty = true; this.keep = []; this.live = [];
    const vertexShader = 'uniform vec4 uRect;out vec2 p;void main(){p=mix(uRect.xy,uRect.zw,position.xy);gl_Position=vec4(p,0.,1.);}', layers = 'layout(location=0) out vec4 oC;layout(location=1) out vec4 oH;';
    const mat = (uniforms, fragmentShader, blend) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, vertexShader, fragmentShader, depthTest: false, depthWrite: false, transparent: true, ...(blend ? { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } : { blending: THREE.NoBlending }) });
    const quad = new THREE.BufferGeometry(); quad.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3)); quad.setIndex([0, 1, 2, 0, 2, 3]);
    this.scene = new THREE.Scene(); this.cam = new THREE.Camera(); const mesh = m => { const o = new THREE.Mesh(quad, m); o.frustumCulled = false; o.visible = false; this.scene.add(o); return o; };
    this.copy = mesh(mat({ uRect: { value: new THREE.Vector4(-1, -1, 1, 1) }, tC: { value: this.kept.textures[0] }, tH: { value: this.kept.textures[1] } }, `in vec2 p;uniform sampler2D tC,tH;${layers}void main(){ivec2 i=ivec2(gl_FragCoord.xy);oC=texelFetch(tC,i,0);oH=texelFetch(tH,i,0);}`)); this.copy.renderOrder = -1;
    this.stamps = Array.from({ length: RUNNING }, () => mesh(mat({ uRect: { value: new THREE.Vector4() }, uSeed: seed, uSpN: { value: 1 }, uSp: { value: [new THREE.Vector4()] }, uSpC: { value: [new THREE.Vector4()] }, uBl: { value: Array.from({ length: BLOBS }, () => new THREE.Vector4()) } },
      `in vec2 p;uniform float uSeed;${layers}${ROUGH_GLSL}${MAP_GLSL}${splatGLSL(1)}void main(){vec3 q=normalize(rough(fromMap(p)));float f=splat(q,0),m=smoothstep(.93,1.07,f);if(m<=0.)discard;float h=thick(f);oC=vec4(uSpC[0].rgb*mix(.7,1.,smoothstep(0.,.5,h))*m,m);oH=vec4(h*m,0.,0.,m);}`, true)));
  }
  // the part of the map a splash can reach
  fit(p, M) { const u = M.material.uniforms, S = u.uSp.value[0], B = u.uBl.value, R = u.uRect.value; let x0 = 1, y0 = 1, x1 = -1, y1 = -1; const at = (x, y, z, r) => { const l = 1 / Math.hypot(x, y, z), k = 1 / Math.sqrt(Math.max(0.12, 2 * (1 + z * l))), w = (r * 1.7 + 0.06) * Math.max(0.75, k); x *= l * k; y *= l * k; x0 = Math.min(x0, x - w); x1 = Math.max(x1, x + w); y0 = Math.min(y0, y - w); y1 = Math.max(y1, y + w); if (z * l < -0.75) { x0 = y0 = -1; x1 = y1 = 1; } };
    at(S.x, S.y, S.z, S.w); for (const b of B) if (b.w > 0) at(b.x, b.y, b.z, b.w); else if (b.w < 0) { const len = (-b.w % 1) * 2, q = Math.floor(-b.w) * 0.006; for (let i = 0; i <= 3; i++) { const y = Math.max(-0.99, Math.min(0.99, b.y - len * i / 3)), c = Math.sqrt(1 - y * y); at(b.x * c, y, b.z * c, q); } } R.set(Math.max(-1, x0), Math.max(-1, y0), Math.min(1, x1), Math.min(1, y1)); }
  put(i, p, lay) { const M = this.stamps[i], u = M.material.uniforms; lay(p, u.uSp.value[0], u.uBl.value, 0); u.uSpC.value[0].set(p.r, p.g, p.b, p.age); this.fit(p, M); M.visible = true; M.renderOrder = i; }
  draw(renderer, lay) {
    if (!this.dirty) return; if (!this.wipe && !this.keep.length && this.live.every(p => p.age > 0.5) && this.turn++ % 3) return; this.dirty = false; // slow drips do not need every frame
    const was = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel(), auto = renderer.autoClear, sh = renderer.shadowMap.autoUpdate, need = renderer.shadowMap.needsUpdate, info = renderer.info.autoReset, col = renderer.getClearColor(new THREE.Color()).clone(), al = renderer.getClearAlpha();
    renderer.autoClear = false; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false; renderer.info.autoReset = false;
    const only = (list, copy) => { this.copy.visible = copy; for (const m of this.stamps) m.visible = false; list.forEach((p, i) => this.put(i, p, lay)); };
    const full = this.wipe; if (this.wipe) { this.wipe = false; renderer.setRenderTarget(this.kept); renderer.setClearColor(0, 0); renderer.clear(); renderer.setClearColor(col, al); }
    while (this.keep.length) { only(this.keep.splice(0, RUNNING), false); renderer.setRenderTarget(this.kept); renderer.render(this.scene, this.cam); }
    // only the part that changed now or the last time
    only(this.live, true); let [x0, y0, x1, y1] = full ? [0, 0, MAP, MAP] : this.area; const now = [MAP, MAP, 0, 0]; for (const m of this.stamps) if (m.visible) { const q = m.material.uniforms.uRect.value; now[0] = Math.min(now[0], Math.floor((q.x + 1) / 2 * MAP)); now[1] = Math.min(now[1], Math.floor((q.y + 1) / 2 * MAP)); now[2] = Math.max(now[2], Math.ceil((q.z + 1) / 2 * MAP)); now[3] = Math.max(now[3], Math.ceil((q.w + 1) / 2 * MAP)); }
    this.area = now; x0 = Math.min(x0, now[0]); y0 = Math.min(y0, now[1]); x1 = Math.max(x1, now[2]); y1 = Math.max(y1, now[3]); if (x1 > x0) this.shown.scissor.set(x0, y0, x1 - x0, y1 - y0);
    renderer.setRenderTarget(this.shown); renderer.render(this.scene, this.cam);
    renderer.setRenderTarget(was, face, mip); renderer.autoClear = auto; renderer.shadowMap.autoUpdate = sh; renderer.shadowMap.needsUpdate = need; renderer.info.autoReset = info;
  }
}

// ---------------------------------------------------------------- moods: numbers the face glides between
//            open L, R, arch, pupil | mouth half width, drop, smile, rise | y, x, slant, tongue | brow height, uneven, slope
const MOODS = {
  happy: [1, 1, 0, 1, 0.235, 0.27, 0.1, 0, -0.03, 0, 0, 0, 0, 0, 0],
  cheeky: [1, 0.55, 0, 0.95, 0.2, 0.1, 0.12, 0, -0.03, 0.05, 0.16, 1, 0.12, -0.5, 0.12],
  giggle: [0, 0, 1, 1, 0.3, 0.36, 0.11, 0, -0.01, 0, 0, 0, 0.16, 0, -0.05],
  wow: [1.08, 1.08, 0, 0.86, 0.13, 0.17, 0, 0.13, -0.1, 0, 0, 0, 0.34, 0, -0.08],
  sleepy: [0.34, 0.34, 0, 0.95, 0.1, 0.055, 0.03, 0.035, -0.06, 0, 0, 0, -0.05, 0, -0.16]
};
const KING_MOODS = {
  happy: [1, 0.9, 0, 1, 0.33, 0.27, 0.13, 0, -0.1, 0, 0, 0, 0.04, 0.3, 0],
  cheeky: [1, 0.45, 0, 0.95, 0.29, 0.1, 0.15, 0, -0.09, 0.04, 0.14, 1.25, 0.12, -0.6, 0.12],
  giggle: [0, 0, 1, 1, 0.38, 0.37, 0.15, 0, -0.08, 0, 0, 0, 0.14, 0, -0.05],
  wow: [1.1, 1.1, 0, 0.78, 0.18, 0.24, 0, 0.13, -0.17, 0, 0, 0, 0.32, 0, -0.08],
  sleepy: [0.34, 0.34, 0, 0.95, 0.12, 0.06, 0.03, 0.035, -0.12, 0, 0, 0, -0.05, 0, -0.16],
  full: [1.12, 1.12, 0, 0.6, 0.11, 0.035, 0.07, 0.03, -0.12, 0, 0, 0, 0.3, 0.1, -0.22] // lips pressed together, cheeks blown up, both eyes on his own nose
};
const FACE_N = 15, D2 = (x, y) => { const z = Math.sqrt(Math.max(0, 1 - x * x - y * y)); return [x, y, z]; };
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const v0 = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), q0 = new THREE.Quaternion(), c0 = new THREE.Color(), WHITE = new THREE.Color('#fff');
const rng = s => { let a = (Math.imul(s + 11, 2654435761) ^ 0x9e3779b9) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
// damped springs kept in arrays: x, v; w = speed, z = damping: squash, oval, belly, twist, lean x z, top x z, balloon x z
const SW = [17, 21, 25, 13, 11.5, 11.5, 15, 15, 5, 5], SZ = [0.12, 0.1, 0.12, 0.14, 0.13, 0.13, 0.1, 0.1, 0.25, 0.25];
const ACC = [['#ff4d8d', '#ffe14a'], ['#28c8e8', '#ff6fae'], ['#ffd21a', '#ff5a4a'], ['#ff5a3c', '#ffe9a0'], ['#8a5bff', '#ffd23e'], ['#fff4f8', '#ffb400']], paintOf = (c, col) => { c.set(col); return c.setRGB(c.r ** 1.6, c.g ** 1.6, c.b ** 1.6); };
// where the king's body is looked at to know how much of it is painted: evenly spread directions, without his seat and his back
const PROBES = []; for (let i = 0; i < 260; i++) { const y = 1 - (i + 0.5) / 130, q = Math.sqrt(1 - y * y), t = i * 2.39996; if (y > -0.72 && y < 0.9 && Math.cos(t) * q > -0.25) PROBES.push([Math.sin(t) * q, y, Math.cos(t) * q]); }

export const makeJelly = (o = {}) => make(o, false), makeKing = ({ seed = 1 } = {}) => make({ seed }, true);
let warmed = false;
function make({ colour = 'pink', seed = 0 }, king) {
  const vec4s = n => Array.from({ length: n }, () => new THREE.Vector4()), U = v => ({ value: v }), RIPS = king ? 4 : 2;
  const u = {
    uBody: U(new THREE.Vector4()), uBody2: U(new THREE.Vector4()), uDef: U(new THREE.Vector4(1, 0, 0, 0)), uLean: U(new THREE.Vector4()), uRip: U(vec4s(RIPS)), uRipT: U(new THREE.Vector4()),
    uTop: U(new THREE.Vector4()), uTop2: U(new THREE.Vector4()), uEye: U(vec4s(3)), uHand: U([new THREE.Vector3(), new THREE.Vector3()]), uArm: U(king ? 0.225 : 0.19), uAcc: U(new THREE.Vector4(0, 1, 0, 1)), uAcc2: U(new THREE.Vector4()), uPuff: U(0),
    uBumpK: U(king ? 0.045 : 0.06), uPal: U(Array.from({ length: 6 }, () => new THREE.Color())),
    uBase: U(new THREE.Color()), uDeep: U(new THREE.Color()), uEdge: U(new THREE.Color()), uTrim: U(new THREE.Color()), uIris: U(new THREE.Color()), uSunV: U(new THREE.Vector3()), uLook: U(new THREE.Vector3(0, 0.2, 6)), ...LIGHT,
    uMouth: U(new THREE.Vector4()), uMouth2: U(new THREE.Vector4()), uBrow: U(new THREE.Vector4()), uMark: U(new THREE.Vector4()), uFace: U(new THREE.Vector2()), uOpen: U(new THREE.Vector2(1, 1)),
    uTime: U(0), uSeed: U(0), uArc: U(0), uPupil: U(1), uCheek: U(0), uGold: U(0)
  };
  const store = king ? new KingPaint(u.uSeed) : null;
  if (king) Object.assign(u, { uPaintC: U(store.shown.textures[0]), uPaintH: U(store.shown.textures[1]) }); else Object.assign(u, { uSp: U(vec4s(PAINT)), uSpC: U(vec4s(PAINT)), uBl: U(vec4s(PAINT * BLOBS)), uSpN: U(0) });
  const group = new THREE.Group(), body = new THREE.Mesh(mesh(king ? 'crown' : 'none'), skinMaterial(u, king)); body.customDepthMaterial = shadowMaterial(u, king); body.castShadow = body.receiveShadow = true; group.add(body);
  if (king) body.onBeforeRender = r => store.draw(r, layPaint);
  const rides = {}; let ub = null, stars = null, ride = '';
  const x = new Float64Array(10), v = new Float64Array(10), face = new Float64Array(FACE_N), hand = new Float64Array(6), handV = new Float64Array(6), aim = new Float64Array(6), body0 = new THREE.Vector3(), moods = king ? KING_MOODS : MOODS, soft = king ? 0.5 : 1;
  const want = { look: null, mood: 'happy', wave: 0, hold: false }, lookAt = new THREE.Vector3(), lookNow = new THREE.Vector3(0, 0.2, 6), last = new THREE.Vector3(), lastV = new THREE.Vector3();
  const centre = new THREE.Vector3(0, 0.88, 0), splashes = [], bare = new Set(), used = []; let cy = 0.7, ripN = 0, born = false, blink = 1, blinkT = -1, gig = 0, hits = 0, clap = -1, clapNext = 4, glance = 0, gx = 0, gy = 0, ph = 0, waveNow = 0, holdNow = 0, dx = 1, tuck = 0, flying = false;
  let worn = 'none', accX = 0, accV = 0, hop = 0, hopV = 0, lev = 0, levNow = 0, drip = 0;

  function reset(colour = 'pink', seed = 0) {
    if (king) { seed = typeof colour === 'number' ? colour : seed; colour = 'king'; }
    const r = rng(seed), look = LOOKS[colour], base = look ? look.base ?? COLOURS[colour] : colour, gold = colour === 'golden';
    u.uGold.value = +gold; if (gold) sparkle(); if (stars) stars.visible = gold;
    u.uBase.value.set(base);
    if (look) { u.uDeep.value.set(look.deep); u.uEdge.value.set(look.edge); u.uTrim.value.set(look.trim); u.uIris.value.set(look.iris); }
    else { u.uDeep.value.set(base).multiplyScalar(0.55); u.uEdge.value.set(base).lerp(WHITE, 0.5); u.uTrim.value.set('#fff0b8'); u.uIris.value.set('#4a3020'); }
    for (const k of king ? ['uBase', 'uDeep', 'uTrim'] : ['uBase', 'uDeep']) { const c = u[k].value; c.setRGB(c.r ** 1.55 * 0.9, c.g ** 1.55 * 0.9, c.b ** 1.55 * 0.9); } // the light and the tone mapping wash colours out: start deeper
    const tall = 0.94 + r() * 0.12, wide = 0.95 + r() * 0.09, flat = 0.26 + r() * 0.1, dome = 0.02 + r() * 0.12;
    u.uBody.value.set(dome, flat, 0.42 + r() * 0.3, -0.1 + r() * 0.22); u.uBody2.value.set(wide, wide * 0.93, 1.8 * tall / (2 - flat + dome), 0); if (king) { u.uBody.value.set(0.04, 0.3, 0.42, 0.16); u.uBody2.value.set(0.92, 0.87, 1.03, 0); } cy = u.uBody2.value.z * (1 - u.uBody.value.y); body0.copy(u.uBody2.value);
    // eyes: two mostly, sometimes one big one or three
    const k = king ? 0 : r(), E = u.uEye.value, n = k < 0.62 ? 2 : k < 0.81 ? 1 : 3, put = (i, x, y, s) => E[i].set(...D2(x, y), s); E[2].set(0, 0, 1, 0);
    if (king) { put(0, -0.235, 0.43, 0.185); put(1, 0.255, 0.445, 0.235); } // one eye clearly bigger than the other
    else if (n === 2) { const s = 0.205 + r() * 0.05, gap = s + 0.07 + r() * 0.05, y = 0.36 + r() * 0.06; put(0, -gap, y, s); put(1, gap, y, s * (r() < 0.25 ? 0.86 : 1)); }
    else if (n === 1) { put(0, 0, 0.41, 0.315 + r() * 0.04); E[1].set(0, 0, 1, 0); }
    else { const s = 0.165 + r() * 0.02; put(0, -0.35, 0.33, s); put(1, 0.35, 0.33, s); put(2, 0, 0.5, s * 1.12); }
    u.uBrow.value.w = n === 3 ? 0 : 0.85;
    // on the head: nothing, horns, ears, two antennae, one antenna
    const t = Math.floor(r() * 6), T = u.uTop.value, P = u.uTop2.value;
    if (t === 0) T.set(0, 0, 0, 0); else if (t === 1 || t === 5) { T.set(1, 0.3 + r() * 0.14, 0.15 + r() * 0.03, 0); P.set(0.62 + r() * 0.15, r() < 0.5 ? -0.12 : 0.1, 0, 1); }
    else if (t === 2) { T.set(2, 0.4 + r() * 0.12, 0.2 + r() * 0.05, 0); P.set(0.75, 0.05, 0, 1.2); }
    else if (t === 3) { T.set(3, 0.32 + r() * 0.12, 0.042, 0.1 + r() * 0.03); P.set(0.42, 0.14, 0, 0.8); }
    else { T.set(3, 0.36 + r() * 0.12, 0.05, 0.13 + r() * 0.03); P.set(0, 0, 1, 0); }
    const f = r(); u.uMark.value.set(f < 0.3 ? 1 : f < 0.62 ? 2 : 0, [1, 2, 0, 2][Math.floor(r() * 4)], 0, 0); u.uCheek.value = r() < 0.75 ? 0.42 : 0; u.uSeed.value = r() * 10; ph = r() * 20; dx = r() < 0.5 ? -1 : 1;
    x.fill(0); v.fill(0); handV.fill(0); born = false; flying = false; tuck = 0; gig = 0; blinkT = -1; blink = 1 + r() * 3; clap = -1; clapNext = 2 + r() * 14; want.mood = 'happy'; want.wave = 0; want.hold = false; want.look = null; waveNow = holdNow = 0; for (const w of u.uRip.value) w.w = 0;
    if (king) { u.uMark.value.set(0, 1, 0, 0); u.uCheek.value = 0.4; clapNext = 1e9; } else dress(rng(seed * 7 + 3), n, t, gold, colour);
    hits = lev = levNow = hop = hopV = 0; accX = 1; accV = 0; u.uPuff.value = 0;
    for (let i = 0; i < FACE_N; i++) face[i] = moods.happy[i]; clean(); balloon(false);
  }
  // about six in ten wear something; r is a row of its own, so that a seed keeps the shape and face it had in version 1
  function dress(r, eyes, top, gold, colour) {
    const own = ['pink', 'blue', 'yellow', 'orange', 'purple'].indexOf(colour), list = ACC.filter((_, i) => i !== own), pick = r(), c = list[Math.floor(r() * list.length)], // never in the jelly's own colour
      side = r() < 0.5 ? -1 : 1, A = u.uAcc.value, P = u.uPal.value; worn = gold || pick < 0.4 ? 'none' : pick < 0.56 ? 'hat' : pick < 0.7 ? 'bow' : pick < 0.84 ? 'flower' : 'glasses';
    if (worn === 'glasses') { if (eyes === 3) worn = 'bow'; else if (eyes === 1) worn = 'monocle'; } if (worn === 'hat' && top === 4) worn = 'flower'; // the antenna stands where the hat would be
    const mid = top === 1 || top === 2 || top === 5; // horns and ears are at the sides: between them
    if (worn === 'hat') A.set(mid || top === 3 ? 0 : side * 0.3, 1, 0.12, 1); else if (worn === 'bow') A.set(mid ? 0 : side * 0.52, 0.85, mid ? 0.34 : 0.3, 1.15); else if (worn === 'flower') A.set(mid ? side * 0.16 : side * 0.6, 0.82, 0.4, 1.1); v0.set(A.x, A.y, A.z).normalize(); A.x = v0.x; A.y = v0.y; A.z = v0.z; u.uAcc2.value.z = worn === 'hat' ? 0.25 : 0; u.uAcc.size = A.w;
    P[0].set(c[0]); P[1].set(c[1]); P[2].set('#ffc21a'); P[3].set('#fffaf0'); P[4].set('#3f9a2a'); P[5].set('#ff5a3c'); for (let i = 0; i < 2; i++) P[i].setRGB(P[i].r ** 1.35, P[i].g ** 1.35, P[i].b ** 1.35); body.geometry = mesh(worn);
  }
  if (king) { const P = u.uPal.value, A = u.uAcc.value; ['#18c8c0', '#ff9a1e', '#ffc21a', '#fff1d8', '#7a1fd0', '#28d0ff'].forEach((c, i) => P[i].set(c)); v0.set(0.1, 1, -0.02).normalize(); A.set(v0.x, v0.y, v0.z, 1); u.uAcc.size = 1.1; u.uAcc2.value.z = 0.4; }
  function clean() { splashes.length = 0; if (!king) return void (u.uSpN.value = 0); used.length = 0; hits = lev = 0; bare.clear(); for (let i = 0; i < PROBES.length; i++) bare.add(i); store.keep.length = store.live.length = 0; store.wipe = store.dirty = true; }
  function push(px, py, pz) {
    const m = Math.min(1.4, Math.hypot(px, py, pz)); if (m < 1e-4) return; const g = king ? 0.62 : 1, h = Math.hypot(px, pz);
    v[4] += px * 6.5 * g; v[5] += pz * 6.5 * g; v[0] += (py * 4.2 - h * 3.1) * g; v[1] += (Math.abs(pz) - Math.abs(px)) * 3.9 * g; v[2] += m * 2.8 * g; v[3] += px * 3.4 * dx * g; v[6] -= px * 5; v[7] -= pz * 5; accV += m * 2.5; if (king) hopV += 1.1 * m;
    const i = ripN++ % RIPS, w = u.uRip.value[i]; w.set(-px / m, -py / m, -pz / m, (king ? 0.115 : 0.1) * m); w.y = Math.max(w.y, -0.4); const l = Math.hypot(w.x, w.y, w.z) || 1; w.x /= l; w.y /= l; w.z /= l; u.uRipT.value.setComponent(i, 0);
  }
  function splat(P0, col, s, quiet) {
    const P = { x: P0.x, y: P0.y, z: P0.z, s, r: col.r, g: col.g, b: col.b, age: 0, parts: [] }, turn = Math.random() * TAU;
    if (Math.abs(P.y) < 0.9) t1.set(-P.z, 0, P.x).normalize(); else t1.set(0, P.z, -P.y).normalize(); t2.crossVectors(v0.set(P.x, P.y, P.z), t1);
    for (let k = 0; k < 7; k++) { const h = Math.random(), h2 = Math.random(), an = (k + h * 0.75) * 0.8976 + turn; P.parts.push({ x: t1.x * Math.cos(an) + t2.x * Math.sin(an), y: t1.y * Math.cos(an) + t2.y * Math.sin(an), z: t1.z * Math.cos(an) + t2.z * Math.sin(an), far: s * (0.78 + 0.85 * h2), r: s * (0.44 - 0.27 * h2) * (0.8 + 0.4 * h), long: (0.3 + 0.95 * h) * (0.55 + s) * (quiet ? 0.6 : 1), wait: 0.15 + 0.3 * h2, run: (0.28 + 0.35 * h) * (king ? 1.7 : 1) }); }
    splashes.push(P); if (king) { store.dirty = true; if (splashes.length > RUNNING) settle(); cover(P); } return P;
  }
  function splash(p, col, size = 0.5) {
    const b = u.uBody2.value; v0.set(p.x / b.x, (p.y - cy) / (p.y > cy ? 1.8 - cy : cy), p.z / b.y).normalize(); paintOf(c0, col); if (king) { used.push(c0.clone()); if (used.length > 6) used.shift(); }
    if (!king && splashes.length >= PAINT) splashes.shift(); splat(v0, c0, king ? 0.15 + 0.19 * clamp(size, 0, 1) : 0.2 + 0.24 * clamp(size, 0, 1)); gig = king ? 1.15 : 1.7; hits++;
  }
  function settle() { const p = splashes.shift(); p.age = Math.max(p.age, 0.6); store.keep.push(p); }
  // which probes a finished splash will have covered
  function cover(P) { for (const i of bare) { const q = PROBES[i]; let f = 0; const add = (x, y, z, r, k) => { const e = Math.max(0, 1 - ((q[0] - x) ** 2 + (q[1] - y) ** 2 + (q[2] - z) ** 2) / (4 * r * r)); f += e * e * 1.7778 * k; }; add(P.x, P.y, P.z, P.s, 1.25); if (f < 0.05) continue; for (const a of P.parts) { const x = P.x + a.x * a.far, y = P.y + a.y * a.far, z = P.z + a.z * a.far, l = Math.hypot(x, y, z); add(x / l, y / l, z / l, a.r, 1); } if (f > 1.02) bare.delete(i); } }
  // paint creeps over what is still bare, so that the king looks exactly as full of paint as the game says
  function fill(dt) {
    drip -= dt; if (drip > 0) return; const free = PROBES.length * (1 - lev ** 1.6) + (lev >= 0.999 ? -1 : 0); if (bare.size <= free || !bare.size) return; drip = lev > 0.9 ? 0.05 : 0.11;
    let best = null, bv = -9; let k = 0; for (const i of bare) { const q = PROBES[i], w = q[2] + q[1] * 0.4 + Math.sin(i * 12.9 + hits) * 0.9; if (w > bv) { bv = w; best = q; } k++; } const c = used.length ? used[Math.floor(Math.random() * used.length)] : paintOf(c0, PAINTS[k % PAINTS.length]); splat({ x: best[0], y: best[1], z: best[2] }, c, 0.19 + 0.06 * Math.random(), true);
  }
  function layPaint(p, S, B, o) {
    const grow = 1 - Math.exp(-p.age * 22) * Math.cos(p.age * 26); S.set(p.x, p.y, p.z, p.s * grow);
    for (let k = 0; k < 7; k++) {
      const q = p.parts[k], f = q.far * grow; let x = p.x + q.x * f, y = p.y + q.y * f, z = p.z + q.z * f; const l = 1 / Math.hypot(x, y, z); x *= l; y *= l; z *= l; B[o + k].set(x, y, z, q.r);
      if (k < 5) { const len = q.long * (1 - Math.exp(-Math.max(0, p.age - q.wait) * q.run)), m = 1 / (Math.hypot(x, z) + 1e-4); B[o + 7 + k].set(x * m, y, z * m, -(Math.round(Math.max(0.028, q.r * 0.36) / 0.004) + clamp(len / 2, 0.0005, 0.999))); }
    }
  }
  function sparkle() { if (!stars) { stars = new THREE.Mesh(STARS ??= starMesh(), starMaterial(u)); stars.renderOrder = 3; stars.visible = false; group.add(stars); } }
  function carrier(kind) {
    if (rides[kind]) return rides[kind]; let m;
    if (kind === 'bubble') { m = new THREE.Mesh(RIDE.bubble ??= new THREE.SphereGeometry(1, 48, 32), bubbleMaterial({ uWob: U(new THREE.Vector4()), uTime: u.uTime, uSunV: u.uSunV, ...LIGHT })); m.frustumCulled = false; m.renderOrder = 2; }
    else { ub ??= { uKnot: U(new THREE.Vector3()), uGrip: U(new THREE.Vector3()), uTilt: U(new THREE.Vector2()), uCol: U(new THREE.Color()), uSunV: u.uSunV, uTime: u.uTime, ...LIGHT }; m = new THREE.Mesh(rideMesh(kind), rideMaterial(ub)); }
    m.visible = false; group.add(m); return rides[kind] = m;
  }
  function balloon(on, col = '#ff4d6d', kind = 'balloon') {
    ride = on ? kind === 'bubble' || kind === 'lantern' ? kind : 'balloon' : ''; if (on) { carrier(ride); if (ride !== 'bubble') ub.uCol.value.set(COLOURS[col] ?? col); } for (const k in rides) rides[k].visible = k === ride;
  }
  function set(o) {
    if ('look' in o) { if (o.look) { lookAt.copy(o.look); want.look = lookAt; } else want.look = null; }
    if (o.mood && moods[o.mood]) want.mood = o.mood; if ('wave' in o) want.wave = o.wave; if ('hold' in o) { want.hold = o.hold; if (o.hold) flying = true; }
  }

  function update(dt, time, camera) {
    if (dt <= 0) return; const t = time + ph, S = group.scale.x || 1; u.uTime.value = t % 1000;
    levNow += (lev - levNow) * (1 - Math.exp(-dt * 4)); if (king) fill(dt);
    const tense = king ? THREE.MathUtils.smoothstep(levNow, 0.72, 1) : 0, inside = ride === 'bubble';
    gig = Math.max(0, gig - dt); let mood = want.mood; if (king) { if (lev > 0.93 || mood === 'full') mood = 'full'; else if (gig > 0) mood = ['giggle', 'wow', 'giggle', 'cheeky'][hits % 4]; } else if (gig > 0) mood = gig > 1.57 ? 'wow' : 'giggle'; // a blink of surprise, then the laugh
    const laugh = mood === 'giggle' ? 1 : 0;
    // being carried about: the jelly lags behind its own movement
    q0.copy(group.quaternion).invert(); v0.copy(group.position).sub(last).divideScalar(dt * S); last.copy(group.position); const speed = v0.length(); v0.applyQuaternion(q0);
    if (born && speed < 30) { const ax = v0.x - lastV.x, ay = v0.y - lastV.y, az = v0.z - lastV.z; v[4] -= ax * 0.55; v[5] -= az * 0.55; v[0] -= ay * 0.55; v[2] += Math.abs(ay) * 0.1; v[6] -= ax * 0.4; v[8] -= ax * 0.35; v[9] -= az * 0.35; if (king) hopV -= Math.min(0, ay) * 0.4; lastV.copy(v0); } else { lastV.set(0, 0, 0); }
    { const g = !flying && speed < 30 ? clamp(Math.abs(v0.y) * 1.2 - 0.5, 0, 1) : 0; tuck = g > tuck ? g : tuck + (g - tuck) * (1 - Math.exp(-dt * 16)); } // arms stay inside the body while it pops up or ducks, so they never poke through a barrel
    // springs, in small steps so that they stay exact when frames are long
    const n = Math.ceil(dt * 110), h = dt / n; for (let k = 0; k < n; k++) for (let i = 0; i < 10; i++) { const w = SW[i] * soft; v[i] += (-w * w * x[i] - 2 * SZ[i] * w * v[i]) * h; x[i] += v[i] * h; }
    for (let i = 0; i < 10; i++) { const m = i === 0 ? (king ? 0.24 : x[0] > 0 ? 0.42 : 0.32) : i < 3 ? 0.2 : i === 3 ? 0.6 : 0.62; if (x[i] > m) { x[i] = m; if (v[i] > 0) v[i] *= 0.5; } else if (x[i] < -m) { x[i] = -m; if (v[i] < 0) v[i] *= 0.5; } }
    if (tuck > 0.05 && !king) { const k = Math.min(1, tuck * 3), a = -(0.32 - 0.26 * k), b = 0.2 - 0.17 * k; if (x[0] < a) x[0] += (a - x[0]) * 0.75; if (x[1] > b) x[1] += (b - x[1]) * 0.5; if (x[2] > b) x[2] += (b - x[2]) * 0.5; } // no wider than a barrel while it is still inside one: it shoots up long and thin and flops wide on top
    // what is worn: small while hidden or on the way, then it pops up; a crown hops off the head and lands again
    { const goal = want.hold && !inside && worn !== 'glasses' && worn !== 'monocle' ? 0 : king ? 1 : 1 - 0.62 * tuck; for (let k = 0; k < n; k++) { accV += ((goal - accX) * 260 - accV * 11) * h; accX += accV * h; hopV = Math.min(hopV, 1.8) - 9 * h; hop += hopV * h; if (hop < 0) { hop = 0; hopV = hopV < -0.6 ? hopV * -0.35 : 0; } } accX = clamp(accX, 0, 1.5); if (!born) { accX = goal; if (goal && !king) accX = 0.4; }
      const A = u.uAcc.value, l = (1 + hop) / (Math.hypot(A.x, A.y, A.z) || 1); A.x *= l; A.y *= l; A.z *= l; A.w = u.uAcc.size * (king ? 1 + clamp((accX - 1) * 0.12, -0.1, 0.1) : accX); }
    const slow = (mood === 'sleepy' ? 0.45 : 1) * (king ? 0.6 : 1), breathe = Math.sin(t * 2.3 * slow), ha = Math.sin(t * (king ? 17 : 24)), ha2 = Math.sin(t * (king ? 8.5 : 12) + 1), shake = tense * Math.sin(t * 47) * 0.011, shake2 = tense * Math.sin(t * 39 + 1) * 0.012;
    const D = u.uDef.value; D.set(1 + x[0] + breathe * 0.018 / slow ** 0.6 + laugh * (ha * 0.028 + 0.01) + shake, x[1] + shake2, x[2] + laugh * ha * -0.012 + tense * 0.05, x[3] + Math.sin(t * 0.9) * 0.03);
    const L = u.uLean.value, sway = (king ? 0.06 : inside ? 0.09 : 0.045) * Math.sin(t * 1.25 * slow); L.set(x[4] + sway + laugh * ha2 * 0.04 + shake2, x[5] + laugh * -0.05 + (mood === 'sleepy' ? 0.05 : 0), x[6] + sway * 0.8 + laugh * ha * 0.02, x[7]);
    { const A = u.uAcc2.value; A.x = x[6] * 0.7 + x[4] * -0.3 + laugh * ha * 0.03; A.y = x[7] * 0.7 - x[5] * 0.3; if (king) A.w = 0.1 * face[2] + 0.12 * clamp(x[0], -0.3, 0.3) + laugh * 0.06 * ha + 0.03 * breathe - 0.1 * tense; }
    const RT = u.uRipT.value, R = u.uRip.value; for (let i = 0; i < RIPS; i++) { const a = RT.getComponent(i) + dt; RT.setComponent(i, a); if (a > (king ? 2.8 : 1.6)) R[i].w = 0; }
    // the king swells with paint
    if (king) { const pulse = tense * 0.02 * Math.sin(t * 6), g = 1 + 0.13 * levNow * levNow + 0.05 * tense + pulse; u.uBody2.value.set(body0.x * g, body0.y * g, body0.z * (1 + (g - 1) * 0.75), 0); cy = u.uBody2.value.z * 0.7; const P = u.uPuff; P.value += (Math.max(tense, mood === 'full' ? 1 : 0) * (1 + 0.12 * Math.sin(t * 5)) - P.value) * (1 - Math.exp(-dt * 7)); }
    // face
    const M = moods[mood], e = 1 - Math.exp(-dt * (gig > 1.4 ? 30 : 15)); for (let i = 0; i < FACE_N; i++) face[i] += (M[i] - face[i]) * (i === 2 && face[0] > 0.4 && M[2] > 0 ? 1 : e);
    blink -= dt; if (blink < 0) { blinkT = 0; blink = Math.sin(t * 7.3) > 0.55 ? 0.28 : 1.8 + 3.2 * Math.abs(Math.sin(t * 3.7)); } let lid = 1; if (blinkT >= 0) { blinkT += dt; const b = blinkT / (king ? 0.24 : 0.17); lid = b >= 1 ? 1 : Math.abs(b * 2 - 1) ** 1.5; if (b >= 1) blinkT = -1; } if (mood === 'full') lid = 1;
    u.uOpen.value.set(face[0] * lid, face[1] * lid); u.uArc.value = face[2]; u.uPupil.value = face[3];
    u.uMouth.value.set(face[4], face[5] * (1 + laugh * 0.13 * ha + (mood === 'happy' ? 0.06 * Math.sin(t * 1.7) : 0)), face[6], face[7]); u.uMouth2.value.set(face[8], face[9] * dx, face[10] * dx, face[11]); const B = u.uBrow.value; B.x = face[12] + laugh * 0.05 * ha; B.y = face[13]; B.z = face[14];
    // gaze: at what the game says, else glances about and often at you
    if (want.look) v0.copy(want.look); else { glance -= dt; if (glance < 0) { glance = 0.8 + 1.6 * Math.abs(Math.sin(t * 5.1)); const a = Math.sin(t * 9.7), b = Math.sin(t * 6.1 + 2); if (a > 0.1) { gx = gy = 0; } else { gx = b * 3.4; gy = Math.sin(t * 4.3) * 1.3; } } if (camera) camera.getWorldPosition(v0); else v0.set(0, 1.65, 0); }
    v0.sub(group.position).divideScalar(S).applyQuaternion(q0); v0.y -= 1.1; if (!want.look) { const f = v0.length() / 6; v0.x += gx * f; v0.y += gy * f; } if (mood === 'full') v0.set(0, -0.35, 1.25);
    const far = v0.length() || 1; if (far > 6) v0.multiplyScalar(6 / far); if (v0.z < 0.6) v0.z = 0.6; lookNow.lerp(v0, 1 - Math.exp(-dt * 20)); u.uLook.value.copy(lookNow);
    const F = u.uFace.value, fe = 1 - Math.exp(-dt * 7), yaw = clamp(Math.atan2(lookNow.x, lookNow.z), -0.7, 0.7) * 0.42, pit = clamp(lookNow.y / 6, -0.5, 0.5) * 0.28 + laugh * 0.07 + (king ? 0.13 : 0); F.x += (yaw + x[4] * 0.12 - F.x) * fe; F.y += (pit - F.y) * fe;
    // hands: each pose is a pair of points, a spring takes them there
    const holding = want.hold && !inside; waveNow += (clamp(want.wave, 0, 1) - waveNow) * (1 - Math.exp(-dt * 8)); holdNow += ((holding ? 1 : 0) - holdNow) * (1 - Math.exp(-dt * 9)); clapNext -= dt; if (clapNext < 0 && mood === 'happy') { clap = 0; clapNext = 6 + 9 * Math.abs(Math.sin(t)); } if (clap >= 0) { clap += dt; if (clap > 1.3 || mood !== 'happy' && mood !== 'giggle') clap = -1; }
    if (!born) { if (!flying && !king) tuck = 1; holdNow = holding ? 1 : 0; waveNow = want.wave; } const W = u.uBody2.value.x, lx = L.x, lz = L.z * 0;
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1; let X = s * 0.74 * W, Y = 0.13, Z = 0.86;
      if (king) { // hands on the belly, thrown up, on the cheeks, over the mouth
        X = s * 0.86 * W; Y = 0.34 + 0.03 * breathe; Z = 0.98 * W;
        if (mood === 'giggle') { X = s * 1.42; Y = 1.5 + 0.12 * ha * s; Z = 0.4; } else if (mood === 'wow') { X = s * 0.98 * W; Y = 0.95; Z = 0.78; } else if (mood === 'cheeky') { X = s * 1.12 * W; Y = 1.35 + 0.06 * ha2; Z = 0.55; } else if (mood === 'full') { X = s * 1.08 * W + shake2 * 4; Y = 0.5 + shake * 4; Z = 0.72 * W; }
      } else if (mood === 'giggle') { const up = clamp((gig - 1.15) * 4, 0, 1); X = s * (0.56 + 0.03 * ha) * W; Y = 0.3 + 0.03 * ha; Z = 1.0; X += (s * 1.32 - X) * up; Y += (1.35 + 0.08 * ha - Y) * up; Z += (0.35 - Z) * up; }
      else if (mood === 'wow') { X = s * 0.8 * W + lx * 0.3; Y = 0.68; Z = 0.86; }
      else if (mood === 'sleepy') { X = s * 0.8 * W; Y = 0.1 + 0.02 * breathe; Z = 0.75; }
      if (inside && !laugh) { X = s * (1.08 + 0.05 * Math.sin(t * 2.1 + s)); Y = 0.95 + 0.13 * Math.sin(t * 2.1 + s * 0.8); Z = 0.6; }
      if (clap >= 0) { const c = Math.abs(Math.sin(clap * 12)); X = s * (0.17 + 0.3 * c); Y = 0.3; Z = 1.2; }
      if (waveNow > 0.01 && (i ? 1 : -1) === dx) { const w = Math.sin(t * (king ? 7 : 10.5)), o = king ? 0.16 : 0; X += (s * (1.3 + o + 0.17 * w) + lx * 0.5 - X) * waveNow; Y += (1.5 - 0.07 * w * w - Y) * waveNow; Z += (0.3 - Z) * waveNow; }
      if (holdNow > 0.01) { X += (s * 0.2 + lx * 1.2 - X) * holdNow; Y += ((i ? 2.12 : 1.98) - Y) * holdNow; Z += (0.12 - Z) * holdNow; }
      if (tuck > 0.01 && !king) { X += (s * 0.5 - X) * tuck; Y += (0.95 - Y) * tuck; Z += (0.45 - Z) * tuck; }
      if (inside) { const l = Math.hypot(X, Y - BUBBLE.y, Z) / (BUBBLE.r - 0.24); if (l > 1) { X /= l; Y = BUBBLE.y + (Y - BUBBLE.y) / l; Z /= l; } }
      aim[i * 3] = X; aim[i * 3 + 1] = Y * (1 + x[0] * 0.5); aim[i * 3 + 2] = Z + lz;
    }
    if (!born) { for (let i = 0; i < 6; i++) hand[i] = aim[i]; F.set(yaw, pit); lookNow.copy(v0); born = true; }
    for (let k = 0; k < n; k++) for (let i = 0; i < 6; i++) { handV[i] += ((aim[i] - hand[i]) * (king ? 190 : 420) - handV[i] * (king ? 15 : 24)) * h; hand[i] += handV[i] * h; }
    u.uHand.value[0].set(hand[0], hand[1], hand[2]); u.uHand.value[1].set(hand[3], hand[4], hand[5]);
    // paint
    if (king) { for (const p of splashes) p.age += dt; if (splashes.length) store.dirty = true; while (splashes.length && splashes[0].age > 5) settle(); store.live = splashes; }
    else { for (let i = 0; i < splashes.length; i++) { const p = splashes[i]; p.age += dt; layPaint(p, u.uSp.value[i], u.uBl.value, i * BLOBS); u.uSpC.value[i].set(p.r, p.g, p.b, p.age); } u.uSpN.value = splashes.length; }
    if (camera) u.uSunV.value.copy(sunW).transformDirection(camera.matrixWorldInverse);
    centre.set(L.x * 0.25, (king ? 0.92 * u.uBody2.value.z : 0.88) * D.x, L.y * 0.25);
    if (inside) rides.bubble.material.uniforms.uWob.value.set(x[8] * 0.5, x[9] * 0.5, x[0] * 0.25, 0);
    else if (ride) { const paper = ride === 'lantern' ? 0.6 : 1; ub.uGrip.value.set((hand[0] + hand[3]) / 2, (hand[1] + hand[4]) / 2, (hand[2] + hand[5]) / 2); const a = (Math.sin(t * 1.1) * 0.06 + x[8]) * paper, b = (Math.cos(t * 0.9) * 0.05 + x[9]) * paper; ub.uTilt.value.set(a * 1.2, b * 1.2); ub.uKnot.value.set(a * 0.9, 3.0 + 0.03 * Math.sin(t * 2.1), 0.1 + b * 0.9); }
  }
  if (!king && !warmed) { warmed = true; for (const k of ['balloon', 'lantern', 'bubble']) carrier(k); sparkle(); } // so that renderer.compile() at the start knows every program and nothing stutters later
  reset(king ? seed : colour, seed);
  const api = { group, update, set, push, splash, clean, reset, centre, radius: king ? 1.05 : 0.97 };
  return king ? { ...api, level: v => { lev = clamp(v, 0, 1); }, get covered() { return 1 - bare.size / PROBES.length; } } : { ...api, balloon };
}
