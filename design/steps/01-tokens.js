SetVariables({
  "bg": {type:"color", value:"#FBF7F0"},
  "surface": {type:"color", value:"#FFFFFF"},
  "surface-2": {type:"color", value:"#F4EEE3"},
  "line": {type:"color", value:"#E8DFD0"},
  "ink": {type:"color", value:"#1E2742"},
  "ink-2": {type:"color", value:"#5A6378"},
  "ink-3": {type:"color", value:"#8C93A3"},
  "primary": {type:"color", value:"#1E2742"},
  "on-primary": {type:"color", value:"#FFFFFF"},
  "success": {type:"color", value:"#1F9D55"},
  "success-tint": {type:"color", value:"#E3F6EA"},
  "warn": {type:"color", value:"#D9731A"},
  "warn-tint": {type:"color", value:"#FFF0E0"},
  "star": {type:"color", value:"#F5B301"},
  "coral": {type:"color", value:"#E8604F"}, "coral-tint": {type:"color", value:"#FDE9E5"},
  "amber": {type:"color", value:"#E39B12"}, "amber-tint": {type:"color", value:"#FDF1D9"},
  "lime": {type:"color", value:"#5FA82E"}, "lime-tint": {type:"color", value:"#EAF5DF"},
  "teal": {type:"color", value:"#12948F"}, "teal-tint": {type:"color", value:"#DDF3F1"},
  "sky": {type:"color", value:"#2F86D8"}, "sky-tint": {type:"color", value:"#E1EFFC"},
  "violet": {type:"color", value:"#7A5BE0"}, "violet-tint": {type:"color", value:"#EEE9FC"},
  "pink": {type:"color", value:"#D9518F"}, "pink-tint": {type:"color", value:"#FBE6F0"},
  "font-head": {type:"string", value:[{value:"Fredoka",theme:{stage:"sd"}},{value:"Inter",theme:{stage:"remaja"}}]},
  "font-body": {type:"string", value:[{value:"Andika",theme:{stage:"sd"}},{value:"Inter",theme:{stage:"remaja"}}]},
  "fs-question": {type:"number", value:[{value:30,theme:{stage:"sd"}},{value:20,theme:{stage:"remaja"}}]},
  "fs-body": {type:"number", value:[{value:20,theme:{stage:"sd"}},{value:16,theme:{stage:"remaja"}}]},
  "answer-h": {type:"number", value:[{value:96,theme:{stage:"sd"}},{value:56,theme:{stage:"remaja"}}]},
  "radius": {type:"number", value:[{value:20,theme:{stage:"sd"}},{value:12,theme:{stage:"remaja"}}]},
  "radius-sm": {type:"number", value:[{value:12,theme:{stage:"sd"}},{value:8,theme:{stage:"remaja"}}]}
})

const pos = {x:0, y:0}
comps = Insert(document,{type:"frame",name:"Komponen",x:0,y:0,layout:"horizontal",gap:40,padding:40,fill:"#EFE9DE",theme:{stage:"sd"},placeholder:true})

btn = Insert(comps,{type:"frame",name:"Button/Primary",reusable:true,layout:"horizontal",gap:10,padding:[18,32],cornerRadius:"$radius",fill:"$primary",justifyContent:"center",alignItems:"center"})
Insert(btn,{type:"text",name:"Label",content:"Periksa",fontFamily:"$font-head",fontSize:22,fontWeight:"600",fill:"$on-primary"})
Insert(btn,{type:"icon",name:"Icon",library:"lucide",icon:"arrow-right",width:22,height:22,fill:"$on-primary"})

btn2 = Insert(comps,{type:"frame",name:"Button/Secondary",reusable:true,layout:"horizontal",gap:10,padding:[16,24],cornerRadius:"$radius",fill:"$surface",stroke:"$line",strokeWidth:2,justifyContent:"center",alignItems:"center"})
Insert(btn2,{type:"icon",name:"Icon",library:"lucide",icon:"lightbulb",width:20,height:20,fill:"$amber"})
Insert(btn2,{type:"text",name:"Label",content:"Petunjuk",fontFamily:"$font-head",fontSize:18,fontWeight:"500",fill:"$ink"})

iconBtn = Insert(comps,{type:"frame",name:"IconButton",reusable:true,width:56,height:56,cornerRadius:28,fill:"$surface",stroke:"$line",strokeWidth:2,justifyContent:"center",alignItems:"center"})
Insert(iconBtn,{type:"icon",name:"Icon",library:"lucide",icon:"volume-2",width:26,height:26,fill:"$ink"})

ans = Insert(comps,{type:"frame",name:"AnswerOption",reusable:true,layout:"horizontal",gap:16,width:280,height:"$answer-h",padding:[0,20],cornerRadius:"$radius",fill:"$surface",stroke:"$line",strokeWidth:3,alignItems:"center"})
k = Insert(ans,{type:"frame",name:"Key",width:40,height:40,cornerRadius:20,fill:"$surface-2",justifyContent:"center",alignItems:"center"})
Insert(k,{type:"text",name:"KeyLabel",content:"A",fontFamily:"$font-head",fontSize:18,fontWeight:"600",fill:"$ink-2"})
Insert(ans,{type:"text",name:"Value",content:"🍌",fontFamily:"$font-body",fontSize:40,fill:"$ink"})

chip = Insert(comps,{type:"frame",name:"DomainChip",reusable:true,layout:"horizontal",gap:6,padding:[6,12],cornerRadius:999,fill:"$violet-tint",alignItems:"center"})
Insert(chip,{type:"ellipse",name:"Dot",width:10,height:10,fill:"$violet"})
Insert(chip,{type:"text",name:"Label",content:"Pola & Barisan",fontFamily:"$font-body",fontSize:15,fontWeight:"700",fill:"$violet"})

stars = Insert(comps,{type:"frame",name:"Stars",reusable:true,layout:"horizontal",gap:2})
for (const [i,on] of [[1,true],[2,true],[3,false]]) Insert(stars,{type:"icon",name:"Star"+i,library:"lucide",icon:"star",width:20,height:20,fill: on ? "$star" : "$line"})

prog = Insert(comps,{type:"frame",name:"ProgressBar",reusable:true,width:240,height:12,cornerRadius:6,fill:"$surface-2",layout:"horizontal"})
Insert(prog,{type:"frame",name:"Fill",width:150,height:"fill_container",cornerRadius:6,fill:"$success"})

Update(comps,{placeholder:false})
Export([comps],"png","./exports")
