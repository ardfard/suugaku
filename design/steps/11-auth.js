const BTN="xMBFa", BTN_LABEL="H4hD9", BTN_ICON="kgVfg", BTN2="gBPTT", BTN2_LABEL="kLanf", BTN2_ICON="tpNRE"
const H = (o)=>({type:"text",fontFamily:"$font-head",fill:"$ink",...o})
const B = (o)=>({type:"text",fontFamily:"$font-body",fill:"$ink-2",...o})
const Y = 6210

function field(parent, label, value, opts={}) {
  const f = Insert(parent,{type:"frame",name:"Field "+label,width:"fill_container",layout:"vertical",gap:8})
  const lr = Insert(f,{type:"frame",name:"LabelRow",width:"fill_container",justifyContent:"space_between",alignItems:"center"})
  Insert(lr,B({name:"Label",content:label,fontSize:16,fontWeight:"700",fill:"$ink"}))
  if (opts.aside) Insert(lr,B({name:"Aside",content:opts.aside,fontSize:14,fontWeight:"700",fill:"$sky"}))
  const box = Insert(f,{type:"frame",name:"Input",width:"fill_container",height:56,padding:[0,16],gap:10,cornerRadius:"$radius-sm",fill:"$surface",stroke:opts.error?"$warn":opts.focus?"$ink":"$line",strokeWidth:2,alignItems:"center"})
  Insert(box,{type:"icon",name:"Icon",library:"lucide",icon:opts.icon,width:20,height:20,fill:"$ink-3"})
  Insert(box,B({name:"Value",content:value,fontSize:18,fill:value.startsWith("contoh")?"$ink-3":"$ink",textGrowth:"fixed-width",width:"fill_container"}))
  if (opts.eye) Insert(box,{type:"icon",name:"Eye",library:"lucide",icon:"eye",width:20,height:20,fill:"$ink-3"})
  if (opts.help) Insert(f,B({name:"Help",content:opts.help,fontSize:14,fill:opts.error?"$warn":"$ink-3",textGrowth:"fixed-width",width:"fill_container"}))
  return f
}

function authScreen(name, x, mode) {
  const s = Insert(document,{type:"frame",name,x,y:Y,width:1194,height:834,clip:true,fill:"$bg",theme:{stage:"sd"},placeholder:true})
  const left = Insert(s,{type:"frame",name:"Brand",width:500,height:"fill_container",fill:"$ink",layout:"vertical",padding:56,justifyContent:"space_between"})
  const lg = Insert(left,{type:"frame",name:"Logo",gap:12,alignItems:"center"})
  const mk = Insert(lg,{type:"frame",name:"Mark",width:44,height:44,cornerRadius:12,fill:"$star",justifyContent:"center",alignItems:"center"})
  Insert(mk,H({name:"G",content:"数",fontFamily:"Noto Sans JP",fontSize:24,fontWeight:"700",fill:"$ink"}))
  Insert(lg,H({name:"W",content:"Suugaku",fontSize:28,fontWeight:"600",fill:"#FFFFFF"}))
  const pitch = Insert(left,{type:"frame",name:"Pitch",layout:"vertical",gap:28,width:"fill_container"})
  Insert(pitch,H({name:"Headline",content:"Latihan olimpiade matematika, dari kelas 1 SD sampai SMA.",fontSize:38,fontWeight:"600",fill:"#FFFFFF",lineHeight:1.15,textGrowth:"fixed-width",width:"fill_container"}))
  const list = Insert(pitch,{type:"frame",name:"Benefits",layout:"vertical",gap:16,width:"fill_container"})
  for (const [ic,c,t] of [["book-open","$sky","Pelajaran singkat dengan contoh berpandu"],["repeat","$violet","Soal yang salah muncul lagi di waktu yang tepat"],["users","$teal","Satu akun untuk semua anak di keluarga"]]) {
    const r = Insert(list,{type:"frame",name:"Benefit",gap:14,alignItems:"center",width:"fill_container"})
    const b = Insert(r,{type:"frame",name:"Badge",width:40,height:40,cornerRadius:12,fill:"#2B3556",justifyContent:"center",alignItems:"center"})
    Insert(b,{type:"icon",name:"I",library:"lucide",icon:ic,width:20,height:20,fill:c})
    Insert(r,B({name:"T",content:t,fontSize:18,fill:"#D5DBEC",textGrowth:"fixed-width",width:"fill_container"}))
  }
  Insert(left,B({name:"Foot",content:"Tanpa iklan. Data anak hanya untuk keluargamu.",fontSize:14,fill:"#8C96B5"}))

  const right = Insert(s,{type:"frame",name:"FormSide",width:"fill_container",height:"fill_container",justifyContent:"center",alignItems:"center"})
  const form = Insert(right,{type:"frame",name:"Form",width:420,layout:"vertical",gap:22})
  const head = Insert(form,{type:"frame",name:"Head",layout:"vertical",gap:8,width:"fill_container"})
  Insert(head,B({name:"Eyebrow",content:"AKUN ORANG TUA",fontSize:14,fontWeight:"700",letterSpacing:1.4,fill:"$ink-3"}))
  Insert(head,H({name:"Title",content:mode==="login"?"Selamat datang kembali":"Buat akun keluarga",fontSize:34,fontWeight:"600"}))
  Insert(head,B({name:"Sub",content:mode==="login"?"Masuk untuk melanjutkan petualangan anak-anak.":"Setelah itu, kamu bisa menambahkan profil untuk setiap anak.",fontSize:17,textGrowth:"fixed-width",width:"fill_container"}))
  if (mode==="register-error") {
    const al = Insert(form,{type:"frame",name:"Alert",width:"fill_container",gap:12,padding:14,cornerRadius:"$radius-sm",fill:"$warn-tint",alignItems:"center"})
    Insert(al,{type:"icon",name:"I",library:"lucide",icon:"circle-alert",width:20,height:20,fill:"$warn"})
    Insert(al,B({name:"T",content:"Email ini sudah terdaftar. Coba masuk saja.",fontSize:15,fontWeight:"700",fill:"#8A4A0E",textGrowth:"fixed-width",width:"fill_container"}))
  }
  field(form,"Email",mode==="login"?"bunda@contoh.id":"ayah@keluarga.id",{icon:"mail",error:mode==="register-error"})
  if (mode==="login") field(form,"Kata sandi","••••••••••",{icon:"lock",eye:true,focus:true})
  else field(form,"Kata sandi","••••••",{icon:"lock",eye:true,focus:true,help:"Minimal 8 karakter. Kalimat pendek lebih mudah diingat dan lebih aman.",error:false})
  Insert(form,{type:"ref",ref:BTN,name:"Submit",width:"fill_container",descendants:{[BTN_LABEL]:{content:mode==="login"?"Masuk":"Buat akun"},[BTN_ICON]:{icon:"arrow-right"}}})
  const alt = Insert(form,{type:"frame",name:"Switch",gap:6,width:"fill_container",justifyContent:"center"})
  Insert(alt,B({name:"Q",content:mode==="login"?"Belum punya akun?":"Sudah punya akun?",fontSize:16}))
  Insert(alt,B({name:"L",content:mode==="login"?"Daftar":"Masuk",fontSize:16,fontWeight:"700",fill:"$sky"}))
  if (mode==="login") Insert(form,B({name:"Forgot",content:"Lupa kata sandi? Hubungi pengelola server untuk mengatur ulang.",fontSize:14,fill:"$ink-3",textAlign:"center",textGrowth:"fixed-width",width:"fill_container"}))
  Update(s,{placeholder:false})
  return s
}
a1 = authScreen("Masuk", 0, "login")
a2 = authScreen("Daftar (email terdaftar)", 1294, "register-error")

ac = Insert(document,{type:"frame",name:"Orang Tua — Akun",x:2588,y:Y,width:640,height:834,fill:"$bg",layout:"vertical",padding:32,gap:20,theme:{stage:"remaja"},placeholder:true})
Insert(ac,B({name:"Note",content:"Bagian baru di Area Orang Tua (tab \"Akun\")",fontSize:13,fill:"$ink-3"}))
const card = Insert(ac,{type:"frame",name:"AccountCard",width:"fill_container",layout:"vertical",gap:18,padding:24,cornerRadius:"$radius",fill:"$surface",stroke:"$line",strokeWidth:1})
Insert(card,H({name:"T",content:"Akun",fontSize:18,fontWeight:"700"}))
const em = Insert(card,{type:"frame",name:"Email",width:"fill_container",justifyContent:"space_between",alignItems:"center"})
const emt = Insert(em,{type:"frame",name:"Tx",layout:"vertical",gap:2})
Insert(emt,B({name:"L",content:"Email",fontSize:13,fontWeight:"600"}))
Insert(emt,B({name:"V",content:"ayah@keluarga.id",fontSize:16,fill:"$ink"}))
Insert(card,{type:"rectangle",name:"Div",width:"fill_container",height:1,fill:"$line"})
Insert(card,H({name:"PT",content:"Ganti kata sandi",fontSize:15,fontWeight:"600"}))
field(card,"Kata sandi sekarang","••••••••••",{icon:"lock"})
field(card,"Kata sandi baru","",{icon:"key-round",help:"Perangkat lain akan otomatis keluar."})
Insert(card,{type:"ref",ref:BTN,name:"Save",padding:[12,20],descendants:{[BTN_LABEL]:{content:"Simpan kata sandi",fontSize:15},[BTN_ICON]:{enabled:false}}})
const out = Insert(ac,{type:"frame",name:"Logout",width:"fill_container",gap:16,padding:24,cornerRadius:"$radius",fill:"$surface",stroke:"$line",strokeWidth:1,alignItems:"center"})
const ot = Insert(out,{type:"frame",name:"Tx",layout:"vertical",gap:4,width:"fill_container"})
Insert(ot,H({name:"T",content:"Keluar dari perangkat ini",fontSize:15,fontWeight:"600"}))
Insert(ot,B({name:"S",content:"Anak perlu kamu masukkan lagi lewat email dan kata sandi.",fontSize:13,textGrowth:"fixed-width",width:"fill_container"}))
Insert(out,{type:"ref",ref:BTN2,name:"Out",padding:[10,16],descendants:{[BTN2_LABEL]:{content:"Keluar",fontSize:15},[BTN2_ICON]:{icon:"log-out",fill:"$warn",width:18,height:18}}})
Update(ac,{placeholder:false})
for (const id of [a1,a2,ac]) Get(id,(n,c)=>c.problems && Print(n.name,"|",c.parentCtx?.node.name,"|",c.problems))
const m = {[a1]:"12-masuk",[a2]:"13-daftar-error",[ac]:"14-orang-tua-akun"}
for (const [id,n] of Object.entries(m)) { Export([id],"html-tailwind","./reference/"+n+".html"); Export([id],"png","./screens/"+n,{scale:1}) }
