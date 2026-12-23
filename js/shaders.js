// All GLSL. The wave maths mirrors js/wave.js line for line.
(function (root) {
  'use strict';
  const { SN, PN, REST } = root.TL;
  const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
`;
  const COMMON = `
uniform vec3 uCam, uMoon, uMoonCol, uZen, uMid, uHor, uDeep, uScat, uGlow, uLamp;
uniform float uTime, uMoonSize, uLampI;
uniform sampler2D uNoise;
float ss(float a,float b,float x){float t=clamp((x-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}
float hash(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
vec3 skyBase(vec3 d){
  float h=max(d.y,0.);
  vec3 c=mix(uHor,uMid,1.-exp(-h*8.));
  c=mix(c,uZen,1.-exp(-h*2.6));
  float m=max(dot(d,uMoon),0.);
  c+=uMoonCol*(pow(m,10.)*.07+pow(m,120.)*.22);
  c+=uHor*pow(m,4.)*exp(-h*7.)*.55;
  return c;
}
float aurora(vec3 d){
  if(d.y<.02) return 0.;
  vec2 p=d.xz/(d.y+.22);
  float w=texture(uNoise,p*.045+vec2(uTime*.0016,0.)).r;
  float a=0.;
  for(int i=0;i<2;i++){
    float k=float(i);
    float y=p.y*.55+p.x*.12*(k-.5)+(w-.5)*3.4+1.2-k*1.9;
    float ray=texture(uNoise,vec2(p.x*.16+w*.5+k*.3,uTime*.004+k*.4)).b;
    a+=exp(-y*y*(y>0.?9.:1.6))*(.35+1.1*ray*ray);
  }
  return a*ss(.03,.3,d.y);
}
`;
  const WAVE = `
uniform highp sampler2D uProf;
uniform float uB,uRowZ,uLX,uShift,uH,uLow,uL,uChop,uJ0,uFlat; uniform vec4 uCells[20];
float phaseAt(float w){return ${REST}+${1 - REST}*ss(85.,12.,w)+ss(12.,-5.,w)+.5*ss(-5.,-27.,w)+.5*ss(-27.,-46.,w);}
void local(float x,out float ph,out float h,out float w,out float gate){
  float j=floor((x-uShift)/uLX); vec4 c=uCells[clamp(int(j-uJ0),0,19)];
  float dx=x-((j+.5)*uLX+uShift), q=min(abs(dx)/(uLX*.5),1.);
  w=(sqrt(dx*dx+144.)-12.-c.x)/uL; gate=c.z*(1.-ss(.72,1.,q));
  ph=${REST}+(phaseAt(w)-${REST})*gate; h=uLow+(uH-uLow)*c.y*(1.-ss(.35,1.,q));
}
vec4 prof(float ph,float s){
  float a=clamp(ph/3.,0.,1.)*${PN - 1}.,b=clamp(s/16.,0.,1.)*${SN - 1}.;
  ivec2 i=ivec2(min(int(b),${SN - 2}),min(int(a),${PN - 2}));
  float f=a-float(i.y),g=b-float(i.x);
  return mix(mix(texelFetch(uProf,i,0),texelFetch(uProf,i+ivec2(1,0),0),g),
             mix(texelFetch(uProf,i+ivec2(0,1),0),texelFetch(uProf,i+ivec2(1,1),0),g),f);
}
vec4 wavePos(float x,float s,float ph,float h){ // xyz + distance along the water
  s=clamp(s,0.,16.); vec4 p=prof(ph,s);
  float z=s<1.?mix(-uB,-4.*h,s):s>15.?mix(2.9*h,uB,s-15.):p.x*h;
  float q=s>15.?-z:mix(-z,(p.z-p.w)*h,ss(1.,5.,s));
  float zz=z+uRowZ,t=uTime,far=1.-ss(90.,420.,length(vec2(x,zz)-uCam.xz));
  float y=p.y*h+far*uChop*(.10*sin(.55*x+1.1*t)+.07*sin(.9*zz-.35*x+1.7*t)+.04*sin(1.7*x+1.3*zz+2.3*t));
  y+=(ss(4.,1.,s)+ss(13.5,15.5,s))*.38*(sin(.052*zz+.013*x+.35*t)+.6*sin(.031*zz-.027*x+.27*t+1.));
  return vec4(x,y,zz,q-uRowZ);
}
`;

  const SKY_FS = HEAD + COMMON + `
in vec2 vUv; out vec4 o;
uniform mat4 uInvVP;
void main(){
  vec4 q=uInvVP*vec4(vUv*2.-1.,1.,1.); vec3 d=normalize(q.xyz/q.w-uCam);
  vec3 c=skyBase(d);
  float md=acos(clamp(dot(d,uMoon),-1.,1.));
  float disc=ss(uMoonSize,uMoonSize*.975,md);
  // stars
  vec3 sp=d*150.; vec3 cell=floor(sp); float h=hash(cell);
  if(h>.988){ float r=length(fract(sp)-.5); float tw=.6+.4*sin(uTime*(1.+h*3.)+h*900.);
    c+=(1.-disc)*ss(.32,.0,r)*(h-.988)*90.*tw*ss(.02,.35,d.y)*vec3(.8,.9,1.); }
  c+=uGlow*aurora(d)*.34*(1.-disc);
  // moon: maria from noise, limb falloff, thin halo ring
  vec3 mr=normalize(cross(vec3(0,1,0),uMoon)), mu=cross(uMoon,mr);
  vec2 mp=vec2(dot(d,mr),dot(d,mu))/uMoonSize;
  float mar=texture(uNoise,mp*.11+.37).r*.65+texture(uNoise,mp*.33+.1).b*.35;
  float limb=sqrt(max(1.-dot(mp,mp),0.));
  vec3 moon=uMoonCol*(.55+.45*limb)*mix(.30,1.12,ss(.34,.62,mar));
  c=mix(c,moon,disc);
  c+=uMoonCol*.045*exp(-pow((md-uMoonSize*2.1)/(uMoonSize*.13),2.));
  // long flat cloud bars, lit from behind
  if(d.y>.0){
    vec2 p=d.xz/(d.y+.10);
    float n=texture(uNoise,p*vec2(.021,.05)+vec2(uTime*.0009,0.)).r*.62+texture(uNoise,p*vec2(.07,.16)-vec2(uTime*.0014,0.)).b*.38;
    float den=ss(.50,.74,n)*ss(.012,.07,d.y)*ss(.75,.2,d.y);
    float edge=den*(1.-den)*4.;
    vec3 cc=mix(uMid*.32+uHor*.10,uHor*.8+uMoonCol*.25,edge*(.25+.75*pow(max(dot(d,uMoon),0.),3.)));
    c=mix(c,cc,den*.82);
  }
  // terraced shore, far off on the land side
  float az=atan(d.x,d.z);
  float land=ss(1.55,.9,abs(az+.25));
  float ridge=(.012+.055*texture(uNoise,vec2(az*.23+.2,.31)).r+.018*floor(texture(uNoise,vec2(az*.9,.7)).b*5.)/5.)*land;
  if(d.y<ridge && d.y>-.02){
    vec3 lc=mix(uMid*.22,uHor,.34-.2*ss(0.,ridge,d.y));
    vec2 g=vec2(az*260.,d.y*420.); float hh=hash(vec3(floor(g),3.));
    lc+=uLamp*ss(.42,.0,length(fract(g)-.5))*step(.965,hh)*2.2*(.7+.3*sin(uTime*2.+hh*99.));
    c=mix(c,lc,land);
  }
  o=vec4(c,1.);
}`;

  const OCEAN_VS = HEAD + COMMON + WAVE + `
layout(location=0) in vec2 aP; // x offset from the grid origin, s (just outside 0..16 = skirt)
uniform mat4 uVP; uniform float uGridX;
out vec3 vP; out vec3 vN; out vec3 vT; out vec4 vM; out vec2 vE;
void main(){
  float x=aP.x+uGridX, s=aP.y;
  if(uFlat!=0.){ // open water beyond the last row
    float z=uRowZ+uFlat*(clamp(s,0.,16.)*clamp(s,0.,16.)/256.*4500.); vP=vec3(x,0.,z); vN=vec3(0,1,0); vT=vec3(0,0,-1); vM=vec4(s<8.?2.:15.9,-z,.15,85.); vE=vec2(0.,1.);
    gl_Position=uVP*vec4(vP,1.); return; }
  float e=.07, ex=max(.25,abs(aP.x)*.01), ph,h,w,g,ph2,h2,w2,g2;
  local(x,ph,h,w,g); vec4 p=wavePos(x,s,ph,h);
  vec3 a=wavePos(x,s-e,ph,h).xyz,b=wavePos(x,s+e,ph,h).xyz;
  local(x-ex,ph2,h2,w2,g2); vec3 c=wavePos(x-ex,s,ph2,h2).xyz; local(x+ex,ph2,h2,w2,g2); vec3 d=wavePos(x+ex,s,ph2,h2).xyz;
  vec3 T=normalize(b-a), X=normalize(d-c);
  vN=normalize(cross(T,X)); vT=-T; vP=p.xyz; vM=vec4(clamp(s,0.,16.),p.w,ph,w); vE=vec2(g,h);
  if(s<0.||s>16.) vP.y-=1.5;
  gl_Position=uVP*vec4(vP,1.);
}`;

  const OCEAN_FS = HEAD + COMMON + `
in vec3 vP; in vec3 vN; in vec3 vT; in vec4 vM; in vec2 vE; out vec4 o;
uniform sampler2D uWake; uniform vec3 uRider, uLampPos; uniform vec2 uWakeC; uniform float uWakeW, uFoamBright, uDrift, uFlare;
float hgt(vec2 p){return texture(uNoise,p*.041).r*.62+texture(uNoise,p*vec2(.15,.11)+.3).b*.24+texture(uNoise,p*.43+.7).r*.09;}
void main(){
  vec3 V=uCam-vP; float dist=length(V); V/=dist;
  float s=vM.x, ph=vM.z, w=vM.w;
  vec3 N=normalize(vN); if(dot(N,V)<0.&&dist<60.) N=-N;
  vec3 Tq=normalize(vT), Tx=normalize(cross(Tq,N));
  float flow=uDrift, tall=ss(1.5,6.,vE.y);
  vec2 m=vec2(vP.x,vM.y-flow);
  float face=ss(5.5,8.,s)*ss(15.4,13.,s)*ss(.35,1.,ph)*tall;

  // ripples, drawn out into long lines where the water climbs
  vec2 mr=mix(m,m*vec2(1.25,.55),face);
  float e=.10+dist*.0035, h0=hgt(mr);
  float gx=(hgt(mr+vec2(e,0.))-h0)/e, gy=(hgt(mr+vec2(0.,e))-h0)/e;
  float amp=1.7*uFoamBright/(1.+dist*.018)*mix(1.,.55,face);
  vec4 wk=vec4(0.);
  vec2 wd=abs(m-uWakeC)/(uWakeW*.5); float wm=max(wd.x,wd.y);
  if(wm<1.){
    vec2 wuv=m/uWakeW; wk=texture(uWake,wuv)*ss(1.,.8,wm);
    vec2 px=vec2(1./1024.);
    gx+=(texture(uWake,wuv+vec2(px.x,0.)).r-texture(uWake,wuv-vec2(px.x,0.)).r)*1.1;
    gy+=(texture(uWake,wuv+vec2(0.,px.y)).r-texture(uWake,wuv-vec2(0.,px.y)).r)*1.1;
  }
  vec3 n=normalize(N-(Tx*gx+Tq*gy)*amp*.55);

  // how much foam wants to be here
  float big=texture(uNoise,m*vec2(.013,.017)).r;
  float broken=ss(2.25,2.9,ph);
  float F=broken*ss(16.6,14.6,s)*ss(1.6,4.5,s)*.98;
  F=max(F,ss(1.02,1.7,ph)*exp(-pow((s-7.4)/1.25,2.))*.86);              // the lip itself
  F=max(F,ss(1.85,2.1,ph)*exp(-pow((s-14.6)/.55,2.))*.9);               // where it lands
  F=max(F,vE.x*ss(-10.,-50.,w)*(ss(13.6,14.6,s)*ss(16.,14.9,s)*.72+ss(4.8,3.6,s)*ss(.2,2.4,s)*.55));          // the field it leaves
  F=max(F,face*ss(.9,1.8,ph)*.30);
  F=max(F,ss(.62,.86,big)*.22*(1.-face));
  F=max(F,wk.r);
  float c1=texture(uNoise,m*vec2(.10,mix(.10,.034,face))).g, c2=texture(uNoise,m*vec2(.31,mix(.31,.12,face))+.4).g, c3=texture(uNoise,m*.9).b;
  float tex=c1*.48+c2*.36+c3*.16;
  float foam=ss(1.-F,1.-F+.30,tex*.86+.10)*ss(0.,.12,F);
  float vein=ss(1.-F-.16,1.-F+.10,tex*.86+.10)*ss(0.,.12,F);

  // water
  float nv=max(dot(n,V),0.), fr=.025+.93*pow(1.-nv,5.);
  vec3 R=reflect(-V,n); R.y=abs(R.y)*.96+.02; R=normalize(R);
  vec3 refl=skyBase(R)+uGlow*aurora(R)*.22;
  // Inside the tube the sky is mostly hidden by the roof
  float roof=ss(1.6,2.,ph)*ss(9.,10.,s)*ss(14.2,13.4,s); refl*=1.-.72*roof;
  float thin=ss(12.6,7.6,s)*ss(1.6,5.2,s)*ss(.2,1.,ph)*tall;
  float backlit=pow(max(dot(-V,uMoon),0.),2.);
  float up=.5+.5*n.y;
  vec3 body=uDeep*(.55+.7*up)
    +uScat*thin*(.20+.85*backlit)
    +uScat*(.05+.20*face*ss(14.6,8.5,s))
    +uScat*roof*.16*ss(13.,9.5,s);
  vec3 H=normalize(V+uMoon); float nh=max(dot(n,H),0.);
  float spec=pow(nh,700.)*5.+pow(nh,90.)*.16; spec*=1.-.85*roof;
  vec3 col=mix(body,refl,fr)+uMoonCol*spec*(1.-foam);

  // living light: disturbed water glows, calm water only sparks
  float spark=ss(.80,.95,texture(uNoise,m*.62+vec2(0.,uTime*.05)).g)*ss(.45,.8,texture(uNoise,m*.045+uTime*.01).b);
  float agit=face*(.25+.75*ss(.8,1.9,ph));
  float lines=pow(texture(uNoise,m*vec2(.17,.022)).b,3.)*face;
  col+=uGlow*(spark*(.05+.55*agit)+lines*.34*ss(.7,1.8,ph)+vein*(1.-foam)*.46+wk.g*(.12+.75*c2*c2));

  // foam
  float wrap=.42+.58*max(dot(n,uMoon),0.);
  vec3 fc=(uMid*.60+uHor*.20)*(.5+.5*up)+uMoonCol*wrap*.34;
  fc=mix(fc,uGlow*.55+uMid*.2,.26+.30*broken*(1.-up)); fc*=.55+.75*c2; fc*=1.-.45*roof;
  col=mix(col,fc,foam*.93);

  // lantern
  vec3 lp=uLampPos-vP; float ld=length(lp); lp/=ld;
  float ll=uLampI*(1.+uFlare*1.5)/(1.+ld*ld*(.11-.05*uFlare));
  col+=uLamp*ll*((.10+.35*max(dot(n,lp),0.))*(.35+foam)+pow(max(dot(n,normalize(V+lp)),0.),60.)*1.2);
  float rd=length((vP-uRider)*vec3(.8,1.,1.)); col*=1.-.38*exp(-rd*rd*1.1);

  float fog=1.-exp(-dist*dist*.0000012-dist*.00060);
  vec3 fd=normalize(vec3(-V.x,.012,-V.z));
  col=mix(col,skyBase(fd),fog);
  o=vec4(col,1.);
}`;

  // Feedback texture pinned to the water itself: foam and glow left by the board. Wraps both ways.
  const WAKE_FS = HEAD + `
in vec2 vUv; out vec4 o; uniform sampler2D uPrev;
uniform float uDt,uW,uPower,uGlowP; uniform vec4 uSeg;
void main(){
  vec4 p=texture(uPrev,vUv); p.r*=exp(-uDt*.75); p.g*=exp(-uDt*.95);
  vec2 a=uSeg.xy,b=uSeg.zw,q=vUv*uW; q+=round((b-q)/uW)*uW;
  vec2 d=b-a; float t=clamp(dot(q-a,d)/max(dot(d,d),1e-5),0.,1.), r=length(q-a-d*t);
  p.r=max(p.r,exp(-r*r*2.6)*uPower); p.g=max(p.g,exp(-r*r*.9)*uGlowP);
  vec2 e=abs(q-b)/uW; if(max(e.x,e.y)>.43) p*=.6;
  o=p;
}`;

  const ROCK_VS = HEAD + COMMON + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN;
layout(location=2) in vec4 iA; layout(location=3) in vec4 iB;
uniform mat4 uVP; out vec3 vP; out vec3 vN; out float vH; flat out float vK;
void main(){ // iB: height, lit
  vec3 p=aP*vec3(iA.w,iB.x,iA.w), n=aN; vK=iB.y; vH=aP.y*iB.x;
  vP=p+iA.xyz; vN=n; gl_Position=uVP*vec4(vP,1.);
}`;
  const ROCK_FS = HEAD + COMMON + `
in vec3 vP; in vec3 vN; in float vH; flat in float vK; out vec4 o;
void main(){
  vec3 V=uCam-vP; float dist=length(V); V/=dist; vec3 n=normalize(vN);
  float g=texture(uNoise,vec2(vP.x+vP.z,vP.y*.35)*.06).b;
  vec3 base=mix(uZen,uMid,.35)*(.35+.5*g);
  vec3 c=base*(.5+.5*n.y)+uMoonCol*max(dot(n,uMoon),0.)*.16*(.5+g)+uMoonCol*pow(1.-max(dot(n,V),0.),3.)*.12*max(dot(-V,uMoon),0.);
  c+=uGlow*exp(-max(vP.y,0.)*.55)*.30*(.4+g);
  c+=uLamp*vK*(.05+.5*max(n.y,0.))*ss(0.,40.,vH)*(.4+g);
  float fog=1.-exp(-dist*dist*.0000016-dist*.0011);
  o=vec4(mix(c,skyBase(normalize(vec3(-V.x,.02,-V.z))),fog),1.);
}`;

  // The lamplighter: a distance field posed by joints computed in main.js (board space).
  const RIDER_VS = HEAD + `
layout(location=0) in vec3 aP; uniform mat4 uVP; uniform vec3 uPos; uniform float uBox; out vec3 vW;
void main(){vW=uPos+aP*uBox; gl_Position=uVP*vec4(vW,1.);}`;
  const RIDER_FS = HEAD + COMMON + `
in vec3 vW; out vec4 o;
uniform mat4 uVP; uniform vec3 uPos; uniform mat3 uRot; uniform float uBox,uScale,uPix; uniform vec3 J[20];
float cap(vec3 p,vec3 a,vec3 b,float r1,float r2){vec3 q=p-a,d=b-a;float t=clamp(dot(q,d)/dot(d,d),0.,1.);return length(q-d*t)-mix(r1,r2,t);}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float board(vec3 p){
  p.y-=.13*p.x*p.x*(p.x>0.?1.2:.6);
  float w=.27*pow(max(1.-pow(abs(p.x+.08)/1.03,2.4),0.),.62)+.004;
  vec2 q=vec2(max(abs(p.x)-.98,0.),abs(p.z)-w);
  float side=length(max(q,0.))+min(max(q.x,q.y),0.);
  float d=max(side,abs(p.y)-.030)-.012;
  float fin=max(cap(p,vec3(-.74,-.02,0.),vec3(-.86,-.20,0.),.075,.02),abs(p.z)-.012);
  return min(d*.8,fin);
}
vec2 map(vec3 p){
  float b=board(p);
  float leg=min(min(cap(p,J[0],J[1],.055,.075),cap(p,J[1],J[4],.075,.10)),min(cap(p,J[2],J[3],.055,.075),cap(p,J[3],J[4],.075,.10)));
  float coat=smin(cap(p,J[4],J[5],.17,.165),cap(p,J[4],J[16],.17,.21),.12);
  float arm=min(min(cap(p,J[7],J[8],.075,.06),cap(p,J[8],J[9],.065,.055)),min(cap(p,J[10],J[11],.075,.06),cap(p,J[11],J[12],.065,.055)));
  coat=smin(coat,arm,.07);
  float head=length(p-J[6])-.125;
  float hood=smin(length(p-J[6]-J[19]*-.035)-.158,cap(p,J[6]-J[19]*.08,J[6]-J[19]*.30+vec3(0,.05,0),.12,.025),.08);
  hood=max(hood,-(length(p-J[6]-J[19]*.15)-.125));
  coat=smin(coat,hood,.05);
  float hands=min(length(p-J[9])-.055,length(p-J[12])-.055);
  float scarf=min(cap(p,J[5]+vec3(0,.10,0),J[13],.075,.055),cap(p,J[13],J[14],.055,.045)); scarf=min(scarf,cap(p,J[14],J[15],.045,.02));
  float pole=cap(p,J[4],J[17]-vec3(0,.0,0),.016,.012);
  float lamp=max(length((p-J[18])*vec3(1.,.8,1.))-.105,abs(p.y-J[18].y)-.115);
  vec2 r=vec2(b,0.);
  if(leg<r.x) r=vec2(leg,2.); if(coat<r.x) r=vec2(coat,1.); if(head<r.x) r=vec2(head,5.); if(hands<r.x) r=vec2(hands,2.);
  if(scarf<r.x) r=vec2(scarf,4.); if(pole<r.x) r=vec2(pole,2.); if(lamp<r.x) r=vec2(lamp,3.);
  return r;
}
void main(){
  vec3 ro=(uCam-uPos)*uRot/uScale, rd=normalize(vW-uCam)*uRot;
  float bs=uBox/uScale;
  vec3 iv=1./rd, wo=(uCam-uPos)/uScale, wd=normalize(vW-uCam), wi=1./wd;
  vec3 t0=(-bs-wo)*wi,t1=(bs-wo)*wi,tn=min(t0,t1); vec3 tx=max(t0,t1);
  float t=max(max(max(tn.x,tn.y),tn.z),.02), tm=min(min(tx.x,tx.y),tx.z);
  float cov=0.,best=1e9,tb=t; vec2 h=vec2(1.);
  for(int i=0;i<72;i++){
    h=map(ro+rd*t); float k=h.x/(t*uPix);
    if(k<best){best=k;tb=t;}
    if(h.x<.0015||t>tm) break; t+=h.x*.9;
  }
  if(h.x<.004) {cov=1.;tb=t;} else cov=clamp(1.-best,0.,1.);
  if(cov<.02) discard;
  vec3 p=ro+rd*tb; h=map(p);
  vec2 e=vec2(.004,0.);
  vec3 n=normalize(vec3(map(p+e.xyy).x-map(p-e.xyy).x,map(p+e.yxy).x-map(p-e.yxy).x,map(p+e.yyx).x-map(p-e.yyx).x));
  vec3 L=uMoon*uRot, U=vec3(0,1,0)*uRot;
  float nl=max(dot(n,L),0.), rim=pow(1.-max(dot(n,-rd),0.),2.6);
  float k=h.y; vec3 a; float em=0.;
  if(k<.5){ a=vec3(.62,.56,.46); float st=ss(.018,.010,abs(p.z)); a=mix(a,vec3(.10,.04,.08),st*step(.0,p.y));
    float d=abs(abs(p.x-.25)-.30); a=mix(a,uGlow*.8,ss(.05,.035,d)*step(0.,p.y+.0)); if(p.y<.0) em=.22; }
  else if(k<1.5){ a=vec3(.055,.075,.15); a*=.8+.4*texture(uNoise,p.xy*.9).b; }
  else if(k<2.5) a=vec3(.055,.05,.07);
  else if(k<3.5) a=vec3(1.);
  else if(k<4.5) a=vec3(.86,.20,.13);
  else a=vec3(.012,.012,.02);
  vec3 c=a*(mix(uDeep*1.6+uMid*.30,uMid*.9+uHor*.25,.5+.5*dot(n,U))+uMoonCol*nl*.95);
  c+=(uMoonCol*.5+uHor*.3)*pow(rim,1.5)*(.12+.88*max(dot(rd,L),0.))*(k>4.5?.05:1.)*.75;
  vec3 lv=J[18]-p; float ld=length(lv); c+=a*uLamp*uLampI*max(dot(n,lv/ld)*.6+.4,0.)*1.5/(1.+ld*ld*7.);
  c+=uGlow*em*(.5+.5*max(-n.y,0.));
  if(k>4.5){ // two ember eyes under the hood
    vec3 q=p-J[6]; vec3 f=J[19], sd=normalize(cross(f,U)); float ey=dot(q,U)-.012, ex=abs(dot(q,sd))-.045;
    c+=uLamp*2.6*ss(.022,.010,length(vec2(ex,ey)))*step(0.,dot(q,f)); }
  if(k>2.5&&k<3.5){ float bar=ss(.012,.02,abs(abs(p.y-J[18].y)-.09)); c=(uLamp*.9+vec3(1.,.75,.4)*pow(max(dot(n,-rd),0.),3.)*.9)*(.5+1.1*uLampI)*mix(.10,1.,bar); }
  vec3 wp=uCam+wd*tb*uScale; vec4 cp=uVP*vec4(wp,1.);
  gl_FragDepth=clamp(cp.z/cp.w*.5+.5,0.,1.);
  o=vec4(c,cov);
}`;

  const SPRITE_VS = HEAD + `
layout(location=0) in vec2 aP; layout(location=1) in vec4 iP; layout(location=2) in vec4 iC; layout(location=3) in vec4 iE;
uniform mat4 uVP; uniform vec3 uRight,uUp,uCam; out vec2 vQ; out vec4 vC; flat out vec4 vE; out vec3 vW;
void main(){ // iE: type, seed, stretch, angle
  float c=cos(iE.w),s=sin(iE.w); vec2 q=vec2(aP.x*iE.z,aP.y); q=vec2(q.x*c-q.y*s,q.x*s+q.y*c);
  vec3 p=iP.xyz+(uRight*q.x+uUp*q.y)*iP.w; vQ=aP; vC=iC; vE=iE; vW=p;
  float near=clamp((length(iP.xyz-uCam)-1.5-iP.w*1.2)/7.,0.,1.); if(iE.x<.5) vC.a*=near*near;
  gl_Position=uVP*vec4(p,1.);
}`;
  const SPRITE_FS = HEAD + COMMON + `
in vec2 vQ; in vec4 vC; flat in vec4 vE; in vec3 vW; out vec4 o;
void main(){
  float r=length(vQ); if(r>1.) discard;
  if(vE.x<.5){ // spray: ragged puff
    float n=texture(uNoise,vQ*.16+vE.y).r*.6+texture(uNoise,vQ*.45+vE.y*1.7).g*.4;
    float a=ss(1.,.15,r+(n-.5)*.9)*ss(.18,.75,n+.35*(1.-r))*vC.a;
    o=vec4(vC.rgb*a,a);
  } else if(vE.x<1.5){ // light
    float g=exp(-r*r*7.)+.35*exp(-r*r*50.); g*=ss(1.,.7,r); o=vec4(vC.rgb*g*vC.a,0.);
  } else { // ember: a paper float with a flame in it
    vec2 q=vQ*3.; float w=.80-.34*q.y*q.y+.10*q.y; float body=ss(w,w-.09,abs(q.x))*ss(1.02,.95,abs(q.y));
    float rib=mix(.45,1.,ss(.03,.13,abs(fract(q.y*2.6+.5)-.5)))*(.62+.38*sqrt(max(1.-q.x*q.x/(w*w),0.)));
    float cap=step(.84,abs(q.y)); vec2 f=(q-vec2(0.,-.22))*vec2(1.7,1.); float fl=exp(-dot(f,f)*3.2);
    float halo=exp(-r*r*8.)*.30*ss(1.,.6,r);
    vec3 c=mix(vC.rgb*(.42*rib)+vec3(1.,.78,.42)*fl*1.15*rib,vC.rgb*.05,cap)*body+vC.rgb*halo*(1.-body); o=vec4(c*vC.a,body*.96*vC.a);
  }
}`;

  const QUAD_VS = HEAD + `out vec2 vUv; void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);vUv=p*.5+.5;gl_Position=vec4(p,1.,1.);}`;
  const DOWN_FS = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uPx; uniform float uFirst;
vec3 s(vec2 d){vec3 c=min(texture(uTex,vUv+d*uPx).rgb,vec3(12.)); if(uFirst>.5){float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.55,1.5,l)/(1.+l*.12);} return c;}
void main(){o=vec4(s(vec2(0))*.25+(s(vec2(1,1))+s(vec2(-1,1))+s(vec2(1,-1))+s(vec2(-1,-1)))*.125+(s(vec2(2,0))+s(vec2(-2,0))+s(vec2(0,2))+s(vec2(0,-2)))*.0625,1.);}`;
  const UP_FS = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uPx; uniform float uK;
vec3 s(float x,float y){return texture(uTex,vUv+vec2(x,y)*uPx).rgb;}
void main(){o=vec4((s(0.,0.)*4.+(s(1.,0.)+s(-1.,0.)+s(0.,1.)+s(0.,-1.))*2.+s(1.,1.)+s(-1.,1.)+s(1.,-1.)+s(-1.,-1.))/16.*uK,1.);}`;
  const POST_FS = HEAD + `
in vec2 vUv; out vec4 o; uniform sampler2D uTex,uBloom,uNoise; uniform float uTime,uAspect,uWet,uWash,uRush,uSat,uFade; uniform vec3 uWashCol,uShadow;
float ss(float a,float b,float x){float t=clamp((x-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
void main(){
  vec2 uv=vUv, c=uv-.5;
  float bead=0.;
  if(uWet>.01){ // water running off the lens
    for(int i=0;i<2;i++){ float k=float(i); vec2 g=vec2(uAspect,1.)*(6.+k*7.); vec2 p=uv*g; p.y+=uTime*(.35+k*.2)*(.4+.6*fract(sin(floor(p.x)*91.7)*431.));
      vec2 id=floor(p); vec2 h=fract(sin(vec2(dot(id,vec2(127.1,311.7)),dot(id,vec2(269.5,183.3)))+k)*43758.5);
      vec2 q=fract(p)-.5-(h-.5)*.5; float r=.05+.17*h.x*h.x; float d=length(q*vec2(1.,.72)); float in_=ss(r,r*.35,d)*ss(1.-uWet*.42,1.06-uWet*.42,h.y);
      uv-=q/g*in_*2.1; bead=max(bead,in_*ss(.3,-.3,q.y/r)*ss(r*.95,r*.6,d)); }
  }
  float r2=dot(c,c); vec2 ca=c*r2*(.006+.018*uRush);
  vec3 col=vec3(texture(uTex,uv+ca).r,texture(uTex,uv).g,texture(uTex,uv-ca).b);
  if(uRush>.02){ vec3 b=vec3(0.); for(int i=1;i<=5;i++) b+=texture(uTex,uv-c*float(i)*.011*uRush).rgb; col=mix(col,b/5.,ss(.04,.32,r2)*uRush*.8); }
  col+=texture(uBloom,uv).rgb*.62+bead*.035;
  float n=texture(uNoise,vUv*vec2(uAspect,1.)*.9+uTime*vec2(.03,-.22)).g*.6+texture(uNoise,vUv*vec2(uAspect,1.)*2.3-uTime*vec2(.05,.3)).g*.4;
  col=mix(col,uWashCol*(.35+1.1*n),ss(1.-uWash,1.35-uWash,n+.25)*step(.001,uWash));
  col*=1.-r2*.85;
  col=aces(col*1.02);
  float l=dot(col,vec3(.3,.59,.11)); col=mix(vec3(l),col,uSat); col=mix(col,max(col,uShadow),.5*(1.-ss(0.,.25,l)));
  col=pow(col,vec3(1./2.2));
  col+=(fract(sin(dot(gl_FragCoord.xy+fract(uTime)*61.,vec2(12.9898,78.233)))*43758.5453)-.5)*.022;
  o=vec4(col*uFade,1.);
}`;
  root.TL.GLSL = { SKY_FS, OCEAN_VS, OCEAN_FS, WAKE_FS, ROCK_VS, ROCK_FS, RIDER_VS, RIDER_FS, SPRITE_VS, SPRITE_FS, QUAD_VS, DOWN_FS, UP_FS, POST_FS };
})(window);
