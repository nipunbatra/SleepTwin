/**
 * One displacement field for the whole body, in atlas coordinates (m; +x left, -y anterior, +z cranial).
 * Every tissue samples the same field, so neighbouring structures move together instead of being scaled separately.
 */
import { NZ, Z0, Z1 } from './airwayGeometry';
export const KIND: Record<string, number> = {
  static: 0, tongue: 1, velum: 2, epiglottis: 3, pharynx: 4, hyoid: 5, jaw: 6, fat: 7,
  ribs: 10, lung: 11, diaphragm: 12, skin: 13, abdomen: 14, viscera: 15, heart: 16, bronchi: 17, cloth: 18, bed: 19,
};
export const DEFORM_GLSL = /* glsl */`
uniform int uKind;
uniform vec4 uAW[${NZ}];   // dAnterior, dTongue, lateral factor, area ratio
uniform vec4 uAG[${NZ}];   // anterior wall y, posterior wall y, half width
uniform vec4 uResp;        // rib cage L, abdomen L, diaphragm L, motion exaggeration
uniform vec4 uHead;        // extension, yaw, jaw opening (rad), mandibular advance (m)
uniform float uBeat;
vec4 tab(vec4 t[${NZ}], float z){ float x=clamp((z-${Z0.toFixed(4)})/${(Z1 - Z0).toFixed(4)},0.,1.)*${(NZ - 1).toFixed(1)}; int i=int(min(floor(x),${(NZ - 2).toFixed(1)})); return mix(t[i],t[i+1],x-float(i)); }
vec3 ribField(vec3 p){
  float a=uResp.x*uResp.w; float d=max(0.,.055-p.y);
  float wz=smoothstep(1.03,1.15,p.z)*(1.-.72*smoothstep(1.28,1.45,p.z));
  float low=smoothstep(1.42,1.20,p.z);
  float pump=a*.30, buck=a*.26*(.35+.65*low);
  return wz*vec3(p.x*buck*.75, -pump*.62*d, pump*.85*d+buck*.35*abs(p.x));
}
float diaAmp(){ float x=uResp.z*uResp.w*.050; return .062*tanh(x/.062); }
vec3 abdField(vec3 p){
  float g=exp(-pow((p.z-1.085)/.075,2.))*smoothstep(.05,-.06,p.y)*exp(-pow(p.x/.125,4.));
  float a=.045*tanh(uResp.y*uResp.w*.036/.045);
  return vec3(p.x*a*1.1*g*2., -a*g, 0.);
}
vec3 dfm(vec3 p){
  vec3 q=p; float dia=diaAmp();
  if(uKind>=1 && uKind<=7){
    vec4 w=tab(uAW,p.z), g=tab(uAG,p.z);
    float gap=max(g.y-g.x,1e-4), lat=1.-w.z;
    if(uKind==1){ float dy=w.y*exp(-max(0.,g.x-p.y)/.030); q.y+=dy; q.z-=dy*.10*smoothstep(-.03,-.07,p.y); q.x*=1.-.10*lat*smoothstep(-.045,-.025,p.y); }
    else if(uKind==2){ float root=smoothstep(.14,.62,((p.y+.048)*.684+(1.551-p.z)*.731)/.0424); q.y+=w.x*root; q.x*=1.-.35*lat*root; }
    else if(uKind==3){ q.y+=w.x*smoothstep(1.483,1.503,p.z); }
    else if(uKind==4){ float s=sign(p.x), ax=abs(p.x); float m=lat*g.z*exp(-max(0.,ax-g.z)/.018)*smoothstep(0.,.004,ax); q.x-=s*min(m,ax*.97); }
    else if(uKind==5){ q.y+=tab(uAW,1.503).y*.30*smoothstep(-.075,-.04,p.y); }
    else if(uKind==7 && p.y<(g.x+g.y)*.5){ q.y+=mix(w.y,w.x,.25)*exp(-max(0.,g.x-p.y)/.026)*smoothstep(1.480,1.492,p.z)*(1.-smoothstep(1.545,1.556,p.z)); }
  }
  else if(uKind==10){ q+=ribField(p); }
  else if(uKind==11){ float f=p.z<1.24? mix(.72,1.,smoothstep(1.16,1.24,p.z)) : clamp((1.43-p.z)/.19,0.,1.); q+=ribField(p)*.92; q.z-=dia*f; }
  else if(uKind==12){ float W=smoothstep(1.06,1.235,p.z); q+=ribField(p)*(1.-W*.6); q.z-=dia*W; }
  else if(uKind==13){ float arm=1.-smoothstep(.155,.20,abs(p.x)); q+=(ribField(p)*(1.-smoothstep(1.36,1.44,p.z))+abdField(p))*arm; }
  else if(uKind==14){ q+=ribField(p)*smoothstep(1.08,1.2,p.z)+abdField(p); }
  else if(uKind==15){ q.z-=dia*.92; q+=abdField(p)*.5; }
  else if(uKind==16){ float f=1.-smoothstep(1.245,1.42,p.z); q.z-=dia*(.55+.45*smoothstep(1.27,1.245,p.z))*f; vec3 c=vec3(.018,-.030,1.285); vec3 r=p-c; float in_=exp(-dot(r,r)/.0045); q-=r*.075*uBeat*in_; }
  else if(uKind==17){ q+=ribField(p)*.6*smoothstep(.02,.08,abs(p.x)); q.z-=dia*clamp((1.41-p.z)/.17,0.,1.)*.9; }
  else if(uKind==18){ vec3 b=vec3(p.x,p.y,max(p.z,1.0)); q+=abdField(b)*smoothstep(.80,1.0,p.z); }
  // jaw: opening about the temporomandibular joint and forward advancement
  float jw=0.;
  if(uKind==6) jw=1.;
  else if(uKind==1) jw=.75*smoothstep(-.022,-.05,p.y);
  else if(uKind==5) jw=.45;
  else if(uKind==13||uKind==7) jw=smoothstep(1.5295,1.5268,p.z)*smoothstep(-.005,-.055,p.y)*smoothstep(1.462,1.492,p.z);
  if(jw>0.){
    q.y-=uHead.w*jw;
    float a=uHead.z*jw; vec2 r=q.yz-vec2(-.004,1.566); float c=cos(a),s=sin(a); q.yz=vec2(-.004,1.566)+vec2(c*r.x-s*r.y,s*r.x+c*r.y);
  }
  // head posture: everything above the lower neck bends as one
  float hw=smoothstep(1.435,1.535,p.z);
  if(uKind<18 && hw>0. && (uHead.x!=0.||uHead.y!=0.)){
    float a=uHead.x*hw; vec2 r=q.yz-vec2(.012,1.475); float c=cos(a),s=sin(a); q.yz=vec2(.012,1.475)+vec2(c*r.x-s*r.y,s*r.x+c*r.y);
    a=uHead.y*hw; r=q.xy-vec2(0.,.022); c=cos(a); s=sin(a); q.xy=vec2(0.,.022)+vec2(c*r.x-s*r.y,s*r.x+c*r.y);
  }
  return q;
}
`;
