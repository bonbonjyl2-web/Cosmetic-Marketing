// 다국어 웹 교재 정적 사이트 빌더
// content/<lang>/*.md  →  _build/html/<lang>/<slug>/index.html
// BOOK=<폴더명> 으로 실행하면 books/<폴더명>/ 의 교재를 _build/html/<폴더명>/ 에 빌드한다.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Marked } from "marked";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BOOK = (process.env.BOOK || "").replace(/[^\w-]/g, "");
const BOOK_ROOT = BOOK ? path.join(ROOT, "books", BOOK) : ROOT;
const OUT = path.join(ROOT, "_build", "html", BOOK);
const config = JSON.parse(fs.readFileSync(path.join(BOOK_ROOT, "site.config.json"), "utf8"));
const BASE = (process.env.BASE_URL || config.basePath || "/").replace(/\/?$/, "/") + (BOOK ? BOOK + "/" : "");
const DEFAULT = config.defaultLang;
const ASSET_VERSION = Date.now().toString(36);

/* ---------- 유틸리티 ---------- */
const esc = (s = "") =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = (tpl, vars) => tpl.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };
const stripTags = (html) =>
  html
    .replace(/<button[\s\S]*?<\/button>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#?\w+);/g, (m, e) => ENT[e] ?? (e[0] === "#" ? String.fromCodePoint(parseInt(e.slice(1))) : m))
    .replace(/\s+/g, " ")
    .trim();
const url = (...parts) => BASE + parts.filter(Boolean).join("/") + (parts.length ? "/" : "");

function slugify(text, used) {
  let base =
    stripTags(text)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, "")
      .trim()
      .replace(/\s+/g, "-") || "section";
  let id = base, i = 2;
  while (used.has(id)) id = `${base}-${i++}`;
  used.add(id);
  return id;
}

function parseFrontmatter(src) {
  const m = src.match(/^﻿?---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { meta: {}, body: src };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^(\w+)\s*:\s*(.*)$/);
    if (kv) meta[kv[1]] = kv[2].replace(/^["']|["']$/g, "");
  }
  return { meta, body: src.slice(m[0].length) };
}

// MyST 스타일 지시문 ```{note} 제목 ... ``` 을 콜아웃 박스로 변환
const ADMONITIONS = ["note", "tip", "hint", "important", "warning", "caution", "attention", "seealso", "example"];
function preprocessDirectives(src) {
  const re = /^(`{3,}|:{3,})\{([a-z]+)\}[ \t]*(.*)\r?\n([\s\S]*?)\r?\n\1[ \t]*$/gm;
  let prev;
  do {
    prev = src;
    src = src.replace(re, (all, _fence, kind, title, body) => {
      if (!ADMONITIONS.includes(kind)) return all;
      const t = title.trim();
      return `<div class="callout callout-${kind}">\n${t ? `<p class="callout-title">${esc(t)}</p>\n` : ""}\n${body}\n\n</div>`;
    });
  } while (src !== prev);
  return src;
}

function readingMinutes(text, lang) {
  if (lang === "en") return Math.max(1, Math.round(text.split(/\s+/).length / 220));
  const chars = text.replace(/\s/g, "").length;
  return Math.max(1, Math.round(chars / (lang === "zh" ? 400 : 500)));
}

/* ---------- 마크다운 렌더링 ---------- */
function render(src, lang) {
  const { meta, body } = parseFrontmatter(src);
  const used = new Set();
  const headings = [];
  let title = meta.title || "";
  const marked = new Marked({ gfm: true });
  marked.use({
    renderer: {
      heading({ tokens, depth, text }) {
        const inner = this.parser.parseInline(tokens);
        if (depth === 1) {
          if (!title) title = stripTags(inner);
          return ""; // 제목은 페이지 헤더에서 별도로 렌더링
        }
        const id = slugify(text, used);
        if (depth <= 3) headings.push({ depth, id, text: stripTags(inner) });
        return `<h${depth} id="${id}"><a class="anchor" href="#${id}" aria-hidden="true">#</a>${inner}</h${depth}>\n`;
      },
      code({ text, lang: codeLang }) {
        const l = (codeLang || "").split(/\s/)[0];
        return `<div class="code-block"><button class="copy-btn" type="button" data-copy>COPY</button><pre><code${
          l ? ` class="language-${esc(l)}"` : ""
        }>${esc(text)}</code></pre></div>\n`;
      },
      table(token) {
        return `<div class="table-wrap">${this.constructor.prototype.table.call(this, token)}</div>`;
      },
      link({ href, title: t, tokens }) {
        const inner = this.parser.parseInline(tokens);
        // 원고 내부 링크(weekNN_xxx.md, ./weekNN.md)를 사이트 경로로 변환
        const m = href && href.match(/^(?:\.\/)?(week\d+)[^/]*\.md(#.*)?$/);
        if (m) href = url(lang, m[1]) + (m[2] || "");
        const ext = /^https?:\/\//.test(href);
        return `<a href="${esc(href)}"${t ? ` title="${esc(t)}"` : ""}${ext ? ' target="_blank" rel="noopener"' : ""}>${inner}</a>`;
      },
      image({ href, title: t, text }) {
        return `<figure><img src="${esc(href)}" alt="${esc(text)}" loading="lazy">${
          t || text ? `<figcaption>${esc(t || text)}</figcaption>` : ""
        }</figure>`;
      },
    },
  });

  const tokens = marked.lexer(preprocessDirectives(body));
  // "단위 수업 / AL 실무 프로젝트 / AI 적용" 제목을 만나면 해당 섹션을 카드로 묶는다
  const kinds = config.languages.find((l) => l.code === lang).sectionKinds;
  const kindOf = (t) => {
    const s = t.text.trim();
    for (const [k, names] of Object.entries(kinds)) if (names.some((n) => s.replace(/^[\d.\s]+/, "").startsWith(n))) return k;
    return null;
  };
  let html = "", buf = [], current = null;
  const flush = () => {
    if (!buf.length) return;
    buf.links = tokens.links;
    const inner = marked.parser(buf);
    html += current ? `<section class="kind kind-${current.kind}">${inner}</section>\n` : inner;
    buf = [];
  };
  for (const t of tokens) {
    if (t.type === "heading") {
      const k = t.depth >= 2 ? kindOf(t) : null;
      if (k || (current && t.depth <= current.depth)) {
        flush();
        current = k ? { kind: k, depth: t.depth } : null;
      }
    }
    if (t.type === "hr" && current) continue; // 카드 내부 구분선은 생략
    buf.push(t);
  }
  flush();
  html = html.replace(/>COPY</g, `>${esc(config.languages.find((l) => l.code === lang).ui.copy)}<`);
  // 빈 구분선 연속 제거
  html = html.replace(/(<hr>\s*){2,}/g, "<hr>\n").replace(/^\s*<hr>\s*/, "");
  return { title, meta, html, headings };
}

function summaryFrom(html) {
  const m = html.match(/^\s*<p>([\s\S]*?)<\/p>/);
  return m ? stripTags(m[1]) : "";
}

/* ---------- 템플릿 ---------- */
const ICONS = {
  lesson: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/></svg>',
  project: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><circle cx="17" cy="9.5" r="2.4"/><path d="M3 20c.6-3.4 3-5.5 6-5.5s5.4 2.1 6 5.5M15 15.2c2.6-.3 5 1.3 5.6 4.8"/></svg>',
  ai: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l1.9 5.6 5.6 1.9-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>',
};
const SVG = {
  menu: '<svg viewBox="0 0 24 24"><path d="M3 6h18M3 12h18M3 18h18"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>',
  globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z"/></svg>',
  sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  moon: '<svg viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  arrowL: '<svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>',
  arrowR: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
};

function head({ L, pageTitle, description, slug }) {
  const alt = config.languages
    .map((l) => `<link rel="alternate" hreflang="${l.htmlLang}" href="${url(l.code, slug)}">`)
    .join("\n  ");
  return `<!DOCTYPE html>
<html lang="${L.htmlLang}" data-lang="${L.code}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(pageTitle)}</title>
  <meta name="description" content="${esc(description)}">
  <meta property="og:title" content="${esc(pageTitle)}">
  <meta property="og:description" content="${esc(description)}">
  <meta name="theme-color" content="#b8475f">
  ${alt}
  <link rel="icon" href="${BASE}assets/favicon.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
  ${L.code === "zh" ? '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@fontsource/noto-sans-sc@5/chinese-simplified-400.css"><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@fontsource/noto-sans-sc@5/chinese-simplified-700.css">' : ""}
  <link rel="stylesheet" href="${BASE}assets/style.css?v=${ASSET_VERSION}">
  <script>(function(){try{var t=localStorage.getItem("theme");if(t)document.documentElement.dataset.theme=t;localStorage.setItem("lang","${L.code}")}catch(e){}})();</script>
</head>`;
}

function topbar({ L, slug }) {
  const langs = config.languages
    .map(
      (l) =>
        `<a href="${url(l.code, slug)}" lang="${l.htmlLang}" hreflang="${l.htmlLang}"${
          l.code === L.code ? ' aria-current="true"' : ""
        }><span class="lang-short">${esc(l.short)}</span>${esc(l.label)}</a>`
    )
    .join("");
  return `<header class="topbar">
  <div class="topbar-inner">
    <button class="icon-btn only-mobile" type="button" data-nav-toggle aria-label="${esc(L.ui.menu)}">${SVG.menu}</button>
    <a class="brand" href="${url(L.code)}"><span class="brand-mark" aria-hidden="true"></span><span class="brand-text">${esc(L.title)}</span></a>
    <div class="topbar-actions">
      <button class="search-trigger" type="button" data-search-open aria-label="${esc(L.ui.search)}">${SVG.search}<span>${esc(L.ui.search)}</span><kbd>/</kbd></button>
      <div class="lang-switch" role="group" aria-label="${esc(L.ui.language)}">${SVG.globe}${langs}</div>
      <button class="icon-btn" type="button" data-theme-toggle aria-label="${esc(L.ui.theme)}"><span class="i-sun">${SVG.sun}</span><span class="i-moon">${SVG.moon}</span></button>
    </div>
  </div>
  <div class="progress" aria-hidden="true"><span></span></div>
</header>`;
}

function sidebar({ L, pages, activeSlug }) {
  const items = pages
    .map(
      (p) => `<li><a href="${url(L.code, p.slug)}"${p.slug === activeSlug ? ' aria-current="page"' : ""}>
        <span class="wk">${String(p.week).padStart(2, "0")}</span><span class="nm">${esc(p.shortTitle)}</span></a></li>`
    )
    .join("\n");
  return `<aside class="sidebar" id="sidebar">
  <nav aria-label="${esc(L.ui.contents)}">
    <a class="side-home${activeSlug ? "" : " is-active"}" href="${url(L.code)}">${esc(L.ui.home)}</a>
    <p class="side-label">${esc(L.ui.contents)}</p>
    <ol class="side-list">${items}</ol>
  </nav>
</aside>
<div class="scrim" data-nav-close></div>`;
}

function searchDialog(L) {
  return `<dialog class="search-dialog" id="search">
  <div class="search-box">
    <label>${SVG.search}<input type="search" placeholder="${esc(L.ui.searchPlaceholder)}" autocomplete="off" data-search-input></label>
    <ul class="search-results" data-search-results data-empty="${esc(L.ui.noResults)}"></ul>
  </div>
</dialog>`;
}

function footer(L) {
  return `<footer class="site-footer"><div>${esc(L.ui.footer)} · © ${new Date().getFullYear()}</div>
  <div class="footer-langs">${config.languages.map((l) => `<span>${esc(l.label)}</span>`).join("")}</div></footer>
<script>window.__SITE__=${JSON.stringify({ base: BASE, lang: L.code, copied: L.ui.copied })};</script>
<script src="${BASE}assets/app.js?v=${ASSET_VERSION}" defer></script>
</body>
</html>`;
}

function chapterPage({ L, page, pages, idx }) {
  const prev = pages[idx - 1], next = pages[idx + 1];
  const toc = page.headings.filter((h) => h.depth <= 3);
  const navCard = (p, dir) =>
    p
      ? `<a class="pn pn-${dir}" href="${url(L.code, p.slug)}"><span class="pn-label">${dir === "prev" ? SVG.arrowL : ""}${esc(
          dir === "prev" ? L.ui.prev : L.ui.next
        )}${dir === "next" ? SVG.arrowR : ""}</span><span class="pn-title">${esc(fmt(L.ui.week, { n: p.week }))} · ${esc(
          p.shortTitle
        )}</span></a>`
      : "<span></span>";
  return `${head({ L, pageTitle: `${page.title} | ${L.title}`, description: page.summary || L.subtitle, slug: page.slug })}
<body class="page-chapter">
${topbar({ L, slug: page.slug })}
<div class="layout">
${sidebar({ L, pages, activeSlug: page.slug })}
<main class="content" id="main">
  <article class="chapter">
    <header class="chapter-head">
      <div class="eyebrow"><span class="week-pill">${esc(fmt(L.ui.week, { n: page.week }))}</span><span class="meta">${esc(
        fmt(L.ui.readingTime, { n: page.minutes })
      )}</span></div>
      <h1>${esc(page.shortTitle)}</h1>
      ${page.summary ? `<p class="lede">${esc(page.summary)}</p>` : ""}
    </header>
    ${page.fallback ? `<div class="callout callout-fallback"><p>${esc(L.ui.fallback)}</p></div>` : ""}
    <div class="prose"${page.fallback ? ` lang="${config.languages.find((l) => l.code === DEFAULT).htmlLang}"` : ""}>
${page.bodyHtml}
    </div>
    <nav class="prev-next">${navCard(prev, "prev")}${navCard(next, "next")}</nav>
  </article>
  ${
    toc.length
      ? `<aside class="toc"><p class="side-label">${esc(L.ui.onThisPage)}</p><ul>${toc
          .map((h) => `<li class="d${h.depth}"><a href="#${h.id}">${esc(h.text)}</a></li>`)
          .join("")}</ul></aside>`
      : ""
  }
</main>
</div>
${searchDialog(L)}
${footer(L)}`;
}

function homePage({ L, pages, intro }) {
  const cards = pages
    .map(
      (p) => `<a class="week-card" href="${url(L.code, p.slug)}">
      <span class="wc-num">${String(p.week).padStart(2, "0")}</span>
      <span class="wc-label">${esc(fmt(L.ui.week, { n: p.week }))}</span>
      <span class="wc-title">${esc(p.shortTitle)}</span>
      ${p.summary ? `<span class="wc-desc">${esc(p.summary)}</span>` : ""}
      <span class="wc-tags">${p.kinds.map((k) => `<i class="tag tag-${k}">${esc(L.ui[k])}</i>`).join("")}</span>
    </a>`
    )
    .join("\n");
  const pillar = (k) => `<div class="pillar pillar-${k}"><span class="pillar-icon">${ICONS[k]}</span><div><strong>${esc(
    L.ui[k]
  )}</strong><p>${esc(L.ui[k + "Desc"])}</p></div></div>`;
  return `${head({ L, pageTitle: L.title, description: L.subtitle, slug: "" })}
<body class="page-home">
${topbar({ L, slug: "" })}
<div class="layout">
${sidebar({ L, pages, activeSlug: "" })}
<main class="content" id="main">
  <div class="home">
    <section class="hero">
      <div class="hero-text">
        <span class="badge">${esc(L.badge)}</span>
        <h1>${esc(L.title)}</h1>
        <p class="lede">${esc(L.subtitle)}</p>
        <div class="hero-cta"><a class="btn btn-primary" href="${url(L.code, pages[0].slug)}">${esc(L.ui.start)}${SVG.arrowR}</a>
        <button class="btn btn-ghost" type="button" data-search-open>${SVG.search}${esc(L.ui.search)}</button></div>
      </div>
      <div class="hero-art" aria-hidden="true"><span class="blob b1"></span><span class="blob b2"></span><span class="blob b3"></span>
        <div class="bottle"><span class="cap"></span><span class="body"><em>${esc(L.short)}</em></span></div></div>
    </section>
    <section class="pillars" aria-label="${esc(L.ui.structure)}">
      <p class="section-label">${esc(L.ui.structure)}</p>
      <div class="pillar-row">${pillar("lesson")}${pillar("project")}${pillar("ai")}</div>
    </section>
    ${intro ? `<section class="prose home-intro">${intro}</section>` : ""}
    <section class="syllabus">
      <h2 class="section-title">${esc(L.ui.syllabus)}</h2>
      <div class="week-grid">${cards}</div>
    </section>
  </div>
</main>
</div>
${searchDialog(L)}
${footer(L)}`;
}

/* ---------- 빌드 ---------- */
function write(rel, content) {
  const file = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

const WEEK_PREFIX = /^\s*(?:\d+\s*(?:주차|회차)|week\s*\d+\s*[:.\-–—]?|session\s*\d+\s*[:.\-–—]?|第\s*\d+\s*(?:周|次课))\s*/i;

function build() {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.cpSync(path.join(ROOT, "assets"), path.join(OUT, "assets"), { recursive: true });
  const report = [];

  for (const L of config.languages) {
    const pages = [];
    for (const ch of config.chapters) {
      let file = path.join(BOOK_ROOT, "content", L.code, `${ch.slug}.md`);
      let fallback = false, renderLang = L.code;
      if (!fs.existsSync(file)) {
        file = path.join(BOOK_ROOT, "content", DEFAULT, `${ch.slug}.md`);
        fallback = true;
        renderLang = DEFAULT;
      }
      if (!fs.existsSync(file)) continue;
      const r = render(fs.readFileSync(file, "utf8"), renderLang);
      const shortTitle = r.title.replace(WEEK_PREFIX, "").trim() || r.title;
      const kinds = [...new Set([...r.html.matchAll(/class="kind kind-(\w+)"/g)].map((m) => m[1]))];
      pages.push({
        ...ch,
        title: r.title,
        shortTitle,
        summary: r.meta.description || summaryFrom(r.html),
        bodyHtml: r.meta.description ? r.html : r.html.replace(/^\s*<p>[\s\S]*?<\/p>/, ""),
        headings: r.headings,
        minutes: readingMinutes(stripTags(r.html), renderLang),
        kinds,
        fallback,
      });
      if (fallback) report.push(`${L.code}/${ch.slug}: fallback → ${DEFAULT}`);
    }

    pages.forEach((page, idx) => write(`${L.code}/${page.slug}/index.html`, chapterPage({ L, page, pages, idx })));

    const introFile = path.join(BOOK_ROOT, "content", L.code, "index.md");
    const intro = fs.existsSync(introFile) ? render(fs.readFileSync(introFile, "utf8"), L.code).html.replace(/<!--[\s\S]*?-->/g, "").trim() : "";
    write(`${L.code}/index.html`, homePage({ L, pages, intro }));

    // 검색 색인
    const index = pages.flatMap((p) => {
      const parts = p.bodyHtml.split(/(?=<h[23] id=")/);
      return parts.map((part) => {
        const id = (part.match(/^<h[23] id="([^"]+)"/) || [])[1];
        const h = id ? stripTags(part.match(/^<h[23][^>]*>([\s\S]*?)<\/h[23]>/)[1]).replace(/^#\s*/, "") : "";
        return { u: url(L.code, p.slug) + (id ? `#${id}` : ""), w: p.week, t: p.shortTitle, h, x: stripTags(id ? part.replace(/^<h[23][\s\S]*?<\/h[23]>/, "") : p.summary + " " + part) };
      });
    });
    write(`${L.code}/search.json`, JSON.stringify(index));
  }

  // 루트: 브라우저 언어 또는 마지막 선택 언어로 이동
  const codes = config.languages.map((l) => l.code);
  write(
    "index.html",
    `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(config.languages[0].title)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="canonical" href="${url(DEFAULT)}">
<script>(function(){var c=${JSON.stringify(codes)},l=null;try{l=localStorage.getItem("lang")}catch(e){}
if(c.indexOf(l)<0){var n=(navigator.languages||[navigator.language||""]).join(",").toLowerCase();l=/^ko|,ko/.test(n)?"ko":/^zh|,zh/.test(n)?"zh":/^en|,en/.test(n)?"en":"${DEFAULT}";}
location.replace("${BASE}"+l+"/");})();</script>
<noscript><meta http-equiv="refresh" content="0; url=${url(DEFAULT)}"></noscript></head>
<body>${config.languages.map((l) => `<a href="${url(l.code)}">${esc(l.label)}</a>`).join(" · ")}</body></html>`
  );
  if (!BOOK) {
    write("404.html", fs.readFileSync(path.join(OUT, "index.html"), "utf8"));
    write(".nojekyll", "");
  }

  console.log(`Built → ${path.relative(ROOT, OUT)} (base ${BASE})`);
  report.forEach((r) => console.log("  " + r));
}

build();
