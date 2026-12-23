"""Step 6. One continuous head: skin, closed eyelids and auricles fused by Poisson reconstruction, so there are no seams."""
import os
WORK=os.environ.get('SLEEPTWIN_WORK','./work').rstrip('/')+'/'
import pickle,numpy as np,trimesh,open3d as o3d
from scipy.interpolate import RBFInterpolator
from scipy.spatial import cKDTree
ES=(1,-1); EX,EZ=.0315,1.5900
def lash(x): return EZ-.0036+.0034*((np.abs(x)-EX)/.0150)**2      # closed lid margin, height over |x|
def crease(x): return EZ+.0070-.0024*((np.abs(x)-EX)/.0150)**2     # fold of the upper lid
def smooth(m,n):
    for _ in range(n): m=m.subdivide_loop(1)
    return m
def main():
    o=np.load(WORK+'outer.npz'); v,f=o['v'],o['f']; k=v[f][:,:,2].min(1)>1.36
    m=trimesh.Trimesh(v,f[k],process=True); m.remove_unreferenced_vertices(); m=trimesh.Trimesh(*map(np.asarray,(m.vertices,m.faces)),process=True); m=smooth(m,2); P,N=np.asarray(m.vertices),np.asarray(m.vertex_normals)
    print('skin points',len(P))
    er=lambda q,s:((q[:,0]-s*EX)/.0185)**2+((q[:,2]-EZ)/.0100)**2
    keep=np.ones(len(P),bool); pts=[];nrm=[]
    # ---- eyelids: thin-plate patch over the closed eye, then lid margin and crease
    for s in ES:
        r=er(P,s); front=P[:,1]<-.045; keep&=~((r<1.75)&front)
        q=P[(r>1.75)&(r<4.2)&front&(N[:,1]<-.1)]; q=q[::max(1,len(q)//900)]
        th=np.linspace(0,2*np.pi,14)[:-1]; cx=np.r_[0,.0080*np.cos(th)]+s*EX; cz=np.r_[0,.0046*np.sin(th)]+EZ; cy=-.0655-np.sqrt(.0138**2-(cx-s*EX)**2*.62-(cz-EZ-.0005)**2*.9)
        rb=RBFInterpolator(np.r_[q[:,[0,2]],np.c_[cx,cz]]*1e3,np.r_[q[:,1],cy],kernel='thin_plate_spline',smoothing=2.)
        g=np.arange(-.0265,.0265,.00028); X,Z=np.meshgrid(s*EX+g,EZ+g[np.abs(g)<.0148],indexing='ij'); Y=rb(np.c_[X.ravel(),Z.ravel()]*1e3).reshape(X.shape)
        ax=np.abs(X); span=np.clip(1-((ax-EX)/.0158)**2,0,1)**.6; dl=(Z-lash(X))*1e3; dc=(Z-crease(X))*1e3
        t=.5+.5*np.tanh(dl/.35); lid=t*.85*np.exp(-np.maximum(dl,0)/3.8)+(1-t)*.18*np.exp(np.minimum(dl,0)/1.6)-.42*np.exp(-((dl+.25)/.55)**2)     # upper lid overlaps the lower
        fold=-.38*np.exp(-(dc/.9)**2)+.22*np.exp(-((dc-2.0)/1.6)**2)
        Y=Y-(lid+fold)*1e-3*span
        gx,gz=np.gradient(Y,X[1,0]-X[0,0],Z[0,1]-Z[0,0]); n=np.stack([gx,-np.ones_like(gx),gz],-1); n/=np.linalg.norm(n,axis=-1,keepdims=True)
        p=np.stack([X,Y,Z],-1).reshape(-1,3); k=er(p,s)<1.72; pts.append(p[k]); nrm.append(n.reshape(-1,3)[k])
    # ---- mouth: close the small gap between the lips at the corners
    # ---- auricles
    e=pickle.load(open(WORK+'ears.pkl','rb')); V=[];F=[];n=0
    for a,b in e.values(): V.append(a);F.append(b+n);n+=len(a)
    E=trimesh.Trimesh(np.vstack(V),np.vstack(F),process=True); ff=np.asarray(E.faces).copy()
    for c in trimesh.graph.connected_components(E.face_adjacency,min_len=1): # outward: away from the inside of the auricle plate
        t=E.triangles[c]; ctr=t.reshape(-1,3).mean(0); nn=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]); s_=np.sign(ctr[0]); print('  ear part',len(c),np.round(ctr,3),'signed',round(float((nn*(t.mean(1)-ctr)).sum()*1e9),1),'lateral',round(float((nn[:,0]*s_).sum()*1e6),1))
        if (nn*(t.mean(1)-ctr)).sum()<0: ff[c]=ff[c][:,::-1]
    E=trimesh.Trimesh(E.vertices,ff,process=False); E=smooth(E,2); ep,en=np.asarray(E.vertices),np.asarray(E.vertex_normals)
    base=trimesh.Trimesh(P,m.faces,process=False); tr=cKDTree(P); d,i=tr.query(ep); sd=((ep-P[i])*N[i]).sum(1); ke=(sd>.0012)|(np.abs(ep[:,0])>.0672); ep,en=ep[ke],en[ke]
    t2=cKDTree(ep); d2,_=t2.query(P); near=(np.abs(P[:,0])>.05)&(np.abs(P[:,2]-1.58)<.045); hole=near&(d2<.0032)
    from scipy.spatial import ConvexHull,Delaunay
    for s in ES: # head skin under the ear is hidden and would confuse the reconstruction
        q=ep[ep[:,0]*s>0]; q=q[np.abs(q[:,0])<.0765][:,1:]; h=Delaunay(q); hole|=near&(P[:,0]*s>0)&(h.find_simplex(P[:,1:])>=0)&(d2<.010)
    keep&=~hole; pts+=[P[keep],ep]; nrm+=[N[keep],en]
    pc=o3d.geometry.PointCloud(o3d.utility.Vector3dVector(np.vstack(pts)*1e3)); pc.normals=o3d.utility.Vector3dVector(np.vstack(nrm))
    g,_=o3d.geometry.TriangleMesh.create_from_point_cloud_poisson(pc,depth=10,scale=1.05,linear_fit=True)
    gv,gf=np.asarray(g.vertices)/1e3,np.asarray(g.triangles); dd,_=cKDTree(np.vstack(pts)).query(gv); ok=(dd<.006)&(gv[:,2]>1.365); gf=gf[ok[gf].all(1)]
    r=trimesh.Trimesh(gv,gf,process=False); big=max(trimesh.graph.connected_components(r.face_adjacency,min_len=50),key=len); r=trimesh.Trimesh(gv,gf[big],process=False); r.remove_unreferenced_vertices()
    r=trimesh.Trimesh(r.vertices,r.faces,process=True); r.update_faces(r.nondegenerate_faces()); trimesh.smoothing.filter_taubin(r,iterations=10)
    if ((r.vertices-r.vertices.mean(0))*r.vertex_normals).sum(1).mean()<0: r.invert()
    np.savez(WORK+'head.npz',v=r.vertices,f=r.faces); print('head',len(r.faces),'faces')
if __name__=='__main__': main()
