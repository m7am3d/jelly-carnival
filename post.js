// The picture after the scene is drawn: contact shading, gentle bloom, then one pass for sharpness, tone and a warm, bright grade.
//
// post.look({...}) is the look of a place. Every field may be left out; each call starts again from LOOK below, which is the sunny carnival.
// Colours are '#hex', a THREE.Color or [r, g, b]. Things marked * cost nothing when they are 0 or null.
//   exposure 1      all light times this, before the film curve. 0.8 darker, 1.2 brighter
//   tint '#ffffff'  colour filter over the whole picture (keep it pale: '#dff6ff' is already clearly cool)
//   shadows, lights colour filters for the dark and for the bright parts only; may go a little over 1, so give [r, g, b]
//   saturation 1.12 0 = grey, 1 = as drawn
//   contrast 1      1.1 = crisper, 0.92 = softer; middle grey stays where it is
//   vignette 1      how much the corners darken; 0 = not at all
//   ao 1            strength of the contact shading in corners (0..1.3), up to 25 m away
//   bloom 1         strength of the glow around bright things; 2 for a night full of lamps
//   threshold 1.7   how bright (in light, before the film curve; white cloth in the sun is about 1) a thing must be before it glows. Night: about 0.9
//   shafts * null   beams of light: { at: [x, y] where they come from on the screen, 0..1 from the left and from the bottom, may lie outside, like [0.7, 1.2];
//                   colour '#fff2cc', strength 0..1 (0.25 is gentle), length 1.4 (screen heights until they are gone), width 1 (2 = broad beams), speed 1 }
//   haze * null     soft mist with distance: { colour, strength 0..1, near 15, far 60 (metres), sky 0.3 (share of it that lies over the empty background) }
//   shimmer * 0     0..1, the gentle wavering of looking through water; 0.5 is about 2 pixels
// post.mood({ slow: 0..1, rainbow: 0..1 }): treats. slow = calm lilac dream with soft edges, rainbow = a faint rainbow along the edges of the screen.
// Just switch them between 0 and 1, the fading (about half a second) happens here; both cost nothing at 0. A field left out stays as it is.
// Quality 2 = everything; 1 = without contact shading and edge smoothing, shafts also lie over near things; 0 = also without glow, sharpening and haze, and the scene in half as many pixels.
import * as THREE from 'three';

export const LOOK = { exposure: 1, tint: '#ffffff', shadows: [0.97, 0.985, 1.05], lights: [1.03, 1, 0.955], saturation: 1.12, contrast: 1, vignette: 1, ao: 1, bloom: 1, threshold: 1.7, shafts: null, haze: null, shimmer: 0 };

const VERT = 'void main(){gl_Position=vec4(position.xy,0.,1.);}';

// a broken or endless value in one pixel would spread through every later pass
const SAFE = 'vec3 safe(vec3 c){float m=max(c.r,max(c.g,c.b));return m>=0.&&m<200.?c:vec3(isinf(m)||m>=200.?6.:.5);}';

const HASH = 'float hash(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}';

// half-size view depth, taken from the top-left pixel of each 2x2 block
const DEPTH = `
uniform highp sampler2D tDepth;uniform vec2 nearFar;
void main(){
  float d=texelFetch(tDepth,min(ivec2(gl_FragCoord.xy)*2,textureSize(tDepth,0)-1),0).r;
  gl_FragColor=vec4(d>=1.?1e5:nearFar.x*nearFar.y/(nearFar.y-d*(nearFar.y-nearFar.x)),0.,0.,1.);
}`;

// ambient obscurance on a spiral of 8 taps, turned in a 4x4 pattern that the next pass averages away
const AO = `
uniform highp sampler2D tZ;uniform vec2 full,lens;uniform float pixels;
const float RADIUS=.5,TAPS=8.;
vec3 at(ivec2 p,ivec2 top){p=clamp(p,ivec2(0),top);float z=texelFetch(tZ,p,0).r;return vec3(((vec2(p)*2.+.5)/full*2.-1.)*lens*z,-z);}
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy),top=textureSize(tZ,0)-1;vec3 c=at(p,top);float z=-c.z;
  if(z>25.){gl_FragColor=vec4(1.,min(z,6e4),0.,1.);return;}
  vec3 r=at(p+ivec2(1,0),top)-c,l=c-at(p-ivec2(1,0),top),u=at(p+ivec2(0,1),top)-c,d=c-at(p-ivec2(0,1),top);
  bool right=p.x==0||p.x<top.x&&abs(r.z)<abs(l.z),up=p.y==0||p.y<top.y&&abs(u.z)<abs(d.z);
  vec3 n=normalize(cross(right?r:l,up?u:d));
  ivec2 q=p&3;float turn=float(((q.x^q.y)<<2|q.y&3)&15)/16.,reach=min(RADIUS*pixels/z,56.),r2=RADIUS*RADIUS,sum=0.;
  for(float i=0.;i<TAPS;i++){
    float k=(i+.3+turn*.7)/TAPS,a=(k*3.+turn)*6.28318;
    vec3 v=at(p+ivec2(vec2(cos(a),sin(a))*k*max(reach,3.)),top)-c;
    float vv=dot(v,v),f=max(r2-vv,0.)/r2;
    sum+=f*f*f*max(dot(v,n)-.008-.0012*z,0.)/(vv+.004)*RADIUS;
  }
  float ao=max(0.,1.-sum*2.2/TAPS);
  gl_FragColor=vec4(mix(ao,1.,smoothstep(18.,25.,z)),z,0.,1.);
}`;

const AO_BLUR = `
uniform highp sampler2D tAO;
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy),top=textureSize(tAO,0)-1;vec2 c=texelFetch(tAO,p,0).rg;float s=c.r,w=1.;
  for(int y=-2;y<2;y++)for(int x=-2;x<2;x++){
    if(x==0&&y==0)continue;
    vec2 t=texelFetch(tAO,clamp(p+ivec2(x,y),ivec2(0),top),0).rg;float k=max(0.,1.-abs(t.g-c.g)/(.04*c.g+.04));s+=t.r*k;w+=k;
  }
  gl_FragColor=vec4(s/w,c.g,0.,1.);
}`;

// highlights only; weighting each tap by its brightness keeps single hot pixels from flickering
const BRIGHT = `${SAFE}
uniform sampler2D tMap;uniform vec2 texel;uniform float threshold;
vec4 tap(vec2 uv){vec3 c=min(safe(texture2D(tMap,uv).rgb),vec3(24.));float l=max(c.r,max(c.g,c.b)),k=clamp(l-threshold,0.,1.2);k=max(k*k/2.4,l-threshold-1.2);return vec4(c*max(k,0.)/max(l,1e-3),1.)/(1.+l);}
void main(){vec2 uv=gl_FragCoord.xy*4.*texel;vec4 s=tap(uv+texel*vec2(-1.,-1.))+tap(uv+texel*vec2(1.,-1.))+tap(uv+texel*vec2(-1.,1.))+tap(uv+texel);gl_FragColor=vec4(s.rgb/s.a,1.);}`;

// a plain quarter-size copy, limited so that highlights do not smear
const SOFT = `${SAFE}
uniform sampler2D tMap;uniform vec2 texel;
vec3 tap(vec2 uv){return min(safe(texture2D(tMap,uv).rgb),vec3(3.));}
void main(){vec2 uv=gl_FragCoord.xy*4.*texel;gl_FragColor=vec4((tap(uv+texel*vec2(-1.,-1.))+tap(uv+texel*vec2(1.,-1.))+tap(uv+texel*vec2(-1.,1.))+tap(uv+texel))*.25,1.);}`;

// beams of light that spread from one point, at a quarter of the size: they are soft anyway
const SHAFTS = `${HASH}
uniform vec4 shaft;uniform vec2 shaftMore,size;uniform vec3 shaftColour;uniform float time;
float value(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
void main(){
  vec2 d=(gl_FragCoord.xy/size-shaft.xy)*vec2(size.x/size.y,1.);float far=length(d),t=time*.07*shaftMore.y,fade=clamp(1.-far/shaft.z,0.,1.);vec2 w=d/max(far,1e-3)*shaftMore.x;
  float ray=value(w*7.+t+40.)*.65+value(w*17.-t*1.7+90.)*.35;gl_FragColor=vec4(shaftColour*shaft.w*(smoothstep(.4,.85,ray)+.05)*fade*fade,1.);
}`;

const DOWN = `
uniform sampler2D tMap;uniform vec2 texel;
void main(){vec2 uv=gl_FragCoord.xy*2.*texel;vec3 s=texture2D(tMap,uv).rgb*4.;
s+=texture2D(tMap,uv+texel*vec2(-1.,-1.)).rgb+texture2D(tMap,uv+texel*vec2(1.,-1.)).rgb+texture2D(tMap,uv+texel*vec2(-1.,1.)).rgb+texture2D(tMap,uv+texel).rgb;gl_FragColor=vec4(s/8.,1.);}`;

// added onto the next larger level
const UP = `
uniform sampler2D tMap;uniform vec2 texel;
void main(){vec2 uv=gl_FragCoord.xy*.5*texel;vec3 s=vec3(0.);
for(int y=-1;y<2;y++)for(int x=-1;x<2;x++)s+=texture2D(tMap,uv+texel*vec2(x,y)).rgb*float((2-abs(x))*(2-abs(y)));gl_FragColor=vec4(s/16.*.8,1.);}`;

const FINAL = `${SAFE}
uniform sampler2D tMap,tBloom;uniform highp sampler2D tAO,tDepth;uniform vec2 texel,nearFar;uniform float frame,aspect,time,slow,rainbow;uniform sampler2D tSoft,tShafts;
float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
${HASH}
vec3 tone(vec2 uv){vec3 c=safe(texture2D(tMap,uv).rgb);return c/(1.+luma(c));}
float squash(ivec2 p,ivec2 top){float l=luma(safe(texelFetch(tMap,clamp(p,ivec2(0),top),0).rgb));return l/(1.+l);}
vec3 hue(float h){return .5+.5*cos(6.28318*(h+vec3(0.,.33,.67)));}
#ifdef FULL
float shade(ivec2 p,float z){
  if(z>25.)return 1.; // clouds leave no depth: shading of far things would show through them
  float s=0.,w=1e-4;ivec2 h=p>>1,o=p&1,top=textureSize(tAO,0)-1;
  for(int y=0;y<=o.y;y++)for(int x=0;x<=o.x;x++){
    vec2 t=texelFetch(tAO,min(h+ivec2(x,y),top),0).rg;float k=1./(.02+abs(t.g-z)/(.01*z+.01));s+=t.r*k;w+=k;
  }
  return .2+.8*s/w;
}
#endif
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy),top=textureSize(tMap,0)-1;vec2 uv=gl_FragCoord.xy*texel,screen=uv;
  #ifdef SHIMMER
  uv+=SHIMMER*vec2(sin(uv.y*21.+time*1.1)+.6*sin(uv.y*47.-time*.8+uv.x*5.),.8*cos(uv.x*17.+time*.9))*vec2(.0016/aspect,.0016);p=clamp(ivec2(uv/texel),ivec2(0),top);
  #endif
  #ifdef LOW
  vec3 c=safe(texture2D(tMap,uv).rgb);
  #else
  #ifdef SHIMMER
  vec3 c=safe(texture2D(tMap,uv).rgb);
  #else
  vec3 c=safe(texelFetch(tMap,p,0).rgb);
  #endif

  float l=luma(c),m=l/(1.+l),a=squash(p+ivec2(1,0),top),b=squash(p-ivec2(1,0),top),d=squash(p+ivec2(0,1),top),e=squash(p-ivec2(0,1),top);
  float low=min(m,min(min(a,b),min(d,e))),high=max(m,max(max(a,b),max(d,e)));
  if(high-low<.005){ // smooth sky: spread the steps of the compact colour format
    float t=hash(gl_FragCoord.xy+frame*5.3)*6.28318;vec2 o=vec2(cos(t),sin(t))*texel*9.;
    vec3 wide=(safe(texture2D(tMap,uv+o).rgb)+safe(texture2D(tMap,uv-o).rgb))*.5;c=mix(c,wide,step(abs(wide-c),c*.025));
  }
  float crisp=clamp(m+(m-(a+b+d+e)*.25)*.45,low,high);
  #ifdef FULL
  float edge=smoothstep(.14,.28,high-low);c*=mix(crisp/(1.-crisp)/max(l,1e-4),1.,edge);
  if(edge>0.){ // multisampling leaves steps where something dark stands before bright sky; blend along the edge, in tones as the eye sees them
    float nw=luma(tone(uv+texel*vec2(-.5,.5))),ne=luma(tone(uv+texel*.5)),sw=luma(tone(uv-texel*.5)),se=luma(tone(uv+texel*vec2(.5,-.5)));
    vec2 along=vec2(sw+se-nw-ne,nw+sw-ne-se);along=clamp(along/(min(abs(along.x),abs(along.y))+max((nw+ne+sw+se)*.03,.008)),-5.,5.)*texel;
    vec3 near=(tone(uv-along/6.)+tone(uv+along/6.))*.5,wide=near*.5+(tone(uv-along*.5)+tone(uv+along*.5))*.25;float w=luma(wide);
    if(w>low&&w<high)near=wide;c=mix(c,near/max(1.-luma(near),.02),edge);
  }
  #else
  c*=crisp/(1.-crisp)/max(l,1e-4);
  #endif

  #endif

  #ifdef DEPTH
  float z=nearFar.x*nearFar.y/(nearFar.y-texelFetch(tDepth,p,0).r*(nearFar.y-nearFar.x));
  #else
  float z=30.;
  #endif
  #ifdef FULL
  float ao=mix(1.,shade(p,z),AO);ao=mix(ao,1.,smoothstep(.5,2.6,l)*.55); // sunlit surfaces keep most of their light
  c*=mix(vec3(ao),vec3(1.),(1.-ao)*c/(c+1.)*.6);            // and light bounces between bright neighbours
  #endif

  #ifdef MOOD
  if(slow>0.){float e=slow*.85*smoothstep(.3,.68,length((screen-.5)*vec2(1.,.9)));c=mix(c,texture2D(tSoft,uv).rgb,e);} // soft towards the edges
  #endif
  #if defined(HAZE)&&defined(DEPTH)
  c=mix(c,HAZE_COLOUR,HAZE.x*(z>nearFar.y*.98?HAZE.w:smoothstep(HAZE.y,HAZE.z,z)));
  #endif
  #ifdef SHAFTS
  c+=texture2D(tShafts,screen).rgb*(.3+.7*smoothstep(3.,28.,z));
  #endif
  #ifndef LOW
  c+=texture2D(tBloom,uv).rgb*BLOOM;
  #endif
  vec2 v=(screen-.5)*vec2(min(aspect,1.8)/1.8,1.);float r=dot(v,v);c*=GAIN*(1.-(.4*r*r+.08*r)*VIGNETTE);

  float g=luma(c);
  c=max(mix(vec3(g),c,SATURATION),0.);
  c*=mix(SHADOWS,LIGHTS,smoothstep(.03,.9,g)); // cool shadows, warm lights
  #ifdef MOOD
  if(slow>0.)c=mix(c,mix(vec3(luma(c)),c,.82)*vec3(.98,.95,1.16)+vec3(.012,.008,.03),slow*.85);
  #endif

  #ifdef TONE_MAPPING
  c=toneMapping(c);
  #endif
  #ifdef MOOD
  if(rainbow>0.){
    vec2 e=abs(screen-.5)*2.;float edge=pow(e.x,14.)+pow(e.y,9.);vec2 q=(screen-.5)*vec2(aspect,1.);
    vec3 h=hue(atan(q.y,q.x)/6.28318*2.+time*.06);c+=h*h*min(edge,1.)*rainbow*.4*(1.-min(c,1.)*.75);
  }
  #endif
  c=linearToOutputTexel(vec4(c,1.)).rgb;
  #ifdef CONTRAST
  c+=c*(1.-c)*(c-.45)*CONTRAST;
  #endif
  vec2 s=gl_FragCoord.xy+vec2(frame*37.,frame*17.);float n=hash(s)+hash(s+71.7)-1.,y=luma(c);
  gl_FragColor=vec4(c+n*(1.+3.2*y*(1.-y))/255.,1.);
}`;

export function makePost(renderer, scene, camera) {
  const quadScene = new THREE.Scene(), quadCam = new THREE.Camera(), geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const quad = new THREE.Mesh(geo); quad.frustumCulled = false; quadScene.add(quad); quadScene.matrixWorldAutoUpdate = false;

  const u = v => ({ value: v }), nearFar = u(new THREE.Vector2()), lens = u(new THREE.Vector2());
  const pass = (fragmentShader, uniforms, extra) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  const target = (type, format, filter, extra) => new THREE.WebGLRenderTarget(1, 1, { type, format, minFilter: filter, magFilter: filter, depthBuffer: false, ...extra });

  const depth = new THREE.DepthTexture(1, 1, THREE.FloatType);
  // 4x multisampling with 11-bit floats: 16-bit ones cost 0.8 ms more on an M4 for no visible gain once dithered
  const hdr = target(THREE.UnsignedInt101111Type, THREE.RGBFormat, THREE.LinearFilter, { depthBuffer: true, depthTexture: depth, samples: 4 });
  const halfZ = target(THREE.FloatType, THREE.RedFormat, THREE.NearestFilter);
  const aoA = target(THREE.HalfFloatType, THREE.RGFormat, THREE.NearestFilter), aoB = aoA.clone();
  const bloom = [0, 1, 2, 3].map(() => target(THREE.UnsignedInt101111Type, THREE.RGBFormat, THREE.LinearFilter));

  const soft = target(THREE.UnsignedInt101111Type, THREE.RGBFormat, THREE.LinearFilter), softB = soft.clone(), beams = soft.clone(); // the blurred picture, only drawn for mood.slow

  const hdrTexel = u(new THREE.Vector2()), outTexel = u(new THREE.Vector2()), full = u(new THREE.Vector2());
  const mat = {
    depth: pass(DEPTH, { tDepth: u(depth), nearFar }),
    ao: pass(AO, { tZ: u(halfZ.texture), full, lens, pixels: u(1) }),
    aoBlur: pass(AO_BLUR, { tAO: u(aoA.texture) }),
    bright: pass(BRIGHT, { tMap: u(hdr.texture), texel: hdrTexel, threshold: u(1.7) }),
    soft: pass(SOFT, { tMap: u(hdr.texture), texel: hdrTexel }),
    shafts: pass(SHAFTS, { shaft: u(new THREE.Vector4()), shaftMore: u(new THREE.Vector2()), shaftColour: u(new THREE.Vector3()), size: u(new THREE.Vector2()), time: u(0) }),
    down: pass(DOWN, { tMap: u(null), texel: u(new THREE.Vector2()) }),
    upOver: pass(UP.replace('*.8', ''), { tMap: u(null), texel: u(new THREE.Vector2()) }),
    up: pass(UP, { tMap: u(null), texel: u(new THREE.Vector2()) }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }),
  };
  const finalUniforms = { tMap: u(hdr.texture), tBloom: u(bloom[0].texture), tAO: u(aoB.texture), tDepth: u(depth), texel: outTexel, nearFar, frame: u(0), aspect: u(1),
    time: u(0), slow: u(0), rainbow: u(0), tSoft: u(soft.texture), tShafts: u(beams.texture) };
  // the last pass: made only from the parts in use, with the numbers of the look written into it; every version is built once
  const finals = {}, num = v => (+v).toFixed(5), vec = l => `vec${l.length}(${l.map(num)})`; let on = {}; const depthUsed = q => q === 2 || q === 1 && !!on.HAZE;
  const final = (q, mood) => {
    const defines = { ...on, ...(q === 0 ? { LOW: 1 } : q === 2 ? { FULL: 1 } : {}), ...(depthUsed(q) ? { DEPTH: 1 } : {}), ...(mood ? { MOOD: 1 } : {}) }, id = on.id + q + mood; delete defines.id;
    return finals[id] ||= pass(FINAL, finalUniforms, { defines, toneMapped: true });
  };
  const ready = () => { for (const q of [2, 1, 0]) for (const mood of [false, true]) { quad.material = final(q, mood); renderer.compile(quadScene, quadCam); } }; // now, not in the middle of a round

  const draw = (material, to) => { quad.material = material; renderer.setRenderTarget(to); renderer.render(quadScene, quadCam); };
  const step = (material, from, to) => { material.uniforms.tMap.value = from.texture; material.uniforms.texel.value.set(1 / from.width, 1 / from.height); draw(material, to); };
  let quality = 2, size = [1, 1, 1], hit = 0, hitAt = 0, last = 0;
  const F = finalUniforms, want = { slow: 0, rainbow: 0 }, rgb = c => (Array.isArray(c) ? c : new THREE.Color(c).toArray());

  function look(given = {}, build = true) {
    const l = { ...LOOK, ...given };
    const s = { at: [0.5, 1.1], colour: '#fff2cc', strength: 0, length: 1.4, width: 1, speed: 1, ...l.shafts }, h = { colour: '#cfe8ff', strength: 0, near: 15, far: 60, sky: 0.3, ...l.haze }, b = mat.shafts.uniforms;
    b.shaft.value.set(s.at[0], s.at[1], s.length, s.strength); b.shaftMore.value.set(1 / s.width, s.speed); b.shaftColour.value.fromArray(rgb(s.colour)); mat.bright.uniforms.threshold.value = l.threshold;
    on = { GAIN: vec(rgb(l.tint).map(v => v * l.exposure)), SHADOWS: vec(rgb(l.shadows)), LIGHTS: vec(rgb(l.lights)), SATURATION: num(l.saturation), VIGNETTE: num(l.vignette), AO: num(l.ao), BLOOM: num(l.bloom * 0.06) };
    if (l.contrast !== 1) on.CONTRAST = num((l.contrast - 1) * 4); if (l.shimmer > 0) on.SHIMMER = num(l.shimmer); if (s.strength > 0) on.SHAFTS = 1; if (h.strength > 0) Object.assign(on, { HAZE: vec([h.strength, h.near, h.far, h.sky]), HAZE_COLOUR: vec(rgb(h.colour)) });
    on.id = JSON.stringify(on);
    if (build) ready();
  }
  look({}, false);

  function effects() {
    if (on.SHAFTS) { mat.shafts.uniforms.time.value = F.time.value; draw(mat.shafts, beams); }
    if (F.slow.value > 0) { draw(mat.soft, soft); step(mat.down, soft, softB); step(mat.upOver, softB, soft); }
    if (quality === 0) return;
    draw(mat.bright, bloom[0]);
    for (let i = 1; i < bloom.length; i++) step(mat.down, bloom[i - 1], bloom[i]);
    for (let i = bloom.length - 1; i > 0; i--) step(mat.up, bloom[i], bloom[i - 1]);
    nearFar.value.set(camera.near, camera.far); if (quality < 2) return;
    const tan = 1 / camera.projectionMatrix.elements[5]; lens.value.set(tan * camera.aspect, tan); mat.ao.uniforms.pixels.value = halfZ.height / (2 * tan);
    draw(mat.depth, halfZ); draw(mat.ao, aoA); draw(mat.aoBlur, aoB);
  }
  function setSize(w, h, ratio = 1) {
    size = [w, h, ratio];
    const W = Math.max(1, Math.floor(w * ratio)), H = Math.max(1, Math.floor(h * ratio)), k = quality === 0 ? 0.68 : 1; // lowest quality: the scene in half as many pixels, spread out by the last pass
    const sw = Math.ceil(W * k), sh = Math.ceil(H * k), hw = Math.ceil(sw / 2), hh = Math.ceil(sh / 2);
    hdr.setSize(sw, sh); for (const t of [halfZ, aoA, aoB]) t.setSize(hw, hh);
    for (const t of [soft, beams]) t.setSize(Math.ceil(sw / 4), Math.ceil(sh / 4)); mat.shafts.uniforms.size.value.set(beams.width, beams.height); softB.setSize(Math.ceil(sw / 8), Math.ceil(sh / 8));
    bloom.forEach((t, i) => t.setSize(Math.ceil(sw / (4 << i)), Math.ceil(sh / (4 << i))));
    hdrTexel.value.set(1 / sw, 1 / sh); outTexel.value.set(1 / W, 1 / H); full.value.set(sw, sh); finalUniforms.aspect.value = W / H;
  }

  return {
    render() {
      const { info, autoClear } = renderer, auto = info.autoReset, zoom = camera.zoom, t = (performance.now() - hitAt) / 1000, push = hit * Math.exp(-t * 11) * Math.cos(t * 17) * Math.min(1, t * 40);
      info.autoReset = false; info.reset(); // so renderer.info covers the whole frame
      if (t < 0.6 && hit) { camera.zoom = zoom * (1 + push); camera.updateProjectionMatrix(); }
      hdr.resolveDepthBuffer = depthUsed(quality);
      const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now; F.time.value = now / 1000 % 3600;
      for (const k in want) { const v = F[k].value + (want[k] - F[k].value) * (1 - Math.exp(-dt * 5)); F[k].value = Math.abs(v - want[k]) < 0.004 ? want[k] : v; }
      renderer.setRenderTarget(hdr); renderer.render(scene, camera);
      renderer.autoClear = false;
      effects();
      finalUniforms.frame.value = (finalUniforms.frame.value + 1) % 61;
      draw(final(quality, F.slow.value > 0 || F.rainbow.value > 0), null);
      if (camera.zoom !== zoom) { camera.zoom = zoom; camera.updateProjectionMatrix(); } // so that aiming never sees it
      renderer.autoClear = autoClear; info.autoReset = auto;
    },
    setSize, hdr, look: given => look(given ?? {}),
    mood({ slow = want.slow, rainbow = want.rainbow } = {}) { want.slow = Math.min(1, Math.max(0, slow)); want.rainbow = Math.min(1, Math.max(0, rainbow)); },
    setQuality(q) { q = Math.max(0, Math.min(2, Math.round(q))); if (q === quality) return; quality = q; setSize(...size); },
    kick(strength = 1) { hit = Math.min(2, Math.max(0, strength)) * 0.022; hitAt = performance.now(); },
  };
}
