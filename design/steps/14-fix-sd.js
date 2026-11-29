Get(n=>n.type==="text" && n.content==="Latihan olimpiade matematika, dari kelas 1 SD sampai SMA." && Update(n.id,{content:"Latihan olimpiade matematika untuk anak SD, kelas 1 sampai 6."}))
const pd = Get((n,c)=>{ if(c.depth===0){ c.skipChildren(); return n.name==="Area Orang Tua"?n.id:undefined } })[0]
Get(pd,(n)=>{
  if (n.type==="frame" && n.name==="LevelHead") { for (const ch of Get(n.id,{depth:1}).children.slice(7)) Delete(ch.id) }
  if (n.type==="frame" && n.name && n.name.startsWith("R ")) { for (const ch of Get(n.id,{depth:1}).children.slice(7)) Delete(ch.id) }
})
const ids = Get((n,c)=>{ if(c.depth===0){ c.skipChildren(); return ["Area Orang Tua","Masuk","Daftar (email terdaftar)"].includes(n.name)?[n.name,n.id]:undefined } })
const m={"Area Orang Tua":"11-orang-tua","Masuk":"12-masuk","Daftar (email terdaftar)":"13-daftar-error"}
for (const [n,id] of ids) { Export([id],"html-tailwind","./reference/"+m[n]+".html"); Export([id],"png","./screens/"+m[n],{scale:1}) }
