SetVariables({
  "font-head": {type:"string", value:[{value:"Fredoka",theme:{stage:"sd"}},{value:"Fredoka",theme:{stage:"sd-akhir"}}]},
  "font-body": {type:"string", value:[{value:"Andika",theme:{stage:"sd"}},{value:"Andika",theme:{stage:"sd-akhir"}}]},
  "fs-question": {type:"number", value:[{value:30,theme:{stage:"sd"}},{value:24,theme:{stage:"sd-akhir"}}]},
  "fs-body": {type:"number", value:[{value:20,theme:{stage:"sd"}},{value:18,theme:{stage:"sd-akhir"}}]},
  "answer-h": {type:"number", value:[{value:96,theme:{stage:"sd"}},{value:72,theme:{stage:"sd-akhir"}}]},
  "radius": {type:"number", value:[{value:20,theme:{stage:"sd"}},{value:16,theme:{stage:"sd-akhir"}}]},
  "radius-sm": {type:"number", value:[{value:12,theme:{stage:"sd"}},{value:10,theme:{stage:"sd-akhir"}}]}
})
const top = Get((n,c)=>{ if(c.depth===0){ c.skipChildren(); return {id:n.id,name:n.name,theme:n.theme} } })
for (const t of top) {
  if (t.name==="Soal — SMA (isian)" || t.name==="Soal — SMA (bukti)") Delete(t.id)
  else if (t.theme && t.theme.stage==="remaja") Update(t.id,{theme:{stage:"sd-akhir"}})
}
const old = top.find(t=>t.name==="Peta Kurikulum"); if (old) Delete(old.id)

const ICONBTN="EVWKb", ICONBTN_ICON="Azbbw", BTN="xMBFa", BTN_LABEL="H4hD9", BTN_ICON="kgVfg", BTN2="gBPTT", PROG="b7juTC", PROG_FILL="BObnJ"
const H = (o)=>({type:"text",fontFamily:"$font-head",fill:"$ink",...o})
const B = (o)=>({type:"text",fontFamily:"$font-body",fill:"$ink-2",...o})

map = Insert(document,{type:"frame",name:"Peta Kurikulum",x:0,y:3180,width:1194,height:834,clip:true,fill:"$bg",layout:"vertical",theme:{stage:"sd"},placeholder:true})
const tb = Insert(map,{type:"frame",name:"TopBar",width:"fill_container",padding:[20,40],gap:16,alignItems:"center"})
Insert(tb,{type:"ref",ref:ICONBTN,name:"Back",descendants:{[ICONBTN_ICON]:{icon:"arrow-left"}}})
const tt = Insert(tb,{type:"frame",name:"Titles",layout:"vertical",gap:2,width:"fill_container"})
Insert(tt,H({name:"Title",content:"Peta Kurikulum",fontSize:30,fontWeight:"600"}))
Insert(tt,B({name:"Sub",content:"Kelas 1 sampai kelas 6. Semua level boleh dicoba!",fontSize:17}))
const leg = Insert(tb,{type:"frame",name:"Legend",gap:14,alignItems:"center"})
for (const [lab,f,s] of [["Belum mulai","$surface","$line"],["Sedang","$sky-tint","$sky"],["Dikuasai","$sky","$sky"],["Segera hadir","$bg","$line"]]) {
  const r = Insert(leg,{type:"frame",name:"Key "+lab,gap:6,alignItems:"center"})
  Insert(r,{type:"rectangle",name:"Swatch",width:16,height:16,cornerRadius:5,fill:f,stroke:s,strokeWidth:2})
  Insert(r,B({name:"L",content:lab,fontSize:13,fontWeight:"700"}))
}
const body = Insert(map,{type:"frame",name:"Grid",width:"fill_container",height:"fill_container",layout:"vertical",padding:[4,40,28,40],gap:8})
const LABELW=220
const stages=[["SD Awal","Kelas 1–3 · Kangaroo, KMNR, SASMO",[1,2,3]],["SD Akhir","Kelas 4–6 · OSN SD, IMSO, KMNR",[4,5,6]]]
const hdr = Insert(body,{type:"frame",name:"StageHeader",width:"fill_container",gap:20})
Insert(hdr,{type:"frame",name:"Spacer",width:LABELW,height:1})
for (const [n,k] of stages) {
  const g = Insert(hdr,{type:"frame",name:"Stage "+n,width:"fill_container",layout:"vertical",gap:4,padding:[0,0,8,0],stroke:"$line",strokeWidth:{bottom:2}})
  Insert(g,H({name:"Name",content:n,fontSize:20,fontWeight:"600"}))
  Insert(g,B({name:"Sub",content:k,fontSize:13,fontWeight:"700"}))
}
const lv = Insert(body,{type:"frame",name:"LevelHeader",width:"fill_container",gap:20})
Insert(lv,{type:"frame",name:"Spacer",width:LABELW,height:1})
for (const [n,,ls] of stages) {
  const g = Insert(lv,{type:"frame",name:"Levels "+n,width:"fill_container",gap:10})
  for (const l of ls) {
    const c = Insert(g,{type:"frame",name:"L"+l,width:"fill_container",height:28,cornerRadius:8,fill:l===2?"$ink":"$bg",justifyContent:"center",alignItems:"center"})
    Insert(c,B({name:"T",content:l===2?"Kelas 2 · kamu":"Kelas "+l,fontSize:13,fontWeight:"700",fill:l===2?"#FFFFFF":"$ink-3"}))
  }
}
const domains=[["sky","🔢","Bilangan",{1:"done",2:"mid",3:"new",4:"new"}],["coral","➕","Berhitung & Aljabar",{1:"done",2:"mid",3:"new"}],["violet","🔷","Pola & Barisan",{1:"done",2:"mid",3:"new"}],["teal","🔺","Geometri",{1:"mid",2:"new",3:"new"}],["amber","🎲","Kombinatorika",{1:"new",2:"new",3:"new"}],["pink","🧩","Logika & Teka-teki",{1:"done",2:"new",3:"new"}],["lime","⏰","Pengukuran",{1:"mid",2:"new",3:"new"}]]
for (const [c,emo,name,st] of domains) {
  const row = Insert(body,{type:"frame",name:"Row "+name,width:"fill_container",gap:20,alignItems:"center"})
  const lab = Insert(row,{type:"frame",name:"Label",width:LABELW,gap:10,alignItems:"center"})
  const b = Insert(lab,{type:"frame",name:"Badge",width:40,height:40,cornerRadius:12,fill:"$"+c+"-tint",justifyContent:"center",alignItems:"center"})
  Insert(b,{type:"text",name:"E",content:emo,fontSize:20,fill:"$ink"})
  Insert(lab,H({name:"N",content:name,fontSize:17,fontWeight:"600",textGrowth:"fixed-width",width:"fill_container",lineHeight:1.1}))
  for (const [sn,,ls] of stages) {
    const g = Insert(row,{type:"frame",name:"Cells "+sn,width:"fill_container",gap:10})
    for (const l of ls) {
      const s = st[l]
      const fill = s==="done"?"$"+c : s==="mid"?"$"+c+"-tint" : s==="new"?"$surface":"$bg"
      const stroke = s==="done"||s==="mid" ? "$"+c : "$line"
      const cell = Insert(g,{type:"frame",name:"Cell L"+l,width:"fill_container",height:62,cornerRadius:14,fill,stroke,strokeWidth:2,justifyContent:"center",alignItems:"center",opacity:s?1:0.55})
      if (s==="done") Insert(cell,{type:"icon",name:"Check",library:"lucide",icon:"check",width:24,height:24,fill:"#FFFFFF"})
      else if (s==="mid") Insert(cell,B({name:"Pct",content:"40%",fontSize:15,fontWeight:"700",fill:"$"+c}))
      else if (s==="new") Insert(cell,{type:"icon",name:"Play",library:"lucide",icon:"circle-play",width:24,height:24,fill:"$ink-3"})
      else Insert(cell,B({name:"Soon",content:"segera",fontSize:12,fontWeight:"700",fill:"$ink-3"}))
    }
  }
}
Update(map,{placeholder:false})

sa = Insert(document,{type:"frame",name:"Soal — SD Akhir (L4)",x:0,y:2180,width:1194,height:834,clip:true,fill:"$bg",layout:"vertical",theme:{stage:"sd-akhir"},placeholder:true})
const t2 = Insert(sa,{type:"frame",name:"TopBar",width:"fill_container",padding:[18,40],gap:20,alignItems:"center"})
Insert(t2,{type:"ref",ref:ICONBTN,name:"Close",width:48,height:48,descendants:{[ICONBTN_ICON]:{icon:"x",width:22,height:22}}})
Insert(t2,{type:"ref",ref:PROG,name:"SessionProgress",width:"fill_container",height:12,descendants:{[PROG_FILL]:{width:380}}})
Insert(t2,H({name:"Counter",content:"5 / 9",fontSize:18,fontWeight:"600",fill:"$ink-2"}))
const main = Insert(sa,{type:"frame",name:"Main",width:"fill_container",height:"fill_container",padding:[8,72],gap:40})
const left = Insert(main,{type:"frame",name:"ProblemCol",width:"fill_container",layout:"vertical",gap:20})
const meta = Insert(left,{type:"frame",name:"Meta",gap:8,alignItems:"center"})
const chip = Insert(meta,{type:"frame",name:"Domain",gap:6,padding:[5,12],cornerRadius:999,fill:"$sky-tint",alignItems:"center"})
Insert(chip,{type:"ellipse",name:"Dot",width:9,height:9,fill:"$sky"})
Insert(chip,B({name:"L",content:"Bilangan · Level 4",fontSize:14,fontWeight:"700",fill:"$sky"}))
const os = Insert(meta,{type:"frame",name:"Comp",padding:[5,12],cornerRadius:999,fill:"$surface-2"})
Insert(os,B({name:"L",content:"Gaya OSN SD",fontSize:14,fontWeight:"700"}))
const pr = Insert(left,{type:"frame",name:"PromptRow",gap:14,width:"fill_container",alignItems:"start"})
Insert(pr,H({name:"Prompt",content:"Lampu A berkedip setiap 6 detik dan lampu B setiap 8 detik. Keduanya berkedip bersama pada detik ke-0. Pada detik ke berapa mereka berkedip bersama lagi untuk pertama kali?",fontSize:"$fs-question",fontWeight:"500",lineHeight:1.35,textGrowth:"fixed-width",width:"fill_container"}))
Insert(pr,{type:"ref",ref:ICONBTN,name:"ReadAloud",width:48,height:48,fill:"$sky-tint",stroke:"$sky-tint",descendants:{[ICONBTN_ICON]:{width:22,height:22}}})
const vis = Insert(left,{type:"frame",name:"Visual",width:"fill_container",layout:"vertical",gap:10,padding:20,cornerRadius:"$radius",fill:"$surface",stroke:"$line",strokeWidth:2})
for (const [lab,step,c] of [["A",6,"$coral"],["B",8,"$teal"]]) {
  const r = Insert(vis,{type:"frame",name:"Lamp "+lab,gap:6,alignItems:"center",width:"fill_container"})
  Insert(r,H({name:"L",content:lab,fontSize:16,fontWeight:"600",fill:c}))
  for (let t=0;t<=24;t+=2) Insert(r,{type:"frame",name:"t"+t,width:"fill_container",height:28,cornerRadius:6,fill:t%step===0?c:"$surface-2",justifyContent:"center",alignItems:"center"})
}
const axis = Insert(vis,{type:"frame",name:"Axis",gap:6,width:"fill_container"})
Insert(axis,B({name:"Pad",content:"",fontSize:16,fill:"$ink-3"}))
for (let t=0;t<=24;t+=2) { const a = Insert(axis,{type:"frame",name:"a"+t,width:"fill_container",justifyContent:"center"}); Insert(a,B({name:"T",content:String(t),fontSize:12,fontWeight:"700",fill:"$ink-3"})) }
const hint = Insert(left,{type:"frame",name:"Hint",width:"fill_container",gap:12,padding:16,cornerRadius:"$radius-sm",fill:"$amber-tint",alignItems:"start"})
Insert(hint,{type:"icon",name:"I",library:"lucide",icon:"lightbulb",width:20,height:20,fill:"$amber"})
Insert(hint,B({name:"T",content:"Petunjuk 1: Tulis kelipatan 6 dan kelipatan 8. Cari bilangan yang ada di kedua daftar.",fontSize:"$fs-body",fill:"#5C3A00",textGrowth:"fixed-width",width:"fill_container",lineHeight:1.4}))

const right = Insert(main,{type:"frame",name:"AnswerCol",width:320,layout:"vertical",gap:14,alignItems:"center"})
const inp = Insert(right,{type:"frame",name:"Input",width:"fill_container",height:72,cornerRadius:"$radius",fill:"$surface",stroke:"$ink",strokeWidth:3,justifyContent:"center",alignItems:"center",gap:4})
Insert(inp,H({name:"V",content:"24",fontSize:34,fontWeight:"600"}))
Insert(inp,{type:"rectangle",name:"Caret",width:2,height:30,fill:"$sky"})
const pad = Insert(right,{type:"frame",name:"Keypad",layout:"vertical",gap:8,width:"fill_container"})
for (const row of [["1","2","3"],["4","5","6"],["7","8","9"],[",","0","⌫"]]) {
  const r = Insert(pad,{type:"frame",name:"Row",gap:8,width:"fill_container"})
  for (const k of row) { const b = Insert(r,{type:"frame",name:"Key "+k,width:"fill_container",height:56,cornerRadius:"$radius-sm",fill:"$surface",stroke:"$line",strokeWidth:2,justifyContent:"center",alignItems:"center"}); Insert(b,H({name:"K",content:k,fontSize:22,fontWeight:"600"})) }
}
Insert(right,B({name:"KbNote",content:"Bisa juga mengetik dengan keyboard",fontSize:13,fill:"$ink-3"}))
const bar = Insert(sa,{type:"frame",name:"ActionBar",width:"fill_container",padding:[16,40],justifyContent:"space_between",alignItems:"center",stroke:"$line",strokeWidth:{top:2},fill:"$surface"})
Insert(bar,{type:"ref",ref:BTN2,name:"Hint"})
Insert(bar,{type:"ref",ref:BTN,name:"Check",width:240,fill:"$success",descendants:{[BTN_LABEL]:{content:"Periksa"},[BTN_ICON]:{icon:"check"}}})
Update(sa,{placeholder:false})

for (const id of [map,sa]) Get(id,(n,c)=>c.problems && Print(n.name,"|",c.parentCtx?.node.name,"|",c.problems))
Export([map],"html-tailwind","./reference/03-peta-kurikulum.html"); Export([map],"png","./screens/03-peta-kurikulum",{scale:1})
Export([sa],"html-tailwind","./reference/15-soal-sd-akhir.html"); Export([sa],"png","./screens/15-soal-sd-akhir",{scale:1})
const pd = Get((n,c)=>{ if(c.depth===0){ c.skipChildren(); return n.name==="Area Orang Tua"||n.name==="Orang Tua — Akun"?n.id:undefined } })
Export([pd[0]],"png","./screens/11-orang-tua",{scale:1}); Export([pd[1]],"png","./screens/14-orang-tua-akun",{scale:1})
