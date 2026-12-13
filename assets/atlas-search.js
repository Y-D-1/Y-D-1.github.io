// Both search fields use the same index and ranking. Load it only on demand.
let database;
const labels = new Map();

// Only the compiler's static labels contain markup. Search input stays plain text.
export function displayLabel(title) {
  const fragment = document.createDocumentFragment();
  const parts = title.split(" · ");
  for (const [i, part] of parts.entries()) {
    if (i) fragment.append(" · ");
    const key = labels.has(part) ? part : part.replace(/的证明$/, "");
    if (!labels.has(key)) {
      fragment.append(part);
      continue;
    }
    const template = document.createElement("template");
    template.innerHTML = labels.get(key);
    fragment.append(template.content, part.slice(key.length));
  }
  return fragment;
}

export function normalize(text) {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/\s+/gu, "").replace(/[‐‑–—−]/gu, "-");
}

async function load() {
  const response = await fetch("/notes/concepts/data.json");
  if (!response.ok) throw Error("Search index unavailable");
  const {topics, concepts, mathLabels = {}} = await response.json();
  for (const [key, value] of Object.entries(mathLabels)) labels.set(key, value);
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
    hits.push({topic, score, title: topic.title, url: topic.url});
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
      best.title = group.title;
      best.url = terms.every(term => group.titleKey.includes(term)) ? group.atlasUrl : best.entry.atlasUrl;
      hits.push(best);
    }
  }
  return hits.sort((a, b) => b.score - a.score);
}

export async function lookup(query) {
  const terms = query.split(/\s+/).map(normalize).filter(Boolean);
  if (!terms.length) return [];
  database ??= load().catch(error => { database = null; throw error; });
  return search(await database, terms);
}
