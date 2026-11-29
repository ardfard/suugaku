const BTN="xMBFa", BTN_LABEL="H4hD9", BTN_ICON="kgVfg", BTN2="gBPTT", BTN2_LABEL="kLanf", BTN2_ICON="tpNRE", ICONBTN="EVWKb", ICONBTN_ICON="Azbbw", PROG="b7juTC", PROG_FILL="BObnJ"
const H = (o)=>({type:"text",fontFamily:"$font-head",fill:"$ink",...o})
const B = (o)=>({type:"text",fontFamily:"$font-body",fill:"$ink-2",...o})
const M = (o)=>({type:"text",fontFamily:"STIX Two Text",fill:"$ink",...o})

function shell(name, x, counter) {
  const s = Insert(document,{type:"frame",name,x,y:2180,width:1440,height:900,clip:true,fill:"$bg",layout:"vertical",theme:{stage:"remaja"},placeholder:true})
  const top = Insert(s,{type:"frame",name:"TopBar",width:"fill_container",padding:[14,32],gap:16,alignItems:"center",stroke:"$line",strokeWidth:{bottom:1}})
  Insert(top,{type:"ref",ref:ICONBTN,name:"Close",width:40,height:40,descendants:{[ICONBTN_ICON]:{icon:"x",width:20,height:20}}})
  const crumb = Insert(top,{type:"frame",name:"Crumb",layout:"vertical",gap:2})
  Insert(crumb,B({name:"Path",content:"Teori Bilangan · Level 10 · Aritmetika Modular",fontSize:13,fill:"$ink-3"}))
  Insert(crumb,H({name:"Lesson",content:"Latihan: Sisa Pembagian Pangkat",fontSize:16,fontWeight:"600"}))
  Insert(top,{type:"frame",name:"Spacer",width:"fill_container",height:1})
  Insert(top,{type:"ref",ref:PROG,name:"SessionProgress",width:240,height:8,descendants:{[PROG_FILL]:{width:120}}})
  Insert(top,B({name:"Counter",content:counter,fontSize:14,fontWeight:"600"}))
  const main = Insert(s,{type:"frame",name:"Main",width:"fill_container",height:"fill_container",padding:[32,32],gap:32})
  return [s,main]
}

function problemCol(main, title, lines, tags) {
  const col = Insert(main,{type:"frame",name:"ProblemCol",width:"fill_container",height:"fill_container",layout:"vertical",gap:20})
  const meta = Insert(col,{type:"frame",name:"Meta",gap:8,alignItems:"center"})
  for (const [t,c,tint] of tags) {
    const chip = Insert(meta,{type:"frame",name:"Tag",gap:6,padding:[4,10],cornerRadius:999,fill:tint,alignItems:"center"})
    if (c) Insert(chip,{type:"ellipse",name:"Dot",width:8,height:8,fill:c})
    Insert(chip,B({name:"Label",content:t,fontSize:13,fontWeight:"600",fill:c||"$ink-2"}))
  }
  const card = Insert(col,{type:"frame",name:"ProblemCard",width:"fill_container",layout:"vertical",gap:16,padding:32,cornerRadius:"$radius",fill:"$surface",stroke:"$line",strokeWidth:1})
  Insert(card,B({name:"Label",content:title,fontSize:13,fontWeight:"700",letterSpacing:1,fill:"$ink-3"}))
  for (const l of lines) {
    if (l.math) Insert(card,M({name:"Math",content:l.math,fontSize:26,textAlign:"center",textGrowth:"fixed-width",width:"fill_container"}))
    else Insert(card,B({name:"Text",content:l,fontSize:"$fs-question",fill:"$ink",lineHeight:1.5,textGrowth:"fixed-width",width:"fill_container"}))
  }
  return col
}

let [s1,m1] = shell("Soal — SMA (isian)", 0, "4 / 8")
const c1 = problemCol(m1,"SOAL 4",["Tentukan sisa pembagian bilangan berikut oleh 7.",{math:"2²⁰²⁶ + 3²⁰²⁶"},"Tuliskan jawabanmu sebagai bilangan bulat dari 0 sampai 6."],[["Teori Bilangan","$teal","$teal-tint"],["OSN SMA","","$surface-2"],["★★☆ Sedang","","$surface-2"]])
const hints = Insert(c1,{type:"frame",name:"Hints",width:"fill_container",layout:"vertical",gap:10,padding:20,cornerRadius:"$radius",fill:"$amber-tint"})
const hh = Insert(hints,{type:"frame",name:"HintHead",gap:8,alignItems:"center"})
Insert(hh,{type:"icon",name:"Bulb",library:"lucide",icon:"lightbulb",width:18,height:18,fill:"$amber"})
Insert(hh,H({name:"HintTitle",content:"Petunjuk 1 dari 3",fontSize:14,fontWeight:"600",fill:"#7A4B00"}))
Insert(hints,B({name:"HintText",content:"Hitung 2¹, 2², 2³ (mod 7). Apakah sisanya berulang? Berapa panjang siklusnya?",fontSize:"$fs-body",fill:"#5C3A00",textGrowth:"fixed-width",width:"fill_container",lineHeight:1.5}))

const side = Insert(m1,{type:"frame",name:"AnswerPanel",width:400,layout:"vertical",gap:16,padding:24,cornerRadius:"$radius",fill:"$surface",stroke:"$line",strokeWidth:1})
Insert(side,H({name:"Title",content:"Jawabanmu",fontSize:18,fontWeight:"600"}))
const inp = Insert(side,{type:"frame",name:"Input",width:"fill_container",height:"$answer-h",padding:[0,16],cornerRadius:"$radius-sm",fill:"$surface",stroke:"$ink",strokeWidth:2,alignItems:"center",gap:4})
Insert(inp,M({name:"Value",content:"6",fontSize:24}))
Insert(inp,{type:"rectangle",name:"Caret",width:2,height:26,fill:"$sky"})
Insert(side,B({name:"Help",content:"Isian singkat · bilangan bulat",fontSize:13,fill:"$ink-3"}))
Insert(side,{type:"ref",ref:BTN,name:"Check",width:"fill_container",padding:[14,24],descendants:{[BTN_LABEL]:{content:"Periksa",fontSize:16},[BTN_ICON]:{icon:"corner-down-left",width:18,height:18}}})
const row = Insert(side,{type:"frame",name:"SecondaryRow",width:"fill_container",gap:8})
Insert(row,{type:"ref",ref:BTN2,name:"Hint",width:"fill_container",padding:[10,12],descendants:{[BTN2_LABEL]:{content:"Petunjuk berikutnya",fontSize:14},[BTN2_ICON]:{width:16,height:16}}})
Insert(side,{type:"rectangle",name:"Divider",width:"fill_container",height:1,fill:"$line"})
const kb = Insert(side,{type:"frame",name:"Shortcuts",layout:"vertical",gap:8,width:"fill_container"})
for (const [k,t] of [["Enter","Periksa"],["H","Petunjuk"],["Esc","Keluar"]]) {
  const r = Insert(kb,{type:"frame",name:"Shortcut",gap:10,alignItems:"center"})
  const kk = Insert(r,{type:"frame",name:"Key",padding:[2,8],cornerRadius:6,fill:"$surface-2",stroke:"$line",strokeWidth:1})
  Insert(kk,B({name:"K",content:k,fontSize:12,fontWeight:"600",fill:"$ink"}))
  Insert(r,B({name:"T",content:t,fontSize:13}))
}
Update(s1,{placeholder:false})

let [s2,m2] = shell("Soal — SMA (bukti)", 1540, "7 / 8")
Get(s2,n=>n.name==="Lesson" && Update(n.id,{content:"Tantangan: Kongruensi"}))
const c2 = problemCol(m2,"SOAL 7 · URAIAN",["Buktikan bahwa untuk setiap bilangan bulat positif n,",{math:"7  |  3²ⁿ⁺¹ + 2ⁿ⁺²"}],[["Teori Bilangan","$teal","$teal-tint"],["OSN SMA · Uraian","","$surface-2"],["★★★ Sulit","","$surface-2"]])
const note = Insert(c2,{type:"frame",name:"PaperNote",width:"fill_container",gap:12,padding:16,cornerRadius:"$radius-sm",fill:"$surface-2",alignItems:"center"})
Insert(note,{type:"icon",name:"Pen",library:"lucide",icon:"pencil-line",width:20,height:20,fill:"$ink-2"})
Insert(note,B({name:"NoteText",content:"Tulis buktimu di kertas dulu. Setelah selesai, buka solusi model dan nilai dirimu dengan rubrik.",fontSize:15,textGrowth:"fixed-width",width:"fill_container",lineHeight:1.4}))
const sol = Insert(c2,{type:"frame",name:"ModelSolution",width:"fill_container",layout:"vertical",gap:10,padding:24,cornerRadius:"$radius",fill:"$surface",stroke:"$line",strokeWidth:1})
Insert(sol,H({name:"SolTitle",content:"Solusi model",fontSize:16,fontWeight:"600"}))
for (const [i,t] of [["1","Tulis 3²ⁿ⁺¹ = 3·9ⁿ dan 2ⁿ⁺² = 4·2ⁿ."],["2","Karena 9 ≡ 2 (mod 7), maka 3·9ⁿ ≡ 3·2ⁿ (mod 7)."],["3","Jadi jumlahnya ≡ 3·2ⁿ + 4·2ⁿ = 7·2ⁿ ≡ 0 (mod 7). ∎"]]) {
  const r = Insert(sol,{type:"frame",name:"Step",gap:12,width:"fill_container"})
  const n = Insert(r,{type:"frame",name:"Num",width:24,height:24,cornerRadius:12,fill:"$teal-tint",justifyContent:"center",alignItems:"center"})
  Insert(n,B({name:"N",content:i,fontSize:13,fontWeight:"700",fill:"$teal"}))
  Insert(r,B({name:"T",content:t,fontSize:"$fs-body",fill:"$ink",textGrowth:"fixed-width",width:"fill_container",lineHeight:1.5}))
}
const rub = Insert(m2,{type:"frame",name:"RubricPanel",width:400,layout:"vertical",gap:14,padding:24,cornerRadius:"$radius",fill:"$surface",stroke:"$line",strokeWidth:1})
Insert(rub,H({name:"Title",content:"Nilai dirimu",fontSize:18,fontWeight:"600"}))
Insert(rub,B({name:"Sub",content:"Centang bagian yang ada di buktimu.",fontSize:14}))
for (const [p,t,on] of [[2,"Menyederhanakan ke bentuk 9ⁿ dan 2ⁿ",true],[3,"Menggunakan 9 ≡ 2 (mod 7) dengan benar",true],[2,"Menyimpulkan habis dibagi 7 dengan rapi",false]]) {
  const r = Insert(rub,{type:"frame",name:"Criterion",gap:12,width:"fill_container",padding:12,cornerRadius:"$radius-sm",stroke:on?"$teal":"$line",strokeWidth:1,fill:on?"$teal-tint":"$surface",alignItems:"center"})
  const cb = Insert(r,{type:"frame",name:"Check",width:22,height:22,cornerRadius:6,fill:on?"$teal":"$surface",stroke:on?"$teal":"$ink-3",strokeWidth:on?0:2,justifyContent:"center",alignItems:"center"})
  if (on) Insert(cb,{type:"icon",name:"Tick",library:"lucide",icon:"check",width:16,height:16,fill:"#FFFFFF"})
  Insert(r,B({name:"T",content:t,fontSize:14,fill:"$ink",textGrowth:"fixed-width",width:"fill_container"}))
  Insert(r,H({name:"P",content:p+" poin",fontSize:13,fontWeight:"600",fill:"$ink-2"}))
}
const total = Insert(rub,{type:"frame",name:"Total",width:"fill_container",justifyContent:"space_between",alignItems:"center",padding:[8,0]})
Insert(total,B({name:"L",content:"Skor",fontSize:15,fontWeight:"600",fill:"$ink"}))
Insert(total,H({name:"V",content:"5 / 7",fontSize:22,fontWeight:"700"}))
Insert(rub,{type:"ref",ref:BTN,name:"Save",width:"fill_container",padding:[14,24],descendants:{[BTN_LABEL]:{content:"Simpan & lanjut",fontSize:16},[BTN_ICON]:{width:18,height:18}}})
Update(s2,{placeholder:false})

Get(s1,(n,c)=>c.problems && Print(n.name,"|",c.parentCtx?.node.name,"|",c.problems))
Get(s2,(n,c)=>c.problems && Print(n.name,"|",c.parentCtx?.node.name,"|",c.problems))
Export([s1,s2],"png","./exports")
