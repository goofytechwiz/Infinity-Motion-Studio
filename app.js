(() => {
  const $ = (id) => document.getElementById(id);
  const entrance = $("entrance");
  const workspace = $("workspace");
  const toast = $("toast");
  let toastTimer;
  const showToast = (message) => {
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
  };

  $("enterButton").addEventListener("click", () => {
    entrance.classList.add("hidden");
    workspace.classList.remove("hidden");
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  const returnHome = () => {
    workspace.classList.add("hidden");
    entrance.classList.remove("hidden");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  $("backButton").addEventListener("click", returnHome);
  $("brandHome").addEventListener("click", (event) => {
    event.preventDefault();
    returnHome();
  });

  const storageKey = "infinity-motion-studio-projects-v1";
  const loadProjects = () => {
    try { return JSON.parse(localStorage.getItem(storageKey) || "[]"); }
    catch { return []; }
  };
  const renderProjects = () => {
    const list = $("projectList");
    const projects = loadProjects();
    if (!projects.length) {
      list.innerHTML = '<div class="empty-project"><span>✧</span><p>Your creative journey begins with a project.</p></div>';
      return;
    }
    list.replaceChildren();
    projects.forEach((project) => {
      const card = document.createElement("article");
      card.className = "project-item";
      const name = document.createElement("strong");
      name.textContent = project.name;
      const meta = document.createElement("small");
      meta.textContent = "Created " + new Date(project.createdAt).toLocaleDateString();
      card.append(name, meta);
      list.append(card);
    });
  };
  $("newProject").addEventListener("click", () => {
    const name = window.prompt("What would you like to call your project?");
    if (name === null) return;
    const cleanName = name.trim();
    if (!cleanName) {
      showToast("Give your project a name to begin.");
      return;
    }
    const projects = loadProjects();
    projects.unshift({ name: cleanName.slice(0, 80), createdAt: new Date().toISOString() });
    try {
      localStorage.setItem(storageKey, JSON.stringify(projects));
      renderProjects();
      showToast("Your project has been created on this device.");
    } catch {
      showToast("This browser could not save the project.");
    }
  });
  renderProjects();

  $("motionToggle").addEventListener("click", (event) => {
    const enabled = document.body.classList.toggle("reduce-motion");
    event.currentTarget.setAttribute("aria-pressed", String(enabled));
    event.currentTarget.innerHTML = enabled ? "✧ <span>Effects off</span>" : "✦ <span>Effects</span>";
  });

  // Lightweight ambient starfield; automatically stays still for reduced-motion users.
  const canvas = $("starfield");
  const ctx = canvas.getContext("2d");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let stars = [];
  let width = 0, height = 0, frame = 0;
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth; height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.min(110, Math.floor(width * height / 10500));
    stars = Array.from({ length: count }, () => ({
      x: Math.random() * width, y: Math.random() * height,
      r: Math.random() * 1.35 + .25, a: Math.random() * .55 + .15,
      speed: Math.random() * .006 + .002, phase: Math.random() * 6.28
    }));
    draw();
  }
  function draw() {
    ctx.clearRect(0, 0, width, height);
    stars.forEach((s) => {
      const pulse = reduced || document.body.classList.contains("reduce-motion") ? 1 : .72 + Math.sin(frame * s.speed + s.phase) * .28;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(173,215,255," + (s.a * pulse) + ")";
      ctx.shadowBlur = s.r > 1 ? 8 : 0;
      ctx.shadowColor = "#73cfff";
      ctx.fill();
    });
    ctx.shadowBlur = 0;
    if (!reduced && !document.body.classList.contains("reduce-motion")) {
      frame++;
      requestAnimationFrame(draw);
    }
  }
  window.addEventListener("resize", resize, { passive: true });
  resize();
})();