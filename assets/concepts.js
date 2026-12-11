(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const input = byId("conceptSearch");
  const results = byId("conceptResults");
  const count = byId("resultCount");
  const more = byId("moreConcepts");
  const panel = byId("conceptPanel");
  const chapters = new Map();
  const batch = 20;
  let database;
  let matches = [];
  let shown = 0;
  let revision = 0;

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function link(text, url, className) {
    const a = element("a", text, className);
    a.href = url;
    return a;
  }

  function normalize(text) {
    return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
      .replace(/\s+/gu, "").replace(/[‐‑–—−]/gu, "-");
  }

  async function load() {
    const response = await fetch("data.json");
    if (!response.ok) throw Error("data");
    const {concepts} = await response.json();
    return concepts.map(group => ({
      ...group, key: normalize(group.title),
      entries: group.entries.map(e => ({...e, labelKey: normalize(e.label),
        key: normalize([e.label, e.course, e.chapter, e.section, e.text].join(" "))}))
    }));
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

  function moreResults() {
    for (const {group, entry} of matches.slice(shown, shown + batch)) {
      const li = element("li");
      const multi = group.entries.length > 1;
      const dest = multi ? "#" + encodeURIComponent(group.id) : entry.url;
      li.append(link(group.title, dest, "result-title"));
      const number = entry.label.replace(/（.+）$/, "");
      const source = element("p", [entry.course, entry.section, number].join(" · "), "result-source");
      if (multi) source.append(" · " + group.entries.length + " 处原文");
      li.append(source);
      const terms = input.value.trim().split(/\s+/);
      if (!terms.every(t => group.key.includes(normalize(t)) || entry.labelKey.includes(normalize(t)))) {
        const preview = entry.preview ?? entry.text;
        const hit = terms.map(t => preview.toLowerCase().indexOf(t.toLowerCase())).find(i => i >= 0);
        if (hit !== undefined) {
          const start = Math.max(0, hit - 24);
          li.append(element("p", (start ? "…" : "") + preview.slice(start, start + 112)
            + (preview.length > start + 112 ? "…" : ""), "result-excerpt"));
        }
      }
      results.append(li);
    }
    shown = Math.min(matches.length, shown + batch);
    more.hidden = shown >= matches.length;
  }

  async function chapter(url) {
    if (!chapters.has(url)) {
      chapters.set(url, fetch(url).then(async response => {
        if (!response.ok) throw Error("chapter");
        return new DOMParser().parseFromString(await response.text(), "text/html");
      }).catch(error => { chapters.delete(url); throw error; }));
    }
    return chapters.get(url);
  }

  async function source(entry) {
    const article = element("article", null, "source-entry");
    const title = element("h3");
    title.append(link(entry.course + " · " + entry.label, entry.url));
    article.append(title);
    try {
      const url = new URL(entry.url, location.href);
      const doc = await chapter(url.pathname);
      const section = doc.getElementById(decodeURIComponent(url.hash.slice(1)));
      if (!section) throw Error("anchor");
      const body = element("div", null, "note-reading");
      for (const child of section.children) {
        if (!child.classList.contains("theorem-title")) body.append(document.importNode(child, true));
      }
      body.querySelectorAll("script, .permalink, .concept-backlink").forEach(n => n.remove());
      body.querySelectorAll("[id]").forEach(n => n.removeAttribute("id"));
      for (const attr of ["src", "href"]) {
        for (const n of body.querySelectorAll("[" + attr + "]")) {
          n.setAttribute(attr, new URL(n.getAttribute(attr), url).href);
        }
      }
      article.append(body);
    } catch {
      article.append(element("p", entry.text));
    }
    if (entry.scope) article.append(element("p", "适用范围　" + entry.scope, "entry-scope"));
    return article;
  }

  async function render() {
    const version = ++revision;
    const query = input.value.trim();
    const id = location.hash.slice(1);
    results.replaceChildren();
    panel.dispatchEvent(new Event("notes:clear"));
    panel.replaceChildren();
    count.textContent = "";
    more.hidden = true;
    if (!query && !id) return;
    try {
      database ??= load().catch(error => { database = null; throw error; });
      const groups = await database;
      if (version !== revision) return;
      if (id) {
        const group = groups.find(g => g.id === id);
        if (group) {
          const entries = await Promise.all(group.entries.map(source));
          if (version !== revision) return;
          const heading = element("h2", group.title);
          heading.id = id;
          panel.append(heading);
          if (group.description) panel.append(element("p", group.description));
          panel.append(...entries);
          panel.dispatchEvent(new CustomEvent("notes:math", {bubbles: true}));
          return;
        }
      }
      if (!query) return;
      const terms = query.split(/\s+/).map(normalize).filter(Boolean);
      matches = groups.map(group => bestMatch(group, terms)).filter(Boolean).sort((a,b) => b.score - a.score);
      shown = 0;
      count.textContent = matches.length ? matches.length + " 个结果" : "没有找到匹配的条目，试试更短的关键词。";
      moreResults();
    } catch {
      if (version === revision) count.textContent = "搜索数据加载失败，请刷新后重试。";
    }
  }

  function syncQuery() {
    const url = new URL(location.href);
    url.hash = "";
    if (input.value.trim()) url.searchParams.set("q", input.value.trim());
    else url.searchParams.delete("q");
    history.replaceState(null, "", url);
    render();
  }

  byId("conceptForm").addEventListener("submit", event => { event.preventDefault(); syncQuery(); });
  let timer;
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(syncQuery, 100);
  });
  more.addEventListener("click", moreResults);
  window.addEventListener("hashchange", render);
  input.value = new URLSearchParams(location.search).get("q") || "";
  render();
})();
