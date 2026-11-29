(function(){
"use strict";
const $=id=>document.getElementById(id);
let cancelled=false,activeRecorder=null,activeStream=null,activeAudio=null,activeUrls=[];
function waitEvent(el,ok,fail,timeout=15000){
 return new Promise((resolve,reject)=>{if(ok())return resolve();let timer=setTimeout(()=>done(new Error("Media loading timed out.")),timeout);function done(err){clearTimeout(timer);el.removeEventListener("loadeddata",loaded);el.removeEventListener("canplay",loaded);el.removeEventListener("load",loaded);el.removeEventListener("error",bad);err?reject(err):resolve()}function loaded(){done()}function bad(){done(new Error("A media file could not be decoded."))}el.addEventListener("loadeddata",loaded,{once:true});el.addEventListener("canplay",loaded,{once:true});el.addEventListener("load",loaded,{once:true});el.addEventListener("error",bad,{once:true})});
}
function overlay(title,total){
 const box=document.createElement("div");box.id="filmRenderOverlay";box.style.cssText="position:fixed;inset:0;z-index:9999;display:grid;place-items:center;padding:18px;background:#030711eF;backdrop-filter:blur(12px);";
 box.innerHTML='<section style="width:min(520px,100%);padding:24px;border:1px solid #4a7892;border-radius:12px;background:linear-gradient(145deg,#14243a,#19152d);box-shadow:0 20px 80px #000b;color:#edf8ff;font-family:Manrope,Arial,sans-serif"><div style="font:10px monospace;letter-spacing:2px;color:#8cecf0">INFINITY MOTION STUDIO · EXPORT</div><h2 style="margin:10px 0;font-size:25px">Rendering your film</h2><p id="filmRenderStatus" style="color:#a8bfd2;font-size:13px">Preparing '+title.replace(/[&<>"]/g,"")+'…</p><div style="height:8px;border-radius:20px;background:#0a1220;overflow:hidden;margin:20px 0 9px"><div id="filmRenderBar" style="height:100%;width:0;background:linear-gradient(90deg,#43d9df,#8d7aff,#e29dff);transition:width .12s"></div></div><div style="display:flex;justify-content:space-between;font:10px monospace;color:#9ab1c6"><span id="filmRenderPercent">0%</span><span>'+total.toFixed(1)+' SEC SEQUENCE</span></div><button id="filmRenderCancel" style="margin-top:20px;padding:10px 15px;border:1px solid #62859a;border-radius:5px;background:#142c40;color:#eafaff">Cancel render</button></section>';
 document.body.append(box);$("filmRenderCancel").onclick=()=>{cancelled=true;$("filmRenderStatus").textContent="Cancelling…";$("filmRenderCancel").disabled=true};return box;
}
function drawCover(ctx,canvas,source){
 const w=canvas.width,h=canvas.height;ctx.fillStyle="#08111f";ctx.fillRect(0,0,w,h);
 if(source){const sw=source.videoWidth||source.naturalWidth||source.width,sh=source.videoHeight||source.naturalHeight||source.height;if(sw&&sh){const scale=Math.max(w/sw,h/sh),dw=sw*scale,dh=sh*scale;ctx.drawImage(source,(w-dw)/2,(h-dh)/2,dw,dh);return}}
 const g=ctx.createRadialGradient(w*.5,h*.48,20,w*.5,h*.5,w*.7);g.addColorStop(0,"#24546d");g.addColorStop(.55,"#1b2445");g.addColorStop(1,"#080d19");ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
}
function slate(ctx,canvas,scene,shot,index){
 drawCover(ctx,canvas,null);const w=canvas.width,h=canvas.height;
 ctx.strokeStyle="#83eaf055";ctx.lineWidth=2;ctx.strokeRect(48,48,w-96,h-96);
 ctx.textAlign="center";ctx.fillStyle="#b7fff4";ctx.shadowColor="#63ddec";ctx.shadowBlur=28;ctx.font="bold 104px Georgia";ctx.fillText("∞",w/2,h/2-12);ctx.shadowBlur=0;
 ctx.fillStyle="#d8eaff";ctx.font="600 28px Arial";ctx.fillText(String(shot.name||"Untitled shot").slice(0,80),w/2,h/2+90);
 ctx.fillStyle="#89a9c5";ctx.font="16px monospace";ctx.fillText((scene.name||"SCENE")+"  ·  SHOT "+String(index+1).padStart(2,"0"),w/2,h/2+128);
}
async function loadImage(blob){const url=URL.createObjectURL(blob);activeUrls.push(url);const img=new Image();img.src=url;await waitEvent(img,()=>img.complete&&img.naturalWidth>0);return img}
async function loadVideo(blob){const url=URL.createObjectURL(blob);activeUrls.push(url);const v=document.createElement("video");v.src=url;v.muted=true;v.playsInline=true;v.preload="auto";await waitEvent(v,()=>v.readyState>=2);try{v.currentTime=0}catch{}return v}
function cleanup(){
 if(activeRecorder&&activeRecorder.state!=="inactive")try{activeRecorder.stop()}catch{}
 if(activeStream)activeStream.getTracks().forEach(t=>t.stop());
 if(activeAudio)try{activeAudio.close()}catch{}
 activeUrls.forEach(u=>URL.revokeObjectURL(u));activeUrls=[];activeRecorder=null;activeStream=null;activeAudio=null;
 const box=$("filmRenderOverlay");if(box)box.remove();
}
async function render(project,assets,toast){
 if(!project||!Array.isArray(project.scenes))return toast("Open a production before rendering.");
 const shots=project.scenes.flatMap(scene=>(scene.shots||[]).map(shot=>({scene,shot}))).filter(x=>Number(x.shot.duration)>0);
 if(!shots.length)return toast("Add at least one shot before rendering.");
 if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream)return toast("This browser does not support video export. Try a current Chrome browser.");
 const total=shots.reduce((n,x)=>n+Math.max(.5,Number(x.shot.duration)||0),0);
 const byId=new Map((assets||[]).map(a=>[a.id,a]));
 const missing=shots.filter(({shot})=>!byId.has(shot.mediaId)&&!byId.has(shot.audioMediaId)).length;
 cancelled=false;const ui=overlay(project.name||"Untitled production",total);
 const setStatus=s=>{const e=$("filmRenderStatus");if(e)e.textContent=s};
 const progress=n=>{const p=Math.max(0,Math.min(100,n/total*100));if($("filmRenderBar"))$("filmRenderBar").style.width=p+"%";if($("filmRenderPercent"))$("filmRenderPercent").textContent=Math.floor(p)+"%"};
 let ctx=null,canvas=null,recorder=null,chunks=[],audioCtx=null,audioDest=null;
 try{
  canvas=document.createElement("canvas");canvas.width=1280;canvas.height=720;ctx=canvas.getContext("2d",{alpha:false});
  drawCover(ctx,canvas,null);
  activeStream=canvas.captureStream(24);
  const audioItems=[...new Set(shots.map(x=>x.shot.audioMediaId).filter(Boolean))].map(id=>byId.get(id)).filter(Boolean);
  if(audioItems.length&&window.AudioContext){
   audioCtx=new AudioContext();activeAudio=audioCtx;audioDest=audioCtx.createMediaStreamDestination();
   for(const item of audioItems){
    if(!item.file&&!item.blob)continue;
    const buffer=await (item.file||item.blob).arrayBuffer();
    item.__decoded=await audioCtx.decodeAudioData(buffer.slice(0));
   }
   activeStream.addTrack(audioDest.stream.getAudioTracks()[0]);
  }
  const mime=["video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm"].find(x=>MediaRecorder.isTypeSupported(x));
  if(!mime)throw new Error("This browser does not offer a supported WebM export format.");
  recorder=new MediaRecorder(activeStream,{mimeType:mime,videoBitsPerSecond:6500000});activeRecorder=recorder;
  const finished=new Promise((resolve,reject)=>{recorder.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data)};recorder.onerror=()=>reject(new Error("The browser stopped the recording unexpectedly."));recorder.onstop=()=>resolve()});
  recorder.start(1000);
  let elapsed=0;
  const audioStart=audioCtx?audioCtx.currentTime+.25:0;
  if(audioCtx){
   let offset=0;
   for(const {shot} of shots){
    const duration=Math.max(.5,Number(shot.duration)||0),item=byId.get(shot.audioMediaId);
    if(item?.__decoded){const source=audioCtx.createBufferSource();source.buffer=item.__decoded;source.connect(audioDest);const playFor=Math.min(duration,item.__decoded.duration);if(playFor>0)source.start(audioStart+offset,0,playFor)}
    offset+=duration;
   }
   await audioCtx.resume();
  }
  for(let i=0;i<shots.length;i++){
   if(cancelled)break;
   const {scene,shot}=shots[i],duration=Math.max(.5,Number(shot.duration)||0),visual=byId.get(shot.mediaId);
   setStatus("Rendering shot "+(i+1)+" of "+shots.length+" · "+(shot.name||"Untitled"));
   let source=null,kind=visual?.kind;
   try{
    if(visual&&(visual.file||visual.blob)){
     if(kind==="image")source=await loadImage(visual.file||visual.blob);
     else if(kind==="video")source=await loadVideo(visual.file||visual.blob);
    }
   }catch(e){setStatus("A shot's media could not be loaded; using a slate for that shot.");source=null;kind=null}
   if(source&&kind==="video"){try{await source.play()}catch{source=null;kind=null}}
   const start=performance.now();
   await new Promise(resolve=>{
    const frame=()=>{
     if(cancelled){resolve();return}
     const t=(performance.now()-start)/1000;
     if(source&&kind==="video"){if(source.readyState>=2)drawCover(ctx,canvas,source);else slate(ctx,canvas,scene,shot,i)}
     else if(source&&kind==="image")drawCover(ctx,canvas,source);
     else slate(ctx,canvas,scene,shot,i);
     progress(elapsed+Math.min(duration,t));
     if(t>=duration){if(source&&kind==="video")source.pause();resolve();return}
     requestAnimationFrame(frame);
    };requestAnimationFrame(frame);
   });
   if(source&&kind==="video")source.pause();
   elapsed+=duration;
  }
  if(recorder.state!=="inactive")recorder.stop();
  await finished;
  if(cancelled){cleanup();toast("Render cancelled. No video was saved.");return}
  const blob=new Blob(chunks,{type:recorder.mimeType||"video/webm"});
  if(!blob.size)throw new Error("The export was empty. Please try again.");
  const url=URL.createObjectURL(blob);activeUrls.push(url);
  const link=document.createElement("a");link.href=url;link.download=(project.name||"infinity-film").replace(/[^a-z0-9-_]+/gi,"-").replace(/^-|-$/g,"")+".webm";link.textContent="Download your rendered film";link.style.cssText="display:block;margin-top:18px;padding:13px;text-align:center;border:1px solid #75dce7;border-radius:5px;background:linear-gradient(100deg,#14566a,#34316b);color:white;text-decoration:none;font-weight:700";
  const section=ui.querySelector("section");const cancel=$("filmRenderCancel");if(cancel)cancel.remove();setStatus("Your film is ready · "+(blob.size/1024/1024).toFixed(1)+" MB · WebM");progress(total);section.append(link);
  link.addEventListener("click",()=>{setTimeout(()=>{cleanup()},1500)},{once:true});
  toast("Your film is ready to download.");
 }catch(e){toast(e.message||"The render could not be completed.");cleanup()}
 finally{
  if(recorder&&recorder.state!=="inactive")try{recorder.stop()}catch{}
  if(!cancelled&&$("filmRenderOverlay")&&$("filmRenderStatus")?.textContent!=="Your film is ready · "+(chunks.reduce((n,c)=>n+c.size,0)/1024/1024).toFixed(1)+" MB · WebM")cleanup();
 }
}
window.InfinityFilmRenderer={render};
})();