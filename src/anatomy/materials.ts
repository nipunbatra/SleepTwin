import * as THREE from 'three';
import { DEFORM_GLSL, KIND } from './deform.glsl';
import { NZ } from './airwayGeometry';

/** Uniforms shared by reference across all materials: change once per viewport, every tissue follows. */
export const U = {
  uAW: { value: Array.from({ length: NZ }, () => new THREE.Vector4(0, 0, 1, 1)) },
  uAG: { value: Array.from({ length: NZ }, () => new THREE.Vector4()) },
  uResp: { value: new THREE.Vector4(0, 0, 0, 1.5) },
  uHead: { value: new THREE.Vector4(0, 0, 0, 0) },
  uBeat: { value: 0 },
  uNerve: { value: new THREE.Vector4(0, 0, 0, 0) }, // drive, time, hypoglossal activity, vagal activity
  uTime: { value: 0 },
  uDark: { value: 0 },
  uBelt: { value: 0 }, // 1 thoracic belt, 2 abdominal belt, 3 both
};
export const clipA = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 10), clipB = new THREE.Plane(new THREE.Vector3(0, 0, -1), 10);
export const TEX: Record<string, number> = { plain: 0, bone: 1, muscle: 2, mucosa: 3, lung: 4, skin: 5, cloth: 6, cartilage: 7, brain: 8, nerve: 9, vessel: 10, shirt: 11 };
const NOISE = /* glsl */`
float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vn(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ return .5*vn(p)+.28*vn(p*2.1+7.)+.15*vn(p*4.3+3.)+.07*vn(p*8.7+1.); }
float cell(vec3 p){ vec3 i=floor(p),f=fract(p); float a=8.,b=8.; for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){ vec3 g=vec3(x,y,z); vec3 o=vec3(h31(i+g),h31(i+g+17.),h31(i+g+43.)); vec3 r=g+o-f; float d=dot(r,r); if(d<a){b=a;a=d;} else if(d<b) b=d; } return sqrt(b)-sqrt(a); }
`;
const VERT_HEAD = `${DEFORM_GLSL}\nvarying vec3 vP; varying float vAo; varying float vTrim; attribute vec4 aAo; uniform float uFlat;\n`;
const FRAG_HEAD = `uniform int uTex; uniform vec4 uNerve; uniform float uSel; uniform float uTime; uniform float uDark; uniform float uBelt; varying vec3 vP; varying float vAo; varying float vTrim;\n${NOISE}`;

export interface TissueOpts { color: number; tex: keyof typeof TEX | string; kind: string; rough?: number; opacity?: number; clear?: number; side?: THREE.Side; sheen?: number; double?: boolean }
export function tissueMaterial(o: TissueOpts): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    color: o.color, roughness: o.rough ?? 0.62, metalness: 0, clearcoat: o.clear ?? 0, clearcoatRoughness: 0.32,
    side: o.side ?? THREE.FrontSide, transparent: (o.opacity ?? 1) < 1, opacity: o.opacity ?? 1,
  });
  if (o.sheen) { m.sheen = o.sheen; m.sheenRoughness = 0.6; m.sheenColor = new THREE.Color(0xffffff); }
  m.clippingPlanes = [clipA, clipB]; m.depthWrite = !m.transparent;
  const local = { uKind: { value: KIND[o.kind] ?? 0 }, uTex: { value: TEX[o.tex] ?? 0 }, uSel: { value: 0 }, uFlat: { value: 0 } };
  m.userData.u = local;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, local);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_HEAD)
      .replace('#include <beginnormal_vertex>', /* glsl */`
        vP=position; vAo=aAo.x; vTrim=(aAo.w*255.-128.)/2500.; vec3 dp=dfm(position); vec3 nn=normal;
        { vec3 t1=normalize(abs(nn.x)<.8?cross(nn,vec3(1.,0.,0.)):cross(nn,vec3(0.,1.,0.))); vec3 t2=cross(nn,t1); float e=5e-4;
          vec3 c=cross(dfm(position+t1*e)-dp, dfm(position+t2*e)-dp); float l=length(c); if(l>1e-12) nn=c/l; if(dot(nn,normal)<-.2) nn=-nn; }
        vec3 objectNormal=nn;`)
      .replace('#include <begin_vertex>', 'vec3 transformed=dp;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_HEAD)
      .replace('#include <color_fragment>', /* glsl */`
        #ifdef USE_COLOR
        diffuseColor.rgb*=vColor.rgb;
        #endif
        float ao=vAo; vec3 c0=diffuseColor.rgb; float H=0.; vec3 emis=vec3(0.);
        if(uTex==1){ float n=fbm(vP*260.); c0*=.90+.18*n; c0=mix(c0,c0*vec3(.86,.74,.58),smoothstep(.75,.25,ao)*.55); H=fbm(vP*520.)*.00022; }
        else if(uTex==2){ float a=atan(vP.y+.03,vP.z-1.49); float s=vn(vec3(vP.x*900.,vP.y*900.,vP.z*120.))*.6+vn(vP*vec3(420.,420.,60.))*.4; c0*=.80+.36*s; c0=mix(c0,vec3(.93,.80,.74),smoothstep(.80,.96,vn(vP*vec3(700.,700.,40.)))*.35); H=s*.00035; }
        else if(uTex==3){ float n=fbm(vP*420.),v=1.-abs(2.*vn(vP*330.)-1.); c0*=.88+.24*n; c0=mix(c0,c0*vec3(.78,.42,.42),smoothstep(.90,.99,v)*.45); H=(n+.5*vn(vP*1600.))*.00030; }
        else if(uTex==4){ float k=cell(vP*74.+vn(vP*60.)*.6); c0*=.86+.22*fbm(vP*90.); c0=mix(c0*vec3(.84,.76,.78),c0,smoothstep(.01,.12,k)); c0=mix(c0,c0*vec3(.55,.52,.58),smoothstep(.70,.86,vn(vP*230.))*.35); H=smoothstep(0.,.22,k)*.0011; }
        else if(uTex==5){
          if(vP.z<1.024) discard; float n=fbm(vP*150.); c0*=.95+.10*n; float ax=abs(vP.x);
          float lip=exp(-pow((vP.z-1.5305)/.0085,2.))*exp(-pow(vP.x/.021,4.))*smoothstep(-.088,-.094,vP.y); c0=mix(c0,vec3(.70,.34,.31),lip*.42);
          float warm=exp(-(pow((ax-.036)/.017,2.)+pow((vP.z-1.560)/.016,2.)))*smoothstep(-.05,-.07,vP.y)+.8*exp(-(pow(vP.x/.016,2.)+pow((vP.z-1.561)/.013,2.)))*smoothstep(-.095,-.108,vP.y); c0=mix(c0,c0*vec3(1.04,.80,.76),warm*.55);
          float scalp=smoothstep(.0,.010,vP.z-(1.632+.25*(-.045-vP.y)*step(vP.y,-.045)-.42*max(0.,vP.y+.045)))*step(-.09,vP.y); scalp*=smoothstep(1.515,1.545,vP.z);
          float ear=smoothstep(.071,.075,ax)*smoothstep(-.016,-.008,vP.y)*(1.-smoothstep(.020,.028,vP.y))*smoothstep(1.545,1.55,vP.z)*(1.-smoothstep(1.606,1.612,vP.z)); scalp*=1.-ear;
          float hn=vn(vP*vec3(2600.,2600.,900.)); c0=mix(c0,vec3(.085,.070,.062)*(.7+.7*hn),scalp*.90*smoothstep(.0,.35,fbm(vP*900.)+.25)); H+=scalp*hn*.0006;
          float bx=(ax-.030)/.0165, bz=vP.z-(1.6105-.0036*bx*bx+.002*bx); float brow=smoothstep(1.,.75,abs(bx))*smoothstep(.0042,.0018,abs(bz))*smoothstep(-.06,-.07,vP.y); c0=mix(c0,vec3(.11,.085,.07),brow*.75*(.55+.6*vn(vP*vec3(900.,900.,2600.))));
          float ex=(ax-.0315)/.0150, ez=vP.z-(1.5858+.0030*ex*ex); float lash=smoothstep(1.,.9,abs(ex))*smoothstep(.0013,.0004,abs(ez))*smoothstep(-.06,-.07,vP.y); c0=mix(c0,vec3(.10,.07,.06),lash*.85);
          float lidc=smoothstep(1.,.8,abs(ex))*smoothstep(.0009,.0002,abs(vP.z-(1.5955-.0030*ex*ex)))*smoothstep(-.06,-.07,vP.y); c0*=1.-.28*lidc;
          float sl=smoothstep(1.52665,1.5270,vP.z)*(1.-smoothstep(1.5292,1.5296,vP.z))*smoothstep(.0225,.019,ax)*smoothstep(-.085,-.09,vP.y); c0=mix(c0,vec3(.16,.05,.05),sl*mix(.55,1.,smoothstep(0.,.04,uSel<-1.?1.:0.)));
          H+=n*.00022;
        }
        else if(uTex==6){ float w=vn(vP*vec3(2400.,900.,2400.)); c0*=.95+.05*w+.04*fbm(vP*26.); H=w*.00012; }
        else if(uTex==7){ c0*=.94+.12*fbm(vP*300.); }
        else if(uTex==8){ c0*=.86+.24*fbm(vP*180.); c0=mix(c0*vec3(.72,.50,.50),c0,smoothstep(.15,.75,ao)); H=fbm(vP*400.)*.0002; }
        else if(uTex==9){ float w=fract(vP.z*9.+uNerve.y*1.1); float p=smoothstep(.0,.10,w)*(1.-smoothstep(.10,.45,w)); emis=c0*(.25*uNerve.x+1.5*p*uNerve.x); }
        else if(uTex==11){
          float s1=vTrim, s2=1.; if(vTrim<0.||vP.z<.985) discard;
          float kn=vn(vec3(vP.x*1500.,vP.y*1500.,vP.z*600.)); c0*=.93+.08*kn+.05*fbm(vP*24.); H=kn*.00010+fbm(vP*70.)*.0006;
          float rib=smoothstep(.0155,.0145,s1)+smoothstep(.0185,.0175,s2); c0*=1.-.10*rib; H+=rib*.0003*sin(atan(vP.x,vP.y)*260.); c0*=1.-.35*(smoothstep(.0012,.0,abs(s1-.0155))+smoothstep(.0012,.0,abs(s2-.0185)));
          if(uBelt>.5){ float b1=smoothstep(.0175,.0165,abs(vP.z-1.292))*step(abs(vP.x),.175), b2=smoothstep(.0175,.0165,abs(vP.z-1.092)); float b=0.; if(uBelt<1.5) b=b1; else if(uBelt<2.5) b=b2; else b=max(b1,b2); float zig=.5+.5*sin(atan(vP.x,vP.y)*70.)*sin(vP.z*900.); c0=mix(c0,mix(vec3(.10,.11,.13),vec3(.16,.40,.78),step(.86,zig)),b); H+=b*.0012; }
        }
        else if(uTex==10){ c0*=.9+.16*fbm(vP*240.); }
        c0*=mix(uTex==1||uTex==6||uTex==7?vec3(.42):uTex==5?vec3(.62,.45,.40):vec3(.46,.30,.30),vec3(1.),smoothstep(.0,.92,ao));
        c0=mix(c0,vec3(.98,.62,.16),clamp(uSel,0.,1.)*.45);
        diffuseColor.rgb=c0;`)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
        if(uTex>0){ vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition); float hx=dFdx(H),hy=dFdy(H); vec3 r1=cross(py,normal),r2=cross(normal,px); float dt=dot(px,r1); vec3 g=sign(dt)*(hx*r1+hy*r2); float fd=length(px)+length(py); normal=normalize(abs(dt)*normal-g*smoothstep(.0016,.0002,fd)); }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=emis;')
      .replace('#include <opaque_fragment>', /* glsl */`
        #ifdef USE_TRANSMISSION
        #endif
        if(opacity<.99){ float fr=pow(1.-abs(dot(normalize(normal),normalize(vViewPosition))),2.2); diffuseColor.a=mix(opacity,min(1.,opacity*1.6+.32),fr); }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'tissue-v1';
  return m;
}
/** Flat cut-surface material: tissue-specific patterns plus a soft rim from the distance-to-edge attribute. */
export function sectionMaterial(color: number, kind: string, pattern: number): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: true });
  const local = { uKind: { value: KIND[kind] ?? 0 }, uTex: { value: pattern }, uSel: { value: 0 }, uFlat: { value: 1 } };
  m.userData.u = local;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, local);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_HEAD)
      .replace('#include <begin_vertex>', 'vP=position; vAo=aAo.x; vTrim=(aAo.w*255.-128.)/2500.; vec3 transformed=dfm(position); transformed.x=position.x+.0025;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_HEAD)
      .replace('#include <color_fragment>', /* glsl */`
        float e=vAo*6.; vec3 c0=diffuseColor.rgb; vec3 q=vec3(0.,vP.yz); // e: mm from edge, saturates at 6
        float n=fbm(q*300.);
        if(uTex==1){ float tr=cell(q*900.+vn(q*500.)*1.5); vec3 sp=c0*vec3(.95,.80,.68)*(.90+.14*smoothstep(.02,.30,tr)); c0=mix(c0,sp,smoothstep(.55,1.3,e)); }                    // bone: cortex and trabeculae
        else if(uTex==2){ vec2 d=vP.yz-vec2(-.068,1.506); float a=atan(d.y,d.x),r=length(d); float f=vn(vec3(a*70.,r*90.,1.))*.65+vn(vec3(a*190.,r*160.,4.))*.35; c0*=.80+.38*f; c0=mix(c0,vec3(.93,.74,.62),smoothstep(.72,.90,vn(vec3(a*46.,r*60.,9.)))*.38); } // fan of genioglossus
        else if(uTex==3){ float f=vn(vec3(vP.y*180.+vP.z*700.,vP.z*70.,2.)); c0*=.84+.30*f; }                                                                  // muscle, cranio-caudal
        else if(uTex==4){ float k=cell(q*210.+vec3(0.,vn(q*260.),vn(q*240.+9.))*1.1); c0*=.965+.07*n; c0=mix(c0*vec3(.985,.945,.88),c0,smoothstep(.0,.12,k)); }                                               // fat lobules
        else if(uTex==5){ float g=fbm(q*150.+4.), w=sin((g*2.2+vn(q*95.))*18.); c0*=.93+.10*w*smoothstep(1.2,3.,e); c0=mix(c0*vec3(.90,.76,.74),c0,smoothstep(.2,1.6,e)); } // brain folds
        else if(uTex==6){ c0*=.92+.16*n; c0=mix(vec3(.80,.36,.34),c0,smoothstep(.15,1.1,e)); }                                                                 // mucosa-lined tissue
        else if(uTex==7){ c0*=.95+.10*n; }
        if(uTex!=8) c0*=mix(.76,1.,smoothstep(0.,.5,e));
        if(uTex==9){ float v=1.-abs(2.*vn(vP*300.)-1.); c0*=.80+.34*fbm(vP*160.); c0=mix(c0,c0*vec3(.72,.45,.45),smoothstep(.93,.995,v)*.4); }
        c0=mix(c0,vec3(.98,.66,.20),clamp(uSel,0.,1.)*.45);
        c0=mix(c0,c0*vec3(.86,.86,.88),uDark);
        diffuseColor.rgb=c0; diffuseColor.a*=smoothstep(1.300,1.352,vP.z);`);
  };
  m.customProgramCacheKey = () => 'section-v2';
  return m;
}
