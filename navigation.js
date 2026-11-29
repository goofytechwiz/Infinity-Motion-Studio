(() => {
  "use strict";
  const screens = ["entrance","workspace","creationLab","developStudio","mediaStudio","voiceStudio","actingStudio","motionStudio","characterStudio"];
  const byId = id => document.getElementById(id);

  function show(id) {
    screens.forEach(key => {
      const node = byId(key);
      if (node) node.classList.add("hidden");
    });
    const target = byId(id);
    if (!target) return false;
    target.classList.remove("hidden");
    window.scrollTo({ top: 0, behavior: "instant" });
    return true;
  }

  function renderDevelopProjectChoices() {
    const select = byId("developProjectSelect");
    if (!select) return;
    try {
      const projects = JSON.parse(localStorage.getItem("infinity-motion-studio-projects-v1") || "[]");
      select.replaceChildren();
      if (!projects.length) {
        const option = document.createElement("option");
        option.value = "";
        option.textContent = "Create a project first";
        select.append(option);
        const status = byId("developProjectStatus");
        if (status) status.textContent = "Create a creative brief before developing a production.";
        return;
      }
      projects.forEach(project => {
        const option = document.createElement("option");
        option.value = project.id;
        option.textContent = project.name || "Untitled project";
        select.append(option);
      });
    } catch (error) {
      const status = byId("developProjectStatus");
      if (status) status.textContent = "Project list could not be loaded in this browser.";
    }
  }

  function selectMedia(kind) {
    const image = kind === "image";
    const imageWorkbench = byId("imageWorkbench");
    const videoWorkbench = byId("videoWorkbench");
    const imageTab = byId("imageTab");
    const videoTab = byId("videoTab");
    if (imageWorkbench) imageWorkbench.classList.toggle("hidden", !image);
    if (videoWorkbench) videoWorkbench.classList.toggle("hidden", image);
    if (imageTab) {
      imageTab.classList.toggle("selected", image);
      imageTab.setAttribute("aria-selected", String(image));
    }
    if (videoTab) {
      videoTab.classList.toggle("selected", !image);
      videoTab.setAttribute("aria-selected", String(!image));
    }
  }

  document.addEventListener("click", event => {
    const target = event.target instanceof Element ? event.target : event.target?.parentElement;
    const button = target?.closest("button");
    if (!button) return;

    const routes = {
      enterButton: "workspace",
      backButton: "entrance",
      newProject: "creationLab",
      openCreate: "creationLab",
      openDevelop: "developStudio",
      developBack: "workspace",
      labBack: "workspace",
      mediaBack: "workspace",
      openVoiceStudio: "voiceStudio",
      openActingStudio: "actingStudio",
      openMotionStudio: "motionStudio",
      openCharacterStudio: "characterStudio"
    };

    if (button.id === "openImageStudio" || button.id === "openVideoStudio") {
      event.preventDefault();
      event.stopImmediatePropagation();
      show("mediaStudio");
      selectMedia(button.id === "openImageStudio" ? "image" : "video");
      return;
    }

    if (button.id === "openDevelop") renderDevelopProjectChoices();

    if (routes[button.id]) {
      event.preventDefault();
      event.stopImmediatePropagation();
      show(routes[button.id]);
      return;
    }

    if (button.classList.contains("productionBack")) {
      event.preventDefault();
      event.stopImmediatePropagation();
      show("workspace");
    }
  }, true);
})();