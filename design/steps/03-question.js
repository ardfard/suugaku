const BTN="xMBFa", BTN_LABEL="H4hD9", BTN_ICON="kgVfg", BTN2="gBPTT", ICONBTN="EVWKb", ICONBTN_ICON="Azbbw", ANS="s43EyZ", ANS_KEYL="SSy9M", ANS_VAL="Cztsp", PROG="b7juTC", PROG_FILL="BObnJ"
const H = (o)=>({type:"text",fontFamily:"$font-head",fill:"$ink",...o})
const B = (o)=>({type:"text",fontFamily:"$font-body",fill:"$ink-2",...o})

Get(n=>n.name==="Beranda — SD" && Get(n.id,(m)=>m.name==="ContSub" && Update(m.id,{content:"Level 2 · Pelajaran 2 dari 3"})))

function questionScreen(name, x, state) {
  const s = Insert(document,{type:"frame",name,x,y:1260,width:1194,height:834,clip:true,fill:"$bg",layout:"vertical",theme:{stage:"sd"},placeholder:true})
  const top = Insert(s,{type:"frame",name:"TopBar",width:"fill_container",padding:[20,40],gap:20,alignItems:"center"})
  Insert(top,{type:"ref",ref:ICONBTN,name:"Close",descendants:{[ICONBTN_ICON]:{icon:"x"}}})
  Insert(top,{type:"ref",ref:PROG,name:"SessionProgress",width:"fill_container",height:16,cornerRadius:8,descendants:{[PROG_FILL]:{width:260,cornerRadius:8}}})
  Insert(top,H({name:"Counter",content:"3 / 10",fontSize:20,fontWeight:"600",fill:"$ink-2"}))

  const main = Insert(s,{type:"frame",name:"Main",width:"fill_container",height:"fill_container",layout:"vertical",padding:[12,120],gap:28,alignItems:"center"})
  const meta = Insert(main,{type:"frame",name:"Meta",gap:10,alignItems:"center"})
  const chip = Insert(meta,{type:"frame",name:"Domain",gap:6,padding:[6,12],cornerRadius:999,fill:"$violet-tint",alignItems:"center"})
  Insert(chip,{type:"ellipse",name:"Dot",width:10,height:10,fill:"$violet"})
  Insert(chip,B({name:"Label",content:"Pola & Barisan · Level 1",fontSize:15,fontWeight:"700",fill:"$violet"}))
  const diff = Insert(meta,{type:"frame",name:"Difficulty",gap:2,alignItems:"center"})
  for (let i=0;i<3;i++) Insert(diff,{type:"icon",name:"D"+i,library:"lucide",icon:"star",width:16,height:16,fill:i<2?"$star":"$line"})

  const q = Insert(main,{type:"frame",name:"Prompt",gap:16,alignItems:"center"})
  Insert(q,H({name:"PromptText",content:"Gambar apa yang datang berikutnya?",fontSize:"$fs-question",fontWeight:"600"}))
  Insert(q,{type:"ref",ref:ICONBTN,name:"ReadAloud",width:48,height:48,fill:"$sky-tint",stroke:"$sky-tint"})

  const vis = Insert(main,{type:"frame",name:"Visual",padding:[28,40],gap:18,cornerRadius:28,fill:"$surface",stroke:"$line",strokeWidth:2,alignItems:"center"})
  for (const e of ["🍎","🍌","🍌","🍎","🍌","🍌","🍎"]) Insert(vis,{type:"text",name:"Item",content:e,fontSize:52,fill:"$ink"})
  const qm = Insert(vis,{type:"frame",name:"Missing",width:76,height:76,cornerRadius:20,fill:"$violet-tint",stroke:"$violet",strokeWidth:3,justifyContent:"center",alignItems:"center"})
  Insert(qm,H({name:"Q",content:"?",fontSize:40,fontWeight:"700",fill:"$violet"}))

  const opts = Insert(main,{type:"frame",name:"Options",layout:"vertical",gap:16})
  const vals = [["A","🍎"],["B","🍌"],["C","🍇"],["D","🍊"]]
  for (let r=0;r<2;r++) {
    const row = Insert(opts,{type:"frame",name:"Row"+r,gap:16})
    for (const [k,v] of vals.slice(r*2,r*2+2)) {
      const sel = k==="B"
      let o = {type:"ref",ref:ANS,name:"Option "+k,width:300,descendants:{[ANS_KEYL]:{content:k},[ANS_VAL]:{content:v,fontSize:44}}}
      if (sel && state==="selected") o = {...o,stroke:"$ink",fill:"$surface"}
      if (sel && state==="correct") o = {...o,stroke:"$success",fill:"$success-tint"}
      Insert(row,o)
    }
  }

  if (state==="selected") {
    const bar = Insert(s,{type:"frame",name:"ActionBar",width:"fill_container",padding:[20,40],justifyContent:"space_between",alignItems:"center",stroke:"$line",strokeWidth:{top:2},fill:"$surface"})
    Insert(bar,{type:"ref",ref:BTN2,name:"Hint"})
    Insert(bar,{type:"ref",ref:BTN,name:"Check",width:260,fill:"$success",descendants:{[BTN_LABEL]:{content:"Periksa"},[BTN_ICON]:{icon:"check"}}})
  } else {
    const bar = Insert(s,{type:"frame",name:"FeedbackBar",width:"fill_container",padding:[24,40],gap:20,justifyContent:"space_between",alignItems:"center",fill:"$success-tint",stroke:"$success",strokeWidth:{top:3}})
    const l = Insert(bar,{type:"frame",name:"Msg",gap:16,alignItems:"center",width:"fill_container"})
    const badge = Insert(l,{type:"frame",name:"Badge",width:64,height:64,cornerRadius:32,fill:"$success",justifyContent:"center",alignItems:"center"})
    Insert(badge,{type:"icon",name:"Check",library:"lucide",icon:"check",width:36,height:36,fill:"#FFFFFF"})
    const t = Insert(l,{type:"frame",name:"Texts",layout:"vertical",gap:4,width:"fill_container"})
    Insert(t,H({name:"Title",content:"Hebat! Kamu teliti sekali.",fontSize:26,fontWeight:"600",fill:"#11683A"}))
    Insert(t,B({name:"Explain",content:"Polanya 🍎🍌🍌 berulang. Setelah 🍎 datang 🍌.",textGrowth:"fixed-width",width:"fill_container",fontSize:"$fs-body",fill:"#1E5B3A"}))
    Insert(bar,{type:"ref",ref:BTN,name:"Next",width:220,fill:"$success",descendants:{[BTN_LABEL]:{content:"Lanjut"}}})
  }
  Update(s,{placeholder:false})
  return s
}
qa = questionScreen("Soal — SD (dipilih)", 0, "selected")
qb = questionScreen("Soal — SD (benar)", 1274, "correct")
Get(qa,(n,c)=>c.problems && Print(n.name,"|",c.parentCtx?.node.name,"|",c.problems))
Export([qa,qb],"png","./exports")
