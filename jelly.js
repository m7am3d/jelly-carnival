// The friendly wobbly jelly monsters. One draw call each (plus one in the shadow map, plus one for a balloon):
// body, arms, hands and horns / ears / antennae are one shared mesh that the vertex shader shapes and wobbles from uniforms;
// face, bubbles, inner core and paint are drawn by the fragment shader. A pooled jelly becomes another one by changing numbers only.
import * as THREE from 'three';
import { COLOURS, SUN } from './stage.js';

const PAINT = 8, BLOBS = 12, TAU = Math.PI * 2;
// deep = the thick middle, edge = where light comes through, trim = horns and antenna balls, iris
const LOOKS = {
  pink: { deep: '#e0186f', edge: '#ff9ccb', trim: '#ffe9a0', iris: '#5a2a86' },
  blue: { deep: '#0a50dc', edge: '#5cd2ff', trim: '#ffd84a', iris: '#174a96' },
  purple: { deep: '#6a1fd0', edge: '#d58cff', trim: '#3fe0c0', iris: '#1c7f86' },
  orange: { deep: '#ee5200', edge: '#ffc04a', trim: '#ffe7a8', iris: '#7a3a10' },
  green: { deep: '#239a10', edge: '#c0fa50', trim: '#ffd23e', iris: '#2c6b1a' },
  yellow: { base: '#ffdc1c', deep: '#ffb000', edge: '#fff27a', trim: '#ff5f98', iris: '#8a4a12' },
  golden: { base: '#ffb42a', deep: '#c86a00', edge: '#ffe27a', trim: '#fff6d8', iris: '#7a3c08' } // the rare one: honey-gold metal that glows and twinkles
};

// ---------------------------------------------------------------- the shared mesh
// position = a direction (body, hands) or a point on a ring (tubes); a = (part, side, along); part 0 body, 1 arm, 2 hand, 3 topper
let GEO = null, BALLOON = null;
function mesh() {
  const pos = [], a = [], idx = [];
  const grid = (cols, rows, part, side, f) => {
    const base = pos.length / 3;
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) { const [x, y, z, t] = f(c / cols, r / rows); pos.push(x, y, z); a.push(part, side, t); }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const i = base + r * (cols + 1) + c, k = i + cols + 1; idx.push(i, k, i + 1, i + 1, k, k + 1); }
  };
  const ball = (u, v) => { const th = v * Math.PI, ph = u * TAU; return [Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph), 0]; };
  const ring = (u, v) => [Math.sin(u * TAU), 0, Math.cos(u * TAU), v];
  grid(60, 34, 0, 0, (u, v) => ball(u - 0.16 * Math.sin(u * TAU) / TAU * 2, v)); // more columns towards the back would be wasted: they crowd to the front
  for (const s of [-1, 1]) { grid(14, 9, 1, s, (u, v) => ring(u, 1 - v)); grid(24, 16, 2, s, ball); grid(12, 14, 3, s, (u, v) => ring(u, 1 - v)); }
  return pack(pos, a, idx);
}
function pack(pos, a, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('a', new THREE.Float32BufferAttribute(a, 3));
  g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 2.1); return g;
}

const PAINT_GLSL = /* glsl */`
uniform vec4 uSp[${PAINT}],uSpC[${PAINT}],uBl[${PAINT * BLOBS}];uniform int uSpN;
float jh(float n){return fract(sin(n*12.9898)*43758.5453);}
float blob(float d2,float r){float k=max(0.,1.-d2/(4.*r*r));return k*k*1.7778;}
vec3 rough(vec3 q){return q+.035*sin(q.yzx*13.+uSeed*7.)+.014*sin(q.zxy*31.+uSeed*3.);} // so that no outline is a clean circle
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
}
float thick(float f){return f<=1.?0.:1.-exp(-(f-1.)*1.9);}`;

const SHAPE_GLSL = /* glsl */`
attribute vec3 a;
uniform vec4 uBody,uBody2,uDef,uLean,uRip[2],uTop,uTop2,uEye[3];uniform vec2 uRipT,uFace,uOpen;uniform vec3 uHand[2];uniform float uArm,uSeed;
varying vec3 vQ,vEyeL,vPart;
vec3 jPos,jNrm;
${PAINT_GLSL}
// from a direction to the body at rest: wide flat bottom, round top, bottom on y = 0
vec3 rest(vec3 q){float y2=q.y*q.y,k=q.y<0.?uBody.z:uBody.w,v=q.y<0.?1.-uBody.y*y2:1.+uBody.x*y2;return vec3(q.x*uBody2.x*(1.+k*y2),uBody2.z*(1.-uBody.y+q.y*v),q.z*uBody2.y*(1.+k*y2));}
float ripple(vec3 q){float o=0.;for(int i=0;i<2;i++){if(uRip[i].w>.001){float d=acos(clamp(dot(q,uRip[i].xyz),-1.,1.)),t=uRipT[i];o+=uRip[i].w*exp(-3.2*t)*(cos(7.*d-17.*t)*exp(-1.1*d)-1.7*exp(-d*d*5.)*exp(-t*7.));}}return o;}
// squash, sideways oval, belly, twist and lean, keeping the volume
vec3 bend(vec3 p){float h=p.y/1.8,w=inversesqrt(max(uDef.x,.2))*(1.+uDef.z*sin(clamp(h,0.,1.)*3.1416));p.y*=uDef.x;p.x*=w*(1.+uDef.y);p.z*=w*(1.-uDef.y);
  float tw=uDef.w*h,c=cos(tw),s=sin(tw);p.xz=mat2(c,-s,s,c)*p.xz;float hh=min(h*h,1.6);p.xz+=uLean.xy*hh;p.y-=dot(uLean.xy,uLean.xy)*.28*hh;return p;}
vec3 skin(vec3 q){return bend(rest(q)+q*ripple(q));}
vec3 turn(vec3 q){float c=cos(uFace.x),s=sin(uFace.x);q.xz=mat2(c,s,-s,c)*q.xz;c=cos(uFace.y);s=sin(uFace.y);q.yz=mat2(c,s,-s,c)*q.yz;return q;}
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
    float h=0.;vec3 qr=rough(q);for(int i=0;i<uSpN;i++)h=max(h,thick(splat(qr,i)));jPos+=jNrm*h*.035;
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
uniform mat3 normalMatrix;uniform float uSeed;
uniform vec3 uBase,uDeep,uEdge,uTrim,uIris,uSunV,uLook;
uniform vec4 uEye[3],uMouth,uMouth2,uBrow,uMark;uniform vec2 uFace,uOpen;uniform vec4 uTop;uniform float uTime,uArc,uPupil,uCheek,uGold;
varying vec3 vQ,vEyeL,vPart;
${PAINT_GLSL}
vec3 turn(vec3 q){float c=cos(uFace.x),s=sin(uFace.x);q.xz=mat2(c,s,-s,c)*q.xz;c=cos(uFace.y);s=sin(uFace.y);q.yz=mat2(c,s,-s,c)*q.yz;return q;}
vec3 back(vec3 q){float c=cos(uFace.y),s=sin(uFace.y);q.yz=mat2(c,-s,s,c)*q.yz;c=cos(uFace.x);s=sin(uFace.x);q.xz=mat2(c,-s,s,c)*q.xz;return q;}
float hash3(vec3 p){p=fract(p*vec3(.1031,.11369,.13787));p+=dot(p,p.yzx+19.19);return fract((p.x+p.y)*p.z);}
float cut(float d){float w=max(fwidth(d),1e-4);return clamp(.5+d/min(w,.25),0.,1.);} // 1 inside, one pixel soft
float cap(vec2 p,vec2 b,float r){float h=clamp(dot(p,b)/dot(b,b),0.,1.);return r-length(p-b*h);}
`;

// everything that decides colour, bump and gloss; runs where three would read its roughness map
const LOOK_GLSL = /* glsl */`
vec3 jN=normalize(vNormal),jV=normalize(vViewPosition),jGlow=vec3(0.),jBump=vec3(0.);float jGloss=1.,jMetal=0.,jH=0.;
roughnessFactor=.13;
{
  float part=floor(vPart.x+.5),nv=clamp(dot(jN,jV),0.,1.);vec3 alb;
  vec3 el=normalize(vEyeL);
  if(part<.5){
    vec3 q=normalize(vQ),rd=normalize(-el-q*.55);
    // a soft core: how close the look-through ray passes to the middle
    float core=smoothstep(.95,.1,length(cross(q-vec3(0.,-.12,0.),rd)));
    alb=mix(mix(uBase,uEdge,.75),uBase,smoothstep(.0,.5,nv));alb=mix(alb,uDeep,core*.7*smoothstep(-1.,.5,q.y+.55));
    // little bubbles hanging inside at three depths; they fade when they get smaller than a pixel or two
    float px=length(fwidth(q))*5.;float bub=0.;
    if(px<.5)for(int i=0;i<3;i++){float d=.16+.27*float(i),sc=4.6-.7*float(i);vec3 p=(q+rd*d)*sc+uSeed*3.7+vec3(0.,-uTime*.09,0.),id=floor(p),f=fract(p)-.5;float h=hash3(id+float(i)*17.);
      if(h>.6){vec3 j=(vec3(fract(h*91.7),fract(h*47.3),fract(h*133.1))-.5)*.5;float r=.09+.17*fract(h*71.3);vec3 o=f-j;float l=length(o-rd*dot(o,rd))/r;
        bub+=(smoothstep(1.,.86,l)*(.22+.78*smoothstep(.45,1.,l))+1.6*smoothstep(.42,.1,length((o-rd*dot(o,rd))/r-vec3(-.35,.42,.2))))*(.75-.2*float(i))*(1.-px*2.);}}
    alb=mix(alb,uEdge*1.05,clamp(bub,0.,1.)*.36);jGlow+=uEdge*bub*.04;
    // markings: freckles or big soft spots
    if(uMark.x>.5){vec3 f=q;if(uMark.x<1.5){f=turn(q);float k=0.;for(int i=0;i<3;i++){vec2 c=vec2(.47+.085*float(i),.13+.055*(i==1?1.:-.2));k=max(k,cut(.021-length(vec2(abs(f.x),f.y)-c)));}alb=mix(alb,uDeep*.75,k*.75*step(0.,f.z));}
      else{float k=0.;for(int i=0;i<9;i++){float n=float(i)*2.399+uSeed,y=.93-float(i)*.13;vec3 c=normalize(vec3(sin(n),y,cos(n)*(.4)-.55));k=max(k,smoothstep(0.,.02,.1+.07*jh(n)-length(q-c)));}alb=mix(alb,mix(uEdge,uBase,.25),k*.6);}}
  }else if(part<2.5){alb=mix(mix(uBase,uEdge,.5),uBase,smoothstep(.0,.4,nv));alb=mix(alb,uDeep,.25*smoothstep(.4,1.,nv));}
  else{
    float t=vPart.y;alb=mix(uEdge,uBase,smoothstep(.0,.7,nv));
    if(uTop.x<1.5){float s=t*4.2;alb=mix(uTrim,uTrim*mix(vec3(1.),uBase,.45),smoothstep(.42,.5,abs(fract(s)-.5)));alb=mix(alb,mix(uTrim,vec3(1.),.4),pow(1.-nv,2.));roughnessFactor=.22;}
    else if(uTop.x<2.5){vec3 lc=vec3(vQ.x,vQ.y,0.);alb=mix(alb,uDeep,.25*nv);}
    else if(t>.5){alb=mix(mix(uTrim,vec3(1.),.45),uTrim,smoothstep(0.,.6,nv));jGlow+=uTrim*.12;}
  }
  if(uGold>.5){ // polished honey-gold: a warm studio mirrored in it, dark amber between bright bands
    vec3 R=inverseTransformDirection(reflect(-jV,jN),viewMatrix);float y=R.y+.08*sin(R.x*5.+R.z*3.);
    vec3 g=mix(vec3(.5,.13,.0),vec3(.95,.36,.012),smoothstep(-.8,-.12,y));g=mix(g,vec3(.34,.085,.0),smoothstep(-.1,.02,y));g=mix(g,vec3(1.,.42,.018),smoothstep(.04,.34,y));g=mix(g,vec3(1.35,.86,.2),smoothstep(.5,.8,y));g=mix(g,vec3(.9,.36,.015),smoothstep(.84,.99,y));
    alb=vec3(.62,.2,.008)*(.4+.6*g);jGlow+=g*(.85+.1*sin(uTime*3.));jMetal=.6;jGloss=.9;
  }
  // light that went through comes out on the side away from the sun and at thin edges
  float away=clamp(.5-.5*dot(jN,uSunV),0.,1.),rim=pow(1.-nv,2.4);
  vec3 tint=part>2.5&&uTop.x!=2.?uTrim:mix(uBase,uEdge,.6);
  jGlow+=tint*(away*away*.38+rim*.2)*(1.-.6*uGold);
  // paint: later splashes lie over earlier ones
  float cover=0.;
  if(part<.5||part>2.5){vec3 qr=rough(normalize(vQ));for(int i=0;i<uSpN;i++){float f=splat(qr,i);if(f>.6){float m=cut((f-1.)*.5),h=thick(f);vec3 c=uSpC[i].rgb;alb=mix(alb,mix(c*.7,c,smoothstep(0.,.5,h)),m);jGlow=mix(jGlow,c*(.05+.16*rim+.25*away*away),m);jH=mix(jH,h+jH*.3,m);cover=max(cover,m);}}}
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
          if(uMark.y>.5){float n=uMark.y,w=n>1.5?.036:.05;vec2 tt=vec2(n>1.5?abs(m.x)-.043:m.x-.07,m.y-top);float d=min(w-abs(tt.x),tt.y+w*1.35);vec2 cc=vec2(abs(tt.x)-w*.45,-(tt.y+w*.8));if(cc.x>0.&&cc.y>0.)d=w*.55-length(cc);c=mix(c,vec3(1.,.97,.9)*(.8+.2*smoothstep(0.,.03,d)),cut(d)*step(.06,uMouth.y+uMouth.w));}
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
        float by=1.36+uBrow.x+uBrow.y*sd*.5+(1.-min(o,1.))*-.12;vec2 b=vec2(u.x,u.y-by+u.x*u.x*.42+u.x*sd*uBrow.z);float bw=.1-.035*u.x*u.x,bd=abs(u.x)<.55?bw-abs(b.y):bw-length(vec2(abs(u.x)-.55,b.y));float ba=cut(bd)*uBrow.w*(1.-.5*cover);alb=mix(alb,uDeep*.38,ba);jGlow*=1.-ba*.8;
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
  vec3 gr=sign(det)*(dFdx(jH)*r1+dFdy(jH)*r2)*uBumpK;float gl=length(gr),mx=abs(det)*1.6;if(gl>mx)gr*=mx/gl;
  normal=normalize(abs(det)*normal-gr);
}`;

// sharp studio lights on top of what the scene reflects: a big soft window up left, a small spark, and a line of sky along the top
const SHINE_GLSL = /* glsl */`
totalEmissiveRadiance+=jGlow;
{vec3 R=inverseTransformDirection(reflect(-jV,normal),viewMatrix);
 vec3 B=normalize(vec3(-.6,.76,.16)),X=normalize(cross(vec3(0.,1.,0.),B)),Y=cross(B,X);float f=dot(R,B);
 if(f>0.){vec2 p=vec2(dot(R,X),dot(R,Y))/f;p.x+=p.y*p.y*.35;vec2 d=abs(p)-vec2(.17,.25);float s=length(max(d,0.))+min(max(d.x,d.y),0.)-.12;totalEmissiveRadiance+=vec3(1.,.99,.95)*.8*jGloss*smoothstep(.05,-.04,s)*(.55+.45*smoothstep(-.35,.35,p.y));
  p-=vec2(-.2,-.62);totalEmissiveRadiance+=vec3(.75)*jGloss*smoothstep(.11,.05,length(p));}
 float fr=pow(1.-clamp(dot(normal,jV),0.,1.),3.)*(1.-metalnessFactor);totalEmissiveRadiance+=vec3(.55,.75,1.)*jGloss*fr*.22*smoothstep(-.1,.7,R.y);}`;

const patchVertex = (s, depth) => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + (depth ? '#define JELLY_SHADOW\n' : '') + SHAPE_GLSL);
  s.vertexShader = depth ? s.vertexShader.replace('#include <begin_vertex>', 'jelly();vec3 transformed=jPos;')
    : s.vertexShader.replace('#include <beginnormal_vertex>', 'jelly();vec3 objectNormal=jNrm;').replace('#include <begin_vertex>', `vec3 transformed=jPos;
      vEyeL=transpose(mat3(modelMatrix))*(cameraPosition-(modelMatrix*vec4(jPos,1.)).xyz);`);
};
function skinMaterial(u) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.13, metalness: 0, envMapIntensity: 0.5 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u); patchVertex(s, false);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uBumpK;\n' + FACE_GLSL)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=roughness;\n' + LOOK_GLSL).replace('#include <metalnessmap_fragment>', 'float metalnessFactor=jMetal;').replace('#include <normal_fragment_maps>', BUMP_GLSL).replace('#include <emissivemap_fragment>', SHINE_GLSL);
  };
  m.customProgramCacheKey = () => 'jelly-skin'; return m;
}
function shadowMaterial(u) {
  const m = new THREE.MeshDepthMaterial(); m.onBeforeCompile = s => { Object.assign(s.uniforms, u); patchVertex(s, true); }; m.customProgramCacheKey = () => 'jelly-shadow'; return m;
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

// ---------------------------------------------------------------- the balloon and its string, one mesh
function balloonMesh() {
  const pos = [], a = [], idx = [], grid = (cols, rows, part, f) => { const base = pos.length / 3; for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) { pos.push(...f(c / cols, r / rows)); a.push(part, 0, 1 - r / rows); } for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const i = base + r * (cols + 1) + c, k = i + cols + 1; idx.push(i, k, i + 1, i + 1, k, k + 1); } };
  grid(32, 24, 0, (u, v) => [Math.sin(v * Math.PI) * Math.sin(u * TAU), Math.cos(v * Math.PI), Math.sin(v * Math.PI) * Math.cos(u * TAU)]);
  grid(12, 3, 1, (u, v) => { const r = [0.03, 0.05, 0.1, 0.085][Math.round(v * 3)]; return [Math.sin(u * TAU) * r, 0.05 - v * 0.13, Math.cos(u * TAU) * r]; }); // the knot
  grid(6, 14, 2, (u, v) => [Math.sin(u * TAU), 0, Math.cos(u * TAU)]);
  const g = pack(pos, a, idx); g.boundingSphere.center.y = 3; g.boundingSphere.radius = 2.4; return g;
}
function balloonMaterial(u) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.12 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 a;uniform vec3 uKnot,uGrip;uniform vec2 uTilt;varying float vStr;vec3 bN;
      vec3 bal(){vStr=a.x;
        if(a.x<1.5){vec3 p=position,n;if(a.x<.5){float k=p.y<0.?1.-.16*p.y*p.y:1.;n=normalize(vec3(p.x,p.y*.86+(p.y<0.?.0:.0),p.z));p=vec3(p.x*k*.72,p.y*(p.y<0.?.95:.8)+.98,p.z*k*.72);}else n=normalize(vec3(p.x,.02,p.z));
          p.xz+=uTilt*p.y;p.y-=dot(uTilt,uTilt)*.4*p.y;bN=n;return p+uKnot;}
        float t=a.z;vec3 M=mix(uGrip,uKnot,.5)+vec3(uTilt.x*-.35,0.,uTilt.y*-.35);bN=position;return mix(mix(uGrip,M,t),mix(M,uKnot,t),t)+position*.017;}`)
      .replace('#include <beginnormal_vertex>', 'vec3 bP=bal();vec3 objectNormal=bN;').replace('#include <begin_vertex>', 'vec3 transformed=bP;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vStr;uniform vec3 uCol,uSunV;')
      .replace('#include <color_fragment>', 'float jGloss=1.;vec3 jV=normalize(vViewPosition),jGlow;{vec3 n=normalize(vNormal);float nv=clamp(dot(n,jV),0.,1.);diffuseColor.rgb=mix(mix(uCol,vec3(1.),.45),uCol,smoothstep(0.,.6,nv));float aw=clamp(.5-.5*dot(n,uSunV),0.,1.);jGlow=uCol*(aw*aw*.6+.05);if(vStr>1.5){diffuseColor.rgb=vec3(.95,.92,.85);jGloss=0.;jGlow=vec3(.12);}}')
      .replace('#include <emissivemap_fragment>', SHINE_GLSL);
  };
  m.customProgramCacheKey = () => 'jelly-balloon'; return m;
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
const FACE_N = 15, D2 = (x, y) => { const z = Math.sqrt(Math.max(0, 1 - x * x - y * y)); return [x, y, z]; };
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const v0 = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), q0 = new THREE.Quaternion(), c0 = new THREE.Color(), WHITE = new THREE.Color('#fff'), sunW = new THREE.Vector3(...SUN).normalize();
const rng = s => { let a = (Math.imul(s + 11, 2654435761) ^ 0x9e3779b9) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
// a damped spring kept in arrays: x, v; w = speed, z = damping
const SPR = { squash: 0, oval: 1, belly: 2, twist: 3, lx: 4, lz: 5, tx: 6, tz: 7, bx: 8, bz: 9 }, SW = [17, 21, 25, 13, 11.5, 11.5, 15, 15, 5, 5], SZ = [0.13, 0.11, 0.12, 0.14, 0.13, 0.13, 0.1, 0.1, 0.25, 0.25];

export function makeJelly({ colour = 'pink', seed = 0 } = {}) {
  GEO ??= mesh();
  const vec4s = n => Array.from({ length: n }, () => new THREE.Vector4()), U = v => ({ value: v });
  const u = {
    uBody: U(new THREE.Vector4()), uBody2: U(new THREE.Vector4()), uDef: U(new THREE.Vector4(1, 0, 0, 0)), uLean: U(new THREE.Vector4()), uRip: U(vec4s(2)), uRipT: U(new THREE.Vector2()),
    uTop: U(new THREE.Vector4()), uTop2: U(new THREE.Vector4()), uEye: U(vec4s(3)), uHand: U([new THREE.Vector3(), new THREE.Vector3()]), uArm: U(0.19),
    uSp: U(vec4s(PAINT)), uSpC: U(vec4s(PAINT)), uBl: U(vec4s(PAINT * BLOBS)), uSpN: U(0), uBumpK: U(0.06),
    uBase: U(new THREE.Color()), uDeep: U(new THREE.Color()), uEdge: U(new THREE.Color()), uTrim: U(new THREE.Color()), uIris: U(new THREE.Color()), uSunV: U(new THREE.Vector3()), uLook: U(new THREE.Vector3(0, 0.2, 6)),
    uMouth: U(new THREE.Vector4()), uMouth2: U(new THREE.Vector4()), uBrow: U(new THREE.Vector4()), uMark: U(new THREE.Vector4()), uFace: U(new THREE.Vector2()), uOpen: U(new THREE.Vector2(1, 1)),
    uTime: U(0), uSeed: U(0), uArc: U(0), uPupil: U(1), uCheek: U(0), uGold: U(0)
  };
  const group = new THREE.Group(), body = new THREE.Mesh(GEO, skinMaterial(u)); body.customDepthMaterial = shadowMaterial(u); body.castShadow = body.receiveShadow = true; group.add(body);
  let bal = null, ub = null, stars = null;
  const x = new Float64Array(10), v = new Float64Array(10), face = new Float64Array(FACE_N), hand = new Float64Array(6), handV = new Float64Array(6), aim = new Float64Array(6);
  const want = { look: null, mood: 'happy', wave: 0, hold: false }, lookAt = new THREE.Vector3(), lookNow = new THREE.Vector3(0, 0.2, 6), last = new THREE.Vector3(), lastV = new THREE.Vector3();
  const centre = new THREE.Vector3(0, 0.88, 0), splashes = []; let cy = 0.7, ripN = 0, born = false, blink = 1, blinkT = -1, gig = 0, clap = -1, clapNext = 4, glance = 0, gx = 0, gy = 0, ph = 0, waveNow = 0, holdNow = 0, dx = 1, tuck = 0, flying = false;

  function reset(colour = 'pink', seed = 0) {
    const r = rng(seed), look = LOOKS[colour], base = look ? look.base ?? COLOURS[colour] : colour, gold = colour === 'golden';
    u.uGold.value = +gold; if (gold && !stars) { stars = new THREE.Mesh(STARS ??= starMesh(), starMaterial(u)); stars.renderOrder = 3; group.add(stars); } if (stars) stars.visible = gold;
    u.uBase.value.set(base);
    if (look) { u.uDeep.value.set(look.deep); u.uEdge.value.set(look.edge); u.uTrim.value.set(look.trim); u.uIris.value.set(look.iris); }
    else { u.uDeep.value.set(base).multiplyScalar(0.55); u.uEdge.value.set(base).lerp(WHITE, 0.5); u.uTrim.value.set('#fff0b8'); u.uIris.value.set('#4a3020'); }
    for (const k of ['uBase', 'uDeep']) { const c = u[k].value; c.setRGB(c.r ** 1.55 * 0.9, c.g ** 1.55 * 0.9, c.b ** 1.55 * 0.9); } // the light and the tone mapping wash colours out: start deeper
    const tall = 0.94 + r() * 0.12, wide = 0.95 + r() * 0.09, flat = 0.26 + r() * 0.1, dome = 0.02 + r() * 0.12;
    u.uBody.value.set(dome, flat, 0.42 + r() * 0.3, -0.1 + r() * 0.22); u.uBody2.value.set(wide, wide * 0.93, 1.8 * tall / (2 - flat + dome), 0); cy = u.uBody2.value.z * (1 - flat);
    // eyes: two mostly, sometimes one big one or three
    const k = r(), E = u.uEye.value, n = k < 0.62 ? 2 : k < 0.81 ? 1 : 3, put = (i, x, y, s) => E[i].set(...D2(x, y), s); E[2].set(0, 0, 1, 0);
    if (n === 2) { const s = 0.205 + r() * 0.05, gap = s + 0.07 + r() * 0.05, y = 0.36 + r() * 0.06; put(0, -gap, y, s); put(1, gap, y, s * (r() < 0.25 ? 0.86 : 1)); }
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
    for (let i = 0; i < FACE_N; i++) face[i] = MOODS.happy[i]; clean(); balloon(false);
  }
  function clean() { splashes.length = 0; u.uSpN.value = 0; }
  function push(px, py, pz) {
    const m = Math.min(1.4, Math.hypot(px, py, pz)); if (m < 1e-4) return;
    v[4] += px * 6.5; v[5] += pz * 6.5; v[0] += py * 4.2 - Math.hypot(px, pz) * 2.4; v[1] += (Math.abs(pz) - Math.abs(px)) * 3; v[2] += m * 2.2; v[3] += px * 3.4 * dx; v[6] -= px * 5; v[7] -= pz * 5;
    const i = ripN++ % 2, w = u.uRip.value[i]; w.set(-px / m, -py / m, -pz / m, 0.085 * m); w.y = Math.max(w.y, -0.4); const l = Math.hypot(w.x, w.y, w.z) || 1; w.x /= l; w.y /= l; w.z /= l; u.uRipT.value.setComponent(i, 0);
  }
  function splash(p, col, size = 0.5) {
    const b = u.uBody2.value; v0.set(p.x / b.x, (p.y - cy) / (p.y > cy ? 1.8 - cy : cy), p.z / b.y).normalize(); c0.set(col); c0.setRGB(c0.r ** 1.6, c0.g ** 1.6, c0.b ** 1.6);
    if (splashes.length >= PAINT) splashes.shift();
    const s = 0.2 + 0.24 * clamp(size, 0, 1), P = { x: v0.x, y: v0.y, z: v0.z, s, r: c0.r, g: c0.g, b: c0.b, age: 0, parts: [] }, turn = Math.random() * TAU;
    if (Math.abs(v0.y) < 0.9) t1.set(-v0.z, 0, v0.x).normalize(); else t1.set(0, v0.z, -v0.y).normalize(); t2.crossVectors(v0, t1);
    for (let k = 0; k < 7; k++) { const h = Math.random(), h2 = Math.random(), an = (k + h * 0.75) * 0.8976 + turn; P.parts.push({ x: t1.x * Math.cos(an) + t2.x * Math.sin(an), y: t1.y * Math.cos(an) + t2.y * Math.sin(an), z: t1.z * Math.cos(an) + t2.z * Math.sin(an), far: s * (0.78 + 0.85 * h2), r: s * (0.44 - 0.27 * h2) * (0.8 + 0.4 * h), long: (0.3 + 0.95 * h) * (0.55 + s), wait: 0.15 + 0.3 * h2, run: 0.28 + 0.35 * h }); }
    splashes.push(P); gig = 1.7;
  }
  function layPaint(p, i) {
    const grow = 1 - Math.exp(-p.age * 22) * Math.cos(p.age * 26), B = u.uBl.value, o = i * BLOBS; u.uSp.value[i].set(p.x, p.y, p.z, p.s * grow);
    for (let k = 0; k < 7; k++) {
      const q = p.parts[k], f = q.far * grow; let x = p.x + q.x * f, y = p.y + q.y * f, z = p.z + q.z * f; const l = 1 / Math.hypot(x, y, z); x *= l; y *= l; z *= l; B[o + k].set(x, y, z, q.r);
      if (k < 5) { const len = q.long * (1 - Math.exp(-Math.max(0, p.age - q.wait) * q.run)), m = 1 / (Math.hypot(x, z) + 1e-4); B[o + 7 + k].set(x * m, y, z * m, -(Math.round(Math.max(0.028, q.r * 0.36) / 0.004) + clamp(len / 2, 0.0005, 0.999))); }
    }
  }
  function balloon(on, col = '#ff4d6d') {
    if (on && !bal) { BALLOON ??= balloonMesh(); ub = { uKnot: U(new THREE.Vector3()), uGrip: U(new THREE.Vector3()), uTilt: U(new THREE.Vector2()), uCol: U(new THREE.Color()), uSunV: u.uSunV }; bal = new THREE.Mesh(BALLOON, balloonMaterial(ub)); group.add(bal); }
    if (bal) bal.visible = !!on; if (on) ub.uCol.value.set(COLOURS[col] ?? col);
  }
  function set(o) {
    if ('look' in o) { if (o.look) { lookAt.copy(o.look); want.look = lookAt; } else want.look = null; }
    if (o.mood && MOODS[o.mood]) want.mood = o.mood; if ('wave' in o) want.wave = o.wave; if ('hold' in o) { want.hold = o.hold; if (o.hold) flying = true; }
  }

  function update(dt, time, camera) {
    if (dt <= 0) return; const t = time + ph, S = group.scale.x || 1; u.uTime.value = t % 1000;
    gig = Math.max(0, gig - dt); const mood = gig > 0 ? 'giggle' : want.mood, laugh = mood === 'giggle' ? 1 : 0;
    // being carried about: the jelly lags behind its own movement
    q0.copy(group.quaternion).invert(); v0.copy(group.position).sub(last).divideScalar(dt * S); last.copy(group.position); const speed = v0.length(); v0.applyQuaternion(q0);
    if (born && speed < 30) { const ax = v0.x - lastV.x, ay = v0.y - lastV.y, az = v0.z - lastV.z; v[4] -= ax * 0.55; v[5] -= az * 0.55; v[0] -= ay * 0.42; v[2] += Math.abs(ay) * 0.1; v[6] -= ax * 0.4; v[8] -= ax * 0.35; v[9] -= az * 0.35; lastV.copy(v0); } else { lastV.set(0, 0, 0); }
    { const g = !flying && speed < 30 ? clamp(Math.abs(v0.y) * 1.2 - 0.5, 0, 1) : 0; tuck = g > tuck ? g : tuck + (g - tuck) * (1 - Math.exp(-dt * 16)); } // arms stay inside the body while it pops up or ducks, so they never poke through a barrel
    // springs, in small steps so that they stay exact when frames are long
    const n = Math.ceil(dt * 110), h = dt / n; for (let k = 0; k < n; k++) for (let i = 0; i < 10; i++) { v[i] += (-SW[i] * SW[i] * x[i] - 2 * SZ[i] * SW[i] * v[i]) * h; x[i] += v[i] * h; }
    for (let i = 0; i < 10; i++) { const m = i === 0 ? 0.34 : i < 3 ? 0.2 : i === 3 ? 0.6 : 0.62; if (x[i] > m) { x[i] = m; if (v[i] > 0) v[i] *= 0.5; } else if (x[i] < -m) { x[i] = -m; if (v[i] < 0) v[i] *= 0.5; } }
    const slow = mood === 'sleepy' ? 0.45 : 1, breathe = Math.sin(t * 2.3 * slow), ha = Math.sin(t * 24), ha2 = Math.sin(t * 12 + 1);
    const D = u.uDef.value; D.set(1 + x[0] + breathe * 0.018 / slow ** 0.6 + laugh * (ha * 0.028 + 0.01), x[1], x[2] + laugh * ha * -0.012, x[3] + Math.sin(t * 0.9) * 0.03);
    const L = u.uLean.value, sway = 0.045 * Math.sin(t * 1.25 * slow); L.set(x[4] + sway + laugh * ha2 * 0.04, x[5] + laugh * -0.05 + (mood === 'sleepy' ? 0.05 : 0), x[6] + sway * 0.8 + laugh * ha * 0.02, x[7]);
    const RT = u.uRipT.value; RT.x += dt; RT.y += dt; if (RT.x > 1.6) u.uRip.value[0].w = 0; if (RT.y > 1.6) u.uRip.value[1].w = 0;
    // face
    const M = MOODS[mood], e = 1 - Math.exp(-dt * 15); for (let i = 0; i < FACE_N; i++) face[i] += (M[i] - face[i]) * (i === 2 && face[0] > 0.4 && M[2] > 0 ? 1 : e);
    blink -= dt; if (blink < 0) { blinkT = 0; blink = Math.sin(t * 7.3) > 0.55 ? 0.28 : 1.8 + 3.2 * Math.abs(Math.sin(t * 3.7)); } let lid = 1; if (blinkT >= 0) { blinkT += dt; const b = blinkT / 0.17; lid = b >= 1 ? 1 : Math.abs(b * 2 - 1) ** 1.5; if (b >= 1) blinkT = -1; }
    u.uOpen.value.set(face[0] * lid, face[1] * lid); u.uArc.value = face[2]; u.uPupil.value = face[3];
    u.uMouth.value.set(face[4], face[5] * (1 + laugh * 0.13 * ha + (mood === 'happy' ? 0.06 * Math.sin(t * 1.7) : 0)), face[6], face[7]); u.uMouth2.value.set(face[8], face[9] * dx, face[10] * dx, face[11]); const B = u.uBrow.value; B.x = face[12] + laugh * 0.05 * ha; B.y = face[13]; B.z = face[14];
    // gaze: at what the game says, else glances about and often at you
    if (want.look) v0.copy(want.look); else { glance -= dt; if (glance < 0) { glance = 0.8 + 1.6 * Math.abs(Math.sin(t * 5.1)); const a = Math.sin(t * 9.7), b = Math.sin(t * 6.1 + 2); if (a > 0.1) { gx = gy = 0; } else { gx = b * 3.4; gy = Math.sin(t * 4.3) * 1.3; } } if (camera) camera.getWorldPosition(v0); else v0.set(0, 1.65, 0); }
    v0.sub(group.position).divideScalar(S).applyQuaternion(q0); v0.y -= 1.1; if (!want.look) { const f = v0.length() / 6; v0.x += gx * f; v0.y += gy * f; }
    const far = v0.length() || 1; if (far > 6) v0.multiplyScalar(6 / far); if (v0.z < 0.6) v0.z = 0.6; lookNow.lerp(v0, 1 - Math.exp(-dt * 20)); u.uLook.value.copy(lookNow);
    const F = u.uFace.value, fe = 1 - Math.exp(-dt * 7), yaw = clamp(Math.atan2(lookNow.x, lookNow.z), -0.7, 0.7) * 0.42, pit = clamp(lookNow.y / 6, -0.5, 0.5) * 0.28 + laugh * 0.07; F.x += (yaw + x[4] * 0.12 - F.x) * fe; F.y += (pit - F.y) * fe;
    // hands: each pose is a pair of points, a spring takes them there
    waveNow += (clamp(want.wave, 0, 1) - waveNow) * (1 - Math.exp(-dt * 8)); holdNow += ((want.hold ? 1 : 0) - holdNow) * (1 - Math.exp(-dt * 9)); clapNext -= dt; if (clapNext < 0 && mood === 'happy') { clap = 0; clapNext = 6 + 9 * Math.abs(Math.sin(t)); } if (clap >= 0) { clap += dt; if (clap > 1.3 || mood !== 'happy' && mood !== 'giggle') clap = -1; }
    if (!born) { if (!flying) tuck = 1; holdNow = want.hold ? 1 : 0; waveNow = want.wave; } const W = u.uBody2.value.x, lx = L.x, lz = L.z * 0;
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1; let X = s * 0.74 * W, Y = 0.13, Z = 0.86;
      if (mood === 'giggle') { const up = clamp((gig - 1.15) * 4, 0, 1); X = s * (0.56 + 0.03 * ha) * W; Y = 0.3 + 0.03 * ha; Z = 1.0; X += (s * 1.32 - X) * up; Y += (1.35 + 0.08 * ha - Y) * up; Z += (0.35 - Z) * up; }
      else if (mood === 'wow') { X = s * 0.8 * W + lx * 0.3; Y = 0.68; Z = 0.86; }
      else if (mood === 'sleepy') { X = s * 0.8 * W; Y = 0.1 + 0.02 * breathe; Z = 0.75; }
      if (clap >= 0) { const c = Math.abs(Math.sin(clap * 12)); X = s * (0.17 + 0.3 * c); Y = 0.3; Z = 1.2; }
      if (waveNow > 0.01 && (i ? 1 : -1) === dx) { const w = Math.sin(t * 10.5); X += (s * (1.3 + 0.17 * w) + lx * 0.5 - X) * waveNow; Y += (1.5 - 0.07 * w * w - Y) * waveNow; Z += (0.3 - Z) * waveNow; }
      if (holdNow > 0.01) { X += (s * 0.2 + lx * 1.2 - X) * holdNow; Y += ((i ? 2.12 : 1.98) - Y) * holdNow; Z += (0.12 - Z) * holdNow; }
      if (tuck > 0.01) { X += (s * 0.5 - X) * tuck; Y += (0.95 - Y) * tuck; Z += (0.45 - Z) * tuck; }
      aim[i * 3] = X; aim[i * 3 + 1] = Y * (1 + x[0] * 0.5); aim[i * 3 + 2] = Z + lz;
    }
    if (!born) { for (let i = 0; i < 6; i++) hand[i] = aim[i]; F.set(yaw, pit); lookNow.copy(v0); born = true; }
    for (let k = 0; k < n; k++) for (let i = 0; i < 6; i++) { handV[i] += ((aim[i] - hand[i]) * 420 - handV[i] * 24) * h; hand[i] += handV[i] * h; }
    u.uHand.value[0].set(hand[0], hand[1], hand[2]); u.uHand.value[1].set(hand[3], hand[4], hand[5]);
    // paint
    for (let i = 0; i < splashes.length; i++) { const p = splashes[i]; p.age += dt; layPaint(p, i); u.uSpC.value[i].set(p.r, p.g, p.b, p.age); } u.uSpN.value = splashes.length;
    if (camera) u.uSunV.value.copy(sunW).transformDirection(camera.matrixWorldInverse);
    centre.set(L.x * 0.25, 0.88 * D.x, L.y * 0.25);
    if (bal?.visible) { ub.uGrip.value.set((hand[0] + hand[3]) / 2, (hand[1] + hand[4]) / 2, (hand[2] + hand[5]) / 2); const a = Math.sin(t * 1.1) * 0.06 + x[8], b = Math.cos(t * 0.9) * 0.05 + x[9]; ub.uTilt.value.set(a * 1.2, b * 1.2); ub.uKnot.value.set(a * 0.9, 3.0 + 0.03 * Math.sin(t * 2.1), 0.1 + b * 0.9); }
  }
  reset(colour, seed);
  return { group, update, set, push, splash, clean, reset, balloon, centre, radius: 0.97 };
}
