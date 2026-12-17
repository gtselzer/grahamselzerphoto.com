/* Site editor for grahamselzerphoto.com — runs entirely in the browser.
   It reads and writes the site's files in the GitHub repository through
   GitHub's API. Your GitHub access key is stored in the repository only in
   encrypted form (edit/key.json); your password unlocks it in this browser
   tab and it is never saved anywhere else. */
(function () {
  "use strict";

  const REPO = { owner: "gtselzer", name: "grahamselzerphoto.com", branch: "main" };
  const API = "https://api.github.com";
  const KEY_PATH = "edit/key.json";
  const PAGES = ["index.html", "projects.html", "gallery.html", "contact.html"];
  const DEFAULT_ACCENT = "#ff4b2b";
  const SECTIONS = {
    banner: { title: "Banner", hint: "The wide photo across the top" },
    slideshow: { title: "Slideshow", hint: "Rotating photos, with your tagline and location" },
    index: { title: "Index", hint: "The big list of gallery names" },
    about: { title: "About", hint: "Your About text and awards" },
  };
  const LONG_EDGE = 2400;

  const app = document.getElementById("app");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pad = (n) => String(n).padStart(2, "0");
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];

  /* ======================================================================
     Small helpers: storage, toast, busy overlay
     ====================================================================== */
  const ss = {
    get(k) { try { return sessionStorage.getItem("ed-" + k); } catch (e) { return null; } },
    set(k, v) { try { sessionStorage.setItem("ed-" + k, v); } catch (e) {} },
  };
  let toastTimer;
  function toast(msg, { undo: withUndo = false, error = false, ms = 3400 } = {}) {
    const t = $("#toast");
    $("#toast-msg").textContent = msg;
    $("#toast-undo").hidden = !withUndo;
    t.classList.toggle("err", error);
    t.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("on"), error ? 8000 : ms);
  }
  $("#toast-undo").onclick = () => { undo(); $("#toast").classList.remove("on"); };
  function busy(msg) {
    let el = $(".busy");
    if (!msg) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("div"); el.className = "busy"; document.body.append(el); }
    el.innerHTML = `<p class="mono">${esc(msg)}</p>`;
  }

  /* ======================================================================
     Encryption of the GitHub key (PBKDF2 + AES-GCM, built into the browser)
     ====================================================================== */
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = (buf) => { const b = new Uint8Array(buf); let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const b64text = (t) => b64(enc.encode(t));
  async function deriveKey(password, salt, iterations) {
    const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  async function encryptToken(token, password) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const iterations = 600000;
    const key = await deriveKey(password, salt, iterations);
    const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(token));
    return { v: 1, kdf: "PBKDF2-SHA256", iterations, salt: b64(salt), iv: b64(iv), data: b64(data) };
  }
  async function decryptToken(box, password) {
    const key = await deriveKey(password, unb64(box.salt), box.iterations);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(box.iv) }, key, unb64(box.data));
    return dec.decode(plain);
  }

  /* ======================================================================
     GitHub API
     ====================================================================== */
  let TOKEN = null; // only ever kept in memory
  const repoPath = `/repos/${REPO.owner}/${REPO.name}`;
  async function gh(path, { method = "GET", body, raw = false, auth = true } = {}) {
    const headers = { Accept: raw ? "application/vnd.github.raw" : "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
    if (auth && TOKEN) headers.Authorization = `Bearer ${TOKEN}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    let r;
    try { r = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store" }); }
    catch (e) { throw Object.assign(new Error("Couldn't reach GitHub. Check your internet connection."), { status: 0 }); }
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      const err = new Error(j.message || `GitHub said ${r.status}`);
      err.status = r.status;
      throw err;
    }
    if (r.status === 204) return null;
    return raw ? r.text() : r.json();
  }
  const getFile = (path, ref) => gh(`${repoPath}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(ref || REPO.branch)}`, { raw: true });

  async function readKeyFile() {
    try {
      const j = await gh(`${repoPath}/contents/${KEY_PATH}?ref=${REPO.branch}`, { auth: !!TOKEN });
      return { box: JSON.parse(dec.decode(unb64(j.content.replace(/\s/g, "")))), sha: j.sha };
    } catch (e) {
      if (e.status === 404) return null;
      throw e;
    }
  }
  async function checkToken() {
    const r = await gh(repoPath);
    if (!r.permissions || !r.permissions.push) throw new Error("That key can read the repository but can't change it. Give it “Contents: Read and write” access.");
    return r;
  }
  async function writeKeyFile(box, sha, message) {
    const res = await gh(`${repoPath}/contents/${KEY_PATH}`, {
      method: "PUT",
      body: { message, content: b64text(JSON.stringify(box, null, 2) + "\n"), branch: REPO.branch, ...(sha ? { sha } : {}) },
    });
    // If this was the only change since we loaded, carry on from the new commit.
    if (base && res.commit && res.commit.parents && res.commit.parents[0] && res.commit.parents[0].sha === base.head) {
      base.head = res.commit.sha; base.tree = res.commit.tree.sha;
    }
    return res;
  }

  /* ======================================================================
     Reading content.js without running it (a tiny parser for its object literals)
     ====================================================================== */
  function parseLiteralAt(src, start) {
    let i = start;
    const fail = (m) => { throw new Error(`content.js: ${m} (character ${i})`); };
    const skip = () => {
      for (;;) {
        while (i < src.length && /\s/.test(src[i])) i++;
        if (src.startsWith("//", i)) { while (i < src.length && src[i] !== "\n") i++; continue; }
        if (src.startsWith("/*", i)) { const e = src.indexOf("*/", i + 2); i = e < 0 ? src.length : e + 2; continue; }
        return;
      }
    };
    const str = () => {
      const q = src[i++]; let out = "";
      while (i < src.length && src[i] !== q) {
        let c = src[i++];
        if (c === "\\") {
          c = src[i++];
          const map = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", v: "\v", 0: "\0" };
          if (c in map) out += map[c];
          else if (c === "u") {
            if (src[i] === "{") { const e = src.indexOf("}", i); out += String.fromCodePoint(parseInt(src.slice(i + 1, e), 16)); i = e + 1; }
            else { out += String.fromCharCode(parseInt(src.substr(i, 4), 16)); i += 4; }
          } else if (c === "x") { out += String.fromCharCode(parseInt(src.substr(i, 2), 16)); i += 2; }
          else if (c === "\n") { /* line continuation */ }
          else out += c;
        } else out += c;
      }
      if (src[i] !== q) fail("unfinished text");
      i++;
      return out;
    };
    const value = () => {
      skip();
      const c = src[i];
      if (c === "{") {
        i++; const o = {};
        for (;;) {
          skip();
          if (src[i] === "}") { i++; return o; }
          let k;
          if (src[i] === '"' || src[i] === "'") k = str();
          else { const m = /[A-Za-z_$][\w$]*/y; m.lastIndex = i; const r = m.exec(src); if (!r) fail("expected a name"); k = r[0]; i = m.lastIndex; }
          skip(); if (src[i] !== ":") fail("expected :"); i++;
          o[k] = value(); skip();
          if (src[i] === ",") { i++; continue; }
          if (src[i] === "}") { i++; return o; }
          fail("expected , or }");
        }
      }
      if (c === "[") {
        i++; const a = [];
        for (;;) {
          skip();
          if (src[i] === "]") { i++; return a; }
          a.push(value()); skip();
          if (src[i] === ",") { i++; continue; }
          if (src[i] === "]") { i++; return a; }
          fail("expected , or ]");
        }
      }
      if (c === '"' || c === "'" || c === "`") return str();
      const m = /-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|true|false|null|undefined/y;
      m.lastIndex = i; const r = m.exec(src);
      if (!r) fail("unexpected text");
      i = m.lastIndex;
      return r[0] === "true" ? true : r[0] === "false" ? false : r[0] === "null" || r[0] === "undefined" ? null : Number(r[0]);
    };
    return value();
  }
  function parseContent(src) {
    const find = (name) => {
      const m = new RegExp(`(?:const|let|var)\\s+${name}\\s*=`).exec(src);
      if (!m) throw new Error(`content.js has no ${name}`);
      return parseLiteralAt(src, m.index + m[0].length);
    };
    return { site: find("SITE"), projects: find("PROJECTS") };
  }

  /* ======================================================================
     Writing content.js
     ====================================================================== */
  const js = (v) => JSON.stringify(v);
  function renderContent(site, projects) {
    const known = ["name", "tagline", "intro", "location", "instagram", "homeSections", "awards", "banner", "homeImages", "accent", "protectImages", "web3formsKey"];
    const L = [];
    L.push(`/* =====================================================================
   SITE CONTENT
   =====================================================================
   This file is written by the site editor at grahamselzerphoto.com/edit.
   You can still edit it by hand; the editor reads whatever is here.

   Galleries ("PROJECTS") appear on the site in the order listed, and their
   photos in the order listed. Photo "size" is optional: in a one-at-a-time
   gallery it can be "large", "medium" or "small"; in a "grid" gallery,
   "wide" makes a photo span both columns.
   ===================================================================== */

const SITE = {`);
    L.push(`  name: ${js(site.name || "")},`);
    L.push(`  tagline: ${js(site.tagline || "")},`);
    L.push(`  intro:\n    ${js(site.intro || "")},`);
    L.push(`  location: ${js(site.location || "")},`);
    L.push(`  instagram: ${js(site.instagram || "")}, // without the @ — leave "" to hide`);
    L.push(``);
    L.push(`  // Home page sections, top to bottom. Sections left out are hidden.`);
    L.push(`  // Choices: "banner", "slideshow", "index", "about"`);
    L.push(`  homeSections: ${js(site.homeSections || ["banner", "slideshow", "index", "about"])},`);
    L.push(``);
    L.push(`  // Awards, shown under the About text. "link" is optional.`);
    L.push(`  awards: [`);
    (site.awards || []).forEach((a) => {
      L.push(`    { name: ${js(a.name || "")}, result: ${js(a.result || "")}${a.link ? `, link: ${js(a.link)}` : ""} },`);
    });
    L.push(`  ],`);
    L.push(``);
    L.push(`  // Wide banner across the top of the home page; "project" is the gallery it links to.`);
    L.push(site.banner && site.banner.file
      ? `  banner: {\n    file: ${js(site.banner.file)},\n    project: ${js(site.banner.project || "")},\n  },`
      : `  banner: null,`);
    L.push(``);
    L.push(`  // Photos that rotate in the home slideshow. Leave [] to use each gallery's cover.`);
    L.push(`  homeImages: [`);
    (site.homeImages || []).forEach((f) => L.push(`    ${js(f)},`));
    L.push(`  ],`);
    L.push(``);
    L.push(`  // Highlight colour for small details (numbers, links on hover, progress bars).`);
    L.push(`  accent: ${js(site.accent || DEFAULT_ACCENT)},`);
    L.push(``);
    L.push(`  // Turns off right-click "Save image" on photos. A deterrent, not real protection.`);
    L.push(`  protectImages: ${site.protectImages === false ? "false" : "true"},`);
    L.push(``);
    L.push(`  // Web3Forms access key for the contact form (made to be public).`);
    L.push(`  web3formsKey: ${js(site.web3formsKey || "")},`);
    Object.keys(site).filter((k) => !known.includes(k) && !k.startsWith("_")).forEach((k) => L.push(`  ${/^[A-Za-z_$][\w$]*$/.test(k) ? k : js(k)}: ${js(site[k])},`));
    L.push(`};`);
    L.push(``);
    L.push(`const PROJECTS = [`);
    projects.forEach((p) => {
      L.push(`  {`);
      L.push(`    slug: ${js(p.slug)},`);
      L.push(`    title: ${js(p.title)},`);
      L.push(`    year: ${js(p.year || "")},`);
      L.push(`    description: ${js(p.description || "")},`);
      L.push(`    layout: ${js(p.layout === "grid" ? "grid" : "stream")},`);
      L.push(`    cover: ${js(p.cover || "")},`);
      L.push(`    photos: [`);
      p.photos.forEach((ph) => L.push(`      { file: ${js(ph.file)}, caption: ${js(ph.caption || "")}${ph.size ? `, size: ${js(ph.size)}` : ""} },`));
      L.push(`    ],`);
      L.push(`  },`);
    });
    L.push(`];`);
    return L.join("\n") + "\n";
  }

  /* ======================================================================
     State
     ====================================================================== */
  let base = null;            // { head, tree } — the commit we loaded from
  let repoFiles = new Set();  // every file path in the repository
  let site = null, projects = null;
  let savedJSON = "";
  let originalRefs = new Set();
  const uploads = new Map();  // path -> { blob, url } for photos added this session
  const history = [];
  let tab = ss.get("tab") || "galleries";
  let sel = 0;
  let publishing = false;

  const snapshotJSON = () => JSON.stringify({ site, projects });
  const dirty = () => site && snapshotJSON() !== savedJSON;
  function push() { history.push(JSON.stringify({ site, projects, sel })); if (history.length > 200) history.shift(); }
  function change(fn, { rerender = true } = {}) { push(); fn(); tidy(); if (rerender) render(); else renderBar(); }
  function undo() {
    if (!history.length) return;
    const s = JSON.parse(history.pop());
    site = s.site; projects = s.projects; sel = Math.min(s.sel, Math.max(0, projects.length - 1));
    render(); toast("Undone");
  }
  function tidy() {
    projects.forEach((p) => { if (!p.photos.some((ph) => ph.file === p.cover)) p.cover = p.photos[0] ? p.photos[0].file : ""; });
    const all = allFiles();
    site.homeImages = (site.homeImages || []).filter((f) => all.has(f));
    if (site.banner && site.banner.file && !all.has(site.banner.file)) site.banner = null;
    if (site.banner && site.banner.project && !projects.some((p) => p.slug === site.banner.project)) site.banner.project = "";
  }
  const allFiles = () => new Set(projects.flatMap((p) => p.photos.map((ph) => ph.file)));
  function refsOf(s, ps) {
    const r = new Set(ps.flatMap((p) => p.photos.map((ph) => ph.file)));
    (s.homeImages || []).forEach((f) => r.add(f));
    if (s.banner && s.banner.file) r.add(s.banner.file);
    return r;
  }
  const src = (file) => (uploads.get(file) || {}).url || "/" + file.split("/").map(encodeURIComponent).join("/");
  const galleryOf = (file) => projects.find((p) => p.photos.some((ph) => ph.file === file));

  function normalise(raw) {
    const s = clone(raw.site || {});
    s.awards = Array.isArray(s.awards) ? s.awards.map((a) => ({ name: a.name || "", result: a.result || "", link: a.link || "" })) : [];
    s.homeImages = Array.isArray(s.homeImages) ? s.homeImages.slice() : [];
    s.homeSections = Array.isArray(s.homeSections) ? s.homeSections.filter((x) => SECTIONS[x]) : ["banner", "slideshow", "index", "about"];
    if (!s.accent) s.accent = DEFAULT_ACCENT;
    if (s.protectImages === undefined) s.protectImages = true;
    const ps = (raw.projects || []).map((p) => ({
      slug: p.slug, title: p.title || "", year: p.year || "", description: p.description || "",
      layout: p.layout === "grid" ? "grid" : "stream", cover: p.cover || "",
      photos: (p.photos || []).map((ph) => ({ file: ph.file, caption: ph.caption || "", ...(ph.size ? { size: ph.size } : {}) })),
    }));
    return { s, ps };
  }

  async function loadSite() {
    busy("Loading your site…");
    try {
      const ref = await gh(`${repoPath}/git/ref/heads/${REPO.branch}`);
      const head = ref.object.sha;
      const commit = await gh(`${repoPath}/git/commits/${head}`);
      const tree = await gh(`${repoPath}/git/trees/${commit.tree.sha}?recursive=1`);
      repoFiles = new Set(tree.tree.filter((t) => t.type === "blob").map((t) => t.path));
      const text = await getFile("content.js", head);
      const { s, ps } = normalise(parseContent(text));
      base = { head, tree: commit.tree.sha };
      site = s; projects = ps;
      tidy();
      savedJSON = snapshotJSON();
      originalRefs = refsOf(site, projects);
      history.length = 0;
      sel = Math.min(+ss.get("sel") || 0, Math.max(0, projects.length - 1));
    } finally { busy(); }
  }

  /* ======================================================================
     Photos: resizing in the browser, then publishing
     ====================================================================== */
  function slugify(t, fallback) {
    return (t || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || fallback;
  }
  function freePath(folder, stem) {
    const taken = (p) => repoFiles.has(p) || uploads.has(p) || allFiles().has(p);
    let p = `${folder}/${stem}.jpg`, n = 2;
    while (taken(p)) p = `${folder}/${stem}-${n++}.jpg`;
    return p;
  }
  async function prepareImage(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const w = img.naturalWidth, h = img.naturalHeight;
      const isJpeg = file.type === "image/jpeg" || /\.jpe?g$/i.test(file.name);
      if (isJpeg && Math.max(w, h) <= LONG_EDGE && file.size <= 2.5e6) return file; // already web-ready
      const k = Math.min(1, LONG_EDGE / Math.max(w, h));
      const c = document.createElement("canvas");
      c.width = Math.round(w * k); c.height = Math.round(h * k);
      const ctx = c.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise((res) => c.toBlob(res, "image/jpeg", 0.85));
      if (!blob) throw new Error("encode");
      return blob;
    } catch (e) {
      throw new Error(`${file.name} couldn't be opened here. Export it as a JPG and try again.`);
    } finally { URL.revokeObjectURL(url); }
  }
  async function addPhotos(files, p) {
    files = [...files].filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|heic|heif|avif)$/i.test(f.name));
    if (!files.length) return toast("Those aren't photo files.", { error: true });
    const bar = $(".progress"), fill = bar && bar.firstElementChild;
    if (bar) bar.classList.add("on");
    const added = [], failed = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      toast(`Preparing ${i + 1} of ${files.length}: ${f.name}`, { ms: 60000 });
      try {
        const blob = await prepareImage(f);
        const path = freePath(`photos/${p.slug}`, slugify(f.name.replace(/\.[^.]+$/, ""), "photo"));
        uploads.set(path, { blob, url: URL.createObjectURL(blob) });
        added.push({ file: path, caption: "" });
      } catch (e) { failed.push(e.message); }
      if (fill) fill.style.width = ((i + 1) / files.length) * 100 + "%";
    }
    if (added.length) change(() => p.photos.push(...added));
    else render();
    if (failed.length) toast(failed[0], { error: true });
    else toast(`Added ${added.length} photo${added.length > 1 ? "s" : ""}. Click Publish to put ${added.length > 1 ? "them" : "it"} online.`, { ms: 5000 });
  }

  async function publish() {
    if (publishing || !dirty()) return;
    const untitled = projects.find((p) => !p.title.trim());
    if (untitled) return toast("Every gallery needs a title before publishing.", { error: true });
    publishing = true; renderBar();
    try {
      busy("Publishing… 1 of 3: uploading photos");
      const nowRefs = refsOf(site, projects);
      const entries = [];
      for (const [path, u] of uploads) {
        if (!nowRefs.has(path) || repoFiles.has(path)) continue;
        const buf = await u.blob.arrayBuffer();
        const blob = await gh(`${repoPath}/git/blobs`, { method: "POST", body: { content: b64(buf), encoding: "base64" } });
        entries.push({ path, mode: "100644", type: "blob", sha: blob.sha });
      }
      busy("Publishing… 2 of 3: updating pages");
      entries.push({ path: "content.js", mode: "100644", type: "blob", content: renderContent(site, projects) });
      const v = Date.now().toString(36);
      for (const page of PAGES) {
        if (!repoFiles.has(page)) continue;
        const html = await getFile(page, base.head);
        const stamped = html
          .replace(/href="assets\/style\.css(\?v=[a-z0-9]+)?"/, `href="assets/style.css?v=${v}"`)
          .replace(/src="content\.js(\?v=[a-z0-9]+)?"/, `src="content.js?v=${v}"`)
          .replace(/src="assets\/site\.js(\?v=[a-z0-9]+)?"/, `src="assets/site.js?v=${v}"`);
        if (stamped !== html) entries.push({ path: page, mode: "100644", type: "blob", content: stamped });
      }
      const removed = [...originalRefs].filter((f) => !nowRefs.has(f) && f.startsWith("photos/") && repoFiles.has(f));
      removed.forEach((path) => entries.push({ path, mode: "100644", type: "blob", sha: null }));

      busy("Publishing… 3 of 3: saving");
      const tree = await gh(`${repoPath}/git/trees`, { method: "POST", body: { base_tree: base.tree, tree: entries } });
      const commit = await gh(`${repoPath}/git/commits`, { method: "POST", body: { message: "Update site from the editor", tree: tree.sha, parents: [base.head] } });
      try {
        await gh(`${repoPath}/git/refs/heads/${REPO.branch}`, { method: "PATCH", body: { sha: commit.sha, force: false } });
      } catch (e) {
        if (e.status === 422 || e.status === 409) {
          throw new Error("Your site was changed somewhere else since you opened the editor. Nothing was published. Copy any text you need, reload this page, and make your changes again.");
        }
        throw e;
      }
      base = { head: commit.sha, tree: tree.sha };
      entries.forEach((e) => { if (e.sha === null) repoFiles.delete(e.path); else repoFiles.add(e.path); });
      savedJSON = snapshotJSON();
      originalRefs = nowRefs;
      toast(`Published. Your site updates in about a minute${removed.length ? ` (${removed.length} removed photo${removed.length > 1 ? "s" : ""} deleted)` : ""}.`, { ms: 7000 });
    } catch (e) {
      toast(e.message, { error: true });
    } finally {
      busy(); publishing = false; render();
    }
  }

  /* ======================================================================
     Sign-in screens
     ====================================================================== */
  function showSetup() {
    app.innerHTML = `
      <div class="center"><div class="auth">
        <p class="mono muted">(Site editor — first-time setup)</p>
        <h1 class="display">Set up</h1>
        <p>The editor saves changes straight to your GitHub repository. It needs a GitHub access key once; you then choose a password that unlocks it on any device.</p>
        <ol>
          <li>Open <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">GitHub → new fine-grained token</a> (sign in if asked).</li>
          <li>Name it <code>Site editor</code>. Set <b>Expiration</b> to as long as GitHub allows.</li>
          <li>Under <b>Repository access</b>, choose <b>Only select repositories</b> → <code>${esc(REPO.name)}</code>.</li>
          <li>Under <b>Permissions → Repository permissions</b>, set <b>Contents</b> to <b>Read and write</b>.</li>
          <li>Click <b>Generate token</b>, copy it, and paste it below.</li>
        </ol>
        <form id="setup" autocomplete="off">
          <label class="f"><span>GitHub access key</span><input id="s-token" type="password" required placeholder="github_pat_…" autocomplete="off" spellcheck="false"></label>
          <label class="f"><span>Choose a password (at least 10 characters)</span><input id="s-pass" type="password" required minlength="10" autocomplete="new-password"></label>
          <label class="f"><span>Type it again</span><input id="s-pass2" type="password" required minlength="10" autocomplete="new-password"></label>
          <p class="hint">Use a long password you don't use anywhere else — it protects the key that can change your site. A short sentence works well.</p>
          <p class="err" id="s-err"></p>
          <button class="btn primary" type="submit">Save and open the editor</button>
        </form>
      </div></div>`;
    $("#setup").onsubmit = async (e) => {
      e.preventDefault();
      const token = $("#s-token").value.trim(), p1 = $("#s-pass").value, p2 = $("#s-pass2").value, err = $("#s-err");
      if (p1 !== p2) return (err.textContent = "The two passwords don't match.");
      if (p1.length < 10) return (err.textContent = "Use at least 10 characters.");
      err.textContent = "";
      busy("Checking the key…");
      try {
        TOKEN = token;
        await checkToken();
        if (await readKeyFile()) throw new Error("The editor is already set up. Reload this page and sign in with your password.");
        busy("Encrypting and saving…");
        await writeKeyFile(await encryptToken(token, p1), null, "Set up the site editor");
        busy();
        await start();
      } catch (ex) {
        TOKEN = null; busy();
        err.textContent = ex.status === 401 ? "GitHub didn't accept that key. Check you copied all of it." : ex.message;
      }
    };
  }

  function showLogin(box, msg = "") {
    app.innerHTML = `
      <div class="center"><div class="auth">
        <p class="mono muted">(Site editor)</p>
        <h1 class="display">Sign in</h1>
        <form id="login">
          <label class="f"><span>Password</span><input id="l-pass" type="password" required autocomplete="current-password" autofocus></label>
          <p class="err" id="l-err">${esc(msg)}</p>
          <button class="btn primary" type="submit">Open the editor</button>
        </form>
        <p class="hint" style="margin-top:26px">Forgot your password? Make a new GitHub key and delete <code>${esc(KEY_PATH)}</code> from your repository on github.com; this page will then offer setup again.</p>
      </div></div>`;
    $("#l-pass").focus();
    $("#login").onsubmit = async (e) => {
      e.preventDefault();
      const err = $("#l-err");
      busy("Unlocking…");
      try {
        let token;
        try { token = await decryptToken(box, $("#l-pass").value); }
        catch (x) { throw new Error("That password isn't right."); }
        TOKEN = token;
        await checkToken();
        busy();
        await start();
      } catch (ex) {
        TOKEN = null; busy();
        err.textContent = ex.status === 401 ? `Your password is right, but GitHub no longer accepts the key (it may have expired). Make a new key, delete ${KEY_PATH} from your repository on github.com, then reload this page to set up again.` : ex.message;
      }
    };
  }

  async function start() {
    try { await loadSite(); }
    catch (e) { app.innerHTML = `<div class="center"><div class="auth"><h1 class="display">Couldn't load</h1><p>${esc(e.message)}</p><button class="btn" id="retry">Try again</button></div></div>`; $("#retry").onclick = () => location.reload(); return; }
    render();
  }

  /* ======================================================================
     Main layout
     ====================================================================== */
  const TABS = [["galleries", "Galleries"], ["home", "Home page"], ["about", "About & awards"], ["contact", "Contact"], ["look", "Look"], ["account", "Account"]];
  function render() {
    const y = window.scrollY;
    app.innerHTML = `
      <header class="bar" id="bar"></header>
      <nav class="tabs">${TABS.map(([id, label]) => `<button data-tab="${id}" class="${tab === id ? "on" : ""}">${label}</button>`).join("")}</nav>
      <div class="page" id="page"></div>`;
    $$(".tabs button").forEach((b) => (b.onclick = () => { tab = b.dataset.tab; ss.set("tab", tab); render(); window.scrollTo(0, 0); }));
    const onTab = $(".tabs .on"); if (onTab) onTab.parentNode.scrollLeft = onTab.offsetLeft - 40;
    renderBar();
    ({ galleries: renderGalleries, home: renderHome, about: renderAbout, contact: renderContact, look: renderLook, account: renderAccount }[tab] || renderGalleries)($("#page"));
    ss.set("sel", sel);
    window.scrollTo(0, y);
  }

  function renderBar() {
    const bar = $("#bar"); if (!bar) return;
    const d = dirty();
    bar.innerHTML = `
      <span class="brand">${esc(site.name || "Site")}</span>
      <span class="status mono ${d ? "dirty" : "muted"}">${publishing ? "Publishing…" : d ? "● Unpublished changes" : "Everything is published"}</span>
      <button class="btn" id="b-undo" ${history.length ? "" : "disabled"} title="Undo (⌘Z)">Undo</button>
      <button class="btn" id="b-discard" ${d ? "" : "disabled"}>Discard</button>
      <a class="btn" href="/" target="_blank" rel="noopener">View site ↗</a>
      <button class="btn primary" id="b-pub" ${d && !publishing ? "" : "disabled"} title="Publish (⌘S)">Publish</button>`;
    $("#b-undo").onclick = undo;
    $("#b-pub").onclick = publish;
    $("#b-discard").onclick = () => {
      if (!confirm("Throw away all changes since you last published?")) return;
      const s = JSON.parse(savedJSON); site = s.site; projects = s.projects; history.length = 0;
      sel = Math.min(sel, Math.max(0, projects.length - 1)); render(); toast("Changes discarded");
    };
  }

  // Text inputs: update state as you type; one undo step per field edit.
  function bindText(el, get, set, after) {
    let before = null;
    el.addEventListener("focus", () => { before = JSON.stringify({ site, projects, sel }); });
    el.addEventListener("input", () => { set(el.value); if (after) after(el.value); renderBar(); });
    el.addEventListener("change", () => {
      if (before && before !== JSON.stringify({ site, projects, sel })) { history.push(before); before = JSON.stringify({ site, projects, sel }); renderBar(); }
    });
  }

  const ICON = {
    up: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 10l5-5 5 5"/></svg>',
    down: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 6l5 5 5-5"/></svg>',
    left: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M10 3 5 8l5 5"/></svg>',
    right: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="m6 3 5 5-5 5"/></svg>',
    star: '<svg viewBox="0 0 16 16" fill="currentColor"><path d="m8 1.5 1.9 4.1 4.4.5-3.3 3 .9 4.4L8 11.3l-3.9 2.2.9-4.4-3.3-3 4.4-.5z"/></svg>',
    del: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5"/></svg>',
    x: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 4l8 8M12 4l-8 8"/></svg>',
  };
  const moveIn = (arr, from, to) => { if (to < 0 || to >= arr.length || from === to) return false; const [x] = arr.splice(from, 1); arr.splice(to, 0, x); return true; };

  /* ======================================================================
     Galleries tab
     ====================================================================== */
  let drag = null;
  function clearDrop() { $$(".drop-before,.drop-after,.drop-into,.dragging").forEach((el) => el.classList.remove("drop-before", "drop-after", "drop-into", "dragging")); }

  function renderGalleries(page) {
    page.innerHTML = `
      <div class="gal">
        <aside>
          <h2 class="mono muted">(Galleries)</h2>
          <ul class="glist" id="glist"></ul>
          <form class="newg" id="newg"><input id="newg-name" placeholder="New gallery name" maxlength="80" aria-label="New gallery name"><button class="btn" type="submit">Add</button></form>
          <p class="side-help hint">Drag galleries (or use the arrows on a phone) to change their order on the site. Drop a photo onto a gallery to move it there.</p>
        </aside>
        <div class="main" id="gmain"></div>
      </div>`;
    renderGList();
    renderGMain();
  }

  function renderGList() {
    const ul = $("#glist");
    ul.innerHTML = projects.map((p, i) => `
      <li draggable="true" data-i="${i}" class="${i === sel ? "on" : ""}">
        <span class="mono muted">${pad(i + 1)}</span>
        <span class="t">${esc(p.title || "Untitled")}</span>
        <span class="moves"><button class="icon" data-m="-1" ${i ? "" : "disabled"} aria-label="Move up">${ICON.up}</button><button class="icon" data-m="1" ${i < projects.length - 1 ? "" : "disabled"} aria-label="Move down">${ICON.down}</button></span>
        <span class="mono muted">${p.photos.length}</span>
      </li>`).join("");
    $$("#glist li").forEach((li) => {
      const i = +li.dataset.i;
      li.onclick = (e) => { if (e.target.closest("button")) return; sel = i; render(); };
      $$("[data-m]", li).forEach((b) => (b.onclick = () => { const cur = projects[sel]; change(() => { moveIn(projects, i, i + +b.dataset.m); sel = projects.indexOf(cur); }); }));
      li.addEventListener("dragstart", (e) => { drag = { kind: "gallery", from: i }; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", "g"); });
      li.addEventListener("dragend", () => { drag = null; clearDrop(); });
      li.addEventListener("dragover", (e) => {
        if (!drag || (drag.kind === "photo" && i === sel)) return;
        e.preventDefault(); clearDrop();
        if (drag.kind === "photo") li.classList.add("drop-into");
        else { const r = li.getBoundingClientRect(); li.classList.add(e.clientY < r.top + r.height / 2 ? "drop-before" : "drop-after"); }
      });
      li.addEventListener("dragleave", () => li.classList.remove("drop-before", "drop-after", "drop-into"));
      li.addEventListener("drop", (e) => {
        if (!drag) return;
        e.preventDefault();
        const before = li.classList.contains("drop-before"), d = drag;
        clearDrop(); drag = null;
        if (d.kind === "photo") {
          change(() => { const [ph] = projects[sel].photos.splice(d.from, 1); projects[i].photos.push(ph); });
          toast(`Moved to ${projects[i].title}`, { undo: true });
        } else {
          let to = before ? i : i + 1; if (d.from < to) to--;
          const cur = projects[sel];
          if (to !== d.from) change(() => { moveIn(projects, d.from, to); sel = projects.indexOf(cur); });
        }
      });
    });
    $("#newg").onsubmit = (e) => {
      e.preventDefault();
      const title = $("#newg-name").value.trim();
      if (!title) return $("#newg-name").focus();
      const b = slugify(title, "gallery").slice(0, 50);
      let slug = b, n = 2;
      const folderUsed = (s) => [...repoFiles].some((f) => f.startsWith(`photos/${s}/`));
      while (projects.some((p) => p.slug === slug) || folderUsed(slug)) slug = `${b}-${n++}`;
      change(() => { projects.push({ slug, title, year: "", description: "", layout: "stream", cover: "", photos: [] }); sel = projects.length - 1; });
      toast(`Created ${title}. Add photos below.`);
    };
  }

  function renderGMain() {
    const main = $("#gmain");
    const p = projects[sel];
    if (!p) { main.innerHTML = `<div class="empty"><p class="mono muted">No galleries yet</p><p>Type a name under Galleries and click Add.</p></div>`; return; }
    const grid = p.layout === "grid";
    main.innerHTML = `
      <div class="ghead">
        <div><p class="mono muted" style="margin:0 0 8px">Gallery ${pad(sel + 1)} / ${pad(projects.length)}</p><h1 class="display" id="g-h1">${esc(p.title || "Untitled")}</h1></div>
        <div class="acts"><a class="btn" href="/gallery.html?p=${encodeURIComponent(p.slug)}" target="_blank" rel="noopener">View ↗</a><button class="btn danger" id="g-del">Delete gallery</button></div>
      </div>
      <div class="fields">
        <label class="f"><span>Title</span><input data-k="title" value="${esc(p.title)}" maxlength="120"></label>
        <label class="f"><span>Year (optional)</span><input data-k="year" value="${esc(p.year)}" maxlength="40" placeholder="e.g. 2026"></label>
        <label class="f"><span>Layout</span><select id="g-layout"><option value="stream" ${grid ? "" : "selected"}>One photo at a time</option><option value="grid" ${grid ? "selected" : ""}>Grid, two columns</option></select></label>
        <label class="f full"><span>Description</span><textarea data-k="description" rows="2" maxlength="1000">${esc(p.description)}</textarea></label>
        <p class="hint full" style="margin:0">Web address: grahamselzerphoto.com/gallery.html?p=${esc(p.slug)}</p>
      </div>
      <div class="drop" id="drop">
        <strong>Drop photos here</strong> <span class="muted">or</span>
        <label class="btn" for="file-in" style="margin-left:6px">Choose photos</label>
        <input type="file" id="file-in" accept="image/*" multiple hidden>
        <p class="hint" style="margin:10px 0 0">JPG, PNG or iPhone photos. Large photos are resized to ${LONG_EDGE}px on this device before uploading. New photos go at the end.</p>
        <div class="progress"><i></i></div>
      </div>
      ${p.photos.length ? `<p class="hint" style="margin:0 0 14px">${p.photos.length} photo${p.photos.length > 1 ? "s" : ""} — drag to reorder, or use the arrows. ★ sets the cover. ${grid ? "“Both columns” makes a photo span the full width." : "Size makes a photo smaller on the page."}</p>`
        : `<p class="note hint">This gallery has no photos yet, so it stays hidden on the site until you add some.</p>`}
      <div class="photos" id="photos">${p.photos.map((ph, i) => photoCard(p, ph, i)).join("")}</div>`;

    $$("[data-k]", main).forEach((el) => bindText(el, () => p[el.dataset.k], (v) => { p[el.dataset.k] = v; }, (v) => {
      if (el.dataset.k === "title") { $("#g-h1").textContent = v || "Untitled"; renderGList(); }
    }));
    $("#g-layout").onchange = (e) => change(() => { p.layout = e.target.value; });
    $("#g-del").onclick = () => {
      const n = p.photos.length;
      if (!confirm(`Delete the gallery “${p.title}”${n ? ` and its ${n} photo${n > 1 ? "s" : ""}` : ""}?\n\nYou can undo this until you publish.`)) return;
      change(() => { projects.splice(sel, 1); sel = Math.max(0, Math.min(sel, projects.length - 1)); });
      toast("Gallery deleted", { undo: true });
    };

    const drop = $("#drop"), fileIn = $("#file-in");
    fileIn.onchange = () => { if (fileIn.files.length) addPhotos(fileIn.files, p); };
    const hasFiles = (e) => [...((e.dataTransfer && e.dataTransfer.types) || [])].includes("Files");
    main.addEventListener("dragover", (e) => { if (hasFiles(e)) { e.preventDefault(); drop.classList.add("over"); } });
    main.addEventListener("dragleave", (e) => { if (!main.contains(e.relatedTarget)) drop.classList.remove("over"); });
    main.addEventListener("drop", (e) => { if (hasFiles(e)) { e.preventDefault(); drop.classList.remove("over"); addPhotos(e.dataTransfer.files, p); } });

    $$(".card", main).forEach((el) => {
      const i = +el.dataset.i, thumb = $(".thumb", el);
      thumb.addEventListener("dragstart", (e) => {
        drag = { kind: "photo", from: i }; el.classList.add("dragging");
        e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", "p");
      });
      thumb.addEventListener("dragend", () => { drag = null; clearDrop(); });
      el.addEventListener("dragover", (e) => {
        if (!drag || drag.kind !== "photo") return;
        e.preventDefault(); e.stopPropagation();
        $$(".card.drop-before,.card.drop-after").forEach((c) => c.classList.remove("drop-before", "drop-after"));
        const r = el.getBoundingClientRect();
        el.classList.add(e.clientX < r.left + r.width / 2 ? "drop-before" : "drop-after");
      });
      el.addEventListener("drop", (e) => {
        if (!drag || drag.kind !== "photo") return;
        e.preventDefault(); e.stopPropagation();
        const before = el.classList.contains("drop-before"), from = drag.from;
        drag = null; clearDrop();
        let to = before ? i : i + 1; if (from < to) to--;
        if (to !== from) change(() => moveIn(p.photos, from, to));
      });
      $("[data-a=left]", el).onclick = () => change(() => moveIn(p.photos, i, i - 1));
      $("[data-a=right]", el).onclick = () => change(() => moveIn(p.photos, i, i + 1));
      $("[data-a=cover]", el).onclick = () => { change(() => { p.cover = p.photos[i].file; }); toast("Cover updated"); };
      $("[data-a=del]", el).onclick = () => { change(() => p.photos.splice(i, 1)); toast("Photo removed", { undo: true }); };
      const size = $("[data-a=size]", el);
      size.onchange = () => change(() => { if (size.value) p.photos[i].size = size.value; else delete p.photos[i].size; });
      const mv = $("[data-a=move]", el);
      if (mv) mv.onchange = () => {
        if (mv.value === "") return;
        const to = +mv.value;
        change(() => { const [ph] = p.photos.splice(i, 1); projects[to].photos.push(ph); });
        toast(`Moved to ${projects[to].title}`, { undo: true });
      };
      const cap = $(".cap", el);
      bindText(cap, () => p.photos[i].caption, (v) => { p.photos[i].caption = v; });
      cap.addEventListener("keydown", (e) => { if (e.key === "Enter") cap.blur(); });
    });
  }

  function photoCard(p, ph, i) {
    const isCover = p.cover === ph.file;
    const onHome = (site.homeImages || []).includes(ph.file) || (site.banner && site.banner.file === ph.file);
    const grid = p.layout === "grid";
    const sizes = grid ? [["", "One column"], ["wide", "Both columns"]] : [["", "Full size"], ["large", "Large"], ["medium", "Medium"], ["small", "Small"]];
    const cur = sizes.some(([v]) => v === (ph.size || "")) ? ph.size || "" : "";
    const others = projects.map((g, k) => (k === sel ? "" : `<option value="${k}">${esc(g.title || "Untitled")}</option>`)).join("");
    return `
      <div class="card" data-i="${i}">
        <div class="thumb" draggable="true" title="Drag to reorder">
          <img src="${esc(src(ph.file))}" alt="" loading="lazy" decoding="async">
          <div class="badges"><span class="badge">${pad(i + 1)}</span>${isCover ? '<span class="badge cover">Cover</span>' : ""}${uploads.has(ph.file) && !repoFiles.has(ph.file) ? '<span class="badge new">New</span>' : ""}${onHome ? '<span class="badge">Home</span>' : ""}</div>
        </div>
        <div class="tools">
          <button class="icon" data-a="left" title="Move earlier" ${i === 0 ? "disabled" : ""}>${ICON.left}</button>
          <button class="icon" data-a="right" title="Move later" ${i === p.photos.length - 1 ? "disabled" : ""}>${ICON.right}</button>
          <button class="icon ${isCover ? "on" : ""}" data-a="cover" title="${isCover ? "This is the cover" : "Make this the gallery cover"}">${ICON.star}</button>
          <button class="icon del" data-a="del" title="Remove photo" style="margin-left:auto">${ICON.del}</button>
        </div>
        <div class="row2">
          <select data-a="size" aria-label="Photo size">${sizes.map(([v, l]) => `<option value="${v}" ${v === cur ? "selected" : ""}>${l}</option>`).join("")}</select>
          ${others ? `<select data-a="move" aria-label="Move to another gallery"><option value="">Move to…</option>${others}</select>` : "<span></span>"}
        </div>
        <input class="cap" value="${esc(ph.caption)}" placeholder="Caption (optional)" maxlength="300" aria-label="Caption">
      </div>`;
  }

  /* ======================================================================
     Photo picker (used by the home page tab)
     ====================================================================== */
  function pickPhotos({ title, multi = false, selected = [] }) {
    return new Promise((resolve) => {
      const chosen = new Set(selected);
      const m = document.createElement("div");
      m.className = "modal";
      m.innerHTML = `<div class="box">
        <header><span class="mono">${esc(title)}</span><span style="display:flex;gap:8px">${multi ? '<button class="btn primary" data-done>Done</button>' : ""}<button class="btn" data-cancel>Cancel</button></span></header>
        ${projects.map((p) => p.photos.length ? `<h3>${esc(p.title)}</h3><div class="pick">${p.photos.map((ph) =>
          `<button data-f="${esc(ph.file)}" class="${chosen.has(ph.file) ? "on" : ""}" title="${esc(ph.file.split("/").pop())}"><img src="${esc(src(ph.file))}" alt="" loading="lazy"></button>`).join("")}</div>` : "").join("")}
      </div>`;
      document.body.append(m);
      const close = (v) => { m.remove(); resolve(v); };
      m.addEventListener("click", (e) => {
        if (e.target === m || e.target.closest("[data-cancel]")) return close(null);
        if (e.target.closest("[data-done]")) return close([...chosen]);
        const b = e.target.closest("[data-f]");
        if (!b) return;
        if (!multi) return close([b.dataset.f]);
        if (chosen.has(b.dataset.f)) { chosen.delete(b.dataset.f); b.classList.remove("on"); } else { chosen.add(b.dataset.f); b.classList.add("on"); }
      });
    });
  }

  /* ======================================================================
     Home page tab
     ====================================================================== */
  function renderHome(page) {
    const shown = site.homeSections;
    const order = [...shown, ...Object.keys(SECTIONS).filter((k) => !shown.includes(k))];
    const b = site.banner;
    page.innerHTML = `
      <h1 class="display">Home page</h1>
      <p class="lede">What appears on your front page, and in what order.</p>

      <div class="panel">
        <h2>Sections</h2>
        <p class="hint">Top to bottom. Untick a section to hide it.</p>
        <div class="rows">${order.map((k) => {
          const on = shown.includes(k), i = shown.indexOf(k);
          return `<div class="rowi ${on ? "" : "off"}" data-k="${k}">
            <span class="moves"><button class="icon" data-m="-1" ${on && i > 0 ? "" : "disabled"} aria-label="Move up">${ICON.up}</button><button class="icon" data-m="1" ${on && i < shown.length - 1 ? "" : "disabled"} aria-label="Move down">${ICON.down}</button></span>
            <span><span class="ttl">${SECTIONS[k].title}</span><br><span class="hint">${SECTIONS[k].hint}</span></span>
            <label class="check"><input type="checkbox" ${on ? "checked" : ""}> <span class="mono">Show</span></label>
          </div>`;
        }).join("")}</div>
      </div>

      <div class="panel">
        <h2>Banner</h2>
        <p class="hint">A wide photo works best (like a panorama).</p>
        <div class="bannerprev">${b && b.file ? `<img src="${esc(src(b.file))}" alt="">` : '<span class="mono muted">No banner</span>'}</div>
        <div class="grid2">
          <label class="f"><span>Clicking it opens</span><select id="b-proj" ${b && b.file ? "" : "disabled"}><option value="">Nothing</option>${projects.map((p) => `<option value="${esc(p.slug)}" ${b && b.project === p.slug ? "selected" : ""}>${esc(p.title)}</option>`).join("")}</select></label>
          <div style="display:flex;gap:8px;align-items:end;flex-wrap:wrap"><button class="btn" id="b-pick">${b && b.file ? "Change photo" : "Choose photo"}</button>${b && b.file ? '<button class="btn danger" id="b-rm">Remove banner</button>' : ""}</div>
        </div>
      </div>

      <div class="panel">
        <h2>Slideshow photos</h2>
        <p class="hint">${site.homeImages.length ? "These rotate in this order. Wide photos work best." : "None chosen, so the slideshow shows each gallery's cover."}</p>
        <div class="thumbs" id="slides">${site.homeImages.map((f, i) => `
          <div class="tcell" data-i="${i}"><div class="im"><img src="${esc(src(f))}" alt="" loading="lazy"></div>
          <div class="tools"><button class="icon" data-m="-1" ${i ? "" : "disabled"} aria-label="Earlier">${ICON.left}</button><span class="mono muted">${pad(i + 1)}</span><button class="icon" data-m="1" ${i < site.homeImages.length - 1 ? "" : "disabled"} aria-label="Later">${ICON.right}</button><button class="icon del" data-rm aria-label="Remove">${ICON.x}</button></div></div>`).join("")}</div>
        <p style="margin:16px 0 0"><button class="btn" id="s-add">Choose photos</button></p>
      </div>

      <div class="panel">
        <h2>Name and tagline</h2>
        <div class="grid2" style="margin-top:12px">
          <label class="f"><span>Your name</span><input id="t-name" value="${esc(site.name)}" maxlength="80"></label>
          <label class="f"><span>Tagline (under the slideshow)</span><input id="t-tag" value="${esc(site.tagline)}" maxlength="80"></label>
          <label class="f"><span>Location (under the slideshow and on Contact)</span><input id="t-loc" value="${esc(site.location)}" maxlength="80"></label>
        </div>
      </div>`;

    $$(".rowi", page).forEach((row) => {
      const k = row.dataset.k;
      $$("[data-m]", row).forEach((btn) => (btn.onclick = () => change(() => { const i = site.homeSections.indexOf(k); moveIn(site.homeSections, i, i + +btn.dataset.m); })));
      $("input", row).onchange = (e) => change(() => {
        site.homeSections = site.homeSections.filter((x) => x !== k);
        if (e.target.checked) site.homeSections.push(k); // shown again at the bottom; move it with the arrows
      });
    });
    $("#b-pick").onclick = async () => {
      const r = await pickPhotos({ title: "Choose the banner photo" });
      if (r) change(() => { const g = galleryOf(r[0]); site.banner = { file: r[0], project: (site.banner && site.banner.project) || (g ? g.slug : "") }; });
    };
    if ($("#b-rm")) $("#b-rm").onclick = () => change(() => { site.banner = null; });
    $("#b-proj").onchange = (e) => change(() => { site.banner.project = e.target.value; });
    $$("#slides .tcell").forEach((c) => {
      const i = +c.dataset.i;
      $$("[data-m]", c).forEach((btn) => (btn.onclick = () => change(() => moveIn(site.homeImages, i, i + +btn.dataset.m))));
      $("[data-rm]", c).onclick = () => change(() => site.homeImages.splice(i, 1));
    });
    $("#s-add").onclick = async () => {
      const r = await pickPhotos({ title: "Tap photos to add or remove them, then Done", multi: true, selected: site.homeImages });
      if (r) change(() => { site.homeImages = [...site.homeImages.filter((f) => r.includes(f)), ...r.filter((f) => !site.homeImages.includes(f))]; });
    };
    bindText($("#t-name"), () => site.name, (v) => { site.name = v; });
    bindText($("#t-tag"), () => site.tagline, (v) => { site.tagline = v; });
    bindText($("#t-loc"), () => site.location, (v) => { site.location = v; });
  }

  /* ======================================================================
     About & awards tab
     ====================================================================== */
  function renderAbout(page) {
    page.innerHTML = `
      <h1 class="display">About &amp; awards</h1>
      <p class="lede">Shown in the About section of the home page.</p>
      <div class="panel">
        <h2>About text</h2>
        <label class="f" style="margin-top:12px"><span>Text</span><textarea id="a-intro" rows="4" maxlength="1200">${esc(site.intro)}</textarea></label>
      </div>
      <div class="panel">
        <h2>Awards</h2>
        <p class="hint">Shown as a list under the About text. Leave the list empty to hide it.</p>
        <div class="rows" id="awards">${site.awards.map((a, i) => `
          <div class="rowi award" data-i="${i}">
            <span class="moves"><button class="icon" data-m="-1" ${i ? "" : "disabled"} aria-label="Move up">${ICON.up}</button><button class="icon" data-m="1" ${i < site.awards.length - 1 ? "" : "disabled"} aria-label="Move down">${ICON.down}</button></span>
            <div class="grid3">
              <label class="f"><span>Award</span><input data-f="name" value="${esc(a.name)}" maxlength="120" placeholder="e.g. ATPI Fall Contest"></label>
              <label class="f"><span>Result</span><input data-f="result" value="${esc(a.result)}" maxlength="160" placeholder="e.g. 1st place"></label>
              <label class="f full"><span>Link (optional)</span><input data-f="link" value="${esc(a.link)}" maxlength="400" placeholder="https://…" inputmode="url" spellcheck="false"></label>
            </div>
            <button class="icon del" data-rm aria-label="Delete award">${ICON.del}</button>
          </div>`).join("")}</div>
        <p style="margin:16px 0 0"><button class="btn" id="aw-add">+ Add award</button></p>
      </div>`;
    bindText($("#a-intro"), () => site.intro, (v) => { site.intro = v; });
    $$("#awards .award").forEach((row) => {
      const i = +row.dataset.i;
      $$("[data-f]", row).forEach((inp) => bindText(inp, () => site.awards[i][inp.dataset.f], (v) => { site.awards[i][inp.dataset.f] = inp.dataset.f === "link" ? v.trim() : v; }));
      $$("[data-m]", row).forEach((btn) => (btn.onclick = () => change(() => moveIn(site.awards, i, i + +btn.dataset.m))));
      $("[data-rm]", row).onclick = () => { change(() => site.awards.splice(i, 1)); toast("Award removed", { undo: true }); };
    });
    $("#aw-add").onclick = () => { change(() => site.awards.push({ name: "", result: "", link: "" })); const last = $$("#awards [data-f=name]").pop(); if (last) last.focus(); };
  }

  /* ======================================================================
     Contact tab
     ====================================================================== */
  function renderContact(page) {
    page.innerHTML = `
      <h1 class="display">Contact</h1>
      <p class="lede">Details on the Contact page and in the footer.</p>
      <div class="panel stack">
        <label class="f"><span>Instagram username (without @; leave empty to hide)</span><input id="c-ig" value="${esc(site.instagram)}" maxlength="60" spellcheck="false"></label>
        <label class="f"><span>Based in</span><input id="c-loc" value="${esc(site.location)}" maxlength="80"></label>
      </div>
      <div class="panel stack">
        <h2>Contact form</h2>
        <p class="hint" style="margin:0">Messages are sent through Web3Forms to the email on your Web3Forms account. Paste the Access Key from your Web3Forms dashboard here.</p>
        <label class="f"><span>Web3Forms access key</span><input id="c-key" value="${esc(site.web3formsKey)}" maxlength="80" spellcheck="false"></label>
      </div>`;
    bindText($("#c-ig"), () => site.instagram, (v) => { site.instagram = v.trim().replace(/^@/, ""); });
    bindText($("#c-loc"), () => site.location, (v) => { site.location = v; });
    bindText($("#c-key"), () => site.web3formsKey, (v) => { site.web3formsKey = v.trim(); });
  }

  /* ======================================================================
     Look tab
     ====================================================================== */
  function renderLook(page) {
    const presets = ["#ff4b2b", "#ffb000", "#e7e247", "#4ade80", "#38bdf8", "#7c8cff", "#f472b6", "#ecebe6"];
    page.innerHTML = `
      <h1 class="display">Look</h1>
      <p class="lede">The site stays dark and quiet so the photos lead. You can change the highlight colour used on small details.</p>
      <div class="panel">
        <h2>Highlight colour</h2>
        <p class="hint">Used for gallery numbers, the progress bars, the menu marker and links on hover. Never on photos.</p>
        <div class="swatches">${presets.map((c) => `<button class="sw ${site.accent.toLowerCase() === c ? "on" : ""}" data-c="${c}" style="background:${c}" aria-label="${c}"></button>`).join("")}
          <input type="color" id="lk-color" value="${esc(site.accent)}" aria-label="Pick any colour">
          <button class="btn small" id="lk-reset" ${site.accent.toLowerCase() === DEFAULT_ACCENT ? "disabled" : ""}>Reset</button></div>
        <div class="preview-accent"><span class="mono" style="color:${esc(site.accent)}">(01)</span><span class="big">Higher Ground</span><span class="mono" style="color:${esc(site.accent)}">Fr. 01 / 09</span></div>
      </div>
      <div class="panel">
        <h2>Photo protection</h2>
        <label class="check" style="margin-top:10px"><input type="checkbox" id="lk-protect" ${site.protectImages !== false ? "checked" : ""}> <span>Turn off right-click “Save image” on photos (a deterrent, not real protection)</span></label>
      </div>
      <div class="panel">
        <h2>Gallery layouts and photo sizes</h2>
        <p class="hint" style="margin:0">Set these per gallery in the Galleries tab: each gallery can show one photo at a time or a two-column grid, and each photo has a size.</p>
      </div>`;
    const setC = (c) => change(() => { site.accent = c; });
    $$(".sw", page).forEach((b) => (b.onclick = () => setC(b.dataset.c)));
    $("#lk-color").onchange = (e) => setC(e.target.value);
    $("#lk-reset").onclick = () => setC(DEFAULT_ACCENT);
    $("#lk-protect").onchange = (e) => change(() => { site.protectImages = e.target.checked; });
  }

  /* ======================================================================
     Account tab
     ====================================================================== */
  function renderAccount(page) {
    page.innerHTML = `
      <h1 class="display">Account</h1>
      <p class="lede">You're signed in for as long as this tab stays open. Closing it signs you out.</p>
      <div class="panel">
        <h2>Change password</h2>
        <form id="pw" class="grid2" style="margin-top:12px" autocomplete="off">
          <label class="f"><span>New password (10+ characters)</span><input id="pw1" type="password" minlength="10" required autocomplete="new-password"></label>
          <label class="f"><span>Type it again</span><input id="pw2" type="password" minlength="10" required autocomplete="new-password"></label>
          <div class="full"><button class="btn" type="submit">Change password</button></div>
        </form>
      </div>
      <div class="panel">
        <h2>Replace GitHub key</h2>
        <p class="hint">Use this when your GitHub key is about to expire: make a new one the same way as during setup, then paste it here with your password.</p>
        <form id="rk" class="grid2" autocomplete="off">
          <label class="f"><span>New GitHub key</span><input id="rk1" type="password" required spellcheck="false" autocomplete="off"></label>
          <label class="f"><span>Your password</span><input id="rk2" type="password" required autocomplete="current-password"></label>
          <div class="full"><button class="btn" type="submit">Replace key</button></div>
        </form>
      </div>
      <div class="panel">
        <h2>Sign out</h2>
        <p class="hint">Forgets the unlocked key in this tab.</p>
        <button class="btn" id="out">Sign out</button>
      </div>`;
    $("#pw").onsubmit = async (e) => {
      e.preventDefault();
      if ($("#pw1").value !== $("#pw2").value) return toast("The two passwords don't match.", { error: true });
      busy("Saving new password…");
      try {
        const cur = await readKeyFile();
        await writeKeyFile(await encryptToken(TOKEN, $("#pw1").value), cur && cur.sha, "Change site editor password");
        e.target.reset(); toast("Password changed.");
      } catch (x) { toast(x.message, { error: true }); } finally { busy(); }
    };
    $("#rk").onsubmit = async (e) => {
      e.preventDefault();
      busy("Checking the new key…");
      const old = TOKEN;
      try {
        const cur = await readKeyFile();
        try { await decryptToken(cur.box, $("#rk2").value); } catch (x) { throw new Error("That password isn't right."); }
        TOKEN = $("#rk1").value.trim();
        await checkToken();
        await writeKeyFile(await encryptToken(TOKEN, $("#rk2").value), cur.sha, "Replace site editor key");
        e.target.reset(); toast("GitHub key replaced.");
      } catch (x) { TOKEN = old; toast(x.status === 401 ? "GitHub didn't accept that key." : x.message, { error: true }); } finally { busy(); }
    };
    $("#out").onclick = () => {
      if (dirty() && !confirm("You have unpublished changes. Sign out anyway?")) return;
      TOKEN = null; site = null; location.reload();
    };
  }

  /* ======================================================================
     Keyboard, leaving, boot
     ====================================================================== */
  document.addEventListener("keydown", (e) => {
    if (!site) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); publish(); }
    if (mod && e.key.toLowerCase() === "z" && !e.shiftKey && !e.target.closest("input,textarea")) { e.preventDefault(); undo(); }
    if (e.key === "Escape" && $(".modal")) $(".modal [data-cancel]").click();
  });
  window.addEventListener("beforeunload", (e) => { if (dirty()) { e.preventDefault(); e.returnValue = ""; } });

  (async function boot() {
    if (!window.crypto || !crypto.subtle) {
      app.innerHTML = `<div class="center"><div class="auth"><h1 class="display">Not supported</h1><p>Open this page over https in an up-to-date browser.</p></div></div>`;
      return;
    }
    try {
      const k = await readKeyFile();
      if (k) showLogin(k.box); else showSetup();
    } catch (e) {
      app.innerHTML = `<div class="center"><div class="auth"><h1 class="display">Can't reach GitHub</h1><p>${esc(e.message)}</p><button class="btn" id="retry">Try again</button></div></div>`;
      $("#retry").onclick = () => location.reload();
    }
  })();
})();
