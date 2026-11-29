(() => {
  "use strict";
  const screens = ["entrance","workspace","creationLab","developStudio","mediaStudio","voiceStudio","actingStudio","motionStudio","characterStudio"];
  const byId = id => document.getElementById(id);
  function show(id) {
    screens.forEach(key => { const node=byId(key); if(node) node.classList.add("hidden"); });
    const target=byId(id);
    if(target) {
      target.classList.remove("hidden");
      window.scrollTo({top:0,behavior:"instant"});
      return true;
    }
    return false;
  }
  function renderDevelopProjectChoices() {
    const select=byId("developProjectSelect");
    if(!select) return;
    try {
      const projects=JSON.parse(localStorage.getItem("infinity-motion-studio-projects-v1")||"[]");
      select.replaceChildren();
      if(!projects.length) {
        const option=document.createElement("option");
        option.value=""; option.textContent="Create a project first"; select.append(option);
        const status=byId("developProjectStatus");
        if(status) status.textContent="Create a creative brief before developing a production.";
        return;
      }
      projects.forEach(project=>{
        const option=document.createElement("option");
        option.value=project.id; option.textContent=project.name||"Untitled project"; select.append(option);
      });
      const remembered=localStorage.getItem("infinity-motion-studio-active-project")||"";
      if(projects.some(project=>project.id===remembered)) select.value=remembered;
    } catch(error) {}
  }
  document.addEventListener("click", event => {
    const button=event.target.closest("#openCreate, #openDevelop, #developBack, #labBack");
    if(!button) return;
    if(button.id==="openCreate") {
      event.preventDefault(); event.stopImmediatePropagation(); show("creationLab");
    } else if(button.id==="openDevelop") {
      event.preventDefault(); event.stopImmediatePropagation(); renderDevelopProjectChoices(); show("developStudio");
    } else if(button.id==="developBack" || button.id==="labBack") {
      event.preventDefault(); event.stopImmediatePropagation(); show("workspace");
    }
  }, true);
})();