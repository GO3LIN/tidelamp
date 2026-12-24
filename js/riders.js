// The riders. Each is a distance field posed by the joints that main.js computes (board space), with its own shape and its
// own materials; board, lantern and scarf are shared. One program per rider, so nobody pays for a shape that is not there.
(function (root) {
  'use strict';
  const { HEAD, COMMON } = root.TL.GLSL;

  const TOOLS = `
in vec3 vW; out vec4 o;
uniform mat4 uVP; uniform vec3 uPos; uniform mat3 uRot; uniform vec3 uCloth; uniform float uBox,uScale,uPix,uFlare,uBoard; uniform vec3 J[22];
const float PI=3.14159265;
int Z=0; // always nought, but the compiler cannot know: it keeps loops as loops, instead of a copy of the whole rider for every turn
mat3 HM, TM, CM; float CL, gP; vec3 CA; // frames of the head, the trunk and the cloak: side, up, forward (cloak: side, forward, down); gP: how big a pixel is where we look
float cap(vec3 p,vec3 a,vec3 b,float r1,float r2){vec3 q=p-a,d=b-a;float t=clamp(dot(q,d)/dot(d,d),0.,1.);return length(q-d*t)-mix(r1,r2,t);}
vec2 seg(vec3 p,vec3 a,vec3 b){vec3 q=p-a,d=b-a;float t=clamp(dot(q,d)/dot(d,d),0.,1.);return vec2(length(q-d*t),t);}
float rib(vec3 p,vec3 a,vec3 b,float w1,float w2){vec3 d=b-a,q=p-a;float l=length(d);d/=l;float t=clamp(dot(q,d)/l,0.,1.);q-=d*t*l;vec3 r=vec3(.22,.95,.2),W=normalize(r-d*dot(r,d));float u=dot(q,W);return (length(vec2(max(abs(u)-mix(w1,w2,t),0.),length(q-W*u)))-.013)*.85;}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float smax(float a,float b,float k){return -smin(-a,-b,k);}
float ell(vec3 p,vec3 r){float a=length(p/r),b=length(p/(r*r));return a*(a-1.)/max(b,1e-4);}
float bx(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
float torZ(vec3 p,float R,float r){return length(vec2(length(p.xy)-R,p.z))-r;}
float torY(vec3 p,float R,float r){return length(vec2(length(p.xz)-R,p.y))-r;}
vec3 spin(vec3 p,float n){float k=2.*PI/n,a=atan(p.z,p.x),b=a-k*floor(a/k+.5),l=length(p.xz);return vec3(cos(b)*l,p.y,sin(b)*l);} // n copies around y, the first on +x
vec4 nz(vec2 u,float s){return textureLod(uNoise,u*s,max(log2(512.*s*gP),0.));}
float lineAt(float d,float w){return ss(w+gP,w-gP,d)*min(1.,w/gP);}
vec3 h3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
vec2 shards(vec3 x){ // distance to the nearest crack, and which piece this is
  vec3 n=floor(x),f=x-n,mg=vec3(0.),mr=vec3(0.);float md=9.;
  for(int i=0;i<27;i++){vec3 g=vec3(i%3,(i/3)%3,i/9)-1.,r=g+h3(n+g+7.)-f;float d=dot(r,r);if(d<md){md=d;mr=r;mg=g;}}
  float e=9.;for(int i=0;i<27;i++){vec3 g=mg+vec3(i%3,(i/3)%3,i/9)-1.,r=g+h3(n+g+7.)-f;vec3 q=r-mr;if(dot(q,q)>1e-4)e=min(e,dot(.5*(mr+r),normalize(q)));}
  return vec2(e,h3(n+mg+31.).x);
}
const int SA[9]=int[9](0,1,2,3,7,8,10,11,4), SB[9]=int[9](1,4,3,4,8,9,11,12,5);
vec4 part(vec3 p){ // coordinates that stay with the limb, the trunk or the head, however it moves; w says which
  float b=length(p-J[6])-.15;int k=9;for(int i=0;i<9;i++){float d=seg(p,J[SA[i]],J[SB[i]]).x-(i==8?.15:.07);if(d<b){b=d;k=i;}}
  if(k==9) return vec4((p-J[6])*HM,9.);if(k==8) return vec4((p-J[4])*TM+3.,8.);
  vec3 a=J[SA[k]],x=normalize(J[SB[k]]-a),s=normalize(cross(x,vec3(.3,.2,.93))),q=p-a;return vec4(dot(q,s),dot(q,cross(x,s)),dot(q,x),float(k));
}
float outline(float x){return .275*pow(max(1.-pow(abs(x+.06)/1.05,2.5),0.),.60)*(1.-.10*x)+.003;}
float board(vec3 p){
  p.y-=.14*p.x*p.x*(p.x>0.?1.25:.5);
  // The same curve as outline(), but as a true distance: at the tips the width falls away so steeply that rays would step right through it.
  float a=.275*(1.-.10*clamp(p.x,-1.2,1.2)),z=abs(p.z)/a,x=abs(p.x+.06)/1.05,w=outline(p.x), zz=pow(z+1e-4,.6667),xx=x*sqrt(x);
  float rim=(z*zz+x*xx-1.)/max(length(vec2(1.6667*zz/a,2.381*xx)),.6); rim=max(rim,(.5*abs(p.z)-(p.x+1.02)*1.1)/1.21);
  float d=max(max(abs(p.x)-.99,rim),abs(p.y)-.026*(1.-.35*min(p.z*p.z/(w*w+.001),1.)))-.010;
  float fin=min(cap(vec3(p.x,p.y,abs(p.z)-.10),vec3(-.60,-.02,0.),vec3(-.72,-.16,.02),.05,.012),cap(p,vec3(-.72,-.02,0.),vec3(-.86,-.19,0.),.06,.012));
  return min(d*.75,fin);
}
vec2 lantern(vec3 q){ // metal, glass
  float r=length(q.xz), an=atan(q.z,q.x), k=floor(an/1.0472+.5)*1.0472;
  float bars=max(length(q.xz-.082*vec2(cos(k),sin(k)))-.008,abs(q.y)-.11), caps=max(r-.094+.004*ss(.012,.0,abs(abs(q.y)-.112)),abs(abs(q.y)-.112)-.012)-.002, roof=max(r-.108*clamp((.225-q.y)/.105,0.,1.)-.004*sin((.225-q.y)*170.),abs(q.y-.17)-.055)*.7;
  float ring=length(vec2(length(q.xy-vec2(0.,.243))-.020,q.z))-.005, waist=length(vec2(r-.083,q.y+.045))-.005;
  return vec2(min(min(min(bars,caps),roof),min(ring,waist)),max(r-.068,abs(q.y)-.10));
}
vec3 clk(vec3 p){return (p-CA)*CM;}
float ruffle(float an,float t){return t*t*(.030*sin(an*7.+uTime*3.+t*2.)+.016*sin(an*4.-uTime*8.+t*5.));}
float parted(float d,vec3 p,vec3 c,float t){if(d>.09)return d;float gapW=.13*ss(.42,1.,t)-.012;d=smax(d,-max(abs(c.x)-gapW,-c.y),.012);return smax(d,-(min(seg(p,J[2],J[3]).x,seg(p,J[3],J[4]).x)-.098)-.3*ss(.45,.2,t),.02);}
float sash(vec3 p){return cap(p,J[5]+vec3(-.03,.15,.03),J[5]+vec3(.05,.15,-.05),NECK,NECK-.005);}
vec2 gS; // along the scarf (0..2) and across it
float strip(vec3 p,vec3 a,vec3 b,vec3 c,float s0,float w0){ // a ribbon along a curve
  vec3 k=a-2.*b+c,l=2.*(b-a);float t=clamp(dot(p-a,c-a)/dot(c-a,c-a),0.,1.);vec3 d,q;for(int i=0;i<3;i++){d=2.*k*t+l;q=p-(k*t+l)*t-a;t=clamp(t+dot(q,d)/dot(d,d),0.,1.);}
  d=normalize(2.*k*t+l);q=p-(k*t+l)*t-a;float s=s0+t;vec3 r=normalize(vec3(.12,.52,.84)+.26*vec3(sin(s*3.1-uTime*3.2),0.,cos(s*2.6-uTime*2.7))),W=normalize(r-d*dot(r,d));float u=dot(q,W),h=dot(q,cross(d,W))+.012*sin(u*70.+s*2.)*ss(.0,.5,s),w=w0+.012*t,e=dot(q,d);
  float D=length(vec3(max(abs(u)-w,0.),max(abs(h)-.002,0.),e))-.009; if(s>1.86) D=max(D,.0032-abs(fract(u*52.)-.5)*.019); gS=vec2(s,u/w); return D*.8;}
float scarf(vec3 p){vec3 a=J[5]+vec3(-.04,.14,.05),b=J[13],c=J[14],e=J[15],m=mix(b,c,.5);float f=min(min(seg(p,a,b).x,seg(p,b,c).x),seg(p,c,e).x)-.16,D=f+.05;
  if(f<.05){vec2 g=vec2(0.);D=9.;for(int i=Z;i<2;i++){bool o=i<1;float x=strip(p,o?a:m,o?b:c,o?m:e,float(i),o?.044:.056);if(x<D){D=x;g=gS;}}gS=g;} float n=sash(p);if(n<D-.004)gS=vec2(.2,.3);return smin(n,D,.03);}
void frames(){
  vec3 f=J[19],s=normalize(cross(f,vec3(0,1,0)));HM=mat3(s,cross(s,f),f);
  vec3 u=normalize(J[5]-J[4]),a=J[7]-J[10];a=normalize(a-u*dot(a,u));TM=mat3(a,u,cross(u,a));
  CA=J[5]+vec3(0,.13,0);vec3 d=J[16]-CA;CL=length(d);d/=CL;f=normalize(f-d*dot(f,d));CM=mat3(cross(d,f),f,d);
}
struct Mat{vec3 a;float ro,me,sh,co,th;vec3 e;}; // colour, roughness, metal, sheen, lacquer, how much light comes through, light of its own
Mat mt(vec3 a,float ro){return Mat(a,ro,0.,0.,0.,0.,vec3(0.));}
Mat metal(vec3 a,float ro){return Mat(a,ro,1.,0.,0.,0.,vec3(0.));}
Mat cloth(vec3 a,float sh){return Mat(a,.9,0.,sh,0.,.15,vec3(0.));}
const vec3 BRASS=vec3(.93,.60,.22), COPPER=vec3(.97,.40,.19), GOLD=vec3(1.,.66,.24), STEEL=vec3(.46,.47,.50);
Mat worn(vec3 a,float ro,vec3 q,vec3 dirt,float much){vec4 z=nz(q.xy+q.z*.61,2.3),y=nz(q.yz-q.x*.4,.7);float d=ss(.42,.72,z.r*.6+y.b*.4)*much;Mat m=metal(mix(a*(.8+.35*z.b),dirt,d),clamp(ro+.30*d+.22*(z.g-.4),.08,1.));m.me=1.-.75*d;return m;}
#define U(d,m) {float D_=(d); if(D_<r.x) r=vec2(D_,m);}
float limb(vec3 p,int a,int b,float r1,float r2){return cap(p,J[a],J[b],r1,r2);}
float feet(vec3 p,float r){return min(cap(p,J[0]+vec3(-.06,-.002,.01),J[0]+vec3(.11,-.008,-.035),r,r*.80),cap(p,J[2]+vec3(-.06,-.002,.01),J[2]+vec3(.11,-.008,-.035),r,r*.80));}
`;

  // ---------- the shapes. fig: distance and material (10 and up); fine: small relief that only the light sees; stuff: what it is made of ----------
  const BODY = [];

  // Lamplighter: a hooded coat with a shoulder cape over it, brass at the edges, an oil can on the back.
  BODY[0] = `
#define NECK .112
float coat(vec3 p){vec3 c=clk(p);float t=clamp(c.z/CL,0.,1.),an=atan(c.y,c.x),pl=1.-abs(sin(an*4.5+1.1*sin(t*3.)+uTime*.9)),rad=.105+.055*ss(0.,.28,t)+.150*t*t+ruffle(an,t)*.8+.030*t*pl*pl,hem=.030*sin(an*3.+uTime*4.);
  return parted(max(max((abs(length(vec2(c.x,c.y*1.20))-rad+.012)-.013)*.66,(c.z-CL-hem)*.8),-c.z-.03),p,c,t);}
float cape(vec3 p){vec3 c=clk(p);float t=clamp(c.z/.30,0.,1.),an=atan(c.y,c.x),rad=.100+.175*pow(t,.75)+.012*t*sin(an*6.+uTime*2.6)+.007*t*sin(an*11.-uTime*4.);
  return max(max((abs(length(vec2(c.x*.88,c.y*1.05))-rad+.010)-.012)*.72,(c.z-.27-.014*sin(an*6.+uTime*2.6))*.85),-c.z-.02);}
vec2 fig(vec3 p){ vec2 r=vec2(9.,0.);
  U(min(min(limb(p,0,1,.056,.070),limb(p,1,4,.070,.09)),min(limb(p,2,3,.056,.070),limb(p,3,4,.070,.09))),12.)
  vec3 a=mix(J[0],J[1],.52),b=mix(J[2],J[3],.52);
  U(min(min(cap(p,J[0],a,.062,.072),cap(p,J[2],b,.062,.072)),feet(p,.056)),16.)
  U(min(cap(p,a-(J[1]-J[0])*.05,a+(J[1]-J[0])*.05,.080,.084),cap(p,b-(J[3]-J[2])*.05,b+(J[3]-J[2])*.05,.080,.084)),18.)
  float cl=coat(p), arm=min(min(limb(p,7,8,.078,.064),limb(p,8,9,.062,.066)),min(limb(p,10,11,.078,.064),limb(p,11,12,.062,.066))); cl=smin(cl,arm,.06);
  U(min(cl,cape(p)),11.)
  vec3 q=(p-J[6])*HM, bk=q+vec3(0,0,.03);
  float hood=smin(length(bk*vec3(1.,.94,1.))-.160,cap(q,vec3(0,.05,-.07),vec3(0,.035,-.36),.108,.014),.10); hood=smax(hood,-(length(q-vec3(0,-.005,.165))-.124),.02);
  U(hood*.95,11.) U(length(q)-.118,15.) U(torZ(q-vec3(0,-.004,.098),.110,.0085),17.)
  U(min(length(p-J[9]-(J[9]-J[8])*.16)-.044,length(p-J[12]-(J[12]-J[11])*.16)-.044),16.)
  vec3 w1=mix(J[8],J[9],.90),w2=mix(J[11],J[12],.90); U(min(cap(p,w1,J[9],.069,.071),cap(p,w2,J[12],.069,.071)),17.)
  vec3 c=clk(p)-vec3(.04,-.255,.33); float can=max(length(c.xy)-.050,abs(c.z)-.062)-.006; can=smin(can,cap(c,vec3(0,0,-.06),vec3(0,0,-.115),.040,.013),.02); U(min(can,cap(c,vec3(0,0,-.10),vec3(.050,0,-.145),.009,.006)),17.) /* the oil can */
  U(torY(c.xzy-vec3(0,.02,0),.0565,.006),18.)
  return r; }
float fine(vec3 p,float k){ if(k>10.5&&k<11.5){vec3 c=clk(p);float an=atan(c.y,c.x);vec2 u=vec2(an*.22,c.z);return .0011*nz(u,5.).r+.0009*(sin(u.x*900.+sin(u.y*700.))*sin(u.y*820.))*ss(.0022,.0008,gP);} if(k>15.5&&k<16.5||k>17.5){vec4 q=part(p);return .0022*nz(q.xz+q.y,1.9).g;} return 0.; }
Mat stuff(float k,vec3 p,vec3 n){ vec4 q=part(p);
  if(k<11.5){ vec3 c=clk(p);float an=atan(c.y,c.x),z=nz(vec2(an*.22,c.z),1.7).r,f=nz(vec2(an*.22,c.z),9.).b;Mat m=cloth(mix(vec3(.040,.054,.120),vec3(.085,.108,.205),z*.7+f*.5),.75);
    float cp=cape(p), edge=cp<coat(p)&&cp<.02?abs(c.z-.243):abs(c.z-CL-.030*sin(an*3.+uTime*4.)+.035); float hd=length(p-J[6]); if(hd>.21){ m.a=mix(m.a,vec3(.34,.19,.060)*(.7+.6*f),lineAt(edge,.011)); m.a=mix(m.a,vec3(.34,.19,.060),lineAt(abs(edge-.024),.0035)); }
    m.a*=1.-.35*ss(.75,1.05,c.z/CL)*z; return m; }
  if(k<12.5) return cloth(vec3(.045,.042,.060)*(.7+.6*nz(q.xz,3.).r),.3);
  if(k<15.5){ Mat m=mt(vec3(.006,.006,.012),.7); vec3 h=(p-J[6])*HM; m.e=uFlame*3.2*ss(.020,.009,length(vec2(abs(h.x)-.043,(h.y+.002)*1.25)))*step(0.,h.z); return m; }
  if(k<16.5){ float z=nz(q.xz+q.y,1.9).r; Mat m=mt(mix(vec3(.060,.030,.016),vec3(.17,.085,.042),z),.48+.3*z); m.co=.25; return m; }
  if(k<17.5) return worn(BRASS,.26,q.xyz,vec3(.070,.050,.028),.6);
  Mat m=mt(vec3(.19,.095,.045)*(.7+.6*nz(q.xz,2.).r),.6); return m; }
`;

  // Diver: canvas, copper and lead, with the sea reflected in the glass.
  BODY[1] = `
#define NECK .142
float baggy(vec3 p,int a,int b,float r1,float r2){vec2 s=seg(p,J[a],J[b]);return s.x-mix(r1,r2,s.y)-.0055*sin(s.y*26.+float(a)*2.)*ss(.0,.2,s.y);}
vec2 fig(vec3 p){ vec2 r=vec2(9.,0.); vec3 t=(p-J[5])*TM, h=(p-J[4])*TM, q=(p-J[6])*HM-vec3(0,.03,0);
  float s=min(min(baggy(p,0,1,.070,.082),baggy(p,1,4,.084,.108)),min(baggy(p,2,3,.070,.082),baggy(p,3,4,.084,.108)));
  s=smin(s,smin(ell(h-vec3(0,.04,0),vec3(.168,.150,.150)),ell(t-vec3(0,-.03,0),vec3(.185,.200,.150)),.08),.05);
  s=smin(s,min(min(baggy(p,7,8,.086,.072),baggy(p,8,9,.072,.062)),min(baggy(p,10,11,.086,.072),baggy(p,11,12,.072,.062))),.05); U(s*.86,11.)
  vec3 yk=t-vec3(0,.055,0); float co=max(ell(yk,vec3(.238,.135,.185)),-(yk.y+.035)); co=min(co,torY(vec3(yk.x*.78,yk.y+.032,yk.z),.180,.012)*.85); U(co,12.)
  vec3 b=spin(vec3(yk.x*.78,yk.y+.018,yk.z),12.); U(length(b-vec3(.186,0,0))-.0125,13.)
  float hl=length(q)-.176; hl=smax(hl,-(length(q-vec3(0,-.005,.215))-.098),.010); U(hl,12.)
  U(min(torY(q+vec3(0,.148,0),.128,.021),torY(q+vec3(0,.180,0),.140,.016)),13.)
  U(min(torZ(q-vec3(0,-.005,.150),.088,.0165),min(torZ(q-vec3(0,-.005,.165),.084,.010),length(spin(q.xzy-vec3(0,.166,-.005),8.)-vec3(.092,0,0))-.0085)),13.) U(length(q-vec3(0,-.005,.085))-.098,14.)
  vec3 e=vec3(abs(q.x),q.yz); U(torZ(e.zyx-vec3(0,.012,.158),.056,.013),13.) U(length(e-vec3(.108,.012,0))-.066,14.)
  U(min(min(cap(q,vec3(0,.165,-.03),vec3(0,.215,-.04),.024,.017),torY(q-vec3(0,.222,-.04),.030,.0065)),cap(q,vec3(-.03,.222,-.04),vec3(.03,.222,-.04),.005,.005)),13.)
  vec3 k=vec3(abs(t.x)-.075,t.y+.035,t.z+.200); U(min(cap(k,vec3(0,-.13,0),vec3(0,.075,0),.066,.066),1e3),12.)
  U(min(cap(k,vec3(0,.10,0),vec3(0,.155,0),.022,.015),min(torY(k+vec3(0,.075,0),.066,.008),torY(k-vec3(0,.035,0),.066,.008))),13.)
  vec3 A=J[6]+HM*vec3(.07,.02,-.165),B=J[5]+TM*vec3(.075,.13,-.20),C=mix(A,B,.5)+HM*vec3(.04,.02,-.085); vec2 s1=seg(p,A,C),s2=seg(p,C,B); U(min(s1.x-.022-.004*sin(s1.y*60.),s2.x-.022-.004*sin(s2.y*60.))*.8,15.)
  vec3 bl=vec3(h.x,h.y-.045,h.z*1.10); U(max(abs(length(bl.xz)-.170)-.007,abs(bl.y)-.028)*.9,16.) vec3 w=spin(bl,9.); U(bx(w-vec3(.186,0,0),vec3(.020,.036,.038),.008)*.9,17.)
  U(min(feet(p,.072),min(cap(p,J[0],mix(J[0],J[1],.30),.082,.084),cap(p,J[2],mix(J[2],J[3],.30),.082,.084))),16.)
  U(min(length((p-J[0]-vec3(.10,-.002,-.032))*vec3(1.,1.15,1.))-.070,length((p-J[2]-vec3(.10,-.002,-.032))*vec3(1.,1.15,1.))-.070),13.)
  U(min(length(p-J[9]-(J[9]-J[8])*.13)-.056,length(p-J[12]-(J[12]-J[11])*.13)-.056),16.) U(min(cap(p,mix(J[8],J[9],.88),mix(J[8],J[9],.95),.070,.070),cap(p,mix(J[11],J[12],.88),mix(J[11],J[12],.95),.070,.070)),13.)
  return r; }
float fine(vec3 p,float k){ vec4 q=part(p); if(k<11.5) return .0035*nz(q.xz+q.y*.5,1.3).r+.0007*sin(q.x*720.)*sin(q.z*720.)*ss(.0022,.0008,gP); if(k<12.5) return .0016*nz(q.xy+q.z,2.2).g; if(k>15.5) return .002*nz(q.xz+q.y,2.).g; return 0.; }
Mat stuff(float k,vec3 p,vec3 n){ vec4 q=part(p); float z=nz(q.xz+q.y*.4,1.1).r, y=nz(q.xz-q.y*.6,4.).b;
  if(k<11.5){ Mat m=cloth(mix(vec3(.20,.125,.060),vec3(.44,.31,.17),z*.75+y*.35),.35); float sm=q.w<7.5?abs(q.x):abs(q.x-3.); m.a*=1.-.55*lineAt(abs(sm-.006),.0025); m.a=mix(m.a,m.a*vec3(.45,.48,.45),ss(.42,.12,p.y)*.8); return m; }
  if(k<12.5) return worn(COPPER,.20,q.xyz,vec3(.050,.170,.135),.55);
  if(k<13.5) return worn(BRASS,.22,q.xyz,vec3(.060,.075,.050),.45);
  if(k<14.5){ Mat m=mt(vec3(.004,.012,.016),.03); m.co=1.; vec3 h=(p-J[6])*HM; m.e=uFlame*.05*ss(-.02,.10,-h.y)*(.4+uLampI); return m; }
  if(k<15.5) return mt(vec3(.022,.020,.018),.55);
  if(k<16.5){ Mat m=mt(mix(vec3(.050,.026,.014),vec3(.15,.080,.040),z),.55); m.co=.15; return m; }
  return worn(STEEL*.55,.55,q.xyz,vec3(.05,.05,.052),.9); }
`;

  // Ember Knight: black plate over a fire. The cracks breathe, and glow hottest at the hands and feet.
  BODY[2] = `
#define NECK .118
float tatters(vec3 p){vec3 c=clk(p);float t=clamp((c.z-.06)/(CL-.02),0.,1.),an=atan(c.y,c.x),rad=.150+.180*t*t+ruffle(an,t)*1.1,rag=.16*abs(fract(an*3.1)-.5)+.05*sin(an*11.);
  return max(max((abs(length(vec2(c.x,c.y*1.05))-rad)-.007)*.66,(c.z-CL-.06+rag)*.75),max(c.y+.045+.05*t,.06-c.z));}
float pauldron(vec3 p,vec3 s,float o){vec3 q=(p-s)*TM;q.x*=o;q-=vec3(.035,.035,0.);float a=length(q*vec3(1.,1.05,.92)),l=max(a-.122,-(q.y+.020));l=min(l,max(abs(a-.128)-.006,abs(q.y-.002)-.022));l=min(l,max(length((q+vec3(.012,.045,0.))*vec3(1.05,1.1,.95))-.114,-(q.y+.085)));return min(l,cap(q,vec3(.055,.085,0.),vec3(.125,.190,-.01),.030,.004));}
vec2 fig(vec3 p){ vec2 r=vec2(9.,0.); vec3 t=(p-J[5])*TM,h=(p-J[4])*TM,q=(p-J[6])*HM;
  float mail=min(min(limb(p,0,1,.050,.060),limb(p,1,4,.062,.082)),min(limb(p,2,3,.050,.060),limb(p,3,4,.062,.082))); mail=min(mail,min(min(limb(p,7,8,.060,.052),limb(p,8,9,.050,.046)),min(limb(p,10,11,.060,.052),limb(p,11,12,.050,.046)))); mail=min(mail,cap(p,J[4],J[5],.105,.115)); U(mail,12.)
  float gr=min(cap(p,mix(J[0],J[1],.10),mix(J[0],J[1],.80),.066,.084),cap(p,mix(J[2],J[3],.10),mix(J[2],J[3],.80),.066,.084)); gr=min(gr,min(cap(p,mix(J[1],J[4],.25),mix(J[1],J[4],.80),.084,.102),cap(p,mix(J[3],J[4],.25),mix(J[3],J[4],.80),.084,.102)));
  vec3 k1=p-J[1]-vec3(.02,.012,-.035),k2=p-J[3]-vec3(.02,.012,-.035); gr=min(gr,min(min(length(k1*vec3(1.,.85,1.))-.074,length(k2*vec3(1.,.85,1.))-.074),min(cap(k1,vec3(0.),vec3(.02,.05,-.10),.040,.004),cap(k2,vec3(0.),vec3(.02,.05,-.10),.040,.004)))); U(gr,11.)
  float ch=ell(t-vec3(0,-.02,.005),vec3(.178,.182,.150)); ch=smax(ch,dot(vec3(abs(t.x),t.y,t.z),vec3(.42,0.,.907))-.139,.02); U(ch,11.)
  for(int i=0;i<3;i++){float f=float(i);vec3 w=h-vec3(0.,.115-f*.052,0.);float R=.140+f*.016;U(max(abs(length(w.xz*vec2(1.,1.12))-R-w.y*-.25)-.007,abs(w.y)-.032)*.85,11.)}
  U(min(pauldron(p,J[7],1.),pauldron(p,J[10],-1.))*.92,11.)
  float fa=min(cap(p,mix(J[8],J[9],.10),mix(J[8],J[9],.95),.074,.060),cap(p,mix(J[11],J[12],.10),mix(J[11],J[12],.95),.074,.060)); fa=min(fa,min(length(p-J[9]-(J[9]-J[8])*.14)-.052,length(p-J[12]-(J[12]-J[11])*.14)-.052)); fa=min(fa,min(length(p-J[8])-.070,length(p-J[11])-.070)); U(fa,11.)
  U(feet(p,.060),11.)
  float he=ell(q-vec3(0,.012,-.005),vec3(.138,.170,.158)); he=smin(he,cap(q,vec3(0,-.045,.05),vec3(0,-.075,.150),.085,.022),.05); he=min(he,max(abs(q.x)-.0065,ell(q-vec3(0,.030,-.030),vec3(.2,.200,.185))));
  float slit=bx(vec3(abs(q.x)-.052,q.y-.014-abs(q.x)*.16,q.z-.14),vec3(.044,.0125,.10),.004); slit=min(slit,bx(vec3(abs(abs(q.x)-.022)-.011,q.y+.075,q.z-.14),vec3(.0035,.022,.07),.002)); U(smax(he,-slit,.006)*.95,11.) U(ell(q-vec3(0,.0,-.01),vec3(.120,.150,.140)),14.)
  vec3 e=vec3(abs(q.x),q.yz); U(min(cap(e,vec3(.105,.085,-.01),vec3(.205,.150,-.035),.034,.024),cap(e,vec3(.205,.150,-.035),vec3(.225,.300,.030),.024,.003)),15.)
  U(tatters(p),13.) return r; }
float fine(vec3 p,float k){ vec4 q=part(p); if(k<11.5) return .0020*nz(q.xy+q.z*.7,1.6).g+.0007*nz(q.xz+q.y,7.).r; if(k<12.5) return .003*sin(q.z*330.)*sin(atan(q.y,q.x)*18.)*ss(.0045,.0015,gP); if(k>14.5) return .003*sin(q.y*180.+q.x*60.); return .0015*nz(q.xz,3.).r; }
vec3 heat(float x){return vec3(1.7,.34,.045)*x+vec3(1.4,.85,.25)*x*x*x;}
Mat stuff(float k,vec3 p,vec3 n){ vec4 q=part(p); float beat=.72+.28*sin(uTime*1.9+p.y*3.)*sin(uTime*.7+1.), far=q.w<7.5?ss(.30,.02,min(min(length(p-J[9]),length(p-J[12])),min(length(p-J[0]),length(p-J[2])))):0.;
  if(k<11.5){ float z=nz(q.xy+q.z*.7,1.6).r; Mat m=metal(mix(vec3(.030,.030,.036),vec3(.115,.112,.118),z*z),.30+.30*z); m.me=.75; m.co=.35; vec2 s=shards(q.xyz*8.5+q.w*5.); float core=q.w>7.5&&q.w<8.5?ss(.26,.03,length((p-J[5]-vec3(0,-.02,0))*vec3(1.,.8,1.)-TM[2]*.13)):0., live=clamp(max(far,core)+.55*ss(.56,.72,nz(q.xz+q.y,.42).r),0.,1.); float wd=.006+.050*live*live, c=ss(wd+gP*8.,0.,s.x), hot=ss(.26,.0,s.x); m.e=(heat(c*beat*(.45+.75*live+.4*uFlare))+vec3(.55,.07,.01)*hot*hot*.35*beat)*live; m.a*=1.-.8*ss(.030+gP*8.,.0,s.x); m.a*=.75+.5*s.y; return m; }
  if(k<12.5){ Mat m=metal(vec3(.055,.053,.056),.5); return m; }
  if(k<13.5){ vec3 c=clk(p); float an=atan(c.y,c.x),rag=.16*abs(fract(an*3.1)-.5)+.05*sin(an*11.),d=CL+.06-rag-c.z,z=nz(vec2(an*.3,c.z),2.).r; Mat m=cloth(vec3(.040,.014,.012)*(.6+z),.4); m.e=heat(ss(.050*z+.012,.0,d)*(.55+.45*sin(uTime*5.+an*9.+z*9.))); return m; }
  if(k<14.5){ Mat m=mt(vec3(0.),1.); m.e=heat(1.25*beat+.5*uFlare); return m; }
  vec3 h=(p-J[6])*HM; Mat m=mt(mix(vec3(.028,.024,.024),vec3(.10,.085,.075),nz(h.xy,2.).r),.38); m.co=.5; m.e=heat(ss(.20,.31,h.y)*.55*beat); return m; }
`;

  // Heron: a cloak of overlapping feathers, wings under the arms, and a porcelain mask with a long beak.
  BODY[3] = `
#define NECK .108
vec4 quill(float u,float v){ // one feather out of a shingled coat: across, along, how high it lies, which row
  float j=floor(v)-1.;for(int i=0;i<2;i++){float U=u+.5*mod(j,2.),x=fract(U)-.5,tip=j+1.+.62*sqrt(max(1.-3.6*x*x,0.));if(v<tip){float s=1.-(tip-v)/1.62;return vec4(x,s,s*(1.-2.2*x*x),j+floor(U)*.137);}j+=1.;}
  return vec4(0.);
}
vec2 plume(vec3 c){return vec2((atan(c.y,c.x)/(2.*PI)+.5)*13.,pow(clamp(c.z/CL,0.,1.2),.85)*7.);}
float coat(vec3 p){vec3 c=clk(p);float t=clamp(c.z/CL,0.,1.1),an=atan(c.y,c.x),rad=.118+.105*ss(0.,.30,t)+.105*t*t+ruffle(an,t)*.55;vec2 u=plume(c);
  float d=length(vec2(c.x*.96,c.y*1.14))-rad;if(d<.06)d-=.024*quill(u.x,u.y).z;float hem=.10*abs(fract(u.x)-.5)+.02*sin(an*3.+uTime*4.);return parted(max(max((abs(d+.010)-.014)*.62,(c.z-CL-.03+hem)*.75),-c.z-.03),p,c,t);}
float wing(vec3 p,vec3 a,vec3 b,vec3 c){ // hangs from shoulder, elbow and hand, longest at the elbow
  vec2 s1=seg(p,a,b),s2=seg(p,b,c);bool f=s1.x<s2.x;float t=f?s1.y*.5:.5+s2.y*.5;vec3 o=f?mix(a,b,s1.y):mix(b,c,s2.y),q=p-o,ax=normalize(c-a),dn=normalize(vec3(0,-1,0)+ax*ax.y-(J[5]-J[4])*.0);vec3 side=normalize(cross(ax,dn));
  float y=dot(q,dn),z=dot(q,side)+.018*sin(t*9.+uTime*5.)*y*3.,x=dot(q,ax),fr=fract(t*9.)-.5,L=(.12+.30*sin(PI*min(t*.86+.10,1.)))*(1.-.75*fr*fr);
  return max(max(abs(z)-.007-.006*cos(fr*PI),y-L),max(-y-.02,abs(x)-.03-.45*max(y,0.)))*.62;}
vec2 fig(vec3 p){ vec2 r=vec2(9.,0.); vec3 q=(p-J[6])*HM;
  U(min(min(limb(p,0,1,.036,.040),limb(p,1,4,.040,.080)),min(limb(p,2,3,.036,.040),limb(p,3,4,.040,.080))),12.) U(feet(p,.044),12.)
  vec3 a=mix(J[0],J[1],.30),b=mix(J[2],J[3],.30),da=(J[1]-J[0])*.018,db=(J[3]-J[2])*.018; float rg=min(cap(p,a-da,a+da,.045,.045),cap(p,b-db,b+db,.045,.045)); a=mix(J[0],J[1],.48);b=mix(J[2],J[3],.48); U(min(rg,min(cap(p,a-da,a+da,.047,.047),cap(p,b-db,b+db,.047,.047))),13.)
  float cl=coat(p),arm=min(min(limb(p,7,8,.072,.056),limb(p,8,9,.054,.044)),min(limb(p,10,11,.072,.056),limb(p,11,12,.054,.044))); U(smin(cl,arm,.05),11.)
  U(min(wing(p,J[7],J[8],J[9]),wing(p,J[10],J[11],J[12])),16.)
  U(min(length(p-J[9]-(J[9]-J[8])*.14)-.038,length(p-J[12]-(J[12]-J[11])*.14)-.038),12.)
  float hd=length(q)-.62; if(hd<.05){
    float hood=ell(q-vec3(0,.012,-.040),vec3(.140,.165,.158)); hood=smin(hood,ell(q-vec3(0,-.10,-.07),vec3(.125,.12,.13)),.07)-.0022*sin(q.y*120.+sin(atan(q.z,q.x)*13.)*1.9); U(max(hood,q.z-.052-.05*abs(q.y))*.72,14.)
    float m=ell(q-vec3(0,.0,.018),vec3(.116,.142,.118)); m=smin(m,cap(vec3(q.x,q.y*1.06,q.z),vec3(0,-.010,.085),vec3(0,-.055,.400),.050,.0045),.045); m=smin(m,cap(vec3(abs(q.x),q.yz),vec3(.020,.045,.110),vec3(.080,.055,.075),.016,.012),.03); U(max(m,-(q.z+.02)),15.)
    vec3 e=vec3(abs(q.x)-.052,q.y-.016,q.z-.108); U(length(e*vec3(1.,1.,.8))-.021,17.) U(length(vec2(length(e.xy)-.024,e.z-.010))-.0045,13.)
    for(int i=0;i<3;i++){float f=float(i)-1.,w=.03*sin(uTime*3.+f*2.);vec3 A=vec3(f*.028,.135,-.06),B=vec3(f*.060+w,.185-.02*abs(f),-.26),C=vec3(f*.095+w*2.2,.095-.05*abs(f),-.50+.07*abs(f));U(min(cap(q,A,B,.013,.010),cap(q,B,C,.010,.0025)),18.)} }
  else U(hd+.03,14.)
  return r; }
float fine(vec3 p,float k){ if(k<11.5){vec2 u=plume(clk(p));vec4 f=quill(u.x,u.y);return .0012*sin((f.y*3.-abs(f.x)*4.)*42.)*ss(.0045,.0012,gP)+.003*ss(.05,.0,abs(f.x));} if(k>13.5&&k<14.5){vec3 q=(p-J[6])*HM;return .004*nz(vec2(atan(q.z,q.x)*.3,q.y*.7),2.6).b;} if(k>15.5&&k<16.5) return .0012*sin(dot(p,vec3(310.,170.,90.)))*ss(.004,.0012,gP); return 0.; }
Mat stuff(float k,vec3 p,vec3 n){ vec4 q=part(p); vec3 h=(p-J[6])*HM;
  if(k<11.5){ vec3 c=clk(p);vec2 u=plume(c);vec4 f=quill(u.x,u.y);float t=clamp(c.z/CL,0.,1.1),id=fract(sin(f.w*91.7)*437.),z=nz(vec2(f.x*.3+id,f.y*.4),2.).r; vec3 slate=mix(vec3(.105,.150,.215),vec3(.235,.300,.385),id*.6+z*.5), pale=vec3(.56,.60,.63), ink=vec3(.020,.026,.042);
    Mat m=cloth(mix(mix(pale,slate,ss(.04,.34,t+.10*(id-.5))),ink,ss(.68,.90,t+.12*(id-.5))),.55); m.a*=.62+.46*ss(.30,.95,f.y); m.a=mix(m.a,m.a*1.9+.02,lineAt(abs(f.x),.016)*.8); m.a*=1.-.30*lineAt(abs(fract((f.y*3.-abs(f.x)*4.)*3.)-.5),.10)*ss(.006,.002,gP); m.ro=.62; m.th=.3; return m; }
  if(k<12.5){ Mat m=mt(vec3(.020,.021,.026)*(.7+.6*nz(q.xz,3.).r),.42); m.co=.2; return m; }
  if(k<13.5) return worn(GOLD,.18,q.xyz,vec3(.20,.10,.03),.35);
  if(k<14.5){ float s=nz(vec2(atan(h.z,h.x)*.3,h.y*.7),2.6).r; Mat m=cloth(mix(vec3(.50,.53,.56),vec3(.74,.76,.77),s),.4); m.a=mix(m.a,vec3(.018,.022,.036),ss(.050,.030,abs(h.y-.075-.25*max(-h.z-.02,0.)))*ss(.02,-.02,h.z)); return m; }
  if(k<15.5){ Mat m=mt(vec3(.76,.765,.75),.16); m.co=1.; m.th=.35; float bk=ss(.115,.17,h.z); m.a=mix(m.a,mix(vec3(.80,.40,.085),vec3(.10,.05,.03),ss(.30,.40,h.z)),bk); m.a=mix(m.a,vec3(.12,.05,.03),bk*lineAt(abs(h.y+.012+(h.z-.085)*.143),.0022));
    float bw=.004+.013*ss(.055,.11,abs(h.x)), br=ss(bw+gP,bw-gP,abs(h.y-.020-.55*max(abs(h.x)-.055,0.)))*ss(.066,.078,abs(h.x)); m.a=mix(m.a,vec3(.012,.014,.022),br); m.a=mix(m.a,vec3(.55,.055,.030),ss(.0125+gP,.0125-gP,length(vec2(abs(h.x)-.070,h.y+.040)))); return m; }
  if(k<16.5){ float s=nz(p.xz+p.y,1.5).r; Mat m=cloth(mix(vec3(.030,.038,.060),vec3(.14,.18,.24),s*.8),.5); m.th=.4; return m; }
  if(k<17.5){ vec3 e=vec3(abs(h.x)-.052,h.y-.016,0.); float d=length(e.xy); Mat m=mt(mix(vec3(.004),vec3(.85,.50,.05),ss(.007,.009,d)),.05); m.co=1.; m.e=vec3(.8,.45,.06)*ss(.007,.009,d)*.5; return m; }
  Mat m=cloth(vec3(.012,.014,.024),.5); m.ro=.5; return m; }
`;

  // Jellyfish: a slick dark body under a bell of clear jelly that beats, with arms and threads trailing from it.
  BODY[4] = `
#define NECK .100
#define BELL
bool gBell=true; const vec3 CY=vec3(.10,.78,1.), VI=vec3(.34,.24,1.);
float beatAt(){return .5+.5*sin(uTime*2.4);}
float bell(vec3 p){ float b=beatAt(),d; vec3 q=(p-J[6])*HM-vec3(0,.035,-.015); float an=atan(q.z,q.x),l=length(q.xz),fl=.012*sin(an*16.)*ss(.05,-.10,q.y),R=.262-.022*b,H=.225+.028*b;
  d=ell(q,vec3(R,H,R)*(q.y<0.?vec3(1.,1.45,1.):vec3(1.)))+fl; d=max(abs(d+.008)-.008,-(q.y+.115+.018*sin(an*8.+uTime*3.)));
  vec3 h=(p-J[4])*TM-vec3(0,.02,0); an=atan(h.z,h.x); float R2=.235+.020*b; float e=ell(h,vec3(R2,.150,R2))+.016*sin(an*12.+uTime)*ss(.06,-.10,h.y); e=max(abs(e+.007)-.007,-(h.y+.060+.022*sin(an*12.+uTime)));
  return min(d,e)*.66; }
float threads(vec3 p){ vec3 Q=(p-J[6])*HM; if(length(Q-vec3(0,-.25,-.12))>.62) return length(Q-vec3(0,-.25,-.12))-.52; float d=9.; vec3 tr=normalize((J[14]-J[5]))*.55+vec3(0,-.62,0);
  for(int i=0;i<9;i++){float a=float(i)*.698+.35,s=sin(float(i)*7.3);vec3 o=J[6]+HM*vec3(cos(a)*.222,-.070,sin(a)*.222-.015),q=p-o;float L=.50+.16*s;vec3 g=normalize(tr+vec3(0,-.25*s,0));float y=clamp(dot(q,g),0.,L),k=y/L;q-=g*y+vec3(sin(y*17.-uTime*4.6+a*3.),0.,cos(y*14.-uTime*3.9+a*5.))*.034*k;d=min(d,length(q)-mix(.0085,.0028,k)-.0035*ss(.75,1.,sin(y*70.)));}
  return d*.72; }
vec2 fig(vec3 p){ vec2 r=vec2(9.,0.); vec3 t=(p-J[5])*TM,h=(p-J[4])*TM,q=(p-J[6])*HM;
  float s=min(min(limb(p,0,1,.044,.055),limb(p,1,4,.056,.082)),min(limb(p,2,3,.044,.055),limb(p,3,4,.056,.082))); s=smin(s,smin(ell(h-vec3(0,.03,0),vec3(.120,.120,.105)),ell(t-vec3(0,-.02,0),vec3(.150,.165,.115)),.11),.05);
  s=smin(s,min(min(limb(p,7,8,.060,.047),limb(p,8,9,.047,.036)),min(limb(p,10,11,.060,.047),limb(p,11,12,.047,.036))),.05); s=min(s,min(length(p-J[9]-(J[9]-J[8])*.14)-.040,length(p-J[12]-(J[12]-J[11])*.14)-.040)); s=smin(s,feet(p,.045),.03);
  s=smin(s,cap(p,J[5],J[6],.055,.050),.05); U(s,11.) U(smin(ell(q-vec3(0,.0,0),vec3(.100,.128,.108)),ell(q-vec3(0,-.055,.018),vec3(.070,.075,.080)),.04),12.)
  U(threads(p),13.) if(gBell) U(bell(p),20.) return r; }
float fine(vec3 p,float k){ if(k<11.5){vec4 q=part(p);return .0008*nz(q.xz+q.y,3.).r;} return 0.; }
Mat stuff(float k,vec3 p,vec3 n){ vec4 q=part(p); vec3 h=(p-J[6])*HM; float b=beatAt();
  if(k<11.5){ Mat m=mt(mix(vec3(.008,.016,.040),vec3(.020,.045,.090),nz(q.xz+q.y,1.2).r),.22); m.co=1.; float L=q.w<7.5?abs(q.x):abs(q.x-3.), z=q.z, run=.35+.65*pow(.5+.5*sin(z*11.-uTime*3.4+q.w*1.7),3.); float ln=q.w<7.5?lineAt(abs(q.x)+step(0.,-q.y)*0.,.0042):max(lineAt(abs(L-.055),.0042),lineAt(L,.0032));
    float dots=ss(.0085+gP,.0085-gP,length(vec2(fract(z*13.)-.5,(q.w<7.5?q.x-.026:L-.082)*13.))/13.); m.e=mix(CY,VI,.5+.5*sin(z*5.+q.w))*(ln*run*1.5+dots*(.4+.9*b)); return m; }
  if(k<12.5){ Mat m=mt(vec3(.010,.022,.050),.18); m.co=1.; float ey=length(vec2(abs(h.x)-.043,(h.y-.004)*1.35))-.019; m.e=CY*(1.9*ss(gP,-gP,ey)+.35*exp(-max(ey,0.)*60.))*step(0.,h.z)+VI*.55*ss(.004+gP,.004-gP,abs(length(h.xy-vec2(0.,.062))-.017))*step(0.,h.z); return m; }
  Mat m=mt(vec3(.10,.30,.45),.3); m.th=1.; m.e=mix(CY,VI,.5+.5*sin(p.y*14.+uTime*2.))*(.30+.75*pow(.5+.5*sin(p.y*22.+uTime*5.),4.)); return m; }
vec3 bellGlow(vec3 p){ // the light inside the jelly: four loops at the crown, veins down to the rim
  vec3 q=(p-J[6])*HM-vec3(0,.035,-.015); float b=beatAt(); if(length(p-J[4])<length(p-J[6])){ vec3 h=(p-J[4])*TM; float an=atan(h.z,h.x); return mix(VI,CY,.4)*(.10+.75*ss(.035,.0,abs(h.y+.045+.022*sin(an*12.+uTime)))+.30*pow(abs(cos(an*6.+uTime*.5)),14.)); }
  float an=atan(q.z,q.x),l=length(q.xz); vec2 u=vec2(abs(q.x),abs(q.z))-.066; float loop=ss(.020,.004,abs(length(u*vec2(1.,1.))-.036))*ss(-.03,.05,.09-min(u.x+u.y,.0)*0.-abs(u.x-u.y)*.2)*step(0.,q.y), vein=pow(abs(cos(an*8.)),26.)*ss(.09,.15,l), rim=ss(.045,.0,abs(q.y+.10+.018*sin(an*8.+uTime*3.))), wave=exp(-pow((l-.05-.26*fract(uTime*.382))/.035,2.));
  return VI*loop*(1.2+1.5*b)+CY*(vein*(.30+.55*wave)+rim*(.8+.7*b)+wave*.16); }
`;

  // Kintsugi: a porcelain figure in a glazed robe, broken and mended with gold, under a gold ring.
  BODY[5] = `
#define NECK .102
float robe(vec3 p){vec3 c=clk(p);float t=clamp(c.z/CL,0.,1.),an=atan(c.y,c.x),pl=abs(fract(an*1.592+.25)-.5),rad=.112+.090*ss(0.,.34,t)-.030*ss(.30,.55,t)+.150*t*t+t*t*.026*sin(an*4.-uTime*2.4)+.055*t*t*(pl-.25);
  float d=(abs(length(vec2(c.x,c.y*1.14))-rad+.010)-.012)*.72;return parted(smax(max(d,(c.z-CL-.02+.05*cos(an))*.85),-c.z-.03,.01),p,c,t);}
vec2 sleeve(vec3 p,vec3 a,vec3 b){vec3 x=normalize(b-a);vec2 s=seg(p,a,b+x*.12);vec3 q=p-mix(a,b+x*.12,s.y);float w=mix(.062,.094,s.y*s.y),dr=clamp(-q.y,0.,.13*s.y*s.y),d=length(vec3(q.x,q.y+dr,q.z))-w,z=dot(p-b,x)+.012;return vec2(smax(max(d,-(d+.011)),z,.004),max(abs(d+.005)-.0085,abs(z)-.007));} // a wide sleeve, and its gold edge
vec2 fig(vec3 p){ vec2 r=vec2(9.,0.); vec3 q=(p-J[6])*HM;
  float s=min(min(cap(p,J[0],mix(J[0],J[1],.86),.046,.058),cap(p,mix(J[1],J[4],.14),J[4],.060,.084)),min(cap(p,J[2],mix(J[2],J[3],.86),.046,.058),cap(p,mix(J[3],J[4],.14),J[4],.060,.084))); s=min(s,feet(p,.047)); s=min(s,min(cap(p,J[9]+(J[9]-J[8])*.16,J[9]+(J[9]-J[8])*.30,.036,.030),cap(p,J[12]+(J[12]-J[11])*.16,J[12]+(J[12]-J[11])*.30,.036,.030))); U(s,11.)
  U(min(min(length(p-J[1])-.056,length(p-J[3])-.056),min(length(p-J[9])-.034,length(p-J[12])-.034)),13.)
  float ro=robe(p); ro=smin(ro,min(limb(p,7,8,.080,.064),limb(p,10,11,.080,.064)),.05); vec2 s1=sleeve(p,J[8],J[9]),s2=sleeve(p,J[11],J[12]); U(min(ro,min(s1.x,s2.x)*.8),12.) U(min(s1.y,s2.y)*.8,13.) U(min(cap(p,J[8],J[9],.040,.030),cap(p,J[11],J[12],.040,.030)),11.)
  vec3 c=clk(p); float t=c.z/CL; float ob=max(abs(length(vec2(c.x,c.y*1.14))-.186)-.014,abs(c.z-.42*CL)-.058)*.8; U(ob,15.) vec3 kn=c-vec3(0.,-.205,.42*CL); U(min(bx(vec3(abs(kn.x)-.055,kn.y,kn.z+.004),vec3(.058,.030,.046),.024),length(kn)-.040),15.) /* the sash, and its knot behind */
  float he=ell(q,vec3(.112,.142,.122)); he=smin(he,ell(q-vec3(0,-.062,.030),vec3(.066,.074,.080)),.05); he=smin(he,cap(q,vec3(0,.018,.112),vec3(0,-.018,.126),.008,.012),.022); U(he,11.)
  float ha=ell(q-vec3(0,.030,-.028),vec3(.128,.146,.138)); ha=smax(ha,(q.z-.030)*.9-(q.y-.055)*.75,.02); ha=smin(ha,ell(q-vec3(0,.185,-.050),vec3(.060,.052,.060)),.025); U(ha-.0025*sin(atan(q.x,q.y-.05)*26.),14.)
  U(cap(q,vec3(-.110,.200,-.050),vec3(.110,.178,-.050),.0055,.0055),13.) U(length(q-vec3(-.115,.2005,-.050))-.013,13.)
  vec3 w=q-vec3(0,.030,-.150); float an=atan(w.x,w.y); float hl=torZ(w,.262,.0085); hl=min(hl,torZ(w,.232,.0035)); float a2=abs(an)*(180./PI); hl=max(hl,-(length(w.xy-vec2(.160,-.215))-.040)); float ry=(fract(an*24./(2.*PI))-.5)*(2.*PI/24.); vec2 rd2=vec2(length(w.xy)*cos(ry),length(w.xy)*sin(ry)); float ray=length(vec3(rd2.x-clamp(rd2.x,.262,.300+.022*step(.5,fract(an*12./(2.*PI)))),rd2.y,w.z))-.0036; ray=max(ray,-(length(w.xy-vec2(.160,-.215))-.075)); U(min(hl,ray),13.)
  return r; }
float fine(vec3 p,float k){ if(k>13.5&&k<14.5) return 0.; if(k>14.5){vec3 c=clk(p);return .0012*sin(c.z*500.)*ss(.003,.001,gP);} return 0.; }
Mat glaze(vec3 a){Mat m=mt(a,.13);m.co=1.;m.th=.30;return m;}
Mat mend(Mat m,vec3 x,float dens,float w){vec2 s=shards(x*dens);float z=nz(x.xy+x.z,.9).r;float d=s.x/dens-w*(.55+.9*z),l=ss(gP,-gP,d)*min(1.,w/gP*2.);m.a*=.95+.09*s.y;m.a=mix(m.a,GOLD,l);m.me=mix(m.me,1.,l);m.ro=mix(m.ro,.24,l);m.co*=1.-l;m.th*=1.-l;m.e+=GOLD*l*.05;return m;}
Mat stuff(float k,vec3 p,vec3 n){ vec4 q=part(p); vec3 h=(p-J[6])*HM; const vec3 W=vec3(.77,.775,.76), BL=vec3(.020,.060,.235);
  if(k<11.5){ Mat m=glaze(W); if(q.w>8.5){ float e=abs(h.y-.006+(abs(h.x)-.043)*(abs(h.x)-.043)*9.-.006); float lid=lineAt(e,.0030)*ss(.024,.021,abs(abs(h.x)-.043))*step(0.,h.z), lip=ss(1.,.7,length((h.xy+vec2(0.,.062))/vec2(.015,.0062)))*step(0.,h.z), dot_=ss(.0075+gP,.0075-gP,length(h.xy-vec2(0.,.058)))*step(0.,h.z); m=mend(m,h+vec3(.13,.07,.2),6.2,.0030); m.a=mix(m.a,vec3(.015,.018,.030),lid); m.a=mix(m.a,vec3(.42,.045,.030),lip); m.a=mix(m.a,GOLD,dot_); m.me=mix(m.me,1.,dot_); m.me*=1.-max(lid,lip); return m; } return mend(m,q.xyz+q.w*2.3,7.5,.0032); }
  if(k<12.5){ vec3 c=clk(p); float an=atan(c.y,c.x),t=c.z/CL; bool body=length(vec2(c.x,c.y))<.40&&robe(p)<.012; Mat m=glaze(W); if(body){ vec2 u=vec2(an*4.775,(1.02-t)*9.); float bnd=ss(.335,.325,1.02-t),d=0.,v=u.y*2.; for(int i=0;i<4;i++){float jj=ceil(v-2.)+float(i),sx=mod(jj,2.)*.5,cx=floor(u.x-sx+.5)+sx;float dd=length(vec2((u.x-cx)*2.,(u.y-jj*.5)))/1.;if(dd<1.){d=dd;break;}} float a=ss(.16,.05,abs(fract(d*3.-.12)-.5)); float px=gP*30.; m.a=mix(m.a,BL,bnd*mix(.45,ss(.30-px,.30+px,abs(fract(d*3.)-.5)*1.)*.9,ss(.6,.2,px))); m.a=mix(m.a,BL,lineAt(abs(t-.700),.010)); m=mend(m,vec3(c.xy,c.z*.9)+vec3(.4,.1,0.),5.6,.0038); float rim=ss(.985,.995,t+.05*(1.-cos(an))*.0+.0); m.a=mix(m.a,GOLD,rim*0.); return m; } return mend(m,q.xyz+q.w*2.3+.7,6.,.0034); }
  if(k<13.5) return worn(GOLD,.16,q.xyz,vec3(.34,.17,.05),.35);
  if(k<14.5){ Mat m=glaze(BL*.55); m.th=0.; return mend(m,h+vec3(.5,.2,.1),4.6,.0026); }
  vec3 c=clk(p); Mat m=cloth(mix(vec3(.030,.055,.17),vec3(.055,.095,.26),nz(vec2(atan(c.y,c.x)*.3,c.z),3.).r),.6); float g=abs(abs(c.z-.42*CL)-.040); m.a=mix(m.a,GOLD*.7,lineAt(g,.0045)); m.me=lineAt(g,.0045)*.8; m.ro=mix(.75,.35,m.me); return m; }
`;

  const LIGHT = `
vec2 map(vec3 p){
  vec2 r=fig(p); U(board(p),0.) U(scarf(p),4.)
  float pole=min(cap(p,J[21],J[20],.017,.014),cap(p,J[20],J[17],.014,.010)); pole=min(pole,min(length(p-J[20])-.021,length(p-J[17])-.016));
  vec2 la=lantern(p-J[18]); U(pole,8.) U(min(la.x,cap(p,J[17],J[18]+vec3(0,.25,0),.0045,.0045)),7.) U(la.y,3.)
  return r;
}
vec3 env(vec3 r,float ro){ // what a shiny thing sees: sky above, sea below
  vec3 d=uRot*r; float b=.05+ro*.6; vec3 s=mix(skyBase(normalize(vec3(d.x,max(d.y,.015),d.z))),uMid*.75+uHor*.35,ro*.6), w=uDeep*1.15+uScat*(.12+.30*uDay)+uHor*.14*ss(-.7,0.,d.y)+uGlow*.04;
  if(ro<.4) w*=.75+.5*textureLod(uNoise,d.xz/(.25-min(d.y,0.))*.23+uTime*.01,2.).r;
  return mix(w,s,ss(-b,b,d.y));
}
vec2 sei(vec2 u){float v=u.y*2.;for(int i=0;i<4;i++){float j=ceil(v-2.)+float(i),s=mod(j,2.),c=floor((u.x-s)*.5+.5)*2.+s,d=length(vec2(u.x-c,u.y-j*.5));if(d<1.)return vec2(d,j);}return vec2(0.);} // fish-scale waves, one over the other
Mat deckOf(vec3 p,vec3 n,vec3 rd){
  float w=outline(p.x), ed=abs(p.z)/w, up=ss(-.2,.3,n.y), nv=max(dot(n,-rd),0.), in_=up*ss(.93,.88,ed); vec2 u=p.xz; Mat m; int b=int(uBoard+.5); float rail=lineAt(abs(ed-.80)*w,.0085)*step(abs(p.x+.03),.90);
  if(b==0){ // dark lacquer, a lit pinline, a crescent at the nose; by day a white board with painted lines
    float pin=ss(.055,.02,abs(ed-.80))*step(abs(p.x+.03),.90), mid=ss(.012,.005,abs(p.z))*step(-.62,p.x)*step(p.x,.42); vec2 c=u-vec2(.60,0.); float cres=ss(.006,-.006,length(c)-.095)*ss(-.006,.006,length(c-vec2(.045,0.))-.080), k=in_*max(max(pin,mid),cres);
    m=mt(mix(mix(vec3(.62,.58,.50),vec3(.040,.050,.115)*(1.+.5*nz(vec2(p.x*.25,p.z*2.2),1.).r),in_),mix(vec3(.66,.72,.72),mix(vec3(.015,.075,.13),uCloth,uStorm),k),uDay),.18); m.co=.8; m.e=uGlow*(in_*(pin*1.15+mid*.45+cres*1.6)+ss(.05,-.35,n.y)*(.16+.4*ss(.4,.9,ed)*ss(1.,.93,ed))); return m; }
  if(b==1){ float st=floor(p.z*13.+.5), g=nz(vec2(p.x*.16+st*.37,p.z*1.6),1.).r, f=nz(vec2(p.x*.5+st*.7,p.z*9.),1.).b; vec3 ce=mix(vec3(.23,.080,.025),vec3(.60,.31,.115),g*.75+f*.35); ce*=.86+.28*fract(st*.618); float wal=max(lineAt(abs(abs(p.z)-.078),.010),max(lineAt(abs(p.z),.005),ss(.80,.81,p.x+p.z*p.z*3.)+ss(-.74,-.75,p.x-p.z*p.z*3.)));
    vec3 a=mix(ce,vec3(.070,.026,.012)*(.7+.8*f),min(wal,1.)); a=mix(a,vec3(.72,.56,.34),lineAt(abs(abs(p.z)-.092),.0028)); a=mix(vec3(.10,.038,.016),a,ss(.955,.915,ed)); a=mix(a,vec3(.80,.62,.36),rail*.8); m=mt(a,.20); m.co=1.; return m; }
  if(b==2){ vec2 s=sei(vec2(p.z,p.x)*9.5); float r=s.x*4., l=ss(.30,.30+gP*60.+.04,abs(fract(r)-.5)), fade=ss(.030,.010,gP); vec3 deep=mix(vec3(.010,.050,.150),vec3(.020,.150,.260),ss(-.9,.9,p.x)); vec3 a=mix(deep,vec3(.80,.84,.82),mix(.35,l,fade)*ss(-1.05,.55,p.x+.25*sin(p.z*9.))); a=mix(vec3(.80,.84,.82),a,ss(.90,.86,ed)); a=mix(a,vec3(.60,.075,.035),ss(.075+gP,.075-gP,length(u-vec2(.55,0.)))); m=mt(mix(deep*1.3,a,up),.16); m.co=1.; return m; }
  if(b==3){ vec2 c=shards(vec3(u*vec2(6.,7.),n.y<0.?4.:1.)); float z=nz(u,1.4).r, wd=.018+.075*ss(.45,.75,nz(u,.45).b), hot=ss(wd+gP*6.,0.,c.x)*(.70+.30*sin(uTime*1.7+p.x*5.+c.y*6.)); m=mt(mix(vec3(.012,.011,.012),vec3(.060,.052,.050),z)*(.6+.8*c.y),.62); m.co=.15; m.e=vec3(1.6,.32,.04)*hot+vec3(1.3,.8,.25)*hot*hot*hot*.8+vec3(.5,.06,.01)*ss(.22,0.,c.x)*.22; return m; }
  if(b==4){ float z=nz(u*vec2(.6,1.2),1.).r, y=nz(u*vec2(1.3,2.8)+z*.4,1.).b, t=z*1.5+y*.9+nv*1.1+dot(n.xz,vec2(.7,.5)); vec3 ir=.5+.5*cos(6.2832*(t*vec3(.80,1.,1.10)+vec3(.50,.02,-.16))); ir=mix(vec3(dot(ir,vec3(.33))),ir,.72); ir*=vec3(.62,1.,1.); vec3 a=mix(vec3(.30,.40,.42),ir,.68)*(.65+.5*y); a*=1.-.55*ss(.09,.02,abs(fract(z*5.+y)-.5)); float shell=ss(.79,.77,ed)*up; m=mt(mix(vec3(.010,.012,.016),a,shell),.14); m.me=.45*shell; m.co=1.; m.e=a*shell*.10; float si=rail*up; m.a=mix(m.a,vec3(.78,.80,.82),si); m.me=mix(m.me,1.,si); return m; }
  { vec2 g=vec2(p.x*5.5+3.,p.z*5.5+9.),i=floor(g); float l=0.,s=0.; vec2 P[9]; for(int k=0;k<9;k++){vec2 c=i+vec2(k%3,k/3)-1.;P[k]=c+.18+.64*h3(vec3(c,5.)).xy;float h=h3(vec3(c,8.)).x,d=length(g-P[k])/5.5,z=.0045+.010*h*h;s=max(s,ss(z+gP,z-gP,d)*min(1.,2.*z/gP));vec2 q=abs(g-P[k])/5.5;if(h>.72)s=max(s,lineAt(min(q.x,q.y),.0011)*ss(.034,.0,max(q.x,q.y)));}
    for(int k=0;k<9;k++){if(k==4)continue;vec2 a=P[4],e=P[k]-a;float h=h3(vec3(min(i,i+vec2(k%3,k/3)-1.)+max(i,i+vec2(k%3,k/3)-1.)*17.,2.)).y;if(h>.62)continue;vec2 q=g-a;float t=clamp(dot(q,e)/dot(e,e),0.,1.);l=max(l,lineAt(length(q-e*t)/5.5,.0013)*ss(.06,.12,t)*ss(.94,.88,t));}
    float ec=max(lineAt(abs(length(u-vec2(-.35,.42))-.62),.0016),lineAt(abs(length(u-vec2(-.35,.42))-.65),.0010)), au=max(max(s,l*.8),max(ec,rail))*up; m=mt(mix(vec3(.006,.012,.050),vec3(.020,.040,.120),nz(u,.8).r),.14); m.co=1.; m.a=mix(m.a,GOLD,au); m.me=au; m.ro=mix(m.ro,.25,au); m.e=GOLD*s*up*.55*(1.-uDay*.9); return m; }
}
vec3 light(vec3 p,vec3 n,vec3 rd,Mat m,float ao,float sh){
  vec3 L=uMoon*uRot, U_=vec3(0,1,0)*uRot; float d0=dot(n,L), nl=mix(max(d0,0.)*sh,clamp((d0+.45)/1.45,0.,1.)*mix(sh,1.,.35),m.th), nv=max(dot(n,-rd),clamp(gP*25.,.05,.30)), rim=pow(1.-nv,3.), fr=pow(1.-nv,5.); /* one pixel of edge must not catch all the light */
  vec3 F0=mix(vec3(.04),m.a,m.me), amb=mix(uDeep*1.2+uGlow*.05+uMid*.22,uMid+uHor*.30,.5+.5*dot(n,U_))*ao, c=m.a*(1.-m.me)*(amb*1.15+uMoonCol*nl*1.75);
  vec3 F=F0+(max(vec3(1.-m.ro),F0)-F0)*fr, R=reflect(rd,n), En=env(R,m.ro); En=mix(En,vec3(dot(En,vec3(.3,.5,.2))),.55*m.me); float so=clamp(ao*1.25-.15,0.,1.); c+=En*F*mix(1.35,.55,m.ro)*so*mix(.35,1.,max(m.me,1.-m.ro));
  vec3 hv=normalize(L-rd); float nh=max(dot(n,hv),0.), lh=max(dot(L,hv),0.), al=max(m.ro*m.ro,.004), a2=al*al, q=nh*nh*(a2-1.)+1.; c+=uMoonCol*F0*min(a2/(q*q*max(lh*lh,.1)*(m.ro*4.+2.)),30.)*max(d0,0.)*sh*.9;
  if(m.co>0.){ float cf=(.04+.96*fr)*m.co; c=c*(1.-cf*.7)+env(R,.03)*cf*so*1.1; float b2=.0004,qq=nh*nh*(b2-1.)+1.; c+=uMoonCol*.04*m.co*min(b2/(qq*qq*max(lh*lh,.1)*2.3),160.)*max(d0,0.)*sh; }
  c+=(uMoonCol*.75+uHor*.35)*rim*(.10+.90*max(dot(rd,L),0.))*(.55*(1.-m.me)*(1.-.65*uDay)+.2)*ao; c+=m.a*m.sh*rim*(uMid+uHor*.4)*(2.4-1.6*uDay)*ao;
  c+=m.a*m.th*uMoonCol*pow(max(dot(rd,L),0.),3.)*.5*(1.-uDay*.5);
  vec3 lv=J[18]-p; float ld=length(lv); lv/=ld; float ls=uLampI*(1.+uFlare)/(1.+ld*ld*6.5), hl=max(dot(n,normalize(lv-rd)),0.); c+=uFlame*ls*(m.a*(1.-m.me)*1.9*(max(dot(n,lv),0.)*.75+.25)*ao+F0*3.2*pow(hl,mix(90.,8.,m.ro))*mix(1.6,.5,m.ro)+m.co*.35*pow(hl,140.));
  return c+m.e;
}
vec3 corner(int i){return vec3(((i+3)>>1)&1,(i>>1)&1,i&1)*2.-1.;}
vec3 seen(vec3 p,vec3 rd,float k,float quick){ // everything about one point: its small relief, its shade, its light
  float e=k<.5?.0040:clamp(gP*.75,.0009,.0035), ao=0., sh=1., st=.03; vec3 n=vec3(0.), L=uMoon*uRot, v;
  for(int i=Z;i<17;i++){ // one loop and one look at the shape: four for the way it faces, two for its hollows, the rest towards the light
    bool face=i<4, near=!face&&i<6; float r=i==4?.05:.14; if(face) v=corner(i)*e; else if(near) v=n*r; else { if(quick>.5||sh<.05) break; v=n*.012+L*st; }
    float d=map(p+v).x; if(face) n+=v*d; else if(near) ao+=d/r*.5; else { sh=min(sh,.5+d*9./st*.5); st+=clamp(d,.025,.16); }
    if(i==3){ n=normalize(n);
      if(k>10.&&k<19.&&gP<.012){ float g=max(gP,.0009); vec3 b=vec3(0.); for(int j=Z;j<4;j++){ vec3 w=corner(j); b+=w*fine(p+w*g,k); } b/=4.*g; n=normalize(n+(b-n*dot(b,n))*ss(.012,.004,gP)); }
      if(dot(n,rd)>0.) n=normalize(n-rd*dot(n,rd)*1.02); } }
  ao=clamp(.35+.65*ao,0.,1.); sh=ss(.35,1.,clamp(sh,0.,1.));
  Mat m;
  if(k<.5) m=deckOf(p,n,rd);
  else if(k<3.5){ float nv=max(dot(n,-rd),0.),yl=p.y-J[18].y+.02; vec2 q=vec2(length((p-J[18]).xz)*1.2,yl); vec3 hot=mix(uFlame,vec3(1.),.55); return (uFlame*.95+hot*pow(nv,3.)*.95+hot*exp(-dot(q,q)*120.))*(.55+1.25*uLampI+uFlare*1.5); }
  else if(k<4.5){ scarf(p); vec2 g=gS; m=cloth(uCloth*(.80+.34*nz(vec2(g.x*.42,g.y*.06),2.2).r),.35); m.a*=1.-.24*pow(abs(sin(g.y*26.)),2.)*ss(.004,.0012,gP)*(.6+.4*sin(g.x*330.)); float bd=max(lineAt(abs(g.x-1.60)*.4,.016),lineAt(abs(g.x-1.74)*.4,.008)); m.a=mix(m.a,m.a*.25+vec3(.42,.40,.35),bd); m.th=.5; m.e=uCloth*.16*(1.-uDay); }
  else if(k<7.5) m=worn(BRASS*vec3(.95,.92,.9),.24,p-J[18],vec3(.060,.045,.025),.5);
  else if(k<8.5){ m=mt(mix(vec3(.050,.024,.011),vec3(.17,.085,.038),nz(vec2(atan(p.x-J[20].x,p.z-J[20].z),p.y*.3),.9).b),.35); m.co=.5; }
  else m=stuff(k,p,n);
  return light(p,n,rd,m,ao,sh);
}
void main(){
  Z=min(int(uTime),0); frames(); vec3 ro=(uCam-uPos)*uRot/uScale, wd=normalize(vW-uCam), rd=wd*uRot;
  float bs=uBox/uScale; vec3 wo=(uCam-uPos)/uScale, wi=1./wd, t0=(-bs-wo)*wi,t1=(bs-wo)*wi,tn=min(t0,t1),tx=max(t0,t1);
  float t=max(max(max(tn.x,tn.y),tn.z),.02), tm=min(min(tx.x,tx.y),tx.z), cov=0.,best=1e9,tb=t,eps=.0015,mat=0.; vec2 h=vec2(1.);
  for(int i=0;i<104;i++){ h=map(ro+rd*t); float px=t*uPix, k=h.x/px; eps=clamp(px*.3,.0004,.0015); if(k<best){best=k;tb=t;mat=h.y;} if(h.x<eps||t>tm) break; t+=h.x*.92; }
  if(h.x<eps*2.7){cov=1.;tb=t;} else cov=clamp(1.-best,0.,1.);
  if(cov<.02) discard;
  gP=tb*uPix; vec3 p=ro+rd*tb, c, q=p, r2=rd; h.y=mat; float quick=0.;
#ifdef BELL
  bool jelly=h.y>19.5, void_=false; vec3 n=vec3(0.),g; float nv,bk=9.; // clear jelly: what is behind it, bent a little, under the light it carries
  if(jelly){
    float e=clamp(gP,.0012,.0035); for(int i=Z;i<4;i++){ vec3 v=corner(i); n+=v*bell(p+v*e); } n=normalize(n); if(dot(n,rd)>0.) n=-n;
    r2=normalize(rd-n*.16); g=bellGlow(p); nv=max(dot(n,-rd),0.); quick=1.; float u=.02; gBell=false; vec2 k=vec2(9.,0.); for(int i=0;i<44;i++){ q=p+r2*u; k=map(q); if(k.x<.002||u>1.5) break; u+=k.x*.95; }
    void_=k.x>=.004; h.y=k.y; { gBell=true; float s=.05; for(int i=0;i<16;i++){ float d=bell(p+r2*s); if(d<.003&&s>.06){bk=s;break;} s+=max(d,.012); if(s>.6) break; } if(bk>u) bk=9.; gBell=false; }
  }
#endif
  c=seen(q,r2,h.y,quick);
#ifdef BELL
  if(jelly){ if(void_) c=env(r2,.12)*mix(1.,.82,uDay); vec3 in_=c; if(bk<8.) in_=in_*.92+bellGlow(p+r2*bk)*.45;
    float fr=.03+.97*pow(1.-nv,4.); vec3 L=uMoon*uRot, hv=normalize(L-rd), tint=mix(vec3(.80,.93,1.),vec3(.62,.80,.98),1.-nv); c=in_*tint*(1.-fr*.8)+env(reflect(rd,n),.04)*fr*.9+g*(.55+.75*(1.-nv))*(1.-.35*uDay)+(CY*.10+VI*.10)*pow(1.-nv,2.)+uMoonCol*(pow(max(dot(n,hv),0.),420.)*3.+pow(max(dot(rd,L),0.),4.)*.10)+uFlame*uLampI*.10*pow(max(dot(n,normalize(normalize(J[18]-p)-rd)),0.),160.)*6.;
  }
#endif
  vec4 cp=uVP*vec4(uCam+wd*tb*uScale,1.); gl_FragDepth=clamp(cp.z/cp.w*.5+.5,0.,1.);
  o=vec4(veiled(c,tb*uScale),cov);
}`;
  root.TL.riderFS = i => HEAD + COMMON + BODY[i].match(/#define NECK [\d.]+/)[0] + TOOLS + BODY[i].replace(/#define NECK [\d.]+/, '') + LIGHT;
})(window);
