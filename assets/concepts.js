(() => {
  "use strict";
  const root = "/notes/concepts/";
  const byId = id => document.getElementById(id);
  const input = byId("conceptSearch");
  const results = byId("conceptResults");
  const wrapper = byId("searchResults");
  const count = byId("resultCount");
  const more = byId("moreConcepts");
  const pageSize = 20;
  let database;
  let oldRoutes;
  let matches = [];
  let shown = 0;
  let revision = 0;
  let lastQuery;
  let timer;

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function link(url, title, className) {
    const a = element("a", title, className);
    a.href = url;
    return a;
  }

  function normalize(text) {
    return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
      .replace(/\s+/gu, "").replace(/[‐‑–—−]/gu, "-");
  }

  async function json(name) {
    const response = await fetch(root + name);
    if (!response.ok) throw Error(name);
    return response.json();
  }

  async function load() {
    const {topics, concepts} = await json("data.json");
    const topicTitles = new Map(topics.map(topic => [topic.url, topic.title]));
    return {
      topics: topics.map(topic => ({...topic, titleKey: normalize(topic.title),
        key: normalize([topic.title, topic.intro].join(" "))})),
      concepts: concepts.map(group => ({...group, titleKey: normalize(group.title),
        entries: group.entries.map(entry => {
          const topicTitle = topicTitles.get(entry.atlasUrl.split("#")[0]) || group.topicTitle;
          const contextKey = normalize([topicTitle, entry.course, entry.chapter, entry.section, entry.scope].join(" "));
          const labelKey = normalize(entry.label);
          return {...entry, topicTitle, contextKey, labelKey, key: contextKey + labelKey + normalize(entry.text)};
        })}))
    };
  }

  function search(data, terms) {
    const hits = [];
    for (const topic of data.topics) {
      if (!terms.every(term => topic.key.includes(term))) continue;
      const score = terms.reduce((sum, term) => sum + (topic.titleKey === term ? 30 :
        topic.titleKey.includes(term) ? 12 : 2), 0);
      hits.push({topic, score});
    }
    for (const group of data.concepts) {
      let best;
      for (const entry of group.entries) {
        if (!terms.every(term => group.titleKey.includes(term) || entry.key.includes(term))) continue;
        const score = terms.reduce((sum, term) => sum + (group.titleKey === term ? 20 :
          group.titleKey.includes(term) || entry.labelKey.includes(term) ? 8 :
          entry.contextKey.includes(term) ? 4 : 2), 0);
        if (!best || score > best.score) best = {group, entry, score};
      }
      if (best) {
        best.url = terms.every(term => group.titleKey.includes(term)) ? group.atlasUrl : best.entry.atlasUrl;
        hits.push(best);
      }
    }
    return hits.sort((a, b) => b.score - a.score);
  }

  function versions(group) {
    const details = element("details", null, "result-sources");
    details.append(element("summary", group.entries.length + " 处表述"));
    const list = element("ul");
    for (const entry of group.entries) {
      const li = element("li");
      li.append(link(entry.atlasUrl, entry.course + " · " + entry.label));
      if (entry.scope || entry.section) li.append(element("p", entry.scope || entry.section, "entry-scope"));
      list.append(li);
    }
    details.append(list);
    return details;
  }

  function renderNext() {
    const fragment = document.createDocumentFragment();
    const words = input.value.trim().split(/\s+/);
    for (const {topic, group, entry, url} of matches.slice(shown, shown + pageSize)) {
      const li = element("li");
      if (topic) {
        li.append(link(topic.url, topic.title, "result-title"), element("p", "主题", "result-source"));
      } else {
        li.append(link(url, group.title, "result-title"));
        const number = entry.label.replace(/（.+）$/, "");
        li.append(element("p", [entry.topicTitle, entry.course, number].filter(Boolean).join(" · "), "result-source"));
        if (!words.every(t => group.titleKey.includes(normalize(t)) || entry.labelKey.includes(normalize(t)))) {
          const preview = entry.preview ?? entry.text;
          const hit = words.map(t => preview.toLowerCase().indexOf(t.toLowerCase())).find(i => i >= 0);
          if (hit !== undefined) {
            const start = Math.max(0, hit - 24);
            li.append(element("p", (start ? "…" : "") + preview.slice(start, start + 112)
              + (preview.length > start + 112 ? "…" : ""), "result-excerpt"));
          }
        }
        if (group.entries.length > 1) li.append(versions(group));
      }
      fragment.append(li);
    }
    results.append(fragment);
    shown = Math.min(matches.length, shown + pageSize);
    more.hidden = shown >= matches.length;
  }

  async function render() {
    const query = input.value.trim();
    if (lastQuery === query) return;
    lastQuery = query;
    const version = ++revision;
    wrapper.hidden = !query;
    results.replaceChildren();
    more.hidden = true;
    shown = 0;
    matches = [];
    count.textContent = query ? "正在查找…" : "";
    if (!query) return;
    try {
      database ??= load().catch(error => { database = null; throw error; });
      const data = await database;
      if (version !== revision) return;
      const terms = query.split(/\s+/).map(normalize).filter(Boolean);
      matches = terms.length ? search(data, terms) : [];
      count.textContent = matches.length ? matches.length + " 个结果" : "没有找到匹配的条目，试试更短的关键词";
      renderNext();
    } catch {
      if (version !== revision) return;
      lastQuery = null;
      count.textContent = "搜索数据暂时无法加载，请重试";
    }
  }

  function syncQuery() {
    clearTimeout(timer);
    const url = new URL(location.href);
    if (input.value.trim()) url.searchParams.set("q", input.value.trim());
    else url.searchParams.delete("q");
    history.replaceState(history.state, "", url);
    render();
  }

  function restore() {
    clearTimeout(timer);
    input.value = new URL(location.href).searchParams.get("q") || "";
    render();
  }

  function fragment(url) {
    try { return decodeURIComponent(url.hash.slice(1)); }
    catch { return url.hash.slice(1); }
  }

  // Typesetting nearby formulas can move the native fragment after the browser has scrolled to it.
  let pinnedTarget;
  let anchorFrame;
  function alignAnchor() {
    if (!pinnedTarget || anchorFrame) return;
    anchorFrame = requestAnimationFrame(() => {
      anchorFrame = 0;
      pinnedTarget?.scrollIntoView({block: "start", behavior: "instant"});
    });
  }

  function trackAnchor() {
    const target = byId(fragment(location));
    pinnedTarget = target?.closest("#atlasArticle") ? target : null;
    alignAnchor();
  }

  for (const event of ["wheel", "touchstart", "pointerdown", "keydown"]) {
    window.addEventListener(event, () => { pinnedTarget = null; }, {passive: true, capture: true});
  }
  window.addEventListener("load", alignAnchor);
  window.addEventListener("hashchange", trackAnchor);
  document.addEventListener("notes:typeset", alignAnchor, true);

  async function redirectLegacy() {
    const url = new URL(location.href);
    if (url.pathname.replace(/index\.html$/, "") !== root) return;
    const course = url.searchParams.get("course");
    const id = fragment(url);
    if (!course && (!id || document.getElementById(id))) return;
    try {
      oldRoutes ??= json("routes.json").catch(error => { oldRoutes = null; throw error; });
      const routes = await oldRoutes;
      if (url.href !== location.href) return;
      const requested = course + "/" + (url.searchParams.get("chapter") || "1");
      const chapter = course && (routes.chapters[requested] ||
        Object.entries(routes.chapters).find(([key]) => key.startsWith(course + "/"))?.[1]);
      const path = course && chapter
        ? routes.sources[chapter + "#" + id] || routes.sources[chapter] : routes.groups[id];
      if (!path) return;
      const target = new URL(path, location.origin);
      if (target.origin !== location.origin || !target.pathname.startsWith(root)) return;
      if (url.searchParams.get("q")) target.searchParams.set("q", url.searchParams.get("q"));
      if (target.href !== url.href) location.replace(target.href);
    } catch { /* The static book is readable while a legacy route is unavailable. */ }
  }

  const directory = byId("reader-directory");
  if (directory) {
    const mobile = matchMedia("(max-width: 780px)");
    const fit = () => { directory.open = !mobile.matches; };
    fit();
    mobile.addEventListener("change", fit);
  }

  byId("conceptForm").addEventListener("submit", event => { event.preventDefault(); syncQuery(); });
  input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(syncQuery, 100); });
  input.addEventListener("keydown", event => {
    if (event.key === "Escape" && input.value) {
      event.preventDefault();
      input.value = "";
      syncQuery();
    }
  });
  more.addEventListener("click", renderNext);
  window.addEventListener("popstate", restore);
  window.addEventListener("hashchange", redirectLegacy);
  restore();
  redirectLegacy();
  if (performance.getEntriesByType("navigation")[0]?.type !== "back_forward") trackAnchor();
})();
