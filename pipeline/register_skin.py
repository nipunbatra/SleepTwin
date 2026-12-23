"""Step 3. Register the BodyParts3D skin to the Z-Anatomy frame by affine ICP on mandible, frontal bone and sternum."""
import os
WORK=os.environ.get('SLEEPTWIN_WORK','./work').rstrip('/')+'/'; VENDOR=os.environ.get('SLEEPTWIN_VENDOR','./vendor').rstrip('/')+'/'; os.makedirs(WORK,exist_ok=True)
import pickle,numpy as np,trimesh
from scipy.spatial import cKDTree
raw=pickle.load(open(WORK+'raw.pkl','rb'))
B=VENDOR+'bodyparts3d/'
def L(i): m=trimesh.load(B+i+'.stl'); return m
mand=L('FMA52748'); fr=L('FMA52734'); st=L('FMA7487')
for n,m,k in (('mand',mand,'Mandible'),('front',fr,'Frontal bone'),('stern',st,'Body of sternum')):
    print(n,m.vertices.min(0),m.vertices.max(0),'|',raw[k][0].min(0)*1000,raw[k][0].max(0)*1000)
# affine ICP bp3d -> zanat
def icp(src,dst,A,it=60):
    t=cKDTree(dst)
    for i in range(it):
        q=src@A[:,:3].T+A[:,3]; d,j=t.query(q); w=d<np.quantile(d,.9)
        # similarity w/ per-axis free affine
        X=np.c_[src[w],np.ones(w.sum())]; A=np.linalg.lstsq(X,dst[j[w]],rcond=None)[0].T
    return A,np.sqrt((d[w]**2).mean())
src=np.vstack([m.vertices for m in(mand,fr,st)]); dst=np.vstack([raw[k][0] for k in('Mandible','Frontal bone','Body of sternum')])
s=1/1000.; c0=(dst.min(0)+dst.max(0))/2-(src.min(0)+src.max(0))/2*s
A=np.c_[np.eye(3)*s,c0]; A,e=icp(src,dst,A); print(A,e*1000)
np.save(WORK+'skinA.npy',A)
sk=L('FMA7163'); print(len(sk.vertices),len(sk.faces)); V=sk.vertices@A[:,:3].T+A[:,3]
print(V.min(0),V.max(0)); np.savez_compressed(WORK+'skin.npz',v=V.astype(np.float32),f=sk.faces)
