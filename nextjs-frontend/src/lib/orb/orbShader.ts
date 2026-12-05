// Extracted verbatim from the approved visual reference (orb-glass-fixed.html).
// Do not edit the GLSL: it is the visual source of truth for the orb.

export const ORB_VERTEX_SHADER ='attribute vec2 a;varying vec2 v;void main(){v=a;gl_Position=vec4(a,0.,1.);}';
export const ORB_FRAGMENT_SHADER = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v;
uniform vec2 uRes,uPtr,uWa,uWb,uDragV,uTJ;
uniform vec4 uTouch,uDrag;
uniform float uTwist,uT,uSpin,uSpinX,uLvl,uBass,uMid,uHigh,uEn,uThink,uSearch,uVoice,uType,uListen,uDark,uDet;
uniform vec3 uC0,uC1,uC2,uAcc,uOrbit,uMarker,uCycle;
float sq(float x){return x*x;}
float h(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(h(i),h(i+vec3(1.,0.,0.)),f.x),mix(h(i+vec3(0.,1.,0.)),h(i+vec3(1.,1.,0.)),f.x),f.y),
  mix(mix(h(i+vec3(0.,0.,1.)),h(i+vec3(1.,0.,1.)),f.x),mix(h(i+vec3(0.,1.,1.)),h(i+vec3(1.,1.,1.)),f.x),f.y),f.z);}
vec3 rotY(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z);}
vec3 rotX(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(p.x,c*p.y-s*p.z,s*p.y+c*p.z);}
float veil(vec3 p,float t){
 vec3 curl=vec3(
  sin(p.y*1.55+t*.33)-cos(p.z*1.18-t*.21),
  sin(p.z*1.42-t*.27)-cos(p.x*1.24+t*.19),
  sin(p.x*1.36+t*.24)-cos(p.y*1.31-t*.17)
 )*.19;
 p+=curl+.32*sin(p.yzx*1.55+t*.62);
 float a=dot(sin(p*1.18+t*.31),cos(p.zxy*1.18-t*.19));
 vec3 q=p*2.15+vec3(t*.18,-t*.14,t*.06);
 vec3 q2=p*3.85+vec3(-t*.11,t*.16,-t*.08);
 float b=dot(sin(q),cos(q.zxy));
 float c=dot(sin(q2),cos(q2.zxy));
 return a+.39*b+.12*c;}
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
float shock(vec2 w,float r,float R){
 if(w.x>=1.)return 0.;
 float a=w.x;float rr=w.y>0.?R*(.9+a*1.1):R*(1.9-a*1.2);
 float o=w.y>0.?(1.-a):sin(a*3.14159);
 return exp(-sq((r-rr)*22.))*o;}
void main(){
 vec2 p=v*vec2(uRes.x/uRes.y,1.)-vec2(sin(uT*.5),cos(uT*.43))*.008;
 float R=.44;
 float lv=uVoice*uLvl;
 float audioDrive=clamp(lv*.72+uBass*.34+uMid*.38+uHigh*.20,0.,1.);
 /* A short, local elastic impulse. It is dormant except just after a real tap. */
 float tapAge=max(uT-uTouch.z,0.);
 float tapActive=(1.-smoothstep(1.05,1.35,tapAge))*uTouch.w;
 float tapBounce=sin(tapAge*19.)*exp(-tapAge*5.)*tapActive*.0045;
 /* jelly: a restrained voice response; typing is handled as a separate slow silhouette flex. */
 float jel=audioDrive*.03*sin(uT*5.2);
 vec2 ps=vec2(p.x/(1.+jel),p.y*(1.+jel));
 /* typing: soft keycap-like presses, volume-preserving squash on two axes (springs integrated in JS) */
 ps=vec2(ps.x/(1.+.55*uTJ.x),ps.y/(1.-uTJ.x));
 vec2 axK=vec2(.819,.574);
 float paK=dot(ps,axK);vec2 pqK=ps-paK*axK;
 ps=axK*(paK/(1.-uTJ.y))+pqK/(1.+.55*uTJ.y);
 /* click: the body gives under the press, rebounds, and settles like jelly */
 float tj=tapActive*exp(-tapAge*4.2)*sin(tapAge*15.)*.03;
 vec2 tdir=length(uTouch.xy)>.06?normalize(uTouch.xy):vec2(0.,1.);
 float paT=dot(ps,tdir);vec2 pqT=ps-paT*tdir;
 ps=tdir*(paT/(1.-tj))+pqT/(1.+.55*tj);
 float r=length(ps),ang=atan(ps.y,ps.x);
 /* liquid silhouette: low harmonics, primarily driven by the voice and idle motion. */
 float amp=.032+.045*audioDrive+.014*uType+.012*uListen+.012*uEn+.010*uThink+.008*uBass+.004*uMid;
 float liq=(n3(vec3(cos(ang)*1.2,sin(ang)*1.2,uT*.35))-.5)*1.5+.55*sin(ang*2.+uT*.9)+.4*sin(ang*3.-uT*1.3+1.7)+.3*sin(ang*4.+uT*1.9+.6)+.2*sin(ang*5.-uT*2.4)*(audioDrive*2.2+.3);
 liq+=.14*uBass*sin(ang*3.+uT*1.7)+.085*uMid*sin(ang*5.2-uT*2.15)+.045*uHigh*sin(ang*7.-uT*3.1);
 /* A permanent slow idle loop keeps the orb alive between interactions.
    Typing and listening ride on top of it; neither resets its phase. */
 float idleSway=.0032*sin(uT*.72)+.0019*sin(uT*.43+1.1);
 liq+=.18*uType*sin(ang*2.+uT*.78)+.09*uType*sin(ang*3.-uT*.52);
 liq+=.17*uListen*sin(ang*3.-uT*1.12)+.08*uListen*sin(ang*5.+uT*.73);
 /* Continuous breathing at rest, with a slow envelope while typing or listening. */
 float breath=idleSway+.0030*uType*sin(uT*1.18+.4)+.0038*uListen*sin(uT*1.03+.7)+.0023*audioDrive*sin(uT*2.05+.4);
 float gazeFlex=0.;
 if(dot(uPtr,uPtr)>.0005){
  float gazeFocus=exp(-sq(length(ps-uPtr*.20)/.30))*clamp(length(uPtr),0.,1.);
  gazeFlex=.0022*gazeFocus*sin(uT*2.05-uPtr.x*1.7);
 }
 /* The silhouette itself yields slightly under a held drag, then springs back. */
 float dragContour=0.;
 float dragEdgeFactor=smoothstep(.70,.92,length(uDrag.xy)/R);
 if(uDrag.z>.001){
  vec2 outerDragDelta=ps-uDrag.xy;
  float outerDragDist=length(outerDragDelta);
  float outerDragCore=exp(-sq(outerDragDist/.118));
  float outerDragRim=exp(-sq((outerDragDist-.13)/.032));
  /* At the perimeter, the gel is pulled OUT toward the pointer instead of denting inward. */
  float centerPress=mix(-.018,.010,dragEdgeFactor)*outerDragCore;
  float pointerR=length(uDrag.xy);
  float pointerAngle=atan(uDrag.y,uDrag.x);
  float angleDelta=abs(mod(ang-pointerAngle+3.14159,6.28318)-3.14159);
  float edgeLobe=exp(-sq(angleDelta/.34))*exp(-sq((r-R*.99)/.09));
  float outwardPull=(.018+.22*clamp(pointerR-R*.9,0.,.12))*dragEdgeFactor*edgeLobe;
  dragContour=(centerPress+.0065*outerDragRim+outwardPull)*uDrag.z;
 }
 /* Typing creates a slow, low-amplitude elastic response in the glass silhouette. */
 float typeFlex=uType*(.009*sin(ang*2.+uT*.66)+.0045*sin(ang*3.-uT*.49)+.0024*sin(ang*5.+uT*.34));
 float listenFlex=uListen*(.008*sin(ang*3.-uT*1.08)+.0037*sin(ang*5.+uT*.76));
 float rad=R*(1.+amp*liq+breath+tapBounce)+gazeFlex+dragContour+typeFlex+listenFlex;
 float d=r/rad,aa=2./(uRes.y*rad);
 vec3 body=vec3(0.);float aBody=0.,bA=0.;
 if(d<1.+aa){
  float dd=min(d,1.);
  float baseZ=sqrt(max(1.-dd*dd,0.));
  /* Pressing the glass creates a soft dimple, then a travelling elastic ripple. */
  float tapLive=tapActive;
  float tapDist=0.,tapSlope=0.,tapHeight=0.;
  float touchRim=0.,touchCore=0.;
  vec2 tapDir=vec2(0.);
  /* Skip all touch-field math during ordinary idle frames. */
  if(tapLive>.001){
   vec2 tapDelta=ps-uTouch.xy;
   tapDist=length(tapDelta);
   tapDir=tapDelta/max(tapDist,.001);
   float tapSigma=.078+.014*smoothstep(0.,.28,tapAge);
   float tapEnvelope=exp(-sq(tapDist/tapSigma));
   float tapRingRadius=.035+tapAge*.265;
   float tapPhase=tapDist*42.-tapAge*19.;
   float tapRing=exp(-sq((tapDist-tapRingRadius)/.055));
   float att=smoothstep(0.,.09,tapAge),attW=smoothstep(0.,.05,tapAge);
   float tapDent=-.046*att*tapEnvelope*exp(-tapAge*5.1);
   float tapWave=.012*attW*tapRing*sin(tapPhase)*exp(-tapAge*2.35);
   tapHeight=tapDent+tapWave;
   float dentSlope=.092*att*tapDist/(tapSigma*tapSigma)*tapEnvelope*exp(-tapAge*5.1);
   float ringSlope=.012*attW*tapRing*exp(-tapAge*2.35)*(
       42.*cos(tapPhase)-(2.*(tapDist-tapRingRadius)/(.055*.055))*sin(tapPhase));
   tapSlope=dentSlope+ringSlope;
   touchRim=attW*exp(-sq((tapDist-(.045+tapAge*.255))/.018))*exp(-tapAge*2.25);
   touchCore=att*exp(-sq(tapDist/.052))*exp(-tapAge*5.1);
  }
  /* A held pointer gently pulls the glass like a soft gel. The wake follows
     the drag direction, while a shallow elastic dimple stays under the cursor. */
  float dragLive=uDrag.z;
  float dragHeight=0.;
  float dragSheen=0.;
  vec2 dragGrad=vec2(0.);
  if(dragLive>.001){
   vec2 dragDelta=ps-uDrag.xy;
   float dragDist=length(dragDelta);
   float dragCore=exp(-sq(dragDist/.105));
   float dragRim=exp(-sq((dragDist-.105)/.026));
   /* Center drags remain soft dents; edge drags become outward elastic bulges. */
   float dragCoreAmp=mix(-.045,.022,dragEdgeFactor);
   dragHeight=dragCoreAmp*dragCore+.0105*dragRim;
   float radialGrad=(-2.*dragCoreAmp/(.105*.105))*dragCore
      -(.021*(dragDist-.105)/(.026*.026))*dragRim/max(dragDist,.001);
   dragGrad=dragDelta*radialGrad;
   float dragSpeed=length(uDragV);
   vec2 dragDir=dragSpeed>.04?uDragV/dragSpeed:vec2(1.,0.);
   float wakeStrength=smoothstep(.025,.34,dragSpeed);
   vec2 dragSide=vec2(-dragDir.y,dragDir.x);
   float along=dot(dragDelta,dragDir);
   float across=dot(dragDelta,dragSide);
   float wake=exp(-sq((along+.078)/.145)-sq(across/.058));
   dragHeight+=.018*wake*wakeStrength;
   float wakeA=-2.*(along+.078)/(.145*.145)*wake;
   float wakeB=-2.*across/(.058*.058)*wake;
   dragGrad+=.018*wakeStrength*(wakeA*dragDir+wakeB*dragSide);
   dragSheen=wake*wakeStrength*dragLive;
   dragHeight*=dragLive;
   dragGrad*=dragLive;
  }
  vec3 N0=vec3((ps/rad)/max(d,1.),baseZ+tapHeight*tapLive+dragHeight);
  vec2 surfaceSlope=-tapDir*tapSlope*tapLive*1.55-dragGrad*1.42;
  vec3 Ntouch=normalize(vec3(N0.xy+surfaceSlope,baseZ));
  /* The surface subtly follows the user's gaze while retaining the original silhouette. */
  vec2 q0= Ntouch.xy+uPtr*.14;
  vec3 q=vec3(q0,Ntouch.z)*2.2+vec3(0.,0.,uT*.85);
  float n0=n3(q);
  vec3 gr=vec3(n3(q+vec3(.15,0.,0.))-n0,n3(q+vec3(0.,.15,0.))-n0,0.);
  vec3 N=normalize(Ntouch+gr*(.3+lv*1.0+audioDrive*.5)*baseZ);
  vec3 V=vec3(0.,0.,1.);
  vec3 rd=refract(-V,N,.76);
  float chord=max(-2.*dot(N0,rd),.05);
   /* Keep internal rotation/flow tempo independent from elapsed time and audio energy. */
   float flow=uT*.34;
  float steps=mix(10.,18.,uDet);
  float dsz=chord/steps;
  float jit=.5+(h(vec3(gl_FragCoord.xy,3.7))-.5)*.3;
  vec3 acc=vec3(0.);
  for(int i=0;i<16;i++){
   if(float(i)>=steps)break;
   vec3 P=N0+rd*((float(i)+jit)*dsz);
   float rl=length(P);
   float tw=uThink*1.6*(1.-rl)+uTwist;
   float c=cos(tw),s=sin(tw);
   vec3 Q=rotX(rotY(vec3(c*P.x-s*P.y,s*P.x+c*P.y,P.z),uSpin+uPtr.x*.42),uSpinX+uPtr.y*.32);
   float fall=smoothstep(1.02,.3,rl);
   float va=veil(Q*1.12,flow);
   float sheet=exp(-va*va*(14.5-uMid*2.0-uBass*.9));
   float vb=veil(Q*1.88+3.7,flow*1.24);
   float fine=exp(-vb*vb*(34.-uHigh*5.5-uMid*2.));
   float vc=veil(Q*2.62+vec3(1.7,-2.3,.8),flow*1.55);
   float filament=exp(-vc*vc*(58.-uHigh*9.));
   vec3 cc=mix(uC0,uC1,smoothstep(.95,.1,rl));
   float helixPhase=atan(Q.y,Q.x)*2.+Q.z*4.8+flow*.62+.28*sin(Q.z*3.1-flow);
   float helixGate=smoothstep(.045,.19,length(Q.xy))*(1.-smoothstep(.24,1.06,rl));
   float helixLine=exp(-sq(sin(helixPhase))*(104.-uMid*15.-uBass*7.))*helixGate;
   float helixGlow=exp(-sq(sin(helixPhase))*(19.-uHigh*2.5))*helixGate;
   float voiceLuma=1.+uBass*.21+uMid*.18+uHigh*.13+audioDrive*.08;
   acc+=(cc*sheet*.43+mix(uC1,vec3(1.),.3)*fine*(.13+uEn*.42+uMid*.16)
        +mix(uC0,uC1,.62)*filament*(.055+uEn*.10+uHigh*.10)
        +mix(uC0,uC1,.34)*helixLine*.13+mix(uC1,vec3(1.),.32)*helixGlow*.035)*fall*dsz*2.35*voiceLuma;
   acc+=uAcc*exp(-mod(atan(P.y,P.x)-uT*1.7,6.2832)*2.6)*sheet*uSearch*fall*dsz*1.1;
  }
  vec3 Ssp=rotX(rotY(N0,uSpin),uSpinX);
  float ftc=uT*3.;
  float cell=mix(n3(Ssp*3.2+floor(ftc)*.37),n3(Ssp*3.2+(floor(ftc)+1.)*.37),smoothstep(0.,1.,fract(ftc)));
  acc+=vec3(1.,.8,.48)*smoothstep(.74,.98,cell)*uSearch*.42;
  vec3 pc=N0+rd*clamp(-dot(N0,rd),0.,chord);
  float dc=dot(pc,pc);
  float beat=uThink*(.5+.5*sin(uT*5.))+uBass*.62+uMid*.22+uHigh*.08;
  float core=exp(-dc*(22.-uEn*8.-uBass*1.6))*(.28+uEn*.8+beat*.3);
  acc+=mix(uC1,vec3(1.,.93,.8),.5)*core+uC0*exp(-dc*3.)*.12*(.6+uEn);
  /* glass: window reflection, soft sky, rim strip, focused caustic */
  float fres=pow(1.-clamp(N.z,0.,1.),3.15);
  vec3 L1=normalize(vec3(-.5+uPtr.x*.5,.55-uPtr.y*.5,.65));
  float la=atan(L1.y,L1.x);
  float dA=abs(mod(ang-la+3.14159,6.2832)-3.14159);
  float dB=abs(mod(ang-la,6.2832)-3.14159);
  float cres=exp(-sq((dd-.8)*13.))*exp(-sq(dA*1.6))*(.70+.18*baseZ);
  float cres2=exp(-sq((dd-.87)*16.))*exp(-sq(dB*2.))*.16;
  /* Broad softbox reflection replaces the isolated pin-point glint. */
  vec2 lightAxis=normalize(L1.xy+vec2(.0001,.0001));
  vec2 softAxis=vec2(-lightAxis.y,lightAxis.x);
  vec2 softP=N0.xy-lightAxis*.52;
  float softbox=exp(-sq(dot(softP,softAxis)*1.75)-sq(dot(softP,lightAxis)*4.2))*.083;
  float sheen=exp(-sq(length(N0.xy-L1.xy*.34)*1.75))*.025;
  vec3 hl=mix(uC1,vec3(1.),.28);
  float lightBreath=.982+.018*sin(uT*1.05+uEn*1.3+audioDrive*.8);
  float audioGlaze=1.+uMid*.045+uHigh*.052*sin(uT*7.1)+audioDrive*.025;
  vec3 refl=hl*(cres+softbox+sheen+cres2)*lightBreath*audioGlaze
      +mix(uC1,uC0,.3)*(fres*.24+pow(1.-Ntouch.z,8.)*.30);
  /* A restrained moving meniscus catches the light; no ring is thrown outside the orb. */
  refl+=hl*touchRim*tapLive*.19;
  refl*=1.-touchCore*tapLive*.10;
  float cau=pow(clamp(-dot(N0.xy,L1.xy)*.9,0.,1.),2.)*smoothstep(.55,.95,dd)*(1.-smoothstep(.95,1.,dd));
  acc+=mix(uC1,vec3(1.),.3)*cau*.22;
  vec3 lt=aces(acc*.6)+refl;
  float gA=.2+.6*pow(1.-baseZ,2.2);
  aBody=clamp(gA+max(lt.r,max(lt.g,lt.b)),0.,1.);
  body=min(uC2*.22*gA+lt,vec3(aBody));
  bA=1.-smoothstep(1.-aa,1.+aa,d);
 }
 /* 3D gyroscope lines orbiting the sphere (depth-sorted, glass-dimmed behind) */
 vec3 add=vec3(0.);
 float zs=d<1.?rad*sqrt(max(1.-d*d,0.)):-9.;
 float pix=2./uRes.y;
 vec3 lc=mix(mix(uC0,uC1,.6),vec3(1.),.06*uDark)*mix(.65,1.,uDark);
 lc=mix(lc,uAcc,uSearch*.6);
 if(uDet>.5){
  for(int i=0;i<3;i++){
   float fi=float(i);
   float dir=mod(fi,2.)>.5?-1.:1.;
   /* Each orbit has its own bounded phase, advanced at a fixed angular rate. */
   float orbitPhase=fi<.5?uOrbit.x:(fi<1.5?uOrbit.y:uOrbit.z);
   float markerPhase=fi<.5?uMarker.x:(fi<1.5?uMarker.y:uMarker.z);
   float ax=.72+fi*.34;
   float ay=orbitPhase*dir+fi*2.;
   vec3 n=rotY(rotX(vec3(0.,0.,1.),ax),ay);
   float nzf=smoothstep(.1,.38,abs(n.z));
   if(nzf<.002)continue;
   vec3 X=vec3(p,-(n.x*p.x+n.y*p.y)/n.z);
   vec3 u=normalize(cross(vec3(.3,1.,.1),n));
   vec3 w=cross(n,u);
   float phi=atan(dot(X,w),dot(X,u));
   float Rr=R*(1.3+.17*fi)*(1.+.009*sin(phi*(3.+fi)+markerPhase+fi));
   float lx=length(X);
   float g=length(X.xy-X.z*n.xy/n.z)/max(lx,1e-3);
   float sd=abs(lx-Rr)/max(g,.3);
   float wpx=pix*1.25;
   float cr=exp(-sq(sd/wpx))+exp(-sq(sd/(wpx*4.5)))*.22;
   float cyc=fi<.5?uCycle.x:(fi<1.5?uCycle.y:uCycle.z);
   float sp3=fract(phi*.477465+dir*cyc); /* cycle counter wraps at an INTEGER: no jump */
   float fl=.3+.55*exp(-sp3*3.2)+.9*exp(-sq(min(sp3,1.-sp3)*16.));
   float dsh=(fi>.5&&fi<1.5)?smoothstep(.3,.6,.5+.5*sin(phi*64.+markerPhase*dir)):1.;
   float depth=clamp(X.z/Rr*.5+.5,0.,1.);
   float vis=(X.z>zs)?1.:(d<1.?.3:1.);
   add+=lc*cr*fl*dsh*(.35+.65*depth)*vis*nzf*(1.15+uEn*.5);
  }
 }
 for(int i=0;i<3;i++){float rr=fract(uT*.55+float(i)/3.);float rb=R*(1.04+rr*.6);
  add+=uAcc*exp(-sq((r-rb)*45.))*sq(1.-rr)*uSearch*.5*uDet;}
 add+=uC1*(shock(uWa,r,R)+shock(uWb,r,R))*.4;
 add+=mix(uC0,uC1,.72)*exp(-sq((d-1.035)*18.))*.045;
 add*=mix(1.35,1.,uDark);
 float aAdd=clamp(max(add.r,max(add.g,add.b)),0.,1.);
 float aB=aBody*bA;
 float a=aB+aAdd*(1.-aB);
 vec3 rgb=min(body*bA+add,vec3(a));
 rgb=max(rgb+(h(vec3(gl_FragCoord.xy,uT*60.))-.5)/255.*a,0.);
 gl_FragColor=vec4(rgb,a);
}`;
