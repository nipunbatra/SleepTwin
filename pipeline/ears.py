"""Step 2. Collect the auricle surface patches."""
import os
WORK=os.environ.get('SLEEPTWIN_WORK','./work').rstrip('/')+'/'; VENDOR=os.environ.get('SLEEPTWIN_VENDOR','./vendor').rstrip('/')+'/'; os.makedirs(WORK,exist_ok=True)
import bpy,pickle,numpy as np,re
bpy.ops.wm.open_mainfile(filepath=VENDOR+'Z-Anatomy/Startup.blend',use_scripts=False,load_ui=False)
dg=bpy.context.evaluated_depsgraph_get(); out={}
for o in bpy.data.objects:
    if o.type!='MESH' or not o.users_collection or not any('Regions' in c.name for c in o.users_collection): continue
    if re.search(r'\.(j|t|g|i)$|region|Mastoid',o.name): continue
    ev=o.evaluated_get(dg); me=ev.to_mesh()
    if not me or len(me.polygons)<4: continue
    v=np.empty(len(me.vertices)*3,np.float32); me.vertices.foreach_get('co',v); v=v.reshape(-1,3); M=np.array(o.matrix_world); v=v@M[:3,:3].T+M[:3,3]
    lo,hi=v.min(0),v.max(0)
    if not((lo[0]>.056 or hi[0]<-.056) and lo[2]>1.54 and hi[2]<1.62 and lo[1]>-.03 and hi[1]<.05): continue
    me.calc_loop_triangles(); f=np.array([t.vertices[:] for t in me.loop_triangles],np.int32); out[o.name]=(v,f); print(o.name,len(v),np.round(lo,3),np.round(hi,3))
pickle.dump(out,open(WORK+'ears.pkl','wb'))
