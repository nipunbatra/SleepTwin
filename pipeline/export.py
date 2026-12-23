"""Step 9. Decimate, cut and sew the clothing, bake ambient occlusion, triangulate the section, write anatomy.glb and anatomy.json. Frame: metres, +x left, -y anterior, +z cranial."""
import os
WORK=os.environ.get('SLEEPTWIN_WORK','./work').rstrip('/')+'/'; VENDOR=os.environ.get('SLEEPTWIN_VENDOR','./vendor').rstrip('/')+'/'; os.makedirs(WORK,exist_ok=True)
import pickle,json,struct,numpy as np,trimesh,fast_simplification as fs,triangle as tri
from scipy.interpolate import splprep,splev
from shapely.geometry import Polygon,Point
import shapely
from embreex import rtcore_scene as rs
from embreex.mesh_construction import TriangleMesh
import sys; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
W=WORK; OUT=WORK  # scripts/pack-model.mjs compresses the result into public/models
raw=pickle.load(open(W+'raw.pkl','rb')); sec=pickle.load(open(W+'section.pkl','rb'))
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
add('skull','Skull','skeleton','static',['Frontal bone','Occipital bone','Sphenoid bone','Ethmoid bone','Vomer']+lr('Parietal bone','Temporal bone','Zygomatic bone','Nasal bone','Lacrimal bone'),44000)
add('maxilla','Maxilla and hard palate','skeleton','static',lr('Maxilla','Palatine bone'),14000)
add('mandible','Mandible','skeleton','jaw',['Mandible'],14000)
UT=[n for n in raw if n.startswith('Upper') and any(t in n for t in('incisor','canine','molar'))]; LT=[n for n in raw if n.startswith('Lower') and any(t in n for t in('incisor','canine','molar'))]
add('teethU','Upper teeth','skeleton','static',UT,5000); add('teethL','Lower teeth','skeleton','jaw',LT,5000)
add('hyoid','Hyoid bone','skeleton','hyoid',['Hyoid bone'],1324)
add('cspine','Cervical spine','skeleton','static',['Atlas (C1)','Axis (C2)']+['Vertebra C%d'%i for i in range(3,8)],16000)
add('tspine','Thoracic spine','skeleton','static',['Vertebra T%d'%i for i in range(1,13)],24000)
add('lspine','Lumbar spine','skeleton','static',['Vertebra L%d'%i for i in range(1,5)],8000)
add('discs','Intervertebral discs','skeleton','static',[n for n in raw if n.startswith('Intervertebral')],6000)
O=['First','Second','Third','Fourth','Fifth','Sixth','Seventh','Eighth','Ninth','Tenth','Eleventh','Twelfth']
add('ribs','Ribs','thorax','ribs',[f'{o} rib.{s}' for o in O for s in'lr'],56000)
add('costal','Costal cartilages','thorax','ribs',[n for n in raw if n.startswith('Costal cartilage')],18000)
add('sternum','Sternum','thorax','ribs',['Body of sternum','Manubrium of sternum','Xiphoid process'],4000)
add('girdle','Clavicles and scapulae','thorax','ribs',lr('Clavicle','Scapula'),9000)
add('icext','External intercostal muscles','thorax','ribs',lr('External intercostal muscles'),15000)
add('icint','Internal intercostal muscles','thorax','ribs',lr('Internal intercostal muscles'),12000)
add('diaphragm','Diaphragm','thorax','diaphragm',['Diaphragm'],24000)
# ---- lungs, airway tree
for i,n in(('lungRS','Superior lobe of right lung'),('lungRM','Middle lobe of right lung'),('lungRI','Inferior lobe of right lung'),('lungLS','Superior lobe of left lung'),('lungLI','Inferior lobe of left lung')):
    add(i,n.replace('Superior','Upper').replace('Inferior','Lower'),'lungs','lung',[n],15000)
add('trachea','Trachea','lungs','bronchi',['Trachea'],4756)
add('bronchi','Bronchial tree','lungs','bronchi',[n for n in raw if 'bronch' in n and 'node' not in n],40000)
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
add('cerebrum','Cerebrum','brain','static',[n for n in raw if ('gyrus' in n or 'gyri' in n or 'Cuneus' in n or 'Precuneus' in n or 'pole.' in n or 'Superior parietal' in n or 'Insula (' in n or 'sulc' in n or n in('Septum pellucidum','Fornix.l','Fornix.r')) and 'ranch' not in n and 'rtery' not in n],64000)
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
for i,n in(('ra','Right atrium'),('rv','Right ventricle'),('la','Left atrium'),('lv','Left ventricle')): add(i,n,'heart','heart',[n],12000)
add('aorta','Aorta','heart','heart',['Ascending aorta','Aortic arch','Thoracic aorta'],2000); add('vcava','Venae cavae','heart','heart',['Superior vena cava','Inferior vena cava (thoracic part)'],1700)
add('pa','Pulmonary arteries','heart','heart',['Pulmonary trunk','Bifurcation of pulmonary trunk','Left pulmonary artery','Right pulmonary artery'],4000); add('pv','Pulmonary veins','heart','heart',[n for n in raw if 'pulmonary vein' in n],3000)
# ---- abdomen
add('liver','Liver','abdomen','viscera',['Liver'],12000); add('stomach','Stomach','abdomen','viscera',['Stomach'],5000); add('oesophagus','Oesophagus','abdomen','static',['Oesophagus'],5000)
add('rectus','Rectus abdominis','abdominal wall','abdomen',lr('Rectus abdominis muscle'),9000); add('extobl','External oblique','abdominal wall','abdomen',lr('External abdominal oblique muscle'),12000); add('transversus','Transversus abdominis','abdominal wall','abdomen',lr('Transversus abdominis muscle'),10000)
for p in P:
    if p['group'] in('abdominal wall','abdomen','brain'):
        k=p['v'][p['f']][:,:,2].min(1)>WAIST-.03; mm=trimesh.Trimesh(p['v'],p['f'][k],process=False); mm.remove_unreferenced_vertices(); p['v'],p['f']=np.asarray(mm.vertices),np.asarray(mm.faces)
# ---- skin of head and neck. The cut follows the neckline, 3 cm under the collar; nothing further down is exported
from scipy.spatial import cKDTree
neck=lambda P: 1.4535+P[...,1]*.46-P[...,2]
NN=np.array([0,.46,-1.]); NL=np.linalg.norm(NN)
def cut(v,f,level,keep):  # keep one side of the plane neck(P)=level
    n=NN/NL*keep; m=trimesh.intersections.slice_mesh_plane(trimesh.Trimesh(v,f,process=False),n,np.array([0,0,1.4535-level])); return np.asarray(m.vertices),np.asarray(m.faces)
def attr(v,f,q,*A):  # interpolate vertex attributes of (v,f) at the closest points of q
    m=trimesh.Trimesh(v,f,process=False); c,_,t=trimesh.proximity.closest_point(m,q); w=trimesh.triangles.points_to_barycentric(m.triangles[t],c); return [np.einsum('ij,ijk->ik',w,a[m.faces[t]]) for a in A]
h=np.load(W+'head.npz'); hv,hf=cut(h['v'],h['f'],.024,-1); hm=trimesh.Trimesh(hv,hf,process=True); hm=trimesh.Trimesh(hm.vertices,hm.faces[max(trimesh.graph.connected_components(hm.face_adjacency,min_len=9),key=len)],process=False); hm.remove_unreferenced_vertices(); HN=hm.vertex_normals.copy()
dv,df=fs.simplify(np.asarray(hm.vertices,np.float32),np.asarray(hm.faces,np.int32),target_count=130000,agg=3); dv=dv.astype(float); assert neck(dv).max()<.0245
nn=HN[cKDTree(hm.vertices).query(dv,k=4)[1]].mean(1); nn/=np.linalg.norm(nn,axis=1)[:,None]
dv=dv-nn*(np.clip((neck(dv)-.001)/.012,0,1)*.0065)[:,None]  # tucked in under the collar
add('skinHead','Skin of head and neck','skin','skin',None,0,[(dv,df)]); P[-1]['n']=nn
# ---- sleep shirt from the cloth simulation, trimmed at the neckline and hem, with a sewn collar
g=np.load(W+'shirt.npz'); sh=np.load(W+'shell.npz'); sv,sf=g['v'],g['f']; x0=sh['v']; ax=np.abs(x0[:,0]); arm=(ax>.168+.0)&(x0[:,2]<1.36); s_=np.sign(x0[:,0]); cx=np.where(arm,s_*(.20+(1.36-x0[:,2])*.17),0); th=np.arctan2(x0[:,0]-cx,-(x0[:,1]-.012)); uv=np.c_[th*np.where(arm,.05,.16)+np.where(arm,s_*2,0),x0[:,2]]
def onlybig(v,f): m=trimesh.Trimesh(v,f,process=True); k=max(trimesh.graph.connected_components(m.face_adjacency,min_len=9),key=len); m=trimesh.Trimesh(m.vertices,m.faces[k],process=False); m.remove_unreferenced_vertices(); return np.asarray(m.vertices),np.asarray(m.faces)
cv,cf=cut(sv,sf,.004,1); m=trimesh.intersections.slice_mesh_plane(trimesh.Trimesh(cv,cf,process=False),[0,0,1],[0,0,.987]); cv,cf=onlybig(np.asarray(m.vertices),np.asarray(m.faces))
from scipy.spatial import cKDTree as KD
kd=KD(sv); d_,i_=kd.query(cv); cuv=uv[i_]; add('shirt','Sleep shirt','clothing','skin',None,0,[(cv,cf)]); P[-1]['uv']=cuv; P[-1]['trim']=neck(cv)
# collar: a rounded band swept along the neckline
def loop(level):
    seg=trimesh.intersections.mesh_plane(trimesh.Trimesh(sv,sf,process=False),NN/NL,[0,0,1.4535-level]); q=seg.reshape(-1,3); a_=np.arctan2(q[:,0],-(q[:,1]-.012)); o_=np.argsort(a_); a_,q=a_[o_],q[o_]; t=np.linspace(-np.pi,np.pi,361)[:-1]; out=np.stack([np.interp(t,np.r_[a_-2*np.pi,a_,a_+2*np.pi],np.r_[q[:,k]]*1. if 0 else np.tile(q[:,k],3)) for k in range(3)],1)
    from scipy.ndimage import gaussian_filter1d as gf; return gf(out,7,axis=0,mode='wrap')
A_,B_=loop(-.007),loop(.0125); tdir=np.roll(A_,-1,0)-np.roll(A_,1,0); tdir/=np.linalg.norm(tdir,axis=1)[:,None]; wdir=B_-A_; ln=np.linalg.norm(wdir,axis=1)[:,None]; wdir/=ln; ndir=np.cross(tdir,wdir); ndir*=np.sign((ndir*((A_+B_)/2-[0,.012,1.44])).sum(1))[:,None]
k_=28; ph=np.arange(k_)/k_*2*np.pi; ex=np.sign(np.cos(ph))*np.abs(np.cos(ph))**.55*.5+.5; ey=np.sign(np.sin(ph))*np.abs(np.sin(ph))**.8*.0016
V_=(A_[:,None]+wdir[:,None]*(ex[None,:,None]*ln[:,None])+ndir[:,None]*(ey[None,:,None]*1.15+.0017)); F_=[]
n_=len(A_)
for i in range(n_):
    for j in range(k_): a0,b0=i*k_+j,i*k_+(j+1)%k_; a1,b1=((i+1)%n_)*k_+j,((i+1)%n_)*k_+(j+1)%k_; F_+=[[a0,b0,a1],[b0,b1,a1]]
F_=np.array(F_); V_=V_.reshape(-1,3); mm=trimesh.Trimesh(V_,F_,process=False)
if mm.volume<0: F_=F_[:,::-1]
arc=np.r_[0,np.cumsum(np.linalg.norm(np.diff(A_,axis=0),axis=1))]; add('collar','Shirt collar','clothing','skin',None,0,[(V_,F_)]); P[-1]['uv']=np.c_[np.repeat(arc,k_),np.tile(ex,n_)]
# ---- bedding from the cloth simulation
bd=np.load(W+'bedding.npz')
for id,label in(('blanketSupine','Blanket'),('blanketSide','Blanket (lateral)'),('pillowSupine','Pillow'),('pillowSide','Pillow (lateral)')):
    v_,f_=bd[id+'_v'],bd[id+'_f']; add(id,label,'bed','cloth' if id[0]=='b' else 'bed',None,0,[(v_,f_)])
    if id[0]=='b': h_=.0105; na=len(np.arange(-.93,.93+h_/2,h_)); ns=len(v_)//na; nv_=trimesh.Trimesh(v_,f_,process=False).vertex_normals; P[-1]['v']=v_-nv_*(.0035*np.clip((np.tile(np.arange(ns)*h_,na)-1.385)/.02,0,1))[:,None]; q=np.stack(np.meshgrid(np.arange(-.93,.93+h_/2,h_),np.arange(ns)*h_,indexing='ij'),-1).reshape(-1,2)
    else:
        q=np.c_[v_[:,0] if 'Sup' in id else v_[:,1],v_[:,2]]
    P[-1]['uv']=q
# fitted sheet: rounded mattress top with shallow wrinkles; its contact shading is baked with the body and bedding on it
from scipy.ndimage import gaussian_filter
def sheet(side):
    r_=.045; hw=.70; za,zb=-.22,1.93; step=.0125; prof=lambda half: np.r_[np.linspace(0,.20,9)[:-1],.20+np.linspace(0,np.pi/2*r_,8)[:-1],np.arange(.20+np.pi/2*r_,.20+np.pi/2*r_+2*(half-r_),step)]
    def path(half):
        t=prof(half); L=2*(.20+np.pi/2*r_)+2*(half-r_); t=np.r_[t,L-t[t<.20+np.pi/2*r_][::-1]]; x=np.empty_like(t); h=np.empty_like(t)
        for i,u in enumerate(t):
            m_=u>L/2; w=L-u if m_ else u
            if w<.20: a_,b_=-half,-r_-(.20-w)
            elif w<.20+np.pi/2*r_: q=(w-.20)/r_; a_,b_=-half+r_*(1-np.cos(q)),-r_+r_*np.sin(q)
            else: a_,b_=-half+r_+(w-.20-np.pi/2*r_),0.
            x[i],h[i]=(-a_ if m_ else a_),b_
        return x,h
    ax_,ah=path(hw); bx,bh=path((zb-za)/2); A,B=np.meshgrid(ax_,bx+(za+zb)/2,indexing='ij'); H=np.minimum(ah[:,None],bh[None])
    n=gaussian_filter(rng.normal(size=H.shape),(2.2,7)); n/=n.std(); n2=gaussian_filter(rng.normal(size=H.shape),(9,2.4)); n2/=n2.std(); n3=gaussian_filter(rng.normal(size=H.shape),14); n3/=n3.std(); H=H+(-np.abs(n)*.0011-np.abs(n2)*.0009+.0022+n3*.0012)*np.clip((H+.03)/.03,0,1)-.0012
    fl=-.262 if side else -.128; Hh=H+fl; V_=np.stack([-Hh,A,B],-1) if side else np.stack([A,-Hh,B],-1); nn_,mm_=A.shape; i=np.arange((nn_-1)*mm_).reshape(nn_-1,mm_)[:,:-1].ravel(); F_=np.vstack([np.c_[i,i+1,i+mm_],np.c_[i+1,i+mm_+1,i+mm_]]); V_=V_.reshape(-1,3); up=trimesh.Trimesh(V_,F_,process=False).face_normals.mean(0)@np.array([-1,0,0] if side else [0,-1,0]); return V_,(F_ if up>0 else F_[:,::-1]),np.c_[A.ravel(),B.ravel()]
for id,sd in(('sheetSupine',False),('sheetSide',True)): v_,f_,q=sheet(sd); add(id,'Fitted sheet','bed','bed',None,0,[(v_,f_)]); P[-1]['uv']=q
# ---- AO
occ={'skeleton':['skeleton'],'thorax':['thorax','skeleton'],'lungs':['lungs'],'upper airway':['upper airway'],'larynx':['larynx','upper airway'],'brain':['brain'],'nerves':['nerves'],'heart':['heart'],'abdomen':['abdomen'],'abdominal wall':['abdominal wall'],'skin':['skin','clothing'],'clothing':['clothing','skin'],'bed':['bed','skin','clothing']}
def ao(v,f,scene,R,n=72,flip=None):
    m=trimesh.Trimesh(v,f,process=False); N=m.vertex_normals.copy()
    if flip is not None: N[flip]*=-1
    a=np.zeros(len(v)); wt=np.zeros(len(v))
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
    if g=='skin': # thickness of the tissue behind each point, for light that passes through ears and nose
        N_=p['n']; t_=np.zeros(len(N_))
        for _ in range(24): r_=rng.normal(size=N_.shape); r_/=np.linalg.norm(r_,axis=1)[:,None]; d_=-N_+.55*r_; d_/=np.linalg.norm(d_,axis=1)[:,None]; t_+=np.minimum(scenes[key].run((p['v']-N_*3e-4).astype(np.float32),d_.astype(np.float32),dists=np.full(len(N_),.03,np.float32),query='DISTANCE'),.03)
        p['th']=t_/24/.03
    if p['id']=='cerebrum':
        T_=p['v'][p['f']]; p['ao']=np.zeros(len(p['v']))
        for sg in(1,-1): sc_=rs.EmbreeScene(); TriangleMesh(sc_,T_[T_[:,:,0].mean(1)*sg>0].astype(np.float32)); k_=p['v'][:,0]*sg>=0; p['ao'][k_]=ao(p['v'],p['f'],sc_,.012)[k_]
        continue
    p['ao']=ao(p['v'],p['f'],scenes[key],{'skin':.06,'clothing':.05,'bed':.16,'skeleton':.035,'upper airway':.012,'larynx':.012,'brain':.02}.get(g,.04),flip=(p['uv'][:,1]>1.355) if p['id'].startswith('blanket') else None)
# ---- section layers
defo={'fat','skin','tongue','gg','velum','epi','muscle','muscle2','bone','cart','air','oes'}
KM={'tongue':'tongue','gg':'tongue','velum':'velum','epi':'epiglottis','fat':'fat','skin':'fat'}
secl=[]
brain_=shapely.unary_union([l['poly'] for l in sec['layers'] if l['name']=='Brain']).buffer(-.0004)  # the midline cut shows the real medial surface of the hemisphere through this opening
for li,l in enumerate(sec['layers']):
    if l['name']=='Soft tissue': l['poly']=l['poly'].difference(brain_)
    if l['name']=='Brain': l['poly']=l['poly'].buffer(.008)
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
    P.append(dict(id='sec%02d'%li,label=l['name'],group='section',kind=kind,v=np.c_[np.full(len(V),li*4e-5 if l['group'] not in('back','brain') else -.0145 if l['group']=='back' else -.0065),V],f=F,ao=np.clip(E/.006,0,1),tissue=l['group'],flat=True))
# ---- write GLB (int16 positions, int8 normals, u8 AO in COLOR_0)
bufs=[];bv=[];acc=[];meshes=[];nodes=[];off=0;meta=[]
def push(b,target):
    global off
    b=b+b'\0'*((4-len(b)%4)%4); bufs.append(b); bv.append(dict(buffer=0,byteOffset=off,byteLength=len(b),target=target)); off+=len(b); return len(bv)-1
tt=0
for p in P:
    v,f=p['v'],p['f']; 
    if p.get('flat'): N=np.tile([1.,0,0],(len(v),1))
    else: N=p.get('n'); N=trimesh.Trimesh(v,f,process=False).vertex_normals if N is None else N
    c=(v.min(0)+v.max(0))/2; s=float((v.max(0)-v.min(0)).max()/2)+1e-9; q=np.round((v-c)/s*32767).astype('<i2')
    vb=np.zeros((len(v),4),'<i2'); vb[:,:3]=q; nb=np.zeros((len(v),4),'<i2'); nb[:,:3]=np.round(N*32767); cb=np.full((len(v),4),255,np.uint8); cb[:,:3]=np.round(np.clip(p['ao'],0,1)*255)[:,None]
    
    if 'th' in p: cb[:,1]=np.round(np.clip(p['th'],0,1)*255)
    a=len(acc); x=push(vb.tobytes(),34962); bv[x]['byteStride']=8; acc.append(dict(bufferView=x,componentType=5122,normalized=True,count=len(v),type='VEC3',min=(q.min(0)/1).tolist(),max=(q.max(0)/1).tolist()))
    x=push(nb.tobytes(),34962); bv[x]['byteStride']=8; acc.append(dict(bufferView=x,componentType=5122,normalized=True,count=len(v),type='VEC3'))
    x=push(cb.tobytes(),34962); bv[x]['byteStride']=4; acc.append(dict(bufferView=x,componentType=5121,normalized=True,count=len(v),type='VEC4'))
    at=dict(POSITION=a,NORMAL=a+1,COLOR_0=a+2)
    if 'uv' in p: x=push(np.asarray(p['uv'],'<f4').tobytes(),34962); bv[x]['byteStride']=8; at['TEXCOORD_0']=len(acc); acc.append(dict(bufferView=x,componentType=5126,count=len(v),type='VEC2'))
    I=f.astype('<u2' if len(v)<65536 else '<u4'); x=push(I.tobytes(),34963); acc.append(dict(bufferView=x,componentType=5123 if len(v)<65536 else 5125,count=I.size,type='SCALAR'))
    meshes.append(dict(name=p['id'],primitives=[dict(attributes=at,indices=len(acc)-1)])); nodes.append(dict(name=p['id'],mesh=len(meshes)-1,translation=c.tolist(),scale=[s]*3)); tt+=len(f)
    meta.append(dict(id=p['id'],label=p['label'],group=p['group'],kind=p['kind'],tissue=p.get('tissue'),tris=len(f),c=np.round(c,4).tolist()))
J=dict(asset=dict(version='2.0',generator='SleepTwin pipeline',copyright='BodyParts3D (c) The Database Center for Life Science, CC BY-SA 2.1 JP; Z-Anatomy, CC BY-SA 4.0; modified, CC BY-SA 4.0'),extensionsUsed=['KHR_mesh_quantization'],extensionsRequired=['KHR_mesh_quantization'],buffers=[dict(byteLength=off)],bufferViews=bv,accessors=acc,meshes=meshes,nodes=nodes,scenes=[dict(nodes=list(range(len(nodes))))],scene=0)
j=json.dumps(J,separators=(',',':')).encode(); j+=b' '*((4-len(j)%4)%4); B=b''.join(bufs)
open(OUT+'anatomy.glb','wb').write(struct.pack('<4sII',b'glTF',2,28+len(j)+len(B))+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(B),b'BIN\0')+B)
from section import spl
hz=[1.60,1.579,1.565,1.550,1.540,1.530,1.522,1.512,1.505,1.497,1.488,1.482,1.4775,1.4745,1.470,1.461,1.452,1.40,1.35]; hw=[.0120,.0135,.0140,.0128,.0118,.0112,.0116,.0125,.0128,.0122,.0095,.0070,.0052,.0032,.0062,.0076,.0080,.0082,.0082]
json.dump(dict(parts=meta,lumen=dict(ant=np.round(sec['ant'],5).tolist(),pos=np.round(sec['pos'],5).tolist(),hz=hz,hw=hw)),open(OUT+'anatomy.json','w'),separators=(',',':'))
print('tris',tt,'bytes',28+len(j)+len(B)); 
for g in {p['group'] for p in P}: print(g,sum(len(p['f']) for p in P if p['group']==g))
