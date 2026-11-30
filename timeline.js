(() => {
  "use strict";
  const STORE="infinity-motion-studio-fresh-v1";
  const $=s=>document.querySelector(s);
  const read=()=>{try{const value=JSON.parse(localStorage.getItem(STORE)||"[]");return Array.isArray(value)?value:[];}catch{return[];}};
  const write=projects=>{try{localStorage.setItem(STORE,JSON.stringify(projects));return true;}catch{alert("Browser storage is full. Export a workspace backup before continuing.");return false;}};
  const esc=value=>String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
  const duration=scene=>{const value=Number(scene.durationSeconds);return Number.isFinite(value)&&value>0?Math.min(3600,value):5;};
  const fmt=seconds=>{const s=Math.max(0,Math.round(seconds));return String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0");};
  function current(){const projects=read();const select=$("#timelineProject");return {projects,project:projects.find(p=>p.id===select?.value)||projects[0]||null};}
  function ensureSelect(){const select=$("#timelineProject");if(!select)return;const previous=select.value;const projects=read();select.replaceChildren();projects.forEach(p=>{const o=document.createElement("option");o.value=p.id;o.textContent=p.name;select.append(o);});select.disabled=!projects.length;if(projects.some(p=>p.id===previous))select.value=previous;}
  function saveField(sceneIndex,key,value){const {projects,project}=current();if(!project)return;project.scenes=project.scenes||[];if(!project.scenes[sceneIndex])return;project.scenes[sceneIndex][key]=value;if(write(projects))render();}
  function render(){
    const {project}=current(),list=$("#timelineSceneList"),ruler=$("#timelineRuler");if(!list||!ruler)return;
    if(!project){list.innerHTML='<div class="quiet-empty">Create a production and add scenes in Storyboard Studio first.</div>';ruler.innerHTML='<span class="quiet-empty">No timeline yet.</span>';$("#timelineRuntime").textContent="00:00";$("#timelineSceneCount").textContent="0";$("#timelineShotCount").textContent="0";return;}
    const scenes=Array.isArray(project.scenes)?project.scenes:[];let total=0;scenes.forEach(s=>total+=duration(s));
    $("#timelineRuntime").textContent=fmt(total);$("#timelineSceneCount").textContent=String(scenes.length);$("#timelineShotCount").textContent=String(scenes.reduce((n,s)=>n+Math.max(1,Number(s.shotCount)||1),0));
    $("#timelineHint").textContent=scenes.length?"Edit each scene's timing and direction below. Total runtime updates as you work.":"Add scenes in Storyboard Studio to start building your edit.";
    ruler.replaceChildren();
    if(!scenes.length){ruler.innerHTML='<span class="quiet-empty">Your scene timeline will appear here.</span>';list.innerHTML='<div class="quiet-empty">No scenes yet. Add your first scene in Storyboard Studio.</div>';return;}
    scenes.forEach((scene,index)=>{const block=document.createElement("div");block.className="timeline-block";block.style.flex=String(duration(scene));block.title=(scene.title||"Scene "+(index+1))+" · "+fmt(duration(scene));const label=document.createElement("span");label.textContent=String(index+1).padStart(2,"0")+" · "+(scene.title||"Untitled");block.append(label);ruler.append(block);});
    list.replaceChildren();
    scenes.forEach((scene,index)=>{
      const card=document.createElement("article");card.className="timeline-scene";
      const head=document.createElement("div");head.className="timeline-scene-head";const title=document.createElement("b");title.textContent=String(index+1).padStart(2,"0")+" · "+(scene.title||"Untitled scene");const time=document.createElement("small");time.textContent="START "+fmt(scenes.slice(0,index).reduce((sum,s)=>sum+duration(s),0))+" · "+fmt(duration(scene));head.append(title,time);
      const fields=document.createElement("div");fields.className="timeline-fields";
      const add=(label,key,type,options,wide=false)=>{const wrap=document.createElement("label");wrap.textContent=label;if(wide)wrap.classList.add("wide-field");let input;if(type==="select"){input=document.createElement("select");options.forEach(value=>{const o=document.createElement("option");o.value=value;o.textContent=value;input.append(o);});}else{input=document.createElement("input");input.type=type;if(type==="number"){input.min="1";input.max="3600";input.step="1";}}input.value=scene[key]??(key==="durationSeconds"?5:key==="shotSize"?"Wide shot":key==="cameraMove"?"Locked-off tripod":key==="soundCue"?"":key==="shotCount"?1:"");input.addEventListener("change",()=>{let value=input.value;if(type==="number")value=Math.max(1,Math.min(3600,Number(value)||5));saveField(index,key,value);});wrap.append(input);fields.append(wrap);};
      add("Duration (seconds)","durationSeconds","number");add("Shot count","shotCount","number");add("Shot size","shotSize","select",["Extreme wide shot","Wide shot","Medium shot","Medium close-up","Close-up","Extreme close-up","Insert / detail"]);add("Camera movement","cameraMove","select",["Locked-off tripod","Slow dolly in","Dolly out","Tracking / follow shot","Pan","Tilt","Handheld / shoulder rig","Steadicam / gimbal","Crane / jib","Orbit / 360° move","First-person POV"]);add("Sound / dialogue cue","soundCue","text",null,true);
      card.append(head,fields);const foot=document.createElement("div");foot.className="timeline-foot";foot.textContent=(scene.location||"Location TBD")+" · "+(scene.mood||"Mood TBD");card.append(foot);list.append(card);
    });
  }
  function exportFile(name,content,type){const blob=new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function exportCsv(){const {project}=current();if(!project)return;const scenes=project.scenes||[];const rows=[["Scene","Title","Start (seconds)","Duration (seconds)","Shot count","Shot size","Camera movement","Sound cue","Location","Mood"],...scenes.map((s,i)=>[i+1,s.title||"",scenes.slice(0,i).reduce((n,x)=>n+duration(x),0),duration(s),s.shotCount||1,s.shotSize||"Wide shot",s.cameraMove||"Locked-off tripod",s.soundCue||"",s.location||"",s.mood||""] )];const csv=rows.map(row=>row.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(",")).join("\r\n");exportFile((project.name||"production").replace(/[^a-z0-9]+/gi,"-").toLowerCase()+"-shot-list.csv",csv,"text/csv;charset=utf-8");}
  function exportEdl(){const {project}=current();if(!project)return;let frame=0;const fps=24,lines=["TITLE: "+(project.name||"Untitled production"),"FCM: NON-DROP FRAME",""];(project.scenes||[]).forEach((s,i)=>{const frames=Math.max(1,Math.round(duration(s)*fps)),start=frame,end=frame+frames;const tc=f=>{const sec=Math.floor(f/fps),ff=f%fps;return "00:"+String(Math.floor(sec/60)).padStart(2,"0")+":"+String(sec%60).padStart(2,"0")+":"+String(ff).padStart(2,"0");};lines.push(String(i+1).padStart(3,"0")+"  AX       V     C        "+tc(start)+" "+tc(end)+" "+tc(start)+" "+tc(end),"* FROM CLIP NAME: "+(s.title||"Scene "+(i+1)),"* SHOT: "+(s.shotSize||"Wide shot")+" | "+(s.cameraMove||"Locked-off tripod"),"* SOUND: "+(s.soundCue||"Not specified"),"");frame=end;});exportFile((project.name||"production").replace(/[^a-z0-9]+/gi,"-").toLowerCase()+"-edit-decision-list.edl",lines.join("\n"),"text/plain;charset=utf-8");}
  window.renderInfinityTimeline=()=>{ensureSelect();render();};
  document.addEventListener("change",event=>{if(event.target.id==="timelineProject")render();});
  document.addEventListener("click",event=>{const button=event.target.closest("[data-timeline-export]");if(!button)return;if(button.dataset.timelineExport==="csv")exportCsv();if(button.dataset.timelineExport==="edl")exportEdl();});
  window.addEventListener("storage",event=>{if(event.key===STORE)render();});
  if(location.hash==="#timeline")window.renderInfinityTimeline();
})();
