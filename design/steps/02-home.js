const BTN="xMBFa", BTN_LABEL="H4hD9", BTN_ICON="kgVfg", STARS="tbGW3", PROG="b7juTC", PROG_FILL="BObnJ", CHIP="Jy5dd", CHIP_DOT="q4jjA", CHIP_LABEL="RdCSU"
const H = (o)=>({type:"text",fontFamily:"$font-head",fill:"$ink",...o})
const B = (o)=>({type:"text",fontFamily:"$font-body",fill:"$ink-2",...o})

home = Insert(document,{type:"frame",name:"Beranda — SD",x:0,y:340,width:1194,height:834,clip:true,fill:"$bg",layout:"vertical",theme:{stage:"sd"},placeholder:true})

top = Insert(home,{type:"frame",name:"TopBar",width:"fill_container",padding:[20,40],alignItems:"center",justifyContent:"space_between"})
logo = Insert(top,{type:"frame",name:"Logo",gap:10,alignItems:"center"})
mark = Insert(logo,{type:"frame",name:"Mark",width:40,height:40,cornerRadius:12,fill:"$ink",justifyContent:"center",alignItems:"center"})
Insert(mark,{...H({name:"MarkGlyph",content:"数",fontFamily:"Noto Sans JP",fontSize:22,fontWeight:"700",fill:"#FFFFFF"})})
Insert(logo,H({name:"Wordmark",content:"Suugaku",fontSize:26,fontWeight:"600"}))
right = Insert(top,{type:"frame",name:"Right",gap:16,alignItems:"center"})
streak = Insert(right,{type:"frame",name:"Streak",gap:8,padding:[10,16],cornerRadius:999,fill:"$amber-tint",alignItems:"center"})
Insert(streak,{type:"icon",name:"Flame",library:"lucide",icon:"flame",width:22,height:22,fill:"$amber"})
Insert(streak,H({name:"StreakText",content:"5 hari",fontSize:18,fontWeight:"600",fill:"#8A5A00"}))
starsPill = Insert(right,{type:"frame",name:"StarTotal",gap:8,padding:[10,16],cornerRadius:999,fill:"$surface",stroke:"$line",strokeWidth:2,alignItems:"center"})
Insert(starsPill,{type:"icon",name:"Star",library:"lucide",icon:"star",width:22,height:22,fill:"$star"})
Insert(starsPill,H({name:"StarText",content:"47",fontSize:18,fontWeight:"600"}))
av = Insert(right,{type:"frame",name:"Avatar",width:52,height:52,cornerRadius:26,fill:"$sky-tint",stroke:"$sky",strokeWidth:3,justifyContent:"center",alignItems:"center"})
Insert(av,{type:"text",name:"AvatarEmoji",content:"🦊",fontSize:28,fill:"$ink"})

body = Insert(home,{type:"frame",name:"Body",width:"fill_container",height:"fill_container",layout:"vertical",padding:[8,40,32,40],gap:28})
Insert(body,H({name:"Greeting",content:"Halo, Raka! Siap berpetualang hari ini?",fontSize:34,fontWeight:"600"}))

hero = Insert(body,{type:"frame",name:"HeroRow",width:"fill_container",gap:24})
daily = Insert(hero,{type:"frame",name:"DailyCard",width:"fill_container",height:260,cornerRadius:28,fill:"$ink",padding:36,layout:"vertical",justifyContent:"space_between"})
dt = Insert(daily,{type:"frame",name:"DailyTop",layout:"vertical",gap:10,width:"fill_container"})
lbl = Insert(dt,{type:"frame",name:"Eyebrow",gap:8,alignItems:"center"})
Insert(lbl,{type:"icon",name:"Cal",library:"lucide",icon:"sun",width:20,height:20,fill:"$star"})
Insert(lbl,B({name:"EyebrowText",content:"LATIHAN HARIAN",fontSize:15,fontWeight:"700",letterSpacing:1.5,fill:"#C9D0E4"}))
Insert(dt,H({name:"DailyTitle",content:"10 soal seru menunggumu",fontSize:38,fontWeight:"600",fill:"#FFFFFF"}))
Insert(dt,B({name:"DailySub",content:"3 soal ulangan + 7 soal baru · ±10 menit",fontSize:19,fill:"#C9D0E4"}))
Insert(daily,{type:"ref",ref:BTN,name:"StartDaily",fill:"$star",descendants:{[BTN_LABEL]:{content:"Mulai",fill:"$ink"},[BTN_ICON]:{icon:"play",fill:"$ink"}}})

cont = Insert(hero,{type:"frame",name:"ContinueCard",width:360,height:260,cornerRadius:28,fill:"$violet-tint",padding:28,layout:"vertical",justifyContent:"space_between"})
ct = Insert(cont,{type:"frame",name:"ContTop",layout:"vertical",gap:10,width:"fill_container"})
Insert(ct,B({name:"ContEyebrow",content:"LANJUTKAN",fontSize:15,fontWeight:"700",letterSpacing:1.5,fill:"$violet"}))
Insert(ct,H({name:"ContTitle",content:"Pola Bilangan",fontSize:30,fontWeight:"600"}))
Insert(ct,B({name:"ContSub",content:"Pola & Barisan · Level 2 · Pelajaran 2 dari 3",textGrowth:"fixed-width",width:"fill_container",fontSize:17}))
cb = Insert(cont,{type:"frame",name:"ContBottom",width:"fill_container",gap:14,alignItems:"center"})
Insert(cb,{type:"ref",ref:PROG,name:"ContProgress",width:"fill_container",descendants:{[PROG_FILL]:{width:120,fill:"$violet"}}})
cgo = Insert(cb,{type:"frame",name:"ContGo",width:52,height:52,cornerRadius:26,fill:"$violet",justifyContent:"center",alignItems:"center"})
Insert(cgo,{type:"icon",name:"Arrow",library:"lucide",icon:"arrow-right",width:24,height:24,fill:"#FFFFFF"})

sh = Insert(body,{type:"frame",name:"SectionHead",width:"fill_container",alignItems:"end",justifyContent:"space_between"})
shl = Insert(sh,{type:"frame",name:"SH-left",layout:"vertical",gap:4})
Insert(shl,H({name:"SectionTitle",content:"Untukmu · Kelas 2",fontSize:26,fontWeight:"600"}))
Insert(shl,B({name:"SectionSub",content:"Pilih petualangan berikutnya",fontSize:17}))
more = Insert(sh,{type:"frame",name:"SeeAll",gap:6,alignItems:"center"})
Insert(more,H({name:"SeeAllText",content:"Lihat peta semua level",fontSize:18,fontWeight:"500",fill:"$sky"}))
Insert(more,{type:"icon",name:"Arrow",library:"lucide",icon:"map",width:20,height:20,fill:"$sky"})

grid = Insert(body,{type:"frame",name:"UnitRow",width:"fill_container",gap:20})
const units = [
  ["sky","🔢","Bilangan","Nilai Tempat sampai 100",2,"2/3"],
  ["coral","➕","Berhitung","Strategi Membuat Sepuluh",2,"1/3"],
  ["teal","🔺","Geometri","Menghitung Segitiga",2,"0/3"],
  ["pink","🧩","Logika","Timbangan Seimbang",2,"0/3"]
]
for (const [c,emo,dom,title,lvl,done] of units) {
  const card = Insert(grid,{type:"frame",name:"Unit "+dom,width:"fill_container",height:196,cornerRadius:24,fill:"$surface",stroke:"$line",strokeWidth:2,padding:22,layout:"vertical",justifyContent:"space_between"})
  const tr = Insert(card,{type:"frame",name:"TopRow",width:"fill_container",justifyContent:"space_between",alignItems:"start"})
  const ic = Insert(tr,{type:"frame",name:"Badge",width:56,height:56,cornerRadius:16,fill:"$"+c+"-tint",justifyContent:"center",alignItems:"center"})
  Insert(ic,{type:"text",name:"Emoji",content:emo,fontSize:28,fill:"$ink"})
  const lv = Insert(tr,{type:"frame",name:"Level",padding:[4,10],cornerRadius:999,fill:"$surface-2"})
  Insert(lv,B({name:"LevelText",content:"Level "+lvl,fontSize:14,fontWeight:"700"}))
  const tx = Insert(card,{type:"frame",name:"Text",layout:"vertical",gap:4,width:"fill_container"})
  Insert(tx,B({name:"Domain",content:dom.toUpperCase(),fontSize:13,fontWeight:"700",letterSpacing:1.2,fill:"$"+c}))
  Insert(tx,H({name:"Title",content:title,textGrowth:"fixed-width",width:"fill_container",fontSize:21,fontWeight:"600",lineHeight:1.15}))
  const ft = Insert(card,{type:"frame",name:"Foot",width:"fill_container",gap:10,alignItems:"center"})
  Insert(ft,{type:"ref",ref:PROG,name:"Prog",width:"fill_container",height:8,descendants:{[PROG_FILL]:{width: done==="2/3"?110:done==="1/3"?55:0,fill:"$"+c}}})
  Insert(ft,B({name:"Count",content:done,fontSize:14,fontWeight:"700"}))
}

Update(home,{placeholder:false})
Get(home,(n,c)=>c.problems && Print(n.name,"|",c.parentCtx?.node.name,"|",c.problems))
Export([home],"png","./exports")
