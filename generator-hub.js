(() => {
  "use strict";
  const KEY = "infinity-motion-provider-preference-v1";
  const ENDPOINT_KEY = "infinity-motion-backend-endpoint-v1";
  const cards = [...document.querySelectorAll("[data-provider]")];
  const title = document.getElementById("preferredProvider");
  const note = document.getElementById("providerPreferenceNote");
  const search = document.getElementById("providerSearch");
  const catalogState = document.getElementById("catalogState");
  const catalogNote = document.getElementById("catalogConnectionNote");
  const catalogList = document.getElementById("modelCatalogList");
  let filter = "all";
  let preferred = "";
  let catalogRequest = 0;
  try { preferred = localStorage.getItem(KEY) || ""; } catch {}
  const names = Object.fromEntries(cards.map(card => [card.dataset.provider, card.querySelector("h3")?.textContent || card.dataset.provider]));
  function render() {
    const query = (search?.value || "").trim().toLowerCase();
    cards.forEach(card => {
      const typeMatch = filter === "all" || card.dataset.types.split(" ").includes(filter);
      const textMatch = !query || card.textContent.toLowerCase().includes(query);
      card.hidden = !(typeMatch && textMatch);
      card.classList.toggle("selected", card.dataset.provider === preferred);
      const button = card.querySelector("[data-select-provider]");
      if (button) button.textContent = card.dataset.provider === preferred ? "✓ Preferred engine" : "Set as preferred engine";
    });
    if (title) title.textContent = preferred ? names[preferred] || "Preferred engine" : "No preferred engine selected";
    if (note) note.textContent = preferred ? "Saved in this browser as your preferred starting point. This does not connect an account or start a paid generation." : "Choose a provider to save it as your preferred starting point. This does not connect an account or start a paid generation.";
  }
  function setCatalogState(label, detail, isError = false) {
    if (catalogState) {
      catalogState.textContent = label;
      catalogState.classList.toggle("error", isError);
      catalogState.classList.toggle("ready", !isError && label === "Catalog loaded");
    }
    if (catalogNote) catalogNote.textContent = detail;
  }
  function renderCatalog(data) {
    if (!catalogList) return;
    catalogList.replaceChildren();
    const providers = Array.isArray(data?.providers) ? data.providers : [];
    const models = providers.flatMap(provider => (Array.isArray(provider.models) ? provider.models : []).map(model => ({ provider, model })));
    if (!models.length) {
      const empty = document.createElement("div");
      empty.className = "quiet-empty";
      empty.textContent = "The backend is reachable, but it has no model definitions yet.";
      catalogList.append(empty);
      return;
    }
    models.forEach(({ provider, model }) => {
      const item = document.createElement("article");
      item.className = "model-catalog-card";
      const heading = document.createElement("div");
      heading.className = "model-catalog-heading";
      const name = document.createElement("b");
      name.textContent = model.name || model.id || "Unnamed model";
      const type = document.createElement("span");
      type.textContent = String(model.mediaType || "media").toUpperCase();
      heading.append(name, type);
      const meta = document.createElement("small");
      meta.textContent = (provider.name || provider.id || "Provider") + " · " + (model.task || "model");
      const settings = document.createElement("p");
      const settingNames = Object.entries(model.settings || {}).map(([key, value]) => {
        const label = key.replace(/([A-Z])/g, " $1").toLowerCase();
        const options = Array.isArray(value.options) ? value.options.join(", ") : (value.min !== undefined && value.max !== undefined ? value.min + "–" + value.max : "");
        return label + (options ? ": " + options : "");
      });
      settings.textContent = settingNames.length ? settingNames.join(" · ") : "No model-specific controls listed.";
      const status = document.createElement("small");
      status.className = "model-catalog-disabled";
      status.textContent = "Catalog metadata only · generation disabled";
      item.append(heading, meta, settings, status);
      catalogList.append(item);
    });
  }
  async function loadCatalog() {
    const requestId = ++catalogRequest;
    let endpoint = "";
    try { endpoint = (localStorage.getItem(ENDPOINT_KEY) || "").replace(/\/$/, ""); } catch {}
    if (!endpoint) {
      setCatalogState("Not connected", "Save your secure backend endpoint in Settings to load the model catalog. The catalog is read-only.");
      if (catalogList) catalogList.innerHTML = '<div class="quiet-empty">The catalog will appear here after the backend connection is configured.</div>';
      window.dispatchEvent(new CustomEvent("infinity:model-catalog-updated", { detail: { catalog: null } }));
      return;
    }
    setCatalogState("Connecting…", "Requesting read-only model metadata from your backend.");
    try {
      const response = await fetch(endpoint + "/catalog", { headers: { Accept: "application/json" }, cache: "no-store" });
      if (!response.ok) throw new Error("Catalog request returned HTTP " + response.status + ".");
      const data = await response.json();
      if (requestId !== catalogRequest) return;
      if (!Array.isArray(data.providers) || data.generationEnabled !== false) throw new Error("The backend catalog did not match the expected safe, disabled-generation response.");
      renderCatalog(data);
      window.dispatchEvent(new CustomEvent("infinity:model-catalog-updated", { detail: { catalog: data } }));
      setCatalogState("Catalog loaded", "Backend reached. These are model definitions only; no provider account is connected and generation remains disabled.");
    } catch (error) {
      if (requestId !== catalogRequest) return;
      setCatalogState("Could not load", error.message || "Check the endpoint, HTTPS and CORS settings.", true);
      if (catalogList) catalogList.innerHTML = '<div class="quiet-empty">Could not load the catalog. Check the backend endpoint and try again.</div>';
    }
  }
  document.addEventListener("click", event => {
    const tab = event.target.closest("[data-hub-filter]");
    if (tab) {
      filter = tab.dataset.hubFilter;
      document.querySelectorAll("[data-hub-filter]").forEach(button => button.classList.toggle("active", button === tab));
      render();
      return;
    }
    const select = event.target.closest("[data-select-provider]");
    if (select) {
      preferred = select.dataset.selectProvider;
      try { localStorage.setItem(KEY, preferred); } catch {}
      const imageEngine = document.getElementById("imageEngine"), videoEngine = document.getElementById("videoEngine");
      if (imageEngine && [...imageEngine.options].some(option => option.value === preferred)) {
        imageEngine.value = preferred;
        imageEngine.dispatchEvent(new Event("change", { bubbles: true }));
      }
      if (videoEngine && [...videoEngine.options].some(option => option.value === preferred)) {
        videoEngine.value = preferred;
        videoEngine.dispatchEvent(new Event("change", { bubbles: true }));
      }
      render();
      if (note) note.textContent = (names[preferred] || preferred) + " is saved as your preferred engine in this browser. Live generation is not connected yet.";
    }
  });
  search?.addEventListener("input", render);
  window.addEventListener("infinity:backend-endpoint-changed", loadCatalog);
  window.addEventListener("hashchange", () => { if (location.hash === "#generator-hub") loadCatalog(); });
  render();
  loadCatalog();
})();