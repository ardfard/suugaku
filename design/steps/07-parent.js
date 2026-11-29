const ICONBTN="EVWKb", ICONBTN_ICON="Azbbw"
const H = (o)=>({type:"text",fontFamily:"$font-head",fill:"$ink",...o})
const B = (o)=>({type:"text",fontFamily:"$font-body",fill:"$ink-2",...o})
pd = Insert(document,{type:"frame",name:"Area Orang Tua",x:0,y:5110,width:1440,height:1000,clip:true,fill:"$bg",layout:"vertical",theme:{stage:"remaja"},placeholder:true})
const top = Insert(pd,{type:"frame",name:"TopBar",width:"fill_container",padding:[16,32],gap:16,alignItems:"center",stroke:"$line",strokeWidth:{bottom:1},fill:"$surface"})
Insert(top,{type:"ref",ref:ICONBTN,name:"Back",width:40,height:40,descendants:{[ICONBTN_ICON]:{icon:"arrow-left",width:20,height:20}}})
Insert(top,H({name:"T",content:"Area Orang Tua",fontSize:20,fontWeight:"700"}))
Insert(top,{type:"frame",name:"Spacer",width:"fill_container",height:1})
const tabs = Insert(top,{type:"frame",name:"ProfileTabs",gap:4,padding:4,cornerRadius:10,fill:"$surface-2"})
for (const [n,on] of [["🦊 Raka · Kelas 2",true],["🐼 Tamu · Kelas 5",false]]) { const t = Insert(tabs,{type:"frame",name:"Tab",padding:[8,14],cornerRadius:8,fill:on?"$surface":"$surface-2"}); Insert(t,B({name:"L",content:n,fontSize:14,fontWeight:"600",fill:on?"$ink":"$ink-2"})) }
const lock = Insert(top,{type:"frame",name:"Lock",gap:6,padding:[8,12],cornerRadius:8,stroke:"$line",strokeWidth:1,alignItems:"center"})
Insert(lock,{type:"icon",name:"I",library:"lucide",icon:"lock",width:16,height:16,fill:"$ink-2"})
Insert(lock,B({name:"L",content:"Kunci",fontSize:14,fontWeight:"600"}))

const body = Insert(pd,{type:"frame",name:"Body",width:"fill_container",height:"fill_container",layout:"vertical",padding:32,gap:24})
const kpis = Insert(body,{type:"frame",name:"KPIs",width:"fill_container",gap:16})
for (const [l,v,s,c] of [["Hari aktif (30 hari)","18","+4 dari bulan lalu","$success"],["Soal dikerjakan","412","79% benar di percobaan pertama","$ink-2"],["Rentetan","5 hari","terpanjang 9 hari","$ink-2"],["Ulangan jatuh tempo","6","muncul di Latihan Harian","$warn"]]) {
  const k = Insert(kpis,{type:"frame",name:"KPI "+l,width:"fill_container",layout:"vertical",gap:6,padding:20,cornerRadius:"$radius",fill:"$surface",stroke:"$line",strokeWidth:1})
  Insert(k,B({name:"L",content:l,fontSize:13,fontWeight:"600"}))
  Insert(k,H({name:"V",content:v,fontSize:30,fontWeight:"700"}))
  Insert(k,B({name:"S",content:s,fontSize:13,fill:c}))
}
const row = Insert(body,{type:"frame",name:"Row",width:"fill_container",height:"fill_container",gap:24})
const sm = Insert(row,{type:"frame",name:"SkillMap",width:"fill_container",height:"fill_container",layout:"vertical",gap:14,padding:24,cornerRadius:"$radius",fill:"$surface",stroke:"$line",strokeWidth:1})
const smh = Insert(sm,{type:"frame",name:"Head",width:"fill_container",justifyContent:"space_between",alignItems:"center"})
const smt = Insert(smh,{type:"frame",name:"T",layout:"vertical",gap:2})
Insert(smt,H({name:"T",content:"Peta keterampilan",fontSize:18,fontWeight:"700"}))
Insert(smt,B({name:"S",content:"Penguasaan per bidang dan level",fontSize:13}))
const scale = Insert(smh,{type:"frame",name:"Scale",gap:4,alignItems:"center"})
Insert(scale,B({name:"L",content:"0%",fontSize:12}))
for (const o of [0.15,0.35,0.6,0.85,1]) Insert(scale,{type:"rectangle",name:"Sw",width:18,height:12,cornerRadius:3,fill:"$sky",opacity:o})
Insert(scale,B({name:"R",content:"100%",fontSize:12}))
const lvh = Insert(sm,{type:"frame",name:"LevelHead",width:"fill_container",gap:6})
Insert(lvh,{type:"frame",name:"Sp",width:170,height:1})
for (let l=1;l<=12;l++) { const c = Insert(lvh,{type:"frame",name:"L",width:"fill_container",justifyContent:"center"}); Insert(c,B({name:"T",content:String(l),fontSize:12,fontWeight:"600",fill:"$ink-3"})) }
const data = [["Bilangan","sky",[1,0.45,0,0.1]],["Berhitung & Aljabar","coral",[0.95,0.4]],["Pola & Barisan","violet",[1,0.4]],["Geometri","teal",[0.4,0.05]],["Kombinatorika","amber",[0.2,0]],["Logika & Teka-teki","pink",[0.9,0.1]],["Pengukuran","lime",[0.5,0]]]
for (const [n,c,vals] of data) {
  const r = Insert(sm,{type:"frame",name:"R "+n,width:"fill_container",gap:6,alignItems:"center"})
  const lb = Insert(r,{type:"frame",name:"Label",width:170,gap:8,alignItems:"center"})
  Insert(lb,{type:"ellipse",name:"D",width:10,height:10,fill:"$"+c})
  Insert(lb,B({name:"N",content:n,fontSize:14,fontWeight:"600",fill:"$ink"}))
  for (let l=1;l<=12;l++) {
    const v = vals[l-1]
    const has = v!==undefined
    Insert(r,{type:"rectangle",name:"C"+l,width:"fill_container",height:40,cornerRadius:6,fill:has?"$"+c:"$surface-2",opacity:has?Math.max(0.12,v):1,stroke:has?undefined:"$line",strokeWidth:has?0:1})
  }
}
Insert(sm,B({name:"Note",content:"Sel abu-abu = konten belum tersedia atau belum dicoba. Klik sel untuk melihat detail unit.",fontSize:12,fill:"$ink-3"}))

const side = Insert(row,{type:"frame",name:"Side",width:420,height:"fill_container",layout:"vertical",gap:24})
const weak = Insert(side,{type:"frame",name:"Weak",width:"fill_container",layout:"vertical",gap:12,padding:24,cornerRadius:"$radius",fill:"$surface",stroke:"$line",strokeWidth:1})
Insert(weak,H({name:"T",content:"Perlu perhatian",fontSize:18,fontWeight:"700"}))
for (const [t,u,c,x] of [["Menghitung segitiga dalam gambar","Geometri · L1","teal","3× salah"],["Timbangan seimbang (2 langkah)","Logika · L2","pink","2× salah"],["Membaca jam setengah","Pengukuran · L1","lime","2× salah"]]) {
  const r = Insert(weak,{type:"frame",name:"Item",width:"fill_container",gap:12,padding:[10,0],alignItems:"center",stroke:"$line",strokeWidth:{bottom:1}})
  Insert(r,{type:"rectangle",name:"Bar",width:4,height:36,cornerRadius:2,fill:"$"+c})
  const tx = Insert(r,{type:"frame",name:"Tx",layout:"vertical",gap:2,width:"fill_container"})
  Insert(tx,B({name:"T",content:t,fontSize:14,fontWeight:"600",fill:"$ink"}))
  Insert(tx,B({name:"U",content:u,fontSize:12,fill:"$ink-3"}))
  Insert(r,B({name:"X",content:x,fontSize:12,fontWeight:"600",fill:"$warn"}))
}
const act = Insert(side,{type:"frame",name:"Activity",width:"fill_container",height:"fill_container",layout:"vertical",gap:12,padding:24,cornerRadius:"$radius",fill:"$surface",stroke:"$line",strokeWidth:1})
Insert(act,H({name:"T",content:"Aktivitas 14 hari",fontSize:18,fontWeight:"700"}))
const bars = Insert(act,{type:"frame",name:"Bars",width:"fill_container",height:"fill_container",gap:6,alignItems:"end"})
for (const v of [12,0,18,22,10,0,0,15,20,25,9,14,30,16]) Insert(bars,{type:"rectangle",name:"B",width:"fill_container",height:Math.max(4,v*4),cornerRadius:4,fill:v?"$sky":"$surface-2"})
Insert(act,B({name:"Cap",content:"Menit belajar per hari",fontSize:12,fill:"$ink-3"}))
Update(pd,{placeholder:false})
Get(pd,(n,c)=>c.problems && Print(n.name,"|",c.parentCtx?.node.name,"|",c.problems))
Export([pd],"png","./exports")
