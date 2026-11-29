(() => {
  "use strict";
  const KEY = "infinity-motion-backend-endpoint-v1";
  const endpointInput = document.getElementById("backendEndpoint");
  const status = document.getElementById("integrationStatus");
  const saveButton = document.getElementById("saveBackendEndpoint");
  const testButton = document.getElementById("testBackendEndpoint");
  if (!endpointInput || !status || !saveButton || !testButton) return;
  let endpoint = "";
  try { endpoint = localStorage.getItem(KEY) || ""; } catch {}
  endpointInput.value = endpoint;
  function show(title, detail, state) {
    status.className = "integration-status " + (state || "");
    status.querySelector("b").textContent = title;
    status.querySelector("small").textContent = detail;
  }
  saveButton.addEventListener("click", () => {
    const value = endpointInput.value.trim().replace(/\/$/, "");
    if (value) {
      try { const parsed = new URL(value); if (parsed.protocol !== "https:" && parsed.hostname !== "localhost") throw new Error("Use HTTPS for a deployed endpoint."); }
      catch (error) { show("Endpoint not saved", error.message || "Enter a valid HTTPS URL.", "error"); return; }
    }
    endpoint = value;
    try { if (endpoint) localStorage.setItem(KEY, endpoint); else localStorage.removeItem(KEY); }
    catch { show("Could not save endpoint", "Browser storage is unavailable.", "error"); return; }
    show(endpoint ? "Endpoint saved · not yet verified" : "Backend not configured", endpoint ? "Run the connection test to check its health response and read-only model catalog." : "No generation server endpoint has been saved in this browser.", "");
    window.dispatchEvent(new Event("infinity:backend-endpoint-changed"));
  });
  testButton.addEventListener("click", async () => {
    endpoint = endpointInput.value.trim().replace(/\/$/, "");
    if (!endpoint) { show("Backend not configured", "Enter and save your secure server endpoint first.", "error"); return; }
    try { const parsed = new URL(endpoint); if (parsed.protocol !== "https:" && parsed.hostname !== "localhost") throw new Error("Use HTTPS for a deployed endpoint."); }
    catch (error) { show("Invalid endpoint", error.message || "Enter a valid HTTPS URL.", "error"); return; }
    testButton.disabled = true;
    show("Testing connection…", "Checking the secure backend health endpoint.", "");
    try {
      const response = await fetch(endpoint + "/health", { method: "GET", headers: { "Accept": "application/json" }, cache: "no-store" });
      if (!response.ok) throw new Error("Server returned HTTP " + response.status + ".");
      const data = await response.json();
      if (data?.ok !== true || data?.service !== "infinity-motion-api") throw new Error("The server responded, but it does not match the Infinity Motion API health contract.");
      const catalogResponse = await fetch(endpoint + "/catalog", { method: "GET", headers: { "Accept": "application/json" }, cache: "no-store" });
      if (!catalogResponse.ok) throw new Error("Health passed, but the model catalog returned HTTP " + catalogResponse.status + ".");
      const catalog = await catalogResponse.json();
      if (!Array.isArray(catalog.providers) || catalog.generationEnabled !== false) throw new Error("The model catalog did not match the safe, read-only contract.");
      try { localStorage.setItem(KEY, endpoint); } catch { throw new Error("Connection passed, but this browser could not save the endpoint."); }
      show("Backend reachable · catalog verified", "Health check and read-only model catalog passed. Generation remains disabled; no provider credits were used.", "success");
      window.dispatchEvent(new Event("infinity:backend-endpoint-changed"));
    } catch (error) {
      show("Connection test failed", error.message || "Could not reach the backend. Check the URL, HTTPS and CORS settings.", "error");
    } finally { testButton.disabled = false; }
  });
  if (endpoint) show("Endpoint saved · not yet verified", "Run the connection test to check its health response.", "");
})();
