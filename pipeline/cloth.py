"""Step 8. Clothing and bedding by cloth simulation. Colliders: the loose hull (never the body), the head, and a generic mound below the waist."""
import os,sys,time,ctypes,subprocess
WORK=os.environ.get('SLEEPTWIN_WORK','./work').rstrip('/')+'/'
import numpy as np,trimesh,open3d as o3d
from scipy.ndimage import gaussian_filter
HERE=os.path.dirname(os.path.abspath(__file__)); MAT=.128  # mattress plane when supine (y); the body lies towards -y
lib=os.path.join(WORK,'cloth.so'); subprocess.run(['gcc','-O3','-march=native','-ffast-math','-shared','-fPIC','-o',lib,os.path.join(HERE,'cloth.c'),'-lm'],check=True); C=ctypes.CDLL(lib)
c_=np.ctypeslib.ndpointer; dp,ip,fp=c_(np.float64,flags='C'),c_(np.int32,flags='C'),c_(np.float32,flags='C'); C.run.argtypes=[ctypes.c_int,dp,dp,dp,ctypes.c_int,ip,dp,dp,ctypes.c_int,ip,fp,ip,dp,ctypes.c_double,dp,dp]
def field(meshes,lo,hi,h):
    """Signed distance grid of the union of open or closed surfaces; the sign comes from the smooth normal of the nearest face."""
    ax=[np.arange(a,b+h,h) for a,b in zip(lo,hi)]; G=np.stack(np.meshgrid(*ax,indexing='ij'),-1).astype(np.float32); out=np.full(G.shape[:3],1.,np.float32)
    for v,f in meshes:
        s=o3d.t.geometry.RaycastingScene(); s.add_triangles(o3d.core.Tensor(np.asarray(v,np.float32)),o3d.core.Tensor(np.asarray(f,np.uint32))); vn=trimesh.Trimesh(v,f,process=False).vertex_normals.astype(np.float32); f=np.asarray(f)
        for i in range(0,len(ax[0]),40):
            q=G[i:i+40].reshape(-1,3); r=s.compute_closest_points(o3d.core.Tensor(q)); p=r['points'].numpy(); id=r['primitive_ids'].numpy(); uv=r['primitive_uvs'].numpy(); t=f[id]; n=vn[t[:,0]]*(1-uv.sum(1))[:,None]+vn[t[:,1]]*uv[:,:1]+vn[t[:,2]]*uv[:,1:]; d=q-p; l=np.linalg.norm(d,axis=1)*np.sign((d*n).sum(1)+1e-12); out[i:i+40]=np.minimum(out[i:i+40],l.reshape(-1,*G.shape[1:3]))
    return dict(d=np.ascontiguousarray(out),o=np.array(lo,float),h=h,ax=ax,G=G)
def topology(f):
    e=np.sort(np.vstack([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]),1); op=np.r_[f[:,2],f[:,0],f[:,1]]; o=np.lexsort((e[:,1],e[:,0])); e,op=e[o],op[o]; same=(e[1:]==e[:-1]).all(1); u=np.r_[True,~same]; i=np.nonzero(same)[0]; return e[u],np.c_[op[i],op[i+1]],np.unique(e[u][~np.isin(np.arange(u.sum()),np.cumsum(u)[i]-1)])
def cloth(name,x,f,sdf,rest,seconds,g,stretch=2e-6,bend=6e-3,mass=.16,pin=None,thick=.002,selfd=.0045,mu=.45,damp=.995,dt=1/900,pressure=0,volume=0,seed=1,crumple=0,target=None):
    """stretch, bend: compliance scaled to vertex mass. crumple: random variation of rest lengths, as in cloth that has been slept in."""
    f=np.asarray(f,np.int32); x=np.ascontiguousarray(x,np.float64).copy(); e,b,_=topology(f); L=lambda c:np.linalg.norm(rest[c[:,0]]-rest[c[:,1]],axis=1); re,rb=L(e),L(b)
    t=rest[f]; a=np.linalg.norm(np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]),axis=1)/2; m=np.zeros(len(x)); [np.add.at(m,f[:,k],a/3*mass) for k in range(3)]; w=1/np.maximum(m,1e-7); w/=np.median(w); scale=np.median(1/np.maximum(m,1e-7))
    if crumple:
        r=np.random.default_rng(seed); n=r.normal(size=len(x)); import scipy.sparse as sp; A=sp.coo_matrix((np.ones(len(e)*2),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),shape=(len(x),)*2).tocsr(); k=np.asarray(A.sum(1)).ravel()
        for _ in range(WAVE): n=.4*n+.6*(A@n)/np.maximum(k,1)
        n/=n.std(); re=re*(1+crumple*np.clip(n[e].mean(1),-2,2)); rb=rb*(1+crumple*np.clip(n[b].mean(1),-2,2))
    p=np.zeros(len(x)) if pin is None else np.ascontiguousarray(pin,np.float64); w=np.where(p>=.999,0,w); con=np.vstack([e,b]).astype(np.int32); rl=np.r_[re,rb]; cp=np.r_[np.full(len(e),stretch),np.full(len(b),bend)]*1e-3; o=np.random.default_rng(seed).permutation(len(con)); con,rl,cp=np.ascontiguousarray(con[o]),rl[o],cp[o]; x0=np.ascontiguousarray(rest if target is None else target,np.float64).copy(); t0=time.time()
    C.run(len(x),x,w,x0,len(con),con,rl,cp,len(f),np.ascontiguousarray(f),sdf['d'],np.array(sdf['d'].shape,np.int32),sdf['o'],sdf['h'],np.array([round(seconds/dt),dt,*g,damp,mu,thick,selfd,6,pressure*scale,volume,.25],float),p); print(f'  {name}: {len(x)} vertices, {round(seconds/dt)} steps, {time.time()-t0:.0f} s',flush=True); return x
def grid(n,m): i=np.arange((n-1)*m).reshape(n-1,m)[:,:-1].ravel(); j=i%2==0; return np.vstack([np.c_[i,i+1,i+m],np.c_[i+1,i+m+1,i+m]]).astype(np.int32)
neck=lambda P: 1.4535+P[...,1]*.46-P[...,2]
KB,MU=8e-4,.10; WAVE=60
def shirt():
    d=np.load(WORK+'shell.npz'); v,f=d['v'],d['f']; N=trimesh.Trimesh(v,f,process=False).vertex_normals; S=field([(v-N*.004,f)],v.min(0)-.05,v.max(0)+.05,.005)
    v0=v+N*.0015; ax=np.abs(v0[:,0]); arm=np.clip((ax-.168)/.02,0,1)*np.clip((1.36-v0[:,2])/.04,0,1); s=np.sign(v0[:,0]); q=np.clip(neck(v0)/.05,0,1)
    # the fabric is cut wider than the hull: extra width round the trunk and sleeves, a little extra length
    rest=v0.copy(); cx=s*(.20+(1.36-v0[:,2])*.17)*arm; g=1+(.095+.045*arm)*q; rest[:,0]=cx+(v0[:,0]-cx)*g; rest[:,1]=.012+(v0[:,1]-.012)*g; rest[:,2]=1.40+(v0[:,2]-1.40)*(1+.022*q)
    pin=np.clip(1-(neck(v0)-.004)/.022,0,1)**2; pin=np.maximum(pin,np.clip((.968-v0[:,2])/.015,0,1))
    # slept in: the hem has ridden up a little and is twisted
    h=np.clip((1.12-v0[:,2])/.13,0,1)**1.5; th=np.arctan2(v0[:,1],v0[:,0]); target=v0.copy(); target[:,2]+=h*(.022+.012*np.sin(2*th+.8)+.007*np.sin(5*th))*(1-arm); target[:,0]+=.016*h*(1-arm); target[:,2]+=arm*h*.020
    lo=np.clip((1.02-v0[:,2])/.05,0,1)*.02; pin=np.where(pin>0,pin,lo)
    w=cloth('shirt',v0,f,S,rest,1.6,(1.2,9.8,0),pin=pin,crumple=.030,target=target,bend=KB,mu=MU); np.savez(WORK+'shirt.npz',v=w,f=f)
def bed(side):
    """Bed frame: a lateral, h up, z along the body. Supine a=x, h=-y; on the left side a=y, h=-x."""
    fl=-.262 if side else -MAT; to=(lambda a,h,z: np.stack([-h,a,z],-1)) if side else (lambda a,h,z: np.stack([a,-h,z],-1))
    fro=(lambda P:(P[...,1],-P[...,0],P[...,2])) if side else (lambda P:(P[...,0],-P[...,1],P[...,2])); return fl,to,fro
def flip(side,f): return f[:,::-1] if side else f
def world(side,meshes,lo,hi,h,mound):
    fl,to,fro=bed(side); L,H=to(np.array([lo[0],hi[0]]),np.array([lo[1],hi[1]]),np.array([lo[2],hi[2]])); S=field(meshes,np.minimum(L,H),np.maximum(L,H),h); a,u,z=fro(S['G'].astype(float))
    qx,qu=np.abs(a)-(.70-.04),(u-fl)+.04; box=np.minimum(np.maximum(qx,qu),0)+np.hypot(np.maximum(qx,0),np.maximum(qu,0))-.04; d=np.minimum(S['d'],box)
    if mound: # generic tapering mound below the waist; it is not body geometry
        A=np.interp(z,[-.12,-.02,.08,.45,.80,1.0],[.10,.13,.14,.16,.25,.29] if not side else [.09,.10,.10,.13,.17,.18]); B=np.interp(z,[-.12,-.02,.08,.45,.80,1.0],[.05,.21,.13,.15,.20,.215] if not side else [.05,.13,.15,.24,.34,.36]); e=(np.sqrt((a/A)**2+((u-fl)/B)**2)-1)*np.minimum(A,B); e=np.where(z>1.0,1,e); d=np.minimum(d,np.where((z<1.0)&(z>-.14),e,1))
    S['d']=np.ascontiguousarray(gaussian_filter(d,.8).astype(np.float32)); return S
def pillow(side):
    fl,to,fro=bed(side); d=np.load(WORK+'head.npz'); import fast_simplification as fs; hv,hf=fs.simplify(d['v'].astype(np.float32),d['f'].astype(np.int32),target_count=60000); d=dict(v=hv,f=hf); t=np.load(WORK+'shirt.npz'); n=74; m=50; W,Lh,c=.33,.215,1.655
    u,w=np.meshgrid(np.linspace(-1,1,n),np.linspace(-1,1,m),indexing='ij'); k=.10; X=W*u*(1-k*w**6*.35),Lh*w*(1-k*u**6*.35); q=(1-u**6)*(1-w**6)
    i=np.arange(n*m).reshape(n,m); edge=np.zeros((n,m),bool); edge[0]=edge[-1]=True; edge[:,0]=edge[:,-1]=True; j=np.where(edge,i,n*m+np.cumsum(~edge).reshape(n,m)-1); off=.05 if side else 0.
    top=to(X[0]+off,fl+.009+.006*q,X[1]+c).reshape(-1,3); bot=to(X[0]+off,fl+.009-.006*q,X[1]+c)[~edge]; x=np.vstack([top,bot]); g=grid(n,m); f=np.vstack([g[:,::-1],j.ravel()[g]]); v,vf=x,f
    if np.einsum('ij,ij->i',x[f[:,0]],np.cross(x[f[:,1]],x[f[:,2]])).sum()<0: f=f[:,::-1]
    S=world(side,[(d['v'],d['f']),(t['v'],t['f'])],(-.42+off,fl-.03,1.36),(.42+off,.12 if not side else .06,1.94),.006,False); G=np.array(to(0.,-9.8,0.)).astype(float)
    y=cloth('pillow '+('side' if side else 'supine'),x,f,S,x*1.0,1.3,tuple(G),mass=.25,bend=1.5e-3,thick=.003,selfd=0,mu=.25,pressure=PP,volume=PV,crumple=.02,damp=.990); return y,f
PP,PV=60.,.0135
def blanket(side):
    fl,to,fro=bed(side); t=np.load(WORK+'shirt.npz'); h=.0105; W=.93; z0,z1,fold=-.30,1.055,.15; a=np.arange(-W,W+h/2,h); s=np.arange(0,z1-z0+fold,h); A,Q=np.meshgrid(a,s,indexing='ij'); up=.30 if side else .135; r=.007
    over=Q-(z1-z0); Z=np.where(over<0,z0+Q,z1-np.maximum(over-np.pi*r,0)*1.+r*np.sin(np.clip(over/r,0,np.pi))); H=up+np.where(over<0,0,r*(1-np.cos(np.clip(over/r,0,np.pi)))); x=to(A,H,Z).reshape(-1,3); rest=np.stack([A,0*A,Q],-1).reshape(-1,3); f=grid(len(a),len(s))
    S=world(side,[(t['v'],t['f'])],(-.95,fl-.50,-.34),(.95,up+.05,1.14),.010,True); G=np.array(to(0.,-9.8,0.)).astype(float)
    y=cloth('blanket '+('side' if side else 'supine'),x,f,S,rest,2.0,tuple(G),mass=.40,bend=2.5e-4,thick=.004,selfd=.0092,mu=.30,crumple=.022,damp=.992,dt=1/700); return y,(f if side else f[:,::-1])
def bedding():
    out={}
    for side in (False,True):
        n='Side' if side else 'Supine'
        for k,fn in (('pillow',pillow),('blanket',blanket)): y,f=fn(side); out[k+n+'_v']=y; out[k+n+'_f']=f
    np.savez(WORK+'bedding.npz',**out)
if __name__=='__main__':
    for n in sys.argv[1:] or ['shirt','bedding']: globals()[n]()
