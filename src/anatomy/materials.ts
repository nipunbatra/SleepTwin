import * as THREE from 'three';
import { DEFORM_GLSL, KIND } from './deform.glsl';
import { NZ } from './airwayGeometry';
import { SCALP_GLSL } from './hair';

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
export const TEX: Record<string, number> = { plain: 0, bone: 1, muscle: 2, mucosa: 3, lung: 4, skin: 5, cloth: 6, cartilage: 7, brain: 8, nerve: 9, vessel: 10, shirt: 11, linen: 12, rib: 13, wood: 14, plaster: 15, floor: 16, lamp: 17, pane: 18 };
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace(/shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( 0, 5[\s\S]*?\) \* 0\.2;/, 'shadow=0.; for(int i=0;i<14;i++) shadow+=texture(shadowMap,vec3(shadowCoord.xy+vogelDiskSample(i,14,phi)*radius,shadowCoord.z)); shadow/=14.;');
const NOISE = /* glsl */`
float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vn(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ return .5*vn(p)+.28*vn(p*2.1+7.)+.15*vn(p*4.3+3.)+.07*vn(p*8.7+1.); }
${SCALP_GLSL}
float cell(vec3 p){ vec3 i=floor(p),f=fract(p); float a=8.,b=8.; for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){ vec3 g=vec3(x,y,z); vec3 o=vec3(h31(i+g),h31(i+g+17.),h31(i+g+43.)); vec3 r=g+o-f; float d=dot(r,r); if(d<a){b=a;a=d;} else if(d<b) b=d; } return sqrt(b)-sqrt(a); }
`;
const VERT_HEAD = `${DEFORM_GLSL}\nvarying vec3 vP; varying float vAo; varying vec4 vA; varying vec2 vW; attribute vec4 aAo; uniform float uFlat;\n`;
const FRAG_HEAD = `uniform int uTex; uniform vec4 uNerve; uniform float uSel; uniform float uTime; uniform float uDark; uniform float uBelt; varying vec3 vP; varying float vAo; varying vec4 vA; varying vec2 vW; float gR=0.; float gAo=1.; vec3 gSmooth;\n${NOISE}
/** Fades a repeating pattern out before it becomes finer than the pixels. */
float keep(vec2 q){ vec2 f=fwidth(q); return smoothstep(.55,.18,max(f.x,f.y)); }`;

const SKIN_LIGHT = THREE.ShaderChunk.lights_physical_pars_fragment.replace('reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );', /* glsl */`
	vec3 nl=mix(vec3(dot(geometryNormal,directLight.direction)),vec3(dot(gSmooth,directLight.direction)),vec3(.92,.62,.45)), wr=vec3(.36,.13,.08);
	reflectedLight.directDiffuse += pow(saturate((nl+wr)/(1.+wr)),vec3(1.35,1.12,1.06))*directLight.color*diffuseBRDF*(1.0-F);`);
/** Depth pass for shadows: the same deformation as the visible surface. */
export function depthMaterial(kind: string): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), local = { uKind: { value: KIND[kind] ?? 0 } }; m.clippingPlanes = [clipA, clipB]; m.clipShadows = true;
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U, local); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + DEFORM_GLSL).replace('#include <begin_vertex>', 'vec3 transformed=dfm(position);'); }; m.customProgramCacheKey = () => 'depth-v1'; return m;
}
export interface TissueOpts { color: number; tex: keyof typeof TEX | string; kind: string; rough?: number; opacity?: number; clear?: number; side?: THREE.Side; sheen?: number; sheenColor?: number }
export function tissueMaterial(o: TissueOpts): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    color: o.color, roughness: o.rough ?? 0.62, metalness: 0, clearcoat: o.clear ?? 0, clearcoatRoughness: 0.32,
    side: o.side ?? THREE.FrontSide, transparent: (o.opacity ?? 1) < 1, opacity: o.opacity ?? 1,
  });
  if (o.sheen) { m.sheen = o.sheen; m.sheenRoughness = 0.7; m.sheenColor = new THREE.Color(o.sheenColor ?? 0xffffff); }
  m.clippingPlanes = [clipA, clipB]; m.depthWrite = !m.transparent;
  const local = { uKind: { value: KIND[o.kind] ?? 0 }, uTex: { value: TEX[o.tex] ?? 0 }, uSel: { value: 0 }, uFlat: { value: 0 } };
  m.userData.u = local;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, local);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_HEAD)
      .replace('#include <beginnormal_vertex>', /* glsl */`
        vP=position; vAo=aAo.x; vA=aAo; vW=uv; vec3 dp=dfm(position); vec3 nn=normal;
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
        else if(uTex==3){ // wet mucosa: soft folds, a branching net of fine vessels, a thin film of mucus
          vec3 w=vP+.0016*(vec3(fbm(vP*210.),fbm(vP*210.+9.),fbm(vP*210.+21.))-.5); float n=fbm(vP*300.), near=smoothstep(.00042,.00008,length(fwidth(vP)));
          float v1=1.-abs(2.*fbm(w*230.+3.)-1.), v2=1.-abs(2.*fbm(w*620.+11.)-1.), big=smoothstep(.955,.997,v1), small=smoothstep(.955,.995,v2)*near*smoothstep(.45,.6,fbm(vP*150.+5.));
          c0*=.86+.28*n; c0=mix(c0,c0*vec3(1.12,1.04,1.0),smoothstep(.45,.75,fbm(vP*130.))*.5); c0=mix(c0,c0*vec3(.74,.34,.36),big*.20*near); c0=mix(c0,c0*vec3(.80,.40,.42),small*.16);
          H=n*.00030+fbm(vP*1100.)*.00012*near; }
        else if(uTex==4){ float k=cell(vP*74.+vn(vP*60.)*.6); c0*=.86+.22*fbm(vP*90.); c0=mix(c0*vec3(.84,.76,.78),c0,smoothstep(.01,.12,k)); c0=mix(c0,c0*vec3(.55,.52,.58),smoothstep(.70,.86,vn(vP*230.))*.35); H=smoothstep(0.,.22,k)*.0011; }
        else if(uTex==5){
          float ax=abs(vP.x), front=smoothstep(-.045,-.075,vP.y), n=fbm(vP*55.), m=fbm(vP*240.), thin=1.-vA.y;
          c0*=mix(vec3(.93,.87,.84),vec3(1.05,1.05,1.03),n)*(.93+.14*m);                                                   // uneven blood supply and pigment
          float cheek=exp(-(pow((ax-.038)/.019,2.)+pow((vP.z-1.558)/.017,2.)))*front, nose=exp(-(pow(vP.x/.017,2.)+pow((vP.z-1.561)/.012,2.)))*smoothstep(-.092,-.110,vP.y), chin=exp(-(pow(vP.x/.016,2.)+pow((vP.z-1.508)/.010,2.)))*front;
          c0*=mix(vec3(1.),vec3(1.04,.80,.75),clamp(.55*cheek+.62*nose+.30*chin,0.,1.)*(.6+.6*n)); c0*=mix(vec3(1.),vec3(1.02,.99,.90),smoothstep(1.603,1.622,vP.z)*front*.6);
          c0*=mix(vec3(1.),vec3(1.10,.70,.62),smoothstep(.35,.95,thin)*.62);                                                // thin tissue of ears and nostrils
          // beard area: shaved, slightly grey, with stubble
          float by=vP.y+.028+.9*max(0.,1.505-vP.z), beard=smoothstep(.0,-.022,by)*smoothstep(1.470,1.492,vP.z)*(1.-smoothstep(1.5425+.55*max(0.,ax-.020)*0.,1.5465,vP.z-.35*max(0.,ax-.034)))*(1.-smoothstep(.052,.070,ax)*smoothstep(1.52,1.54,vP.z));
          vec3 lipq=vec3(vP.x/.0235,(vP.z-1.5298)/.0088,0.); float lipM=smoothstep(1.06,.72,length(lipq.xy*vec2(1.,1.+.35*smoothstep(.2,1.,abs(lipq.x)))))*smoothstep(-.084,-.090,vP.y); beard*=1.-lipM;
          float st=smoothstep(.60,.80,vn(vP*2900.))*smoothstep(.0012,.0003,length(fwidth(vP))); c0*=mix(vec3(1.),vec3(.80,.83,.87),beard*.55); c0=mix(c0,vec3(.10,.085,.08),beard*st*.55);
          // lips
          float lv=vn(vec3(vP.x*1500.,vP.z*160.,3.)); c0=mix(c0,vec3(.600,.300,.270)*(.86+.24*lv),lipM*.72); H+=lipM*lv*.00012;
          float slz=1.5281+.0010*pow(ax/.022,2.), sl=exp(-pow((vP.z-slz)/.00075,2.))*smoothstep(.0245,.0205,ax)*smoothstep(-.084,-.09,vP.y); c0=mix(c0,vec3(.20,.075,.065),sl*.80);
          // closed eyes: darker thin skin, lash line, fold of the upper lid
          float ex=(ax-.0315)/.0150, lz=1.5900-.0036+.0034*ex*ex, cz=1.5900+.0070-.0024*ex*ex, eye=exp(-(pow(ex*.82,4.)+pow((vP.z-1.5895)/.0078,4.)))*front; c0*=mix(vec3(1.),vec3(.90,.80,.80),eye*.75);
          float span=smoothstep(1.04,.90,abs(ex))*front; c0=mix(c0,vec3(.095,.060,.050),span*exp(-pow((vP.z-lz+.0002)/.00055,2.))*.88); c0*=1.-.30*span*exp(-pow((vP.z-cz)/.0006,2.));
          float sm=scalp(vP); c0=mix(c0,vec3(.085,.066,.056),smoothstep(.12,.95,sm+.35*(fbm(vP*420.)-.5))*.80);
          float bx=(ax-.0300)/.0172, bz=vP.z-(1.6098-.0036*bx*bx+.0018*bx); c0=mix(c0,c0*vec3(.42,.36,.33),smoothstep(1.05,.6,abs(bx))*smoothstep(.0050,.0010,abs(bz))*front*.50);
          float po=cell(vP*vec3(1150.)); H+=(-.000055*smoothstep(.30,.02,po)+.00010*fbm(vP*620.)+.00016*(n-.5)*.4)*(1.-.7*eye)*(1.-sm);
          float tz=max(nose,exp(-(pow(vP.x/.024,2.)+pow((vP.z-1.622)/.024,2.)))*front); gR=mix(.60,.41,tz)+.10*(m-.5)-.10*lipM+.12*beard-.07*eye;
        }
        else if(uTex==6){ // wool blanket, herringbone, with a white lining that shows where the edge is turned back
          vec2 q=vW*vec2(1./.0044,1./.0030); float zz=abs(fract(vW.x/.052)-.5)*2.*.052/.0030*.55, tw=.5+.5*sin((q.y+zz)*6.2832), k=keep(vec2(q.x,q.y+zz)), fz=fbm(vP*900.);
          c0*=.90+.20*fbm(vP*17.)*.5+.10*fz; c0*=1.-.17*k*(1.-tw)*smoothstep(.0,.2,1.-abs(fract(vW.x/.052*2.)-.5)*0.); H=k*tw*.00022+fz*.00025;
          float e=min(min(vW.y,1.505-vW.y),.93-abs(vW.x)); float hem=smoothstep(.0010,.0,abs(e-.022)); c0*=1.-.22*hem; H-=hem*.0004;
          if(!gl_FrontFacing){ c0=vec3(.83,.82,.79)*(.95+.08*fz); H=fz*.00012-hem*.0003; } gR=.96;
        }
        else if(uTex==12){ // cotton sheet and pillow case
          vec2 q=vW/.00062; float k=keep(q), w=(.5+.5*sin(q.x*6.2832))*(.5+.5*sin(q.y*6.2832)); c0*=.965+.05*fbm(vP*21.)-.06*k*w; float cr=1.-abs(2.*fbm(vP*vec3(17.,17.,26.)+3.)-1.), c2=1.-abs(2.*fbm(vP*vec3(41.,41.,33.)+8.)-1.); H=k*w*.00004+fbm(vP*95.)*.0006+vn(vP*vec3(38.,38.,150.))*.0005+smoothstep(.80,1.,cr)*.0014+smoothstep(.78,1.,c2)*.0004; c0*=1.-.05*smoothstep(.86,1.,cr); gR=.90;
        }
        else if(uTex==14){ // oak
          float g=vP.x*9.+fbm(vec3(vP.x*7.,vP.y*7.,vP.z*7.))*.6, bd=floor(vP.x/.11+.5); vec3 q=vec3(vP.x*60.+bd*7.,vP.y*2.2+bd*3.,vP.z*60.); float ring=.5+.5*sin((fbm(q*.10+bd)*9.+vP.x*30.)*6.2832), gr=vn(vec3(vP.x*900.,vP.y*14.,vP.z*900.)); c0*=.80+.16*ring+.16*gr+.06*sin(bd*2.3); float gp=smoothstep(.0022,.0008,abs(fract(vP.x/.11+.5)*.11-.0)); c0*=1.-.55*gp; H=gr*.00020-gp*.0012; gR=.55+.15*gr;
        }
        else if(uTex==15){ c0*=.97+.05*fbm(vP*3.1); H=fbm(vP*240.)*.0006; gR=.96; emis=uDark>.5?vec3(0.):c0*.16; }
        else if(uTex==16){ float bd=floor(vP.x/.14), off=h31(vec3(bd,3.,1.)); float pl=floor(vP.z/1.3+off*3.); float tn=h31(vec3(bd,pl,7.)); float gr=vn(vec3(vP.x*420.,1.,vP.z*9.)), rg=fbm(vec3(vP.x*34.+tn*40.,2.,vP.z*2.4)); c0*=(.76+.22*tn)*(.80+.26*rg+.12*gr); float gp=max(smoothstep(.0030,.0008,abs(fract(vP.x/.14)*.14)),smoothstep(.0030,.0008,abs(fract(vP.z/1.3+off*3.)*1.3))); c0*=1.-.6*gp; gR=.42+.2*gr; }
        else if(uTex==18){ vec3 day=mix(vec3(.80,.87,.96),vec3(1.),smoothstep(-.6,.9,vW.y)); emis=uDark>.5?vec3(.035,.05,.10):day*1.05; c0=vec3(0.); gR=.2; }
        else if(uTex==17){ emis=c0*(uDark>.5?1.5:.20); }
        else if(uTex==7){ c0*=.94+.12*fbm(vP*300.); }
        else if(uTex==8){ c0*=.86+.24*fbm(vP*180.); c0=mix(c0*vec3(.72,.50,.50),c0,smoothstep(.15,.75,ao)); H=fbm(vP*400.)*.0002; }
        else if(uTex==9){ float w=fract(vP.z*9.+uNerve.y*1.1); float p=smoothstep(.0,.10,w)*(1.-smoothstep(.10,.45,w)); emis=c0*(.25*uNerve.x+1.5*p*uNerve.x); }
        else if(uTex==11||uTex==13){ // knitted cotton; 13 is the ribbed collar
          float fb=vn(vec3(vP.x*2600.,vP.y*2600.,vP.z*520.)), fl=fbm(vP*46.); c0*=mix(vec3(.84,.86,.90),vec3(1.14,1.13,1.11),smoothstep(.25,.8,fb))*(.95+.10*fl);
          if(uTex==11){ vec2 q=vW/vec2(.00125,.00095); float v=abs(fract(q.x)-.5)*2., k=keep(vec2(q.x*2.,q.y+v)), w=.5+.5*sin((q.y+v*.55)*6.2832); w*=smoothstep(1.,.65,v); c0*=1.-.20*k*(1.-w); H=k*w*.00013+fb*.00008+fbm(vP*130.)*.00022; }
          else { float q=vW.x/.0030, k=keep(vec2(q)), w=.5+.5*sin(q*6.2832); c0*=(1.-.24*k*(1.-w))*(1.-.25*smoothstep(.94,1.,vW.y)); H=k*w*.00055+fb*.00006; } gR=.93;
          if(uBelt>.5){ float b1=smoothstep(.0175,.0165,abs(vP.z-1.292))*step(abs(vP.x),.175), b2=smoothstep(.0175,.0165,abs(vP.z-1.092)); float b=0.; if(uBelt<1.5) b=b1; else if(uBelt<2.5) b=b2; else b=max(b1,b2); float zig=.5+.5*sin(atan(vP.x,vP.y)*70.)*sin(vP.z*900.); c0=mix(c0,mix(vec3(.10,.11,.13),vec3(.16,.40,.78),step(.86,zig)),b); H+=b*.0012; }
        }
        else if(uTex==10){ c0*=.9+.16*fbm(vP*240.); }
        bool room=uTex==5||uTex==6||uTex>10; gAo=room?ao:1.;
        if(room){ float q=mix(1.,smoothstep(.0,.85,ao),.42); c0*=uTex==5?pow(vec3(q),vec3(.55,.95,1.05)):vec3(q); }
        else c0*=mix(uTex==1||uTex==7?vec3(.42):vec3(.46,.30,.30),vec3(1.),smoothstep(.0,.92,ao));
        c0=mix(c0,vec3(.98,.62,.16),clamp(uSel,0.,1.)*.45);
        diffuseColor.rgb=c0;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif(gR>0.) roughnessFactor=gR;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=uTex==5?pow(vec3(gAo),vec3(.75,1.05,1.12)):vec3(gAo); reflectedLight.indirectSpecular*=gAo*gAo;')
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
        gSmooth=normal; if(uTex>0){ vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition); float hx=dFdx(H),hy=dFdy(H); vec3 r1=cross(py,normal),r2=cross(normal,px); float dt=dot(px,r1); vec3 g=sign(dt)*(hx*r1+hy*r2); float fd=length(px)+length(py); normal=normalize(abs(dt)*normal-g*smoothstep(.0016,.0002,fd)); }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=emis;')
      .replace('#include <opaque_fragment>', /* glsl */`
        #ifdef USE_TRANSMISSION
        #endif
        if(opacity<.99){ float fr=pow(1.-abs(dot(normalize(normal),normalize(vViewPosition))),2.2); diffuseColor.a=mix(opacity,min(1.,opacity*1.6+.32),fr); }
        #include <opaque_fragment>`);
  };
  if (o.tex === 'skin') { // light enters skin and leaves nearby: red travels furthest, so shadow edges turn warm and pores soften
    const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_pars_fragment>', SKIN_LIGHT); };
  }
  m.customProgramCacheKey = () => 'tissue-v2' + (o.tex === 'skin' ? 's' : '');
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
      .replace('#include <begin_vertex>', 'vP=position; vAo=aAo.x; vA=aAo; vW=uv; vec3 transformed=dfm(position); transformed.x=position.x+.0025;');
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
