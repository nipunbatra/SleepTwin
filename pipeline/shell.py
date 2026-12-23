"""Step 7. Loose hull of the trunk and sleeves. It is the shape the clothing is simulated against, instead of the body, so no body contour can show through the cloth."""
import os
WORK=os.environ.get('SLEEPTWIN_WORK','./work').rstrip('/')+'/'
import numpy as np,trimesh,fast_simplification as fs,scipy.sparse as sp
from scipy.ndimage import gaussian_filter,maximum_filter
from scipy.interpolate import RegularGridInterpolator
from scipy.spatial import ConvexHull
neck=lambda P: 1.4535+P[...,1]*.46-P[...,2]
def main():
    o=np.load(WORK+'outer.npz'); v,f=o['v'].astype(float),o['f']; c_=v[f].mean(1); fz=v[f][:,:,2]
    k=(fz.min(1)>.945)&(neck(c_)>-.030); m=trimesh.Trimesh(v,f[k],process=True); m.remove_unreferenced_vertices()
    sv,sf=fs.simplify(np.asarray(m.vertices,np.float32),np.asarray(m.faces,np.int32),target_count=20000,agg=5); m=trimesh.Trimesh(sv,sf,process=True); m.update_faces(m.nondegenerate_faces()); m.remove_unreferenced_vertices()
    big=max(trimesh.graph.connected_components(m.face_adjacency,min_len=50),key=len); m=trimesh.Trimesh(m.vertices,m.faces[big],process=False); m.remove_unreferenced_vertices(); m=m.subdivide()
    sv,sf=np.asarray(m.vertices).copy(),np.asarray(m.faces); body=sv.copy(); N0=m.vertex_normals.copy()
    e=np.vstack([sf[:,[0,1]],sf[:,[1,2]],sf[:,[2,0]]]); n=len(sv); A=sp.coo_matrix((np.ones(len(e)*2),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),shape=(n,n)).tocsr(); A.data[:]=1; dg=np.asarray(A.sum(1)).ravel()[:,None]
    ec=np.sort(e,1); u,ct=np.unique(ec,axis=0,return_counts=True); bd=np.zeros(n,bool); bd[u[ct==1].ravel()]=True; fix=bd[:,None]
    for _ in range(240): body=np.where(fix,body,.4*body+.6*(A@body)/dg)
    sv=sv+N0*.006
    for _ in range(420): q=(A@sv)/dg; sv=np.where(fix,sv,.35*sv+.65*q); d=((sv-body)*N0).sum(1); sv+=N0*np.maximum(0,.0055-d)[:,None]
    # bridge the trunk outline slice by slice, then close it along the body
    zs=np.arange(.94,1.47,.01); nt=72; ths=np.arange(nt)/nt*2*np.pi-np.pi; R=np.zeros((len(zs),nt)); tk=np.abs(v[:,0])<.172
    for i,z0 in enumerate(zs):
        q=v[tk&(abs(v[:,2]-z0)<.008)][:,:2]-[0,.012]
        if len(q)<10: R[i]=R[i-1]; continue
        h=q[ConvexHull(q).vertices]; ed=np.roll(h,-1,0)-h; nn=np.c_[ed[:,1],-ed[:,0]]; nn/=np.linalg.norm(nn,axis=1)[:,None]+1e-12; dd=(nn*h).sum(1); cc=np.c_[np.cos(ths),np.sin(ths)]@nn.T; R[i]=np.where(cc>1e-6,dd/np.maximum(cc,1e-6),9).min(1)
    top=zs<1.37; R[~top]=R[top][-1]; R=maximum_filter(R,(13,1),mode='nearest'); R=gaussian_filter(np.hstack([R]*3),(4.5,2.2),mode='nearest')[:,nt:2*nt]; I=RegularGridInterpolator((zs,np.r_[ths,np.pi]),np.c_[R,R[:,:1]],bounds_error=False,fill_value=None)
    for _ in range(26):
        p=sv[:,:2]-[0,.012]; r=np.hypot(*p.T); t=I(np.c_[np.clip(sv[:,2],zs[0],zs[-1]),np.arctan2(p[:,1],p[:,0])])+.006
        w=np.clip((.168-np.abs(sv[:,0]))/.03,0,1)*np.clip((1.405-sv[:,2])/.05,0,1); w=w*w*(3-2*w); sv[:,:2]=p*(1+(np.maximum(t,r)/r-1)*w*.6)[:,None]+[0,.012]
        for _ in range(9): q=(A@sv)/dg; sv=np.where(fix,sv,.4*sv+.6*q)
        d=((sv-body)*N0).sum(1); sv+=N0*np.maximum(0,.0062-d)[:,None]
    np.savez(WORK+'shell.npz',v=sv,f=sf,bd=bd); print('shell',len(sf),'faces',len(sv),'vertices')
if __name__=='__main__': main()
