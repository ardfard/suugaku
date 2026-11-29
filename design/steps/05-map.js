const BTN="xMBFa", BTN_LABEL="H4hD9", BTN_ICON="kgVfg", BTN2="gBPTT", BTN2_LABEL="kLanf", BTN2_ICON="tpNRE", ICONBTN="EVWKb", ICONBTN_ICON="Azbbw"
const H = (o)=>({type:"text",fontFamily:"$font-head",fill:"$ink",...o})
const B = (o)=>({type:"text",fontFamily:"$font-body",fill:"$ink-2",...o})
Get(n=>n.name==="Input" && n.type==="frame" && Update(n.id,{height:56}))

map = Insert(document,{type:"frame",name:"Peta Kurikulum",x:0,y:3180,width:1440,height:900,clip:true,fill:"$bg",layout:"vertical",theme:{stage:"sd"},placeholder:true})
const top = Insert(map,{type:"frame",name:"TopBar",width:"fill_container",padding:[20,40],gap:16,alignItems:"center"})
Insert(top,{type:"ref",ref:ICONBTN,name:"Back",descendants:{[ICONBTN_ICON]:{icon:"arrow-left"}}})
const tt = Insert(top,{type:"frame",name:"Titles",layout:"vertical",gap:2,width:"fill_container"})
Insert(tt,H({name:"Title",content:"Peta Kurikulum",fontSize:30,fontWeight:"600"}))
Insert(tt,B({name:"Sub",content:"Dari kelas 1 SD sampai kelas 12 SMA. Semua level boleh dicoba!",fontSize:17}))
const leg = Insert(top,{type:"frame",name:"Legend",gap:16,alignItems:"center"})
for (const [lab,f,s] of [["Belum mulai","$surface","$line"],["Sedang","$sky-tint","$sky"],["Dikuasai","$sky","$sky"],["Segera hadir","$bg","$line"]]) {
  const r = Insert(leg,{type:"frame",name:"Key "+lab,gap:6,alignItems:"center"})
  Insert(r,{type:"rectangle",name:"Swatch",width:18,height:18,cornerRadius:5,fill:f,stroke:s,strokeWidth:2})
  Insert(r,B({name:"L",content:lab,fontSize:14,fontWeight:"700"}))
}

const body = Insert(map,{type:"frame",name:"Grid",width:"fill_container",height:"fill_container",layout:"vertical",padding:[8,40,32,40],gap:8})
const CELL=72, LABELW=210
const stages = [["SD Awal","Kelas 1–3",[1,2,3]],["SD Akhir","Kelas 4–6",[4,5,6]],["SMP","Kelas 7–9",[7,8,9]],["SMA","Kelas 10–12",[10,11,12]]]
const hdr = Insert(body,{type:"frame",name:"StageHeader",width:"fill_container",gap:16})
Insert(hdr,{type:"frame",name:"Spacer",width:LABELW,height:1})
for (const [n,k] of stages) {
  const g = Insert(hdr,{type:"frame",name:"Stage "+n,width:"fill_container",layout:"vertical",gap:6,padding:[0,0,8,0],stroke:"$line",strokeWidth:{bottom:2}})
  Insert(g,H({name:"Name",content:n,fontSize:18,fontWeight:"600"}))
  Insert(g,B({name:"Grades",content:k,fontSize:13,fontWeight:"700"}))
}
const lv = Insert(body,{type:"frame",name:"LevelHeader",width:"fill_container",gap:16})
Insert(lv,{type:"frame",name:"Spacer",width:LABELW,height:1})
for (const [n,,ls] of stages) {
  const g = Insert(lv,{type:"frame",name:"Levels "+n,width:"fill_container",gap:8})
  for (const l of ls) {
    const c = Insert(g,{type:"frame",name:"L"+l,width:"fill_container",height:28,cornerRadius:8,fill:l===2?"$ink":"$bg",justifyContent:"center",alignItems:"center"})
    Insert(c,B({name:"T",content:l===2?"Kelas 2 · kamu":"L"+l,fontSize:13,fontWeight:"700",fill:l===2?"#FFFFFF":"$ink-3"}))
  }
}
const domains = [
  ["sky","🔢","Bilangan",{1:"done",2:"mid",4:"new",10:"new"}],
  ["coral","➕","Berhitung & Aljabar",{1:"done",2:"mid",7:"new"}],
  ["violet","🔷","Pola & Barisan",{1:"done",2:"mid"}],
  ["teal","🔺","Geometri",{1:"mid",2:"new"}],
  ["amber","🎲","Kombinatorika",{1:"new",2:"new"}],
  ["pink","🧩","Logika & Teka-teki",{1:"done",2:"new"}],
  ["lime","⏰","Pengukuran",{1:"mid",2:"new"}]
]
for (const [c,emo,name,st] of domains) {
  const row = Insert(body,{type:"frame",name:"Row "+name,width:"fill_container",gap:16,alignItems:"center"})
  const lab = Insert(row,{type:"frame",name:"Label",width:LABELW,gap:10,alignItems:"center"})
  const b = Insert(lab,{type:"frame",name:"Badge",width:40,height:40,cornerRadius:12,fill:"$"+c+"-tint",justifyContent:"center",alignItems:"center"})
  Insert(b,{type:"text",name:"E",content:emo,fontSize:20,fill:"$ink"})
  Insert(lab,H({name:"N",content:name,fontSize:16,fontWeight:"600",textGrowth:"fixed-width",width:"fill_container",lineHeight:1.1}))
  for (const [sn,,ls] of stages) {
    const g = Insert(row,{type:"frame",name:"Cells "+sn,width:"fill_container",gap:8})
    for (const l of ls) {
      const s = st[l]
      const fill = s==="done"?"$"+c : s==="mid"?"$"+c+"-tint" : s==="new"?"$surface":"$bg"
      const stroke = s==="done"||s==="mid" ? "$"+c : "$line"
      const cell = Insert(g,{type:"frame",name:"Cell L"+l,width:"fill_container",height:64,cornerRadius:14,fill,stroke,strokeWidth:2,justifyContent:"center",alignItems:"center",opacity:s?1:0.55})
      if (s==="done") Insert(cell,{type:"icon",name:"Check",library:"lucide",icon:"check",width:24,height:24,fill:"#FFFFFF"})
      else if (s==="mid") Insert(cell,B({name:"Pct",content:"40%",fontSize:14,fontWeight:"700",fill:"$"+c}))
      else if (s==="new") Insert(cell,{type:"icon",name:"Play",library:"lucide",icon:"circle-play",width:22,height:22,fill:"$ink-3"})
      else Insert(cell,{type:"icon",name:"Lock",library:"lucide",icon:"clock",width:16,height:16,fill:"$line"})
    }
  }
}
Update(map,{placeholder:false})

res = Insert(document,{type:"frame",name:"Hasil Sesi — SD",x:1540,y:3180,width:1194,height:834,clip:true,fill:"$bg",layout:"vertical",theme:{stage:"sd"},justifyContent:"center",alignItems:"center",gap:28,placeholder:true})
const starRow = Insert(res,{type:"frame",name:"Stars",gap:16,alignItems:"end"})
for (const [i,sz,on] of [[1,88,true],[2,120,true],[3,88,false]]) {
  const w = Insert(starRow,{type:"frame",name:"Star"+i,width:sz,height:sz,cornerRadius:sz/2,fill:on?"$amber-tint":"$surface-2",justifyContent:"center",alignItems:"center"})
  Insert(w,{type:"icon",name:"S",library:"Material Symbols Rounded",icon:"star",weight:700,width:sz*0.7,height:sz*0.7,fill:on?"$star":"$line"})
}
Insert(res,H({name:"Title",content:"Kerja bagus, Raka!",fontSize:44,fontWeight:"600"}))
Insert(res,B({name:"Sub",content:"Kamu terus mencoba sampai bisa. Itu hebat!",fontSize:22}))
const stats = Insert(res,{type:"frame",name:"Stats",gap:16})
for (const [ic,c,v,l] of [["circle-check","$success","8 / 10","benar"],["lightbulb","$amber","2","petunjuk dipakai"],["timer","$sky","9 menit","waktu belajar"]]) {
  const s = Insert(stats,{type:"frame",name:"Stat "+l,width:200,layout:"vertical",gap:6,padding:20,cornerRadius:"$radius",fill:"$surface",stroke:"$line",strokeWidth:2,alignItems:"center"})
  Insert(s,{type:"icon",name:"I",library:"lucide",icon:ic,width:28,height:28,fill:c})
  Insert(s,H({name:"V",content:v,fontSize:30,fontWeight:"600"}))
  Insert(s,B({name:"L",content:l,fontSize:16}))
}
const review = Insert(res,{type:"frame",name:"ReviewNote",gap:12,padding:[14,20],cornerRadius:999,fill:"$violet-tint",alignItems:"center"})
Insert(review,{type:"icon",name:"I",library:"lucide",icon:"repeat",width:20,height:20,fill:"$violet"})
Insert(review,B({name:"T",content:"2 soal akan muncul lagi besok supaya makin ingat.",fontSize:17,fontWeight:"700",fill:"$violet"}))
const acts = Insert(res,{type:"frame",name:"Actions",gap:16})
Insert(acts,{type:"ref",ref:BTN2,name:"Retry",descendants:{[BTN2_LABEL]:{content:"Ulangi"},[BTN2_ICON]:{icon:"rotate-ccw",fill:"$ink-2"}}})
Insert(acts,{type:"ref",ref:BTN,name:"Next",width:260,descendants:{[BTN_LABEL]:{content:"Pelajaran berikutnya"}}})
Update(res,{placeholder:false})

Get(map,(n,c)=>c.problems && Print(n.name,"|",c.parentCtx?.node.name,"|",c.problems))
Export([map,res],"png","./exports")
