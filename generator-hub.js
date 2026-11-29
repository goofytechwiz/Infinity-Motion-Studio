(() => {
  "use strict";
  const KEY = "infinity-motion-provider-preference-v1";
  const cards = [...document.querySelectorAll("[data-provider]")];
  const buttons = [...document.querySelectorAll("[data-select-provider]")];
  const title = document.getElementById("preferredProvider");
  const note = document.getElementById("providerPreferenceNote");
  const search = document.getElementById("providerSearch");
  let filter = "all";
  let preferred = "";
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
      const imageEngine=document.getElementById("imageEngine"),videoEngine=document.getElementById("videoEngine");
      if(imageEngine && [...imageEngine.options].some(option=>option.value===preferred)) imageEngine.value=preferred;
      if(videoEngine && [...videoEngine.options].some(option=>option.value===preferred)) videoEngine.value=preferred;
      render();
      if (note) note.textContent = names[preferred] + " is saved as your preferred engine in this browser. Live generation is not connected yet.";
    }
  });
  search?.addEventListener("input", render);
  render();
})();