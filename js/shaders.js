// All GLSL. The wave maths mirrors js/wave.js line for line.
(function (root) {
  'use strict';
  const { SN, PN, REST } = root.TL;
  const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
`;
  const COMMON = `
uniform vec3 uCam, uMoon, uMoonCol, uZen, uMid, uHor, uDeep, uScat, uGlow, uLamp;
uniform float uTime, uMoonSize, uLampI, uDay, uStorm; // uDay: 0 the night seas, 1 daylight, where uMoon is the sun; uStorm: daylight under a storm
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
uniform float uB,uRowZ,uLX,uShift,uLow,uChop,uJ0,uFlat,uSeaT; uniform vec4 uCells[20];
float phaseAt(float w){return ${REST}+${1 - REST}*ss(85.,12.,w)+ss(12.,-5.,w)+.5*ss(-5.,-27.,w)+.5*ss(-27.,-46.,w);}
void local(float x,out float ph,out float h,out float w,out float gate){
  float j=floor((x-uShift)/uLX); vec4 c=uCells[clamp(int(j-uJ0),0,19)];
  float dx=x-((j+.5)*uLX+uShift), q=min(abs(dx)/(uLX*.5),1.);
  w=(sqrt(dx*dx+144.)-12.-c.x)/c.w; gate=c.z*(1.-ss(.80,1.,q));
  ph=${REST}+(phaseAt(w)-${REST})*gate; h=uLow+c.y*(1.-ss(.40,1.,q));
}
vec4 prof(float ph,float s){
  float a=clamp(ph/3.,0.,1.)*${PN - 1}.,b=clamp(s/16.,0.,1.)*${SN - 1}.;
  ivec2 i=ivec2(min(int(b),${SN - 2}),min(int(a),${PN - 2}));
  float f=a-float(i.y),g=b-float(i.x);
  return mix(mix(texelFetch(uProf,i,0),texelFetch(uProf,i+ivec2(1,0),0),g),
             mix(texelFetch(uProf,i+ivec2(0,1),0),texelFetch(uProf,i+ivec2(1,1),0),g),f);
}
float fit(float z,float X){ // see Sea.fit
  float a=z<0.?.5:1.3, reach=z<0.?3.5:1.6, u=abs(z)-a, over=a+reach-X;
  return u<=0.||over<=0.?z:sign(z)*(a+u-over*(u/reach)*(u/reach));
}
vec4 wavePos(float x,float s,float ph,float h){ // xyz + distance along the water
  s=clamp(s,0.,16.); vec4 p=prof(ph,s); float X=.95*uB/h;
  float z=s<1.?mix(-uB,fit(-4.,X)*h,s):s>15.?mix(fit(2.9,X)*h,uB,s-15.):fit(p.x,X)*h;
  float q=mix(-z,(p.z-p.w)*h,ss(1.,5.,s)*ss(15.,14.,s));
  float zz=z+uRowZ,t=uSeaT,far=1.-ss(90.,420.,length(vec2(x,zz)-uCam.xz));
  float y=p.y*h+far*uChop*(.10*sin(.55*x+1.1*t)+.07*sin(.9*zz-.35*x+1.7*t)+.04*sin(1.7*x+1.3*zz+2.3*t));
  y+=(ss(4.,1.,s)+ss(13.5,15.5,s))*.38*(sin(.052*zz+.013*x+.35*t)+.6*sin(.031*zz-.027*x+.27*t+1.));
  return vec4(x,y,zz,q-uRowZ);
}
`;

  const SKY_FS = HEAD + COMMON + `
in vec2 vUv; out vec4 o;
uniform mat4 uInvVP; uniform sampler2D uMoonTex;
float cl(vec2 p){return texture(uNoise,p*vec2(.021,.05)+vec2(uTime*.0009,0.)).r*.60+texture(uNoise,p*vec2(.07,.16)-vec2(uTime*.0014,0.)).b*.27+texture(uNoise,p*vec2(.23,.46)+.3).r*.13;}
float cumulus(vec2 p){return texture(uNoise,p*.052+uTime*.0011).r*.52+texture(uNoise,p*.137+uTime*.0016+.3).r*.26+texture(uNoise,p*.36+.7).r*.14+texture(uNoise,p*.93+.1).r*.08;}
// A lid of torn cloud driven downwind, dark in its bellies, with a cold gleam low down where it ends.
vec3 stormSky(vec3 d){
  vec3 c=skyBase(d); if(d.y<=0.) return c; vec2 p=d.xz/(d.y+.16)*1.5, w=vec2(uTime*.010,uTime*.022);
  float a=texture(uNoise,p*.034+w*.5).r, b=texture(uNoise,p*vec2(.10,.075)+w+a*.12).r, f=texture(uNoise,p*vec2(.31,.22)+w*1.9+.3).b, n=a*.52+b*.32+f*.16;
  vec3 cc=mix(uZen*.55,uMid*1.25+uHor*.10,ss(.36,.66,n)); cc*=.82+.36*ss(.40,.60,texture(uNoise,p*.21-w).r);
  c=mix(c,cc,ss(.02,.22,d.y)*.94); float gap=ss(.60,.72,n)*ss(.05,.25,d.y); c=mix(c,uHor*1.1,gap*.45);
  c+=uHor*exp(-d.y*17.)*.30+uMoonCol*pow(max(dot(d,uMoon),0.),7.)*.20;
  float az=atan(d.x,d.z), veil=texture(uNoise,vec2(az*.9+d.y*.25,.2+uTime*.003)).r; return mix(c,uMid*.9,ss(.50,.66,veil)*ss(.30,.03,d.y)*.55); // rain standing under it
}
vec3 daySky(vec3 d){
  if(uStorm>.5) return stormSky(d);
  vec3 c=skyBase(d); float md=acos(clamp(dot(d,uMoon),-1.,1.)), mm=max(dot(d,uMoon),0.);
  c+=uMoonCol*(ss(uMoonSize,uMoonSize*.7,md)*14.+.55*exp(-md*18.)+.16*exp(-md*4.));
  if(d.y>0.){ // fair-weather cumulus: white where the sun reaches, blue-grey underneath
    vec2 p=d.xz/(d.y+.13)*2.2, s=normalize(uMoon.xz/(uMoon.y+.13)*2.2-p)*.55; float n=cumulus(p), den=ss(.525,.66,n)*ss(.015,.10,d.y), lit=exp(-max(cumulus(p+s)-.50,0.)*7.5-max(n-.60,0.)*3.);
    vec3 cc=mix(uMid*.50+uHor*.22,vec3(.93,.99,1.03),lit)+uMoonCol*pow(mm,24.)*.5*(1.-den); c=mix(c,cc,den*.94*ss(.0,.16,d.y+.04)); }
  return c;
}
void main(){
  vec4 q=uInvVP*vec4(vUv*2.-1.,1.,1.); vec3 d=normalize(q.xyz/q.w-uCam);
  if(uDay>.5){ o=vec4(daySky(d),1.); return; }
  vec3 c=skyBase(d);
  float md=acos(clamp(dot(d,uMoon),-1.,1.)), mm=max(dot(d,uMoon),0.);
  float disc=ss(uMoonSize,uMoonSize*.985,md);
  // stars, thicker along one pale band
  float bd=dot(d,normalize(vec3(.35,.45,.82))), band=exp(-bd*bd*14.);
  float dust=texture(uNoise,d.xy*.55+d.z*.3).r; c+=mix(uMid,uGlow,.25)*band*dust*dust*.16*ss(.08,.5,d.y)*(1.-disc);
  for(int i=0;i<2;i++){ float k=float(i); vec3 sp=d*(130.+k*110.); float h=hash(floor(sp)+k*17.), th=.990-.010*band;
    if(h>th){ float r=length(fract(sp)-.5), tw=.6+.4*sin(uTime*(1.+h*3.)+h*900.); c+=(1.-disc)*pow(ss(.36,.0,r),2.)*(.25+pow((h-th)/(1.-th),4.)*2.2)*tw*ss(.02,.35,d.y)*mix(vec3(.75,.88,1.),vec3(1.,.86,.7),step(.5,fract(h*977.)))*(1.-k*.45); } }
  // now and then one falls
  { float n=floor(uTime/6.5), f=(uTime/6.5-n)*6.5; if(f<.9&&d.y>.05){ float az=atan(d.x,d.z), el=asin(d.y), h=hash(vec3(n,3.,7.)), h2=hash(vec3(n,9.,1.));
    vec2 a=vec2((h-.5)*5.6,.45+.5*h2), v=vec2((h2-.5)*1.4+.4,-.34), H=a+v*f, T=a+v*max(f-.22,0.), P=vec2(az,el), D=T-H; float t=clamp(dot(P-H,D)/max(dot(D,D),1e-6),0.,1.), r=length(P-H-D*t);
    c+=vec3(.9,.97,1.)*exp(-r*r*260000.)*(1.-t)*(1.-t)*3.*ss(.9,.5,f); } }
  c+=uGlow*aurora(d)*.34*(1.-disc);
  // the moon: painted seas, craters and rays
  vec3 mr=normalize(cross(vec3(0,1,0),uMoon)), mu=cross(uMoon,mr);
  vec2 mp=vec2(dot(d,mr),dot(d,mu))/sin(uMoonSize);
  float limb=sqrt(max(1.-dot(mp,mp),0.)), alb=texture(uMoonTex,mp*.5+.5).r;
  c=mix(c,uMoonCol*(.12+1.02*alb*alb)*(.62+.38*limb)*1.12,disc);
  c+=uMoonCol*(.05*exp(-pow((md-uMoonSize*2.1)/(uMoonSize*.13),2.))+.20*exp(-max(md-uMoonSize,0.)*26.)*(1.-disc));
  // cloud bars with a lit side
  if(d.y>.0){
    vec2 p=d.xz/(d.y+.10), pm=uMoon.xz/(uMoon.y+.10); float n=cl(p), n2=cl(p+normalize(pm-p)*.8);
    float den=ss(.47,.72,n)*ss(.012,.08,d.y)*ss(.85,.25,d.y), lit=exp(-ss(.40,.78,n2)*2.4);
    vec3 cc=mix(uMid*.26+uZen*.45,uHor*.62+uMoonCol*.20,lit*(.30+.70*pow(mm,2.5)))+uMoonCol*pow(mm,14.)*lit*(1.-den*.7)*.55;
    c=mix(c,cc,den*.86);
  }
  // terraced shore, far off on the land side
  float az=atan(d.x,d.z), land=ss(1.55,.9,abs(az+.25));
  float ridge=(.012+.055*texture(uNoise,vec2(az*.23+.2,.31)).r+.018*floor(texture(uNoise,vec2(az*.9,.7)).b*5.)/5.)*land;
  if(d.y<ridge && d.y>-.02){
    vec3 lc=mix(uMid*.22,uHor,.34-.2*ss(0.,ridge,d.y)); vec2 g=vec2(az*260.,d.y*420.); float hh=hash(vec3(floor(g),3.));
    lc+=uLamp*ss(.42,.0,length(fract(g)-.5))*step(.965,hh)*2.2*(.7+.3*sin(uTime*2.+hh*99.)); c=mix(c,lc,land);
  }
  o=vec4(c,1.);
}`;

  const OCEAN_VS = HEAD + COMMON + WAVE + `
layout(location=0) in vec2 aP; // x offset from the grid origin, s (just outside 0..16 = skirt)
uniform mat4 uVP; uniform float uGridX, uDrift; uniform vec3 uRider; uniform sampler2D uFoam;
out vec3 vP; out vec3 vN; out vec3 vT; out vec4 vM; out vec3 vE;
void main(){
  float x=aP.x+uGridX, s=aP.y;
  if(uFlat!=0.){ // open water beyond the last row
    float z=uRowZ+uFlat*(clamp(s,0.,16.)*clamp(s,0.,16.)/256.*4500.); vP=vec3(x,0.,z); vN=vec3(0,1,0); vT=vec3(0,0,-1); vM=vec4(s<8.?2.:15.9,-z,.15,85.); vE=vec3(0.,1.,99.);
    gl_Position=uVP*vec4(vP,1.); return; }
  float e=.07, ex=max(.25,abs(aP.x)*.01), ph,h,w,g,ph2,h2,w2,g2;
  local(x,ph,h,w,g); vec4 p=wavePos(x,s,ph,h);
  vec3 a=wavePos(x,s-e,ph,h).xyz,b=wavePos(x,s+e,ph,h).xyz;
  local(x-ex,ph2,h2,w2,g2); vec3 c=wavePos(x-ex,s,ph2,h2).xyz; local(x+ex,ph2,h2,w2,g2); vec3 d=wavePos(x+ex,s,ph2,h2).xyz;
  vec3 T=normalize(b-a), X=normalize(d-c), N=normalize(cross(T,X));
  // whitewater heaves; the edge of the lip is ragged
  vec3 cl=uCam-uRider; float calm=ss(3.,9.,length(p.xyz-uRider-cl*clamp(dot(p.xyz-uRider,cl)/dot(cl,cl),0.,1.))), br=ss(2.2,2.75,ph)*ss(15.8,14.3,s)*ss(1.2,3.6,s)*g*calm;
  if(br>.001){ vec2 f=vec2(x,p.w-uDrift); float l=textureLod(uFoam,f*.030+vec2(0.,uTime*.10),4.).r+.30*textureLod(uFoam,f*.085+vec2(uTime*.05,uTime*.22),3.5).r-.58; p.xyz+=N*l*br*(uDay>.5?min(h,7.):h)*.34; } // by day every wave is tall, so the churn keeps its own size
  float fr=ss(6.5,7.4,s)*ss(8.7,7.5,s)*ss(1.25,1.8,ph)*calm;
  if(fr>.001){ float l=textureLod(uNoise,vec2(x*.011,uTime*.03),2.).r-.5; p.y-=l*fr*h*.22; p.z+=l*fr*h*.10; }
  vN=N; vT=-T; vP=p.xyz; vM=vec4(clamp(s,0.,16.),p.w,ph,w); vE=vec3(g,h,s>4.&&s<9.5&&ph>1.2?p.w-wavePos(x,7.,ph,h).w:99.);
  if(s<0.||s>16.) vP.y-=1.5;
  gl_Position=uVP*vec4(vP,1.);
}`;

  const OCEAN_FS = HEAD + COMMON + `
in vec3 vP; in vec3 vN; in vec3 vT; in vec4 vM; in vec3 vE; out vec4 o;
uniform sampler2D uWake,uDetail,uFoam; uniform vec3 uRider,uLampPos,uFocus; uniform vec2 uWakeC; uniform float uWakeW,uRough,uDrift,uFlare,uCut;
uniform vec4 uRing[4],uStk[8]; uniform float uStkY[8];
// Pale sand and reef under clear water, with the sun's ripples running over it.
vec3 seabed(vec2 b){
  float r=texture(uNoise,b*.0085).r*.62+texture(uNoise,b*.031+.4).r*.38, f=texture(uNoise,b*.12).r, reef=ss(.52,.62,r+(f-.5)*.16);
  vec3 sand=vec3(.74,.67,.50)*(.86+.28*texture(uNoise,b*vec2(.05,.16)).b), rock=mix(vec3(.05,.085,.055),vec3(.24,.21,.12),texture(uNoise,b*.21+.2).r*f*1.9);
  float a=texture(uNoise,b*.093+vec2(uTime*.017,uTime*.010)).r, c=texture(uNoise,b*.104-vec2(uTime*.014,uTime*.018)+.37).r;
  return mix(sand,rock,reef*.88)*(.74+.85*exp(-abs(a-c)*17.)*exp(-length(b-vec2(uCam.x,uCam.z+uDrift))*.012));
}
float roofed(float ph,float s){return ss(1.6,2.,ph)*ss(9.,10.,s)*ss(14.2,13.4,s);}
// What the eye meets inside clear water. Every metre takes the red first, then the green.
vec3 clearWater(vec3 V,vec3 N,vec3 n,float s,float h,float back){
  const vec3 ab=vec3(.165,.030,.0175); vec3 T=refract(-V,normalize(mix(N,n,.6)),.75);
  float len=(max(vP.y,-2.)+7.)/max(-T.y,.10); vec2 b=vP.xz+T.xz*min(len,90.); b.y+=uDrift;
  if(uStorm>.5){ // deep, stirred water: no bed to see, but light still comes green through a standing wave
    float th=h*mix(.10,1.25,s>7.?ss(7.2,13.6,s):ss(6.8,2.5,s)); vec3 dp=uDeep*(.9+.5*N.y)+uScat*.10, gl=exp(-ab*th*1.25)*(uScat*(.44+1.3*back)+uHor*.13)+uDeep*.75; return mix(dp,gl,ss(1.5,6.,h)*ss(-.65,-.12,T.y)*.92); }
  vec3 tr=exp(-ab*len), down=seabed(b)*uMoonCol*tr+mix(uScat,uDeep,1.-exp(-len*.030))*(1.-tr.g);
  // looking into a standing wave there is no bottom, only the light that comes through it
  float thick=h*mix(.09,1.55,s>7.?ss(7.2,13.6,s):ss(6.8,2.5,s)); vec3 glass=exp(-ab*thick*1.35)*(uHor*.27+uMid*.22+uMoonCol*(.10+.75*back))+uDeep*.55;
  return mix(down,glass,ss(-.55,-.12,T.y)*ss(1.5,5.,h));
}
void main(){
  vec3 V=uCam-vP; float dist=length(V); V/=dist;
  float s=vM.x, ph=vM.z, w=vM.w;
  float keep=1.;
  if(uCut>.01&&s<10.4&&s>1.){ // never let a wave stand between the lens and the rider
    vec3 cr=uFocus-uCam; float L=length(cr),t=dot(vP-uCam,cr)/L;
    if(t<L-2.){ float rr=length(vP-uCam-cr*(t/L)), rad=mix(.8,3.,clamp(t/L,0.,1.)), n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      keep=mix(1.,ss(rad*.35,rad*1.15,rr),uCut); keep=keep>.99?1.:keep+(n-.5)*.34; if(keep<.06) discard; } }
  float cov=1., tear=ss(1.25,1.7,ph)*ss(2.7,2.4,ph)*step(abs(vE.z),3.);
  if(tear>.001){ float tn=texture(uFoam,vec2(vP.x*.052,uTime*.10)).r*.50+texture(uFoam,vec2(vP.x*.17,-uTime*.17+s*.05)).r*.32+texture(uFoam,vec2(vP.x*.61,uTime*.3+s*.2)).r*.18;
    float q=abs(vE.z)-(tn-.20)*.30*vE.y*ss(1.25,1.7,ph)*ss(2.7,2.4,ph), aw=max(fwidth(q),.02); cov=clamp(q/aw+.5,0.,1.); if(cov<.05) discard; }
  cov=min(cov,keep);
  vec3 N=normalize(vN); if(dot(N,V)<0.&&(dist<60.||(uDay>.5&&s>7.6))) N=-N;
  vec3 Tq=normalize(vT), Tx=normalize(cross(Tq,N));
  float tall=ss(1.5,6.,vE.y), face=ss(5.5,8.,s)*ss(15.4,13.,s)*ss(.35,1.,ph)*tall, broken=ss(2.2,2.75,ph)*vE.x;
  vec2 m=vec2(vP.x,vM.y-uDrift);

  // ripples: three sizes, properly filtered, pulled into long lines where the water climbs
  vec2 mr=mix(m,m*vec2(1.2,.62),face), g=texture(uDetail,mr*.031+vec2(0.,uTime*.010)).rg*.62+texture(uDetail,mr*.096-vec2(uTime*.013,uTime*.006)).ba*.50;
  float close=exp(-dist*.035); g+=texture(uDetail,mr.yx*.37+uTime*.021).ba*.34*close;
  float amp=.17*uRough*mix(1.,.62,face);

  // wake, landing rings
  vec4 wk=vec4(0.); vec2 wd=abs(m-uWakeC)/(uWakeW*.5); float wm=max(wd.x,wd.y), ring=0.;
  if(wm<1.){ vec2 wuv=m/uWakeW, px=vec2(1./1024.); wk=texture(uWake,wuv)*ss(1.,.8,wm);
    vec2 wg=vec2(texture(uWake,wuv+vec2(px.x,0.)).r-texture(uWake,wuv-vec2(px.x,0.)).r,texture(uWake,wuv+vec2(0.,px.y)).r-texture(uWake,wuv-vec2(0.,px.y)).r); g+=wg*5.;
    for(int i=0;i<4;i++){ float t=uRing[i].z; if(t<0.||t>2.6) continue; vec2 q=m-uRing[i].xy; float r=length(q)+.001,R=1.+t*10.-t*t*1.3,b=(r-R)/(.35+t*.55),k=exp(-b*b)*uRing[i].w*exp(-t*1.5); ring+=k; g+=q/r*-b*k*5.; } }
  vec3 n=normalize(N-(Tx*g.x+Tq*g.y)*amp);

  // how much foam wants to be here
  float big=texture(uNoise,m*vec2(.013,.017)).r;
  float patch_=ss(.30,.72,texture(uNoise,m*vec2(.021,.034)+.4).r), hollow=ss(1.5,1.95,ph)*ss(8.2,9.4,s)*ss(14.4,13.4,s)*(1.-broken);
  float F=broken*ss(15.7,14.5,s)*ss(1.2,4.2,s)*mix(mix(.40+.22*patch_,.74+.20*patch_,uDay),.98,ss(7.5,12.,s));
  F=max(F,ss(1.0,1.75,ph)*exp(-pow((s-7.05)/.62,2.))*(.70+.22*patch_));                 // the lip itself
  F=max(F,ss(1.85,2.1,ph)*exp(-pow((s-14.6)/.42,2.))*(.62+.34*patch_));                  // where it lands
  F=max(F,vE.x*ss(-10.,-50.,w)*(ss(13.6,14.6,s)*ss(16.,14.9,s)*.30+ss(4.8,3.6,s)*ss(.2,2.4,s)*.24)*(.55+.9*patch_)*(1.-.45*uDay));
  F=max(F,face*ss(.95,1.7,ph)*.36*patch_*(1.-hollow)*(1.-.6*uDay)); F=max(F,ss(.66,.90,big)*.20*(1.-face)*(1.-uDay));
  if(uStorm>.5) F=max(F,ss(.52,.86,texture(uNoise,m*vec2(.085,.0125)+vec2(0.,uTime*.004)).r*.7+texture(uNoise,m*vec2(.31,.040)).b*.36)*(.44+.26*big)*(1.-hollow)*(1.-roofed(ph,s))); /* foam drawn out in lines by the wind */
  F=max(F,wk.r*.96); F=max(F,min(ring,1.)*.80);
  vec3 glowAdd=vec3(0.), warm=vec3(0.);
  for(int i=0;i<8;i++){ vec4 k=uStk[i]; if(k.z<=0.) continue; vec2 q=vP.xz-k.xy; float d=length(q)-k.z; if(d>120.) continue;
    float lap=.5+.5*sin(uTime*1.6+k.x+atan(q.y,q.x)*3.); F=max(F,ss(6.5+2.5*lap,.0,d)*.86); glowAdd+=uGlow*exp(-max(d,0.)*.30)*.16;
    if(k.w>0.){ vec3 L=vec3(k.x,uStkY[i],k.y)-vP; float l=length(L); L/=l; warm+=uLamp*k.w*((.05+.55*max(dot(n,L),0.))*900./(900.+l*l)+pow(max(dot(n,normalize(V+L)),0.),420.)*3.4); } }

  // foam is a surface of its own: heaped, lit from the side, dark in its hollows
  float roll=broken*uTime*1.3; vec2 fu=mix(m*.075,m*vec2(.085,.034),face); fu=mix(fu,vec2(vP.x,(vP.z-vP.y*1.25))*.078+vec2(0.,-roll*.075),step(.5,broken));
  vec4 f1=texture(uFoam,fu), f2=texture(uFoam,fu*3.7+.31+vec2(roll*.03,0.)), f3=texture(uFoam,fu*11.+.7);
  float bub=mix(.5,f3.g,close), H=f1.r*.52+f2.r*.33+bub*.15;
  float foam=ss(1.-F,1.-F+.20,H*.94+.04)*ss(0.,.10,F), vein=ss(1.-F-.20,1.-F+.06,H*.94+.04)*ss(0.,.10,F);
  vec2 gf=(f1.ba-.5)*(1.4+.3*broken)+(f2.ba-.5)*(1.5-.5*broken)+(f3.ba-.5)*.7*close; vec3 nf=normalize(N-(Tx*gf.x+Tq*gf.y)*1.15);

  // water
  float nv=max(dot(n,V),0.), fr=.022+.93*pow(1.-nv,5.);
  vec3 R=reflect(-V,n); R.y=abs(R.y)*.96+.02; R=normalize(R);
  vec3 refl=skyBase(R)+uGlow*aurora(R)*.24;
  float roof=ss(1.6,2.,ph)*ss(9.,10.,s)*ss(14.2,13.4,s)*vE.x; refl*=1.-.72*roof;
  float thin=ss(12.8,7.4,s)*ss(1.6,5.2,s)*ss(.2,1.,ph)*tall, back=pow(max(dot(-V,uMoon),0.),2.), up=.5+.5*n.y;
  float wob=.35+.75*texture(uNoise,m*vec2(.05,.018)).r+.55*pow(texture(uNoise,m*vec2(.21,.021)+.2).b,2.);
  vec3 body=uDeep*(.45+.75*up)+uScat*thin*wob*(.13+.66*back)+uScat*(.04+.21*face*ss(14.6,8.5,s))+uScat*roof*.20*ss(13.4,9.5,s);
  if(uDay>.5) body=clearWater(V,N,n,s,vE.y,back)*mix(1.,.80+.30*wob,face);
  vec3 Hv=normalize(V+uMoon); float rough=.15+.17*(1.-exp(-dist*.010)), al=rough*rough, a2=al*al, nh=max(dot(n,Hv),0.), D=a2/(3.1416*pow(nh*nh*(a2-1.)+1.,2.));
  float spec=min(D*(.03+.97*pow(1.-max(dot(V,Hv),0.),5.))*.42*max(dot(n,uMoon),0.)*4.,7.)*(1.-.9*roof);
  vec3 col=mix(body,refl,fr)+uMoonCol*spec*(1.-foam);

  // living light
  float agit=face*(.25+.75*ss(.8,1.9,ph)), spark=ss(.84,.97,texture(uNoise,m*.62+vec2(0.,uTime*.05)).g)*ss(.50,.8,texture(uNoise,m*.045+uTime*.01).b);
  float lines=pow(texture(uNoise,m*vec2(.17,.022)).b,3.)*face;
  col+=uGlow*(spark*(.04+.6*agit)+lines*.32*ss(.7,1.8,ph)+vein*vein*(1.-foam)*(.07+.42*f2.g*f2.g+.25*f1.g*f1.g)*(1.-.6*hollow)+wk.g*(.10+.9*f2.r*f2.r)*(1.-foam*.6)+ring*.35*(1.-foam))+glowAdd*(.4+f1.r);

  // foam light
  float wrap=max(dot(nf,uMoon)*.62+.38,0.), hol=H*H;
  float lit=clamp(wrap*(.30+1.15*hol)+.16*ss(.55,.95,H),0.,1.);
  vec3 fc=mix(uMid*.30+uScat*.26+uDeep*.5,uMoonCol*1.02+uHor*.10,lit)*(.42+.72*H)*(.70+.30*nf.y);
  if(uDay>.5) fc=mix(uHor*.48+uScat*.12,vec3(.88,1.,1.06),lit)*(.80+.36*H); // cool white: beside this much turquoise a neutral one looks pink
  fc=mix(fc,uMoonCol*.62+uMid*.20+uHor*.08,(1.-uDay)*broken*.30*ss(4.,9.,s)); fc+=uGlow*pow(1.-H,3.)*(.26+.30*broken)+uMoonCol*pow(max(dot(-V,uMoon),0.),4.)*.22*H; fc*=1.-.5*roof;
  col=mix(col,fc,foam*.95);

  // lantern light
  vec3 lp=uLampPos-vP; float ld=length(lp); lp/=ld; float ll=uLampI*(1.+uFlare*.6)/(1.+ld*ld*(.10-.02*uFlare));
  if(uDay<.5||uStorm>.5) col+=uLamp*ll*(mix(.012+.07*max(dot(n,lp),0.),.05+.62*max(dot(nf,lp),0.)*(.4+.6*H),foam)+pow(max(dot(n,normalize(V+lp)),0.),170.)*1.7)+warm*(.25+.75*foam+.2*up);
  float rd=length((vP-uRider)*vec3(1.,1.,1.)); col*=1.-.45*exp(-rd*rd*1.6);

  float fog=1.-exp((-dist*dist*.0000012-dist*.00060)*(1.-.62*uDay+.50*uStorm)); fog=max(fog,ss(120.,700.,dist)*.22*(1.-uDay)*texture(uNoise,m*.0021+uTime*.002).r);
  o=vec4(mix(col,skyBase(normalize(vec3(-V.x,.012,-V.z))),fog),cov);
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

  // Basalt: hexagonal columns, jointed and wet at the foot. The same prism also builds the lamp houses.
  const ROCK_VS = HEAD + COMMON + `
layout(location=0) in vec4 aP; layout(location=1) in vec3 aN;
layout(location=2) in vec4 iA; layout(location=3) in vec4 iB; // iA pos, radius; iB height, lit, top scale, kind
uniform mat4 uVP; out vec3 vP; out vec3 vN; out vec4 vH; flat out vec4 vK;
void main(){
  float r=iA.w*mix(1.,iB.z,aP.y); vec3 p=vec3(aP.x*r,aP.y*iB.x,aP.z*r);
  vP=p+iA.xyz; vN=aN; vH=vec4(aP.y*iB.x,aP.w,iB.x-aP.y*iB.x,aP.y); vK=vec4(iB.y,iB.w,fract(iA.w*91.7+iB.x*13.1),iA.w); gl_Position=uVP*vec4(vP,1.);
}`;
  const ROCK_FS = HEAD + COMMON + `
in vec3 vP; in vec3 vN; in vec4 vH; flat in vec4 vK; out vec4 o;
void main(){
  vec3 V=uCam-vP; float dist=length(V); V/=dist; vec3 n=normalize(vN); float e=abs(vH.y), top=step(.5,n.y);
  vec2 uv=mix(vec2(dot(vP.xz,vec2(-n.z,n.x)),vP.y*.5),vP.xz,top); float g=texture(uNoise,uv*.055+vK.z).b, g2=texture(uNoise,uv*.21+vK.z*3.).r;
  float seg=vH.x/(2.1+2.2*vK.z)+vK.z*7.+g2*.10, id=hash(vec3(floor(seg),vK.z*99.,2.)), jf=abs(fract(seg)-.5)*2.;
  float px=dist*.0016, joint=ss(.86,.97+px,jf)*(1.-top)*exp(-dist*.006), edge=ss(.80,.98,e)*(1.-.4*top);
  vec3 tan_=normalize(cross(n,vec3(0,1,0))+1e-4); n=normalize(n+tan_*vH.y*edge*.55*(1.-top)+vec3(0,1,0)*(jf>.8?.25*sign(fract(seg)-.5):0.)*(1.-top)*exp(-dist*.01)+(g2-.5)*.22);
  float wet=ss(5.,.5,vP.y+g*3.), nl=max(dot(n,uMoon),0.);
  vec3 a=mix(vec3(.060,.065,.105),vec3(.17,.17,.23),g*.65+.35*id)*(1.-.55*wet)*(1.-.75*joint);
  if(uDay>.5) a=mix(vec3(.105,.098,.088),vec3(.31,.29,.26),g*.6+.25*id+.15*g2)*(1.-.50*wet)*(1.-.6*joint);
  if(uDay>.5) a=mix(a,vec3(.085,.125,.045)*(.6+.9*g2),max(top*ss(.30,.60,g),ss(.62,.80,g)*.7*ss(8.,20.,vP.y)));
  vec3 c=a*(mix(uMid*1.1,uHor*.62,uDay)*(.45+.55*n.y)+uHor*.55*max(-n.y*.3+.45,0.)+uMoonCol*nl*2.0);
  c+=a*uMoonCol*edge*(.25+nl)*1.1+(uMoonCol*.5+uHor*.4)*(1.-.7*uDay)*pow(1.-max(dot(n,V),0.),4.)*(.05+.30*max(dot(-V,uMoon),0.));
  c+=uMoonCol*pow(max(dot(n,normalize(V+uMoon)),0.),50.)*wet*.7;
  float barn=ss(.55,.85,texture(uNoise,uv*.33).g*.6+g*.5)*ss(6.5,.0,vP.y); c+=uGlow*(barn*.40+exp(-max(vP.y,0.)*.7)*.16)+uGlow*top*ss(.5,.8,g)*.05;
  c+=uLamp*vK.x*a*(4.6*exp(-vH.z*.22)*(.35+.65*top)+.9*exp(-vH.z*.05));
  if(vK.y>.5){ float bev=ss(.7,1.,e); c=vec3(.030,.028,.045)*(.6+uMoonCol*nl*3.)+uMoonCol*bev*.10+uLamp*(.04+.75*vK.x)*(.15+.85*ss(.4,-.6,n.y)); }
  float fog=1.-exp((-dist*dist*.0000012-dist*.0009)*(1.-.62*uDay+.35*uStorm));
  o=vec4(mix(c,skyBase(normalize(vec3(-V.x,.02,-V.z))),fog),1.);
}`;

  // The lamplighter: a distance field posed by joints computed in main.js (board space).
  const RIDER_VS = HEAD + `
layout(location=0) in vec3 aP; uniform mat4 uVP; uniform vec3 uPos; uniform float uBox; out vec3 vW;
void main(){vW=uPos+aP*uBox; gl_Position=uVP*vec4(vW,1.);}`;
  const RIDER_FS = HEAD + COMMON + `
in vec3 vW; out vec4 o;
uniform mat4 uVP; uniform vec3 uPos; uniform mat3 uRot; uniform vec3 uCloth; uniform float uBox,uScale,uPix,uFlare; uniform vec3 J[22];
float cap(vec3 p,vec3 a,vec3 b,float r1,float r2){vec3 q=p-a,d=b-a;float t=clamp(dot(q,d)/dot(d,d),0.,1.);return length(q-d*t)-mix(r1,r2,t);}
float rib(vec3 p,vec3 a,vec3 b,float w1,float w2){vec3 d=b-a,q=p-a;float l=length(d);d/=l;float t=clamp(dot(q,d)/l,0.,1.);q-=d*t*l;vec3 r=vec3(.22,.95,.2),W=normalize(r-d*dot(r,d));float u=dot(q,W);return (length(vec2(max(abs(u)-mix(w1,w2,t),0.),length(q-W*u)))-.013)*.85;}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float outline(float x){return .275*pow(max(1.-pow(abs(x+.06)/1.05,2.5),0.),.60)*(1.-.10*x)+.003;}
float board(vec3 p){
  p.y-=.14*p.x*p.x*(p.x>0.?1.25:.5);
  float w=outline(p.x); w=min(w,p.x<-.80?.5*abs(p.z)+(p.x+1.02)*1.1:1.);
  float d=max(max(abs(p.x)-.99,abs(p.z)-w),abs(p.y)-.026*(1.-.35*p.z*p.z/(w*w+.001)))-.010;
  float fin=min(cap(vec3(p.x,p.y,abs(p.z)-.10),vec3(-.60,-.02,0.),vec3(-.72,-.16,.02),.05,.012),cap(p,vec3(-.72,-.02,0.),vec3(-.86,-.19,0.),.06,.012));
  return min(d*.75,fin);
}
vec2 lantern(vec3 q){ // metal, glass
  float r=length(q.xz), an=atan(q.z,q.x), k=floor(an/1.0472+.5)*1.0472;
  float bars=max(length(q.xz-.082*vec2(cos(k),sin(k)))-.009,abs(q.y)-.11), caps=max(r-.094,abs(abs(q.y)-.112)-.012), roof=max(r-.105*clamp((.225-q.y)/.105,0.,1.),abs(q.y-.17)-.055)*.7;
  return vec2(min(min(bars,caps),roof),max(r-.068,abs(q.y)-.10));
}
float cloak(vec3 p){
  vec3 A=J[5]+vec3(0,.13,0), d=J[16]-A; float L=length(d); vec3 ax=d/L,q=p-A; float y=dot(q,ax),t=clamp(y/L,0.,1.); vec3 r=q-ax*y;
  vec3 f=normalize(J[19]-ax*dot(J[19],ax)),sd=cross(ax,f); float a=dot(r,sd),b=dot(r,f),an=atan(b,a);
  float rad=.105+.055*ss(0.,.28,t)+.145*t*t+t*t*(.030*sin(an*7.+uTime*3.+t*2.)+.016*sin(an*4.-uTime*8.+t*5.));
  float hem=.035*sin(an*3.+uTime*4.);
  return max(max((length(vec2(a,b*1.22))-rad)*.70,(y-L-hem)*.8),-y-.03);
}
vec2 map(vec3 p){
  float b=board(p);
  float leg=min(min(cap(p,J[0],J[1],.052,.068),cap(p,J[1],J[4],.068,.09)),min(cap(p,J[2],J[3],.052,.068),cap(p,J[3],J[4],.068,.09)));
  leg=min(leg,min(cap(p,J[0]+vec3(-.05,-.005,0),J[0]+vec3(.10,-.01,-.03),.052,.040),cap(p,J[2]+vec3(-.05,-.005,0),J[2]+vec3(.10,-.01,-.03),.052,.040)));
  float cl=cloak(p);
  float arm=min(min(cap(p,J[7],J[8],.074,.056),cap(p,J[8],J[9],.054,.050)),min(cap(p,J[10],J[11],.074,.056),cap(p,J[11],J[12],.054,.050)));
  cl=smin(cl,arm,.08);
  vec3 bk=-J[19]; float hood=smin(length((p-J[6]-bk*.03)*vec3(1.,.94,1.))-.158,cap(p,J[6]+bk*.07+vec3(0,.05,0),J[6]+bk*.33+vec3(0,.045,0),.105,.012),.10);
  hood=max(hood,-(length(p-J[6]-J[19]*.155)-.120)); cl=smin(cl,hood,.05);
  float head=length(p-J[6])-.118, hands=min(length(p-J[9]-(J[9]-J[8])*.16)-.040,length(p-J[12]-(J[12]-J[11])*.16)-.040);
  float sc=cap(p,J[5]+vec3(-.03,.15,.03),J[5]+vec3(.05,.15,-.05),.105,.10); sc=smin(sc,rib(p,J[5]+vec3(-.04,.14,.05),J[13],.040,.052),.03); sc=min(sc,min(rib(p,J[13],J[14],.052,.060),rib(p,J[14],J[15],.060,.066)));
  float pole=min(cap(p,J[21],J[20],.017,.014),cap(p,J[20],J[17],.014,.010));
  vec2 la=lantern(p-J[18]); float metal=min(min(pole,la.x),cap(p,J[17],J[18]+vec3(0,.22,0),.005,.005));
  vec2 r=vec2(b,0.);
  if(leg<r.x) r=vec2(leg,2.); if(cl<r.x) r=vec2(cl,1.); if(head<r.x) r=vec2(head,5.); if(hands<r.x) r=vec2(hands,6.);
  if(sc<r.x) r=vec2(sc,4.); if(metal<r.x) r=vec2(metal,7.); if(la.y<r.x) r=vec2(la.y,3.);
  return r;
}
void main(){
  vec3 ro=(uCam-uPos)*uRot/uScale, wd=normalize(vW-uCam), rd=wd*uRot;
  float bs=uBox/uScale; vec3 wo=(uCam-uPos)/uScale, wi=1./wd, t0=(-bs-wo)*wi,t1=(bs-wo)*wi,tn=min(t0,t1),tx=max(t0,t1);
  float t=max(max(max(tn.x,tn.y),tn.z),.02), tm=min(min(tx.x,tx.y),tx.z), cov=0.,best=1e9,tb=t; vec2 h=vec2(1.);
  for(int i=0;i<88;i++){ h=map(ro+rd*t); float k=h.x/(t*uPix); if(k<best){best=k;tb=t;} if(h.x<.0015||t>tm) break; t+=h.x*.92; }
  if(h.x<.004){cov=1.;tb=t;} else cov=clamp(1.-best,0.,1.);
  if(cov<.02) discard;
  vec3 p=ro+rd*tb; h=map(p); vec2 e=vec2(.0035,0.);
  vec3 n=normalize(vec3(map(p+e.xyy).x-map(p-e.xyy).x,map(p+e.yxy).x-map(p-e.yxy).x,map(p+e.yyx).x-map(p-e.yyx).x));
  vec3 L=uMoon*uRot, U=vec3(0,1,0)*uRot; float k=h.y;
  float ao=clamp(.35+.65*(map(p+n*.05).x/.05*.5+map(p+n*.14).x/.14*.5),0.,1.);
  float sh=1., st=.03; for(int i=0;i<9;i++){ float d=map(p+n*.012+L*st).x; sh=min(sh,.5+d*9./st*.5); if(sh<.05) break; st+=clamp(d,.03,.16); } sh=ss(.35,1.,clamp(sh,0.,1.));
  float nl=max(dot(n,L),0.)*sh, nv=max(dot(n,-rd),0.), rim=pow(1.-nv,3.), glo=0., sp=0.; vec3 a, add=vec3(0.);
  if(k<.5){ // deck: dark lacquer, a lit pinline, a crescent at the nose
    float w=outline(p.x), ed=abs(p.z)/w, deck=ss(-.2,.3,n.y); a=mix(vec3(.62,.58,.50),vec3(.040,.050,.115)*(1.+.5*texture(uNoise,vec2(p.x*.25,p.z*2.2)).r),deck*ss(.93,.88,ed)); sp=.9;
    float pin=ss(.055,.02,abs(ed-.80))*step(abs(p.x+.03),.90), mid=ss(.012,.005,abs(p.z))*step(-.62,p.x)*step(p.x,.42);
    vec2 c=p.xz-vec2(.60,0.); float cres=ss(.006,-.006,length(c)-.095)*ss(-.006,.006,length(c-vec2(.045,0.))-.080);
    if(uDay>.5) a=mix(vec3(.66,.72,.72),mix(vec3(.015,.075,.13),uCloth,uStorm),deck*max(max(pin,mid),cres)); // a white board with painted lines, where the night seas have light
    add+=uGlow*deck*(pin*1.15+mid*.45+cres*1.6); if(n.y<0.) add+=uGlow*(.16+.5*ss(.4,1.,ed)); }
  else if(k<1.5){ float wv=texture(uNoise,vec2(p.x+p.z,p.y)*1.6).b; a=mix(vec3(.050,.066,.150),vec3(.085,.105,.215),wv); glo=.55; float hem=length(p-J[16]); }
  else if(k<2.5) a=vec3(.045,.042,.062);
  else if(k<3.5) a=vec3(1.);
  else if(k<4.5){ a=vec3(.82,.16,.095)*(.85+.3*sin((p.x+p.y+p.z)*70.)*.25); glo=.4; }
  else if(k<5.5) a=vec3(.006,.006,.012);
  else if(k<6.5) a=vec3(.20,.115,.075);
  else { a=vec3(.16,.115,.065); sp=1.2; }
  if(uDay>.5){ if(k>.5&&k<1.5) a=mix(vec3(.030,.040,.058),vec3(.055,.068,.090),a.b*4.); if(k>3.5&&k<4.5) a=uCloth; glo*=.12; } // cloth, not lamplight
  vec3 amb=mix(uDeep*1.2+uGlow*.05+uMid*.22,uMid*1.0+uHor*.30,.5+.5*dot(n,U))*ao;
  vec3 c=a*(amb*1.15+uMoonCol*nl*1.75);
  c+=(uMoonCol*.75+uHor*.35)*rim*(.10+.90*max(dot(rd,L),0.))*(k>4.5&&k<5.5?.04:uDay>.5&&k>3.5&&k<4.5?.05:.75)*ao;
  c+=a*glo*rim*(uMid+uHor*.4)*1.6;
  vec3 hv=normalize(L-rd); c+=uMoonCol*sp*(pow(max(dot(n,hv),0.),90.)*.9*sh+rim*.10);
  vec3 lv=J[18]-p; float ld=length(lv); lv/=ld; float ls=uLampI*(1.+uFlare)/(1.+ld*ld*6.5); c+=uLamp*ls*(a*1.9*(max(dot(n,lv),0.)*.75+.25)*ao+sp*.5*pow(max(dot(n,normalize(lv-rd)),0.),50.));
  if(k>4.5&&k<5.5){ vec3 q=p-J[6],f=J[19],sd=normalize(cross(f,U)); float ey=dot(q,U)-.010,ex=abs(dot(q,sd))-.043; c+=uLamp*3.2*ss(.020,.009,length(vec2(ex,ey*1.25)))*step(0.,dot(q,f)); }
  if(k>2.5&&k<3.5){ float yl=p.y-J[18].y, fl=exp(-dot(vec2(length((p-J[18]).xz)*1.2,yl+.02),vec2(length((p-J[18]).xz)*1.2,yl+.02))*120.); c=(uLamp*.95+vec3(1.,.78,.45)*pow(nv,3.)*1.1+vec3(1.,.9,.7)*fl)*(.55+1.25*uLampI+uFlare*1.5); }
  c+=add*(.75+uFlare*.6);
  vec4 cp=uVP*vec4(uCam+wd*tb*uScale,1.); gl_FragDepth=clamp(cp.z/cp.w*.5+.5,0.,1.);
  o=vec4(c,cov);
}`;

  // Particles are written once and then flown by the GPU: position is a closed-form
  // function of age, so thousands of them cost the CPU nothing per frame.
  const SOFT = `
uniform sampler2D uDepth;
float gap(){ float d=texelFetch(uDepth,ivec2(gl_FragCoord.xy),0).r; return 2160./(9000.12-(2.*d-1.)*8999.88)-1./gl_FragCoord.w; }
`;
  const SPRITE_VS = HEAD + `
layout(location=0) in vec2 aP; layout(location=1) in vec4 iP; layout(location=2) in vec4 iV; layout(location=3) in vec4 iS; layout(location=4) in vec4 iC;
// iP pos, birth | iV velocity, life (0 = placed by hand) | iS size, growth, type, seed | iC colour, alpha
uniform mat4 uVP; uniform vec3 uRight,uUp,uCam,uCamV; uniform float uNow; out vec2 vQ; flat out vec4 vC; flat out vec4 vE; out vec3 vW;
void main(){
  float ty=iS.z, life=iV.w, t=uNow-iP.w, k=life>0.?t/life:0.; vec3 p=iP.xyz,v=vec3(0.); vC=iC; vQ=aP;
  if(life>0.){ if(k<0.||k>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
    float dr=ty<.5?1.35:ty<1.5?.7:ty<4.5?.42:.8, g=ty<.5?3.2:ty<1.5?5.5:ty<4.5?13.:4.; if(ty>5.5) g=-1.1; float E=exp(-dr*t),q=(1.-E)/dr;
    p+=iV.xyz*q; p.y-=g/dr*(t-q); v=iV.xyz*E; v.y-=g/dr*(1.-E); vC.a*=min(1.,k*10.)*(1.-k)*(ty>2.5&&ty<4.5?1.6:1.35); }
  float sz=iS.x+iS.y*t*step(.001,life), an=iS.w*6.+t*(fract(iS.w*7.)-.5)*1.2; vec2 q=aP*sz;
  if(ty>2.5&&ty<5.5&&abs(ty-4.)>.5){ // droplets and sparks smear along their path, as a shutter would see them
    vec3 r=(v-uCamV)*.0125; vec2 a=vec2(dot(r,uRight),dot(r,uUp)); float l=length(a); vec2 ax=l>1e-4?a/l:vec2(0,1); q=ax*aP.y*(sz+min(l,1.5))+vec2(-ax.y,ax.x)*aP.x*sz*(1.-.45*min(l,1.)); }
  else if(ty<.5||abs(ty-4.)<.5) q=mat2(cos(an),sin(an),-sin(an),cos(an))*q;
  vW=p+uRight*q.x+uUp*q.y; vE=vec4(ty,iS.w,sz,k);
  if(ty>7.5){ float u=aP.y*.5+.5; vec3 c=p+iV.xyz*u, sd=normalize(cross(iV.xyz,c-uCam)); vW=c+sd*aP.x*(.5+u*11.); gl_Position=uVP*vec4(vW,1.); return; } // a lighthouse beam
  if(ty<.5){ float n=clamp((length(p-uCam)-1.2-sz*1.1)/6.,0.,1.); vC.a*=n*n; } else vC.a*=clamp((length(p-uCam)-.5)/1.2,0.,1.);
  gl_Position=vC.a<.003?vec4(2.,2.,2.,1.):uVP*vec4(vW,1.);
}`;
  const SPRITE_FS = HEAD + COMMON + SOFT + `
in vec2 vQ; flat in vec4 vC; flat in vec4 vE; in vec3 vW; out vec4 o;
void main(){
  float r=length(vQ), ty=vE.x; if(r>1.&&ty!=2.&&ty<7.5) discard;
  float g=gap(); if(g<0.) discard; float soft=clamp(g/(ty<.5?.25+vE.z*.8:.10+vE.z*.25),0.,1.);
  if(ty>7.5){ float u=vQ.y*.5+.5, a=exp(-vQ.x*vQ.x*5.)*(1.-vQ.x*vQ.x)*pow(1.-u,1.6)*ss(0.,.02,u)*vC.a*clamp(g/6.,0.,1.)*clamp((length(vW-uCam)-2.)/14.,0.,1.); o=vec4(vC.rgb*a*(.75+.5*texture(uNoise,vW.xz*.02+uTime*.02).r),0.); return; }
  float toward=max(dot(normalize(vW-uCam),uMoon),0.), lit=.66+1.15*pow(toward,5.); // spray glows when the moon is behind it
  if(ty<.5){
    vec2 u=vQ*.15+vE.y; float n=texture(uNoise,u+vec2(0.,vE.w*.05)).r*.55+texture(uNoise,u*2.9).g*.30+texture(uNoise,u*6.).b*.15;
    float a=ss(1.,.05,r+(n-.5)*1.15)*ss(.20,.80,n+.42*(1.-r))*vC.a*soft; vec3 c=vC.rgb*lit*(.62+.65*n-.18*vQ.y); o=vec4(c*a,a);
  } else if(ty<1.5||ty>5.5){ float a=(exp(-r*r*7.)+.45*exp(-r*r*60.))*ss(1.,.7,r)*vC.a*soft; o=vec4(vC.rgb*a,0.);
  } else if(ty<2.5){ // ember: a paper float with a flame in it
    vec2 q=vQ*3.; float w=.80-.34*q.y*q.y+.10*q.y, body=ss(w,w-.09,abs(q.x))*ss(1.02,.95,abs(q.y));
    float rib=mix(.45,1.,ss(.03,.13,abs(fract(q.y*2.6+.5)-.5)))*(.62+.38*sqrt(max(1.-q.x*q.x/(w*w),0.)));
    vec2 f=(q-vec2(0.,-.22+.05*sin(uTime*9.+vE.y)))*vec2(1.7,1.); float fl=exp(-dot(f,f)*3.2), halo=exp(-r*r*6.)*.34*ss(1.,.6,r);
    vec3 c=mix(vC.rgb*(.42*rib)+vec3(1.,.78,.42)*fl*1.25*rib,vC.rgb*.05,step(.84,abs(q.y)))*body+vC.rgb*halo*(1.-body); o=vec4(c*vC.a,body*.96*vC.a)*soft;
  } else if(ty<3.5){ float a=ss(1.,.25,abs(vQ.x))*ss(1.,.1,abs(vQ.y))*vC.a*soft; o=vec4(vC.rgb*lit*1.5*a,a*.55); // droplet
  } else if(ty<4.5){ float n=texture(uNoise,vQ*.2+vE.y).g, a=ss(.95,.55,r+(n-.4)*.9)*vC.a*soft; o=vec4(vC.rgb*lit*(.75+.5*n)*a,a); // foam fleck
  } else { float a=ss(1.,.0,abs(vQ.x))*ss(1.,.0,abs(vQ.y)); a*=a*vC.a*soft; o=vec4((vC.rgb+a*.22)*a*1.35,0.); } // spark
}`;
  // Fine glowing dust fixed in the air around the lens. At speed it draws itself into streaks.
  const DUST_VS = HEAD + `
layout(location=0) in vec2 aP; uniform mat4 uVP; uniform vec3 uRight,uUp,uCam,uCamV,uGlow,uLamp; uniform float uTime,uDust,uRain; out vec2 vQ; flat out vec4 vC;
float h1(float n){return fract(sin(n*12.9898)*43758.5453);}
void main(){
  float i=float(gl_InstanceID); vec3 h=vec3(h1(i+.13),h1(i+7.7),h1(i+19.1)), B=vec3(52.,1.,52.); vQ=aP;
  if(uRain>0.){ // rain: the same box of points, falling hard and slanting downwind, seen as a shutter would
    vec3 S=vec3(34.,22.,34.), v=vec3(-5.,-24.-6.*h.x,11.), q=(fract(h+(v*uTime-uCam)/S)-.5)*S, c=uCam+q, u=(v-uCamV)*.016; float d=length(q), l=min(length(u),1.4); u*=l/max(length(u),1e-4);
    vec3 s=normalize(cross(u,q))*(.0035+.0011*d); vC=vec4(vec3(.62,.74,.80),uRain*clamp((d-1.)/3.,0.,1.)*clamp((17.-d)/7.,0.,1.)*(.25+.35*h.z)); gl_Position=uVP*vec4(c+s*aP.x+u*aP.y,1.); return; }
  vec3 p; p.xz=uCam.xz+(fract(h.xz-uCam.xz/B.xz+vec2(sin(uTime*.2+i),cos(uTime*.17+i))*.012)-.5)*B.xz; p.y=max(uCam.y-7.,0.)+h.y*13.+sin(uTime*.6+i)*.4;
  float d=length(p-uCam), f=clamp((d-.8)/3.,0.,1.)*clamp((26.-d)/9.,0.,1.); vec3 r=-uCamV*.014; vec2 a=vec2(dot(r,uRight),dot(r,uUp)); float l=length(a); vec2 ax=l>1e-4?a/l:vec2(0,1);
  float sz=.018+.026*h.x*h.x; vec2 q=ax*aP.y*(sz+min(l,1.1))+vec2(-ax.y,ax.x)*aP.x*sz; vC=vec4(mix(uGlow,uLamp,step(.72,h.z)),f*uDust*(.45+.55*sin(uTime*(1.+h.y*2.)+i))*(.9-.45*min(l,1.)));
  gl_Position=uVP*vec4(p+uRight*q.x+uUp*q.y,1.);
}`;
  const DUST_FS = HEAD + SOFT + `in vec2 vQ; flat in vec4 vC; out vec4 o; void main(){ if(gap()<0.) discard; float a=max(1.-abs(vQ.x),0.)*max(1.-abs(vQ.y),0.); o=vec4(vC.rgb*a*a*vC.a*1.7,0.); }`;

  const QUAD_VS = HEAD + `out vec2 vUv; void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);vUv=p*.5+.5;gl_Position=vec4(p,1.,1.);}`;
  const DOWN_FS = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uPx,uKnee; uniform float uFirst;
vec3 s(vec2 d){vec3 c=min(texture(uTex,vUv+d*uPx).rgb,vec3(12.)); if(uFirst>.5){float l=max(c.r,max(c.g,c.b)); c*=smoothstep(uKnee.x,uKnee.y,l)/(1.+l*.12);} return c;}
void main(){o=vec4(s(vec2(0))*.25+(s(vec2(1,1))+s(vec2(-1,1))+s(vec2(1,-1))+s(vec2(-1,-1)))*.125+(s(vec2(2,0))+s(vec2(-2,0))+s(vec2(0,2))+s(vec2(0,-2)))*.0625,1.);}`;
  const UP_FS = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uPx; uniform float uK;
vec3 s(float x,float y){return texture(uTex,vUv+vec2(x,y)*uPx).rgb;}
void main(){o=vec4((s(0.,0.)*4.+(s(1.,0.)+s(-1.,0.)+s(0.,1.)+s(0.,-1.))*2.+s(1.,1.)+s(-1.,1.)+s(1.,-1.)+s(-1.,-1.))/16.*uK,1.);}`;
  // Moonbeams: the open sky around the moon, dragged outwards across whatever stands in front of it.
  const RAYS_FS = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uTex,uDepth; uniform vec2 uAt; uniform float uAspect;
void main(){ vec2 d=(uAt-vUv)/30.; float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); vec2 u=vUv+d*j; vec3 c=vec3(0.); float w=1.;
  for(int i=0;i<28;i++){ if(u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.){ float s=step(.99999,texture(uDepth,u).r); vec2 e=(u-uAt)*vec2(uAspect,1.); c+=min(texture(uTex,u).rgb,vec3(2.))*s*exp(-dot(e,e)*9.)*w; } w*=.955; u+=d; } o=vec4(c/28.,1.); }`;
  const POST_FS = HEAD + `
in vec2 vUv; out vec4 o; uniform sampler2D uTex,uBloom,uRays,uNoise; uniform float uTime,uAspect,uWet,uWash,uRush,uSat,uFade,uRay,uSharp,uBloomK,uVig; uniform vec2 uPx; uniform vec3 uWashCol,uShadow,uMoonCol;
float ss(float a,float b,float x){float t=clamp((x-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
void main(){
  vec2 uv=vUv,c=uv-.5; float bead=0.;
  if(uWet>.01){ // water running off the lens
    for(int i=0;i<2;i++){ float k=float(i); vec2 g=vec2(uAspect,1.)*(6.+k*7.); vec2 p=uv*g; p.y+=uTime*(.35+k*.2)*(.4+.6*fract(sin(floor(p.x)*91.7)*431.));
      vec2 id=floor(p), h=fract(sin(vec2(dot(id,vec2(127.1,311.7)),dot(id,vec2(269.5,183.3)))+k)*43758.5), q=fract(p)-.5-(h-.5)*.5; float r=.05+.17*h.x*h.x,d=length(q*vec2(1.,.72)),in_=ss(r,r*.35,d)*ss(1.-uWet*.42,1.06-uWet*.42,h.y);
      uv-=q/g*in_*2.1; bead=max(bead,in_*ss(.3,-.3,q.y/r)*ss(r*.95,r*.6,d)); } }
  float r2=dot(c,c); vec2 ca=c*r2*(.004+.014*uRush); vec3 mid=texture(uTex,uv).rgb, col=vec3(texture(uTex,uv+ca).r,mid.g,texture(uTex,uv-ca).b);
  vec3 bl=(texture(uTex,uv+vec2(uPx.x,0.)).rgb+texture(uTex,uv-vec2(uPx.x,0.)).rgb+texture(uTex,uv+vec2(0.,uPx.y)).rgb+texture(uTex,uv-vec2(0.,uPx.y)).rgb)*.25;
  col+=clamp(mid-bl,-.12,.12)*uSharp;
  if(uRush>.02){ vec3 b=vec3(0.); float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); for(int i=0;i<10;i++) b+=min(texture(uTex,uv-c*(float(i)+j)*.0055*uRush).rgb,vec3(4.)); col=mix(col,b*.1,ss(.05,.34,r2)*uRush*.70); }
  col+=texture(uBloom,uv).rgb*uBloomK+texture(uRays,uv).rgb*uRay+bead*.035;
  float n=texture(uNoise,vUv*vec2(uAspect,1.)*.9+uTime*vec2(.03,-.22)).g*.6+texture(uNoise,vUv*vec2(uAspect,1.)*2.3-uTime*vec2(.05,.3)).g*.4;
  col=mix(col,uWashCol*(.35+1.1*n),ss(1.-uWash,1.35-uWash,n+.25)*step(.001,uWash));
  col*=1.-r2*uVig; col=aces(col*1.06);
  float l=dot(col,vec3(.3,.59,.11)); col=mix(vec3(l),col,uSat+.10*(1.-l)); col=mix(col,max(col,uShadow),.5*(1.-ss(0.,.25,l)));
  col=pow(col,vec3(1./2.2)); col=mix(col,col*col*(3.-2.*col),.16);
  col+=(fract(sin(dot(gl_FragCoord.xy+fract(uTime)*61.,vec2(12.9898,78.233)))*43758.5453)-.5)*.016;
  o=vec4(col*uFade,1.);
}`;
  root.TL.GLSL = { SKY_FS, OCEAN_VS, OCEAN_FS, WAKE_FS, ROCK_VS, ROCK_FS, RIDER_VS, RIDER_FS, SPRITE_VS, SPRITE_FS, DUST_VS, DUST_FS, QUAD_VS, DOWN_FS, UP_FS, RAYS_FS, POST_FS };
})(window);
