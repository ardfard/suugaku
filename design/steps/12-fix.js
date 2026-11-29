Get(n=>n.type==="text" && n.content==="Anak perlu kamu masukkan lagi lewat email dan kata sandi." && Update(n.id,{content:"Untuk masuk lagi, perlu email dan kata sandi akun."}))
const id = Get((n,c)=>{ if(c.depth===0){ c.skipChildren(); return n.name==="Orang Tua — Akun"?n.id:undefined } })[0]
Export([id],"html-tailwind","./reference/14-orang-tua-akun.html")
