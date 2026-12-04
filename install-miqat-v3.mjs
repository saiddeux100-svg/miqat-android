(function () {
  if (window.__MIQAT_FOCUSED_QURAN_BACK__) return;
  window.__MIQAT_FOCUSED_QURAN_BACK__ = true;

  const BOOKMARK_KEY = "miqat_saved_ayah_stars_v1";
  const SURAH_CACHE_PREFIX = "miqat_mushaf_surah_v1_";
  let savedStars = loadStars();
  let backGuard = false;

  function loadStars() {
    try {
      const raw = JSON.parse(localStorage.getItem(BOOKMARK_KEY) || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch (_) { return []; }
  }

  function persistStars(list) {
    try { localStorage.setItem(BOOKMARK_KEY, JSON.stringify(list)); } catch (_) {}
  }

  function makeAyahKey(sNum, aNum) {
    return String(sNum || 1) + ":" + String(aNum || 1);
  }

  function isStarred(sNum, aNum) {
    const k = makeAyahKey(sNum, aNum);
    return savedStars.some((it) => it.key === k);
  }

  function toggleStar(ayahObj) {
    if (!ayahObj) return false;
    const surahNum = Number(ayahObj.surahNum || (typeof readerState !== "undefined" && readerState && readerState.id) || 1);
    const ayahNum = Number(ayahObj.numberInSurah || ayahObj.number || 1);
    const key = makeAyahKey(surahNum, ayahNum);
    if (savedStars.some((x) => x.key === key)) {
      savedStars = savedStars.filter((x) => x.key !== key);
      persistStars(savedStars);
      return false;
    }
    const surahTitle = (typeof SURAHS_114 !== "undefined" && Array.isArray(SURAHS_114))
      ? ((SURAHS_114.find((s) => Number(s[0]) === surahNum) || [])[1] || ("سورة " + surahNum))
      : ("سورة " + surahNum);
    savedStars.unshift({
      key, surahNum, ayahNum, surahTitle,
      text: String(ayahObj.text || "").slice(0, 120),
      savedAt: Date.now()
    });
    savedStars = savedStars.slice(0, 100);
    persistStars(savedStars);
    return true;
  }

  function enforceDefaultUthmani() {
    try {
      if (typeof quranFont !== "undefined" && (!quranFont || quranFont === "simple" || quranFont === "plain")) {
        quranFont = "uthmani";
      }
      document.body.classList.remove("font-indopak", "font-plain");
      document.body.classList.add("font-uthmani");
      const surf = document.getElementById("mushafSurface");
      if (surf) {
        surf.classList.remove("font-indopak", "font-plain");
        surf.classList.add("font-uthmani");
      }
    } catch (_) {}
  }

  function surahCacheKey(sNum) { return SURAH_CACHE_PREFIX + Number(sNum); }

  function readCachedSurah(sNum) {
    try {
      const raw = localStorage.getItem(surahCacheKey(sNum));
      if (!raw) return null;
      const p = JSON.parse(raw);
      return (p && Array.isArray(p.ayahs) && p.ayahs.length) ? p.ayahs : null;
    } catch (_) { return null; }
  }

  function writeCachedSurah(sNum, ayahs) {
    try {
      if (Array.isArray(ayahs) && ayahs.length) {
        localStorage.setItem(surahCacheKey(sNum), JSON.stringify({ ayahs }));
      }
    } catch (_) {}
  }

  function fallbackSurahAyahs(sNum) {
    const num = Number(sNum) || 1;
    let name = "سورة " + num;
    let count = 7;
    if (typeof SURAHS_114 !== "undefined" && Array.isArray(SURAHS_114)) {
      const found = SURAHS_114.find((x) => Number(x[0]) === num);
      if (found) { name = found[1] || name; count = Number(found[3]) || count; }
    }
    return Array.from({ length: count }, (_, i) => ({
      number: i + 1, numberInSurah: i + 1, surahNum: num,
      juz: 1, hizbQuarter: 1, page: 1, text: name + " — الآية " + (i + 1), trans: "", translit: ""
    }));
  }

  const origFetch = window.fetchQuranData;
  if (typeof origFetch === "function") {
    window.fetchQuranData = async function (mode, id) {
      enforceDefaultUthmani();
      if (mode === "surah") {
        const cached = readCachedSurah(id);
        if (cached) {
          fetch("https://api.alquran.cloud/v1/surah/" + Number(id) + "/quran-uthmani")
            .then((r) => (r.ok ? r.json() : null))
            .then((j) => {
              const arr = j && j.data && Array.isArray(j.data.ayahs) ? j.data.ayahs : null;
              if (arr && arr.length) {
                writeCachedSurah(id, arr.map((a, i) => ({
                  number: a.number || (i + 1), numberInSurah: a.numberInSurah || (i + 1),
                  surahNum: Number(id), juz: a.juz || 1, hizbQuarter: a.hizbQuarter || 1, page: a.page || 1, text: a.text || "", trans: "", translit: ""
                })));
              }
            })
            .catch(() => {});
          return cached;
        }
      }
      try {
        const data = await origFetch.apply(this, arguments);
        if (mode === "surah" && Array.isArray(data) && data.length) writeCachedSurah(id, data);
        return data;
      } catch (_) {
        if (mode === "surah") return readCachedSurah(id) || fallbackSurahAyahs(id);
        return fallbackSurahAyahs(1);
      }
    };
  }

  async function preloadQuranSurahs() {
    if (typeof SURAHS_114 === "undefined" || !Array.isArray(SURAHS_114)) return;
    for (let i = 0; i < SURAHS_114.length; i++) {
      const sNum = Number(SURAHS_114[i][0]);
      if (readCachedSurah(sNum)) continue;
      try {
        const r = await fetch("https://api.alquran.cloud/v1/surah/" + sNum + "/quran-uthmani");
        if (r.ok) {
          const j = await r.json();
          const arr = j && j.data && Array.isArray(j.data.ayahs) ? j.data.ayahs : [];
          if (arr.length) {
            writeCachedSurah(sNum, arr.map((a, idx) => ({
              number: a.number || (idx + 1), numberInSurah: a.numberInSurah || (idx + 1),
              surahNum: sNum, juz: a.juz || 1, hizbQuarter: a.hizbQuarter || 1, page: a.page || 1, text: a.text || "", trans: "", translit: ""
            })));
          }
        }
      } catch (_) {}
      await new Promise((res) => setTimeout(res, 110));
    }
  }

  function injectStarCss() {
    if (document.getElementById("mqStarBookmarkCss")) return;
    const st = document.createElement("style");
    st.id = "mqStarBookmarkCss";
    st.textContent = [
      ".mq-ayah-star-btn{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;margin:0 3px;padding:0;border:none;background:transparent;color:rgba(180,130,20,0.78);font-size:0.92rem;line-height:1;cursor:pointer;vertical-align:middle;transition:transform 0.14s ease,color 0.16s ease;}",
      ".mq-ayah-star-btn.starred{color:#d97706;transform:scale(1.08);}",
      ".mq-bookmarks-strip{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 8px;}",
      ".mq-bookmark-chip{display:inline-flex;align-items:center;gap:5px;padding:5px 9px;border-radius:999px;font-size:0.74rem;font-weight:700;background:rgba(217,119,6,0.14);border:1px solid rgba(217,119,6,0.42);color:inherit;cursor:pointer;}"
    ].join("\n");
    document.head.appendChild(st);
  }

  function renderBookmarksQuickBar() {
    const idxView = document.getElementById("quranIndexView");
    if (!idxView) return;
    let bar = document.getElementById("mqStarBookmarksBar");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "mqStarBookmarksBar";
      bar.className = "mq-bookmarks-strip";
      const header = idxView.querySelector("header.top-header");
      if (header && header.nextSibling) idxView.insertBefore(bar, header.nextSibling);
      else idxView.prepend(bar);
    }
    bar.innerHTML = "";
    if (!savedStars.length) { bar.style.display = "none"; return; }
    bar.style.display = "flex";
    savedStars.slice(0, 8).forEach((st) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "mq-bookmark-chip";
      chip.textContent = "★ " + st.surahTitle + " — آية " + st.ayahNum;
      chip.addEventListener("click", () => {
        if (typeof switchPage === "function") switchPage("quran");
        if (typeof openQuranSection === "function") openQuranSection("surah", st.surahNum, st.ayahNum);
      });
      bar.appendChild(chip);
    });
  }

  function decorateAyahStars() {
    const box = document.getElementById("quranAyahsBox");
    if (!box) return;
    const ayahsArr = (typeof readerState !== "undefined" && readerState && Array.isArray(readerState.ayahs)) ? readerState.ayahs : [];
    box.querySelectorAll(".mq-ayah-star-btn").forEach((b) => b.remove());
    box.querySelectorAll("[data-aidx]").forEach((el) => {
      const idx = Number(el.getAttribute("data-aidx"));
      const ayahObj = ayahsArr[idx] || { surahNum: (typeof readerState !== "undefined" && readerState && readerState.id) || 1, numberInSurah: idx + 1, text: el.textContent || "" };
      const sNum = Number(ayahObj.surahNum || (readerState && readerState.id) || 1);
      const aNum = Number(ayahObj.numberInSurah || (idx + 1));
      const starBtn = document.createElement("button");
      starBtn.type = "button";
      starBtn.className = "mq-ayah-star-btn" + (isStarred(sNum, aNum) ? " starred" : "");
      starBtn.setAttribute("aria-label", "حفظ الآية");
      starBtn.textContent = isStarred(sNum, aNum) ? "★" : "☆";
      starBtn.addEventListener("click", (ev) => {
        ev.preventDefault(); ev.stopPropagation();
        const active = toggleStar({ ...ayahObj, surahNum: sNum, numberInSurah: aNum });
        starBtn.textContent = active ? "★" : "☆";
        starBtn.classList.toggle("starred", active);
        renderBookmarksQuickBar();
      });
      el.appendChild(starBtn);
    });
    renderBookmarksQuickBar();
  }

  const origRenderAyahs = window.renderReaderAyahs;
  if (typeof origRenderAyahs === "function") {
    window.renderReaderAyahs = function () {
      enforceDefaultUthmani();
      const out = origRenderAyahs.apply(this, arguments);
      decorateAyahStars();
      return out;
    };
  }

  function showMainAppHome() {
    if (backGuard) return;
    backGuard = true;
    try {
      ["mushafSettingsModal", "soundModal", "gpsPromptModal", "mqDustBg"].forEach((id) => {
        const m = document.getElementById(id);
        if (m) m.classList.remove("open");
      });
      if (typeof readerState !== "undefined" && readerState && readerState.open && typeof closeQuranReader === "function") {
        closeQuranReader();
      }
      const rView = document.getElementById("quranReaderView");
      if (rView) rView.classList.remove("open");
      const iView = document.getElementById("quranIndexView");
      if (iView) iView.style.display = "flex";
      const nav = document.getElementById("mainBottomNav");
      if (nav) nav.classList.remove("hidden");
      if (typeof activePage !== "undefined" && activePage !== "prayers" && typeof switchPage === "function") {
        switchPage("prayers");
      } else if (typeof syncReaderFloatingControls === "function") {
        syncReaderFloatingControls();
      }
    } finally {
      setTimeout(() => { backGuard = false; }, 80);
    }
  }

  function handleBackPress(ev) {
    if (backGuard) return;
    const anyModalOpen = ["mushafSettingsModal", "soundModal", "gpsPromptModal", "mqDustBg"].some((id) => {
      const el = document.getElementById(id);
      return el && el.classList.contains("open");
    });
    const readerOpen = Boolean(
      (typeof readerState !== "undefined" && readerState && readerState.open) ||
      (document.getElementById("quranReaderView") && document.getElementById("quranReaderView").classList.contains("open"))
    );
    const notOnMainPage = (typeof activePage !== "undefined" && activePage && activePage !== "prayers");
    if (anyModalOpen || readerOpen || notOnMainPage) {
      if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
      showMainAppHome();
    }
  }

  try { history.pushState({ mqHomeGuard: 1 }, ""); } catch (_) {}
  window.addEventListener("popstate", (e) => {
    handleBackPress(e);
    try { history.pushState({ mqHomeGuard: 1 }, ""); } catch (_) {}
  });
  document.addEventListener("backbutton", handleBackPress, true);
  try {
    const appPlugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (appPlugin && typeof appPlugin.addListener === "function") {
      appPlugin.addListener("backButton", () => handleBackPress(null));
    }
  } catch (_) {}

  injectStarCss();
  enforceDefaultUthmani();
  decorateAyahStars();
  setTimeout(preloadQuranSurahs, 1200);
})();
