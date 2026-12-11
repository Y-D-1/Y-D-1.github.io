(() => {
  "use strict";

  const get = id => document.getElementById(id);
  const input = get("courseSearch");
  const fallback = get("notesList");
  const library = get("library");
  const branchFilter = get("branchFilter");
  const typeLinks = [...document.querySelectorAll(".library-types a")];
  const typeNames = { notes: "笔记", exercises: "习题集", all: "资料" };
  function currentType() {
    const type = new URL(location.href).searchParams.get("type");
    return Object.hasOwn(typeNames, type) ? type : "notes";
  }
  let activeType = currentType();
  const form = get("noteExport");
  const download = get("downloadNotes");
  const kindLabels = {
    definition: "定义", theorem: "定理", lemma: "引理", proposition: "命题",
    corollary: "推论", proof: "证明", example: "例", exercise: "习题",
    remark: "注", axiom: "公理", claim: "断言", conclusion: "结论", warning: "辨误"
  };
  const selected = new Set();
  const courses = [];
  let exporting = false;

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function checkbox(label) {
    const control = el("input");
    control.type = "checkbox";
    control.setAttribute("aria-label", label);
    return control;
  }

  function highlight(link, title, query) {
    const at = title.toLowerCase().indexOf(query);
    link.replaceChildren(title);
    if (at < 0 || !query) return;
    link.replaceChildren(title.slice(0, at), el("mark", title.slice(at, at + query.length)), title.slice(at + query.length));
  }

  function filter() {
    const query = input.value.trim().toLowerCase();
    let count = 0;
    for (const link of typeLinks) {
      if (link.dataset.type === activeType) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    if (library.hidden) {
      for (const row of fallback.querySelectorAll("article")) {
        const link = row.querySelector(".course-title a");
        const type = row.closest("[data-group]")?.dataset.group || "notes";
        row.hidden = (activeType !== "all" && activeType !== type) || !row.textContent.toLowerCase().includes(query);
        if (!row.hidden) count++;
        highlight(link, link.textContent, query);
      }
      for (const group of fallback.querySelectorAll("[data-group]")) {
        group.hidden = !group.querySelector("article:not([hidden])");
      }
    } else {
      for (const c of courses) {
        const matchedCourse = [c.title, c.branch, c.year].join(" ").toLowerCase().includes(query);
        let matchedChapter = false;
        for (const item of c.chapters) {
          const hit = item.label.toLowerCase().includes(query);
          item.row.hidden = !matchedCourse && !hit;
          if (hit) matchedChapter = true;
          highlight(item.link, item.label, query);
        }
        c.row.hidden = (activeType !== "all" && c.type !== activeType) || (branchFilter.value && branchFilter.value !== c.branch) || !(matchedCourse || matchedChapter);
        if (!c.row.hidden) count++;
        if (query && matchedChapter && !matchedCourse) c.details.open = true;
        highlight(c.link, c.title, query);
      }
      for (const group of get("courseGroups").children) {
        group.hidden = !group.querySelector(".library-course:not([hidden])");
      }
      get("emptyCourses").hidden = count > 0;
    }
    get("clearSearch").hidden = !input.value;
    get("searchResults").textContent = query || branchFilter.value
      ? "找到 " + count + " 份" + typeNames[activeType] + "。"
      : "共 " + count + " 份" + typeNames[activeType] + "。";
  }

  function kinds() {
    return new Set(Array.from(get("kindOptions").querySelectorAll("input:checked"), box => box.value));
  }

  function updateSelection() {
    let chosenCourses = 0;
    const chips = document.createDocumentFragment();
    for (const c of courses) {
      let count = 0;
      for (const item of c.chapters) {
        item.box.checked = selected.has(item.url);
        if (item.box.checked) count++;
      }
      c.box.checked = count > 0 && count === c.chapters.length;
      c.box.indeterminate = count > 0 && count < c.chapters.length;
      if (count) {
        chosenCourses++;
        const chip = el("button", c.title + " ×");
        chip.type = "button";
        chip.disabled = exporting;
        chip.setAttribute("aria-label", "移除已选资料：" + c.title);
        chip.addEventListener("click", () => {
          for (const item of c.chapters) selected.delete(item.url);
          get("exportMessage").textContent = "";
          updateSelection();
          const next = get("selectedCourses").querySelector("button")
            || (c.row.hidden ? typeLinks.find(link => link.dataset.type === activeType) : c.box);
          next.focus();
        });
        chips.append(chip);
      }
    }
    get("selectedCourses").replaceChildren(chips);
    const partial = form.elements.scope.value === "selected";
    get("kindPicker").hidden = !partial;
    get("selectionCount").textContent = selected.size
      ? "已选 " + chosenCourses + " 份资料，" + selected.size + " 个章节" : "尚未选择章节";
    get("resetSelection").disabled = !selected.size || exporting;
    download.disabled = exporting || !selected.size || (partial && !kinds().size);
  }

  function choose(url, add) {
    if (add) selected.add(url);
    else selected.delete(url);
  }

  function courseEntry(course) {
    const c = { ...course, type: course.type || "notes" };
    c.row = el("article", undefined, "library-course");
    c.row.dataset.type = c.type;
    const head = el("div", undefined, "library-course-head");
    c.box = checkbox("选择整本：" + c.title);
    const title = el("h3");
    c.link = el("a", c.title);
    c.link.href = "/notes/" + encodeURIComponent(c.slug) + "/";
    title.append(c.link);
    head.append(c.box, title, el("span", String(c.year || "")));
    c.details = el("details");
    const list = el("ul", undefined, "library-chapters");
    c.chapters = course.chapters.map(chapter => {
      const item = { ...chapter, url: new URL(chapter.url, location.href).href };
      if (new URL(item.url).origin !== location.origin) throw Error("章节不在本站");
      item.label = /^\d+$/.test(String(item.number)) && !/^第.+章/.test(item.title)
        ? "第 " + item.number + " 章　" + item.title : item.title;
      item.row = el("li");
      item.box = checkbox("选择章节：" + item.title);
      item.link = el("a", item.label);
      item.link.href = item.url;
      item.box.addEventListener("change", () => {
        choose(item.url, item.box.checked);
        get("exportMessage").textContent = "";
        updateSelection();
      });
      item.row.append(item.box, item.link);
      list.append(item.row);
      return item;
    });
    c.details.append(el("summary", "章节目录（" + c.chapters.length + "）"), list);
    c.row.append(head, c.details);
    c.box.addEventListener("change", () => {
      for (const item of c.chapters) choose(item.url, c.box.checked);
      get("exportMessage").textContent = "";
      updateSelection();
    });
    return c;
  }

  async function loadLibrary() {
    const res = await fetch("/notes/catalog.json");
    if (!res.ok) throw Error("课程目录加载失败");
    const catalog = await res.json();
    if (!catalog.courses?.length) throw Error("课程目录为空");
    const groups = new Map();
    for (const course of catalog.courses) {
      if (!course.chapters?.length) throw Error("缺少章节目录");
      const c = courseEntry(course);
      if (!groups.has(c.branch)) {
        const group = el("section", undefined, "library-branch");
        group.append(el("h2", c.branch));
        groups.set(c.branch, group);
        branchFilter.add(new Option(c.branch, c.branch));
      }
      groups.get(c.branch).append(c.row);
      courses.push(c);
    }
    get("courseGroups").append(...groups.values());
    for (const [kind, text] of Object.entries(kindLabels)) {
      const label = el("label");
      const box = checkbox(text);
      box.value = kind;
      box.checked = kind === "theorem" || kind === "definition";
      label.append(box, text);
      get("kindOptions").append(label);
    }
    fallback.hidden = true;
    library.hidden = false;
    filter();
    updateSelection();
  }

  function excerpt(article, requested, withProof) {
    const all = Array.from(article.querySelectorAll(".theorem-block[data-kind]"));
    const keep = new Set(all.filter(block => requested.has(block.dataset.kind)));
    if (withProof) for (const block of [...keep]) {
      let next = block.nextElementSibling;
      while (next?.matches("p") && !next.textContent.trim() && !next.children.length) next = next.nextElementSibling;
      if (next?.matches('.theorem-block[data-kind="proof"]')) keep.add(next);
    }
    if (!keep.size) return null;
    const result = article.cloneNode(false);
    const chapterHeading = article.querySelector("h2");
    if (chapterHeading) result.append(chapterHeading.cloneNode(true));
    const trail = [];
    const used = new Set();
    for (const node of article.querySelectorAll("h3,h4,h5,h6,.theorem-block[data-kind]")) {
      if (node.matches("h3,h4,h5,h6")) {
        if (node.closest(".theorem-block")) continue;
        const level = Number(node.tagName.slice(1));
        while (trail.length && Number(trail.at(-1).tagName.slice(1)) >= level) trail.pop();
        trail.push(node);
      } else if (keep.has(node)) {
        let ancestor = node.parentElement.closest(".theorem-block");
        while (ancestor && !keep.has(ancestor)) ancestor = ancestor.parentElement.closest(".theorem-block");
        if (ancestor) continue;
        for (const heading of trail) if (!used.has(heading)) {
          result.append(heading.cloneNode(true));
          used.add(heading);
        }
        const copy = node.cloneNode(true);
        if (!withProof && !requested.has("proof")) copy.querySelectorAll('.theorem-block[data-kind="proof"]').forEach(proof => proof.remove());
        result.append(copy);
      }
    }
    return result;
  }

  async function readChapter(course, chapter, requested, withProof) {
    const res = await fetch(chapter.url);
    if (!res.ok) throw Error("无法读取《" + course.title + "》的“" + chapter.title + "”");
    const doc = new DOMParser().parseFromString(await res.text(), "text/html");
    const article = doc.querySelector("article.note-reading");
    if (!article) throw Error("章节缺少正文：" + chapter.title);
    const content = requested ? excerpt(article, requested, withProof) : article;
    if (!content) return null;
    return { course, chapter, content, url: res.url, prefix: course.slug + "-c" + (course.chapters.indexOf(chapter) + 1) };
  }

  const exportCSS = `
    :root{color-scheme:light;--paper:#fff;--ink:#000;--line:var(--ink)}
    @media(prefers-color-scheme:dark){:root{color-scheme:dark;--paper:#171819;--ink:#fff}}
    :root:has(#export-light:checked){color-scheme:light;--paper:#fff;--ink:#000}
    :root:has(#export-dark:checked){color-scheme:dark;--paper:#171819;--ink:#fff}
    .theme-choice{border:0;margin:0 0 1.2rem;padding:0;font:1rem/1.6 system-ui,sans-serif}
    .theme-choice legend{font-weight:600}.theme-choice label{display:inline-flex;align-items:center;gap:.3rem;margin-right:1rem;cursor:pointer}
    .theme-choice input{accent-color:var(--ink)}
    *{box-sizing:border-box}body{max-width:56rem;margin:0 auto;padding:2rem clamp(1.2rem,4vw,3rem);
      background:var(--paper);color:var(--ink);font:1.06rem/1.85 "Songti SC","Noto Serif CJK SC",serif;overflow-wrap:break-word}
    h1,h2,h3,h4{line-height:1.4}h1{font-size:2rem}h2{margin-top:2.5rem}a{color:inherit;text-underline-offset:.2em}
    nav{padding-bottom:1.5rem;border-bottom:1px solid var(--line)}nav ul{margin-block:.25rem .8rem}
    article{margin-block:1rem 3rem}.course-heading{padding-top:1rem;border-top:1px solid var(--line)}
    .theorem-block{color:var(--ink);padding-block:.12rem;margin:1.35rem 0}
    .theorem-block:not([data-kind="proof"]){border-inline-start:1px solid currentColor;padding-inline:1rem}
    .theorem-title{font-weight:bold}
    math{font-family:"Latin Modern Math",math}
    .math.display{display:block;max-width:100%;overflow-x:auto;padding-block:.25rem}
    .math.display math{width:max-content;min-width:100%}
    .math.inline{display:inline;overflow:visible;vertical-align:baseline}
    .math.inline.math-wide{display:block;max-width:100%;overflow-x:auto;overflow-y:hidden;padding-block:.35em}
    .math.inline.math-wide math{width:max-content}
    img,svg{max-width:100%;height:auto}table{display:block;overflow:auto;border-collapse:collapse}th,td{padding:.25rem .5rem}
    figure{margin:1rem auto}figcaption{color:inherit}@media print{:root{--ink:#000!important;--line:#000!important}.theme-choice{display:none}body{max-width:none;padding:0;background:white;color:black}}
  `;

  function dataURI(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(Error("图片编码失败"));
      reader.readAsDataURL(blob);
    });
  }

  async function embedImage(img, baseURL, cache) {
    const url = new URL(img.getAttribute("src"), baseURL);
    img.removeAttribute("srcset");
    if (url.protocol === "data:") return;
    if (url.origin !== location.origin) throw Error("章节包含无法离线保存的外部图片");
    if (!cache.has(url.href)) cache.set(url.href, (async () => {
      const res = await fetch(url);
      if (!res.ok) throw Error("无法保存图片：" + url.pathname.split("/").pop());
      return dataURI(await res.blob());
    })());
    img.removeAttribute("loading");
    img.src = await cache.get(url.href);
  }

  function buildAnchors(pages) {
    const targets = new Map();
    const courseRefs = new Map();
    for (const page of pages) {
      const { chapter, content, prefix } = page;
      const bases = new Set([new URL(chapter.url).href.split("#")[0], page.url.split("#")[0]]);
      // Directory URLs and explicit index.html are equivalent on GitHub Pages.
      for (const base of [...bases]) {
        if (base.endsWith("/")) bases.add(base + "index.html");
        if (base.endsWith("/index.html")) bases.add(base.slice(0, -"index.html".length));
      }
      for (const base of bases) targets.set(base, prefix);
      const ids = new Map();
      for (const node of [content, ...content.querySelectorAll("[id]")]) {
        const id = node.getAttribute("id");
        if (!id) continue;
        const next = node === content ? prefix : prefix + "--" + id;
        ids.set(id, next);
        const rootKey = "/notes/" + page.course.slug + "/#" + id;
        courseRefs.set(rootKey, courseRefs.has(rootKey) ? null : next);
        for (const base of bases) targets.set(base + "#" + id, next);
        node.id = next;
      }
      content.id = prefix;
      for (const attr of ["aria-labelledby", "aria-describedby", "headers"]) {
        for (const node of content.querySelectorAll("[" + attr + "]")) {
          const revised = node.getAttribute(attr).split(/\s+/).map(id => ids.get(id)).filter(Boolean);
          if (revised.length) node.setAttribute(attr, revised.join(" "));
          else node.removeAttribute(attr);
        }
      }
    }
    return { targets, courseRefs };
  }

  // This function is embedded in the downloaded file and has no external dependencies.
  function fitExportMath() {
    const spans = Array.from(document.querySelectorAll(".math.inline"));
    if (!spans.length) return;
    let bodyWidth;
    function fit() {
      const widths = new Map();
      const wide = spans.map(span => {
        const math = span.querySelector("math");
        if (!math) return false;
        const container = span.closest("p,li,td,th,h2,h3,h4,h5,article") || document.body;
        if (!widths.has(container)) {
          const s = getComputedStyle(container);
          widths.set(container, container.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight));
        }
        return math.getBoundingClientRect().width > widths.get(container) + 1;
      });
      for (let i = 0; i < spans.length; i++) spans[i].classList.toggle("math-wide", wide[i]);
    }
    if (document.fonts) document.fonts.ready.then(fit);
    if (window.ResizeObserver) {
      new ResizeObserver(() => {
        const width = document.body.clientWidth;
        if (width === bodyWidth) return;
        bodyWidth = width;
        fit();
      }).observe(document.body);
    } else {
      window.addEventListener("resize", fit);
    }
    fit();
  }

  async function standalone(pages) {
    const doc = document.implementation.createHTMLDocument("课程资料选集");
    doc.documentElement.lang = "zh-CN";
    const charset = el("meta"); charset.setAttribute("charset", "utf-8");
    const viewport = el("meta"); viewport.name = "viewport"; viewport.content = "width=device-width, initial-scale=1";
    doc.head.prepend(charset, viewport);
    let noteStyles = exportCSS;
    if (pages.some(page => page.content.querySelector("math"))) {
      const [fontResponse, licenseResponse] = await Promise.all([
        fetch("/assets/fonts/latinmodern-math.woff2"), fetch("/assets/fonts/GUST-FONT-LICENSE.txt")
      ]);
      if (!fontResponse.ok || !licenseResponse.ok) throw Error("无法保存数学字体及许可");
      const notice = doc.createElement("template");
      notice.id = "latin-modern-math-license";
      notice.content.append(doc.createTextNode("Latin Modern Math\n" + await licenseResponse.text()));
      doc.head.append(notice);
      const fontURL = await dataURI(new Blob([await fontResponse.arrayBuffer()], { type: "font/woff2" }));
      noteStyles = '@font-face{font-family:"Latin Modern Math";src:url("' + fontURL + '") format("woff2");font-style:normal;font-weight:normal;font-display:swap}\n' + noteStyles;
    }
    doc.head.append(el("style", noteStyles));
    const toc = el("nav"); toc.setAttribute("aria-label", "目录");
    const themes = el("fieldset", undefined, "theme-choice");
    themes.append(el("legend", "阅读模式"));
    let initial = "auto";
    try {
      const saved = localStorage.getItem("site-theme");
      if (saved === "light" || saved === "dark") initial = saved;
    } catch { /* A standalone download can still follow the system appearance. */ }
    for (const [value, text] of [["auto", "跟随系统"], ["light", "日间"], ["dark", "夜间"]]) {
      const label = el("label");
      const radio = el("input");
      radio.type = "radio";
      radio.name = "export-theme";
      radio.id = "export-" + value;
      radio.defaultChecked = value === initial;
      label.append(radio, text);
      themes.append(label);
    }
    doc.body.append(el("h1", "课程资料选集"), themes, toc);
    const { targets, courseRefs } = buildAnchors(pages);
    const images = new Map();
    let previous, list;
    for (const { course, chapter, content, url, prefix } of pages) {
      if (course !== previous) {
        toc.append(el("strong", course.title));
        list = el("ul"); toc.append(list);
        doc.body.append(el("h2", course.title, "course-heading"));
        previous = course;
      }
      const entry = el("li");
      const jump = el("a", chapter.label); jump.href = "#" + encodeURIComponent(prefix);
      entry.append(jump); list.append(entry);
      content.querySelectorAll("script, iframe, link, object, embed, form, source").forEach(node => node.remove());
      for (const a of content.querySelectorAll("[href]")) {
        const dest = new URL(a.getAttribute("href"), url);
        let fragment;
        try { fragment = decodeURIComponent(dest.hash.slice(1)); } catch { fragment = dest.hash.slice(1); }
        const key = dest.href.split("#")[0] + (fragment ? "#" + fragment : "");
        const rootPath = dest.pathname.replace(/(?:index\.html)?$/, "").replace(/\/?$/, "/");
        const linked = targets.get(key) || (dest.origin === location.origin && courseRefs.get(rootPath + "#" + fragment));
        if (linked) a.setAttribute("href", "#" + encodeURIComponent(linked));
        else if (dest.origin === location.origin) {
          // References outside this selection stay readable in the offline document.
          a.removeAttribute("href"); a.setAttribute("title", "引用内容未收录在此选集");
        } else if (["https:", "http:", "mailto:"].includes(dest.protocol)) a.setAttribute("href", dest.href);
        else a.removeAttribute("href");
      }
      await Promise.all(Array.from(content.querySelectorAll("img[src]"), img => embedImage(img, url, images)));
      doc.body.append(content);
    }
    doc.body.append(el("script", "(" + fitExportMath.toString() + ")();"));
    return "<!doctype html>\n" + doc.documentElement.outerHTML;
  }

  async function exportNotes(event) {
    event.preventDefault();
    if (download.disabled) return;
    const requested = form.elements.scope.value === "full" ? null : kinds();
    const withProof = get("attachProof").checked;
    const queue = courses.flatMap(c => c.chapters.filter(ch => selected.has(ch.url)).map(ch => [c, ch]));
    exporting = true;
    updateSelection();
    const message = get("exportMessage");
    try {
      const pages = [];
      for (let index = 0; index < queue.length; index++) {
        message.textContent = "正在整理章节 " + (index + 1) + " / " + queue.length;
        const page = await readChapter(...queue[index], requested, withProof);
        if (page) pages.push(page);
      }
      if (!pages.length) { message.textContent = "所选章节没有这一类型的条目，请调整选择。"; return; }
      message.textContent = "正在保存公式和插图…";
      const html = await standalone(pages);
      const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
      const link = el("a");
      link.href = url; link.download = "课程资料选集.html";
      document.body.append(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      message.textContent = "已生成离线资料，包含 " + pages.length + " 个章节。";
    } catch (err) {
      message.textContent = "导出失败。" + err.message + "。请重试。";
    } finally {
      exporting = false;
      updateSelection();
    }
  }

  for (const link of typeLinks) {
    const type = link.dataset.type;
    const url = new URL(location.href);
    url.hash = "";
    if (type === "notes") url.searchParams.delete("type");
    else url.searchParams.set("type", type);
    link.href = url.href;
    link.addEventListener("click", event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (activeType === type) return;
      history.pushState(null, "", link.href);
      activeType = type;
      filter();
    });
  }
  addEventListener("popstate", () => { activeType = currentType(); filter(); });
  input.addEventListener("input", filter);
  get("clearSearch").addEventListener("click", () => { input.value = ""; filter(); input.focus(); });
  branchFilter.addEventListener("change", filter);
  form.addEventListener("change", () => { get("exportMessage").textContent = ""; updateSelection(); });
  get("resetSelection").addEventListener("click", () => { selected.clear(); get("exportMessage").textContent = ""; updateSelection(); });
  form.addEventListener("submit", exportNotes);
  filter();
  loadLibrary().catch(() => { get("searchResults").textContent = "导出目录暂时不可用，可继续搜索和阅读下方资料。"; });
})();
