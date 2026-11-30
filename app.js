(() => {
  "use strict";
  const $ = (selector, root=document) => root.querySelector(selector);
  const $$ = (selector, root=document) => [...root.querySelectorAll(selector)];
  const STORE = "infinity-motion-studio-fresh-v1";
  const routes = ["home","productions","create","generator-hub","timeline","image-studio","video-studio","storyboard","characters","motion","sound","library","settings"];
  let projects = loadProjects();
  let mediaStream = null, cameraRecorder = null, audioRecorder = null;
  let cameraChunks = [], audioChunks = [], audioStarted = 0, timerHandle = null;
  let toastHandle = null;
  const sessionAssets = [];
  const MEDIA_DB="infinity-motion-media-v1";
  let mediaDbPromise=null;
  function openMediaDb(){
    if(!("indexedDB" in window))return Promise.reject(new Error("IndexedDB is unavailable"));
    if(mediaDbPromise)return mediaDbPromise;
    mediaDbPromise=new Promise((resolve,reject)=>{
      const request=indexedDB.open(MEDIA_DB,1);
      request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains("media"))db.createObjectStore("media",{keyPath:"id"});};
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error||new Error("Could not open local media storage"));
    }).catch(error=>{mediaDbPromise=null;throw error;});
    return mediaDbPromise;
  }
  async function storeMediaAsset(asset){
    const db=await openMediaDb();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction("media","readwrite");
      tx.objectStore("media").put({id:asset.id,name:asset.name,type:asset.type,size:asset.size,lastModified:asset.file.lastModified||Date.now(),blob:asset.file});
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error("Media could not be saved"));tx.onabort=()=>reject(tx.error||new Error("Media save was cancelled"));
    });
  }
  async function readStoredMedia(){
    const db=await openMediaDb();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction("media","readonly"),request=tx.objectStore("media").getAll();
      request.onsuccess=()=>resolve(request.result||[]);request.onerror=()=>reject(request.error||new Error("Could not read saved media"));
    });
  }
  async function deleteStoredMedia(id){
    const db=await openMediaDb();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction("media","readwrite");tx.objectStore("media").delete(id);
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error("Could not delete media"));
    });
  }
  async function restoreStoredMedia(){
    const grid=$("#assetGrid");if(grid)grid.innerHTML='<div class="quiet-empty">Checking this device’s saved media…</div>';
    try{
      const records=await readStoredMedia();
      records.sort((a,b)=>(a.name||"").localeCompare(b.name||""));
      for(const record of records){
        if(sessionAssets.some(asset=>asset.id===record.id)||!record.blob)continue;
        const file=new File([record.blob],record.name||"saved-media",{type:record.type||record.blob.type||"application/octet-stream",lastModified:record.lastModified||Date.now()});
        addAsset(file,{persist:false,quiet:true,id:record.id});
      }
      if(!records.length&&grid)grid.innerHTML='<div class="quiet-empty">No saved media yet. Imported files will remain available on this device after you close the studio.</div>';
      updateStorageHealth();
    }catch(error){
      if(grid&&sessionAssets.length===0)grid.innerHTML='<div class="quiet-empty">Persistent media storage is unavailable in this browser. You can still import files for this session.</div>';
      updateStorageHealth();
    }
  }
  const videoFrameFiles={start:null,end:null};
  const videoFrameUrls={start:null,end:null};
  let backupImportMode = "replace";

  function loadProjects(){
    try { const value=JSON.parse(localStorage.getItem(STORE)||"[]"); return Array.isArray(value)?value:[]; }
    catch { return []; }
  }
  function saveProjects(){
    try { localStorage.setItem(STORE,JSON.stringify(projects)); return true; }
    catch { notify("Browser storage is full. Export your backup and remove large project notes."); return false; }
  }
  function notify(message){
    const node=$("#toast"); if(!node)return;
    node.textContent=message; node.classList.add("show");
    clearTimeout(toastHandle); toastHandle=setTimeout(()=>node.classList.remove("show"),2600);
  }
  function currentRoute(){
    const key=(location.hash||"#home").slice(1);
    return routes.includes(key)?key:"home";
  }
  function navigate(route){
    if(!routes.includes(route))route="home";
    if(location.hash==="#"+route)showRoute(route); else location.hash=route;
  }
  function showRoute(route){
    $$(".screen").forEach(section=>section.classList.toggle("active",section.id==="screen-"+route));
    $$("[data-route]").forEach(link=>link.classList.toggle("active",link.dataset.route===route));
    const names={timeline:"Timeline & Shot Planner",home:"Overview",productions:"Productions",create:"Creation Lab","generator-hub":"AI Generator Hub","image-studio":"Image Studio","video-studio":"Video Studio",storyboard:"Storyboards",characters:"Characters",motion:"Motion Capture",sound:"Audio & Voice",library:"Media Library",settings:"Settings"};
    $("#currentSection").textContent=names[route]||"Overview";
    if(route==="productions")renderProjects();renderProductionReadiness();
    if(route==="settings")updateStorageHealth();
    if(route==="timeline")window.renderInfinityTimeline?.();
    if(route==="create"||route==="image-studio"||route==="video-studio")renderProjectSelects();
    if(route==="image-studio")renderPromptHistory("image");
    if(route==="video-studio")renderPromptHistory("video");
    if(route==="storyboard"){renderProjectSelects();renderScenes();}
    if(route==="characters"){renderProjectSelects();renderCharacters();}
    window.scrollTo({top:0,behavior:"instant"});
  }
  function openNewProject(){
    $("#newProjectName").value="";
    const dialog=$("#newProjectDialog");
    if(dialog.showModal)dialog.showModal(); else createProject("Untitled production","Film");
    setTimeout(()=>$("#newProjectName")?.focus(),50);
  }
  function createProject(name,type){
    const project={id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),name:name.trim()||"Untitled production",type,created:new Date().toISOString(),brief:null,scenes:[],characters:[]};
    projects.unshift(project); saveProjects(); renderProjects(); renderProjectSelects();
    $("#briefProject").value=project.id;
    $("#storyProject").value=project.id;
    $("#characterProject").value=project.id;
    notify("Production created.");
    navigate("create");
  }
  function projectOptions(select,selected){
    if(!select)return;
    const previous=selected||select.value;
    select.replaceChildren();
    if(!projects.length){
      const option=document.createElement("option");option.value="";option.textContent="Create a production first";select.append(option);select.disabled=true;return;
    }
    select.disabled=false;
    projects.forEach(project=>{
      const option=document.createElement("option");option.value=project.id;option.textContent=project.name;select.append(option);
    });
    select.value=projects.some(p=>p.id===previous)?previous:projects[0].id;
  }
  function renderProjectSelects(){
    ["#briefProject","#storyProject","#characterProject","#imageProject","#videoProject"].forEach(selector=>projectOptions($(selector)));
    renderCharacterSelects();
  }
  const READINESS_ITEMS=[
    ["script","Script and creative brief reviewed"],
    ["storyboard","Storyboard and scene order reviewed"],
    ["cast","Characters, wardrobe and continuity checked"],
    ["visuals","Visual references and image assets gathered"],
    ["motion","Motion and performance requirements reviewed"],
    ["sound","Dialogue, music and sound effects prepared"],
    ["rights","Asset rights, licenses and releases checked"],
    ["delivery","Export format, resolution and delivery plan confirmed"]
  ];
  function renderProductionReadiness(){
    const select=$("#readinessProject"),host=$("#readinessChecklist"),bar=$("#readinessProgress"),label=$("#readinessPercent");
    if(!select||!host)return;
    const previous=select.value;
    select.replaceChildren();
    projects.forEach(project=>{const option=document.createElement("option");option.value=project.id;option.textContent=project.name;select.append(option);});
    if(!projects.length){select.disabled=true;host.textContent="Create a production to start its readiness checklist.";if(bar)bar.style.width="0%";if(label)label.textContent="0% complete";return;}
    select.disabled=false;select.value=projects.some(p=>p.id===previous)?previous:projects[0].id;
    const project=selectedProject("#readinessProject");
    project.readiness=project.readiness&&typeof project.readiness==="object"?project.readiness:{};
    host.replaceChildren();
    let complete=0;
    READINESS_ITEMS.forEach(([key,title])=>{
      const row=document.createElement("label");row.className="readiness-item";
      const input=document.createElement("input");input.type="checkbox";input.checked=project.readiness[key]===true;input.dataset.readinessKey=key;input.setAttribute("aria-label",title);
      if(input.checked)complete++;
      const text=document.createElement("span");text.textContent=title;
      row.append(input,text);host.append(row);
    });
    const percent=Math.round(complete/READINESS_ITEMS.length*100);
    if(bar)bar.style.width=percent+"%";
    if(label)label.textContent=complete+" of "+READINESS_ITEMS.length+" milestones · "+percent+"% complete";
  }
  function projectCard(project){
    const article=document.createElement("article");article.className="project-card";
    const type=document.createElement("div");type.className="project-type";type.textContent=project.type||"Production";
    const title=document.createElement("h3");title.textContent=project.name;
    const date=document.createElement("p");date.textContent="Updated "+new Date(project.created).toLocaleDateString();
    const stats=document.createElement("p");stats.className="project-progress";const sceneCount=(project.scenes||[]).length,castCount=(project.characters||[]).length,promptCount=(project.imagePrompts||[]).length+(project.videoPrompts||[]).length;stats.textContent=sceneCount+" scenes · "+castCount+" characters · "+promptCount+" saved directions";
    const actions=document.createElement("div");actions.className="project-card-actions";
    const open=document.createElement("button");open.className="project-open";open.type="button";open.textContent="Open production ↗";open.addEventListener("click",()=>{ $("#briefProject").value=project.id; navigate("create"); });
    const dossier=document.createElement("button");dossier.className="project-export";dossier.type="button";dossier.textContent="Export production dossier";dossier.addEventListener("click",()=>exportProductionDossier(project.id));
    actions.append(open,dossier);article.append(type,title,date,stats,actions);return article;
  }
  function renderProjects(){
    const home=$("#homeProjects"),all=$("#allProjects");if(!home||!all)return;
    home.replaceChildren();all.replaceChildren();
    const query=($("#projectSearch")?.value||"").trim().toLowerCase();
    const visible=projects.filter(p=>p.name.toLowerCase().includes(query));
    if(!projects.length){
      const empty='<div class="empty-card"><span class="empty-icon">✧</span><h3>Your next film starts here.</h3><p>Create a production to bring its ideas, scenes and assets together.</p><button class="text-button" type="button" data-action="new-project">＋ Create your first production</button></div>';
      home.innerHTML=empty;all.innerHTML=empty;return;
    }
    projects.slice(0,3).forEach(p=>home.append(projectCard(p)));
    if(!visible.length){all.innerHTML='<div class="quiet-empty">No productions match that search.</div>';return;}
    visible.forEach(p=>all.append(projectCard(p)));
  }
  function selectedProject(selector){return projects.find(p=>p.id===$(selector)?.value)||null;}
  function renderScenes(){
    const project=selectedProject("#storyProject"),list=$("#sceneList");
    if(!project){list.innerHTML='<div class="quiet-empty">Create a production first to add scenes.</div>';$("#sceneCount").textContent="0 scenes";return;}
    const scenes=project.scenes||[];$("#sceneCount").textContent=scenes.length+" scene"+(scenes.length===1?"":"s");
    list.replaceChildren();
    if(!scenes.length){list.innerHTML='<div class="quiet-empty">Your scenes will appear here.</div>';return;}
    scenes.forEach((scene,index)=>{
      const card=document.createElement("article");card.className="scene-item";
      const meta=document.createElement("div");meta.className="item-meta";meta.textContent="SCENE "+String(index+1).padStart(2,"0")+" · "+(scene.location||"LOCATION TBD")+(scene.mood?" · "+scene.mood:"");
      const title=document.createElement("h3");title.textContent=scene.title;
      const body=document.createElement("p");body.textContent=scene.action||"No scene notes yet.";
      const actions=document.createElement("div");actions.className="item-actions";
      const up=document.createElement("button");up.textContent="Move up";up.disabled=index===0;up.onclick=()=>moveScene(project.id,index,-1);
      const down=document.createElement("button");down.textContent="Move down";down.disabled=index===scenes.length-1;down.onclick=()=>moveScene(project.id,index,1);
      const remove=document.createElement("button");remove.textContent="Remove";remove.onclick=()=>removeScene(project.id,index);
      actions.append(up,down,remove);card.append(meta,title,body,actions);list.append(card);
    });
  }
  function moveScene(id,index,delta){const p=projects.find(x=>x.id===id);if(!p)return;const next=index+delta;if(next<0||next>=p.scenes.length)return;[p.scenes[index],p.scenes[next]]=[p.scenes[next],p.scenes[index]];saveProjects();renderScenes();}
  function removeScene(id,index){const p=projects.find(x=>x.id===id);if(!p)return;p.scenes.splice(index,1);saveProjects();renderScenes();notify("Scene removed.");}
  function buildCharacterBible(character,project){
    return [
      "INFINITY MOTION STUDIO — CHARACTER IDENTITY SHEET",
      "PRODUCTION: "+(project?.name||"Untitled production"),
      "CHARACTER: "+(character.name||"Unnamed character"),
      "ROLE: "+(character.role||"Not specified"),
      "PERSONALITY & MOTIVATION: "+(character.bio||"Not specified"),
      "APPEARANCE & VISUAL IDENTITY: "+(character.look||"Not specified"),
      "WARDROBE & SIGNATURE DETAILS: "+(character.wardrobe||"Not specified"),
      "VOICE & DELIVERY: "+(character.voice||"Not specified"),
      "MOVEMENT & MANNERISMS: "+(character.movement||"Not specified"),
      "CONTINUITY RULES: "+(character.continuity||"Not specified"),
      "CROSS-SHOT CONSISTENCY: Preserve the same facial structure, age presentation, body proportions, hair, wardrobe, accessories, color palette, voice qualities and signature mannerisms unless the story explicitly changes them."
    ].join("\n\n");
  }

  function renderCharacters(){
    const project=selectedProject("#characterProject"),list=$("#characterList");
    if(!project){list.innerHTML='<div class="quiet-empty">Create a production first to build your cast.</div>';$("#castCount").textContent="0 characters";return;}
    const cast=project.characters||[];$("#castCount").textContent=cast.length+" character"+(cast.length===1?"":"s");list.replaceChildren();
    if(!cast.length){list.innerHTML='<div class="quiet-empty">Your cast will appear here.</div>';return;}
    cast.forEach((character,index)=>{
      const card=document.createElement("article");card.className="character-item";
      const meta=document.createElement("div");meta.className="item-meta";meta.textContent=character.role||"CHARACTER";
      const title=document.createElement("h3");title.textContent=character.name;
      const bio=document.createElement("p");bio.textContent=character.bio||"No character notes yet.";
      const look=document.createElement("p");look.textContent=character.look||"Visual direction not added yet.";
      const wardrobe=document.createElement("p");wardrobe.textContent=character.wardrobe?"Wardrobe: "+character.wardrobe:"Wardrobe details not added yet.";
      const actions=document.createElement("div");actions.className="item-actions";
      const load=document.createElement("button");load.textContent="Build identity sheet";load.onclick=()=>{$("#characterBibleOutput").value=buildCharacterBible(character,project);notify("Character identity sheet built.");};
      const remove=document.createElement("button");remove.textContent="Remove character";remove.onclick=()=>{project.characters.splice(index,1);saveProjects();renderCharacters();notify("Character removed.");};
      actions.append(load,remove);card.append(meta,title,bio,look,wardrobe,actions);list.append(card);
    });
  }

  function renderCharacterSelects(){
    [["#imageProject","#imageCharacter"],["#videoProject","#videoCharacter"]].forEach(([projectSelector,characterSelector])=>{
      const project=projects.find(p=>p.id===$(projectSelector).value),select=$(characterSelector);if(!select)return;
      const previous=select.value;select.replaceChildren();
      const none=document.createElement("option");none.value="";none.textContent="No character selected";select.append(none);
      (project?.characters||[]).forEach((character,index)=>{const option=document.createElement("option");option.value=String(index);option.textContent=character.name+(character.role?" · "+character.role:"");select.append(option);});
      if([...select.options].some(option=>option.value===previous))select.value=previous;
    });
  }

  const localModelCatalog = {
    providers: [{
      id: "fal",
      name: "fal.ai",
      models: [
        { id: "fal-ai/flux/schnell", name: "FLUX.1 Schnell", mediaType: "image", settings: {
          imageSize: { type: "select", options: ["square", "portrait_4_3", "portrait_16_9", "landscape_4_3", "landscape_16_9"], default: "landscape_16_9" },
          outputs: { type: "number", min: 1, max: 4, default: 1 }
        }},
        { id: "minimax/h3-max-turbo/text-to-video", name: "MiniMax H3 Max Turbo", mediaType: "video", settings: {
          durationSeconds: { type: "number", min: 0.92, max: 15, default: 5, step: 0.01 },
          resolution: { type: "select", options: ["480P", "768P", "1080P"], default: "768P" },
          aspectRatio: { type: "select", options: ["16:9", "9:16", "1:1"], default: "16:9" }
        }}
      ]
    }]
  };
  let modelCatalog = localModelCatalog;
  let remoteModelCatalogLoaded = false;
  function renderModelControls(type) {
    const image = type === "image";
    const engine = $(image ? "#imageEngine" : "#videoEngine")?.value || "";
    const host = $(image ? "#imageModelControls" : "#videoModelControls");
    if (!host) return;
    host.replaceChildren();
    const mediaType = image ? "image" : "video";
    const models = (modelCatalog?.providers || []).flatMap(provider =>
      (provider.models || [])
        .filter(model => model.mediaType === mediaType && (
          (engine === "flux" && String(model.id).toLowerCase().includes("flux")) ||
          (engine === "minimax" && String(model.id).toLowerCase().includes("minimax")) ||
          String(provider.id).toLowerCase() === engine
        ))
        .map(model => ({ provider, model }))
    );
    if (!models.length) {
      const empty = document.createElement("div");
      empty.className = "quiet-empty";
      empty.textContent = modelCatalog
        ? "No model definition is available for this engine yet. Choose FLUX for image settings or MiniMax for video settings when those models are in your catalog."
        : "Connect a backend catalog in Settings to load model-specific controls. Prompt planning remains available.";
      host.append(empty);
      renderCostPreview(type);
      return;
    }
    const modelLabel = document.createElement("label");
    modelLabel.textContent = "Catalog model";
    const modelSelect = document.createElement("select");
    modelSelect.id = image ? "imageModel" : "videoModel";
    models.forEach(({ provider, model }) => {
      const option = document.createElement("option");
      option.value = model.id;
      option.textContent = (provider.name || provider.id) + " · " + (model.name || model.id);
      modelSelect.append(option);
    });
    const modelKey = "infinity-motion-" + type + "-model-v1";
    try {
      const saved = localStorage.getItem(modelKey);
      if (saved && models.some(item => item.model.id === saved)) modelSelect.value = saved;
    } catch {}
    modelLabel.append(modelSelect);
    host.append(modelLabel);
    function drawSettings() {
      [...host.querySelectorAll("[data-model-setting]")].forEach(node => node.closest("label")?.remove());
      host.querySelector(".model-control-note")?.remove();
      const selected = models.find(item => item.model.id === modelSelect.value) || models[0];
      const settings = selected.model.settings || {};
      const settingKey = "infinity-motion-" + type + "-settings-" + selected.model.id;
      let savedSettings = {};
      try { savedSettings = JSON.parse(localStorage.getItem(settingKey) || "{}"); } catch {}
      Object.entries(settings).forEach(([key, spec]) => {
        const label = document.createElement("label");
        label.append(document.createTextNode(key.replace(/([A-Z])/g, " $1").replace(/^./, c => c.toUpperCase())));
        let input;
        if (spec.type === "select" && Array.isArray(spec.options)) {
          input = document.createElement("select");
          spec.options.forEach(value => {
            const option = document.createElement("option");
            option.value = String(value);
            option.textContent = String(value);
            input.append(option);
          });
        } else {
          input = document.createElement("input");
          input.type = "number";
          if (Number.isFinite(spec.min)) input.min = String(spec.min);
          if (Number.isFinite(spec.max)) input.max = String(spec.max);
          input.step = String(spec.step ?? (Number.isInteger(spec.min) && Number.isInteger(spec.max) ? 1 : "any"));
        }
        input.dataset.modelSetting = key;
        input.value = String(savedSettings[key] ?? spec.default ?? spec.options?.[0] ?? spec.min ?? "");
        input.addEventListener("input", () => renderCostPreview(type));
        input.addEventListener("change", () => {
          const values = {};
          host.querySelectorAll("[data-model-setting]").forEach(control => { values[control.dataset.modelSetting] = control.value; });
          try { localStorage.setItem(settingKey, JSON.stringify(values)); } catch {}
        });
        label.append(input);
        host.append(label);
      });
      const note = document.createElement("p");
      note.className = "model-control-note";
      note.textContent = (remoteModelCatalogLoaded ? "Backend catalog metadata" : "Local planning model definitions") + " · saved in this browser · no generation request is sent.";
      host.append(note);
      try { localStorage.setItem(modelKey, modelSelect.value); } catch {}
      renderCostPreview(type);
    }
    modelSelect.addEventListener("change", drawSettings);
    drawSettings();
  }
  window.addEventListener("infinity:model-catalog-updated", event => {
    const incoming = event.detail?.catalog;
    remoteModelCatalogLoaded = Boolean(incoming && Array.isArray(incoming.providers));
    modelCatalog = remoteModelCatalogLoaded ? incoming : localModelCatalog;
    renderModelControls("image");
    renderModelControls("video");
  });
  const referencePricing = {
    "fal-ai/flux/schnell": { rate: 0.003, unit: "megapixel", checked: "29 Nov 2026" },
    "minimax/h3-max-turbo/text-to-video": { rate: 0.01875, unit: "second", checked: "29 Nov 2026" }
  };
  const imagePresetDimensions = {
    square: [1024, 1024],
    portrait_4_3: [768, 1024],
    portrait_16_9: [576, 1024],
    landscape_4_3: [1024, 768],
    landscape_16_9: [1024, 576]
  };
  function renderCostPreview(type) {
    const image = type === "image";
    const modelId = $(image ? "#imageModel" : "#videoModel")?.value || "";
    const valueNode = $(image ? "#imageCostValue" : "#videoCostValue");
    const detailNode = $(image ? "#imageCostDetails" : "#videoCostDetails");
    const panel = $(image ? "#imageCostPreview" : "#videoCostPreview");
    if (!valueNode || !detailNode || !panel) return;
    const pricing = referencePricing[modelId];
    if (!pricing) {
      valueNode.textContent = "No reference price available";
      detailNode.textContent = "This engine has no verified pricing record in this preview. No price is guessed.";
      panel.dataset.estimate = "unavailable";
      return;
    }
    let total = 0;
    let explanation = "";
    if (image && modelId === "fal-ai/flux/schnell") {
      const size = panel.parentElement.querySelector("#imageModelControls [data-model-setting='imageSize']")?.value || "landscape_16_9";
      const outputs = Number(panel.parentElement.querySelector("#imageModelControls [data-model-setting='outputs']")?.value || 1);
      const dimensions = imagePresetDimensions[size];
      if (!dimensions || !Number.isFinite(outputs) || outputs < 1) {
        valueNode.textContent = "Estimate unavailable";
        detailNode.textContent = "Choose a supported image-size preset and output count to estimate.";
        panel.dataset.estimate = "unavailable";
        return;
      }
      const megapixels = dimensions[0] * dimensions[1] / 1_000_000;
      total = megapixels * pricing.rate * outputs;
      explanation = dimensions[0] + " × " + dimensions[1] + " px (" + megapixels.toFixed(3) + " MP) × " + outputs + " output" + (outputs === 1 ? "" : "s") + " at $" + pricing.rate.toFixed(3) + " / MP.";
    } else if (!image && modelId === "minimax/h3-max-turbo/text-to-video") {
      const duration = Number(panel.parentElement.querySelector("#videoModelControls [data-model-setting='durationSeconds']")?.value || 5);
      if (!Number.isFinite(duration) || duration <= 0) {
        valueNode.textContent = "Estimate unavailable";
        detailNode.textContent = "Enter a valid video duration to estimate.";
        panel.dataset.estimate = "unavailable";
        return;
      }
      total = duration * pricing.rate;
      const resolution = panel.parentElement.querySelector("#videoModelControls [data-model-setting='resolution']")?.value || "768P";
      const aspect = panel.parentElement.querySelector("#videoModelControls [data-model-setting='aspectRatio']")?.value || "16:9";
      explanation = duration + " seconds × $" + pricing.rate.toFixed(5) + " / second · " + resolution + " · " + aspect + ".";
    } else {
      valueNode.textContent = "No reference price available";
      detailNode.textContent = "The selected model does not have a verified price formula in this preview.";
      panel.dataset.estimate = "unavailable";
      return;
    }
    valueNode.textContent = "$" + total.toFixed(5) + " USD";
    detailNode.textContent = explanation + " Rate source: fal.ai pricing, checked " + pricing.checked + ". Estimate only; provider quote and final bill may differ.";
    panel.dataset.estimate = total.toFixed(5);
  }


  function buildPrompt(type){
    const fields=type==="image"?{
      project:"#imageProject",title:"#imageSubject",action:"#imageEnvironment",shot:"#imageShot",lens:"#imageLens",lighting:"#imageLighting",composition:"#imageComposition",texture:"#imageTexture",continuity:"#imageContinuity",avoid:"#imageAvoid"
    }:{
      project:"#videoProject",title:"#videoTitle",action:"#videoAction",duration:"#videoDuration",fps:"#videoFps",move:"#videoMove",shot:"#videoShot",lens:"#videoLens",lighting:"#videoLighting",sound:"#videoSound",continuity:"#videoContinuity",cameraRig:"#videoCameraRig",cameraHeight:"#videoCameraHeight",focus:"#videoFocus",motionPace:"#videoMotionPace",look:"#videoLook",vfx:"#videoVfx"
    };
    const project=projects.find(p=>p.id===$(fields.project).value);
    if(!project){notify("Create a production first.");return;}
    const val=key=>$(fields[key])?.value.trim()||"Not specified";
    const engineSelector=type==="image"?"#imageEngine":"#videoEngine";
    const engineName=$(engineSelector)?.selectedOptions?.[0]?.textContent||"Not selected";
    const characterSelector=type==="image"?"#imageCharacter":"#videoCharacter";
    const selectedCharacter=(project.characters||[])[Number($(characterSelector)?.value)];
    const identity=selectedCharacter?buildCharacterBible(selectedCharacter,project):"";
    const modelSelector=type==="image"?"#imageModel":"#videoModel";
    const modelId=$(modelSelector)?.value;
    const controls=$(type==="image"?"#imageModelControls":"#videoModelControls");
    const settingSummary=[...(controls?.querySelectorAll("[data-model-setting]")||[])].map(control=>control.dataset.modelSetting+": "+control.value);
    const modelDuration=type==="video"?controls?.querySelector("[data-model-setting='durationSeconds']")?.value:"";
    const modelInfo=[...(modelId?["CATALOG MODEL: "+modelId]:[]),...(settingSummary.length?["MODEL SETTINGS: "+settingSummary.join(", ")]:[])];
    const lines=type==="image"?[
      "PRODUCTION: "+project.name,"PREFERRED IMAGE ENGINE: "+engineName,...modelInfo,"SUBJECT: "+val("title"),"ENVIRONMENT & ACTION: "+val("action"),
      "SHOT SIZE: "+val("shot"),"LENS: "+val("lens"),"LIGHTING: "+val("lighting"),"COMPOSITION: "+val("composition"),
      "REALISM & TEXTURE: "+val("texture"),"CONTINUITY: "+val("continuity"),"AVOID: "+val("avoid"),
      "VISUAL STANDARD: Photographically believable proportions, physically plausible lighting, natural material response, coherent perspective, authentic detail, and consistent subject identity.",
      ...(identity?["SELECTED CHARACTER IDENTITY — PRESERVE THESE DETAILS:\\n"+identity]:[])
    ]:[
      "PRODUCTION: "+project.name,"PREFERRED VIDEO ENGINE: "+engineName,...modelInfo,"SHOT: "+val("title"),"ACTION & PERFORMANCE: "+val("action"),
      "DURATION: "+(modelDuration?modelDuration+" seconds (model setting)":val("duration")),"FRAME RATE: "+val("fps"),"CAMERA MOVEMENT: "+val("move"),"SHOT SIZE: "+val("shot"),
      "LENS & FOCUS: "+val("lens"),"CAMERA RIG: "+val("cameraRig"),"CAMERA HEIGHT / ANGLE: "+val("cameraHeight"),"FOCUS BEHAVIOR: "+val("focus"),"MOVEMENT PACE: "+val("motionPace"),"LIGHTING: "+val("lighting"),"LOOK / COLOR TREATMENT: "+val("look"),"VFX / ATMOSPHERIC TREATMENT: "+val("vfx"),"SOUND & DIALOGUE: "+val("sound"),"CONTINUITY & AVOID: "+val("continuity"),
      "MOTION STANDARD: Physically plausible movement, stable anatomy and object geometry, consistent identity and wardrobe, natural weight and momentum, coherent screen direction, no sudden unexplained cuts or camera changes.",
      ...(videoFrameFiles.start?["START FRAME REFERENCE: "+videoFrameFiles.start.name+" (selected locally; attach this image manually in the chosen provider)"]:[]),
      ...(videoFrameFiles.end?["END FRAME REFERENCE: "+videoFrameFiles.end.name+" (selected locally; attach this image manually in the chosen provider)"]:[]),
      ...(identity?["SELECTED CHARACTER IDENTITY — PRESERVE THESE DETAILS:\\n"+identity]:[])
    ];
    const prompt=lines.join("\n");
    const record={id:Date.now().toString(),title:val("title"),prompt,created:new Date().toISOString()};
    const key=type==="image"?"imagePrompts":"videoPrompts";
    project[key]=project[key]||[];project[key].unshift(record);saveProjects();
    $(type==="image"?"#imagePromptOutput":"#videoPromptOutput").value=prompt;
    renderPromptHistory(type);notify((type==="image"?"Image":"Video")+" direction saved to this production.");
  }
  function setVideoFrameReference(which,file){
    if(!file)return;
    if(!file.type.startsWith("image/")){notify("Choose an image file for the video frame reference.");return;}
    if(videoFrameUrls[which])URL.revokeObjectURL(videoFrameUrls[which]);
    videoFrameFiles[which]=file;videoFrameUrls[which]=URL.createObjectURL(file);
    const preview=$("#video"+(which==="start"?"Start":"End")+"Preview");
    if(preview){preview.src=videoFrameUrls[which];preview.hidden=false;}
    const name=$("#video"+(which==="start"?"Start":"End")+"Name");
    if(name)name.textContent=file.name+" · local reference only";
  }
  function renderPromptHistory(type){
    const project=projects.find(p=>p.id===$(type==="image"?"#imageProject":"#videoProject").value);
    const host=$(type==="image"?"#imagePromptHistory":"#videoPromptHistory");if(!host)return;
    const items=project?.[type==="image"?"imagePrompts":"videoPrompts"]||[];
    host.replaceChildren();
    if(!items.length){host.innerHTML='<div class="quiet-empty">No saved directions for this production yet.</div>';return;}
    items.forEach(item=>{
      const card=document.createElement("article");card.className="prompt-card";
      const heading=document.createElement("b");heading.textContent=item.title||"Untitled direction";
      const date=document.createElement("small");date.textContent=new Date(item.created).toLocaleString();
      const preview=document.createElement("p");preview.textContent=item.prompt.slice(0,240)+(item.prompt.length>240?"…":"");
      const use=document.createElement("button");use.type="button";use.className="text-button";use.textContent="Load direction";use.addEventListener("click",()=>$(type==="image"?"#imagePromptOutput":"#videoPromptOutput").value=item.prompt);
      card.append(heading,date,preview,use);host.append(card);
    });
  }
  function exportCurrentPrompt(type){
    const value=$(type==="image"?"#imagePromptOutput":"#videoPromptOutput").value;
    if(!value){notify("Build a direction first.");return;}
    exportText("infinity-"+type+"-direction.txt",value);notify("Direction exported.");
  }

  function exportText(filename,text){
    const blob=new Blob([text],{type:"text/plain;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function exportScenes(){
    const p=selectedProject("#storyProject");if(!p){notify("Create or select a production first.");return;}
    const content=(p.scenes||[]).map((s,i)=>"SCENE "+(i+1)+": "+s.title+"\nLocation: "+s.location+"\nMood: "+s.mood+"\n"+s.action).join("\n\n");
    exportText((p.name||"production").replace(/[^a-z0-9]+/gi,"-").toLowerCase()+"-scenes.txt",content||"No scenes added yet.");
  }
  function buildProductionDossier(project){
    const brief=project.brief||{};
    const scenes=Array.isArray(project.scenes)?project.scenes:[];
    const cast=Array.isArray(project.characters)?project.characters:[];
    const imagePrompts=Array.isArray(project.imagePrompts)?project.imagePrompts:[];
    const videoPrompts=Array.isArray(project.videoPrompts)?project.videoPrompts:[];
    const lines=[
      "# "+(project.name||"Untitled production"),
      "",
      "**INFINITY MOTION STUDIO · PRODUCTION DOSSIER**",
      "",
      "- Format: "+(brief.format||project.type||"Not specified"),
      "- Frame shape: "+(brief.ratio||"Not specified"),
      "- Created: "+(project.created?new Date(project.created).toLocaleString():"Unknown"),
      "- Exported: "+new Date().toLocaleString(),
      "",
      "## Creative brief",
      "",
      "### Core idea",
      brief.concept||"Not written yet.",
      "",
      "### Visual world",
      brief.visual||"Not written yet.",
      "",
      "### Story notes",
      brief.notes||"Not written yet.",
      "",
      "## Storyboard / scene plan",
      ""
    ];
    if(scenes.length) scenes.forEach((scene,index)=>lines.push(
      "### Scene "+String(index+1).padStart(2,"0")+" — "+(scene.title||"Untitled scene"),
      "",
      "- Location: "+(scene.location||"TBD"),
      "- Mood: "+(scene.mood||"TBD"),
      "",
      scene.action||"No action notes yet.",
      ""
    ));
    else lines.push("No scenes have been added yet.","");
    lines.push("## Character bible","");
    if(cast.length) cast.forEach(character=>lines.push("### "+(character.name||"Unnamed character"),"",buildCharacterBible(character,project),""));
    else lines.push("No characters have been added yet.","");
    lines.push("## Image direction archive","");
    if(imagePrompts.length) imagePrompts.forEach((item,index)=>lines.push("### Image direction "+(index+1)+" — "+(item.title||"Untitled"),"",item.prompt||"",""));
    else lines.push("No image directions saved yet.","");
    lines.push("## Video direction archive","");
    if(videoPrompts.length) videoPrompts.forEach((item,index)=>lines.push("### Video direction "+(index+1)+" — "+(item.title||"Untitled"),"",item.prompt||"",""));
    else lines.push("No video directions saved yet.","");
    lines.push("## Production readiness check","");
    lines.push("- [ "+(brief.concept?"x":" ")+" ] Creative concept written");
    lines.push("- [ "+(scenes.length?"x":" ")+" ] Scene plan started ("+scenes.length+" scenes)");
    lines.push("- [ "+(cast.length?"x":" ")+" ] Character bible started ("+cast.length+" characters)");
    lines.push("- [ "+(imagePrompts.length?"x":" ")+" ] Image directions saved ("+imagePrompts.length+")");
    lines.push("- [ "+(videoPrompts.length?"x":" ")+" ] Video directions saved ("+videoPrompts.length+")");
    lines.push("- [ ] Shot timing and edit timeline reviewed");
    lines.push("- [ ] Voice, music and sound effects recorded or sourced");
    lines.push("- [ ] Rights, releases and final export settings checked");
    lines.push("","---","This dossier gathers the information currently saved in this browser. It does not include the original uploaded media files.");
    return lines.join("\n");
  }
  function exportProductionDossier(projectId){
    const project=projects.find(item=>item.id===projectId);
    if(!project){notify("Production not found.");return;}
    const filename=(project.name||"production").replace(/[^a-z0-9]+/gi,"-").replace(/^-|-$/g,"").toLowerCase()||"production";
    exportText(filename+"-production-dossier.md",buildProductionDossier(project));
    notify("Production dossier exported.");
  }
  function sanitizeBackupValue(value,state,depth){
    if(depth>30)throw new Error("This backup is nested too deeply to import safely.");
    state.nodes++;
    if(state.nodes>100000)throw new Error("This backup contains too much structured data.");
    if(value===null||typeof value==="boolean")return value;
    if(typeof value==="number"){if(!Number.isFinite(value))throw new Error("This backup contains an invalid number.");return value;}
    if(typeof value==="string"){if(value.length>1000000)throw new Error("A text field in this backup is too large.");return value;}
    if(Array.isArray(value)){
      if(value.length>20000)throw new Error("A list in this backup is too large.");
      return value.map(item=>sanitizeBackupValue(item,state,depth+1));
    }
    if(typeof value!=="object")throw new Error("This backup contains an unsupported value.");
    const clean={};
    for(const key of Object.keys(value)){
      if(key==="__proto__"||key==="prototype"||key==="constructor")throw new Error("This backup contains an unsafe object property.");
      if(key.length>200)throw new Error("This backup contains an invalid property name.");
      clean[key]=sanitizeBackupValue(value[key],state,depth+1);
    }
    return clean;
  }
  const BACKUP_MAGIC="IMS-BACKUP-1\\n";
  const BACKUP_LIMIT=1024*1024*1024;
  function downloadBlob(filename,blob){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);}
  async function exportCompleteBackup(){
    try{
      await Promise.all(sessionAssets.filter(asset=>!asset.saved).map(storeMediaAsset));
      const media=await readStoredMedia();if(media.length>5000)throw new Error("There are too many media files for one backup.");
      let offset=0,total=0;
      const files=media.map(record=>{const size=record.blob?.size||0;total+=size;const item={id:String(record.id),name:String(record.name||"media"),type:String(record.type||"application/octet-stream"),size,offset,lastModified:Number(record.lastModified)||Date.now()};offset+=size;return item;});
      if(total>BACKUP_LIMIT)throw new Error("Media exceeds the 1 GB complete-backup limit. Download selected files separately.");
      const manifest={app:"Infinity Motion Studio",format:"ims-complete-backup",version:1,exportedAt:new Date().toISOString(),projects,media:files};
      const json=new TextEncoder().encode(JSON.stringify(manifest)),prefix=new TextEncoder().encode(BACKUP_MAGIC),length=new Uint8Array(4);
      new DataView(length.buffer).setUint32(0,json.length,true);
      downloadBlob("infinity-motion-studio-complete-backup.imsbackup",new Blob([prefix,length,json,...media.map(record=>record.blob)],{type:"application/vnd.infinity-motion.backup"}));
      notify("Complete backup exported with "+projects.length+" production(s) and "+media.length+" media file(s).");
    }catch(error){notify(error.message||"Could not create complete backup.");}
  }
  async function writeMediaRecords(records,replace){
    const db=await openMediaDb();
    return new Promise((resolve,reject)=>{const tx=db.transaction("media","readwrite"),store=tx.objectStore("media");if(replace)store.clear();records.forEach(record=>store.put(record));tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error("Media restore failed"));tx.onabort=()=>reject(tx.error||new Error("Media restore was cancelled"));});
  }
  function validateBackupProjects(parsed){
    if(parsed?.app!=="Infinity Motion Studio"||!Array.isArray(parsed.projects))throw new Error("This is not a valid Infinity Motion Studio backup.");
    if(parsed.version!==1)throw new Error("This backup version is not supported by this build.");
    if(parsed.projects.length>500)throw new Error("The backup contains too many productions.");
    const backup=sanitizeBackupValue(parsed,{nodes:0},0),ids=new Set();
    const valid=backup.projects.every(project=>{if(!project||typeof project!=="object"||Array.isArray(project)||typeof project.id!=="string"||!project.id.trim()||project.id.length>128||typeof project.name!=="string"||!project.name.trim()||project.name.length>180||ids.has(project.id))return false;if(project.scenes!==undefined&&(!Array.isArray(project.scenes)||project.scenes.length>20000))return false;if(project.characters!==undefined&&(!Array.isArray(project.characters)||project.characters.length>5000))return false;if(project.brief!==undefined&&project.brief!==null&&(typeof project.brief!=="object"||Array.isArray(project.brief)))return false;ids.add(project.id);return true;});
    if(!valid)throw new Error("One or more production records are invalid, oversized or have duplicate IDs.");
    return backup.projects;
  }
  async function importCompleteBackup(file,backupMode){
    if(file.size>BACKUP_LIMIT+50*1024*1024)throw new Error("Complete backup exceeds the 1 GB media limit.");
    if(file.size<16)throw new Error("The selected complete backup is too small or incomplete.");
    const buffer=await file.arrayBuffer(),bytes=new Uint8Array(buffer),prefix=new TextEncoder().encode(BACKUP_MAGIC);
    if(prefix.some((value,index)=>bytes[index]!==value))throw new Error("This is not a recognized complete backup file.");
    const view=new DataView(buffer),jsonLength=view.getUint32(prefix.length,true),jsonStart=prefix.length+4,jsonEnd=jsonStart+jsonLength;
    if(jsonLength<2||jsonEnd>bytes.length)throw new Error("The backup manifest is damaged or incomplete.");
    const manifest=JSON.parse(new TextDecoder().decode(bytes.subarray(jsonStart,jsonEnd)));
    if(manifest?.app!=="Infinity Motion Studio"||manifest.format!=="ims-complete-backup"||manifest.version!==1||!Array.isArray(manifest.media))throw new Error("This complete backup format is not supported.");
    const backupProjects=validateBackupProjects(manifest);
    if(manifest.media.length>5000)throw new Error("The backup contains too many media files.");
    const dataStart=jsonEnd,totalBytes=bytes.length-dataStart,mediaRecords=[],seen=new Set();let expectedOffset=0;
    for(const item of manifest.media){
      if(!item||typeof item.id!=="string"||!item.id||item.id.length>512||seen.has(item.id)||typeof item.name!=="string"||item.name.length>255||!Number.isSafeInteger(item.size)||item.size<0||item.size>250*1024*1024||item.offset!==expectedOffset)throw new Error("A media entry in this backup is invalid.");
      if(item.offset+item.size>totalBytes)throw new Error("The backup is missing media data.");
      const blob=new Blob([bytes.slice(dataStart+item.offset,dataStart+item.offset+item.size)],{type:item.type||"application/octet-stream"});
      mediaRecords.push({id:item.id,name:item.name,type:item.type||blob.type,size:item.size,lastModified:item.lastModified||Date.now(),blob});
      expectedOffset+=item.size;seen.add(item.id);
    }
    if(expectedOffset!==totalBytes)throw new Error("The backup contains unexpected or incomplete media data.");
    let nextProjects;
    if(backupMode==="merge"){
      const current=new Set(projects.map(project=>project.id)),additions=backupProjects.filter(project=>!current.has(project.id));
      if(projects.length+additions.length>500)throw new Error("Merging this backup would exceed the 500-production limit.");
      nextProjects=[...projects,...additions];
      if(!window.confirm("Merge "+additions.length+" new production(s) and add "+mediaRecords.length+" media file(s)? Existing matching productions and media IDs will be kept."))return;
      const existingMedia=new Set((await readStoredMedia()).map(record=>record.id));
      await writeMediaRecords(mediaRecords.filter(record=>!existingMedia.has(record.id)),false);
    }else{
      if(!window.confirm("Replace all productions and all saved media in this browser with this complete backup? Export your current work first if you want to keep it."))return;
      await writeMediaRecords(mediaRecords,true);nextProjects=backupProjects;
    }
    const previous=projects;projects=nextProjects;
    if(!saveProjects()){projects=previous;throw new Error("Projects could not be saved. Your previous project list has been kept; check browser storage space.");}
    sessionAssets.forEach(asset=>URL.revokeObjectURL(asset.url));sessionAssets.splice(0,sessionAssets.length);$("#assetGrid")?.replaceChildren();
    await restoreStoredMedia();renderProjects();renderProjectSelects();renderScenes();renderCharacters();updateStorageHealth();
    notify("Complete backup restored: "+projects.length+" production(s), "+mediaRecords.length+" packaged media file(s).");
  }
  function importWorkspaceBackup(file){
    if(!file)return;
    if(/\\.imsbackup$/i.test(file.name)){importCompleteBackup(file,backupImportMode).catch(error=>notify(error.message||"Could not restore complete backup.")).finally(()=>{$("#backupImportInput").value="";backupImportMode="replace";});return;}
    if(file.size>10*1024*1024){notify("Backup is larger than 10 MB.");return;}
    if(file.size===0){notify("The selected backup is empty.");return;}
    const mode=backupImportMode;
    const reader=new FileReader();
    reader.onload=()=>{
      try{
        const parsed=JSON.parse(String(reader.result||""));
        if(parsed?.app!=="Infinity Motion Studio"||!Array.isArray(parsed.projects))throw new Error("This is not a valid Infinity Motion Studio backup.");
        if(parsed.version!==1)throw new Error("This backup version is not supported by this build.");
        if(parsed.projects.length>500)throw new Error("The backup contains too many productions.");
        const backup=sanitizeBackupValue(parsed,{nodes:0},0);
        const ids=new Set();
        const valid=backup.projects.every(project=>{
          if(!project||typeof project!=="object"||Array.isArray(project)||typeof project.id!=="string"||!project.id.trim()||project.id.length>128||typeof project.name!=="string"||!project.name.trim()||project.name.length>180||ids.has(project.id))return false;
          if(project.scenes!==undefined&&(!Array.isArray(project.scenes)||project.scenes.length>20000))return false;
          if(project.characters!==undefined&&(!Array.isArray(project.characters)||project.characters.length>5000))return false;
          if(project.brief!==undefined&&project.brief!==null&&(typeof project.brief!=="object"||Array.isArray(project.brief)))return false;
          ids.add(project.id);return true;
        });
        if(!valid)throw new Error("One or more production records are invalid, oversized or have duplicate IDs.");
        let nextProjects;
        if(mode==="merge"){
          const existingIds=new Set(projects.map(project=>project.id));
          const additions=backup.projects.filter(project=>!existingIds.has(project.id));
          if(!additions.length){notify("No new productions to merge. Existing productions were left unchanged.");return;}
          if(projects.length+additions.length>500)throw new Error("Merging this backup would exceed the 500-production limit.");
          if(!window.confirm("Merge "+additions.length+" new production(s)? Existing productions with matching IDs will be kept unchanged."))return;
          nextProjects=[...projects,...additions];
        }else{
          if(!window.confirm("Replace all productions saved in this browser with this backup? Export your current backup first if you want to keep it."))return;
          nextProjects=backup.projects;
        }
        const previous=projects;
        projects=nextProjects;
        if(!saveProjects()){projects=previous;return;}
        renderProjects();renderProjectSelects();renderScenes();renderCharacters();updateStorageHealth();
        notify(mode==="merge"?"Backup merged. Existing productions were preserved.":"Workspace backup restored.");
      }catch(error){notify(error.message||"Could not read this backup.");}
      finally{$("#backupImportInput").value="";backupImportMode="replace";}
    };
    reader.onerror=()=>{notify("Could not read the selected backup.");$("#backupImportInput").value="";backupImportMode="replace";};
    reader.readAsText(file);
  }

  function exportBackup(){exportCompleteBackup();}
  function updateStorageHealth(){
    const host=$("#storageHealth");if(!host)return;
    let bytes=0,available=true;
    try{const raw=localStorage.getItem(STORE)||"[]";bytes=new Blob([raw]).size;}catch{available=false;}
    const pretty=bytes<1024?" "+bytes+" bytes":bytes<1024*1024?(bytes/1024).toFixed(1)+" KB":(bytes/1024/1024).toFixed(2)+" MB";
    const detail=host.querySelector("small"),heading=host.querySelector("b");
    if(heading)heading.textContent=available?"Local workspace saved":"Workspace storage unavailable";
    if(detail)detail.textContent=available?projects.length+" production(s) · "+pretty+" project metadata · "+sessionAssets.length+" media file(s) currently loaded. Media is stored separately on this device.":"This browser could not read the saved workspace. Export or restore a backup after checking browser storage permissions.";
    host.classList.toggle("storage-warning",!available);
  }
  function renderAssetCard(asset){
    const grid=$("#assetGrid");if(!grid)return;
    if(grid.querySelector(".quiet-empty"))grid.replaceChildren();
    if(grid.querySelector('[data-asset-id="'+CSS.escape(asset.id)+'"]'))return;
    const card=document.createElement("article");card.className="asset-card";card.dataset.assetId=asset.id;
    let preview;
    if(asset.type.startsWith("image/")){preview=document.createElement("img");preview.src=asset.url;preview.alt=asset.name;}
    else if(asset.type.startsWith("video/")){preview=document.createElement("video");preview.src=asset.url;preview.controls=true;preview.playsInline=true;}
    else{preview=document.createElement("audio");preview.src=asset.url;preview.controls=true;}
    const name=document.createElement("b");name.textContent=asset.name;
    const size=document.createElement("small");size.textContent=(asset.size/1024/1024).toFixed(2)+" MB · "+(asset.saved?"saved on this device":"saving to this device…");
    const actions=document.createElement("div");actions.className="asset-actions";
    const download=document.createElement("a");download.className="asset-download";download.href=asset.url;download.download=asset.name;download.textContent="Download";
    const remove=document.createElement("button");remove.type="button";remove.className="asset-remove";remove.dataset.assetDelete=asset.id;remove.textContent="Remove";remove.setAttribute("aria-label","Remove "+asset.name);
    actions.append(download,remove);card.append(preview,name,size,actions);grid.append(card);
  }
  function addAsset(file,options={}){
    const id=options.id||[file.name,file.size,file.lastModified].join("::");
    const existing=sessionAssets.find(asset=>asset.id===id);
    if(existing)return existing;
    const url=URL.createObjectURL(file);
    const asset={id,file,url,name:file.name,type:file.type||"application/octet-stream",size:file.size,saved:options.persist===false};
    sessionAssets.push(asset);window.infinityMotionSessionAssets=sessionAssets;renderAssetCard(asset);
    if(options.persist!==false){
      storeMediaAsset(asset).then(()=>{asset.saved=true;const card=$("#assetGrid")?.querySelector('[data-asset-id="'+CSS.escape(asset.id)+'"]');const label=card?.querySelector("small");if(label)label.textContent=(asset.size/1024/1024).toFixed(2)+" MB · saved on this device";updateStorageHealth();}).catch(()=>{const card=$("#assetGrid")?.querySelector('[data-asset-id="'+CSS.escape(asset.id)+'"]');const label=card?.querySelector("small");if(label)label.textContent=(asset.size/1024/1024).toFixed(2)+" MB · session only — save failed";notify("This file is available now, but this browser could not save it for future sessions. Download a separate copy.");});
    }
    document.dispatchEvent(new CustomEvent("infinity:media-added",{detail:{id}}));
    if(!options.quiet)updateStorageHealth();
    return asset;
  }
  async function removeAsset(id){
    const index=sessionAssets.findIndex(asset=>asset.id===id);
    if(index<0)return;
    const [asset]=sessionAssets.splice(index,1);URL.revokeObjectURL(asset.url);
    try{await deleteStoredMedia(id);}catch(error){notify("The media preview was removed, but its saved copy could not be deleted.");}
    const card=$("#assetGrid")?.querySelector('[data-asset-id="'+CSS.escape(id)+'"]');card?.remove();
    if(!sessionAssets.length&&$("#assetGrid"))$("#assetGrid").innerHTML='<div class="quiet-empty">No media in this library. Import files to save them on this device.</div>';
    window.infinityMotionSessionAssets=sessionAssets;updateStorageHealth();notify("Media removed from this device’s library.");
  }
  async function enableCamera(){
    try{
      mediaStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"user"},audio:false});
      const video=$("#motionPreview");video.srcObject=mediaStream;await video.play();const stage=$(".motion-camera-stage");if(stage&&video.videoWidth&&video.videoHeight)stage.style.aspectRatio=video.videoWidth+"/"+video.videoHeight;
      $('[data-action="record-motion"]').disabled=false;$("#motionStatus").textContent="Camera enabled. Ready to record.";$('[data-action="disable-camera"]').disabled=false;$('[data-action="start-pose"]').disabled=false;
    }catch(error){$("#motionStatus").textContent="Camera unavailable or permission denied. Check browser permissions and try again.";notify("Could not access the camera.");}
  }
  function recordMotion(){
    if(!mediaStream)return;
    try{
      cameraChunks=[];cameraRecorder=new MediaRecorder(mediaStream);
      cameraRecorder.ondataavailable=e=>{if(e.data.size)cameraChunks.push(e.data);};
      cameraRecorder.onstop=()=>{
        const blob=new Blob(cameraChunks,{type:cameraRecorder.mimeType||"video/webm"}),url=URL.createObjectURL(blob);
        const a=document.createElement("a");a.href=url;a.download="motion-reference.webm";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
        $("#motionStatus").textContent="Reference clip saved to your device.";
      };
      cameraRecorder.start();$('[data-action="record-motion"]').disabled=true;$('[data-action="stop-motion"]').disabled=false;$("#motionStatus").textContent="Recording movement reference…";
    }catch(error){notify("Recording is not supported in this browser.");}
  }
  function stopMotion(){
    if(cameraRecorder&&cameraRecorder.state!=="inactive")cameraRecorder.stop();
    $('[data-action="record-motion"]').disabled=false;$('[data-action="stop-motion"]').disabled=true;
  }

  let poseLandmarker=null,poseLoop=0,poseLastSample=0,poseSamples=[],poseLibraryPromise=null,poseStartedAt=0,poseReviewLoop=0,poseReviewIndex=0,poseReviewStarted=0,poseReviewPlaying=false;
  const POSE_CONNECTIONS=[[0,1],[1,2],[2,3],[3,7],[0,4],[4,5],[5,6],[6,8],[9,10],[11,12],[11,13],[13,15],[15,17],[15,19],[15,21],[17,19],[12,14],[14,16],[16,18],[16,20],[16,22],[18,20],[11,23],[12,24],[23,24],[23,25],[25,27],[27,29],[29,31],[27,31],[24,26],[26,28],[28,30],[30,32],[28,32]];
  async function loadPoseTracker(){
    if(poseLandmarker)return poseLandmarker;
    if(!poseLibraryPromise)poseLibraryPromise=(async()=>{
      const vision=await import("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm");
      const fileset=await vision.FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm");
      const options={baseOptions:{modelAssetPath:"https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task"},runningMode:"VIDEO",numPoses:1,minPoseDetectionConfidence:.5,minPosePresenceConfidence:.5,minTrackingConfidence:.5};try{poseLandmarker=await vision.PoseLandmarker.createFromOptions(fileset,{...options,baseOptions:{...options.baseOptions,delegate:"GPU"}});}catch{poseLandmarker=await vision.PoseLandmarker.createFromOptions(fileset,{...options,baseOptions:{...options.baseOptions,delegate:"CPU"}});}
      return poseLandmarker;
    })().catch(error=>{poseLibraryPromise=null;throw error;});
    return poseLibraryPromise;
  }
  async function startPoseTracking(){
    if(!mediaStream){notify("Enable the camera first.");return;}
    const status=$("#poseStatus");status.textContent="Loading pose model… first use may take a moment.";
    $('[data-action="start-pose"]').disabled=true;
    try{
      const tracker=await loadPoseTracker(),video=$("#motionPreview"),canvas=$("#poseOverlay"),ctx=canvas.getContext("2d");
      stopPose3D();poseSamples=[];poseReviewIndex=0;$('[data-action="preview-mapped-motion"]').disabled=true;$("[data-action=build-3d-pose]").disabled=true;$("[data-action=play-3d-pose]").disabled=true;$("#pose3DStatus").textContent="Capturing a new take. Build the 3D preview when finished.";poseLastSample=0;poseStartedAt=performance.now();$("#poseCount").textContent="0 pose samples captured.";$('[data-action="export-pose"]').disabled=true;$('[data-action="export-bvh"]').disabled=true;
      stopPoseReview();poseReviewIndex=0;$("#poseReviewSeek").disabled=true;$("#poseReviewStatus").textContent="Capturing new movement…";
      const tick=now=>{
        if(!poseLandmarker||!mediaStream)return;
        if(video.readyState>=2){
          const width=video.videoWidth||640,height=video.videoHeight||480;
          if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
          const result=tracker.detectForVideo(video,now);ctx.clearRect(0,0,width,height);
          const landmarks=result.landmarks?.[0];
          if(landmarks){
            ctx.lineWidth=Math.max(2,width/320);ctx.strokeStyle="#63f2dc";ctx.fillStyle="#ffdf75";
            for(const [a,b] of POSE_CONNECTIONS){const p=landmarks[a],q=landmarks[b];if(p&&q&&(p.visibility??1)>.35&&(q.visibility??1)>.35){ctx.beginPath();ctx.moveTo(p.x*width,p.y*height);ctx.lineTo(q.x*width,q.y*height);ctx.stroke();}}
            for(const p of landmarks){if((p.visibility??1)>.35){ctx.beginPath();ctx.arc(p.x*width,p.y*height,Math.max(3,width/180),0,Math.PI*2);ctx.fill();}}
            if(now-poseLastSample>=66&&poseSamples.length<12000){poseSamples.push({tMs:Math.round(now-poseStartedAt),landmarks:landmarks.map(p=>({x:Number(p.x.toFixed(5)),y:Number(p.y.toFixed(5)),z:Number(p.z.toFixed(5)),visibility:Number((p.visibility??1).toFixed(4))}))});poseLastSample=now;$("#poseCount").textContent=poseSamples.length+" pose samples captured.";$('[data-action="export-pose"]').disabled=false;$('[data-action="export-bvh"]').disabled=poseSamples.length<2;}
            status.textContent="Tracking body landmarks live. Keep your full body in frame.";
          }else status.textContent="Looking for a body… step back so your full body is visible.";
        }
        poseLoop=requestAnimationFrame(tick);
      };
      cancelAnimationFrame(poseLoop);poseLoop=requestAnimationFrame(tick);
      $('[data-action="stop-pose"]').disabled=false;status.textContent="Pose tracking started.";
    }catch(error){
      $('[data-action="start-pose"]').disabled=false;
      status.textContent="Pose model could not load. Check your internet connection and try again.";
      notify("Could not start pose tracking.");
    }
  }
  function stopPoseTracking(){
    cancelAnimationFrame(poseLoop);poseLoop=0;
    const canvas=$("#poseOverlay");if(canvas)canvas.getContext("2d")?.clearRect(0,0,canvas.width,canvas.height);
    $('[data-action="start-pose"]').disabled=!mediaStream;$('[data-action="stop-pose"]').disabled=true;
    if($("#poseStatus"))$("#poseStatus").textContent="Tracking stopped. "+poseSamples.length+" samples retained for export.";
    $('[data-action="export-pose"]').disabled=!poseSamples.length;$('[data-action="export-bvh"]').disabled=poseSamples.length<2;
    $('[data-action="play-pose"]').disabled=!poseSamples.length;
    $('[data-action="preview-mapped-motion"]').disabled=!(poseSamples.length&&importedCharacter&&importedBoneRest.size);
    $('[data-action="pause-pose"]').disabled=true;
    $('[data-action="stop-pose-review"]').disabled=!poseSamples.length;
    $("#poseReviewSeek").disabled=!poseSamples.length;
    if(poseSamples.length){poseReviewIndex=0;drawPoseReview(0);$("[data-action=build-3d-pose]").disabled=false;if(pose3D)renderPose3D(0);}
  }

  function drawPoseReview(index){
    const canvas=$("#poseReviewCanvas");if(!canvas)return;
    const ctx=canvas.getContext("2d"),width=canvas.width,height=canvas.height;
    ctx.clearRect(0,0,width,height);ctx.fillStyle="#101522";ctx.fillRect(0,0,width,height);
    const sample=poseSamples[index];if(!sample?.landmarks)return;
    const points=sample.landmarks;ctx.lineWidth=5;ctx.lineCap="round";ctx.strokeStyle="#63f2dc";ctx.fillStyle="#ffdf75";
    for(const [a,b] of POSE_CONNECTIONS){const p=points[a],q=points[b];if(p&&q&&(p.visibility??1)>.35&&(q.visibility??1)>.35){ctx.beginPath();ctx.moveTo(p.x*width,p.y*height);ctx.lineTo(q.x*width,q.y*height);ctx.stroke();}}
    for(const p of points){if((p.visibility??1)>.35){ctx.beginPath();ctx.arc(p.x*width,p.y*height,7,0,Math.PI*2);ctx.fill();}}
    $("#poseReviewSeek").value=poseSamples.length>1?Math.round(index/(poseSamples.length-1)*1000):0;
    $("#poseReviewStatus").textContent="Frame "+(index+1)+" of "+poseSamples.length+" · "+((sample.tMs||0)/1000).toFixed(2)+" seconds";
  }
  let pose3D=null,pose3DPlaying=false,pose3DLoop=0,pose3DOrbit={theta:0,phi:1.508,radius:4.8};
  function initPose3D(){const canvas=$("#pose3DCanvas");if(!canvas)return false;if(pose3D)return true;if(!window.THREE){$("#pose3DStatus").textContent="3D engine did not load. Check your connection and reload.";return false;}try{const T=window.THREE,scene=new T.Scene();scene.background=new T.Color(0x101923);const camera=new T.PerspectiveCamera(38,1,.1,100);camera.position.set(0,1.25,4.8);camera.lookAt(0,.95,0);const renderer=new T.WebGLRenderer({canvas,antialias:true});renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));scene.add(new T.HemisphereLight(0xbcefff,0x17212c,2));const key=new T.DirectionalLight(0xffffff,2.2);key.position.set(2,4,3);scene.add(key);const rim=new T.PointLight(0x36d8ed,24,8);rim.position.set(-2,2,1);scene.add(rim);scene.add(new T.GridHelper(8,24,0x31505b,0x203540));const mat=new T.MeshStandardMaterial({color:0x58d9df,metalness:.3,roughness:.4}),jointMat=new T.MeshStandardMaterial({color:0xffc878,roughness:.4});const edges=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28],[11,0],[12,0]];const bones=edges.map(()=>{const m=new T.Mesh(new T.CylinderGeometry(.035,.045,1,10),mat);scene.add(m);return m;});const ids=[0,11,12,13,14,15,16,23,24,25,26,27,28],joints=ids.map(()=>{const m=new T.Mesh(new T.SphereGeometry(.065,12,10),jointMat);scene.add(m);return m;});const head=new T.Mesh(new T.SphereGeometry(.13,18,14),new T.MeshStandardMaterial({color:0xe8f2f2}));scene.add(head);const torso=new T.Mesh(new T.CylinderGeometry(.15,.2,.55,14),mat);scene.add(torso);pose3D={T,scene,camera,renderer,bones,joints,ids,head,torso,edges};
    const orbitTarget=new T.Vector3(0,.95,0);
    const applyOrbit=()=>{const o=pose3DOrbit;camera.position.set(orbitTarget.x+o.radius*Math.sin(o.phi)*Math.sin(o.theta),orbitTarget.y+o.radius*Math.cos(o.phi),orbitTarget.z+o.radius*Math.sin(o.phi)*Math.cos(o.theta));camera.lookAt(orbitTarget);renderer.render(scene,camera);};
    let dragging=false,lastX=0,lastY=0;
    canvas.style.touchAction="none";canvas.style.cursor="grab";
    canvas.addEventListener("pointerdown",event=>{dragging=true;lastX=event.clientX;lastY=event.clientY;canvas.setPointerCapture?.(event.pointerId);canvas.style.cursor="grabbing";});
    canvas.addEventListener("pointermove",event=>{if(!dragging)return;pose3DOrbit.theta-=(event.clientX-lastX)*.008;pose3DOrbit.phi=Math.max(.25,Math.min(2.85,pose3DOrbit.phi+(event.clientY-lastY)*.008));lastX=event.clientX;lastY=event.clientY;applyOrbit();});
    const endOrbit=()=>{dragging=false;canvas.style.cursor="grab";};
    canvas.addEventListener("pointerup",endOrbit);canvas.addEventListener("pointercancel",endOrbit);
    canvas.addEventListener("wheel",event=>{event.preventDefault();pose3DOrbit.radius=Math.max(2,Math.min(9,pose3DOrbit.radius+event.deltaY*.006));applyOrbit();},{passive:false});
    applyOrbit();resizePose3D();window.addEventListener("resize",resizePose3D);$("#pose3DStatus").textContent="3D preview ready.";return true;}catch(error){$("#pose3DStatus").textContent="3D preview unavailable: "+(error.message||"WebGL could not start.");return false;}}
  let importedCharacter=null,importedCharacterUrl=null,gltfLoaderPromise=null,importedCharacterBones=[];
  const CHARACTER_BONE_ROLES=[
    ["Hips",["hips","pelvis","root"]],["Spine",["spine","spine1","spine01"]],["Chest",["chest","spine2","spine03","upperchest"]],["Neck",["neck"]],["Head",["head"]],
    ["Left shoulder",["leftshoulder","shoulderl","claviclel","leftclavicle"]],["Left upper arm",["leftarm","upperarml","leftupperarm","leftuparm"]],["Left forearm",["leftforearm","lowerarml","leftlowerarm","leftelbow"]],["Left hand",["lefthand","handl"]],
    ["Right shoulder",["rightshoulder","shoulderr","clavicler","rightclavicle"]],["Right upper arm",["rightarm","upperarmr","rightupperarm","rightuparm"]],["Right forearm",["rightforearm","lowerarmr","rightlowerarm","rightelbow"]],["Right hand",["righthand","handr"]],
    ["Left thigh",["leftupleg","thighl","leftthigh","uplegl"]],["Left shin",["leftleg","calfl","leftcalf","shinl"]],["Left foot",["leftfoot","footl"]],
    ["Right thigh",["rightupleg","thighr","rightthigh","uplegr"]],["Right shin",["rightleg","calfr","rightcalf","shinr"]],["Right foot",["rightfoot","footr"]]
  ];
  const boneKey=name=>String(name||"").toLowerCase().replace(/[^a-z0-9]/g,"").replace(/^mixamorig/,"");
  function bestBoneForRole(role,bones){
    const aliases=CHARACTER_BONE_ROLES.find(item=>item[0]===role)?.[1]||[];
    let best=null,bestScore=0;
    for(const bone of bones){const key=boneKey(bone.name);let score=0;
      for(const alias of aliases){const a=boneKey(alias);if(key===a)score=Math.max(score,100);else if(key.endsWith(a)||key.includes(a))score=Math.max(score,Math.min(85,a.length*3));}
      if(score>bestScore){best=bone;bestScore=score;}
    }
    return bestScore>=12?best:null;
  }
  function renderCharacterBoneMapper(){
    const host=$("#motionCharacterMapper");if(!host)return;
    if(!importedCharacterBones.length){host.innerHTML="";return;}
    const options=importedCharacterBones.map((bone,index)=>'<option value="'+index+'">'+String(bone.name||("Bone "+(index+1))).replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]))+'</option>').join("");
    host.innerHTML='<h4>Match character bones to motion landmarks</h4><p class="micro-copy">Automatic suggestions are a starting point. Check left/right sides and the character’s rig before exporting this map.</p><div class="bone-map-grid">'+CHARACTER_BONE_ROLES.map(([role])=>{
      const match=bestBoneForRole(role,importedCharacterBones);
      return '<label class="bone-map-row"><span>'+role+'</span><select data-bone-role="'+role.replace(/"/g,"&quot;")+'"><option value="">— Not assigned —</option>'+options+'</select></label>';
    }).join("")+'</div><p class="micro-copy" id="characterBoneMapStatus">Review the suggested matches, then export the map.</p>';
    host.querySelectorAll("[data-bone-role]").forEach(select=>{const match=bestBoneForRole(select.dataset.boneRole,importedCharacterBones);if(match)select.value=String(importedCharacterBones.indexOf(match));});
    $('[data-action="auto-map-bones"]').disabled=false;
    $('[data-action="export-character-bone-map"]').disabled=false;
    $('[data-action="preview-mapped-motion"]').disabled=!poseSamples.length;
  }
  function autoMapCharacterBones(){
    renderCharacterBoneMapper();
    const host=$("#motionCharacterMapper");if(!host)return;
    let matched=0;
    host.querySelectorAll("[data-bone-role]").forEach(select=>{const match=bestBoneForRole(select.dataset.boneRole,importedCharacterBones);select.value=match?String(importedCharacterBones.indexOf(match)):"";if(match)matched++;});
    const status=$("#characterBoneMapStatus");if(status)status.textContent=matched+" of "+CHARACTER_BONE_ROLES.length+" roles suggested. Review every assignment before using the map.";
  }
  function exportCharacterBoneMap(){
    if(!importedCharacterBones.length){notify("Load a rigged character first.");return;}
    const host=$("#motionCharacterMapper");if(!host){notify("Load a character skeleton first.");return;}
    const assignments=[...host.querySelectorAll("[data-bone-role]")].map(select=>({motionRole:select.dataset.boneRole,boneName:select.value===""?null:importedCharacterBones[Number(select.value)]?.name||null}));
    const payload={format:"infinity-motion-character-bone-map-v1",createdAt:new Date().toISOString(),characterName:importedCharacter?.name||"Imported character",sourceMotion:"MediaPipe pose landmarks",assignments,notes:["This file stores manual bone-name assignments only.","It does not yet apply captured motion to the imported character.","Confirm left/right orientation, rest pose, bone roll and joint limits before animation retargeting."]};
    exportText("infinity-character-bone-map.json",JSON.stringify(payload,null,2));
    const status=$("#characterBoneMapStatus");if(status)status.textContent=assignments.filter(item=>item.boneName).length+" bone assignments exported.";
    notify("Character bone map exported.");
  }
  async function loadMotionCharacter(file){
    if(!file)return;
    const status=$("#motionCharacterStatus"),list=$("#motionCharacterBones");
    if(!/\.(glb|gltf)$/i.test(file.name)){status.textContent="Please choose a .glb or .gltf file.";return;}
    if(!pose3D&&!initPose3D()){status.textContent="3D preview is unavailable.";return;}
    status.textContent="Loading "+file.name+"…";list.textContent="Inspecting model skeleton…";
    try{
    if(!gltfLoaderPromise)gltfLoaderPromise=import("https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js").then(m=>m.GLTFLoader);
    const GLTFLoader=await gltfLoaderPromise;
    const url=URL.createObjectURL(file);
    new GLTFLoader().load(url,gltf=>{
      if(importedCharacter){pose3D.scene.remove(importedCharacter);importedCharacter.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material){(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>m.dispose());}});}
      if(importedCharacterUrl)URL.revokeObjectURL(importedCharacterUrl);
      importedCharacter=gltf.scene;importedCharacterUrl=url;
      const box=new THREE.Box3().setFromObject(importedCharacter),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
      if(size.y>0){const scale=1.75/size.y;importedCharacter.scale.setScalar(scale);importedCharacter.position.set(-center.x*scale,-box.min.y*scale,-center.z*scale);}
      pose3D.scene.add(importedCharacter);
      importedCharacterBones=[];gltf.scene.traverse(o=>{if(o.isBone)importedCharacterBones.push(o);});captureImportedBoneRest();const bones=importedCharacterBones.map(o=>o.name||"(unnamed bone)");
      const skinned=[];gltf.scene.traverse(o=>{if(o.isSkinnedMesh)skinned.push(o.name||"Skinned mesh");});
      list.textContent=(skinned.length?skinned.length+" skinned mesh(es) · ":"No skinned mesh found · ")+bones.length+" bones"+(bones.length?"\n"+bones.slice(0,100).join(" · "):"");
      status.textContent="Loaded "+file.name+". "+(bones.length?"Skeleton detected.":"No skeleton detected; this may be a static model.");renderCharacterBoneMapper();
      if(pose3D.head)pose3D.head.visible=false;pose3D.torso.visible=false;pose3D.bones.forEach(b=>b.visible=false);pose3D.joints.forEach(j=>j.visible=false);
      pose3D.renderer.render(pose3D.scene,pose3D.camera);
    },undefined,error=>{URL.revokeObjectURL(url);status.textContent="Could not load this model. Check that the GLB/GLTF file is valid and self-contained.";list.textContent=error?.message||"Model loading failed.";});
    }catch(error){status.textContent="The model loader could not load. Check your internet connection and try again.";list.textContent=error?.message||"Loader unavailable.";}
  }
  function resizePose3D(){if(!pose3D)return;const c=$("#pose3DCanvas"),w=Math.max(1,c.clientWidth),h=Math.max(1,c.clientHeight);pose3D.renderer.setSize(w,h,false);pose3D.camera.aspect=w/h;pose3D.camera.updateProjectionMatrix();pose3D.renderer.render(pose3D.scene,pose3D.camera);}
  const motionSegments={
    "Spine":[23,11],"Chest":[11,0],"Neck":[0,0],
    "Left shoulder":[11,13],"Left upper arm":[11,13],"Left forearm":[13,15],"Left hand":[15,15],
    "Right shoulder":[12,14],"Right upper arm":[12,14],"Right forearm":[14,16],"Right hand":[16,16],
    "Left thigh":[23,25],"Left shin":[25,27],"Left foot":[27,27],
    "Right thigh":[24,26],"Right shin":[26,28],"Right foot":[28,28]
  };
  let importedBoneRest=new Map();
  function captureImportedBoneRest(){
    importedBoneRest=new Map();if(!importedCharacter)return;
    importedCharacter.updateMatrixWorld(true);
    const T=pose3D.T;
    importedCharacterBones.forEach(bone=>{
      const childBones=(bone.children||[]).filter(child=>child.isBone);
      if(!childBones.length)return;
      const origin=bone.getWorldPosition(new T.Vector3());
      const child=childBones.map(item=>({bone:item,point:item.getWorldPosition(new T.Vector3())}))
        .sort((a,b)=>origin.distanceTo(a.point)-origin.distanceTo(b.point))[0];
      const direction=child.point.clone().sub(origin);
      if(direction.lengthSq()<1e-8)return;
      importedBoneRest.set(bone,{direction:direction.normalize(),worldQuaternion:bone.getWorldQuaternion(new T.Quaternion()),localQuaternion:bone.quaternion.clone()});
    });
  }
  function readMappedBones(){
    const host=$("#motionCharacterMapper"),map=new Map();
    if(!host)return map;
    host.querySelectorAll("[data-bone-role]").forEach(select=>{
      if(select.value==="")return;
      const bone=importedCharacterBones[Number(select.value)];
      if(bone&&!Array.from(map.values()).includes(bone))map.set(select.dataset.boneRole,bone);
    });
    return map;
  }
  function applyMappedCharacterPose(index){
    if(!importedCharacter||!poseSamples[index]?.landmarks||!pose3D)return false;
    const host=$("#motionCharacterMapper"),mapped=readMappedBones();
    if(!host||!mapped.size)return false;
    const T=pose3D.T,points=poseSamples[index].landmarks;
    const point=i=>new T.Vector3((.5-points[i].x)*2.15,1.7-points[i].y*2.05,(points[i].z||0)*1.2);
    importedBoneRest.forEach((rest,bone)=>bone.quaternion.copy(rest.localQuaternion));
    importedCharacter.updateMatrixWorld(true);
    let applied=0;
    Object.entries(motionSegments).forEach(([role,indices])=>{
      const bone=mapped.get(role),rest=bone&&importedBoneRest.get(bone);
      if(!bone||!rest||indices[0]===indices[1])return;
      const desired=point(indices[1]).sub(point(indices[0]));
      if(desired.lengthSq()<1e-7)return;
      desired.normalize();
      const delta=new T.Quaternion().setFromUnitVectors(rest.direction,desired);
      const desiredWorld=delta.multiply(rest.worldQuaternion.clone());
      const parentWorld=bone.parent?bone.parent.getWorldQuaternion(new T.Quaternion()):new T.Quaternion();
      bone.quaternion.copy(parentWorld.invert().multiply(desiredWorld));
      bone.updateMatrixWorld(true);applied++;
    });
    importedCharacter.updateMatrixWorld(true);
    $("#pose3DStatus").textContent="Experimental rig preview · "+applied+" mapped bone segments · frame "+(index+1)+" of "+poseSamples.length;
    return applied>0;
  }
  function previewMappedCharacterMotion(){
    if(!poseSamples.length){notify("Capture movement first.");return;}
    if(!importedCharacter){notify("Load a rigged GLB or GLTF character first.");return;}
    if(!importedBoneRest.size)captureImportedBoneRest();
    const applied=applyMappedCharacterPose(poseReviewIndex||0);
    if(!applied){notify("No usable mapped bone segments found. Check your bone assignments and character rig.");return;}
    $("#pose3DStatus").textContent+=" · preview only; check orientation and joint limits";
  }
  function renderPose3D(index){if(!pose3D||!poseSamples[index]?.landmarks)return;const T=pose3D.T,points=poseSamples[index].landmarks;const point=i=>{const p=points[i];return new T.Vector3((.5-p.x)*2.15,1.7-p.y*2.05,(p.z||0)*1.2);};pose3D.ids.forEach((id,i)=>pose3D.joints[i].position.copy(point(id)));pose3D.head.position.copy(point(0));pose3D.head.position.y+=.13;const shoulder=point(11).add(point(12)).multiplyScalar(.5),hip=point(23).add(point(24)).multiplyScalar(.5);pose3D.torso.position.copy(shoulder).add(hip).multiplyScalar(.5);pose3D.torso.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),shoulder.clone().sub(hip).normalize());pose3D.torso.scale.y=Math.max(.2,shoulder.distanceTo(hip));pose3D.edges.forEach(([from,to],i)=>{const start=point(from),end=point(to),delta=end.clone().sub(start),length=delta.length();pose3D.bones[i].position.copy(start).add(end).multiplyScalar(.5);pose3D.bones[i].quaternion.setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());pose3D.bones[i].scale.y=Math.max(.01,length);});if(importedCharacter)applyMappedCharacterPose(index);pose3D.renderer.render(pose3D.scene,pose3D.camera);if(!importedCharacter)$("#pose3DStatus").textContent="3D pose · frame "+(index+1)+" of "+poseSamples.length;}
  function buildPose3D(){if(!poseSamples.length){notify("Capture movement first.");return;}if(!initPose3D())return;renderPose3D(poseReviewIndex||0);$("[data-action=play-3d-pose]").disabled=poseSamples.length<2;$("[data-action=reset-3d-pose]").disabled=false;notify("3D preview built.");}
  function stopPose3D(){pose3DPlaying=false;cancelAnimationFrame(pose3DLoop);pose3DLoop=0;}
  function playPose3D(){if(!poseSamples.length||!initPose3D())return;stopPose3D();pose3DPlaying=true;const startIndex=poseReviewIndex||0,startTime=performance.now(),startMs=poseSamples[startIndex]?.tMs||0,speed=Number($("#poseReviewSpeed").value||1);const tick=now=>{if(!pose3DPlaying)return;const target=startMs+(now-startTime)*speed;let index=startIndex;while(index<poseSamples.length-1&&(poseSamples[index+1].tMs||0)<=target)index++;poseReviewIndex=index;renderPose3D(index);if(index>=poseSamples.length-1){stopPose3D();return;}pose3DLoop=requestAnimationFrame(tick);};pose3DLoop=requestAnimationFrame(tick);}
  function stopPoseReview(){
    cancelAnimationFrame(poseReviewLoop);poseReviewLoop=0;poseReviewPlaying=false;
    $('[data-action="play-pose"]').disabled=!poseSamples.length;
    $('[data-action="pause-pose"]').disabled=true;
    $('[data-action="stop-pose-review"]').disabled=!poseSamples.length;
  }
  function playPoseReview(){
    if(!poseSamples.length){notify("Capture movement first.");return;}
    if(poseReviewPlaying)return;
    if(poseReviewIndex>=poseSamples.length-1)poseReviewIndex=0;
    poseReviewPlaying=true;poseReviewStarted=performance.now()-(poseSamples[poseReviewIndex].tMs||0)/Number($("#poseReviewSpeed").value||1);
    $('[data-action="play-pose"]').disabled=true;$('[data-action="pause-pose"]').disabled=false;$('[data-action="stop-pose-review"]').disabled=false;
    const tick=now=>{
      if(!poseReviewPlaying)return;
      const elapsed=(now-poseReviewStarted)*Number($("#poseReviewSpeed").value||1);
      while(poseReviewIndex<poseSamples.length-1&&(poseSamples[poseReviewIndex+1].tMs||0)<=elapsed)poseReviewIndex++;
      drawPoseReview(poseReviewIndex);
      if(poseReviewIndex>=poseSamples.length-1){stopPoseReview();return;}
      poseReviewLoop=requestAnimationFrame(tick);
    };
    poseReviewLoop=requestAnimationFrame(tick);
  }
  function seekPoseReview(value){
    if(!poseSamples.length)return;
    poseReviewIndex=Math.max(0,Math.min(poseSamples.length-1,Math.round(Number(value)/1000*(poseSamples.length-1))));
    if(poseReviewPlaying){stopPoseReview();playPoseReview();}else drawPoseReview(poseReviewIndex);
  }

  const BVH_JOINTS=[
    {name:"Hips",point:"hips",child:"Spine",end:false},
    {name:"Spine",point:"hips",child:"Chest",end:false},
    {name:"Chest",point:"shoulders",child:"Neck",end:false},
    {name:"Neck",point:"neck",child:"Head",end:false},
    {name:"Head",point:0,child:null,end:true},
    {name:"LeftShoulder",point:11,child:"LeftArm",end:false},
    {name:"LeftArm",point:13,child:"LeftForeArm",end:false},
    {name:"LeftForeArm",point:15,child:null,end:true},
    {name:"RightShoulder",point:12,child:"RightArm",end:false},
    {name:"RightArm",point:14,child:"RightForeArm",end:false},
    {name:"RightForeArm",point:16,child:null,end:true},
    {name:"LeftUpLeg",point:23,child:"LeftLeg",end:false},
    {name:"LeftLeg",point:25,child:"LeftFoot",end:false},
    {name:"LeftFoot",point:27,child:null,end:true},
    {name:"RightUpLeg",point:24,child:"RightLeg",end:false},
    {name:"RightLeg",point:26,child:"RightFoot",end:false},
    {name:"RightFoot",point:28,child:null,end:true}
  ];
  function posePoint(points,key){
    if(key==="hips")return {x:(points[23].x+points[24].x)/2,y:(points[23].y+points[24].y)/2,z:(points[23].z+points[24].z)/2};
    if(key==="shoulders")return {x:(points[11].x+points[12].x)/2,y:(points[11].y+points[12].y)/2,z:(points[11].z+points[12].z)/2};
    if(key==="neck"){const s=posePoint(points,"shoulders"),n=points[0];return {x:(s.x+n.x)/2,y:(s.y+n.y)/2,z:(s.z+n.z)/2};}
    return points[key];
  }
  function poseVector(points,joint){
    const here=posePoint(points,joint.point);
    let next;
    if(joint.name==="Hips")next=posePoint(points,"hips"),next={x:next.x,y:next.y-.12,z:next.z};
    else if(joint.name==="Spine")next=posePoint(points,"shoulders");
    else if(joint.name==="Chest")next=posePoint(points,"neck");
    else if(joint.name==="Neck")next=points[0];
    else if(joint.child){const child=BVH_JOINTS.find(j=>j.name===joint.child);next=posePoint(points,child.point);}
    else next={x:here.x,y:here.y-.08,z:here.z};
    return {x:next.x-here.x,y:here.y-next.y,z:next.z-here.z};
  }
  function bvhJointBlock(joint,points,depth){
    const pad="  ".repeat(depth),here=posePoint(points,joint.point);
    let next;
    if(joint.name==="Hips"){next=posePoint(points,"hips");}
    else if(joint.name==="Spine")next=posePoint(points,"shoulders");
    else if(joint.name==="Chest")next=posePoint(points,"neck");
    else if(joint.name==="Neck")next=points[0];
    else if(joint.child){const child=BVH_JOINTS.find(j=>j.name===joint.child);next=posePoint(points,child.point);}
    else next={x:here.x,y:here.y-.08,z:here.z};
    const offset=joint.name==="Hips"?{x:0,y:0,z:0}:{x:(next.x-here.x)*100,y:(here.y-next.y)*100,z:(next.z-here.z)*100};
    let out=pad+"JOINT "+joint.name+"\n"+pad+"{\n"+pad+"  OFFSET "+offset.x.toFixed(3)+" "+offset.y.toFixed(3)+" "+offset.z.toFixed(3)+"\n"+pad+"  CHANNELS 3 Zrotation Xrotation Yrotation\n";
    if(joint.name==="Hips"){
      const spine=BVH_JOINTS.find(j=>j.name==="Spine");out+=bvhJointBlock(spine,points,depth+1);
      for(const name of ["LeftShoulder","RightShoulder","LeftUpLeg","RightUpLeg"]){const child=BVH_JOINTS.find(j=>j.name===name);out+=bvhJointBlock(child,points,depth+1);}
    }else if(joint.child){const child=BVH_JOINTS.find(j=>j.name===joint.child);out+=bvhJointBlock(child,points,depth+1);}
    else out+=pad+"  End Site\n"+pad+"  {\n"+pad+"    OFFSET 0 -8 0\n"+pad+"  }\n";
    out+=pad+"}\n";return out;
  }
  function bvhAngles(points,joint){
    const v=poseVector(points,joint),length=Math.hypot(v.x,v.y,v.z)||1;
    const z=Math.atan2(v.x,v.y)*180/Math.PI;
    const x=Math.atan2(v.z,Math.hypot(v.x,v.y))*180/Math.PI;
    return [z,x,0].map(n=>Number.isFinite(n)?n:0);
  }
  function exportBVH(){
    if(poseSamples.length<2){notify("Capture at least two pose samples before exporting BVH.");return;}
    const first=poseSamples[0].landmarks;
    let hierarchy="HIERARCHY\nROOT Hips\n{\n  OFFSET 0 0 0\n  CHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation\n";
    const spine=BVH_JOINTS.find(j=>j.name==="Spine");
    hierarchy+=bvhJointBlock(spine,first,1);
    for(const name of ["LeftShoulder","RightShoulder","LeftUpLeg","RightUpLeg"])hierarchy+=bvhJointBlock(BVH_JOINTS.find(j=>j.name===name),first,1);
    hierarchy+="}\n";
    const root=posePoint(first,"hips"),scale=180;
    const frameTime=Math.max(.001,(poseSamples[poseSamples.length-1].tMs-poseSamples[0].tMs)/1000/(poseSamples.length-1));
    const channels=poseSamples.map(sample=>{
      const p=sample.landmarks,hip=posePoint(p,"hips");
      const values=[(hip.x-root.x)*scale,(root.y-hip.y)*scale,(hip.z-root.z)*scale,0,0,0];
      for(const joint of BVH_JOINTS.filter(j=>j.name!=="Hips"))values.push(...bvhAngles(p,joint));
      return values.map(v=>v.toFixed(4)).join(" ");
    });
    const output=hierarchy+"MOTION\nFrames: "+poseSamples.length+"\nFrame Time: "+frameTime.toFixed(6)+"\n"+channels.join("\n")+"\n";
    exportText("infinity-motion-capture.bvh",output);notify("Experimental BVH motion file exported.");
  }

  const RETARGET_BONES={
    generic:{Hips:"Hips",Spine:"Spine",Chest:"Chest",Neck:"Neck",Head:"Head",LeftShoulder:"LeftShoulder",LeftArm:"LeftArm",LeftForeArm:"LeftForeArm",RightShoulder:"RightShoulder",RightArm:"RightArm",RightForeArm:"RightForeArm",LeftUpLeg:"LeftUpLeg",LeftLeg:"LeftLeg",LeftFoot:"LeftFoot",RightUpLeg:"RightUpLeg",RightLeg:"RightLeg",RightFoot:"RightFoot"},
    mixamo:{Hips:"mixamorig:Hips",Spine:"mixamorig:Spine",Chest:"mixamorig:Spine2",Neck:"mixamorig:Neck",Head:"mixamorig:Head",LeftShoulder:"mixamorig:LeftShoulder",LeftArm:"mixamorig:LeftArm",LeftForeArm:"mixamorig:LeftForeArm",RightShoulder:"mixamorig:RightShoulder",RightArm:"mixamorig:RightArm",RightForeArm:"mixamorig:RightForeArm",LeftUpLeg:"mixamorig:LeftUpLeg",LeftLeg:"mixamorig:LeftLeg",LeftFoot:"mixamorig:LeftFoot",RightUpLeg:"mixamorig:RightUpLeg",RightLeg:"mixamorig:RightLeg",RightFoot:"mixamorig:RightFoot"},
    unreal:{Hips:"pelvis",Spine:"spine_01",Chest:"spine_03",Neck:"neck_01",Head:"head",LeftShoulder:"clavicle_l",LeftArm:"upperarm_l",LeftForeArm:"lowerarm_l",RightShoulder:"clavicle_r",RightArm:"upperarm_r",RightForeArm:"lowerarm_r",LeftUpLeg:"thigh_l",LeftLeg:"calf_l",LeftFoot:"foot_l",RightUpLeg:"thigh_r",RightLeg:"calf_r",RightFoot:"foot_r"},
    rigify:{Hips:"ORG-spine",Spine:"ORG-spine.001",Chest:"ORG-spine.003",Neck:"ORG-spine.006",Head:"ORG-spine.007",LeftShoulder:"ORG-shoulder.L",LeftArm:"ORG-upper_arm.L",LeftForeArm:"ORG-forearm.L",RightShoulder:"ORG-shoulder.R",RightArm:"ORG-upper_arm.R",RightForeArm:"ORG-forearm.R",LeftUpLeg:"ORG-thigh.L",LeftLeg:"ORG-shin.L",LeftFoot:"ORG-foot.L",RightUpLeg:"ORG-thigh.R",RightLeg:"ORG-shin.R",RightFoot:"ORG-foot.R"}
  };
  function exportRetargetProfile(){
    const preset=$("#retargetPreset").value||"generic";
    const height=Math.max(50,Math.min(300,Number($("#retargetHeight").value)||175));
    $("#retargetHeight").value=height;
    const mapping=RETARGET_BONES[preset]||RETARGET_BONES.generic;
    const payload={
      format:"infinity-motion-retarget-profile-v1",
      createdAt:new Date().toISOString(),
      targetPreset:preset,
      targetCharacterHeightCm:height,
      forwardAxis:$("#retargetForward").value||"+Z",
      mirrorLeftRight:$("#retargetMirror").checked,
      sourceFormat:"infinity-motion-capture.bvh",
      sourceSkeleton:"Infinity Motion Studio experimental 17-joint humanoid",
      targetBoneNames:mapping,
      sourceToTarget:Object.entries(mapping).map(([source,target])=>({source,target})),
      notes:["This is a naming and setup guide, not an automated rig binding.","Confirm target bone names in your character file before retargeting.","Adjust rest pose, bone roll, root orientation, scale and joint limits in your 3D application.","BVH joint rotations are approximate image-space estimates and may require cleanup."]
    };
    exportText("infinity-motion-retarget-profile.json",JSON.stringify(payload,null,2));
    $("#retargetStatus").textContent="Retarget profile exported for "+preset+" ("+height+" cm).";
    notify("Character retargeting profile exported.");
  }
  function exportPoseData(){
    if(!poseSamples.length){notify("Capture some pose samples first.");return;}
    const payload={format:"infinity-motion-pose-v1",createdAt:new Date().toISOString(),coordinateSystem:"MediaPipe normalized image coordinates; x/y normalized 0–1, z relative depth",sampleIntervalTargetMs:66,landmarkCount:33,source:"Single-person browser pose estimation",samples:poseSamples};
    exportText("infinity-motion-capture.json",JSON.stringify(payload,null,2));notify("Motion landmark JSON exported.");
    drawPoseReview(poseReviewIndex);
  }
  function disableCamera(){
    stopPoseTracking();if(cameraRecorder&&cameraRecorder.state!=="inactive")stopMotion();
    mediaStream?.getTracks().forEach(track=>track.stop());mediaStream=null;
    const video=$("#motionPreview");if(video)video.srcObject=null;
    $('[data-action="record-motion"]').disabled=true;$('[data-action="disable-camera"]').disabled=true;
    $('[data-action="start-pose"]').disabled=true;$("#motionStatus").textContent="Camera is off.";
  }
  async function startAudio(){
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:true});
      audioChunks=[];audioRecorder=new MediaRecorder(stream);
      audioRecorder.ondataavailable=e=>{if(e.data.size)audioChunks.push(e.data);};
      audioRecorder.onstop=()=>{
        const blob=new Blob(audioChunks,{type:audioRecorder.mimeType||"audio/webm"});
        const base=(($("#takeName").value||"voice-take").replace(/[^a-z0-9]+/gi,"-").toLowerCase()||"voice-take");
        const file=new File([blob],base+".webm",{type:blob.type||"audio/webm",lastModified:Date.now()});
        addAsset(file);
        const asset=sessionAssets[sessionAssets.length-1];
        const player=$("#audioPlayback");player.src=asset.url;player.hidden=false;
        stream.getTracks().forEach(track=>track.stop());
        $("#recordStatus").textContent="Take ready";
        $("#audioStatus").textContent="Added to your device’s Media Library and available to assign to a timeline audio lane. A separate download is also provided.";
        const a=document.createElement("a");a.href=asset.url;a.download=file.name;a.click();
      };
      audioRecorder.start();audioStarted=Date.now();$("#recordStatus").textContent="Recording…";$('[data-action="start-audio"]').disabled=true;$('[data-action="stop-audio"]').disabled=false;
      timerHandle=setInterval(()=>{const seconds=Math.floor((Date.now()-audioStarted)/1000);$("#recordTimer").textContent=String(Math.floor(seconds/60)).padStart(2,"0")+":"+String(seconds%60).padStart(2,"0");},250);
    }catch(error){$("#audioStatus").textContent="Microphone unavailable or permission denied. Check browser permissions and try again.";notify("Could not access the microphone.");}
  }
  function stopAudio(){
    if(audioRecorder&&audioRecorder.state!=="inactive")audioRecorder.stop();
    clearInterval(timerHandle);$('[data-action="start-audio"]').disabled=false;$('[data-action="stop-audio"]').disabled=true;
  }

  $("#motionCharacterFile")?.addEventListener("change",event=>loadMotionCharacter(event.target.files?.[0]));
  $("#readinessProject")?.addEventListener("change",renderProductionReadiness);
  $("#readinessChecklist")?.addEventListener("change",event=>{
    const input=event.target.closest("[data-readiness-key]");if(!input)return;
    const project=selectedProject("#readinessProject");if(!project)return;
    project.readiness=project.readiness&&typeof project.readiness==="object"?project.readiness:{};
    project.readiness[input.dataset.readinessKey]=input.checked;
    if(!saveProjects()){project.readiness[input.dataset.readinessKey]=!input.checked;input.checked=!input.checked;return;}
    renderProductionReadiness();updateStorageHealth();
  });
  document.addEventListener("click",event=>{
    const preset=event.target.closest("[data-vfx-preset]");
    if(preset){const field=$("#videoVfx");if(field){const text=preset.dataset.vfxPreset;field.value=field.value.trim()?field.value.trim()+" "+text:text;field.focus();}return;}
    const link=event.target.closest("a[data-route]");
    if(link){event.preventDefault();navigate(link.dataset.route);return;}
    const removeAssetButton=event.target.closest("[data-asset-delete]");
    if(removeAssetButton){removeAsset(removeAssetButton.dataset.assetDelete);return;}
    const action=event.target.closest("[data-action]")?.dataset.action;
    if(!action)return;
    if(action==="new-project")openNewProject();
    if(action==="export-scenes")exportScenes();
    if(action==="export-character-bible"){const value=$("#characterBibleOutput").value;if(!value){notify("Build a character identity sheet first.");return;}exportText("infinity-character-identity.txt",value);notify("Character identity exported.");}
    if(action==="export-image-prompt")exportCurrentPrompt("image");
    if(action==="export-video-prompt")exportCurrentPrompt("video");
    if(action==="export-backup"){exportBackup();updateStorageHealth();}
    if(action==="import-backup"){backupImportMode="replace";$("#backupImportInput").click();}
    if(action==="merge-backup"){backupImportMode="merge";$("#backupImportInput").click();}
    if(action==="enable-camera")enableCamera();
    if(action==="record-motion")recordMotion();
    if(action==="stop-motion")stopMotion();
    if(action==="disable-camera")disableCamera();
    if(action==="start-pose")startPoseTracking();
    if(action==="stop-pose")stopPoseTracking();
    if(action==="export-pose")exportPoseData();
    if(action==="export-bvh")exportBVH();
    if(action==="export-retarget-profile")exportRetargetProfile();
    if(action==="auto-map-bones")autoMapCharacterBones();
    if(action==="export-character-bone-map")exportCharacterBoneMap();
    if(action==="preview-mapped-motion")previewMappedCharacterMotion();
    if(action==="build-3d-pose")buildPose3D();
    if(action==="play-3d-pose")playPose3D();
    if(action==="reset-3d-pose"){stopPose3D();pose3DOrbit={theta:0,phi:1.508,radius:4.8};if(pose3D){pose3D.camera.position.set(0,1.25,4.8);pose3D.camera.lookAt(0,.95,0);resizePose3D();}}
    if(action==="play-pose")playPoseReview();
    if(action==="pause-pose")stopPoseReview();
    if(action==="stop-pose-review"){stopPoseReview();poseReviewIndex=0;drawPoseReview(0);}
    if(action==="start-audio")startAudio();
    if(action==="stop-audio")stopAudio();
  });
  $("#poseReviewSeek").addEventListener("input",event=>seekPoseReview(event.target.value));
  $("#poseReviewSpeed").addEventListener("change",()=>{if(poseReviewPlaying){stopPoseReview();playPoseReview();}});
  window.addEventListener("hashchange",()=>showRoute(currentRoute()));
  $("#newProjectForm").addEventListener("submit",event=>{
    event.preventDefault();if(event.submitter?.value==="cancel"){ $("#newProjectDialog").close(); return; }const name=$("#newProjectName").value.trim();if(!name){notify("Add a production name first.");return;}
    const type=$("#newProjectType").value;$("#newProjectDialog").close();createProject(name,type);
  });
  $("#briefForm").addEventListener("submit",event=>{
    event.preventDefault();const p=selectedProject("#briefProject");if(!p){notify("Create a production first.");return;}
    p.brief={title:$("#briefTitle").value,format:$("#briefFormat").value,ratio:$("#briefRatio").value,concept:$("#briefConcept").value,visual:$("#briefVisual").value,notes:$("#briefNotes").value};
    p.name=p.brief.title.trim()||p.name;saveProjects();renderProjects();notify("Creative brief saved to this browser.");
  });
  $("#sceneForm").addEventListener("submit",event=>{
    event.preventDefault();const p=selectedProject("#storyProject");if(!p){notify("Create a production first.");return;}
    p.scenes=p.scenes||[];p.scenes.push({title:$("#sceneTitle").value.trim(),location:$("#sceneLocation").value.trim(),mood:$("#sceneMood").value.trim(),action:$("#sceneAction").value.trim()});
    saveProjects();event.target.reset();renderScenes();notify("Scene added.");
  });
  $("#characterForm").addEventListener("submit",event=>{
    event.preventDefault();const p=selectedProject("#characterProject");if(!p){notify("Create a production first.");return;}
    p.characters=p.characters||[];const character={name:$("#characterName").value.trim(),role:$("#characterRole").value.trim(),bio:$("#characterBio").value.trim(),look:$("#characterLook").value.trim(),wardrobe:$("#characterWardrobe").value.trim(),voice:$("#characterVoice").value.trim(),movement:$("#characterMovement").value.trim(),continuity:$("#characterContinuity").value.trim()};p.characters.push(character);
    saveProjects();$("#characterBibleOutput").value=buildCharacterBible(character,p);event.target.reset();renderCharacters();notify("Character identity saved and consistency sheet built.");
  });
  $("#imagePromptForm").addEventListener("submit",event=>{event.preventDefault();buildPrompt("image");});
  $("#videoPromptForm").addEventListener("submit",event=>{event.preventDefault();buildPrompt("video");});
  $("#imageProject").addEventListener("change",()=>{renderCharacterSelects();renderPromptHistory("image");});
  const preferredEngine=localStorage.getItem("infinity-motion-provider-preference-v1")||"";
  $("#imageEngine").value=[...$("#imageEngine").options].some(option=>option.value===preferredEngine)?preferredEngine:"flux";
  $("#videoEngine").value=[...$("#videoEngine").options].some(option=>option.value===preferredEngine)?preferredEngine:"kling";
  $("#imageEngine").addEventListener("change",()=>renderModelControls("image"));
  $("#videoEngine").addEventListener("change",()=>renderModelControls("video"));
  $("#videoProject").addEventListener("change",()=>{renderCharacterSelects();renderPromptHistory("video");});
  $("#videoStartFrame")?.addEventListener("change",event=>setVideoFrameReference("start",event.target.files?.[0]));
  $("#videoEndFrame")?.addEventListener("change",event=>setVideoFrameReference("end",event.target.files?.[0]));
  $("#storyProject").addEventListener("change",renderScenes);
  $("#characterProject").addEventListener("change",renderCharacters);
  $("#projectSearch").addEventListener("input",renderProjects);
  $("#backupImportInput").addEventListener("change",event=>importWorkspaceBackup(event.target.files?.[0]));
  $("#assetInput").addEventListener("change",event=>{
    [...event.target.files].forEach(file=>{if(file.size>250*1024*1024){notify(file.name+" is larger than 250 MB and was skipped to protect local device storage.");return;}addAsset(file);});
    if(event.target.files.length)notify("Media imported. Files are being saved to this device’s Media Library.");
  });
  window.addEventListener("beforeunload",()=>{if(mediaStream)mediaStream.getTracks().forEach(track=>track.stop());sessionAssets.forEach(asset=>URL.revokeObjectURL(asset.url));Object.values(videoFrameUrls).forEach(url=>{if(url)URL.revokeObjectURL(url);});});
  renderProjects();renderProjectSelects();showRoute(currentRoute());restoreStoredMedia();
})();