"""How far the shown surfaces lie from the source atlas: 95th percentile distance in mm of points on the atlas surface to the exported surface.
   Also measures the pharynx as in Daniel et al. 2007 (MRI of healthy men, supine, awake). Writes src/data/atlas.json.
   python3 pipeline/deviation.py [plain, uncompressed anatomy.glb]"""
import os,sys,json,struct,pickle
import numpy as np,trimesh,open3d as o3d
WORK=os.environ.get('SLEEPTWIN_WORK','./work').rstrip('/')+'/'
GROUPS={ # structures copied from the atlas without re-posing
 'Skull and jaw':(['skull','maxilla','mandible'],['Frontal bone','Occipital bone','Sphenoid bone','Ethmoid bone','Vomer','Mandible']+[f'{b}.{s}' for b in('Parietal bone','Temporal bone','Zygomatic bone','Nasal bone','Lacrimal bone','Maxilla','Palatine bone') for s in'lr']),
 'Cervical spine':(['cspine'],['Atlas (C1)','Axis (C2)']+[f'Vertebra C{i}' for i in range(3,8)]),
 'Ribs':(['ribs'],[f'{o} rib.{s}' for o in('First','Second','Third','Fourth','Fifth','Sixth','Seventh','Eighth','Ninth','Tenth','Eleventh','Twelfth') for s in'lr']),
 'Lungs':(['lungRS','lungRM','lungRI','lungLS','lungLI'],['Superior lobe of right lung','Middle lobe of right lung','Inferior lobe of right lung','Superior lobe of left lung','Inferior lobe of left lung']),
 'Diaphragm':(['diaphragm'],['Diaphragm']), 'Tongue':(['tongue'],['Tongue']), 'Epiglottis':(['epiglottis'],['Epiglottis']),
 'Larynx cartilages':(['thyroidc','cricoid'],['Thyroid cartilage','Cricoid cartilage']), 'Heart':(['ra','rv','la','lv'],['Right atrium','Right ventricle','Left atrium','Left ventricle'])}
def read(path):
    b=open(path,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; J=json.loads(b[20:20+n]); B=b[28+n:]; out={}; T={5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'}
    for node in J['nodes']:
        p=J['meshes'][node['mesh']]['primitives'][0]
        def acc(i,k): a=J['accessors'][i]; v=J['bufferViews'][a['bufferView']]; t=np.dtype(T[a['componentType']]); s=v.get('byteStride',t.itemsize*k)//t.itemsize; return np.frombuffer(B,t,a['count']*s,v['byteOffset']).reshape(-1,s)[:,:k]
        out[node['name']]=(acc(p['attributes']['POSITION'],3)/32767*node['scale'][0]+node['translation'],acc(p['indices'],1).reshape(-1,3).astype(int))
    return out
def main(path):
    raw=pickle.load(open(WORK+'raw.pkl','rb')); g=read(path); res={}
    for name,(ids,src) in GROUPS.items():
        s=o3d.t.geometry.RaycastingScene(); [s.add_triangles(o3d.core.Tensor(g[i][0].astype(np.float32)),o3d.core.Tensor(g[i][1].astype(np.uint32))) for i in ids]
        P=[]; area=[(n,trimesh.Trimesh(*raw[n],process=False)) for n in src if n in raw]; tot=sum(m.area for _,m in area)
        for _,m in area: P.append(trimesh.sample.sample_surface(m,max(40,int(40000*m.area/tot)),seed=1)[0])
        d=s.compute_distance(o3d.core.Tensor(np.vstack(P).astype(np.float32))).numpy()*1e3; res[name]=round(float(np.percentile(d,95)),3)
    return res
def anatomy():
    """Distances in mm, defined as in the study. The section profiles are those of the model at rest."""
    raw=pickle.load(open(WORK+'raw.pkl','rb')); sec=pickle.load(open(WORK+'section.pkl','rb')); d=lambda a,b: float(np.hypot(*(np.asarray(a)-np.asarray(b)))*1e3)
    from shapely.geometry import LineString
    top,bot=sec['vtop'],sec['vbot']; pns=(top[0]+bot[0])/2; tip=(top[-1]+bot[-1])/2; thick=max(d(top[i],bot[i]) for i in range(len(top)))
    hy=raw['Hyoid bone'][0]; body=hy[np.abs(hy[:,0])<.004]; up=body[body[:,2].argmax()][1:]; back=body[body[:,1].argmax()][1:]
    L=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','public','models','anatomy.json')))['lumen']; f=lambda t,z: float(np.interp(z,[p[1] for p in t][::-1],[p[0] for p in t][::-1])); ap=lambda z:(f(L['pos'],z)-f(L['ant'],z))*1e3; ll=lambda z: 2e3*float(np.interp(z,L['hz'][::-1],L['hw'][::-1]))
    tg=raw['Tongue'][0]; zh,zl,zr=1.5418,1.5230,1.5145  # 1 cm below the hard palate; at the uvula; between uvula and epiglottic tip
    M=[('Soft palate length',d(pns,tip),38.0,2.6),('Soft palate thickness',thick,9.9,.7),('Tongue length',float(np.ptp(tg[:,1])*1e3),75.0,4.8),('Tongue width',float(np.ptp(tg[:,0])*1e3),45.5,4.0),('Hyoid to hard palate',d(up,pns),65.0,7.6),('Hyoid to pharyngeal wall',(f(L['pos'],back[1])-back[0])*1e3,28.9,3.4),
       ('Airway depth behind the palate',ap(zh),8.6,2.0),('Airway depth at the uvula',ap(zl),5.6,1.5),('Airway depth behind the tongue',ap(zr),12.0,2.5),('Airway width behind the palate',ll(zh),19.7,2.7),('Airway width at the uvula',ll(zl),17.9,5.4),('Airway width behind the tongue',ll(zr),22.1,7.5)]
    return [dict(name=n,value=round(float(v),1),mean=m,sd=s,ok=bool(abs(v-m)<=2*s)) for n,v,m,s in M]
if __name__=='__main__':
    r=dict(deviation=main(sys.argv[1] if len(sys.argv)>1 else WORK+'anatomy.glb'),anatomy=anatomy()); out=sys.argv[2] if len(sys.argv)>2 else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','src','data','atlas.json'); json.dump(r,open(out,'w'),indent=1)
    print(r['deviation']); [print(f"{'ok ' if q['ok'] else 'OUT'} {q['name']}: {q['value']} (healthy men {q['mean']} +- {q['sd']})") for q in r['anatomy']]
