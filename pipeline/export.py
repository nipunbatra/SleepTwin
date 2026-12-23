"""Step 6. Decimate, model clothing and bedding, bake ambient occlusion, triangulate the section, write anatomy.glb and anatomy.json. Frame: metres, +x left, -y anterior, +z cranial."""
import os
WORK=os.environ.get('SLEEPTWIN_WORK','./work').rstrip('/')+'/'; VENDOR=os.environ.get('SLEEPTWIN_VENDOR','./vendor').rstrip('/')+'/'; os.makedirs(WORK,exist_ok=True)
import pickle,json,struct,numpy as np,trimesh,fast_simplification as fs,triangle as tri
from scipy.ndimage import gaussian_filter,maximum_filter
from scipy.interpolate import splprep,splev,RegularGridInterpolator
from shapely.geometry import Polygon,Point
import shapely
from embreex import rtcore_scene as rs
from embreex.mesh_construction import TriangleMesh
import sys; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
W=WORK; OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','public','models','')
raw=pickle.load(open(W+'raw.pkl','rb')); sec=pickle.load(open(W+'section.pkl','rb')); ears=pickle.load(open(W+'ears.pkl','rb'))
import faulthandler; faulthandler.enable()
rng=np.random.default_rng(1)
P=[] # parts
WAIST=1.00  # upper body only: nothing below the waist is exported or used
def join(ms):
    V=[];F=[];n=0
    for v,f in ms: V.append(np.asarray(v,np.float64));F.append(np.asarray(f)+n);n+=len(v)
    return np.vstack(V),np.vstack(F)
def deci(v,f,t):
    m=trimesh.Trimesh(v,f,process=True); m.merge_vertices()
    v,f=np.asarray(m.vertices),np.asarray(m.faces)
    if len(f)>t: v,f=fs.simplify(v.astype(np.float32),f.astype(np.int32),target_count=int(t),agg=5)
    m=trimesh.Trimesh(v,f,process=True); m.update_faces(m.nondegenerate_faces()); m.remove_unreferenced_vertices(); return np.asarray(m.vertices),np.asarray(m.faces)
def add(id,label,group,kind,names,tris,ms=None,raw_=False):
    if ms is None:
        ms=[raw[n] for n in names if n in raw]
        if not ms: print('MISSING',id,names); return
        tot=sum(len(f) for _,f in ms); ms=[deci(v,f,max(60,tris*len(f)/tot)) for v,f in ms]
    v,f=join(ms) if not raw_ else ms[0]
    P.append(dict(id=id,label=label,group=group,kind=kind,v=v,f=f))
def lr(*n): return [x+s for x in n for s in('.l','.r')]
def tube(pts,r,n=8,m=60):
    p=np.array(pts,float); t,_=splprep(p.T,s=0,k=min(3,len(p)-1)); u=np.linspace(0,1,m); c=np.array(splev(u,t)).T; d=np.gradient(c,axis=0); d/=np.linalg.norm(d,axis=1)[:,None]
    a=np.cross(d,[0,1,0.1]); a/=np.linalg.norm(a,axis=1)[:,None]; b=np.cross(d,a); th=np.arange(n)/n*2*np.pi
    v=(c[:,None]+r*(np.cos(th)[None,:,None]*a[:,None]+np.sin(th)[None,:,None]*b[:,None])).reshape(-1,3)
    f=[]
    for i in range(m-1):
        for j in range(n): A=i*n+j;B=i*n+(j+1)%n; f+= [[A,B,A+n],[B,B+n,A+n]]
    return v,np.array(f)
def scroll(pts,h,w):
    # turbinate: tapered flattened roll hanging from the lateral wall
    v,f=tube(pts,1.0,16,50); n=16; c=v.reshape(50,n,3).mean(1); q=v.reshape(50,n,3)-c[:,None]; u=np.linspace(0,1,50); t=np.sin(np.pi*np.clip(u*.94+.03,0,1))**.45
    q=q*np.stack([t*w,t*h*.5,t*h],1)[:,None]; q[...,2]*=np.where(q[...,2]<0,1.25,.8); return (c[:,None]+q).reshape(-1,3),f
# ---- bones
add('skull','Skull','skeleton','static',['Frontal bone','Occipital bone','Sphenoid bone','Ethmoid bone','Vomer']+lr('Parietal bone','Temporal bone','Zygomatic bone','Nasal bone','Lacrimal bone'),26000)
add('maxilla','Maxilla and hard palate','skeleton','static',lr('Maxilla','Palatine bone'),9000)
add('mandible','Mandible','skeleton','jaw',['Mandible'],9000)
UT=[n for n in raw if n.startswith('Upper') and any(t in n for t in('incisor','canine','molar'))]; LT=[n for n in raw if n.startswith('Lower') and any(t in n for t in('incisor','canine','molar'))]
add('teethU','Upper teeth','skeleton','static',UT,5000); add('teethL','Lower teeth','skeleton','jaw',LT,5000)
add('hyoid','Hyoid bone','skeleton','hyoid',['Hyoid bone'],1324)
add('cspine','Cervical spine','skeleton','static',['Atlas (C1)','Axis (C2)']+['Vertebra C%d'%i for i in range(3,8)],9000)
add('tspine','Thoracic spine','skeleton','static',['Vertebra T%d'%i for i in range(1,13)],14000)
add('lspine','Lumbar spine','skeleton','static',['Vertebra L%d'%i for i in range(1,5)],8000)
add('discs','Intervertebral discs','skeleton','static',[n for n in raw if n.startswith('Intervertebral')],6000)
O=['First','Second','Third','Fourth','Fifth','Sixth','Seventh','Eighth','Ninth','Tenth','Eleventh','Twelfth']
add('ribs','Ribs','thorax','ribs',[f'{o} rib.{s}' for o in O for s in'lr'],30000)
add('costal','Costal cartilages','thorax','ribs',[n for n in raw if n.startswith('Costal cartilage')],12000)
add('sternum','Sternum','thorax','ribs',['Body of sternum','Manubrium of sternum','Xiphoid process'],4000)
add('girdle','Clavicles and scapulae','thorax','ribs',lr('Clavicle','Scapula'),9000)
add('icext','External intercostal muscles','thorax','ribs',lr('External intercostal muscles'),15000)
add('icint','Internal intercostal muscles','thorax','ribs',lr('Internal intercostal muscles'),12000)
add('diaphragm','Diaphragm','thorax','diaphragm',['Diaphragm'],16000)
# ---- lungs, airway tree
for i,n in(('lungRS','Superior lobe of right lung'),('lungRM','Middle lobe of right lung'),('lungRI','Inferior lobe of right lung'),('lungLS','Superior lobe of left lung'),('lungLI','Inferior lobe of left lung')):
    add(i,n.replace('Superior','Upper').replace('Inferior','Lower'),'lungs','lung',[n],7000)
add('trachea','Trachea','lungs','bronchi',['Trachea'],4756)
add('bronchi','Bronchial tree','lungs','bronchi',[n for n in raw if 'bronch' in n and 'node' not in n],24000)
# ---- upper airway soft tissue
def smooth(n,it,t):
    m=trimesh.Trimesh(*raw[n],process=True); 
    for _ in range(it): m=m.subdivide()
    trimesh.smoothing.filter_taubin(m,iterations=12); return deci(m.vertices,m.faces,t)
add('tongue','Tongue','upper airway','tongue',None,0,[smooth('Tongue',2,8000)])
add('genioglossus','Genioglossus muscle','upper airway','tongue',lr('Genioglossus muscle','Hyoglossus muscle'),4000)
add('suprahyoid','Geniohyoid and mylohyoid','upper airway','hyoid',lr('Geniohyoid muscle','Mylohyoid muscle'),3300)
add('epiglottis','Epiglottis','larynx','epiglottis',['Epiglottis'],3376)
add('thyroidc','Thyroid cartilage','larynx','static',['Thyroid cartilage'],4488); add('cricoid','Cricoid cartilage','larynx','static',['Cricoid cartilage'],1882)
add('arytenoid','Arytenoid cartilages','larynx','static',lr('Arytenoid cartilage','Corniculate cartilage'),3000)
add('vocal','Vocal fold muscles','larynx','static',lr('External part of thyro-arytenoid muscle'),2400)
add('constrictor','Pharyngeal constrictors','upper airway','pharynx',lr('Superior pharyngeal constrictor','Middle pharyngeal constrictor','Inferior pharyngeal constrictor'),12000)
t=[smooth('Palatine tonsil'+s,2,1200) for s in('.l','.r')]
# atlas tonsils sit high and lateral; seat them in the fossa between the faucial pillars
t=[((v-v.mean(0))*[1.0,1.15,1.7]+[np.sign(v[:,0].mean())*.0150,-.0200,1.5290],f) for v,f in t]
add('tonsils','Palatine tonsils','upper airway','pharynx',None,0,t)
add('concha','Nasal conchae','upper airway','static',None,0,[(lambda m:(m.vertices+m.vertex_normals*.0011,m.faces))(trimesh.Trimesh(*raw['Inferior nasal concha bone'+s])) for s in('.l','.r')]+
    [scroll([(sx*.0078,-.077,1.5790),(sx*.0082,-.064,1.5785),(sx*.0088,-.050,1.5765),(sx*.0090,-.0385,1.5735)],.0058,.0030) for sx in(1,-1)]+
    [scroll([(sx*.0072,-.062,1.5895),(sx*.0074,-.052,1.5888),(sx*.0078,-.0425,1.5862)],.0034,.0020) for sx in(1,-1)])
add('nasalmucosa','Nasal cavity mucosa','upper airway','static',['Mucosa of nasal cavity'],6000)
add('nasalcart','Nasal cartilages','upper airway','static',['Nasal septal cartilage']+lr('Major alar cartilage','Lateral process of nasal septal cartilage'),1700)
# relaxed soft palate authored from the section profile
vt,vb=sec['vtop'],sec['vbot']
def palate(u0,u1,wf,nu=46,nv=30):
    us=np.linspace(0,1,nu); G=[]
    prof=lambda A,u: np.array([np.interp(u,np.linspace(0,1,len(A)),A[:,k]) for k in(0,1)]).T
    for side in(0,1):
        for u in us:
            for v in np.linspace(-1,1,nv):
                L=u1 if abs(v)*wf(u0)<.0036 else u1
                a=abs(v); reach=u0+(u1-u0)*u*(1-.20*np.clip((a-.15)/.35,0,1)*(1 if u1<.9 else 0))
                top,bot=prof(vt,[reach])[0],prof(vb,[reach])[0]; mid=(top+bot)/2; th=(1-a**4)**.5*(1-max(0,(u-.86)/.14)**2*.75)
                p=mid+(top-mid if side==0 else bot-mid)*th
                arch=.0035*a*a*(1-u*.4)
                G.append([v*wf(reach),p[0]-arch*.3,p[1]-arch])
    G=np.array(G); f=[]
    for s in(0,1):
        o=s*nu*nv
        for i in range(nu-1):
            for j in range(nv-1):
                A=o+i*nv+j;q=[[A,A+1,A+nv],[A+1,A+nv+1,A+nv]]; f+= q if s==0 else [x[::-1] for x in q]
    def seam(a,b):
        for k in range(len(a)-1): f.append([a[k],b[k],a[k+1]]); f.append([a[k+1],b[k],b[k+1]])
    o=nu*nv; seam([i*nv for i in range(nu)],[o+i*nv for i in range(nu)]); seam([i*nv+nv-1 for i in range(nu)][::-1],[o+i*nv+nv-1 for i in range(nu)][::-1]); seam([(nu-1)*nv+j for j in range(nv)],[o+(nu-1)*nv+j for j in range(nv)])
    m=trimesh.Trimesh(G,f,process=True); trimesh.repair.fix_normals(m); return np.asarray(m.vertices),np.asarray(m.faces)
add('velum','Soft palate','upper airway','velum',None,0,[palate(0,.80,lambda u:.0170-.0035*u)]); add('uvula','Uvula','upper airway','velum',None,0,[palate(.70,1,lambda u:.0062-.0035*max(0,(u-.72)/.28),30,14)])
# ---- neural
add('medulla','Medulla oblongata','brain','static',lr('Medulla oblongata'),5000); add('pons','Pons','brain','static',lr('Pons'),5000); add('midbrain','Midbrain','brain','static',lr('Midbrain'),4000)
add('cerebellum','Cerebellum','brain','static',[n for n in raw if any(t in n for t in('vermis','emilunar lobule','quadrangular lobule','Gracile lobule','Biventral lobule','entral lobule','Tonsil of cerebellum')) and 'artery' not in n],16000)
add('cerebrum','Cerebrum','brain','static',[n for n in raw if ('gyrus' in n or 'gyri' in n or 'Cuneus' in n or 'Precuneus' in n or 'pole.' in n or 'Superior parietal' in n or 'Insula (' in n) and 'ranch' not in n and 'rtery' not in n],24000)
add('cord','Spinal cord','brain','static',['White matter of spinal cord'],4000)
add('vagus','Vagus and glossopharyngeal nerves','nerves','static',lr('Vagus nerve (X)','Glossopharyngeal nerve (IX)'),10000)
add('hypoglossal','Hypoglossal nerve','nerves','static',lr('Hypoglossal nerve (XII)'),5000)
PH=[]
for z,y0 in((1.507,.020),(1.492,.018),(1.477,.018)):
    for s in(1,-1): PH.append(tube([(s*.012,y0+.003,z),(s*.022,y0-.004,z-.012),(s*.030,.004,1.452)],.0009,7,20))
PH.append(tube([(.030,.004,1.452),(.034,-.010,1.425),(.034,-.022,1.400),(.036,-.032,1.370),(.058,-.040,1.335),(.080,-.040,1.290),(.082,-.036,1.246)],.0011,8,70))
PH.append(tube([(-.030,.004,1.452),(-.033,-.010,1.425),(-.032,-.020,1.400),(-.033,-.024,1.360),(-.040,-.026,1.320),(-.040,-.028,1.285),(-.038,-.028,1.258)],.0011,8,70))
add('phrenic','Phrenic nerves (C3 to C5)','nerves','heart',None,0,PH)
# ---- heart
for i,n in(('ra','Right atrium'),('rv','Right ventricle'),('la','Left atrium'),('lv','Left ventricle')): add(i,n,'heart','heart',[n],7000)
add('aorta','Aorta','heart','heart',['Ascending aorta','Aortic arch','Thoracic aorta'],2000); add('vcava','Venae cavae','heart','heart',['Superior vena cava','Inferior vena cava (thoracic part)'],1700)
add('pa','Pulmonary arteries','heart','heart',['Pulmonary trunk','Bifurcation of pulmonary trunk','Left pulmonary artery','Right pulmonary artery'],4000); add('pv','Pulmonary veins','heart','heart',[n for n in raw if 'pulmonary vein' in n],3000)
# ---- abdomen
add('liver','Liver','abdomen','viscera',['Liver'],7000); add('stomach','Stomach','abdomen','viscera',['Stomach'],5000); add('oesophagus','Oesophagus','abdomen','static',['Oesophagus'],5000)
add('rectus','Rectus abdominis','abdominal wall','abdomen',lr('Rectus abdominis muscle'),9000); add('extobl','External oblique','abdominal wall','abdomen',lr('External abdominal oblique muscle'),12000); add('transversus','Transversus abdominis','abdominal wall','abdomen',lr('Transversus abdominis muscle'),10000)
for p in P:
    if p['group'] in('abdominal wall','abdomen','brain'):
        k=p['v'][p['f']][:,:,2].min(1)>WAIST-.03; mm=trimesh.Trimesh(p['v'],p['f'][k],process=False); mm.remove_unreferenced_vertices(); p['v'],p['f']=np.asarray(mm.vertices),np.asarray(mm.faces)
# ---- skin with closed lids
o=np.load(W+'outer.npz'); v,f=o['v'].copy(),o['f']
for s in(1,-1):
    c=np.array([s*.0315,-.0655,1.5905]); R=.0142
    dx=(v[:,0]-c[0])/.0185; dz=(v[:,2]-c[2]+.0005)/.0098; r=dx**2+dz**2; k=(r<1.7)&(v[:,1]<-.055)
    q=v[k]; rr=r[k]; lid=c[1]-np.sqrt(np.clip(R**2-(q[:,0]-c[0])**2*.62-(q[:,2]-c[2])**2*.9,1e-8,None))
    w=np.clip((1.7-rr)/.85,0,1); w=w*w*(3-2*w); q[:,1]=q[:,1]*(1-w)+lid*w; v[k]=q
import scipy.sparse as sp
from scipy.interpolate import RBFInterpolator
m=trimesh.Trimesh(v,f,process=False)
fz=v[f][:,:,2]; fx=abs(v[f][:,:,0])
head=fz.max(1)>1.425; WAIST=1.00  # upper body only: nothing below the waist is exported or used
body=(fz.min(1)<1.432)&(fz.min(1)>WAIST)
def sub(k): mm=trimesh.Trimesh(v,f[k],process=False); mm.remove_unreferenced_vertices(); return np.asarray(mm.vertices),np.asarray(mm.faces)
def eye_r(V,s): return ((V[...,0]-s*.0315)/.0185)**2+((V[...,2]-1.5900)/.0100)**2
c_=v[f].mean(1); eyecut=np.zeros(len(f),bool)
for s in(1,-1): eyecut|=(eye_r(c_,s)<1.05)&(c_[:,1]<-.045)
hv,hf=deci(*sub(head&~eyecut),70000); lids=[]
for s in(1,-1):
    r=eye_r(v,s); k=(r>1.02)&(r<2.6)&(v[:,1]<-.055)&(m.vertex_normals[:,1]<-.15); q=v[k][::3]
    th=np.linspace(0,2*np.pi,14)[:-1]; cx=np.r_[0,.0075*np.cos(th)]+s*.0315; cz=np.r_[0,.0042*np.sin(th)]+1.5900; cy=-.0655-np.sqrt(.0138**2-(cx-s*.0315)**2*.62-(cz-1.5905)**2*.9)
    rb=RBFInterpolator(np.r_[q[:,[0,2]],np.c_[cx,cz]]*1e3,np.r_[q[:,1],cy],kernel='thin_plate_spline',smoothing=3,neighbors=160)
    R,T=np.meshgrid(np.linspace(0,1.13,22),np.linspace(0,2*np.pi,65)[:-1],indexing='ij'); X=s*.0315+.0185*R*np.cos(T); Z=1.59+.0100*R*np.sin(T); Y=rb(np.c_[X.ravel(),Z.ravel()]*1e3)-.00015
    P_=np.c_[X.ravel(),Y,Z.ravel()]; n=64; F_=[]
    for i in range(21):
        for j in range(n): A=i*n+j;B=i*n+(j+1)%n; F_+=[[A,B,A+n],[B,B+n,A+n]]
    mm=trimesh.Trimesh(P_,F_,process=False); 
    if mm.vertex_normals[:,1].mean()>0: F_=np.array(F_)[:,::-1]
    lids.append((P_,np.array(F_)))
hm=trimesh.Trimesh(hv,hf,process=False)
add('skinHead','Skin of head and neck','skin','skin',None,0,[(hv,hf)]+lids)
# T-shirt: smoothed offset shell of the trunk. Skin it covers is deleted from the asset, not just hidden.
neck=lambda P: 1.4535+P[...,1]*.46-P[...,2]
sleeve=lambda P: P[...,2]-1.232+np.maximum(0,.196-np.abs(P[...,0]))*7
slv=np.full(len(f),1.); isarm=np.zeros(len(v),bool); covered=neck(c_)>.032  # long sleeves: everything below the collar is cloth, no skin is exported there
add('skinBody','Skin of lower neck','skin','skin',None,0,[deci(*sub(body&~covered),24000)])
ks=(fz.min(1)>.955)&(neck(c_)>-.012)&(slv>-.012); sv,sf=sub(ks); from scipy.spatial import cKDTree; tv0=v[np.unique(f[ks])]; ta0=isarm[np.unique(f[ks])]
sv,sf=deci(sv,sf,30000); ar_=ta0[cKDTree(tv0).query(sv)[1]]; trim=np.minimum(neck(sv),np.where(ar_,sv[:,2]-1.232,1.)); sm=trimesh.Trimesh(sv,sf,process=False); body_v=sv.copy(); body_n=sm.vertex_normals.copy(); orig=sv.copy(); collar=np.clip((.075-trim)/.03,0,1); sv=sv+body_n*.007
e_=np.vstack([sf[:,[0,1]],sf[:,[1,2]],sf[:,[2,0]]]); A_=sp.coo_matrix((np.ones(len(e_)*2),(np.r_[e_[:,0],e_[:,1]],np.r_[e_[:,1],e_[:,0]])),shape=(len(sv),)*2).tocsr(); A_.data[:]=1; dg_=np.asarray(A_.sum(1)).ravel()
ec=np.sort(e_,1); u_,ct=np.unique(ec,axis=0,return_counts=True); bd=np.zeros(len(sv),bool); bd[u_[ct==1].ravel()]=True
for _ in range(60): body_v=np.where(bd[:,None],body_v,.4*body_v+.6*(A_@body_v)/dg_[:,None])
for it in range(150):
    q=(A_@sv)/dg_[:,None]; sv=np.where(bd[:,None],sv,.35*sv+.65*q); d=((sv-body_v)*body_n).sum(1); sv+=body_n*np.maximum(0,.0060-d)[:,None]
# loose fit: bridge the trunk outline slice by slice and close it vertically, so the cloth hangs and shows no body contour
from scipy.spatial import ConvexHull
zs=np.arange(.95,1.46,.01); nt=72; ths=np.arange(nt)/nt*2*np.pi-np.pi; Rt=np.zeros((len(zs),nt)); tk=np.abs(v[:,0])<.172
for i,z0 in enumerate(zs):
    q=v[tk&(abs(v[:,2]-z0)<.008)][:,:2]-[0,.012]
    if len(q)<10: Rt[i]=Rt[i-1]; continue
    h=q[ConvexHull(q).vertices]; e=np.roll(h,-1,0)-h; nn_=np.c_[e[:,1],-e[:,0]]; nn_/=np.linalg.norm(nn_,axis=1)[:,None]+1e-12; dd=(nn_*h).sum(1); u=np.c_[np.cos(ths),np.sin(ths)]; c__=u@nn_.T; Rt[i]=np.where(c__>1e-6,dd/np.maximum(c__,1e-6),9).min(1)
top_=zs<1.37; Rt[~top_]=Rt[top_][-1]; Rt=maximum_filter(Rt,(13,1),mode='nearest'); Rt=gaussian_filter(np.hstack([Rt]*3),(4.5,2.2),mode='nearest')[:,nt:2*nt]
def loose(sv,k):
    p=sv[:,:2]-[0,.012]; r=np.hypot(*p.T); th_=np.arctan2(p[:,1],p[:,0]); I=RegularGridInterpolator((zs,np.r_[ths,np.pi]),np.c_[Rt,Rt[:,:1]],bounds_error=False,fill_value=None)(np.c_[np.clip(sv[:,2],zs[0],zs[-1]),th_])+.007
    w=np.clip((.168-np.abs(sv[:,0]))/.03,0,1)*np.clip((1.405-sv[:,2])/.05,0,1); w=w*w*(3-2*w); f_=1+(np.maximum(I,r)/r-1)*w*k; o_=sv.copy(); o_[:,:2]=p*f_[:,None]+[0,.012]; return o_
for it in range(26):
    sv=loose(sv,.6)
    for _ in range(5): q=(A_@sv)/dg_[:,None]; sv=np.where(bd[:,None],sv,.4*sv+.6*q)
    d=((sv-body_v)*body_n).sum(1); sv+=body_n*np.maximum(0,.0068-d)[:,None]
sm=trimesh.Trimesh(sv,sf,process=False); N=sm.vertex_normals; x,y,z=sv.T
fold=.0024*np.sin(x*46+5*np.sin(z*17)+y*22)*np.clip((1.30-z)/.12,0,1)+.0020*np.sin((np.abs(x)*60+z*85)+3*np.sin(y*40))*np.exp(-((np.abs(x)-.15)/.05)**2-((z-1.33)/.06)**2)+.0012*np.sin(z*110+x*30+4*np.sin(x*25))*np.clip((1.16-z)/.1,0,1)
sv=sv+N*(fold+.0014)[:,None]
for _ in range(6): q=(A_@sv)/dg_[:,None]; sv=np.where(bd[:,None],sv,.6*sv+.4*q)
d=((sv-orig)*body_n).sum(1); sv+=body_n*(np.maximum(0,.0052-d)*collar)[:,None]
for _ in range(2): q=(A_@sv)/dg_[:,None]; sv=np.where(bd[:,None],sv,.7*sv+.3*q)
add('shirt','Sleep shirt','clothing','skin',None,0,[(sv,sf)]); P[-1]['trim']=neck(sv)-.0135
add('ears','Auricles','skin','skin',None,0,[(lambda m:(m.vertices,m.faces))(trimesh.Trimesh(*join([(a,b) for a,b in ears.values()]),process=True).subdivide())])
# ---- bedding: drapes from height maps of the whole body (never exported below the waist as skin)
def grid(u0,u1,v0,v1,h): return np.arange(u0,u1+h/2,h),np.arange(v0,v1+h/2,h)
def gridmesh(Gx,Gy,Gz):
    n,mn=Gx.shape; V=np.stack([Gx,Gy,Gz],-1).reshape(-1,3); i=np.arange((n-1)*(mn)).reshape(n-1,mn)[:,:-1].ravel(); return V,np.vstack([np.c_[i,i+1,i+mn],np.c_[i+1,i+mn+1,i+mn]])
def heightmap(a,h,av,us,vs):
    H=np.full((len(us),len(vs)),-1.); i=np.clip(np.round((a-us[0])/(us[1]-us[0])).astype(int),0,len(us)-1); j=np.clip(np.round((av-vs[0])/(vs[1]-vs[0])).astype(int),0,len(vs)-1); np.maximum.at(H,(i,j),h); return H
fu=f[fz.min(1)>WAIST]; S=v[fu].reshape(-1,3,3); S=np.vstack([S.mean(1),S[:,0],(S[:,0]+S[:,1])/2,(S[:,1]+S[:,2])/2,(S[:,0]+S[:,2])/2])
def drape(a,h,floor,uw,top,fold=1.):
    us,vs=grid(-uw,uw,.42,top,.0105); H=heightmap(a,h,S[:,2],us,vs)
    # below the waist the drape is a generic tapering mound, not body geometry
    j0=int(np.argmin(abs(vs-(WAIST+.012)))); w0=gaussian_filter(maximum_filter(H[:,j0:j0+4].max(1),9),5)
    for j in range(j0): t_=(vs[j0]-vs[j])/(vs[j0]-vs[0]); H[:,j]=floor+np.maximum(w0-floor,0)*(1-.42*t_)

    H=maximum_filter(H,(9,5)); base=np.maximum(H,floor); D=base.copy()
    for s in(9,6,4,2.5): D=np.maximum(gaussian_filter(D,s),base*1.0+.0)
    D=gaussian_filter(D,2.2)+.009
    U,Vv=np.meshgrid(us,vs,indexing='ij'); edge=np.clip((np.abs(U)-uw+.07)/.07,0,1); 
    n=gaussian_filter(rng.normal(size=D.shape),(3,9)); n/=n.std(); n2=gaussian_filter(rng.normal(size=D.shape),(7,3)); n2/=n2.std()
    D+=fold*(.0022*n+.0014*n2)*np.clip((D-floor)/.05,.15,1); D=np.maximum(D,np.maximum(H,floor)+.004)
    hem=np.clip((Vv-(top-.02))/.02,0,1); D+= .004*np.sin(hem*np.pi)
    return U,Vv,D
FL=-.128  # mattress plane, y=+0.128 -> height -0.128
U,Vv,D=drape(S[:,0],-S[:,1],FL,.62,1.035); v_,f_=gridmesh(U,-D,Vv); add('blanketSupine','Blanket','bed','cloth',None,0,[(v_,f_[:,::-1])])
FS=-.262
U,Vv,D=drape(S[:,1],S[:,0],FS,.60,1.035); v_,f_=gridmesh(D,U,Vv); add('blanketSide','Blanket (lateral)','bed','cloth',None,0,[(v_,f_[:,::-1])])
def pillow(a,h,flr,peak,half,c0,c1,off):
    us,vs=grid(-half,half,c0,c1,.010); U,Vv=np.meshgrid(us,vs,indexing='ij'); q=((np.abs(U)/half)**5+(np.abs(Vv-(c0+c1)/2)/((c1-c0)/2))**5); T=flr+(peak-flr)*np.clip(1-q,0,1)**.42
    lo=np.full(U.shape,1.); i=np.clip(np.round((a-us[0])/.010).astype(int),0,len(us)-1); j=np.clip(np.round((S[:,2]-vs[0])/.010).astype(int),0,len(vs)-1); k=(np.abs(a)<half)&(S[:,2]>c0)&(S[:,2]<c1); np.minimum.at(lo,(i[k],j[k]),h[k])
    from scipy.ndimage import minimum_filter
    lo=minimum_filter(lo,3); T2=np.minimum(T,gaussian_filter(np.minimum(lo,.4),1.)+off); T=np.where(q<.999,gaussian_filter(T2,1.6),flr); return U,Vv,np.maximum(T,flr)
U,Vv,T=pillow(S[:,0],-S[:,1],FL-.002,-.075,.33,1.44,1.86,-.002); v_,f_=gridmesh(U,-T,Vv); add('pillowSupine','Pillow','bed','bed',None,0,[(v_,f_[:,::-1])])
U,Vv,T=pillow(S[:,1],S[:,0],FS-.002,-.045,.33,1.44,1.86,-.002); v_,f_=gridmesh(T,U,Vv); add('pillowSide','Pillow (lateral)','bed','bed',None,0,[(v_,f_[:,::-1])])
# ---- AO
occ={'skeleton':['skeleton'],'thorax':['thorax','skeleton'],'lungs':['lungs'],'upper airway':['upper airway'],'larynx':['larynx','upper airway'],'brain':['brain'],'nerves':['nerves'],'heart':['heart'],'abdomen':['abdomen'],'abdominal wall':['abdominal wall'],'skin':['skin','clothing'],'clothing':['clothing','skin'],'bed':['bed','skin']}
def ao(v,f,scene,R,n=72):
    m=trimesh.Trimesh(v,f,process=False); N=m.vertex_normals; a=np.zeros(len(v)); wt=np.zeros(len(v))
    for k in range(n):
        r=rng.normal(size=v.shape); r/=np.linalg.norm(r,axis=1)[:,None]; d=r+N*1.001; d/=np.linalg.norm(d,axis=1)[:,None]
        t=scene.run((v+N*4e-4).astype(np.float32),d.astype(np.float32),dists=np.full(len(v),R,np.float32),query='DISTANCE'); a+=np.clip(t/R,0,1)**.6
    return a/n
scenes={}
for p in P:
    if p['kind']=='fx': continue
    g=p['group']
    side='Side' if p['id'].endswith('Side') else 'Supine'
    key=g+(side if g=='bed' else '')
    if key not in scenes:
        s=rs.EmbreeScene(); vs=[q['v'][q['f']] for q in P if q['group'] in occ[g] and not(g=='bed' and q['group']=='bed' and side not in q['id'])]; TriangleMesh(s,np.vstack(vs).astype(np.float32)); scenes[key]=s
    p['ao']=ao(p['v'],p['f'],scenes[key],{'skin':.06,'clothing':.05,'bed':.12,'skeleton':.035,'upper airway':.012,'larynx':.012,'brain':.02}.get(g,.04))
# ---- section layers
defo={'fat','skin','tongue','gg','velum','epi','muscle','muscle2','bone','cart','air','oes'}
KM={'tongue':'tongue','gg':'tongue','velum':'velum','epi':'epiglottis','fat':'fat','skin':'fat'}
secl=[]
for li,l in enumerate(sec['layers']):
    V=[];F=[];E=[];n=0; h={'fat':2.0,'tongue':1.5,'gg':1.5,'velum':.9,'epi':.7,'skin':1.6}.get(l['group'],1.6)*1e-3
    clean=shapely.set_precision(l['poly'].buffer(1.5e-4).buffer(-1.5e-4).simplify(4e-5),2e-5)
    for g in getattr(clean,'geoms',[clean]):
        if g.geom_type!='Polygon' or g.area<4e-7: continue
        g=shapely.segmentize(g,h*1.2); pts=[];segs=[];hol=[];k=0
        for r in [g.exterior,*g.interiors]:
            c=np.array(r.coords)[:-1]; c=c[np.hypot(*(c-np.roll(c,1,0)).T)>1.2e-4]; m_=len(c)
            if m_<3: continue
            pts.append(c); segs+= [[k+i,k+(i+1)%m_] for i in range(m_)]; k+=m_
        for r in g.interiors: hol.append(list(Polygon(r).representative_point().coords)[0])
        d=dict(vertices=np.vstack(pts)*1e3,segments=np.array(segs)); 
        if hol: d['holes']=np.array(hol)*1e3
        z_hi=l['group'] in('fat','brain','muscle','bone')
        t=tri.triangulate(d,'pq20a%f'%((h*1e3)**2*(1.6 if z_hi else .8)))
        pv=t['vertices']/1e3; bd=shapely.boundary(g); e=shapely.distance(shapely.points(pv),bd); V.append(pv);F.append(t['triangles']+n);E.append(e);n+=len(pv)
    V=np.vstack(V);F=np.vstack(F);E=np.concatenate(E); a=V[F]; ar=(a[:,1,0]-a[:,0,0])*(a[:,2,1]-a[:,0,1])-(a[:,2,0]-a[:,0,0])*(a[:,1,1]-a[:,0,1]); F[ar<0]=F[ar<0][:,::-1]
    kind=KM.get(l['group'],'static'); 
    if l['name'] in('Mandible','Lower teeth'): kind='jaw'
    if l['name']in('Hyoid bone','Floor-of-mouth muscles'): kind='hyoid'
    if l['name']=='Oral cavity': kind='tongue'
    if l['group']=='back': kind='static'
    P.append(dict(id='sec%02d'%li,label=l['name'],group='section',kind=kind,v=np.c_[np.full(len(V),li*4e-5 if l['group']!='back' else -.0145),V],f=F,ao=np.clip(E/.006,0,1),tissue=l['group'],flat=True))
# ---- write GLB (int16 positions, int8 normals, u8 AO in COLOR_0)
bufs=[];bv=[];acc=[];meshes=[];nodes=[];off=0;meta=[]
def push(b,target):
    global off
    b=b+b'\0'*((4-len(b)%4)%4); bufs.append(b); bv.append(dict(buffer=0,byteOffset=off,byteLength=len(b),target=target)); off+=len(b); return len(bv)-1
tt=0
for p in P:
    v,f=p['v'],p['f']; 
    if p.get('flat'): N=np.tile([1.,0,0],(len(v),1))
    else: N=trimesh.Trimesh(v,f,process=False).vertex_normals
    c=(v.min(0)+v.max(0))/2; s=float((v.max(0)-v.min(0)).max()/2)+1e-9; q=np.round((v-c)/s*32767).astype('<i2')
    vb=np.zeros((len(v),4),'<i2'); vb[:,:3]=q; nb=np.zeros((len(v),4),np.int8); nb[:,:3]=np.round(N*127); cb=np.full((len(v),4),255,np.uint8); cb[:,:3]=np.round(np.clip(p['ao'],0,1)*255)[:,None]
    
    if 'trim' in p: cb[:,3]=np.clip(np.round(128+p['trim']*1e3*2.5),0,255)
    a=len(acc); x=push(vb.tobytes(),34962); bv[x]['byteStride']=8; acc.append(dict(bufferView=x,componentType=5122,normalized=True,count=len(v),type='VEC3',min=(q.min(0)/1).tolist(),max=(q.max(0)/1).tolist()))
    x=push(nb.tobytes(),34962); bv[x]['byteStride']=4; acc.append(dict(bufferView=x,componentType=5120,normalized=True,count=len(v),type='VEC3'))
    x=push(cb.tobytes(),34962); bv[x]['byteStride']=4; acc.append(dict(bufferView=x,componentType=5121,normalized=True,count=len(v),type='VEC4'))
    I=f.astype('<u2' if len(v)<65536 else '<u4'); x=push(I.tobytes(),34963); acc.append(dict(bufferView=x,componentType=5123 if len(v)<65536 else 5125,count=I.size,type='SCALAR'))
    meshes.append(dict(name=p['id'],primitives=[dict(attributes=dict(POSITION=a,NORMAL=a+1,COLOR_0=a+2),indices=a+3)])); nodes.append(dict(name=p['id'],mesh=len(meshes)-1,translation=c.tolist(),scale=[s]*3)); tt+=len(f)
    meta.append(dict(id=p['id'],label=p['label'],group=p['group'],kind=p['kind'],tissue=p.get('tissue'),tris=len(f),c=np.round(c,4).tolist()))
J=dict(asset=dict(version='2.0',generator='SleepTwin pipeline',copyright='BodyParts3D (c) The Database Center for Life Science, CC BY-SA 2.1 JP; Z-Anatomy, CC BY-SA 4.0; modified, CC BY-SA 4.0'),extensionsUsed=['KHR_mesh_quantization'],extensionsRequired=['KHR_mesh_quantization'],buffers=[dict(byteLength=off)],bufferViews=bv,accessors=acc,meshes=meshes,nodes=nodes,scenes=[dict(nodes=list(range(len(nodes))))],scene=0)
j=json.dumps(J,separators=(',',':')).encode(); j+=b' '*((4-len(j)%4)%4); B=b''.join(bufs)
open(OUT+'anatomy.glb','wb').write(struct.pack('<4sII',b'glTF',2,28+len(j)+len(B))+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(B),b'BIN\0')+B)
from section import spl
hz=[1.60,1.579,1.565,1.550,1.540,1.530,1.522,1.512,1.505,1.497,1.488,1.482,1.4775,1.4745,1.470,1.461,1.452,1.40,1.35]; hw=[.0120,.0135,.0140,.0128,.0118,.0112,.0116,.0125,.0128,.0122,.0095,.0070,.0052,.0032,.0062,.0076,.0080,.0082,.0082]
json.dump(dict(parts=meta,lumen=dict(ant=np.round(sec['ant'],5).tolist(),pos=np.round(sec['pos'],5).tolist(),hz=hz,hw=hw)),open(OUT+'anatomy.json','w'),separators=(',',':'))
print('tris',tt,'bytes',28+len(j)+len(B)); 
for g in {p['group'] for p in P}: print(g,sum(len(p['f']) for p in P if p['group']==g))
