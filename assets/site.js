/* Shared site logic. You shouldn't need to edit this — change content.js instead. */
(function () {
  document.documentElement.classList.add("js");
  const page = document.body.dataset.page;
  if (SITE.accent && /^#[0-9a-f]{3,8}$/i.test(SITE.accent)) document.documentElement.style.setProperty("--accent", SITE.accent);
  // Galleries with no photos yet stay hidden from visitors.
  for (let i = PROJECTS.length - 1; i >= 0; i--) if (!PROJECTS[i].photos || !PROJECTS[i].photos.length) PROJECTS.splice(i, 1);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const $ = (sel) => document.querySelector(sel);
  const pad = (n) => String(n).padStart(2, "0");
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const galleryUrl = (p) => `gallery.html?p=${encodeURIComponent(p.slug)}`;
  const coverOf = (p) => p.cover || (p.photos[0] && p.photos[0].file) || "";
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const imgReady = (img) => new Promise((res) => {
    if (!img || (img.complete && img.naturalWidth)) return res();
    img.addEventListener("load", res, { once: true });
    img.addEventListener("error", res, { once: true });
  });

  /* ---------- Smooth scrolling (falls back to normal scrolling if unavailable) ---------- */
  let lenis = null;
  if (!reduceMotion && window.Lenis) {
    lenis = new Lenis({ lerp: 0.1, smoothWheel: true });
    const raf = (t) => { lenis.raf(t); requestAnimationFrame(raf); };
    requestAnimationFrame(raf);
  }
  const lockScroll = (on) => {
    if (lenis) on ? lenis.stop() : lenis.start();
    document.documentElement.classList.toggle("locked", on);
  };

  /* ---------- Header & footer ---------- */
  const links = [["index.html", "Index", "home"], ["projects.html", "Projects", "projects"], ["contact.html", "Contact", "contact"]];
  const header = document.createElement("header");
  header.className = "site-header";
  header.innerHTML = `
    <a class="wordmark" href="index.html">${esc(SITE.name)}<span>.</span></a>
    <span class="hd-progress mono" id="hd-progress"></span>
    <div class="hd-right">
      <button class="menu-btn mono" aria-expanded="false">Menu</button>
      <nav class="nav mono">${links.map(([href, label, key], i) => {
        const on = key === page || (page === "gallery" && key === "projects");
        return `<a href="${href}" class="${on ? "active" : ""}"><i>${pad(i + 1)}</i>${label}</a>`;
      }).join("")}</nav>
    </div>`;
  document.body.prepend(header);

  const menuBtn = header.querySelector(".menu-btn");
  menuBtn.addEventListener("click", () => {
    const open = document.body.classList.toggle("menu-open");
    menuBtn.textContent = open ? "Close" : "Menu";
    menuBtn.setAttribute("aria-expanded", open);
    lockScroll(open);
  });

  const footer = document.createElement("footer");
  footer.className = "site-footer mono";
  footer.innerHTML = `
    <span>&copy; ${new Date().getFullYear()} ${esc(SITE.name)} — All images copyright</span>
    <span>${SITE.instagram ? `<a href="https://instagram.com/${esc(SITE.instagram)}" target="_blank" rel="noopener">Instagram</a> &nbsp;/&nbsp; ` : ""}<a href="contact.html">Contact</a></span>`;
  document.body.append(footer);
  document.title = document.title.replace("{name}", SITE.name);

  if (SITE.protectImages) {
    document.addEventListener("contextmenu", (e) => { if (e.target.tagName === "IMG") e.preventDefault(); });
  }

  /* ======================================================================
     HOME
     ====================================================================== */
  if (page === "home") {
    // Home sections appear in the order set in content.js (homeSections); any left out are hidden.
    const order = Array.isArray(SITE.homeSections) ? SITE.homeSections : ["banner", "slideshow", "index", "about"];
    const main = $("main");
    main.querySelectorAll("[data-section]").forEach((sec) => { if (!order.includes(sec.dataset.section)) sec.remove(); });
    order.forEach((name) => { const sec = main.querySelector(`[data-section="${name}"]`); if (sec) main.append(sec); });

    $("#name").textContent = SITE.name;
    if ($("#tagline")) { $("#tagline").textContent = SITE.tagline; $("#location").textContent = SITE.location; }
    if ($("#intro")) $("#intro").textContent = SITE.intro;
    const awards = SITE.awards || [];
    if (!$("#awards")) { /* About section hidden */ }
    else if (awards.length) {
      $("#awards").innerHTML = awards.map((w) => {
        const name = w.link ? `<a href="${esc(w.link)}" target="_blank" rel="noopener">${esc(w.name)} <svg class="arrow" viewBox="0 0 10 10" aria-hidden="true"><path d="M2.5 7.5 7.5 2.5M3.5 2.5h4v4" fill="none" stroke="currentColor" stroke-width="1.2"/></svg></a>` : esc(w.name);
        return `<li><span class="aw-name">${name}</span><span class="aw-result mono">${esc(w.result || "")}</span></li>`;
      }).join("");
    } else $("#awards-block").remove();
    if ($("#banner")) setupBanner();
    if ($("#reel-frame")) setupReel();
    if ($("#index")) renderIndex($("#index"));
  }

  // Full-width panorama across the top of the home page (set in content.js → banner)
  function setupBanner() {
    const el = $("#banner"), b = SITE.banner;
    if (!b || !b.file) return el.closest("section").remove();
    const p = PROJECTS.find((x) => x.slug === b.project);
    el.innerHTML = `
      <div class="b-frame"><img src="${esc(b.file)}" alt="${esc(p ? p.title : SITE.name)}" fetchpriority="high" decoding="async"></div>
      ${p ? `<div class="b-bar mono"><span><span class="accent">Series</span> &nbsp; ${esc(p.title)}</span><span class="b-cta">View the series →</span></div>` : ""}`;
    if (p) el.href = galleryUrl(p);
  }

  function setupReel() {
    const slides = SITE.homeImages && SITE.homeImages.length
      ? SITE.homeImages.map((file) => ({ file, project: PROJECTS.find((p) => p.photos.some((ph) => ph.file === file)) }))
      : PROJECTS.map((p) => ({ file: coverOf(p), project: p }));
    const frame = $("#reel-frame");
    const bar = $("#reel-progress");
    frame.insertAdjacentHTML("afterbegin", slides.map((s, i) =>
      `<img src="${esc(s.file)}" alt="${esc(s.project ? s.project.title : "")}" ${i ? "" : 'fetchpriority="high"'} decoding="async">`).join(""));
    const imgs = frame.querySelectorAll("img");
    const DURATION = 6000;
    let cur = -1, timer;
    const show = (n) => {
      const next = (n + slides.length) % slides.length;
      clearTimeout(timer);
      // Only switch once the next photo is ready, so it never pops in half-loaded
      imgReady(imgs[next]).then(() => {
        if (cur >= 0) imgs[cur].classList.remove("on");
        cur = next;
        imgs[cur].classList.add("on");
        const s = slides[cur];
        $("#reel-count").textContent = `Fr. ${pad(cur + 1)} / ${pad(slides.length)}`;
        $("#reel-title").textContent = s.project ? s.project.title : "";
        bar.classList.remove("run"); bar.style.transitionDuration = "0ms"; void bar.offsetWidth;
        if (slides.length > 1) {
          bar.style.transitionDuration = DURATION + "ms"; bar.classList.add("run");
          timer = setTimeout(() => show(cur + 1), DURATION);
        }
      });
    };
    frame.addEventListener("click", () => { const p = slides[cur] && slides[cur].project; if (p) go(galleryUrl(p)); });
    $("#reel-next").addEventListener("click", () => show(cur + 1));
    show(0);
  }

  function renderIndex(list) {
    list.innerHTML = PROJECTS.map((p, i) => `
      <li><a href="${galleryUrl(p)}" data-cover="${esc(coverOf(p))}">
        <span class="num mono">(${pad(i + 1)})</span>
        <span class="t display">${esc(p.title)}</span>
        <span class="meta mono muted">${p.year ? esc(p.year) + "<br>" : ""}${pad(p.photos.length)} frames</span>
        <img class="thumb" src="${esc(coverOf(p))}" alt="" loading="lazy">
      </a></li>`).join("");
    if (!finePointer) return;

    // Floating cover preview that follows the mouse over the project list
    const prev = document.createElement("div");
    prev.className = "cursor-preview";
    prev.innerHTML = "<div class='cp-in'><img alt=''></div>";
    document.body.append(prev);
    const pimg = prev.querySelector("img");
    PROJECTS.forEach((p) => { new Image().src = coverOf(p); }); // preload so hover is instant
    let x = 0, y = 0, tx = 0, ty = 0, raf = null;
    const loop = () => {
      x += (tx - x) * 0.14; y += (ty - y) * 0.14;
      prev.style.transform = `translate3d(${x + 36}px, ${y - prev.offsetHeight / 2}px, 0)`;
      raf = requestAnimationFrame(loop);
    };
    list.addEventListener("mousemove", (e) => { tx = e.clientX; ty = e.clientY; });
    list.querySelectorAll("a").forEach((a) => {
      a.addEventListener("mouseenter", (e) => {
        pimg.src = a.dataset.cover;
        if (!prev.classList.contains("show")) { x = tx = e.clientX; y = ty = e.clientY; }
        prev.classList.add("show");
        if (!raf) loop();
      });
    });
    list.addEventListener("mouseleave", () => {
      prev.classList.remove("show");
      setTimeout(() => { if (!prev.classList.contains("show")) { cancelAnimationFrame(raf); raf = null; } }, 600);
    });
  }

  /* ======================================================================
     PROJECTS
     ====================================================================== */
  if (page === "projects") {
    $("#count").textContent = `${pad(PROJECTS.length)} projects`;
    $("#cards").innerHTML = PROJECTS.map((p, i) => {
      // On hover, the card crossfades from the cover to the project's second photo
      const alt = (p.photos.find((ph, k) => k > 0 && ph.file !== coverOf(p)) || {}).file;
      return `
      <a class="card" href="${galleryUrl(p)}">
        <div class="img reveal-img">
          <img src="${esc(coverOf(p))}" alt="${esc(p.title)}" decoding="async">
          ${alt ? `<img class="alt" data-src="${esc(alt)}" alt="" decoding="async">` : ""}
        </div>
        <div class="info">
          <span class="mono accent">(${pad(i + 1)})</span>
          <h2 class="display">${esc(p.title)}</h2>
          <span class="mono muted">${pad(p.photos.length)} fr.</span>
        </div>
      </a>`;
    }).join("");
  }

  /* ======================================================================
     GALLERY
     ====================================================================== */
  if (page === "gallery") {
    const slug = new URLSearchParams(location.search).get("p");
    const i = Math.max(0, PROJECTS.findIndex((p) => p.slug === slug));
    const project = PROJECTS[i];
    const next = PROJECTS[(i + 1) % PROJECTS.length];
    const total = project.photos.length;
    document.title = `${project.title} — ${SITE.name}`;
    $("#g-num").textContent = `Project ${pad(i + 1)} / ${pad(PROJECTS.length)}`;
    $("#g-title").textContent = project.title;
    $("#g-year").textContent = `${project.year || ""}${project.year ? " — " : ""}${pad(total)} frames`;
    $("#g-desc").textContent = project.description || "";

    const wrap = $("#g-photos");
    if (project.layout === "grid") wrap.classList.add("grid");
    const SIZES = ["large", "medium", "small", "wide"];
    wrap.innerHTML = project.photos.map((ph, n) => `
      <figure class="photo" data-i="${n}"${SIZES.includes(ph.size) ? ` data-size="${ph.size}"` : ""}>
        <div class="frame reveal-img">
          <img ${n < 2 ? "src" : "data-src"}="${esc(ph.file)}" alt="${esc(ph.caption || project.title + " " + (n + 1))}" ${n < 2 ? 'fetchpriority="high"' : ""} decoding="async">
        </div>
        <figcaption class="cap mono"><span class="accent">${pad(n + 1)}</span><span class="muted">${esc(ph.caption || "")}</span></figcaption>
      </figure>`).join("");
    const figures = [...wrap.querySelectorAll(".photo")];
    figures.forEach((f) => imgReady(f.querySelector("img")).then(() => f.querySelector(".frame").classList.add("loaded")));

    // Which photo is in view → shown in the header ("Landscapes 03 / 06")
    const progress = $("#hd-progress");
    const updateProgress = () => {
      const mid = window.innerHeight / 2;
      let best = 0, bestDist = Infinity;
      figures.forEach((f, n) => {
        const r = f.getBoundingClientRect();
        const d = Math.abs(r.top + r.height / 2 - mid);
        if (d < bestDist) { bestDist = d; best = n; }
      });
      progress.innerHTML = wrap.getBoundingClientRect().top < mid
        ? `${esc(project.title)} &nbsp;<b>${pad(best + 1)}</b> / ${pad(total)}`
        : esc(project.title);
    };
    let ticking = false;
    window.addEventListener("scroll", () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => { updateProgress(); ticking = false; });
    }, { passive: true });
    updateProgress();

    if (PROJECTS.length > 1) {
      $("#next").href = galleryUrl(next);
      $("#next-title").textContent = next.title;
      $("#next-num").textContent = `(${pad(((i + 1) % PROJECTS.length) + 1)})`;
      $("#next-img").innerHTML = `<img data-src="${esc(coverOf(next))}" alt="${esc(next.title)}" decoding="async">`;
    } else $("#next").remove();

    const lightbox = setupLightbox(project);
    wrap.addEventListener("click", (e) => { const f = e.target.closest(".photo"); if (f) lightbox.open(+f.dataset.i); });
    const m = location.hash.match(/^#photo-(\d+)$/);
    if (m) lightbox.open(Math.min(total, +m[1]) - 1);
  }

  function setupLightbox(project) {
    const photos = project.photos;
    const lb = document.createElement("div");
    lb.className = "lightbox";
    lb.setAttribute("role", "dialog");
    lb.setAttribute("aria-label", project.title);
    lb.innerHTML = `
      <div class="lb-load"></div>
      <div class="lb-top mono"><span class="lb-count"></span><button class="lb-close">Close ✕</button></div>
      <div class="lb-stage"><img alt=""></div>
      <button class="lb-prev" aria-label="Previous photo"></button>
      <button class="lb-next" aria-label="Next photo"></button>
      <div class="lb-bottom mono"><span class="lb-caption"></span><span class="lb-nav"><button class="lb-p">← Prev</button><button class="lb-n">Next →</button></span></div>`;
    document.body.append(lb);
    const img = lb.querySelector(".lb-stage img");
    const mod = (n) => (n + photos.length) % photos.length;
    let cur = 0, token = 0, idleTimer = null, isOpen = false;

    const show = (n) => {
      cur = mod(n);
      const my = ++token;
      const ph = photos[cur];
      img.classList.remove("ready");
      lb.classList.add("loading");
      lb.querySelector(".lb-caption").textContent = `${project.title}${ph.caption ? " — " + ph.caption : ""}`;
      lb.querySelector(".lb-count").textContent = `Fr. ${pad(cur + 1)} / ${pad(photos.length)}`;
      const pre = new Image();
      pre.src = ph.file;
      const decoded = pre.decode ? pre.decode().catch(() => {}) : imgReady(pre);
      // Let the old photo fade out, and only show the new one once it's fully decoded
      Promise.all([decoded, wait(isOpen ? 220 : 0)]).then(() => {
        if (my !== token) return;
        img.src = ph.file;
        img.alt = ph.caption || project.title;
        lb.classList.remove("loading");
        requestAnimationFrame(() => img.classList.add("ready"));
      });
      [cur + 1, cur - 1].forEach((k) => { new Image().src = photos[mod(k)].file; }); // preload neighbours
      try { history.replaceState(null, "", `#photo-${cur + 1}`); } catch (e) {}
    };
    // After a moment without moving the mouse, the controls fade so only the photo remains
    const poke = () => {
      if (!finePointer) return;
      lb.classList.remove("idle");
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => { if (isOpen) lb.classList.add("idle"); }, 2200);
    };
    const open = (n) => { show(n); isOpen = true; lb.classList.add("open"); lockScroll(true); poke(); };
    const close = () => {
      isOpen = false;
      lb.classList.remove("open", "idle");
      lockScroll(false);
      try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
    };
    lb.addEventListener("mousemove", poke);
    lb.querySelector(".lb-close").onclick = close;
    lb.querySelectorAll(".lb-prev, .lb-p").forEach((b) => (b.onclick = () => { show(cur - 1); poke(); }));
    lb.querySelectorAll(".lb-next, .lb-n").forEach((b) => (b.onclick = () => { show(cur + 1); poke(); }));
    img.onclick = close;
    document.addEventListener("keydown", (e) => {
      if (!isOpen) return;
      if (e.key === "Escape") close();
      if (e.key === "ArrowLeft") { show(cur - 1); poke(); }
      if (e.key === "ArrowRight") { show(cur + 1); poke(); }
    });
    let x0 = null;
    lb.addEventListener("touchstart", (e) => (x0 = e.touches[0].clientX), { passive: true });
    lb.addEventListener("touchend", (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 50) show(cur + (dx < 0 ? 1 : -1));
      x0 = null;
    });
    return { open };
  }

  /* ======================================================================
     CONTACT
     ====================================================================== */
  if (page === "contact") {
    $("#c-location").textContent = SITE.location;
    if (SITE.instagram) {
      const ig = $("#c-instagram");
      ig.textContent = "@" + SITE.instagram;
      ig.href = `https://instagram.com/${SITE.instagram}`;
    } else $("#c-instagram-row").remove();

    // Messages are sent through Web3Forms (https://web3forms.com), which emails them to you
    const form = $("#contact-form");
    const note = $("#form-note");
    const button = form.querySelector("button[type=submit]");
    const key = (SITE.web3formsKey || "").trim();
    const keySet = key && !key.startsWith("PASTE");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!keySet) {
        note.textContent = "The contact form isn't set up yet. Please try again later.";
        return;
      }
      const data = new FormData(form);
      data.append("access_key", key);
      data.append("subject", `New message from ${data.get("name")} via your website`);
      data.append("from_name", `${SITE.name} — website`);
      button.disabled = true;
      note.textContent = "Sending…";
      try {
        const r = await fetch("https://api.web3forms.com/submit", { method: "POST", headers: { Accept: "application/json" }, body: data });
        const res = await r.json().catch(() => ({}));
        if (!r.ok || !res.success) throw new Error(res.message || "failed");
        form.reset();
        note.textContent = "Thank you — your message has been sent.";
      } catch (err) {
        note.textContent = "Sorry, your message didn't send. Please check your connection and try again.";
      } finally {
        button.disabled = false;
      }
    });
  }

  /* ======================================================================
     LOADING & REVEALS
     ====================================================================== */

  // Preload every photo on the page straight away, top to bottom, so they're
  // already there when you scroll to them. A few load at once so the first
  // photos on the page arrive first.
  function loadQueue(urls, parallel) {
    let i = 0;
    const next = () => {
      if (i >= urls.length) return Promise.resolve();
      const item = urls[i++];
      return new Promise((res) => {
        const img = item instanceof HTMLImageElement ? item : new Image();
        img.addEventListener("load", res, { once: true });
        img.addEventListener("error", res, { once: true });
        if (item instanceof HTMLImageElement) { img.src = img.dataset.src; img.removeAttribute("data-src"); }
        else img.src = item;
        if (img.complete) res();
      }).then(next);
    };
    return Promise.all(Array.from({ length: parallel }, next));
  }
  const pagePhotos = [...document.querySelectorAll("img[data-src]")];
  const pageLoaded = loadQueue(pagePhotos, 4);

  // Then, quietly, fetch the photos of every gallery so opening one is instant.
  // (Skipped when the visitor has asked their phone to save data.)
  const saveData = navigator.connection && navigator.connection.saveData;
  if (!saveData) {
    const seen = new Set([...document.images].map((im) => im.getAttribute("src")).filter(Boolean));
    const rest = [];
    PROJECTS.forEach((p) => p.photos.forEach((ph) => { if (!seen.has(ph.file)) { seen.add(ph.file); rest.push(ph.file); } }));
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 300));
    Promise.all([pageLoaded, new Promise((r) => addEventListener("load", r, { once: true }))])
      .then(() => idle(() => loadQueue(rest, 2)));
  }

  // Text fades up as it scrolls into view. Photos simply appear: they're already loaded.
  document.querySelectorAll(".reveal-img").forEach((el) => el.classList.add("in"));
  const io = new IntersectionObserver((entries) => {
    let batch = 0;
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      io.unobserve(en.target);
      const delay = Math.min(batch++, 4) * 90;
      setTimeout(() => en.target.classList.add("in"), delay);
    });
  }, { rootMargin: "0px 0px -8% 0px" });
  document.querySelectorAll(".reveal").forEach((el) => io.observe(el));

  /* ---------- Titles always fit their space ----------
     Long gallery names wrap onto more lines; if a single word is still wider
     than its space, that title's text is scaled down until it fits. */
  const fitSel = ".page-head h1, .index .t, .card h2, #next-title";
  function fitTitles() {
    document.querySelectorAll(fitSel).forEach((el) => {
      el.style.fontSize = "";
      let size = parseFloat(getComputedStyle(el).fontSize);
      const range = document.createRange();
      for (let i = 0; i < 40; i++) {
        range.selectNodeContents(el);
        const text = range.getBoundingClientRect(), box = el.getBoundingClientRect();
        if (text.right <= box.right + 0.5 && text.left >= box.left - 0.5) break;
        size *= 0.95;
        el.style.fontSize = size + "px";
      }
    });
  }
  fitTitles();
  if (document.fonts) document.fonts.ready.then(fitTitles);
  let fitTimer, lastW = innerWidth;
  addEventListener("resize", () => {
    if (innerWidth === lastW) return; // phones fire resize when the address bar hides; width is what matters
    lastW = innerWidth;
    clearTimeout(fitTimer); fitTimer = setTimeout(fitTitles, 120);
  });

  // Titles slide up once fonts are ready (never waits more than half a second)
  Promise.race([document.fonts ? document.fonts.ready : null, wait(500)])
    .then(() => document.body.classList.add("entered"));

  /* ---------- Page changes: a quick fade out, the next page fades in ---------- */
  function go(href) {
    if (reduceMotion) { location.href = href; return; }
    document.body.classList.add("leaving");
    setTimeout(() => { location.href = href; }, 280);
  }
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[href]");
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.target === "_blank" || a.hasAttribute("download")) return;
    const url = new URL(a.href, location.href);
    if (url.protocol !== location.protocol || url.host !== location.host) return;
    if (url.pathname === location.pathname && url.search === location.search) return; // same page / anchors
    e.preventDefault();
    if (document.body.classList.contains("menu-open")) menuBtn.click();
    go(url.href);
  });
  // Coming back with the browser's Back button: make sure the page is visible again
  window.addEventListener("pageshow", (e) => { if (e.persisted) document.body.classList.remove("leaving"); });
})();
