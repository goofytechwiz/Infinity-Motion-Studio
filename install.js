(() => {
  "use strict";
  const installButton = document.querySelector("#installAppButton");
  const installStatus = document.querySelector("#installAppStatus");
  const installHelp = document.querySelector("#installAppHelp");
  let installPrompt = null;

  const isStandalone = () =>
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;

  function setStatus(message) {
    if (installStatus) installStatus.textContent = message;
  }

  function showInstallButton() {
    if (installButton) installButton.hidden = false;
  }

  if (isStandalone()) {
    setStatus("Installed on this device");
    if (installHelp) installHelp.textContent = "Infinity Motion Studio is running as an installed app on this device.";
  } else {
    const isAppleMobile = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (isAppleMobile) {
      setStatus("Add to Home Screen");
      if (installHelp) installHelp.textContent = "On iPhone or iPad, open this site in Safari, tap Share, then choose Add to Home Screen. If that option is missing, check Safari's share menu.";
    } else {
      setStatus("Install options depend on your browser");
    }
  }

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;
    showInstallButton();
    setStatus("Ready to install");
    if (installHelp) installHelp.textContent = "Select Install app. Your browser will show its own confirmation before adding the studio to your device.";
  });

  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    if (installButton) installButton.hidden = true;
    setStatus("Installed on this device");
    if (installHelp) installHelp.textContent = "Infinity Motion Studio has been installed. Your projects remain stored locally on this device in this version.";
  });

  installButton?.addEventListener("click", async () => {
    if (!installPrompt) {
      setStatus("Use your browser's Add to Home Screen or Install option");
      return;
    }
    installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice?.outcome === "accepted") setStatus("Installation accepted");
    else setStatus("Installation cancelled");
    installPrompt = null;
    installButton.hidden = true;
  });

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./service-worker.js", { scope: "./" })
        .then(() => setStatus(isStandalone() ? "Installed · offline support ready" : installStatus?.textContent || "Offline support ready"))
        .catch(() => {
          if (!isStandalone()) setStatus("Installable app · offline setup unavailable");
        });
    });
  }
})();