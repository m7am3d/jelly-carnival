// Paint: the flying ball, the juicy splash, marks that stay and drip, confetti, bursting balloons and drops on the player's own view.
// Small things are written once, when they are born; the graphics card works out where they are from then on.
import * as THREE from 'three';

const { sin, cos, PI, min, max, abs, floor, random, hypot, exp, sqrt, round } = Math, TAU = PI * 2;
const rand = (a, b) => a + random() * (b - a), clamp = (v, a, b) => min(b, max(a, v)), smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const RING = 0, MIST = 1, PAPER = 2, STAR = 3, SHARD = 4;
const PARTY = ['#ffd21a', '#ff4d9d', '#29b6ff', '#58d532', '#ff8420', '#a55bff'];

/* ---------- shaders ---------- */
// Wet: bright windows of sky mirrored in the paint, a glowing rim, and shadows that keep their colour
const WET = `{
  vec3 eye=normalize(vViewPosition);float rim=pow(1.-max(dot(eye,normal),0.),3.);vec3 r=(vec4(reflect(-eye,normal),0.)*viewMatrix).xyz;
  vec2 w=r.xz/(1.15+r.y)-vec2(.16,.30);float box=smoothstep(.20,.13,max(abs(w.x),abs(w.y)*1.25));
  totalEmissiveRadiance+=diffuseColor.rgb*(uGlow+rim*.35)+vec3(1.,.99,.96)*(box*uShine+smoothstep(.935,.975,dot(normal,vec3(-.35,.56,.75)))*.5*uShine+rim*.10*smoothstep(-.2,.6,r.y)*uShine);}`;
const DEAD = 'gp=vec3(0.,-900.,0.);gn=vec3(0.,1.,0.);';

// a strand: a rope of paint with a fat drop at its end. It is flung out, thins, breaks into beads and its tail is pulled after the drop
const STRAND_V = `attribute vec4 i0,i1,i2,i3; // root+birth, speed of the end+life, sideways bend+radius, colour+seed
vec3 p0,Vv,Bb;float e,fall;
vec3 path(float s){return p0+(Vv*s+Bb*s*s)*e-vec3(0.,fall*mix(.1,1.,s*s),0.);}
float neck(float v,float R,float k,float seed){
  float off=smoothstep(.16,.42,k),r=mix(mix(.40,.17,smoothstep(0.,.5,k)),.45,pow(v,5.))+1.25*pow(1.-v,4.)*(1.-off);
  float b=.5+.5*cos(v*(9.+7.*fract(seed*7.3))+seed*40.),pinch=smoothstep(.22,.62,k)*(1.-pow(v,7.));r*=mix(1.,smoothstep(.12,.95,b)*1.75,pinch);
  return R*r*mix(1.,smoothstep(0.,.16,v),off);}
void shape(out vec3 gp,out vec3 gn){
  float t=uNow-i0.w,k=t/i1.w,seed=i3.w;if(t<0.||k>=1.){${DEAD}return;}
  p0=i0.xyz;Vv=i1.xyz;Bb=i2.xyz;e=(1.-exp(-5.5*t))/5.5;fall=3.2*t*t;float R=i2.w*(1.-smoothstep(.66,1.,k))*smoothstep(-.03,.07,t);
  float s0=smoothstep(.10,.50,k)*.74;vec3 end=path(1.),from=path(s0);float L=max(distance(end,from),1e-4),st=1.+.28*exp(-2.5*t)*cos(t*24.+seed*20.)+.12,s1=1.-min(.85*R*st/L,.8)*(1.-s0);
  float u=position.z;vec3 ref=normalize(cross(Vv,vec3(.31,.2,.93)));
  if(u<.6){float v=u/.6,s=mix(s0,s1,v);vec3 T=normalize(Vv+2.*Bb*s-vec3(0.,fall*1.8*s/max(e,1e-3),0.)),a=normalize(cross(T,ref)),b=cross(T,a),o=a*position.x+b*position.y;
    float r=neck(v,R,k,seed),dr=(neck(min(v+.02,1.),R,k,seed)-neck(max(v-.02,0.),R,k,seed))/(.04*L*max(s1-s0,.02)/(1.-s0));gp=path(s)+o*r;gn=normalize(o-T*clamp(dr,-3.,3.));}
  else{float f=(1.-(u-.6)/.4)*2.67;vec3 T=normalize(Vv+2.*Bb-vec3(0.,fall*1.8/max(e,1e-3),0.)),a=normalize(cross(T,ref)),b=cross(T,a),o=a*position.x+b*position.y;
    float q=1./sqrt(st);gp=end+T*cos(f)*R*st+o*sin(f)*R*q;gn=normalize(T*cos(f)*q+o*sin(f)*st);}
}`;
// a drop: stretched along its flight
const DROP_V = `attribute vec4 i0,i1,i2,i3; // place+birth, speed+life, radius gravity drag wobble, colour+seed
void shape(out vec3 gp,out vec3 gn){
  float t=uNow-i0.w,k=t/i1.w;if(t<0.||k>=1.){${DEAD}return;}
  float d=max(i2.z,.05),x=exp(-d*t),s=(1.-x)/d;vec3 v=i1.xyz*x-vec3(0.,i2.y*s,0.),c=i0.xyz+i1.xyz*s-vec3(0.,i2.y*(t-s)/d,0.);
  float l=length(v),st=1.+min(l*.085,.95)+.16*sin(t*26.+i3.w*30.)*exp(-3.*t),q=1./sqrt(st),r=i2.x*(1.-smoothstep(.6,1.,k))*smoothstep(-.02,.05,t);vec3 T=l>.01?v/l:vec3(0.,1.,0.);
  float h=dot(position,T);vec3 o=position-T*h;float tail=1.-.32*smoothstep(.2,-1.,h)*min(l*.2,1.);gp=c+(T*h*st*(h<0.?1.25:1.)+o*q*tail)*r;gn=normalize(T*h*q+o*st);
}`;
// a big blob: the ball in the air (with a tail) and the heart of a splash (lobes and a dish)
const BLOB_V = `attribute vec4 i0,i1,i2,i3; // place+radius, axis+lobes, tail wobble flat dish, colour+seed
vec3 form(vec3 q){
  vec3 n=i1.xyz;float h=dot(q,n);vec3 o=q-n*h;float seed=i3.w,w=i2.y;
  vec3 a=normalize(cross(n,abs(n.y)>.8?vec3(1.,0.,0.):vec3(0.,1.,0.))),b=cross(n,a);float an=atan(dot(o,b),dot(o,a)+1e-5),ro=length(o);
  float lobe=.5+.5*sin(an*8.+seed*40.+1.3*sin(an*3.+seed*17.));lobe=lobe*(.45+.55*(.5+.5*sin(an*3.+seed*70.)));
  float jig=sin(dot(q,vec3(3.1,2.3,1.7))+uNow*27.+seed*9.)*.06*w+sin(h*4.-uNow*33.)*.05*w,grow=1.+jig+i1.w*(lobe-.35)*ro*ro;
  float back=.5-.5*h;back*=back;o*=grow*(1.-back*.45*min(i2.x,1.));h=h*(1.+jig)-back*back*i2.x;h=h*i2.z+smoothstep(-.1,.3,h)*(.30*i1.w*(lobe-.4)*ro-i2.w*exp(-ro*ro*3.));return n*h+o;}
void shape(out vec3 gp,out vec3 gn){
  if(i0.w<=0.){${DEAD}return;}vec3 q=position,a=normalize(cross(q,abs(q.y)>.8?vec3(1.,0.,0.):vec3(0.,1.,0.))),b=cross(q,a),p=form(q),x=form(normalize(q+a*.05))-p,y=form(normalize(q+b*.05))-p;
  gp=i0.xyz+p*i0.w;gn=normalize(cross(x,y));if(dot(gn,q)<0.)gn=-gn;
}`;

// flat bright things: ring, mist, confetti, stars, bits of balloon
const FLAT_V = `uniform float uNow;attribute vec4 i0,i1,i2,i3;varying vec2 q;varying vec4 vC;varying vec3 vN;varying vec3 vM;flat varying int vK;
vec3 turn(vec3 v,vec3 a,float g){return v*cos(g)+cross(a,v)*sin(g)+a*dot(a,v)*(1.-cos(g));}float h1(float n){return fract(sin(n*91.345)*47453.5453);}
void main(){ // place+birth, speed (or normal)+life, size grow gravity kind.seed, colour+strength
  float t=uNow-i0.w,k=t/i1.w;if(t<0.||k>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
  int K=int(floor(i2.w));float seed=fract(i2.w)*97.;q=position.xy*2.;vC=i3;vK=K;vM=vec3(k,seed,0.);float s=i2.x+i2.y*(1.-pow(1.-k,3.));vec4 c;vN=vec3(0.,0.,1.);
  if(K==${RING}){vec3 n=normalize(i1.xyz),a=normalize(cross(n,abs(n.y)>.8?vec3(1.,0.,0.):vec3(0.,1.,0.))),b=cross(n,a);c=viewMatrix*vec4(i0.xyz+(a*q.x+b*q.y)*s,1.);}
  else{float d=K==${MIST}?4.:K==${PAPER}?2.4:1.5,x=exp(-d*t),u=(1.-x)/d;vec3 p=i0.xyz+i1.xyz*u-vec3(0.,i2.z*(t-u)/d,0.);
    if(K==${MIST}){c=viewMatrix*vec4(p,1.);c.xy+=q*s;}
    else if(K==${STAR}){c=viewMatrix*vec4(p,1.);float a=seed+t*(h1(seed)-.5)*9.,y=s*smoothstep(0.,.12,k)*(1.-smoothstep(.65,1.,k));c.xy+=mat2(cos(a),sin(a),-sin(a),cos(a))*q*y;vM.z=a;}
    else{p.xz+=vec2(sin(t*5.+seed),cos(t*4.3+seed))*.12*t;vec3 ax=normalize(vec3(h1(seed),h1(seed+1.),h1(seed+2.))-.499);float g=seed+t*(5.+9.*h1(seed+3.));vec3 a=turn(vec3(1.,0.,0.),ax,g),b=turn(vec3(0.,0.,1.),ax,g);
      float y=s*(1.-smoothstep(.8,1.,k));p+=(a*q.x+b*q.y*(K==${PAPER}?.62:.8))*y;c=viewMatrix*vec4(p,1.);vN=mat3(viewMatrix)*cross(b,a);if(vN.z<0.)vN=-vN;}}
  gl_Position=projectionMatrix*c;
}`;
const TONE = '#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
const FLAT_F = `varying vec2 q;varying vec4 vC;varying vec3 vN;varying vec3 vM;flat varying int vK;uniform vec3 uSunV;
void main(){float r=length(q),k=vM.x,a=0.,cover=1.;vec3 c=vC.rgb;
  if(vK==${RING}){float w=mix(.20,.035,sqrt(k));a=smoothstep(1.,1.-w*.5,r)*smoothstep(1.-w*2.,1.-w*.5,r)*(1.-k)*(1.-k);c=mix(c,vec3(1.),.45)*1.5;cover=.55;}
  else if(vK==${MIST}){float n=.75+.25*sin(q.x*5.+vM.y)*sin(q.y*6.-vM.y*2.);a=pow(max(1.-r*r,0.),1.6)*n*(1.-k)*(1.-k);c=mix(c,vec3(1.),.3)*(1.05+.25*q.y);cover=.85;}
  else if(vK==${STAR}){float an=atan(q.x,q.y),m=cos(2.513*floor(.5+an/1.2566)*.5-an),f=6.2832/5.;an=mod(an+f*.5,f)-f*.5;vec2 p=r*vec2(cos(an),abs(sin(an)));vec2 A=vec2(.92,0.),B=vec2(.46*cos(f*.5),.46*sin(f*.5)),E=B-A,w=p-A;float d=(E.x*w.y-E.y*w.x)/length(E);
    float fw=fwidth(d)+.02;a=smoothstep(-fw,fw,d);float puff=clamp(d*3.4,0.,1.);c*=.78+.5*puff;c=mix(c,vec3(1.2),.55*smoothstep(.45,.9,puff)*smoothstep(-.4,.7,cos(vM.z)*q.y+sin(vM.z)*q.x));}
  else{if(vK==${SHARD}){float an=atan(q.y,q.x);a=smoothstep(1.,.94,r*(1.14+.2*sin(an*2.+vM.y)+.16*sin(an*3.-vM.y)));}else a=smoothstep(1.,.9,max(abs(q.x),abs(q.y)));
    float l=max(dot(normalize(vN),uSunV),0.);c*=.62+.62*l;c+=.55*pow(l,18.);}
  a*=vC.a;if(a<.004)discard;gl_FragColor=vec4(c,1.);\n${TONE}gl_FragColor=vec4(gl_FragColor.rgb*a,a*cover);}`;

// marks: the outline of a splat is baked once (distance to its edge); drips are added live, and the fat rounded edge is worked out from that distance
const BAKE_F = `varying vec2 vUv;float h(float n){return fract(sin(n*127.1)*43758.5453);}float sm(float a,float b,float k){float x=max(k-abs(a-b),0.)/k;return min(a,b)-x*x*k*.25;}
void main(){vec2 g=vUv*vec2(4.,2.),p=(fract(g)*2.-1.)*1.08;float s=floor(g.x)+floor(g.y)*4.+1.,d=length(p*vec2(1.,1.+.2*h(s)))-.40;float n=9.+floor(h(s*3.)*4.);
  for(float i=0.;i<13.;i++){if(i>=n)break;float a=(i+.7*h(s*9.+i))/n*6.2832,l=.42+.42*pow(h(s*5.+i*1.7),1.3),w=.035+.045*h(s*7.+i);vec2 e=vec2(cos(a),sin(a));float t=clamp(dot(p,e)/l,0.,1.);float c=length(p-e*l*t)-w*(1.4-.7*t);c=min(c,1e3);d=sm(d,c,.17);d=sm(d,length(p-e*l)-w*(1.3+.7*h(s+i*4.)),.07);
    if(h(s*11.+i)>.45){vec2 o=e*min(l+.12+.1*h(i+s),.94);d=min(d,length(p-o)-.022-.035*h(s*2.+i));}}
  gl_FragColor=vec4(d,0.,0.,1.);}`;
const MARK_V = `attribute vec4 i0,i1,i2,i3;varying vec2 q;flat varying vec4 vMk;varying vec3 vX,vY; // place+birth, normal+size, up+time of death, colour+seed
uniform float uNow;uniform highp sampler2D tFit;varying float vHere;varying vec3 vCol;`;
const MARK_MAIN = `vec4 fit=texelFetch(tFit,ivec2(gl_VertexID,gl_InstanceID),0);vec3 gp,gn=i1.xyz;float age=uNow-i0.w,bye=clamp((uNow-i2.w)/.9,0.,1.);bool gone=age<0.||bye>=1.||i1.w<=0.;float wall=1.-smoothstep(.45,.7,abs(gn.y));
  vec3 up=normalize(i2.xyz-gn*dot(i2.xyz,gn)),sx=cross(up,gn);q=vec2(position.x*2.,position.y*2.);if(q.y<0.)q.y*=1.+1.5*wall;gp=gone?vec3(0.,-900.,0.):i0.xyz+(sx*q.x+up*q.y)*i1.w+gn*(.012+fit.x);vHere=fit.y;
  vMk=vec4(age,bye,fract(i3.w)*977.,wall);vX=mat3(viewMatrix)*sx;vY=mat3(viewMatrix)*up;vCol=i3.rgb;vec3 objectNormal=normalize(gn-sx*fit.z-up*fit.w);`;
const MARK_F = `uniform sampler2D tSplat;varying float vHere;varying vec2 q;flat varying vec4 vMk;varying vec3 vX,vY,vCol;uniform float uGlow,uShine;float hs(float n){return fract(sin(n*127.1)*43758.5453);}float sm(float a,float b,float k){float x=max(k-abs(a-b),0.)/k;return min(a,b)-x*x*k*.25;}
float field(vec2 p){float s=vMk.z,g=floor(hs(s)*8.),age=vMk.x;vec2 u=clamp(p/1.08*.5+.5,.004,.996);float d=texture2D(tSplat,(u+vec2(mod(g,4.),floor(g/4.)))/vec2(4.,2.)).r+max(max(abs(p.x),abs(p.y))-1.07,0.);
  d+=.5*exp(-age*17.)-.035*sin(age*30.)*exp(-age*8.);
  if(vMk.w>.5&&p.y<.25)for(float i=0.;i<3.;i++){float x=(i-1.)*.36+(hs(s+i*3.)-.5)*.26,l=(.55+1.45*hs(s+i*7.))*(1.-exp(-max(age-.25-.4*hs(s+i),0.)*(.22+.3*hs(s+i*5.)))),w=.05+.03*hs(s+i*2.),t=clamp(-p.y/max(l+.25,.01),0.,1.);
    vec2 o=vec2(p.x-x-.02*sin(p.y*7.+s),p.y+t*(l+.25)+.0);d=sm(d,length(o)-w*mix(1.,.62,smoothstep(0.,.8,t)),.12);d=sm(d,length(vec2(p.x-x-.02*sin(p.y*7.+s),(p.y+l+.22)*.8))-w*1.22,.05);}
  return d+vMk.y*.5+.5*smoothstep(.62,.30,vHere);}
float height(float d){float x=clamp(-d/.13,0.,1.);return sqrt(max(1.-(1.-x)*(1.-x),0.))*.105+clamp(-d,0.,.5)*.10;}`;

const wetMaterial = (vertex, uniforms) => {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.16, metalness: 0 }); m.customProgramCacheKey = () => vertex;
  m.onBeforeCompile = s => { Object.assign(s.uniforms, uniforms);
    s.vertexShader = 'uniform float uNow;varying vec3 vCol;\n' + vertex + '\n' + s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 gp,objectNormal;shape(gp,objectNormal);vCol=i3.rgb;').replace('#include <begin_vertex>', 'vec3 transformed=gp;');
    s.fragmentShader = 'uniform float uGlow,uShine;varying vec3 vCol;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb=vCol;').replace('#include <emissivemap_fragment>', WET); };
  return m;
};

/* ---------- pools ---------- */
class Pool { // instances of 16 floats; a new one takes the first free place, so that only as many are drawn as are alive
  constructor(geometry, material, n, order = 0) {
    const g = this.geometry = new THREE.InstancedBufferGeometry(); g.index = geometry.index; g.setAttribute('position', geometry.attributes.position); g.setAttribute('normal', geometry.attributes.normal ?? geometry.attributes.position);
    this.data = new Float32Array(n * 16); this.buffer = new THREE.InstancedInterleavedBuffer(this.data, 16).setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < 4; i++) g.setAttribute('i' + i, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)); g.instanceCount = n;
    for (let i = 0; i < n; i++) this.data[i * 16 + 3] = -1e3;
    this.mesh = new THREE.Mesh(g, material); this.mesh.frustumCulled = false; this.mesh.renderOrder = order; this.mesh.visible = false; this.n = n; this.next = 0; this.ends = new Float64Array(n).fill(-1); this.until = -1; this.lo = n; this.hi = -1;
  }
  put(until, a, b, c, d, e, f, g, h, i, j, k, l, m, n, o, p, slot = -1) {
    if (slot < 0) { const E = this.ends, n = this.n; slot = this.next; while (slot < n && E[slot] > d) slot++; if (slot >= n) { slot = 0; for (let i = 1; i < n; i++) if (E[i] < E[slot]) slot = i; } this.next = slot + 1; } this.ends[slot] = until; const D = this.data; let x = slot * 16; D[x++] = a; D[x++] = b; D[x++] = c; D[x++] = d; D[x++] = e; D[x++] = f; D[x++] = g; D[x++] = h; D[x++] = i; D[x++] = j; D[x++] = k; D[x++] = l; D[x++] = m; D[x++] = n; D[x++] = o; D[x] = p;
    if (slot < this.lo) this.lo = slot; if (slot > this.hi) this.hi = slot; if (until > this.until) this.until = until; return slot;
  }
  flush(now) { this.next = 0; this.mesh.visible = now < this.until; if (this.mesh.visible) { let k = this.n; while (k > 0 && this.ends[k - 1] <= now) k--; this.geometry.instanceCount = k; } if (this.hi < 0) return; this.buffer.clearUpdateRanges(); this.buffer.addUpdateRange(this.lo * 16, (this.hi - this.lo + 1) * 16); this.buffer.needsUpdate = true; this.lo = this.n; this.hi = -1; }
}
const grid = (nu, nv, f) => { const p = [], ix = []; for (let v = 0; v <= nv; v++) for (let u = 0; u < nu; u++) p.push(...f(u / nu, v / nv)); for (let v = 0; v < nv; v++) for (let u = 0; u < nu; u++) { const a = v * nu + u, b = v * nu + (u + 1) % nu; ix.push(a, b, a + nu, b, b + nu, a + nu); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); return g; };
const ball = (nu, nv) => grid(nu, nv, (u, v) => { const a = u * TAU, b = (v - 0.5) * PI; return [cos(a) * cos(b), sin(b), -sin(a) * cos(b)]; });

/* ---------- the paint ---------- */
export function makePaint({ scene, camera, renderer, calm = false, hit = null }) {
  const uNow = { value: 0 }, uGlow = { value: 0.12 }, uShine = { value: 1.5 }, uSunV = { value: new THREE.Vector3(0.3, 0.7, 0.6).normalize() }, U = { uNow, uGlow, uShine };
  const api = {}; let now = 0; const colours = new Map(), lin = c => { let v = colours.get(c); if (!v) { // a little deeper: tone mapping pales bright colours
    v = new THREE.Color(c); const r = v.r ** 1.5, g = v.g ** 1.5, b = v.b ** 1.5; colours.set(c, v.setRGB(r, g * (1 - 0.3 * min(r, g) * (1 - b)), b)); } return v; }, party = PARTY.map(c => new THREE.Color(c));

  // outlines of the splats
  const bake = new THREE.WebGLRenderTarget(1024, 512, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
  { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: BAKE_F, depthTest: false })), was = renderer.getRenderTarget(); m.frustumCulled = false; renderer.setRenderTarget(bake); renderer.render(m, new THREE.Camera()); renderer.setRenderTarget(was); m.geometry.dispose(); m.material.dispose(); }

  const quad = new THREE.PlaneGeometry(1, 1), glue = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, transparent: true, depthWrite: false };
  const strands = new Pool(grid(9, 25, (u, v) => { const a = u * TAU; return [cos(a), sin(a), v]; }), wetMaterial(STRAND_V, U), 140);
  const drops = new Pool(ball(9, 7), wetMaterial(DROP_V, U), 320);
  const blobs = new Pool(ball(36, 22), wetMaterial(BLOB_V, U), 16);
  const flats = new Pool(quad, new THREE.ShaderMaterial({ uniforms: { uNow, uSunV }, vertexShader: FLAT_V, fragmentShader: FLAT_F, side: THREE.DoubleSide, ...glue }), 360, 5);

  // marks lie on what is really there: the scenery is felt with a few rays when a mark is born (needs `hit`), and where there is nothing there is no paint
  const NX = 7, NY = 9, MARKS = 64, felt = new Float32Array(NX * NY * MARKS * 4), fit = new THREE.DataTexture(felt, NX * NY, MARKS, THREE.RGBAFormat, THREE.FloatType); for (let i = 1; i < felt.length; i += 4) felt[i] = 1; fit.needsUpdate = true;
  const markMaterial = new THREE.MeshStandardMaterial({ roughness: 0.16, transparent: true, depthWrite: false });
  markMaterial.onBeforeCompile = s => { Object.assign(s.uniforms, U, { tSplat: { value: bake.texture }, tFit: { value: fit } });
    s.vertexShader = MARK_V + '\n' + s.vertexShader.replace('#include <beginnormal_vertex>', MARK_MAIN).replace('#include <begin_vertex>', 'vec3 transformed=gp;').replace('#include <project_vertex>', '#include <project_vertex>\n{vec4 near=mvPosition;near.xyz*=1.-.055/max(length(near.xyz),.5);gl_Position=projectionMatrix*near;}');
    s.fragmentShader = MARK_F + '\n' + s.fragmentShader.replace('#include <color_fragment>', 'float sd=field(q),fw=fwidth(sd)*.8+.002;diffuseColor.rgb=vCol;diffuseColor.a=smoothstep(fw,-fw,sd)*(1.-vMk.y*vMk.y);if(diffuseColor.a<.01)discard;')
      .replace('#include <normal_fragment_maps>', 'float hh=height(sd);{const float E=.012;normal=normalize(normal-(normalize(vX)*(height(field(q+vec2(E,0.)))-hh)+normalize(vY)*(height(field(q+vec2(0.,E)))-hh))/E*.9);}')
      .replace('#include <emissivemap_fragment>', WET); };
  const marks = new Pool(new THREE.PlaneGeometry(1, 1, NX - 1, NY - 1), markMaterial, MARKS, 1); marks.mesh.receiveShadow = true;

  // drops on the player's own view
  const glassMaterial = new THREE.ShaderMaterial({ uniforms: { uNow, uAspect: { value: 1.78 } }, depthTest: false, ...glue,
    vertexShader: `uniform float uNow,uAspect;attribute vec4 i0,i1,i3;varying vec2 q;varying vec3 vC;varying vec3 vD;void main(){float t=uNow-i0.w,k=t/i1.w;if(t<0.||k>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
      float s=i0.z,run=i1.x*(t*t*.5+.12*t+.07*sin(t*4.+i3.w*20.)*t);q=vec2(position.x*2.6,position.y>0.?1.4+run/s:-1.5);vC=i3.rgb;vD=vec3(run/s,k,i3.w);vec2 p=i0.xy+vec2(q.x*s/uAspect,q.y*s-run);gl_Position=vec4(p,0.,1.);}`,
    fragmentShader: `varying vec2 q;varying vec3 vC,vD;float sm(float a,float b,float k){float x=max(k-abs(a-b),0.)/k;return min(a,b)-x*x*k*.25;}
      float f(vec2 p){p.x+=.12*sin(p.y*1.3+vD.z*30.)*smoothstep(0.,2.,p.y);float d=length(p*vec2(1.,p.y>0.?.8:1.))-.8*(1.-.35*vD.y),y=clamp(p.y,0.,vD.x),w=.34*(1.-smoothstep(0.,1.,y/max(vD.x,.01)*(.4+vD.y)))*(1.-vD.y);return sm(d,length(vec2(p.x,p.y-y))-w,.5);}
      float h(vec2 p){float x=clamp(-f(p)/.75,0.,1.);return sqrt(1.-(1.-x)*(1.-x));}
      void main(){float d=f(q),a=smoothstep(.1,-.06,d)*(1.-smoothstep(.6,1.,vD.y))*.86;if(a<.01)discard;float c=h(q);vec3 n=normalize(vec3(c-h(q+vec2(.03,0.)),c-h(q+vec2(0.,.03)),.05));
      vec3 k=vC*(.62+.45*n.y+.25*n.z);k+=vec3(1.)*smoothstep(.86,.95,dot(n,normalize(vec3(.35,.62,.7))))*.9+vC*.4*smoothstep(.3,-.6,n.y);gl_FragColor=vec4(k,1.);\n${TONE}gl_FragColor=vec4(gl_FragColor.rgb*a,a);}` });
  const glasses = new Pool(quad, glassMaterial, 10, 900);

  const pools = [strands, drops, blobs, flats, marks, glasses], group = new THREE.Group(); group.name = 'paint'; for (const p of pools) group.add(p.mesh); scene.add(group);

  /* ----- births ----- */
  const drop = (x, y, z, vx, vy, vz, r, c, life, g = 9, drag = 0.8) => drops.put(now + life, x, y, z, now, vx, vy, vz, life, r, g, drag, 0, c.r, c.g, c.b, random());
  const strand = (x, y, z, vx, vy, vz, bx, by, bz, r, c, life) => strands.put(now + life, x, y, z, now, vx, vy, vz, life, bx, by, bz, r, c.r, c.g, c.b, random());
  const flat = (kind, x, y, z, vx, vy, vz, size, grow, g, c, a, life) => flats.put(now + life, x, y, z, now, vx, vy, vz, life, size, grow, g, kind + random() * 0.99, c.r, c.g, c.b, a);
  const away = (x, y, z) => hypot(x - camera.position.x, y - camera.position.y, z - camera.position.z), far = d => clamp(1 + (d - 12) * 0.022, 1, 1.45); // far things are drawn a little larger, to stay readable
  const A = new THREE.Vector3(), B = new THREE.Vector3(), N = new THREE.Vector3(), P = new THREE.Vector3(), Q = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const across = n => { A.crossVectors(abs(n.y) > 0.8 ? B.set(1, 0, 0) : UP, n).normalize(); B.crossVectors(n, A); }; // A to the side, B up, both along the surface

  const balls = Array.from({ length: 8 }, (_, i) => ({ on: false, slot: i, from: new THREE.Vector3(), to: new THREE.Vector3(), p: new THREE.Vector3(), v: new THREE.Vector3(), aim: null, t: 0, time: 1, size: 0.2, c: null, seed: 0, left: 0, onLand: null, arc: 0 }));
  const hearts = Array.from({ length: 8 }, (_, i) => ({ on: false, slot: 8 + i, p: new THREE.Vector3(), n: new THREE.Vector3(), t: 0, size: 1, c: null, seed: 0 })); let heart = 0;
  const hide = slot => blobs.put(0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, slot); for (let i = 0; i < 16; i++) hide(i);

  function shoot({ from, to, colour = PARTY[0], time = 0.4, size = 1, onLand }) {
    const b = balls.find(b => !b.on) ?? balls.reduce((a, b) => b.t / b.time > a.t / a.time ? b : a); if (b.on) land(b);
    b.on = true; b.from.copy(from); b.p.copy(from); b.aim = typeof to === 'function' ? to : null; b.to.copy(b.aim ? b.aim() : to); b.t = 0; b.time = max(time, 0.05); b.size = 0.175 * size; b.c = lin(colour); b.seed = random(); b.left = 0; b.onLand = onLand; b.arc = from.distanceTo(b.to) * 0.022;
    N.subVectors(b.to, from).normalize(); across(N); // the squirt that follows it out of the nozzle
    for (let i = calm ? 2 : 0; i < 3; i++) { const v = rand(3.2, 6.5), a = rand(0, TAU), w = 0.35; strand(from.x, from.y, from.z, N.x * v + A.x * cos(a) * w + B.x * sin(a) * w, N.y * v + 0.5 + A.y * cos(a) * w + B.y * sin(a) * w, N.z * v + A.z * cos(a) * w + B.z * sin(a) * w, 0, rand(-0.2, 0.5), 0, rand(0.011, 0.021), b.c, rand(0.28, 0.42)); }
    return b;
  }
  function land(b) { b.on = false; hide(b.slot); const f = b.onLand; b.onLand = null; b.aim = null; f?.(b.p, b.v); }

  function splash({ p, n, colour = PARTY[0], size = 0.7, power = 1 }) {
    const c = lin(colour), d = away(p.x, p.y, p.z), S = size * far(d), W = sqrt(clamp(power, 0.3, 2)); N.copy(n).normalize(); across(N);
    const h = hearts[heart]; heart = (heart + 1) % hearts.length; h.on = true; h.p.copy(p); h.n.copy(N); h.t = 0; h.size = S * (0.85 + 0.15 * W); h.c = c; h.seed = random();
    const count = round((calm ? 8 : 15) * (0.7 + 0.3 * W)), turn = random() * TAU;
    for (let i = 0; i < count; i++) { // the crown
      const a = turn + (i + rand(-0.3, 0.3)) / count * TAU, ca = cos(a), sa = sin(a), big = random(), open = rand(0.35, 1), v = S * W * rand(3.6, 9) * (1 - 0.3 * big), o = S * 0.30, lift = 0.22 * v;
      const sx = A.x * ca + B.x * sa, sy = A.y * ca + B.y * sa, sz = A.z * ca + B.z * sa, bend = rand(-0.35, 0.35) * v;
      strand(p.x + sx * o + N.x * S * 0.04, p.y + sy * o + N.y * S * 0.04, p.z + sz * o + N.z * S * 0.04, sx * v + N.x * v * open * 0.7, sy * v + N.y * v * open * 0.7 + lift, sz * v + N.z * v * open * 0.7,
        (B.x * ca - A.x * sa) * bend - N.x * v * 0.2, (B.y * ca - A.y * sa) * bend + 0.12 * v, (B.z * ca - A.z * sa) * bend - N.z * v * 0.2, S * (0.07 + 0.10 * big), c, rand(0.75, 1.1) * (sy > 0.2 ? 0.72 : 1));
    }
    for (let i = (calm ? 8 : 24) * W; i > 0; i--) { const a = rand(0, TAU), ca = cos(a), sa = sin(a), v = S * W * rand(2.5, 8.5), up = rand(0.1, 0.9), o = S * rand(0.1, 0.45), sx = A.x * ca + B.x * sa, sy = A.y * ca + B.y * sa, sz = A.z * ca + B.z * sa;
      drop(p.x + sx * o, p.y + sy * o, p.z + sz * o, sx * v + N.x * v * up, sy * v + N.y * v * up + S * 1.8, sz * v + N.z * v * up, S * (0.018 + 0.085 * random() ** 2), c, rand(0.6, 1.25), 7, 1.5); }
    if (!calm) flat(RING, p.x + N.x * S * 0.15, p.y + N.y * S * 0.15, p.z + N.z * S * 0.15, N.x, N.y, N.z, S * 0.35, S * 1.35, 0, c, 0.9, 0.32);
    for (let i = calm ? 1 : 4; i > 0; i--) flat(MIST, p.x, p.y, p.z, N.x * S * 2 + rand(-2, 2) * S, N.y * S * 2 + rand(-1, 2.5) * S, N.z * S * 2 + rand(-2, 2) * S, S * 0.3, S * 0.75, 0.5, c, 0.22, rand(0.24, 0.38));
  }

  let marked = 0;
  function feel(slot, p, r) { // N = the way the surface faces, Q = up on it
    if (!api.hit) return; const o = slot * NX * NY * 4, wall = 1 - smooth(0.45, 0.7, abs(N.y)), high = 0.4 * r + 0.05, at = (i, j) => o + (j * NX + i) * 4;
    B.copy(Q).addScaledVector(N, -Q.dot(N)).normalize(); A.crossVectors(B, N); P.copy(N).negate();
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const x = i / (NX - 1) * 2 - 1; let y = 1 - j / (NY - 1) * 2; if (y < 0) y *= 1 + 1.5 * wall;
      Q.copy(p).addScaledVector(A, x * r).addScaledVector(B, y * r).addScaledVector(N, high); const h = api.hit(Q, P), d = h ? high - Q.distanceTo(h.p) : -9, k = at(i, j); felt[k + 1] = d > -0.9 * r - 0.03 ? 1 : 0; felt[k] = felt[k + 1] ? d : 0; }
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const k = at(i, j); if (felt[k + 1]) continue; let s = 0, n = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const u = i + a, v = j + b; if (u < 0 || v < 0 || u >= NX || v >= NY) continue; const q = at(u, v); if (felt[q + 1]) { s += felt[q]; n++; } } if (n) felt[k] = s / n; }
    const dx = 2 * r / (NX - 1); for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = max(i - 1, 0), b = min(i + 1, NX - 1), c = max(j - 1, 0), d = min(j + 1, NY - 1), y = v => { const w = 1 - v / (NY - 1) * 2; return (w < 0 ? w * (1 + 1.5 * wall) : w) * r; }; felt[at(i, j) + 2] = clamp((felt[at(b, j)] - felt[at(a, j)]) / (dx * (b - a)), -1.5, 1.5); felt[at(i, j) + 3] = clamp((felt[at(i, c)] - felt[at(i, d)]) / (y(c) - y(d)), -1.5, 1.5); }
    for (let k = o; k < o + NX * NY * 4; k += 4) if (max(abs(felt[k + 2]), abs(felt[k + 3])) > 1.45) felt[k + 1] = 0; // no ribbons across a drop
    fit.needsUpdate = true;
  }
  function mark({ p, n, colour = PARTY[0], size = 0.35 }) {
    const c = lin(colour), slot = marked % MARKS; N.copy(n).normalize(); Q.set(0, 1, 0); if (abs(N.y) > 0.9) Q.set(rand(-1, 1), 0, rand(-1, 1)); marked++;
    const old = ((slot + 4) % MARKS) * 16; if (marks.data[old + 3] > -900 && marks.data[old + 11] > 1e8) { marks.data[old + 11] = now; marks.lo = min(marks.lo, old / 16); marks.hi = max(marks.hi, old / 16); }
    const r = size * rand(0.9, 1.12); const ux = Q.x, uy = Q.y, uz = Q.z; feel(slot, p, r);
    marks.put(1e9, p.x, p.y, p.z, now, N.x, N.y, N.z, r, ux, uy, uz, 1e9, c.r, c.g, c.b, random() * 0.999, slot);
  }

  function confetti({ p, n = UP }) {
    N.copy(n).normalize(); const S = far(away(p.x, p.y, p.z));
    for (let i = calm ? 16 : 64; i > 0; i--) { const v = rand(1.5, 6.5) * S; flat(PAPER, p.x, p.y, p.z, N.x * v + rand(-2.6, 2.6), N.y * v + rand(-1, 3.4), N.z * v + rand(-2.6, 2.6), rand(0.045, 0.085) * S, 0, 3.4, party[floor(random() * 6)], 1, rand(1.5, 2.9)); }
    for (let i = calm ? 3 : 8; i > 0; i--) flat(STAR, p.x, p.y, p.z, N.x * 2 + rand(-3, 3), N.y * 2 + rand(0, 4), N.z * 2 + rand(-3, 3), rand(0.10, 0.19) * S, 0, 2.5, party[0], 1, rand(0.9, 1.5));
  }
  function pop({ p, colour = PARTY[1] }) {
    const c = lin(colour), S = far(away(p.x, p.y, p.z));
    for (let i = calm ? 6 : 16; i > 0; i--) { const a = rand(0, TAU), y = rand(-1, 1), w = sqrt(1 - y * y), v = rand(3, 7) * S; flat(SHARD, p.x + cos(a) * w * 0.2, p.y + y * 0.2, p.z + sin(a) * w * 0.2, cos(a) * w * v, y * v + 1.2, sin(a) * w * v, rand(0.05, 0.13) * S, 0, 7, c, 1, rand(0.6, 1.1)); }
    for (let i = calm ? 2 : 6; i > 0; i--) { const a = i / 6 * TAU + rand(-0.4, 0.4), v = rand(2, 4) * S; flat(STAR, p.x, p.y, p.z, cos(a) * v, sin(a) * v + 1, rand(-1, 1), rand(0.09, 0.16) * S, 0, 3, party[0], 1, rand(0.6, 1)); }
    if (!calm) { Q.subVectors(camera.position, p).normalize(); flat(RING, p.x, p.y, p.z, Q.x, Q.y, Q.z, 0.2 * S, 0.9 * S, 0, c, 0.8, 0.28); }
  }
  function glass(colour = PARTY[0]) {
    const c = lin(colour); for (let i = calm ? 2 : 5; i > 0; i--) { const side = i % 2 ? 1 : -1, life = rand(1.8, 2.8); glasses.put(now + life, side * rand(0.38, 0.88), rand(-0.1, 0.85), rand(0.04, 0.1), now, rand(0.12, 0.42), 0, 0, life, 0, 0, 0, 0, c.r, c.g, c.b, random()); }
  }

  function update(dt, time, cam = camera) {
    now += dt; uNow.value = now; glassMaterial.uniforms.uAspect.value = cam.aspect; uSunV.value.set(0.42, 0.72, 0.55).normalize().transformDirection(cam.matrixWorldInverse);
    for (const b of balls) if (b.on) {
      b.t += dt; const k = min(b.t / b.time, 1); if (b.aim) b.to.copy(b.aim()); P.copy(b.p); b.p.lerpVectors(b.from, b.to, k); b.p.y += b.arc * 4 * k * (1 - k); b.v.subVectors(b.to, b.from).multiplyScalar(1 / b.time); b.v.y += b.arc * 4 * (1 - 2 * k) / b.time;
      if (k >= 1) { b.p.copy(b.to); land(b); continue; }
      const d = away(b.p.x, b.p.y, b.p.z), r = max(b.size * far(d), d * 0.009) * (0.2 + 0.8 * smooth(0, 0.28, k)), l = b.v.length(); N.copy(b.v).multiplyScalar(1 / l);
      blobs.put(1e9, b.p.x, b.p.y, b.p.z, r, N.x, N.y, N.z, 0, min(l * 0.04, 0.95), 1, 1.12, 0, b.c.r, b.c.g, b.c.b, b.seed, b.slot);
      for (b.left += dt * (calm ? 14 : 60); b.left > 0; b.left--) { const f = random(), w = rand(0.1, 0.32), j = l * 0.05; drop(P.x + (b.p.x - P.x) * f + rand(-r, r) * 0.6, P.y + (b.p.y - P.y) * f + rand(-r, r) * 0.6, P.z + (b.p.z - P.z) * f, b.v.x * w + rand(-j, j), b.v.y * w + rand(-j, j), b.v.z * w, r * rand(0.10, 0.34), b.c, rand(0.25, 0.55), 7, 2); }
    }
    for (const h of hearts) if (h.on) {
      h.t += dt; const t = h.t; if (t > 0.32) { h.on = false; hide(h.slot); continue; }
      const grow = 1 - exp(-t * 22), go = smooth(0.10, 0.32, t), r = h.size * (0.18 + 0.46 * grow) * (1 - go * go) * (1 - 0.3 * go);
      blobs.put(1e9, h.p.x + h.n.x * r * 0.1, h.p.y + h.n.y * r * 0.1 - t * t * t * h.size * 6, h.p.z + h.n.z * r * 0.1, r, h.n.x, h.n.y, h.n.z, 0.85 * grow * (1 - go), 0, 0.5, 0.42 + 0.1 * (1 - grow), 0.16 * grow, h.c.r, h.c.g, h.c.b, h.seed, h.slot);
    }
    for (const p of pools) p.flush(now); blobs.mesh.visible = balls.some(b => b.on) || hearts.some(h => h.on);
  }
  function clear() {
    for (const b of balls) { b.on = false; b.onLand = b.aim = null; hide(b.slot); } for (const h of hearts) { h.on = false; hide(h.slot); }
    for (const p of pools) if (p !== blobs) { for (let i = 0; i < p.n; i++) { p.data[i * 16 + 3] = -1e3; if (p === marks) p.data[i * 16 + 7] = 0; } p.lo = 0; p.hi = p.n - 1; p.until = -1; p.ends.fill(-1); } marked = 0;
  }
  Object.assign(api, { group, hit, shoot, splash, mark, confetti, pop, glass, update, clear }); return api;
}
