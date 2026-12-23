"""Step 1. Read the Z-Anatomy Blender file (scripts disabled) and store the needed structures as triangle meshes."""
import os
WORK=os.environ.get('SLEEPTWIN_WORK','./work').rstrip('/')+'/'; VENDOR=os.environ.get('SLEEPTWIN_VENDOR','./vendor').rstrip('/')+'/'; os.makedirs(WORK,exist_ok=True)
import bpy,re,pickle,numpy as np,json
bpy.ops.wm.open_mainfile(filepath=VENDOR+'Z-Anatomy/Startup.blend',use_scripts=False,load_ui=False)
want=re.compile(r"""^(
 (Mandible|Hyoid\ bone|Vomer|Ethmoid\ bone|Frontal\ bone|Occipital\ bone|Sphenoid\ bone|Sinus\ of\ (frontal|sphenoid)\ bone|Nasal\ septal\ cartilage)|
 (Maxilla|Palatine\ bone|Parietal\ bone|Temporal\ bone|Zygomatic\ bone|Nasal\ bone|Lacrimal\ bone|Inferior\ nasal\ concha\ bone|Lateral\ process\ of\ nasal\ septal\ cartilage|Major\ alar\ cartilage|Greater\ alar\ cartilage|.*[aA]lar\ cartilage.*)(\.[lr])?|
 (Upper|Lower)\ .*(canine|incisor|premolar|molar\ tooth)\.[lr]|
 (First|Second|Third|Fourth|Fifth|Sixth|Seventh|Eighth|Ninth|Tenth|Eleventh|Twelfth)\ rib\.[lr]|
 Costal\ cartilage.*\.[lr]|Body\ of\ sternum|Manubrium\ of\ sternum|Xiphoid\ process|
 Atlas\ \(C1\)|Axis\ \(C2\)|Vertebra\ .*|Intervertebral\ disc.*|Sacrum|Hip\ bone\.[lr]|Clavicle\.[lr]|Scapula\.[lr]|
 Tongue|Soft\ palate|Uvula\ of\ palate|Palatine\ tonsil\.[lr]|Epiglottis|Thyroid\ cartilage|Cricoid\ cartilage|Arytenoid\ cartilage\.[lr]|Corniculate.*|
 Nasopharynx|Oropharynx|Laryngopharynx|Mucosa\ of\ nasal\ cavity|
 (Genioglossus|Geniohyoid|Hyoglossus|Mylohyoid|Styloglossus)\ muscle\.[lr]|
 (Superior|Middle|Inferior)\ pharyngeal\ constrictor\.[lr]|.*[vV]ocal.*|.*[vV]estibular\ fold.*|External\ part\ of\ thyro-arytenoid\ muscle\.[lr]|
 (Tensor|Levator)\ veli\ palatini.*|Palatoglossus.*|Palatopharyngeus.*|Transverse\ arytenoid\ muscle|
 Trachea|.*[bB]ronch(us|i).*|(Superior|Inferior|Middle)\ lobe\ of\ (left|right)\ lung|
 Diaphragm|(External|Internal)\ intercostal\ muscles\.[lr]|Rectus\ abdominis\ muscle\.[lr]|(External|Internal)\ abdominal\ oblique\ muscle\.[lr]|Transversus\ abdominis\ muscle\.[lr]|
 (Pons|Midbrain|Medulla\ oblongata)\.[lr]|Fourth\ ventricle|Corpus\ callosum|.*gyrus.*|.*(vermis|erebell).*|Insula.*|Thalamus\.[lr]|Precuneus.*|Cuneus.*|.*lobule.*|.*[pP]ole.*|Hypothalamus|
 (Left|Right)\ (atrium|ventricle)|Ascending\ aorta|Aortic\ arch|Thoracic\ aorta|Superior\ vena\ cava|Inferior\ vena\ cava.*|Pulmonary\ trunk|Bifurcation\ of\ pulmonary\ trunk|(Left|Right).*pulmonary.*|.*[pP]ulmonary\ (artery|vein|veins).*|
 .*[pP]hrenic\ nerve.*|Vagus\ nerve.*|Hypoglossal\ nerve.*|Glossopharyngeal\ nerve.*|
 White\ matter\ of\ spinal\ cord|.*[sS]pinal\ cord.*|Liver|.*segment\ of\ liver.*|Stomach|Oesophagus.*|Esophagus.*|.*sophag.*|
 .*sulc(us|i).*|Septum\ pellucidum|Third\ ventricle|Fornix\.[lr]|
 Thyroid\ gland|Submandibular\ gland\.[lr]|Common\ carotid.*|Internal\ carotid\ artery.*
)$""",re.X)
bad=re.compile(r"\.(j|t|g|st|ol|or|el|er|i|s|o\d\w|e\d\w)$")
dg=bpy.context.evaluated_depsgraph_get()
out={}
for o in bpy.data.objects:
    if o.type not in('MESH','CURVE') or bad.search(o.name) or not want.match(o.name): continue
    try:
        # make modifiers active even if hidden
        ev=o.evaluated_get(dg); me=ev.to_mesh()
        if me is None or len(me.polygons)==0: 
            print('EMPTY',o.name,o.type); continue
        me.calc_loop_triangles()
        v=np.empty(len(me.vertices)*3,np.float32); me.vertices.foreach_get('co',v); v=v.reshape(-1,3)
        f=np.empty(len(me.loop_triangles)*3,np.int32); me.loop_triangles.foreach_get('vertices',f); f=f.reshape(-1,3)
        M=np.array(o.matrix_world); v=v@M[:3,:3].T+M[:3,3]
        if np.linalg.det(M[:3,:3])<0: f=f[:,::-1]
        out[o.name]=(v.astype(np.float32),f.copy()); ev.to_mesh_clear()
    except Exception as e: print('ERR',o.name,e)
pickle.dump(out,open(WORK+'raw.pkl','wb'))
for k,(v,f) in sorted(out.items()):
    if k.endswith('.r'): continue
    print(k,len(v),len(f),np.round(v.min(0)*1000).astype(int).tolist(),np.round(v.max(0)*1000).astype(int).tolist())
