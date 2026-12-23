"""Step 5. Compose the midsagittal section from atlas cross-sections plus authored outlines (relaxed soft palate, airway lumen)."""
import os
WORK=os.environ.get('SLEEPTWIN_WORK','./work').rstrip('/')+'/'; VENDOR=os.environ.get('SLEEPTWIN_VENDOR','./vendor').rstrip('/')+'/'; os.makedirs(WORK,exist_ok=True)
import pickle,numpy as np,trimesh
from shapely.geometry import Polygon,MultiPolygon,LineString,box,Point
from shapely.ops import unary_union,polygonize,snap
from shapely import set_precision
from scipy.interpolate import PchipInterpolator,splprep,splev
W=WORK
raw=pickle.load(open(W+'raw.pkl','rb')); sk=np.load(W+'skin.npz')
def sect(v,f,x,heal=5e-4):
    m=trimesh.Trimesh(v,f,process=False)
    s=trimesh.intersections.mesh_plane(m,[1,0,0],[x,0,0])[:,:,1:]
    ls=[LineString(np.round(a,5)) for a in s if np.hypot(*(a[0]-a[1]))>2e-5]
    if not ls: return Polygon()
    def fill(g): return unary_union([Polygon(q.exterior) for q in getattr(g,'geoms',[g]) if q.geom_type=='Polygon'])
    r=heal; u=unary_union(ls)
    P=fill(u.buffer(r,quad_segs=3)).buffer(-r,quad_segs=3)
    return P.simplify(4e-5)
def S(*names,x=0.0006,smooth=0):
    P=unary_union([sect(*raw[n],x) for n in names if n in raw])
    if smooth: P=P.buffer(smooth).buffer(-2*smooth).buffer(smooth)
    return P
def spl(pts,n=80,closed=False,k=3):
    p=np.array(pts,float)
    if closed: p=np.vstack([p,p[:1]])
    t,_=splprep(p.T,s=0,per=closed,k=k); return np.array(splev(np.linspace(0,1,n),t)).T
clip=box(-.2,1.30,.2,1.75)
# ---------- skin silhouette
skin=sect(sk['v'],sk['f'],0.0012,.002); skin=max(getattr(skin,'geoms',[skin]),key=lambda p:p.area).intersection(clip)
skin=skin.buffer(.004).buffer(-.004)
# ---------- lumen outlines (metres). a: anterior wall, p: posterior wall, ordered cranial->caudal
# nasopharynx / velopharynx / oropharynx / laryngeal inlet / subglottis / trachea
ant=[(-.0415,1.5790),(-.0400,1.5700),(-.0375,1.5620),(-.0325,1.5548),(-.0255,1.5478),(-.0205,1.5400),(-.0178,1.5310),(-.0172,1.5235),
     (-.0195,1.5180),(-.0212,1.5120),(-.0212,1.5050),(-.0225,1.4970),(-.0240,1.4890),(-.0238,1.4820),(-.0225,1.4770),(-.0212,1.4735),(-.0198,1.4680),(-.0185,1.4610),(-.0168,1.4540)]
pos=[(-.0230,1.5880),(-.0150,1.5790),(-.0118,1.5680),(-.0112,1.5560),(-.0116,1.5478),(-.0117,1.5390),(-.0112,1.5310),(-.0104,1.5235),
     (-.0099,1.5180),(-.0094,1.5120),(-.0087,1.5050),(-.0085,1.4970),(-.0090,1.4890),(-.0092,1.4820),(-.0090,1.4770),(-.0088,1.4735),(-.0076,1.4680),(-.0062,1.4610),(-.0042,1.4540)]
TM=trimesh.Trimesh(*raw['Trachea'],process=False)
for z in np.arange(1.445,1.36,-.0085):
    s=trimesh.intersections.mesh_plane(TM,[0,0,1],[0,0,z]).reshape(-1,3)
    yc=(s[:,1].min()+s[:,1].max())/2; h=(s[:,1].max()-s[:,1].min())/2-.0020
    ant.append((yc-h,z)); pos.append((yc+h,z))
ant=np.array(ant); pos=np.array(pos)
if __name__=='__main__':
    lum=Polygon(np.vstack([spl(ant,200),spl(pos,200)[::-1]])).buffer(0)
    # nasal fossa just off the septum: floor on the hard palate, roof under the cribriform plate
    nasal=Polygon([(-.1040,1.5478),(-.0950,1.5468),(-.0912,1.5528),(-.0800,1.5556),(-.0600,1.5563),(-.0445,1.5563),(-.0300,1.5562),(-.0200,1.5620),(-.0240,1.5860),(-.0330,1.5885),(-.0440,1.5905),(-.0600,1.5945),(-.0720,1.5945),(-.0800,1.5905),(-.0880,1.5815),(-.0955,1.5710),(-.1030,1.5600),(-.1062,1.5535)]).buffer(-.0022).buffer(.0044).buffer(-.0022)
    lum=unary_union([lum,nasal]).buffer(.004).buffer(-.004)
    # relaxed velum: from posterior nasal spine, hangs against tongue base
    pns=(-.044,1.5505)
    vtop=spl([(-.0480,1.5548),(-.0400,1.5545),(-.0330,1.5528),(-.0265,1.5470),(-.0214,1.5392),(-.0186,1.5310),(-.0178,1.5240),(-.0188,1.5190)],90)
    vbot=spl([(-.0480,1.5478),(-.0410,1.5463),(-.0350,1.5436),(-.0298,1.5386),(-.0258,1.5320),(-.0232,1.5262),(-.0214,1.5212),(-.0194,1.5186)],90)
    velum=Polygon(np.vstack([vtop,vbot[::-1]])).buffer(0).buffer(.0004)
    tongue=S('Tongue',x=.0012)
    # atlas tongue, lowered 1.5 mm at dorsum contact so the velum rests on it, extended to the vallecula and floor of mouth
    tongue=tongue.buffer(.002).buffer(-.002); tongue=max(getattr(tongue,'geoms',[tongue]),key=lambda p:p.area)
    root=Polygon([(-.066,1.512),(-.024,1.522),(-.0222,1.512),(-.0240,1.5025),(-.0275,1.4990),(-.034,1.5005),(-.036,1.508),(-.064,1.509)])
    tongue=unary_union([tongue,root]).difference(velum.buffer(.0006)).buffer(.0015).buffer(-.003).buffer(.0015)
    tongue=max(getattr(tongue,'geoms',[tongue]),key=lambda p:p.area)
    epi=S('Epiglottis').buffer(.0006)
    hyoid=S('Hyoid bone'); 
    genio=S('Geniohyoid muscle.l','Mylohyoid muscle.l',x=.002).buffer(.001)
    gg=S('Genioglossus muscle.l',x=.003,smooth=.001).intersection(tongue.buffer(-.001))
    maxil=unary_union([S('Maxilla.l','Palatine bone.l',x=.0022)])
    mandible=S('Mandible',x=.0012)
    teethU=S('Upper medial incisor.l',x=.0045); teethL=S('Lower medial incisor.l',x=.003)
    calv=S('Frontal bone','Parietal bone.l','Occipital bone',x=.0035); sph=S('Sphenoid bone',x=.0035)
    ethm=S('Ethmoid bone',x=.0006)
    skull=unary_union([calv,sph])
    base=Polygon([(-.078,1.607),(-.060,1.6035),(-.036,1.6065),(-.012,1.6000),(-.002,1.5850),(.012,1.5620),(.047,1.5570),(.075,1.575),(.15,1.60),(.15,1.75),(-.15,1.75),(-.15,1.61)])
    cavity=calv.convex_hull.buffer(-.0072).intersection(base).difference(skull)
    cavity=max(getattr(cavity,'geoms',[cavity]),key=lambda p:p.area)
    sinuses=unary_union([S('Sinus of sphenoid bone',x=.004),S('Sinus of frontal bone',x=.006)])
    verts=[(n,S(n,x=.0006)) for n in raw if n.startswith(('Vertebra C','Vertebra T','Atlas','Axis'))]
    discs=unary_union([S(n) for n in raw if n.startswith('Intervertebral disc') and ' L' not in n])
    cord=S('White matter of spinal cord',x=.0032); med=S('Medulla oblongata.l',x=.0012); pons=S('Pons.l',x=.0012); mid=S('Midbrain.l',x=.0012)
    cereb=S(*[n for n in raw if ('vermis' in n or n in('Central lobule','Lingula of cerebellum','Anterior quadrangular lobule.l','Superior semilunar lobule.l'))],x=.0015).buffer(.0065).buffer(-.0055)
    cc=S('Corpus callosum',x=.0015); v4=S('Fourth ventricle')
    thal=S('Thalamus.l',x=.004)
    # laryngeal framework
    thy=S('Thyroid cartilage'); cri=S('Cricoid cartilage'); 
    ary=S('Transverse arytenoid muscle','Arytenoid cartilage.l',x=.0045).union(S('Transverse arytenoid muscle')).buffer(.0008)
    trw=Polygon(np.vstack([spl(ant,200),spl(pos,200)[::-1]])).buffer(.0020).intersection(box(-.1,1.2,.1,1.458)).difference(lum)
    # oesophagus: collapsed slit behind the trachea
    oes=S('Oesophagus',x=.003).buffer(.0008)
    constrict=Polygon(np.vstack([spl(pos,200),(spl(pos,200)+[.0032,0])[::-1]])).buffer(0).intersection(box(-.1,1.458,.1,1.572))
    man=S('Manubrium of sternum')
    gland=S('Thyroid gland')
    # oral cavity slit between tongue and palate + vestibule behind lips
    oralslit=Polygon([(-.081,1.526),(-.078,1.533),(-.072,1.5385),(-.060,1.5420),(-.049,1.5432),(-.040,1.5424),(-.033,1.5395),(-.029,1.5365),(-.029,1.534),(-.036,1.5375),(-.050,1.5395),(-.064,1.5372),(-.0745,1.530),(-.0785,1.5245)])
    oralslit=oralslit.difference(tongue).difference(velum).difference(maxil).difference(teethU).difference(teethL)
    vallec=Polygon([(-.0215,1.5095),(-.0245,1.5015),(-.0268,1.4990),(-.0252,1.4955),(-.0238,1.4990),(-.0210,1.5085)])
    air=unary_union([lum,vallec]).buffer(.0003).difference(velum).difference(tongue).difference(epi).difference(maxil.buffer(.001))
    air=air.buffer(-.0002).buffer(.0004)
    air=unary_union([g for g in getattr(air,'geoms',[air]) if g.area>4e-6])
    bones=unary_union([maxil,mandible,skull,ethm,teethU,teethL]+[p for _,p in verts])
    posterior=Polygon([(.030,1.555),(.02,1.52),(.03,1.44),(.05,1.40),(.09,1.33),(.12,1.33),(.11,1.41),(.082,1.47),(.078,1.53),(.085,1.58),(.045,1.562)])
    nuchal=posterior.intersection(skin.buffer(-.012)).difference(cavity).difference(bones)
    lips=unary_union([Polygon([(-.0985,1.5290),(-.090,1.5290),(-.089,1.5445),(-.0975,1.5440)]),Polygon([(-.0985,1.5272),(-.088,1.5272),(-.086,1.512),(-.094,1.514)])]).intersection(skin.buffer(-.0022)).difference(bones)
    L=[]
    def add(name,group,p,sub=()):
        for q in sub: p=p.difference(q)
        p=p.buffer(0)
        def ch(r):
            c=np.array(r.coords)[:-1]
            if len(c)<4: return c
            n=np.roll(c,-1,0); return np.stack([.75*c+.25*n,.25*c+.75*n],1).reshape(-1,2)
        ps=[Polygon(ch(g.exterior),[ch(h) for h in g.interiors]).buffer(0) for g in getattr(p,'geoms',[p]) if g.geom_type=='Polygon' and g.area>6e-7]
        ps=[h for g in ps for h in getattr(g,'geoms',[g]) if h.geom_type=='Polygon' and h.area>4e-7]
        if ps: L.append(dict(name=name,group=group,poly=MultiPolygon(ps)))
    add('Lateral wall mucosa','back',unary_union([air,velum,vallec,velum.buffer(.003)]).buffer(.0080).intersection(skin.buffer(-.001)))
    inner=skin.buffer(-.0024)
    add('Skin','skin',skin.difference(inner),[air])
    add('Soft tissue','fat',inner,[air,velum.buffer(.0009)])
    add('Nuchal muscles','muscle',nuchal); add('Lip muscles','muscle',lips,[air])
    add('Floor-of-mouth muscles','muscle2',genio,[mandible,hyoid])
    add('Brain','brain',cavity,[skull])
    add('Corpus callosum','white',cc); add('Thalamus','grey',thal)
    add('Cerebellum','cerebellum',cereb)
    add('Spinal cord','cord',cord.intersection(box(-.1,1.2,.2,1.55)))
    add('Medulla oblongata','stem',med); add('Pons','stem',pons); add('Midbrain','stem',mid)
    add('Fourth ventricle','csf',v4.intersection(cavity.buffer(.01)),[med,pons,cereb])
    add('Skull','bone',calv.union(sph).union(ethm.intersection(box(-.2,1.588,.2,1.7))),[air,sinuses]); add('Paranasal sinuses','air',sinuses)
    add('Hard palate','bone',maxil,[air]); add('Mandible','bone',mandible); add('Teeth','tooth',teethU.union(teethL))
    add('Nasal septal cartilage','cart',S('Lateral process of nasal septal cartilage.l','Major alar cartilage.l',x=.004),[air])
    for n,p in verts: add(n,'bone',p)
    add('Intervertebral discs','disc',discs)
    add('Pharyngeal constrictors','muscle',constrict,[air]+[p for _,p in verts])
    add('Oesophagus','oes',oes,[trw,lum])
    add('Oral cavity','air',oralslit)
    add('Thyroid cartilage','cart',thy,[air]); add('Cricoid cartilage','cart',cri,[air]); add('Arytenoid region','muscle2',ary,[air])
    add('Tracheal wall','cart',trw)
    add('Thyroid gland','gland',gland,[trw,thy,cri])
    add('Manubrium of sternum','bone',man)
    add('Hyoid bone','bone',hyoid)
    add('Tongue','tongue',tongue); add('Genioglossus','gg',gg)
    add('Epiglottis','epi',epi,[]); add('Soft palate and uvula','velum',velum,[maxil])
    pickle.dump(dict(layers=L,ant=ant,pos=pos,air=air,velum=velum,vtop=vtop,vbot=vbot,tongue=tongue,skin=skin,cavity=cavity),open(W+'section.pkl','wb'))
    print('section layers',len(L))
