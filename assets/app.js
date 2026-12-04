/* 화장품 마케팅 웹 교재 — 인터랙션 */
(() => {
  const S = window.__SITE__ || {};
  const root = document.documentElement;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  /* 다크 모드 */
  $$("[data-theme-toggle]").forEach((b) =>
    b.addEventListener("click", () => {
      const cur = root.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
      const next = cur === "dark" ? "light" : "dark";
      root.dataset.theme = next;
      try { localStorage.setItem("theme", next); } catch (e) {}
    })
  );

  /* 언어 전환: 현재 위치(앵커는 제외 — 언어별로 다름)를 유지하고 선택 저장 */
  $$(".lang-switch a").forEach((a) =>
    a.addEventListener("click", () => {
      try { localStorage.setItem("lang", a.getAttribute("hreflang").slice(0, 2)); } catch (e) {}
    })
  );

  /* 모바일 내비게이션 */
  const closeNav = () => document.body.classList.remove("nav-open");
  $$("[data-nav-toggle]").forEach((b) => b.addEventListener("click", () => document.body.classList.toggle("nav-open")));
  $$("[data-nav-close]").forEach((b) => b.addEventListener("click", closeNav));
  $$(".sidebar a").forEach((a) => a.addEventListener("click", closeNav));
  const activeSide = $(".side-list a[aria-current]");
  if (activeSide) activeSide.scrollIntoView({ block: "center" });

  /* 읽기 진행률 */
  const bar = $(".progress span");
  const onScroll = () => {
    const h = document.documentElement.scrollHeight - innerHeight;
    if (bar) bar.style.setProperty("--p", h > 0 ? Math.min(1, scrollY / h) : 0);
  };
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* 목차 활성 표시 */
  const tocLinks = $$(".toc a");
  if (tocLinks.length && "IntersectionObserver" in window) {
    const map = new Map(tocLinks.map((a) => [decodeURIComponent(a.hash.slice(1)), a]));
    const visible = new Set();
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => (e.isIntersecting ? visible.add(e.target.id) : visible.delete(e.target.id)));
        const heads = [...map.keys()].map((id) => document.getElementById(id)).filter(Boolean);
        let current = heads.find((h) => visible.has(h.id));
        if (!current) current = heads.filter((h) => h.getBoundingClientRect().top < 120).pop() || heads[0];
        tocLinks.forEach((a) => a.classList.toggle("active", map.get(current?.id) === a));
      },
      { rootMargin: "-70px 0px -65% 0px" }
    );
    map.forEach((_, id) => { const el = document.getElementById(id); if (el) io.observe(el); });
  }

  /* 코드(프롬프트) 복사 */
  $$("[data-copy]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const text = btn.parentElement.querySelector("code").innerText;
      try {
        await navigator.clipboard.writeText(text);
      } catch (e) {
        const ta = Object.assign(document.createElement("textarea"), { value: text });
        document.body.append(ta); ta.select(); document.execCommand("copy"); ta.remove();
      }
      const label = btn.textContent;
      btn.textContent = S.copied || "Copied";
      btn.classList.add("done");
      setTimeout(() => { btn.textContent = label; btn.classList.remove("done"); }, 1600);
    })
  );

  /* 검색 */
  const dlg = $("#search");
  const input = $("[data-search-input]");
  const list = $("[data-search-results]");
  let index = null, sel = 0;
  const loadIndex = async () => {
    if (index) return index;
    const res = await fetch(`${S.base}${S.lang}/search.json`);
    return (index = await res.json());
  };
  const escHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const mark = (s, q) => {
    const i = s.toLowerCase().indexOf(q);
    if (i < 0) return escHtml(s);
    return escHtml(s.slice(0, i)) + "<mark>" + escHtml(s.slice(i, i + q.length)) + "</mark>" + escHtml(s.slice(i + q.length));
  };
  const snippet = (s, q) => {
    const i = s.toLowerCase().indexOf(q);
    if (i < 0) return s.slice(0, 90);
    const start = Math.max(0, i - 30);
    return (start ? "…" : "") + s.slice(start, i + 70);
  };
  const run = async () => {
    const q = input.value.trim().toLowerCase();
    list.classList.toggle("idle", !q);
    if (!q) { list.innerHTML = ""; return; }
    const data = await loadIndex();
    const terms = q.split(/\s+/);
    const hits = data
      .map((d) => {
        const hay = `${d.t} ${d.h} ${d.x}`.toLowerCase();
        if (!terms.every((t) => hay.includes(t))) return null;
        const score = (d.t.toLowerCase().includes(q) ? 4 : 0) + (d.h.toLowerCase().includes(q) ? 3 : 0) + (d.x.toLowerCase().includes(q) ? 1 : 0);
        return { d, score };
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score || a.d.w - b.d.w)
      .slice(0, 30);
    sel = 0;
    list.innerHTML = hits
      .map(({ d }, i) => `<li><a href="${d.u}"${i === 0 ? ' class="sel"' : ""}>
        <span class="sr-meta">W${String(d.w).padStart(2, "0")} · ${escHtml(d.t)}</span>
        <span class="sr-title">${mark(d.h || d.t, q)}</span>
        <span class="sr-text">${mark(snippet(d.x, q), q)}</span></a></li>`)
      .join("");
  };
  const openSearch = () => {
    if (!dlg) return;
    closeNav();
    dlg.showModal();
    input.select();
    list.classList.toggle("idle", !input.value.trim());
    loadIndex();
  };
  $$("[data-search-open]").forEach((b) => b.addEventListener("click", openSearch));
  if (dlg) {
    input.addEventListener("input", run);
    dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
    list.addEventListener("click", (e) => { if (e.target.closest("a")) dlg.close(); });
    input.addEventListener("keydown", (e) => {
      const items = $$("a", list);
      if (!items.length) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        items[sel]?.classList.remove("sel");
        sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
        items[sel].classList.add("sel");
        items[sel].scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter") {
        e.preventDefault();
        dlg.close();
        location.href = items[sel].href;
      }
    });
  }
  addEventListener("keydown", (e) => {
    const typing = /input|textarea|select/i.test(document.activeElement?.tagName || "");
    if ((e.key === "/" && !typing) || (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey))) {
      e.preventDefault();
      openSearch();
    }
  });
})();
