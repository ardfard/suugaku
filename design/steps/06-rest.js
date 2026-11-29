const BTN="xMBFa", BTN_LABEL="H4hD9", BTN_ICON="kgVfg", BTN2="gBPTT", BTN2_LABEL="kLanf", BTN2_ICON="tpNRE", ICONBTN="EVWKb", ICONBTN_ICON="Azbbw", PROG="b7juTC", PROG_FILL="BObnJ"
const H = (o)=>({type:"text",fontFamily:"$font-head",fill:"$ink",...o})
const B = (o)=>({type:"text",fontFamily:"$font-body",fill:"$ink-2",...o})
Get(n=>n.type==="text" && n.content==="Kelas 2 · kamu" && Update(n.id,{content:"L2 · kamu"}))

const Y=4180
// Profile picker
pp = Insert(document,{type:"frame",name:"Pilih Profil",x:0,y:Y,width:1194,height:834,clip:true,fill:"$bg",layout:"vertical",theme:{stage:"sd"},justifyContent:"center",alignItems:"center",gap:48,placeholder:true})
const lg = Insert(pp,{type:"frame",name:"Logo",gap:12,alignItems:"center"})
const mk = Insert(lg,{type:"frame",name:"Mark",width:48,height:48,cornerRadius:14,fill:"$ink",justifyContent:"center",alignItems:"center"})
Insert(mk,H({name:"G",content:"数",fontFamily:"Noto Sans JP",fontSize:26,fontWeight:"700",fill:"#FFFFFF"}))
Insert(lg,H({name:"W",content:"Suugaku",fontSize:32,fontWeight:"600"}))
Insert(pp,H({name:"Q",content:"Siapa yang belajar hari ini?",fontSize:40,fontWeight:"600"}))
const prow = Insert(pp,{type:"frame",name:"Profiles",gap:32})
for (const [emo,name,grade,c] of [["🦊","Raka","Kelas 2","sky"],["🐼","Tamu","Kelas 5","teal"]]) {
  const p = Insert(prow,{type:"frame",name:"Profile "+name,layout:"vertical",gap:14,alignItems:"center",width:200})
  const a = Insert(p,{type:"frame",name:"Avatar",width:168,height:168,cornerRadius:84,fill:"$"+c+"-tint",stroke:"$"+c,strokeWidth:name==="Raka"?6:0,justifyContent:"center",alignItems:"center"})
  Insert(a,{type:"text",name:"E",content:emo,fontSize:84,fill:"$ink"})
  Insert(p,H({name:"N",content:name,fontSize:26,fontWeight:"600"}))
  Insert(p,B({name:"G",content:grade,fontSize:17,fontWeight:"700"}))
}
const add = Insert(prow,{type:"frame",name:"Add",layout:"vertical",gap:14,alignItems:"center",width:200})
const aa = Insert(add,{type:"frame",name:"Avatar",width:168,height:168,cornerRadius:84,stroke:"$line",strokeWidth:3,justifyContent:"center",alignItems:"center"})
Insert(aa,{type:"icon",name:"Plus",library:"lucide",icon:"plus",width:48,height:48,fill:"$ink-3"})
Insert(add,H({name:"N",content:"Tambah",fontSize:26,fontWeight:"600",fill:"$ink-3"}))
Insert(add,B({name:"G",content:"perlu PIN orang tua",fontSize:15}))
const par = Insert(pp,{type:"frame",name:"ParentLink",gap:8,alignItems:"center",padding:[10,16],cornerRadius:999,stroke:"$line",strokeWidth:2})
Insert(par,{type:"icon",name:"Lock",library:"lucide",icon:"lock",width:18,height:18,fill:"$ink-2"})
Insert(par,B({name:"T",content:"Area orang tua",fontSize:16,fontWeight:"700"}))
Update(pp,{placeholder:false})

// Unit page
un = Insert(document,{type:"frame",name:"Unit — SD",x:1294,y:Y,width:1194,height:834,clip:true,fill:"$bg",layout:"vertical",theme:{stage:"sd"},placeholder:true})
const uh = Insert(un,{type:"frame",name:"Header",width:"fill_container",layout:"vertical",gap:16,padding:[20,40,32,40],fill:"$violet-tint"})
const ut = Insert(uh,{type:"frame",name:"Top",gap:16,alignItems:"center",width:"fill_container"})
Insert(ut,{type:"ref",ref:ICONBTN,name:"Back",descendants:{[ICONBTN_ICON]:{icon:"arrow-left"}}})
Insert(ut,B({name:"Crumb",content:"Pola & Barisan  ›  Level 2",fontSize:17,fontWeight:"700",fill:"$violet"}))
const ub = Insert(uh,{type:"frame",name:"Info",gap:24,alignItems:"center",width:"fill_container"})
const ubd = Insert(ub,{type:"frame",name:"Badge",width:96,height:96,cornerRadius:28,fill:"$violet",justifyContent:"center",alignItems:"center"})
Insert(ubd,{type:"text",name:"E",content:"🔷",fontSize:48,fill:"#FFFFFF"})
const ui = Insert(ub,{type:"frame",name:"Texts",layout:"vertical",gap:6,width:"fill_container"})
Insert(ui,H({name:"T",content:"Barisan Bilangan",fontSize:40,fontWeight:"600"}))
Insert(ui,B({name:"D",content:"Temukan aturan tersembunyi: +2, +5, +10, dan lompatan lainnya.",fontSize:19,textGrowth:"fixed-width",width:"fill_container"}))
const comp = Insert(ui,{type:"frame",name:"Comps",gap:8})
for (const t of ["Kangaroo Pre-Ecolier","KMNR","SASMO"]) { const c = Insert(comp,{type:"frame",name:"Comp",padding:[4,10],cornerRadius:999,fill:"$surface"}); Insert(c,B({name:"T",content:t,fontSize:13,fontWeight:"700"})) }
const path = Insert(un,{type:"frame",name:"Path",width:"fill_container",height:"fill_container",layout:"vertical",gap:16,padding:[28,40]})
const lessons = [["1","Lompat Dua-dua","done",3],["2","Pola Bilangan","current",0],["3","Bilangan yang Hilang","todo",0]]
for (const [n,t,st,s] of lessons) {
  const r = Insert(path,{type:"frame",name:"Lesson "+n,width:"fill_container",gap:20,padding:20,cornerRadius:"$radius",fill:"$surface",stroke:st==="current"?"$violet":"$line",strokeWidth:st==="current"?3:2,alignItems:"center"})
  const num = Insert(r,{type:"frame",name:"Num",width:56,height:56,cornerRadius:28,fill:st==="done"?"$violet":st==="current"?"$violet-tint":"$surface-2",justifyContent:"center",alignItems:"center"})
  if (st==="done") Insert(num,{type:"icon",name:"C",library:"lucide",icon:"check",width:28,height:28,fill:"#FFFFFF"})
  else Insert(num,H({name:"N",content:n,fontSize:24,fontWeight:"600",fill:st==="current"?"$violet":"$ink-3"}))
  const tx = Insert(r,{type:"frame",name:"Text",layout:"vertical",gap:4,width:"fill_container"})
  Insert(tx,H({name:"T",content:t,fontSize:24,fontWeight:"600"}))
  Insert(tx,B({name:"S",content:"5 langkah · 10 soal latihan",fontSize:16}))
  const st3 = Insert(r,{type:"frame",name:"Stars",gap:2})
  for (let i=0;i<3;i++) Insert(st3,{type:"icon",name:"S"+i,library:"Material Symbols Rounded",icon:"star",weight:700,width:26,height:26,fill:i<s?"$star":"$line"})
  if (st==="current") Insert(r,{type:"ref",ref:BTN,name:"Go",fill:"$violet",descendants:{[BTN_LABEL]:{content:"Lanjut"}}})
}
const ch = Insert(path,{type:"frame",name:"Challenge",width:"fill_container",gap:20,padding:20,cornerRadius:"$radius",fill:"$ink",alignItems:"center"})
const tro = Insert(ch,{type:"frame",name:"Icon",width:56,height:56,cornerRadius:28,fill:"$star",justifyContent:"center",alignItems:"center"})
Insert(tro,{type:"icon",name:"T",library:"lucide",icon:"trophy",width:28,height:28,fill:"$ink"})
const chx = Insert(ch,{type:"frame",name:"Text",layout:"vertical",gap:4,width:"fill_container"})
Insert(chx,H({name:"T",content:"Tantangan Barisan",fontSize:24,fontWeight:"600",fill:"#FFFFFF"}))
Insert(chx,B({name:"S",content:"10 soal gaya lomba · nilai 3, 4, 5 poin",fontSize:16,fill:"#C9D0E4"}))
Insert(ch,{type:"ref",ref:BTN,name:"Go",fill:"$surface",descendants:{[BTN_LABEL]:{content:"Coba",fill:"$ink"},[BTN_ICON]:{fill:"$ink"}}})
Update(un,{placeholder:false})

// Lesson step
ls = Insert(document,{type:"frame",name:"Pelajaran — SD (contoh)",x:2588,y:Y,width:1194,height:834,clip:true,fill:"$bg",layout:"vertical",theme:{stage:"sd"},placeholder:true})
const lt = Insert(ls,{type:"frame",name:"TopBar",width:"fill_container",padding:[20,40],gap:20,alignItems:"center"})
Insert(lt,{type:"ref",ref:ICONBTN,name:"Close",descendants:{[ICONBTN_ICON]:{icon:"x"}}})
const seg = Insert(lt,{type:"frame",name:"Steps",gap:8,width:"fill_container"})
for (let i=0;i<5;i++) Insert(seg,{type:"rectangle",name:"Seg"+i,width:"fill_container",height:12,cornerRadius:6,fill:i<2?"$violet":i===2?"$violet-tint":"$surface-2"})
Insert(lt,{type:"ref",ref:ICONBTN,name:"Read",fill:"$sky-tint",stroke:"$sky-tint"})
const lm = Insert(ls,{type:"frame",name:"Main",width:"fill_container",height:"fill_container",layout:"vertical",gap:28,padding:[16,140],alignItems:"center"})
const tag = Insert(lm,{type:"frame",name:"StepTag",gap:8,padding:[6,14],cornerRadius:999,fill:"$amber-tint",alignItems:"center"})
Insert(tag,{type:"icon",name:"I",library:"lucide",icon:"eye",width:18,height:18,fill:"$amber"})
Insert(tag,B({name:"T",content:"CONTOH",fontSize:14,fontWeight:"700",letterSpacing:1.2,fill:"#8A5A00"}))
Insert(lm,H({name:"Title",content:"Berapa bilangan berikutnya?",fontSize:"$fs-question",fontWeight:"600"}))
const nl = Insert(lm,{type:"frame",name:"NumberRow",gap:14,alignItems:"center",padding:[24,32],cornerRadius:28,fill:"$surface",stroke:"$line",strokeWidth:2})
const seq = ["3","5","7","9","?"]
seq.forEach((v,i)=>{
  const c = Insert(nl,{type:"frame",name:"N"+i,width:84,height:84,cornerRadius:20,fill:v==="?"?"$violet-tint":"$surface-2",stroke:v==="?"?"$violet":"$surface-2",strokeWidth:3,justifyContent:"center",alignItems:"center"})
  Insert(c,H({name:"V",content:v,fontSize:38,fontWeight:"600",fill:v==="?"?"$violet":"$ink"}))
  if (i<seq.length-1) { const j = Insert(nl,{type:"frame",name:"Jump",padding:[4,8],cornerRadius:999,fill:"$violet-tint"}); Insert(j,B({name:"T",content:"+2",fontSize:16,fontWeight:"700",fill:"$violet"})) }
})
const sol = Insert(lm,{type:"frame",name:"Solution",width:"fill_container",layout:"vertical",gap:14})
for (const [i,t,on] of [["1","Lihat jarak antar bilangan: 3 → 5 → 7 → 9.",true],["2","Setiap kali bertambah 2.",true],["3","Jadi setelah 9 adalah 9 + 2 = 11.",false]]) {
  const r = Insert(sol,{type:"frame",name:"Step "+i,width:"fill_container",gap:16,alignItems:"center",opacity:on?1:0.35})
  const n = Insert(r,{type:"frame",name:"N",width:40,height:40,cornerRadius:20,fill:"$violet",justifyContent:"center",alignItems:"center"})
  Insert(n,H({name:"T",content:i,fontSize:18,fontWeight:"600",fill:"#FFFFFF"}))
  Insert(r,B({name:"T",content:t,fontSize:24,fill:"$ink",textGrowth:"fixed-width",width:"fill_container"}))
}
const lb = Insert(ls,{type:"frame",name:"ActionBar",width:"fill_container",padding:[20,40],justifyContent:"space_between",alignItems:"center",stroke:"$line",strokeWidth:{top:2},fill:"$surface"})
Insert(lb,{type:"ref",ref:BTN2,name:"Back",descendants:{[BTN2_LABEL]:{content:"Kembali"},[BTN2_ICON]:{icon:"arrow-left",fill:"$ink-2"}}})
Insert(lb,{type:"ref",ref:BTN,name:"Next",width:260,descendants:{[BTN_LABEL]:{content:"Langkah berikutnya"}}})
Update(ls,{placeholder:false})

Export([pp,un,ls],"png","./exports")
