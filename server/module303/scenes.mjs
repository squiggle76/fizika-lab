// Stage descriptions for teaching. One scene per logical board action.
const scene=(points,edges=[],arcs=[],extra={})=>({points,edges,arcs,...extra});
const arc=(a,b,label='')=>({a,b,label});
const abc={A:210,B:90,C:330}, ac={A:30,C:130}, o={...ac,O:null}, ins={...ac,B:260}, alt={...ac,M:80};
export const scenes={
 triangle:[scene(abc,['AB','BC','CA'],[],{circle:false,text:'Розглянь трикутник ABC.'}),scene(abc,['AB','BC','CA'],[],{text:'Проведемо коло через три вершини.'}),scene(abc,['AB','BC','CA'],[],{highlight:['A','B','C'],text:'Усі три вершини лежать на колі.'})],
 arcs:[scene(ac),scene(ac,['AC']),scene(ac,['AC'],[arc(30,130)]),scene(ac,['AC'],[arc(30,130,'100°'),arc(130,390,'260°')],{text:'Разом 360°.'})],
 central:[scene(o),scene(o,['OA','OC']),scene(o,['OA','OC'],[],{marks:[{vertex:'O',ends:'AC',label:'100°'}]}),scene(o,['OA','OC'],[arc(30,130,'100°')],{marks:[{vertex:'O',ends:'AC',label:'100°'}]})],
 intercept:[scene(ins),scene(ins,['BA','BC']),scene(ins,['BA','BC'],[],{highlight:['B']}),scene(ins,['BA','BC'],[arc(30,130)],{highlight:['B']}),scene(alt,['MA','MC'],[arc(130,390)],{highlight:['M'],text:'Вершина тепер на іншій дузі. Потрібна дуга змінилася.'})],
 theorem:[scene(ac,[],[arc(30,130,'100°')]),scene(ins,['BA','BC'],[arc(30,130,'100°')]),scene(ins,['BA','BC'],[arc(30,130,'100°')],{marks:[{vertex:'B',ends:'AC',label:'50°'}]}),scene(alt,['MA','MC'],[arc(130,390,'260°')],{marks:[{vertex:'M',ends:'AC',label:'130°'}]})],
 equal:[scene({A:30,B:100,C:210,D:280},['AB','CD'],[],{equal:['AB','CD']}),scene({A:30,B:100,C:210,D:280},['AB','CD'],[arc(30,100),arc(210,280)],{equal:['AB','CD']}),scene(abc,['AB','BC','CA'],[],{equal:['AB','BC','CA']}),scene(abc,['AB','BC','CA'],[arc(90,210),arc(210,330),arc(330,450)],{equal:['AB','BC','CA'],text:'Три рівні дуги разом становлять 360°.'})],
 ratio:[scene({A:30,C:120},[],[arc(30,120,'90°')]),scene({A:30,M:90,C:120},[],[arc(30,90),arc(90,120)]),scene({A:30,N:60,M:90,C:120},[],[arc(30,60),arc(60,90),arc(90,120)],{text:'Три рівні частини.'}),scene({A:30,M:90,C:120},[],[arc(30,90,'60°'),arc(90,120,'30°')],{text:'90° : 3 = 30°.'})],
 final:[scene({...abc,M:290},['AB','BC','CA'],[],{equal:['AB','BC','CA']}),scene({...abc,M:290},['AB','BC','CA','AM','MC'],[],{equal:['AB','BC','CA']})]
};
