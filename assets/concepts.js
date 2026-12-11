(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const input = byId("conceptSearch");
  const results = byId("conceptResults");
  const wrapper = byId("searchResults");
  const count = byId("resultCount");
  const more = byId("moreConcepts");
  const panel = byId("conceptPanel");
  const root = "/notes/concepts/";
  const documents = new Map();
  const batch = 20;
  let database;
  let routes;
  let matches = [];
  let shown = 0;
  let revision = 0;
  let timer;
  let lastState;

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function normalize(text) {
    return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
      .replace(/\s+/gu, "").replace(/[‐‑–—−]/gu, "-");
  }

  async function json(url) {
    const response = await fetch(url);
    if (!response.ok) throw Error("Unable to load " + url);
    return response.json();
  }

  function chapterPath(url) {
    return url.pathname.replace(/\/index\.html$/, "/");
  }

  async function load() {
    const [{concepts}, {courses}] = await Promise.all([
      json(root + "data.json"), json("/notes/catalog.json")
    ]);
    routes = new Map();
    for (const course of courses) {
      for (const ch of course.chapters) {
        if (["前言", "序言", "导言"].includes(ch.title)) continue;
        routes.set(chapterPath(new URL(ch.url, location.origin)), {
          course: course.slug, chapter: ch.order
        });
      }
    }
    return concepts.map(group => ({
      ...group, key: normalize(group.title),
      entries: group.entries.filter(e => routes.has(chapterPath(new URL(e.url, location.origin))))
        .map(e => ({...e, labelKey: normalize(e.label),
          key: normalize([e.label, e.course, e.chapter, e.section, e.text].join(" "))}))
    })).filter(group => group.entries.length);
  }

  function readerTarget(a, url) {
    const route = routes.get(chapterPath(url));
    if (url.origin !== location.origin || !route) return;
    const target = new URL(root, location.origin);
    target.searchParams.set("course", route.course);
    target.searchParams.set("chapter", route.chapter);
    target.hash = url.hash;
    a.href = target.pathname + target.search + target.hash;
    a.dataset.overviewCourse = route.course;
    a.dataset.overviewChapter = route.chapter;
  }

  function sourceLink(entry, label, className) {
    const a = element("a", label, className);
    a.href = entry.url;
    readerTarget(a, new URL(entry.url, location.origin));
    return a;
  }

  function bestMatch(group, terms) {
    let best;
    for (const entry of group.entries) {
      if (!terms.every(term => group.key.includes(term) || entry.key.includes(term))) continue;
      const score = terms.reduce((n, term) => n + (group.key === term ? 12 :
        group.key.includes(term) || entry.labelKey.includes(term) ? 6 : 1), 0);
      if (!best || score > best.score) best = {group, entry, score};
    }
    return best;
  }

  function sourceList(group) {
    const details = element("details", null, "result-sources");
    details.append(element("summary", group.entries.length + " 处原文"));
    const list = element("ul");
    for (const entry of group.entries) {
      const li = element("li");
      li.append(sourceLink(entry, entry.course + " · " + entry.label));
      if (entry.scope) li.append(element("p", entry.scope, "entry-scope"));
      list.append(li);
    }
    details.append(list);
    return details;
  }

  function moreResults() {
    const terms = input.value.trim().split(/\s+/);
    const fragment = document.createDocumentFragment();
    for (const {group, entry} of matches.slice(shown, shown + batch)) {
      const li = element("li");
      li.append(sourceLink(entry, group.title, "result-title"));
      const number = entry.label.replace(/（.+）$/, "");
      li.append(element("p", [entry.course, entry.section, number].filter(Boolean).join(" · "), "result-source"));
      if (!terms.every(t => group.key.includes(normalize(t)) || entry.labelKey.includes(normalize(t)))) {
        const preview = entry.preview ?? entry.text;
        const hit = terms.map(t => preview.toLowerCase().indexOf(t.toLowerCase())).find(i => i >= 0);
        if (hit !== undefined) {
          const start = Math.max(0, hit - 24);
          li.append(element("p", (start ? "…" : "") + preview.slice(start, start + 112)
            + (preview.length > start + 112 ? "…" : ""), "result-excerpt"));
        }
      }
      if (group.entries.length > 1) li.append(sourceList(group));
      fragment.append(li);
    }
    results.append(fragment);
    shown = Math.min(matches.length, shown + batch);
    more.hidden = shown >= matches.length;
  }

  async function chapter(url) {
    if (!documents.has(url)) {
      documents.set(url, fetch(url).then(async response => {
        if (!response.ok) throw Error("chapter");
        return new DOMParser().parseFromString(await response.text(), "text/html");
      }).catch(error => { documents.delete(url); throw error; }));
    }
    return documents.get(url);
  }

  async function source(entry) {
    const article = element("article", null, "source-entry");
    const title = element("h3");
    title.append(sourceLink(entry, entry.course + " · " + entry.label));
    article.append(title);
    try {
      const url = new URL(entry.url, location.origin);
      const doc = await chapter(url.pathname);
      const section = doc.getElementById(decodeURIComponent(url.hash.slice(1)));
      if (!section || !section.matches(".theorem-block")) throw Error("anchor");
      const body = element("div", null, "note-reading");
      for (const child of section.children) {
        if (!child.classList.contains("theorem-title")) body.append(document.importNode(child, true));
      }
      body.querySelectorAll("script, .permalink, .concept-backlink").forEach(n => n.remove());
      body.querySelectorAll("[id]").forEach(n => n.removeAttribute("id"));
      for (const a of body.querySelectorAll("a[href]")) {
        const target = new URL(a.getAttribute("href"), url);
        a.href = target.href;
        readerTarget(a, target);
      }
      for (const n of body.querySelectorAll("[src]")) n.src = new URL(n.getAttribute("src"), url).href;
      article.append(body);
    } catch {
      article.append(element("p", entry.preview ?? entry.text));
    }
    if (entry.scope) article.append(element("p", "适用范围　" + entry.scope, "entry-scope"));
    return article;
  }

  function comparisonId(url) {
    if (url.searchParams.has("course") || url.searchParams.has("chapter")) return "";
    const id = url.hash.slice(1);
    if (/^term-[\da-f]{12}$/.test(id)) return id;
    const topics = document.querySelector("main").dataset.topics || "";
    return id && topics.split(" ").includes(id) ? id : "";
  }

  async function render() {
    const url = new URL(location.href);
    const query = input.value.trim();
    const id = query ? "" : comparisonId(url);
    const state = JSON.stringify([query, id]);
    if (state === lastState) return;
    lastState = state;
    const version = ++revision;
    matches = [];
    shown = 0;
    more.hidden = true;
    results.replaceChildren();
    wrapper.hidden = !query;
    count.textContent = query ? "正在查找…" : "";
    if (!panel.hidden) {
      panel.dispatchEvent(new Event("notes:clear"));
      panel.replaceChildren();
      panel.hidden = true;
    }
    if (!query && !id) return;
    try {
      database ??= load().catch(error => { database = null; throw error; });
      const groups = await database;
      if (version !== revision) return;
      if (id) {
        const group = groups.find(g => g.id === id);
        if (!group) return;
        const entries = await Promise.all(group.entries.map(source));
        if (version !== revision) return;
        const heading = element("h2", group.title);
        heading.id = id;
        const back = element("a", "返回正文", "overview-return");
        back.href = root;
        panel.append(heading);
        if (group.description) panel.append(element("p", group.description));
        panel.append(...entries, back);
        panel.hidden = false;
        panel.dispatchEvent(new CustomEvent("notes:math", {bubbles: true}));
        heading.scrollIntoView({block: "start"});
        return;
      }
      const terms = query.split(/\s+/).map(normalize).filter(Boolean);
      if (terms.length) {
        matches = groups.map(group => bestMatch(group, terms)).filter(Boolean).sort((a,b) => b.score - a.score);
      }
      count.textContent = matches.length ? matches.length + " 个结果" : "没有找到匹配的条目，试试更短的关键词";
      moreResults();
    } catch {
      if (version !== revision) return;
      lastState = null;
      wrapper.hidden = false;
      count.textContent = "搜索数据暂时无法加载，请重试";
    }
  }

  function syncQuery() {
    clearTimeout(timer);
    const url = new URL(location.href);
    if (comparisonId(url)) url.hash = "";
    if (input.value.trim()) url.searchParams.set("q", input.value.trim());
    else url.searchParams.delete("q");
    history.replaceState(history.state, "", url);
    render();
  }

  function restore() {
    clearTimeout(timer);
    input.value = new URLSearchParams(location.search).get("q") || "";
    render();
  }

  byId("conceptForm").addEventListener("submit", event => { event.preventDefault(); syncQuery(); });
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(syncQuery, 100);
  });
  input.addEventListener("keydown", event => {
    if (event.key === "Escape" && input.value) {
      event.preventDefault();
      input.value = "";
      syncQuery();
    }
  });
  more.addEventListener("click", moreResults);
  window.addEventListener("popstate", restore);
  window.addEventListener("hashchange", restore);
  document.addEventListener("overview:navigate", restore);
  restore();
})();
