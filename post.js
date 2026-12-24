// The picture after the scene is drawn: contact shading, gentle bloom, then one pass for sharpness, tone and a warm, bright grade.
import * as THREE from 'three';

const VERT = 'void main(){gl_Position=vec4(position.xy,0.,1.);}';

// a broken or endless value in one pixel would spread through every later pass
const SAFE = 'vec3 safe(vec3 c){float m=max(c.r,max(c.g,c.b));return m>=0.&&m<200.?c:vec3(isinf(m)||m>=200.?6.:.5);}';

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
  if(z>90.){gl_FragColor=vec4(1.,min(z,6e4),0.,1.);return;}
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
  gl_FragColor=vec4(mix(ao,1.,smoothstep(50.,90.,z)),z,0.,1.);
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
uniform sampler2D tMap;uniform vec2 texel;
vec4 tap(vec2 uv){vec3 c=min(safe(texture2D(tMap,uv).rgb),vec3(24.));float l=max(c.r,max(c.g,c.b)),k=clamp(l-1.7,0.,1.2);k=max(k*k/2.4,l-2.9);return vec4(c*max(k,0.)/max(l,1e-3),1.)/(1.+l);}
void main(){vec2 uv=gl_FragCoord.xy*4.*texel;vec4 s=tap(uv+texel*vec2(-1.,-1.))+tap(uv+texel*vec2(1.,-1.))+tap(uv+texel*vec2(-1.,1.))+tap(uv+texel);gl_FragColor=vec4(s.rgb/s.a,1.);}`;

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
uniform sampler2D tMap,tBloom;uniform highp sampler2D tAO,tDepth;uniform vec2 texel,nearFar;uniform float frame,aspect;
float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
float hash(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float squash(ivec2 p,ivec2 top){float l=luma(safe(texelFetch(tMap,clamp(p,ivec2(0),top),0).rgb));return l/(1.+l);}
#ifdef FULL
float shade(ivec2 p,float z){
  if(z>90.)return 1.;
  float s=0.,w=1e-4;ivec2 h=p>>1,o=p&1,top=textureSize(tAO,0)-1;
  for(int y=0;y<=o.y;y++)for(int x=0;x<=o.x;x++){
    vec2 t=texelFetch(tAO,min(h+ivec2(x,y),top),0).rg;float k=1./(.02+abs(t.g-z)/(.01*z+.01));s+=t.r*k;w+=k;
  }
  return .2+.8*s/w;
}
#endif
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy),top=textureSize(tMap,0)-1;vec2 uv=gl_FragCoord.xy*texel;
  
  #ifdef LOW
  vec3 c=safe(texture2D(tMap,uv).rgb);
  #else
  vec3 c=safe(texelFetch(tMap,p,0).rgb);

  float l=luma(c),m=l/(1.+l),a=squash(p+ivec2(1,0),top),b=squash(p-ivec2(1,0),top),d=squash(p+ivec2(0,1),top),e=squash(p-ivec2(0,1),top);
  float low=min(m,min(min(a,b),min(d,e))),high=max(m,max(max(a,b),max(d,e)));
  if(high-low<.005){ // smooth sky: spread the steps of the compact colour format
    float t=hash(gl_FragCoord.xy+frame*5.3)*6.28318;vec2 o=vec2(cos(t),sin(t))*texel*9.;
    vec3 wide=(safe(texture2D(tMap,uv+o).rgb)+safe(texture2D(tMap,uv-o).rgb))*.5;c=mix(c,wide,step(abs(wide-c),c*.025));
  }
  float crisp=clamp(m+(m-(a+b+d+e)*.25)*.45,low,high);
  c*=crisp/(1.-crisp)/max(l,1e-4);

  #endif

  #ifdef FULL
  float z=nearFar.x*nearFar.y/(nearFar.y-texelFetch(tDepth,p,0).r*(nearFar.y-nearFar.x)),ao=shade(p,z);ao=mix(ao,1.,smoothstep(.5,2.6,l)*.55); // sunlit surfaces keep most of their light
  c*=mix(vec3(ao),vec3(1.),(1.-ao)*c/(c+1.)*.6);            // and light bounces between bright neighbours
  #endif

  #ifndef LOW
  c+=texture2D(tBloom,uv).rgb*.06;
  #endif
  vec2 v=(uv-.5)*vec2(min(aspect,1.8)/1.8,1.);float r=dot(v,v);c*=1.-.4*r*r-.08*r;

  float g=luma(c);
  c=max(mix(vec3(g),c,1.12),0.);
  c*=mix(vec3(.97,.985,1.05),vec3(1.03,1.,.955),smoothstep(.03,.9,g)); // cool shadows, warm lights

  #ifdef TONE_MAPPING
  c=toneMapping(c);
  #endif
  c=linearToOutputTexel(vec4(c,1.)).rgb;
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

  const hdrTexel = u(new THREE.Vector2()), outTexel = u(new THREE.Vector2()), full = u(new THREE.Vector2());
  const mat = {
    depth: pass(DEPTH, { tDepth: u(depth), nearFar }),
    ao: pass(AO, { tZ: u(halfZ.texture), full, lens, pixels: u(1) }),
    aoBlur: pass(AO_BLUR, { tAO: u(aoA.texture) }),
    bright: pass(BRIGHT, { tMap: u(hdr.texture), texel: hdrTexel }),
    down: pass(DOWN, { tMap: u(null), texel: u(new THREE.Vector2()) }),
    up: pass(UP, { tMap: u(null), texel: u(new THREE.Vector2()) }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }),
  };
  const finalUniforms = { tMap: u(hdr.texture), tBloom: u(bloom[0].texture), tAO: u(aoB.texture), tDepth: u(depth), texel: outTexel, nearFar, frame: u(0), aspect: u(1) };
  const final = [{ LOW: 1 }, {}, { FULL: 1 }].map(defines => pass(FINAL, finalUniforms, { defines, toneMapped: true }));

  const draw = (material, to) => { quad.material = material; renderer.setRenderTarget(to); renderer.render(quadScene, quadCam); };
  const step = (material, from, to) => { material.uniforms.tMap.value = from.texture; material.uniforms.texel.value.set(1 / from.width, 1 / from.height); draw(material, to); };
  let quality = 2, size = [1, 1, 1], hit = 0, hitAt = 0;

  function effects() {
    if (quality === 0) return;
    draw(mat.bright, bloom[0]);
    for (let i = 1; i < bloom.length; i++) step(mat.down, bloom[i - 1], bloom[i]);
    for (let i = bloom.length - 1; i > 0; i--) step(mat.up, bloom[i], bloom[i - 1]);
    if (quality < 2) return;
    const tan = 1 / camera.projectionMatrix.elements[5];
    nearFar.value.set(camera.near, camera.far); lens.value.set(tan * camera.aspect, tan); mat.ao.uniforms.pixels.value = halfZ.height / (2 * tan);
    draw(mat.depth, halfZ); draw(mat.ao, aoA); draw(mat.aoBlur, aoB);
  }
  function setSize(w, h, ratio = 1) {
    size = [w, h, ratio];
    const W = Math.max(1, Math.floor(w * ratio)), H = Math.max(1, Math.floor(h * ratio)), k = quality === 0 ? 0.68 : 1; // lowest quality: the scene in half as many pixels, spread out by the last pass
    const sw = Math.ceil(W * k), sh = Math.ceil(H * k), hw = Math.ceil(sw / 2), hh = Math.ceil(sh / 2);
    hdr.setSize(sw, sh); for (const t of [halfZ, aoA, aoB]) t.setSize(hw, hh);
    bloom.forEach((t, i) => t.setSize(Math.ceil(sw / (4 << i)), Math.ceil(sh / (4 << i))));
    hdrTexel.value.set(1 / sw, 1 / sh); outTexel.value.set(1 / W, 1 / H); full.value.set(sw, sh); finalUniforms.aspect.value = W / H;
  }

  return {
    render() {
      const { info, autoClear } = renderer, auto = info.autoReset, zoom = camera.zoom, t = (performance.now() - hitAt) / 1000, push = hit * Math.exp(-t * 11) * Math.cos(t * 17) * Math.min(1, t * 40);
      info.autoReset = false; info.reset(); // so renderer.info covers the whole frame
      if (t < 0.6 && hit) { camera.zoom = zoom * (1 + push); camera.updateProjectionMatrix(); }
      hdr.resolveDepthBuffer = quality === 2;
      renderer.setRenderTarget(hdr); renderer.render(scene, camera);
      renderer.autoClear = false;
      effects();
      finalUniforms.frame.value = (finalUniforms.frame.value + 1) % 61;
      draw(final[quality], null);
      if (camera.zoom !== zoom) { camera.zoom = zoom; camera.updateProjectionMatrix(); } // so that aiming never sees it
      renderer.autoClear = autoClear; info.autoReset = auto;
    },
    setSize, hdr,
    setQuality(q) { q = Math.max(0, Math.min(2, Math.round(q))); if (q === quality) return; quality = q; setSize(...size); },
    kick(strength = 1) { hit = Math.min(2, Math.max(0, strength)) * 0.022; hitAt = performance.now(); },
  };
}
