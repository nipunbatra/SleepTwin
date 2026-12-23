"""Step 4. Keep the outer skin surface (vertices that can see infinity) and drop everything below the waist."""
import os
WORK=os.environ.get('SLEEPTWIN_WORK','./work').rstrip('/')+'/'; VENDOR=os.environ.get('SLEEPTWIN_VENDOR','./vendor').rstrip('/')+'/'; os.makedirs(WORK,exist_ok=True)
import numpy as np,trimesh
from embreex import rtcore_scene as rs
from embreex.mesh_construction import TriangleMesh
d=np.load(WORK+'skin.npz'); m=trimesh.Trimesh(d['v'],d['f'],process=True); 
V=m.vertices.view(np.ndarray).astype(np.float32); F=np.asarray(m.faces)
sc=rs.EmbreeScene(); TriangleMesh(sc,V[F])
rng=np.random.default_rng(0); N=m.vertex_normals.astype(np.float32); vis=np.zeros(len(V),np.int32)
for k in range(28):
    r=rng.normal(size=V.shape).astype(np.float32); r/=np.linalg.norm(r,axis=1,keepdims=True)
    best=r
    h=sc.run(V+best*6e-4,best,query='OCCLUDED'); vis+= (h==0) if h.max()<=0 and h.min()>=0 else (h<0)
k=vis>0; f=F[k[F].sum(1)>=2]; m=trimesh.Trimesh(V,f,process=False); m.remove_unreferenced_vertices()
big=max(trimesh.graph.connected_components(m.face_adjacency,min_len=50),key=len); o=trimesh.Trimesh(m.vertices,m.faces[big],process=False); o.remove_unreferenced_vertices()
# Only the upper body is kept from here on.
up=o.vertices[o.faces][:,:,2].min(1)>0.93; o=trimesh.Trimesh(o.vertices,o.faces[up],process=False); o.remove_unreferenced_vertices()
np.savez(WORK+'outer.npz',v=o.vertices,f=o.faces); print('outer shell',len(o.faces),'triangles, upper body only')
