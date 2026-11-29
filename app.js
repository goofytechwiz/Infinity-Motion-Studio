(()=>{const $=id=>document.getElementById(id);const STORE="infinity-motion-studio-productions-v3";let projects=[],current=null,activeShot=null,view="home",media=[],playing=false,raf=0,lastTick=0,zoom=65,playTime=0,labFile=null,labUrl=null,labBrief="",imageAuthClient=null,imageAuthSession=null,imageGenerating=false;const video=$("filmVideo"),image=$("filmImage");
const uid=()=>crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random().toString(16).slice(2);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function toast(s){const t=$("toast");t.textContent=s;t.classList.add("show");clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.classList.remove("show"),2500)}
function stamp(s){s=Math.max(0,s||0);let h=Math.floor(s/3600),m=Math.floor(s%3600/60),v=Math.floor(s%60),f=Math.floor(s%1*24);return[h,m,v,f].map(n=>String(n).padStart(2,"0")).join(":")}
function short(s){let m=Math.floor(s/60),v=Math.floor(s%60);return String(m).padStart(2,"0")+":"+String(v).padStart(2,"0")}
function makeShot(n){return{id:uid(),name:"Shot "+String(n).padStart(2,"0"),kind:"Wide",duration:5,description:"Describe the action, camera movement, and visual intention for this shot.",mediaId:null}}
function makeProject(name,type){const p={id:uid(),name,type,updated:Date.now(),scenes:[{id:uid(),name:"Scene 01 · Opening",location:"New scene",shots:[makeShot(1)]}]};projects.unshift(p);current=p.id;activeShot=p.scenes[0].shots[0].id;saveAll();renderProjects();openStudio();toast("Your new production is ready.");}
function saveAll(){try{localStorage.setItem(STORE,JSON.stringify(projects));if(current){localStorage.setItem("infinity-motion-studio-active-project",current);const p=projects.find(x=>x.id===current);if(p)p.updated=Date.now()} }catch(e){toast("Browser storage is full. Project could not be saved.")}}
function persist(){if(current){try{localStorage.setItem("infinity-motion-studio-active-project",current)}catch{}}const p=projects.find(x=>x.id===current);if(!p)return;p.updated=Date.now();saveAll();renderProjects();$("topProjectName").textContent=p.name;$("studioProjectName").textContent=p.name}
function currentProject(){return projects.find(p=>p.id===current)}
function findShot(id){const p=currentProject();if(!p)return null;for(const s of p.scenes){const shot=s.shots.find(x=>x.id===id);if(shot)return{scene:s,shot}}return null}
function showView(name){view=name;["homeView","libraryView","studioView","storyboardsView","assetsView","creationView"].forEach(id=>$(id).classList.add("hidden"));if(name==="home")$("homeView").classList.remove("hidden");if(name==="productions")$("libraryView").classList.remove("hidden");if(name==="studio")$("studioView").classList.remove("hidden");if(name==="storyboards")$("storyboardsView").classList.remove("hidden");if(name==="assets")$("assetsView").classList.remove("hidden");if(name==="creation")$("creationView").classList.remove("hidden");document.querySelectorAll(".rail-link").forEach(b=>b.classList.toggle("active",b.dataset.view===name||name==="studio"&&b.dataset.view==="productions"));if(name==="home")$("topProjectName").textContent="Your next world begins here";if(name==="productions"){ $("libraryEyebrow").textContent="YOUR WORKSPACE";$("libraryTitle").textContent="Productions";$("libraryDesc").textContent="Every story, all in one place.";renderLibrary()}if(name==="studio")$("topProjectName").textContent=currentProject()?.name||"Production workspace";if(name==="storyboards"){$("topProjectName").textContent="Visual development";renderStoryboard()}if(name==="assets"){$("topProjectName").textContent="Production asset vault";renderAssetVault()}if(name==="creation")$("topProjectName").textContent="AI-assisted Creation Lab"}
function renderProjects(){
 const grid=$("recentGrid");
 const sceneTotal=projects.reduce((n,p)=>n+(p.scenes||[]).length,0);
 const shotTotal=projects.reduce((n,p)=>n+(p.scenes||[]).reduce((m,x)=>m+(x.shots||[]).length,0),0);
 $("homeProjectCount").textContent=projects.length; $("homeSceneCount").textContent=sceneTotal; $("homeShotCount").textContent=shotTotal;
 const featured=projects[0],art=$("featuredArt"),action=$("featuredAction");
 if(featured){
  const scenes=featured.scenes||[],shots=scenes.reduce((n,x)=>n+(x.shots||[]).length,0);
  $("featuredEyebrow").textContent="LATEST PRODUCTION · "+String(featured.type||"FILM").toUpperCase();
  $("featuredTitle").textContent=featured.name;
  $("featuredDescription").textContent="Your latest production is ready to continue. Pick up with your scenes, shot list and visual references.";
  $("featuredFacts").innerHTML="<span>"+String(scenes.length).padStart(2,"0")+" · SCENES PLANNED</span><span>"+String(shots).padStart(2,"0")+" · SHOTS IN YOUR STORY</span>";
  art.classList.toggle("has-cover",!!featured.coverImage);
  art.innerHTML=featured.coverImage?'<img src="'+featured.coverImage+'" alt="Production cover artwork">':'<span class="featured-orbit"></span><span class="featured-infinity">∞</span><small>'+esc(String(featured.type||"FILM").toUpperCase())+' · YOUR CREATIVE UNIVERSE</small>';
  action.innerHTML="Continue this production <span>↗</span>"; action.onclick=()=>openProject(featured.id);
 }else{
  $("featuredEyebrow").textContent="READY WHEN YOU ARE"; $("featuredTitle").textContent="Every great film starts with an idea.";
  $("featuredDescription").textContent="Create your first production, then bring its scenes, shots, artwork, sound and performances together.";
  $("featuredFacts").innerHTML="<span>01 · CREATE A PROJECT</span><span>02 · BUILD YOUR FIRST SCENE</span>";
  art.classList.remove("has-cover"); art.innerHTML='<span class="featured-orbit"></span><span class="featured-infinity">∞</span><small>YOUR NEXT WORLD BEGINS HERE</small>';
  action.innerHTML="＋ Start your first production <span>↗</span>"; action.onclick=openCreate;
 }
 if(!projects.length){grid.innerHTML='<div class="empty-production"><span>✧</span><b>Your first production is waiting.</b><p>Your projects, scenes and shots will appear here as you create them.</p><button class="outline-cta" id="emptyCreate">＋ Create production</button></div>';$("emptyCreate").onclick=openCreate;return;}
 grid.innerHTML=projects.slice(0,3).map((p,i)=>{const scenes=(p.scenes||[]).length;const shots=(p.scenes||[]).reduce((n,x)=>n+(x.shots||[]).length,0);const type=String(p.type||"Film").toLowerCase().replace(/[^a-z0-9]+/g,"-");const updated=p.updated?new Date(p.updated).toLocaleDateString():"Recently";
 return '<article class="production-card production-card-'+(i+1)+'"><div class="production-art art-'+type+'">'+(p.coverImage?'<img class="production-cover" src="'+p.coverImage+'" alt="Project cover image">':'<span class="art-orbit orbit-one"></span><span class="art-orbit orbit-two"></span><span class="art-mark">∞</span><small class="art-label">'+esc(String(p.type||"FILM").toUpperCase())+' · PROJECT '+String(i+1).padStart(2,"0")+'</small><span class="art-frame">FRAME / 001</span>')+'</div><div class="production-info"><div class="production-title-row"><b>'+esc(p.name)+'</b><span class="project-status">IN PROGRESS</span></div><p>'+scenes+' SCENES <i>·</i> '+shots+' SHOTS <i>·</i> UPDATED '+esc(updated.toUpperCase())+'</p><button class="continue-project" type="button" data-project="'+esc(p.id)+'">Continue production <span>↗</span></button></div></article>';}).join("");
 grid.querySelectorAll("[data-project]").forEach(el=>el.onclick=()=>openProject(el.dataset.project));
}
function renderStoryboard(){
 const host=$("storyboardBoard");if(!host)return;
 if(!projects.length){host.innerHTML='<div class="storyboard-empty"><span>▤</span><h2>Stories become scenes.<br><em>Scenes become cinema.</em></h2><p>Create a production to start arranging its visual story.</p><button class="outline-cta" id="storyboardNew">＋ Start a production</button></div>';const b=$("storyboardNew");if(b)b.onclick=openCreate;return}
 host.innerHTML=projects.map(p=>{
  const scenes=p.scenes.map((s,i)=>{
   const shots=s.shots.map((sh,k)=>'<button class="storyboard-shot" data-story-project="'+p.id+'" data-story-shot="'+sh.id+'"><span class="storyboard-frame"><i></i><b>'+String(k+1).padStart(2,"0")+'</b><em>'+esc(sh.kind||"Wide")+'</em></span><span class="storyboard-shot-copy"><strong>'+esc(sh.name)+'</strong><small>'+Number(sh.duration||0).toFixed(1)+' sec</small><span>'+esc(sh.description||"No director notes yet.")+'</span></span></button>').join("");
   return '<article class="storyboard-scene"><div class="storyboard-scene-head"><span>SCENE '+String(i+1).padStart(2,"0")+'</span><b>'+esc(s.name)+'</b><small>'+s.shots.length+' SHOTS</small></div><div class="storyboard-shots">'+shots+'</div></article>';
  }).join("");
  return '<section class="storyboard-project"><header class="storyboard-project-head"><div><span class="eyebrow">'+esc(p.type.toUpperCase())+' · STORYBOARD</span><h2>'+esc(p.name)+'</h2><p>'+p.scenes.length+' scenes · '+p.scenes.reduce((n,s)=>n+s.shots.length,0)+' shots · '+new Date(p.updated).toLocaleDateString()+'</p></div><button class="outline-cta" data-story-open="'+p.id+'">Open production ↗</button></header><div class="storyboard-scenes">'+scenes+'</div></section>';
 }).join("");
 host.querySelectorAll("[data-story-open]").forEach(b=>b.onclick=()=>openProject(b.dataset.storyOpen));
 host.querySelectorAll("[data-story-shot]").forEach(b=>b.onclick=()=>{openProject(b.dataset.storyProject);selectShot(b.dataset.storyShot)});
}
function renderLibrary(){const grid=$("libraryGrid");if(!projects.length){grid.innerHTML='<div class="empty-production"><span>✧</span><b>No productions yet.</b><p>Create your first film, animation, or visual project.</p><button class="outline-cta" id="libraryCreateEmpty">＋ New production</button></div>';$("libraryCreateEmpty").onclick=openCreate;return}grid.innerHTML=projects.map(p=>'<article class="production-card" data-project="'+p.id+'"><div class="production-art"><span>∞</span></div><div class="production-info"><b>'+esc(p.name)+'</b><p>'+esc(p.type.toUpperCase())+' · '+p.scenes.length+' SCENES · '+p.scenes.reduce((a,s)=>a+s.shots.length,0)+' SHOTS</p></div></article>').join("");grid.querySelectorAll(".production-card").forEach(el=>el.onclick=()=>openProject(el.dataset.project))}
async function openProject(id){current=id;try{localStorage.setItem("infinity-motion-studio-active-project",id)}catch{}const p=currentProject();if(!p)return;activeShot=p.scenes[0]?.shots[0]?.id||null;media.forEach(m=>URL.revokeObjectURL(m.url));media=[];persist();await loadProjectAssets(id);if(current===id)openStudio()}
async function loadProjectAssets(projectId){if(!window.InfinityAssets)return;try{const items=await window.InfinityAssets.list(projectId);if(current!==projectId)return;items.forEach(item=>{if(media.some(m=>m.id===item.id))return;media.push({...item,file:item.blob,url:URL.createObjectURL(item.blob),assetId:item.id})});renderAssets()}catch(e){toast("Saved media could not be loaded: "+(e.message||"Storage error"))}}
function openStudio(){const p=currentProject();if(!p)return;showView("studio");$("studioProjectName").textContent=p.name;renderScenes();renderTimeline();renderInspector();renderAssets();selectShot(activeShot)}
function renderScenes(){const p=currentProject();if(!p)return;const host=$("sceneList");host.innerHTML=p.scenes.map((s,i)=>'<div class="scene-card '+(s.shots.some(x=>x.id===activeShot)?"active":"")+'" data-scene="'+s.id+'"><div class="scene-card-head"><b>'+esc(s.name)+'</b><span>'+String(s.shots.length).padStart(2,"0")+' SHOTS</span></div>'+s.shots.map(sh=>'<div class="shot-item '+(sh.id===activeShot?"active":"")+'" data-shot="'+sh.id+'"><span class="shot-thumb">'+(sh.mediaId?"▶":sh.audioMediaId?"♫":"✧")+'</span><span class="shot-name">'+esc(sh.name)+'</span></div>').join("")+'<button class="scene-add-shot" data-add-shot="'+s.id+'">＋ Add shot to scene</button></div>').join("");host.querySelectorAll("[data-shot]").forEach(el=>el.onclick=()=>selectShot(el.dataset.shot));host.querySelectorAll("[data-add-shot]").forEach(el=>el.onclick=()=>addShot(el.dataset.addShot));$("sceneCount").textContent=String(p.scenes.length).padStart(2,"0")+" SCENES";$("shotCount").textContent=String(p.scenes.reduce((a,s)=>a+s.shots.length,0)).padStart(2,"0")+" SHOTS"}
function selectShot(id){const found=findShot(id);if(!found)return;stop();activeShot=id;const p=currentProject();const idx=p.scenes.flatMap(s=>s.shots).findIndex(x=>x.id===id);playTime=p.scenes.flatMap(s=>s.shots).slice(0,idx).reduce((a,x)=>a+x.duration,0);$("activeShotTitle").textContent=found.scene.name+" · "+found.shot.name;$("stageStatus").textContent=(found.shot.mediaId||found.shot.audioMediaId)?"MEDIA LOADED":"STANDBY";renderScenes();renderTimeline();renderInspector();showMedia(found.shot);updateClock()}
function showMedia(shot){const m=media.find(x=>x.id===shot.mediaId),a=media.find(x=>x.id===shot.audioMediaId);video.pause();video.removeAttribute("src");video.load();video.style.display="none";const audio=$("filmAudio");audio.pause();audio.removeAttribute("src");audio.load();if(a?.kind==="audio")audio.src=a.url;image.hidden=true;$("stageEmpty").style.display="flex";if(!m){$("stageEmpty").querySelector("span").textContent=a?"SOUND IS PART OF THE STORY":"THE FRAME IS YOURS";$("stageEmpty").querySelector("p").textContent=a?"Audio attached: "+a.name:"Import footage or create shots to begin your film.";return}if(m.kind==="video"){video.src=m.url;video.style.display="block";$("stageEmpty").style.display="none"}else if(m.kind==="image"){image.src=m.url;image.hidden=false;$("stageEmpty").style.display="none"}else{$("stageEmpty").querySelector("span").textContent="SOUND IS PART OF THE STORY";$("stageEmpty").querySelector("p").textContent=m.name}}
function renderInspector(){const host=$("inspectorContent"),found=findShot(activeShot);if(!found){host.innerHTML='<div class="inspector-empty"><span>◈</span><b>Select a shot</b><p>Shot details and creative controls will appear here.</p></div>';return}const sh=found.shot;host.innerHTML='<div class="inspector-section"><h4>SHOT DETAILS</h4><div class="field-row"><label>Shot name</label><input id="shotName" value="'+esc(sh.name)+'"></div><div class="field-row"><label>Shot type</label><select id="shotKind">'+["Wide","Establishing","Medium","Close-up","Extreme close-up","Over-the-shoulder","POV","Aerial","Tracking"].map(x=>'<option '+(sh.kind===x?"selected":"")+'>'+x+'</option>').join("")+'</select></div><div class="field-row"><label>Duration (sec)</label><input id="shotDuration" type="number" min=".5" max="999" step=".5" value="'+sh.duration+'"></div></div><div class="inspector-section"><h4>DIRECTOR NOTES</h4><textarea id="shotDescription" rows="5" style="width:100%;resize:vertical;background:#0c131e;border:1px solid #35475b;color:#dce9f3;border-radius:3px;padding:8px;font:9px/1.6 var(--body)">'+esc(sh.description)+'</textarea></div><div class="inspector-section"><h4>SHOT MEDIA</h4><div style="font-size:9px;color:#91a4b8;margin-bottom:9px">'+([sh.mediaId,sh.audioMediaId].filter(Boolean).map(id=>esc(media.find(m=>m.id===id)?.name||"Saved media")).join(" · ")||"No media assigned")+'</div><button class="outline-cta" id="attachMedia">＋ Attach media</button></div>';const bind=(id,key,convert=v=>v)=>$(id).addEventListener("change",e=>{sh[key]=convert(e.target.value);persist();renderScenes();renderTimeline();if(key==="name")$("activeShotTitle").textContent=found.scene.name+" · "+sh.name});bind("shotName","name");bind("shotKind","kind");bind("shotDuration","duration",v=>Math.max(.5,Number(v)||5));bind("shotDescription","description");$("attachMedia").onclick=()=>$( "mediaInput").click();const assetSection=document.createElement("div");assetSection.className="inspector-section";assetSection.innerHTML='<h4>PRODUCTION ASSET BIN</h4><div class="field-row"><label>Choose saved media</label><select id="shotAssetSelect"><option value="">Select an imported asset…</option>'+media.map(m=>'<option value="'+esc(m.id)+'">'+esc(m.name)+' · '+m.kind.toUpperCase()+'</option>').join("")+'</select></div><button class="outline-cta" id="attachSavedAsset" type="button">Attach selected asset to shot</button><small style="display:block;color:#91a4b8;margin-top:8px">Video and stills attach to the picture lane. Audio attaches to the audio lane.</small>';host.append(assetSection);$("attachSavedAsset").onclick=()=>{const item=media.find(m=>m.id===$("shotAssetSelect").value);if(!item)return toast("Choose an asset first.");if(item.kind==="audio")sh.audioMediaId=item.id;else sh.mediaId=item.id;persist();renderTimeline();selectShot(sh.id);toast(item.name+" attached to "+sh.name)};}
function renderTimeline(){
 const p=currentProject();if(!p)return;const shots=p.scenes.flatMap(s=>s.shots);const total=Math.max(20,shots.reduce((a,x)=>a+x.duration,0)+5);const width=Math.max(700,total*zoom);
 const ruler=$("ruler");ruler.style.width=width+"px";ruler.innerHTML=Array.from({length:Math.ceil(total/5)+1},(_,i)=>'<span>'+short(i*5)+'</span>').join("");
 $("timelineTrack").style.width=(width+75)+"px";$("videoLane").style.width=width+"px";$("audioLane").style.width=width+"px";let pos=0;
 $("videoLane").innerHTML=shots.map(sh=>{const left=pos*zoom,w=sh.duration*zoom;pos+=sh.duration;return '<div class="timeline-clip '+(sh.id===activeShot?"active":"")+'" data-timeline-shot="'+sh.id+'" style="left:'+left+'px;width:'+Math.max(25,w)+'px"><span class="clip-title">'+esc(sh.name)+'</span><button class="trim-handle" type="button" data-trim-shot="'+sh.id+'" aria-label="Trim clip end"></button></div>'}).join("");
 let audioPos=0;const audioClips=shots.map(sh=>{const left=audioPos*zoom,w=sh.duration*zoom;audioPos+=sh.duration;if(!sh.audioMediaId)return "";const item=media.find(m=>m.id===sh.audioMediaId);return '<div class="audio-timeline-clip" data-audio-shot="'+sh.id+'" style="left:'+left+'px;width:'+Math.max(25,w)+'px" title="'+esc(item?.name||"Audio asset")+'">♫ '+esc(item?.name||"Audio")+'</div>'}).join("");$("audioLane").innerHTML=audioClips||'<div class="audio-placeholder">AUDIO TRACK · IMPORT AUDIO TO ADD A SOUND CLIP</div>';
 $("videoLane").querySelectorAll("[data-timeline-shot]").forEach(el=>el.onclick=e=>{if(!e.target.closest(".trim-handle"))selectShot(el.dataset.timelineShot)});$("audioLane").querySelectorAll("[data-audio-shot]").forEach(el=>el.onclick=()=>selectShot(el.dataset.audioShot));
 $("videoLane").querySelectorAll("[data-trim-shot]").forEach(handle=>{handle.onpointerdown=e=>{e.preventDefault();e.stopPropagation();const sh=findShot(handle.dataset.trimShot)?.shot;if(!sh)return;const x=e.clientX,d=sh.duration;const move=ev=>{sh.duration=Math.max(.5,Math.round((d+(ev.clientX-x)/zoom)*2)/2);handle.parentElement.style.width=Math.max(25,sh.duration*zoom)+"px"};const up=()=>{window.removeEventListener("pointermove",move);window.removeEventListener("pointerup",up);persist();renderTimeline();if(activeShot===sh.id)renderInspector();toast("Clip duration updated.")};window.addEventListener("pointermove",move);window.addEventListener("pointerup",up,{once:true})}});
 const scrub=e=>{if(e.target.closest(".timeline-clip")||e.target.closest(".track-name"))return;const rect=$("videoLane").getBoundingClientRect();seekTimeline(Math.max(0,(e.clientX-rect.left)/zoom))};
 $("ruler").onclick=scrub;$("videoLane").onclick=scrub;$("timelineDuration").textContent=short(total);$("timelineHint").textContent=shots.length+" shots · drag clip edge to trim · tap ruler to seek";updateClock()
}
function seekTimeline(t){const p=currentProject();if(!p)return;const shots=p.scenes.flatMap(s=>s.shots);let cursor=0;for(const sh of shots){if(t<=cursor+sh.duration){const offset=Math.max(0,t-cursor);if(activeShot!==sh.id){selectShot(sh.id);if(video.src)video.addEventListener("loadedmetadata",()=>{if(Number.isFinite(video.duration))video.currentTime=Math.min(video.duration,offset)},{once:true});const audio=$("filmAudio");if(audio?.src)audio.addEventListener("loadedmetadata",()=>{if(Number.isFinite(audio.duration))audio.currentTime=Math.min(audio.duration,offset)},{once:true})}else if(video.readyState>=1&&Number.isFinite(video.duration))video.currentTime=Math.min(video.duration,offset);const audio=$("filmAudio");if(audio&&audio.src&&audio.readyState>=1&&Number.isFinite(audio.duration))audio.currentTime=Math.min(audio.duration,offset);playTime=t;updateClock();return}cursor+=sh.duration}playTime=cursor;updateClock()}
function updateClock(){const t=stamp(playTime);$("timeReadout").textContent=t;$("stageTimecode").textContent=t;$("timelinePlayhead").style.left=(75+playTime*zoom)+"px"}
function addScene(){const p=currentProject();if(!p)return;const n=p.scenes.length+1;const s={id:uid(),name:"Scene "+String(n).padStart(2,"0")+" · New scene",location:"New scene",shots:[makeShot(1)]};p.scenes.push(s);persist();activeShot=s.shots[0].id;renderScenes();selectShot(activeShot);toast("Scene added to your production.")}
function addShot(sceneId){const p=currentProject();if(!p)return;const s=p.scenes.find(x=>x.id===sceneId)||p.scenes[0];if(!s)return;const sh=makeShot(s.shots.length+1);s.shots.push(sh);persist();activeShot=sh.id;renderScenes();selectShot(sh.id);toast("New shot added.")}
function removeShot(){const found=findShot(activeShot);if(!found)return toast("Select a shot first.");if(found.scene.shots.length===1&&currentProject().scenes.length===1)return toast("A production must keep at least one shot.");found.scene.shots=found.scene.shots.filter(x=>x.id!==activeShot);if(!found.scene.shots.length){const p=currentProject();p.scenes=p.scenes.filter(x=>x.id!==found.scene.id)}const p=currentProject();activeShot=p.scenes[0].shots[0].id;persist();renderScenes();selectShot(activeShot);toast("Shot removed.")}
function importMedia(){ $("mediaInput").click()}
function captureProjectCover(file,project){
 if(!file||!project||project.coverImage||!window.createImageBitmap)return;
 createImageBitmap(file).then(bitmap=>{
  const canvas=document.createElement("canvas");canvas.width=480;canvas.height=270;
  const ctx=canvas.getContext("2d");const scale=Math.max(480/bitmap.width,270/bitmap.height);
  const w=bitmap.width*scale,h=bitmap.height*scale;ctx.drawImage(bitmap,(480-w)/2,(270-h)/2,w,h);bitmap.close?.();
  try{project.coverImage=canvas.toDataURL("image/jpeg",.66);persist();}catch(e){toast("The cover image could not be saved in browser storage.");}
 }).catch(()=>{});
}
async function handleFiles(files){const found=findShot(activeShot),project=currentProject();let added=0;for(const file of [...files]){const kind=file.type.startsWith("video/")?"video":file.type.startsWith("audio/")?"audio":file.type.startsWith("image/")?"image":null;if(!kind)continue;let id=uid(),assetId=null;try{if(window.InfinityAssets){const saved=await window.InfinityAssets.save(file,{name:file.name,kind,source:"Production Import"});id=saved.id;assetId=saved.id}}catch(e){toast("Could not save "+file.name+": "+(e.message||"Storage error"));continue}const m={id,assetId,name:file.name,kind,url:URL.createObjectURL(file),file};media.push(m);if(found){if(kind==="audio")found.shot.audioMediaId=id;else if(!found.shot.mediaId)found.shot.mediaId=id}if(kind==="image"&&project&&!project.coverImage)captureProjectCover(file,project);added++}persist();renderAssets();renderScenes();renderTimeline();if(found)selectShot(found.shot.id);toast(added+" media file(s) saved to this production.");}
function renderAssets(){$("assetMini").innerHTML=media.length?media.slice(-5).map(m=>'<span class="asset-pill" title="'+esc(m.name)+'">'+(m.kind==="video"?"▶":m.kind==="audio"?"♫":"▧")+" "+esc(m.name)+'</span>').join(""):'<span>No media imported yet</span>'}
function play(){const found=findShot(activeShot);if(!found)return toast("Select a shot first.");const m=media.find(x=>x.id===found.shot.mediaId),a=media.find(x=>x.id===found.shot.audioMediaId);if((!m||m.kind!=="video")&&(!a||a.kind!=="audio"))return toast("Attach video or audio media to this shot first.");const tasks=[];if(m?.kind==="video")tasks.push(video.play());if(a?.kind==="audio"&&$("filmAudio").src)tasks.push($("filmAudio").play());Promise.all(tasks).then(()=>{playing=true;$("playPause").textContent="Ⅱ";lastTick=performance.now();raf=requestAnimationFrame(tick)}).catch(()=>toast("Media playback was blocked. Tap play again."))}
function tick(now){if(!playing)return;const d=Math.max(0,(now-lastTick)/1000);lastTick=now;playTime+=d;updateClock();const found=findShot(activeShot),audio=$("filmAudio");if(found&&((video.src&&video.ended)||(!video.src&&audio?.src&&audio.ended))){stop();return}raf=requestAnimationFrame(tick)}
function stop(){playing=false;cancelAnimationFrame(raf);if(video)video.pause();const a=$("filmAudio");if(a)a.pause();$("playPause").textContent="▶"}
function openCreate(type){$("createForm").reset();if(type)$("projectTypeInput").value=type;$("createDialog").showModal();$("projectNameInput").focus()}
function closeCreate(){$("createDialog").close()}

function labMode(){return document.querySelector('input[name="labMode"]:checked')?.value||"image-create"}
function labBuild(){
 const mode=labMode(),prompt=$("labPrompt").value.trim(),style=$("labStyle").value,camera=$("labCamera").value,duration=$("labDuration").value,aspect=$("labAspect").value,character=$("labCharacter").value.trim();
 if(!prompt)return toast("Describe what you want to create or change first.");
 const needsImage=mode==="image-edit"||mode==="image-video"||mode==="animation";
 if(needsImage&&!labFile)return toast("Choose an image for this workflow first.");
 const labels={"image-create":"IMAGE CREATION","image-edit":"IMAGE EDITING","image-video":"IMAGE TO VIDEO","animation":"IMAGE ANIMATION","text-video":"TEXT TO VIDEO"};
 const label=labels[mode]||"IMAGE CREATION";
 const stillMode=mode==="image-create"||mode==="image-edit";
 const parts=[label+".", "Visual style: "+style+".", stillMode?(mode==="image-create"?"Create an original still image: ":"Edit the supplied image according to this direction: ")+prompt:"Scene action: "+prompt, "Aspect ratio: "+aspect+"."];
 if(!stillMode)parts.push("Camera: "+camera+".","Target length: "+duration+".");
 if(mode==="image-edit")parts.push("Preserve the important subject identity and composition unless the direction explicitly changes them.");
 if(character)parts.push("Character / visual continuity: "+character);
 labBrief=parts.join("\\n\\n");
 $("labBriefTitle").textContent=label+" · "+style;
 $("labBriefText").textContent=labBrief;
 $("labBriefTags").innerHTML="<span>"+label+"</span><span>"+(stillMode?"STILL IMAGE":duration.toUpperCase())+"</span><span>"+aspect.split(" · ")[0]+"</span>";
 toast("Creative brief prepared. No AI generation or editing has been started.");
}
function labReset(){
 $("labPrompt").value="";$("labCharacter").value="";$("labStyle").selectedIndex=0;$("labCamera").selectedIndex=0;$("labDuration").selectedIndex=0;$("labAspect").selectedIndex=0;
 document.querySelector('input[name="labMode"][value="image-create"]').checked=true;
 labFile=null;labBrief="";if(labUrl){URL.revokeObjectURL(labUrl);labUrl=null}
 $("labImagePreview").hidden=true;$("labImagePreview").removeAttribute("src");$("labUploadTitle").textContent="Optional visual reference";$("labUploadHint").textContent="Upload an image when editing or animating an existing visual";$("labMonitor").innerHTML='<div class="lab-monitor-mark">∞</div><span>YOUR NEXT CREATION</span><small>WRITE A PROMPT OR ADD A REFERENCE IMAGE</small>';$("labBriefTitle").textContent="Your direction will appear here.";$("labBriefText").textContent="Choose an image or motion workflow and describe the result you want. We'll assemble a production-ready creative brief.";$("labBriefTags").innerHTML="<span>IMAGE / TEXT INPUT</span><span>DIRECTOR CONTROL</span>";
 document.querySelectorAll(".lab-mode").forEach(x=>x.classList.toggle("active",x.contains(document.querySelector('input[name="labMode"]:checked'))));
 $("labUpload").classList.remove("lab-upload-disabled");
 updateImageAuthUI();
}
function labAddShot(){
 if(!labBrief)return toast("Build your creative brief first.");
 const p=currentProject();if(!p)return toast("Create or open a production first.");
 const scene=p.scenes[0];const sh=makeShot(scene.shots.length+1);sh.name="Creative Brief "+String(scene.shots.length+1).padStart(2,"0");sh.kind=labMode()==="animation"?"Animation":labMode()==="image-create"||labMode()==="image-edit"?"Image":"Wide";sh.duration=labMode()==="image-create"||labMode()==="image-edit"?5:Number.parseFloat($("labDuration").value)||5;sh.description=labBrief;scene.shots.push(sh);activeShot=sh.id;persist();openStudio();
 if(labFile)handleFiles([labFile]);
 toast("Creative brief added to your production timeline.");
}
const IMAGE_SUPABASE_URL="https://ceutalekgoeysdjnwnbp.supabase.co";
const IMAGE_SUPABASE_KEY="sb_publishable_JXVsHdbzyRQmR7cA6gFICg_xtHBZzX4";
const IMAGE_OWNER_EMAIL="contact.kaevorynstudios@gmail.com";
function updateImageAuthUI(){
 const user=imageAuthSession?.user||null;
 const email=String(user?.email||"").toLowerCase();
 const owner=email===IMAGE_OWNER_EMAIL;
 $("labAuthStatus").textContent=!user?"Sign in with the approved studio owner email to unlock private generation.":owner?"Signed in as the studio owner. Private generation access is available.":"Signed in as "+(user.email||"another account")+". This account is not approved for generation.";
 $("labSignIn").hidden=!!user;
 $("labSignOut").hidden=!user;
 const supported=labMode()==="image-create";
 $("labGenerate").disabled=!owner||!supported||imageGenerating;
 $("labGenerate").textContent=imageGenerating?"Generating image…":supported?"✧ Generate image":"This workflow is not connected yet";
}
function initImageAuth(){
 if(!window.supabase?.createClient){$("labAuthStatus").textContent="Secure sign-in could not load. Refresh the page and try again.";return}
 imageAuthClient=window.supabase.createClient(IMAGE_SUPABASE_URL,IMAGE_SUPABASE_KEY);
 imageAuthClient.auth.onAuthStateChange((_event,session)=>{imageAuthSession=session;updateImageAuthUI()});
 imageAuthClient.auth.getSession().then(({data,error})=>{if(error){$("labAuthStatus").textContent="Could not read the sign-in session. Please refresh.";return}imageAuthSession=data.session;updateImageAuthUI()});
 $("labSignIn").onclick=async()=>{
  const email=$("labOwnerEmail").value.trim().toLowerCase();
  if(email!==IMAGE_OWNER_EMAIL){$("labAuthStatus").textContent="Use the approved studio owner email address.";return}
  $("labSignIn").disabled=true;$("labAuthStatus").textContent="Sending a secure sign-in link…";
  const {error}=await imageAuthClient.auth.signInWithOtp({email,options:{emailRedirectTo:window.location.origin+window.location.pathname}});
  $("labSignIn").disabled=false;
  $("labAuthStatus").textContent=error?"Sign-in link could not be sent: "+error.message:"Check the owner inbox for the secure sign-in link, then open it on this device.";
 };
 $("labSignOut").onclick=async()=>{await imageAuthClient.auth.signOut();imageAuthSession=null;updateImageAuthUI();};
 updateImageAuthUI();
}
async function generateLabImage(){
 if(!imageAuthSession?.user||String(imageAuthSession.user.email||"").toLowerCase()!==IMAGE_OWNER_EMAIL)return toast("Sign in with the approved owner email first.");
 if(labMode()!=="image-create")return toast("The live image generator is currently connected to Image Creator only.");
 const raw=$("labPrompt").value.trim();if(raw.length<3)return toast("Describe the image you want to create first.");
 const style=$("labStyle").value;
 const prompt="Create one polished still image for a cinematic creative studio. Subject and scene: "+raw+". Visual style: "+style+". Use a deliberate composition, coherent lighting, detailed materials, and a professional finished image. Do not add captions, watermarks, or interface elements.";
 const aspect=$("labAspect").value.split(" · ")[0];
 if(!window.confirm("This will submit ONE image-generation request to Fal. It may incur a usage charge on the connected account. Continue?"))return;
 imageGenerating=true;updateImageAuthUI();$("labGenerateStatus").textContent="Submitting your image request securely…";
 try{
  const {data,error}=await imageAuthClient.functions.invoke("generate-image",{body:{prompt,aspect_ratio:aspect}});
  if(error)throw new Error(error.message||"Secure image request failed.");
  if(!data?.ok||!Array.isArray(data.images)||!data.images[0]?.url)throw new Error(data?.error||"The image service did not return an image.");
  const url=data.images[0].url;
  $("labMonitor").replaceChildren();
  const img=document.createElement("img");img.src=url;img.alt="Generated image result";img.className="lab-generated-image";
  const caption=document.createElement("span");caption.textContent="IMAGE CREATED · "+(data.model||"FAL");const imageLink=document.createElement("a");imageLink.id="generatedImageDownload";imageLink.href=url;imageLink.target="_blank";imageLink.rel="noopener";imageLink.textContent="Open generated image ↗";imageLink.className="outline-cta";$("labMonitor").append(img,caption,imageLink);window.InfinityAssets?.attachUrl(imageLink,{name:"infinity-generated-image.png",kind:"image",source:"Creation Lab"});
  $("labBriefTitle").textContent="Generated image · "+style;
  $("labBriefText").textContent=raw;
  $("labBriefTags").innerHTML="<span>GENERATED IMAGE</span><span>1K</span><span>"+aspect+"</span>";
  $("labGenerateStatus").textContent="Image created. Preview it above; use your browser's image save option to keep a copy.";
  toast("Your image has been generated.");
 }catch(error){
  $("labGenerateStatus").textContent="Generation didn't complete: "+(error?.message||"Unknown error")+". No automatic retry was made.";
  toast("Image generation did not complete.");
 }finally{imageGenerating=false;updateImageAuthUI();}
}
let vaultUrls=[];
async function renderAssetVault(){
 const host=$("assetVaultGrid"),status=$("assetVaultStatus");if(!host||!status)return;
 vaultUrls.forEach(URL.revokeObjectURL);vaultUrls=[];
 if(!window.InfinityAssets){status.textContent="Asset storage is unavailable in this browser.";return}
 status.textContent="Loading saved media…";
 try{
  const items=await window.InfinityAssets.list();
  status.textContent=items.length+" saved asset"+(items.length===1?"":"s")+" · Stored on this device";
  if(!items.length){host.innerHTML='<div class="storyboard-empty"><span>◈</span><h2>Your production library<br><em>starts here.</em></h2><p>Save a recording from Audio & Voice or Motion Studio to add it to this vault.</p></div>';return}
  host.innerHTML="";
  items.forEach(item=>{
   const card=document.createElement("article");card.className="asset-vault-card";
   const preview=document.createElement("div");preview.className="asset-vault-preview";
   const url=URL.createObjectURL(item.blob);vaultUrls.push(url);
   if(item.kind==="image"){const img=document.createElement("img");img.src=url;img.alt=item.name;preview.append(img)}
   else if(item.kind==="video"){const v=document.createElement("video");v.src=url;v.muted=true;v.playsInline=true;v.controls=true;preview.append(v)}
   else if(item.kind==="audio"){const a=document.createElement("audio");a.src=url;a.controls=true;preview.append(a)}
   else preview.textContent="◈";
   const info=document.createElement("div");info.className="asset-vault-info";
   const name=document.createElement("b");name.textContent=item.name;
   const meta=document.createElement("small");meta.textContent=(item.projectName||"Production")+" · "+(item.source||"Studio")+" · "+(item.size/1024/1024).toFixed(2)+" MB";
   const date=document.createElement("small");date.textContent=new Date(item.createdAt).toLocaleString();
   const actions=document.createElement("div");actions.className="asset-vault-actions";
   const download=document.createElement("a");download.className="outline-cta";download.href=url;download.download=item.name;download.textContent="↓ Download";
   const del=document.createElement("button");del.type="button";del.className="outline-cta";del.textContent="Remove";
   del.addEventListener("click",async()=>{if(!confirm("Remove "+item.name+" from this browser's production library?"))return;try{await window.InfinityAssets.remove(item.id);renderAssetVault()}catch(e){status.textContent="Could not remove this asset."}});
   actions.append(download,del);info.append(name,meta,date,actions);card.append(preview,info);host.append(card);
  });
 }catch(e){status.textContent="Could not load saved media: "+(e.message||"Storage error");}
}
function renderBtn(){if(!window.InfinityFilmRenderer)return toast("Film renderer is still loading. Refresh the studio and try again.");stop();const p=currentProject();window.InfinityFilmRenderer.render(p,media,toast)}
function saveProject(){persist();toast("Production, shot notes, and imported media are saved on this device.")}
document.querySelectorAll(".rail-link").forEach(b=>b.onclick=()=>showView(b.dataset.view));const openFloor=$("openProductionFloor");if(openFloor)openFloor.onclick=()=>currentProject()?openStudio():showView("productions");document.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>showView(b.dataset.view));["newProduction","startProduction","emptyCreate","libraryNew","storyboardNew"].forEach(id=>{const el=$(id);if(el)el.onclick=()=>openCreate()});document.querySelectorAll("[data-create]").forEach(b=>b.onclick=()=>openCreate(b.dataset.create));$("closeDialog").onclick=closeCreate;$("cancelDialog").onclick=closeCreate;$("createForm").onsubmit=e=>{e.preventDefault();const name=$("projectNameInput").value.trim();if(!name)return;makeProject(name,$("projectTypeInput").value);closeCreate()};$("backHome").onclick=()=>{stop();showView("productions")};$("addScene").onclick=addScene;$("addShot").onclick=()=>{const f=findShot(activeShot);addShot(f?.scene.id)};$("removeShot").onclick=removeShot;$("importBtn").onclick=importMedia;$("vaultImport").onclick=importMedia;$("mediaInput").onchange=e=>{handleFiles(e.target.files);e.target.value=""};$("saveBtn").onclick=saveProject;$("renderBtn").onclick=renderBtn;$("playPause").onclick=()=>playing?stop():play();$("jumpStart").onclick=()=>{playTime=0;updateClock()};$("jumpEnd").onclick=()=>{const p=currentProject();playTime=p.scenes.flatMap(s=>s.shots).reduce((a,x)=>a+x.duration,0);updateClock()};$("fullscreen").onclick=()=>{const el=$("cinemaStage");if(el.requestFullscreen)el.requestFullscreen().catch(()=>toast("Fullscreen unavailable."))};$("timelineZoom").oninput=e=>{zoom=Number(e.target.value);renderTimeline()};$("zoomLess").onclick=()=>{$("timelineZoom").value=Math.max(30,zoom-5);$("timelineZoom").dispatchEvent(new Event("input"))};$("zoomMore").onclick=()=>{$("timelineZoom").value=Math.min(120,zoom+5);$("timelineZoom").dispatchEvent(new Event("input"))};$("storyboardOpen").onclick=()=>current?openStudio():showView("productions");$("assetsOpen").onclick=()=>current?openStudio():showView("productions");const refreshVault=$("refreshAssetVault");if(refreshVault)refreshVault.onclick=renderAssetVault;$("helpBtn").onclick=()=>toast("Create a production, add scenes and shots, then import media to preview your footage.");$("brandHome").onclick=e=>{e.preventDefault();stop();showView("home")};
document.querySelectorAll('input[name="labMode"]').forEach(el=>el.addEventListener("change",()=>{const mode=labMode();document.querySelectorAll(".lab-mode").forEach(x=>x.classList.toggle("active",x.contains(document.querySelector('input[name="labMode"]:checked'))));const needsImage=mode==="image-edit"||mode==="image-video"||mode==="animation";$("labUpload").classList.toggle("lab-upload-disabled",mode==="image-create"||mode==="text-video");$("labUploadTitle").textContent=labFile?labFile.name:mode==="image-edit"?"Upload an image to edit":mode==="image-create"||mode==="text-video"?"Optional visual reference":"Add a starting image";$("labUploadHint").textContent=needsImage?"An image is required for this workflow": "Start from a text prompt, with an optional visual reference";$("labPrompt").placeholder=mode==="image-edit"?"Describe exactly what to change, remove, add, or restyle...":mode==="image-create"?"Describe the image you want to create, including subject, setting, lighting, and mood...":"Describe the action, atmosphere, and camera direction for your scene...";updateImageAuthUI();}));
$("labImageInput").onchange=e=>{const file=e.target.files?.[0];if(!file)return;labFile=file;if(labUrl)URL.revokeObjectURL(labUrl);labUrl=URL.createObjectURL(file);$("labImagePreview").src=labUrl;$("labImagePreview").hidden=false;$("labUploadTitle").textContent=file.name;$("labUploadHint").textContent="Reference image selected · "+Math.round(file.size/1024)+" KB";$("labMonitor").innerHTML='<img src="'+labUrl+'" alt="Selected visual reference"><span>REFERENCE FRAME LOADED</span>'};
$("labPrepare").onclick=labBuild;$("labReset").onclick=labReset;$("labAddShot").onclick=labAddShot;$("labGenerate").onclick=generateLabImage;
video.addEventListener("ended",stop);window.addEventListener("beforeunload",()=>media.forEach(m=>URL.revokeObjectURL(m.url)));
const toolSearch=$("toolSearch");if(toolSearch)toolSearch.addEventListener("input",()=>{const q=toolSearch.value.trim().toLowerCase();let visible=0;document.querySelectorAll("#toolDirectory [data-tool-search]").forEach(card=>{const match=(card.dataset.toolSearch+" "+card.textContent).toLowerCase().includes(q);card.classList.toggle("hidden",!match);if(match)visible++});$("toolSearchEmpty").classList.toggle("hidden",visible>0)});const directoryNew=$("directoryNew");if(directoryNew)directoryNew.addEventListener("click",e=>{e.preventDefault();openCreate()});
initImageAuth();try{projects=JSON.parse(localStorage.getItem(STORE)||"[]");if(!Array.isArray(projects))projects=[]}catch{projects=[]}const requestedProject=new URLSearchParams(location.search).get("project");try{current=requestedProject||localStorage.getItem("infinity-motion-studio-active-project")}catch{}if(current&&!projects.some(p=>p.id===current))current=null;if(current){try{localStorage.setItem("infinity-motion-studio-active-project",current)}catch{}}renderProjects();showView("home");if(requestedProject&&current)openProject(current);})();