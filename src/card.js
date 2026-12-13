const ink='#201b27', violet='#6336d4', cream='#fffdf3', gold='#ffdc50'
function graphic(w,h){
 const canvas=document.createElement('canvas')
 canvas.width=w;canvas.height=h
 const c=canvas.getContext('2d')
 function box(x,y,w,h,r,color,border=0){
   c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=color;c.fill()
   if(border){c.strokeStyle=ink;c.lineWidth=border;c.stroke()}
 }
 function text(s,x,y,size,weight,color,align='left',limit=1100){
   c.fillStyle=color;c.font=weight+' '+size+'px P, sans-serif'
   c.textAlign=align;c.fillText(s,x,y,limit)
 }
 function icon(id,x,y,k,flip=1){
   c.save();c.translate(x,y);c.scale(k*flip,k);c.fillStyle=ink
   c.fill(new Path2D($(id+' path').getAttribute('d')))
   if(id==='#imp'){
     c.translate(70,60);c.rotate(-Math.PI/15);c.translate(-70,-60)
     for(const a of [52,89]){
       c.fillStyle=cream;c.beginPath();c.ellipse(a,57,16,23,0,0,7);c.fill()
       c.fillStyle=ink;c.beginPath();c.ellipse(a+5,63,8,12,0,0,7);c.fill()
     }
     c.lineWidth=4;c.strokeStyle=cream;c.lineCap='round';c.stroke(new Path2D('M63 92q9-11 17-1'))
   }
   c.restore()
 }
 function grid(){
   box(0,0,w,h,0,'#ded6fc')
   for(let x=10;x<w;x+=24)for(let y=10;y<h;y+=24)box(x,y,3,3,1,'#bcafe2')
 }
 return {c,canvas,box,text,icon,grid}
}
async function artFonts(){
 await Promise.all([400,500,600,700].map(v=>document.fonts.load(v+' 48px P')))
}
function renderCard(game,hide=false){
 const {canvas,c,box,text,icon,grid}=graphic(1080,680)
 c.beginPath();c.roundRect(0,0,1080,680,48);c.clip();grid()
 icon('#imp',46,32,.72)
 text('Perplexed',162,105,64,700,ink)
 text('lyramakesmusic.github.io/perplexity-game',1030,85,26,500,'#534963','right',522)
 // All four choices travel with the card, even when the sentence is hidden.
 c.font='600 29px P'
 const choices=Object.keys(labels).map(key=>({key,label:verdictLabel(key),width:c.measureText(verdictLabel(key)).width+72}))
 const gap=(1000-choices.reduce((sum,x)=>sum+x.width,0))/3
 let left=40
 choices.forEach(({key,label,width},i)=>{
   const selected=key===game.verdict
   const tone=selected?ink:'#534963'
   c.save();c.translate(left+width/2,631)
   if(selected)c.rotate(-.045)
   c.translate(-width/2,0)
   if(selected)box(0,-31,width,62,31,gold,3)
   text(label,56,10,29,600,tone)
   c.translate(13,-17);c.scale(1.45,1.45)
   c.strokeStyle=tone;c.lineWidth=1.7;c.lineCap='round'
   c.beginPath();c.arc(12,12,10.6,0,7);c.stroke()
   c.stroke(new Path2D(faces[i]))
   c.restore()
   left+=width+gap
 })
 const number=fmt(game.value)
 const colors=['#515b85','#585582','#66517f','#794e7b','#91486a','#a33f56','#ad423c','#b54c25']
 const chunks=game.tokens.map(t=>({s:t.text.replace(/\s/g,' '),color:colors[Math.min(7,Math.max(0,Math.floor(t.bits/2)))]}))
 const words=[]
 for(const t of chunks){
   for(const s of t.s.split(/( +)/).filter(Boolean)){
     if(!words.length || s.startsWith(' '))words.push([])
     words.at(-1).push({...t,s})
   }
 }
 function wrap(size){
   c.font='500 '+size+'px P, sans-serif'
   const lines=[{parts:[],width:0}]
   let line=lines[0]
   function newline(){line={parts:[],width:0};lines.push(line)}
   function add(t){
     if(!line.width && !t.s.trim())return
     const width=c.measureText(t.s).width
     if(line.width+width>934)newline()
     line.parts.push({...t,width});line.width+=width
   }
   for(const word of words){
     const width=word.reduce((n,t)=>n+c.measureText(t.s).width,0)
     if(line.width && line.width+width>934)newline()
     for(const t of word){
       if(width>934)for(const ch of t.s)add({...t,s:ch})
       else add(t)
     }
   }
   return lines
 }
 let size=42,lines=hide?[]:wrap(size)
 while(lines.length*size*1.22>264 && size>26)lines=wrap(--size)
 const maxRows=Math.floor(264/(size*1.22))
 if(lines.length>maxRows){
   lines.length=maxRows
   const last=lines.at(-1)
   const dots={s:'...',color:ink,width:c.measureText('...').width}
   while(last.width+dots.width>934)last.width-=last.parts.pop().width
   last.parts.push(dots);last.width+=dots.width
 }
 const height=Math.max(154,lines.length*size*1.22+36)
 const top=574-height,cy=(top+126)/2
 const numSize=Math.min(182,(top-146)*.95)
 c.font='600 '+numSize+'px P'
 const scale=Math.min(1,792/c.measureText(number).width)
 const half=scale*c.measureText(number).width/2
 text(number,540,cy+.34*numSize*scale,numSize*scale,600,'#52379e','center')
 icon('#rays',540-half-20,cy-24,.7,-1);icon('#rays',540+half+20,cy-24,.7)
 box(47,top+5,994,height,19,ink)
 box(42,top,994,height,19,cream,3)
 if(hide){
   const step=Math.min(96,916/chunks.length)
   chunks.forEach((t,i)=>box(540-step*chunks.length/2+i*step,top+height/2-22,step*.86,44,4,t.color))
 }else{
   lines.forEach(({parts,width},i)=>{
     const y=top+height/2+(i-(lines.length-1)/2)*size*1.22+size*.34
     let x=540-width/2
     for(const t of parts){text(t.s,x,y,size,500,t.color);x+=t.width}
   })
 }

 box(3,3,1074,674,46,'transparent',5)
 const small=document.createElement('canvas')
 small.width=600;small.height=378
 const ctx=small.getContext('2d')
 ctx.imageSmoothingQuality='high'
 ctx.drawImage(canvas,0,0,600,378)
 return small
}
function previewArt(){
 const {c,canvas,box,text,icon,grid}=graphic(1200,630)
 grid()
 c.save();c.translate(600,326);c.rotate(-.035)
 box(-514,-207,1048,460,26,ink)
 box(-524,-218,1048,460,26,cream,5)
 for(let y=99;y<220;y+=62)box(-475,y,950,2,0,'#dfdcec')
 icon('#imp',-469,-103,1.59)
 text('Perplexed',-221,54,151,700,ink,'left',628)
 icon('#rays',414,-40,1.13)
 text('Can you surprise a language model?',0,146,46,600,violet,'center')
 c.translate(287,-262);c.rotate(.17)
 box(0,0,220,78,0,'#ffdc50ec')
 c.strokeStyle='#edbc42';c.lineWidth=2
 for(let x=3;x<190;x+=18){c.beginPath();c.moveTo(x,78);c.lineTo(x+30,0);c.stroke()}
 c.restore()
 return canvas
}
const png=canvas=>new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
share.onclick=async()=>{
 const game=current
 if(!game)return
 const content=show('Share score')
 content.innerHTML='<div id="art"></div><label><input type="checkbox"> Hide sentence</label><div id="save"><button id="copyImage">Copy image</button><button id="send">Share image</button><button id="savePNG">Save PNG</button><button id="copyText">Copy text</button></div><div id="feedback" role="status"></div>'
 await artFonts()
 if(!dialog.open || !$('#art'))return
 const check=$('#content input')
 let file
 async function redraw(){
   $('#feedback').textContent=''
   $('#copyImage').disabled=$('#send').disabled=$('#savePNG').disabled=true
   const card=renderCard(game,check.checked)
   $('#art').replaceChildren(card)
   const blob=await png(card)
   if(!card.isConnected)return
   $('#copyImage').disabled=$('#send').disabled=$("#savePNG").disabled=false
   file=new File([blob],'perplexed-'+Math.round(game.value)+'.png',{type:'image/png'})
   $('#send').hidden=!navigator.canShare?.({files:[file]})
   $('#copyImage').hidden=!navigator.clipboard?.write || !window.ClipboardItem
 }
 check.onchange=redraw
 await redraw()
 if(!dialog.open || !$('#savePNG'))return
 $('#savePNG').onclick=()=>{
   const a=document.createElement('a');a.download=file.name;a.href=URL.createObjectURL(file);a.click()
   setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 }
 const feedback=$('#feedback')
 $('#copyImage').onclick=async()=>{
   const image=file
   try{
     await navigator.clipboard.write([new ClipboardItem({'image/png':image})])
     if(image===file)feedback.textContent='Image copied!'
   }catch{feedback.textContent='Clipboard unavailable. Try Save PNG.'}
 }
 $('#send').onclick=async()=>{
   try{await navigator.share({files:[file]})}
   catch(e){if(e.name!=='AbortError')feedback.textContent='Try Save PNG instead.'}
 }
 $('#copyText').onclick=async()=>{
   const value='Perplexed · '+fmt(game.value)+' · '+verdictLabel(game.verdict)+'\n'+(check.checked?'':sentence(game)+'\n')+'https://lyramakesmusic.github.io/perplexity-game/'
   try{await navigator.clipboard.writeText(value);$('#feedback').textContent='Text copied!'}catch{window.prompt('Copy your result',value)}
 }
}
