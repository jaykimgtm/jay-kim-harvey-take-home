// Harvey take-home review: deck runtime.
// The slides live in deck.html, fetched at start so the web editor can save them. Tabs are built from the
// <section class="slide"> elements: data-tab = tab label, data-tone = painted ground, data-part = 0 intro, 1–3 the
// exercise parts (tabs are grouped and coloured by part; a slide without data-part joins the part before it).
// Keys: ← → ↑ ↓ PageUp PageDown Space move, Home/End, 1–9 jump, N notes, F full screen, R next option of the slide's
// main switch (role, expectations tab, message profile),
// E edit (asks for the save code; also ?edit in the URL). Hash #n or #slide-id deep-links.
(() => {
  const html = document.documentElement;
  const deck = document.getElementById("deck");
  const track = document.querySelector(".tabs__track");
  const ink = document.querySelector(".tabs__ink");
  const count = document.querySelector(".tabs__count");
  const progress = document.querySelector(".bar__progress i");
  const barPart = document.querySelector(".bar__part span");
  const PARTS = {
    0: { short: "Intro", name: "Introduction" },
    1: { short: "Part 1", name: "Part 1 · Intake" },
    2: { short: "Part 2", name: "Part 2 · Sourcing the Enterprise AE" },
    3: { short: "Part 3", name: "Part 3 · Outreach to the Enterprise AE" },
  };
  const prevBtn = document.querySelector('.ctl[data-step="-1"]');
  const nextBtn = document.querySelector('.ctl[data-step="1"]');
  const notes = document.getElementById("notes");
  const notesBody = notes.querySelector(".notes-panel__body");
  const keys = document.querySelector(".keys");
  const pad = (n) => String(n).padStart(2, "0");
  const editing = () => html.classList.contains("editing");
  let slides = [];
  let tabs = [];
  let parts = [];
  let index = -1;

  // ---------------------------------------------------------------- access gate
  // The boot script in <head> already set html[data-gate]. Only the salted SHA-256 is on the page.
  const gate = document.getElementById("gate");
  const gateForm = document.getElementById("gate-form");
  const gateInput = document.getElementById("gate-code");
  const gateError = document.getElementById("gate-error");
  const GATE_KEY = "jk-harvey-take-home-gate";
  const GATE_SALT = "jay-kim-harvey-take-home";
  const GATE_DIGEST = document.querySelector('meta[name="gate-digest"]').content;
  const isOpen = () => html.getAttribute("data-gate") === "open";

  async function sha256hex(text) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  function sealGate() {
    gate.setAttribute("aria-hidden", "true");
    gate.inert = true;
  }

  if (isOpen()) sealGate();
  else setTimeout(() => gateInput.focus(), 400);

  gateForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const code = gateInput.value.normalize("NFKC").trim();
    if (!code) return;
    let got = "";
    try {
      got = await sha256hex(`${GATE_SALT}:${code}`);
    } catch (err) {
      gateError.textContent = "This browser can't check the code on this page. Open it over https.";
      return;
    }
    if (got === GATE_DIGEST) {
      try {
        localStorage.setItem(GATE_KEY, GATE_DIGEST);
      } catch (err) {
        /* private mode: stays open for this visit only */
      }
      gateError.textContent = "";
      gateInput.value = "";
      gateInput.blur();
      html.setAttribute("data-gate", "open");
      sealGate();
      begin();
    } else {
      gateError.textContent = "That code doesn't match.";
      gate.classList.remove("is-wrong");
      void gate.offsetWidth; // restart the nudge animation
      gate.classList.add("is-wrong");
      gateInput.select();
    }
  });

  // ---------------------------------------------------------------- slides and tabs
  function newId() {
    return `slide-${Math.random().toString(36).slice(2, 8)}`;
  }

  // Reveal order (--d) in DOM order. Every panel of a switch (.qs) counts from the same start, so a panel
  // shown later never waits behind the reveals of the panels hidden before it.
  function stagger(root, d) {
    for (const el of root.children) {
      if (el.tagName === "TEMPLATE") continue;
      if (el.matches("[data-reveal], .line")) el.style.setProperty("--d", d++);
      if (el.classList.contains("qs")) {
        let end = d;
        for (const panel of el.children) end = Math.max(end, stagger(panel, d));
        d = end;
      } else {
        d = stagger(el, d);
      }
    }
    return d;
  }

  // (Re)reads the slides from the DOM: ids, stagger order for reveals, one tab per slide.
  function prepare() {
    slides = Array.from(deck.querySelectorAll(":scope > .slide"));
    deck.querySelectorAll(".pipe").forEach((p) => initPipe(p));
    deck.querySelectorAll(".radar").forEach((r) => initRadar(r));
    deck.querySelectorAll(".roster").forEach((r) => initRoster(r));
    const seen = new Set();
    slides.forEach((slide) => {
      if (!slide.id || seen.has(slide.id)) slide.id = newId();
      seen.add(slide.id);
      slide.setAttribute("role", "tabpanel");
      slide.querySelectorAll(".switch[data-group]").forEach((sw) => {
        const on = sw.querySelector('[data-panel][aria-selected="true"]') || sw.querySelector("[data-panel]");
        if (on) applyWhen(slide, sw.dataset.group, on.dataset.panel);
      });
      stagger(slide, 0);
    });
    track.querySelectorAll(".tabs__group, .tab").forEach((t) => t.remove());
    let part = "0";
    parts = slides.map((slide) => (part = slide.dataset.part || part));
    let group = null;
    tabs = slides.map((slide, i) => {
      if (!group || group.dataset.part !== parts[i]) {
        group = document.createElement("div");
        group.className = "tabs__group";
        group.dataset.part = parts[i];
        group.setAttribute("role", "presentation");
        const label = document.createElement("button");
        label.type = "button";
        label.className = "tabs__part";
        label.dataset.brief = parts[i];
        label.title = "Show this part of the brief";
        label.textContent = (PARTS[parts[i]] || PARTS[0]).short;
        group.appendChild(label);
        track.appendChild(group);
      }
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = "tab";
      tab.id = `tab-${slide.id}`;
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-controls", slide.id);
      tab.innerHTML = `<span class="tab__num">${pad(i + 1)}</span><span class="tab__label"></span>`;
      tab.querySelector(".tab__label").textContent = slide.dataset.tab || `Slide ${i + 1}`;
      tab.addEventListener("click", () => go(i));
      slide.setAttribute("aria-labelledby", tab.id);
      group.appendChild(tab);
      return tab;
    });
  }

  function moveInk() {
    const tab = tabs[index];
    if (!tab) return;
    ink.style.width = `${tab.offsetWidth}px`;
    ink.style.transform = `translateX(${tab.offsetLeft}px)`;
  }

  function showNotes() {
    const tpl = slides[index] && slides[index].querySelector("template.notes");
    const text = tpl ? tpl.content.textContent.trim() : "";
    notesBody.textContent = text || "No notes for this slide.";
  }

  function go(target, force) {
    if (!slides.length) return;
    const i = Math.max(0, Math.min(slides.length - 1, target));
    if (i === index && !force) return;
    const first = index < 0;
    index = i;
    if (!first && !force && keys) keys.classList.add("is-hidden");

    slides.forEach((slide, k) => {
      slide.classList.toggle("is-active", k === i);
      slide.classList.toggle("is-before", k < i);
      slide.classList.toggle("is-after", k > i);
      slide.setAttribute("aria-hidden", k === i ? "false" : "true");
      slide.inert = k !== i;
    });
    const tabHadFocus = tabs.includes(document.activeElement);
    tabs.forEach((tab, k) => {
      tab.setAttribute("aria-selected", k === i ? "true" : "false");
      tab.tabIndex = k === i ? 0 : -1;
    });
    // Keep keyboard focus on the selected tab, so a focus ring never sits on a stale one.
    if (tabHadFocus) tabs[i].focus({ preventScroll: true });

    document.body.dataset.tone = slides[i].dataset.tone || "dusk";
    document.body.dataset.part = parts[i];
    if (barPart) barPart.textContent = (PARTS[parts[i]] || PARTS[0]).name;
    track.querySelectorAll(".tabs__group").forEach((g) => g.classList.toggle("is-current", g.dataset.part === parts[i]));
    progress.style.transform = `scaleX(${(i + 1) / slides.length})`;
    count.textContent = `${pad(i + 1)} / ${pad(slides.length)}`;
    prevBtn.disabled = i === 0;
    nextBtn.disabled = i === slides.length - 1;
    moveInk();
    tabs[i].scrollIntoView({ block: "nearest", inline: "nearest", behavior: first ? "auto" : "smooth" });
    showNotes();

    const hash = `#${i + 1}`;
    if (location.hash !== hash) history.replaceState(null, "", location.pathname + location.search + hash);
    deck.dispatchEvent(new CustomEvent("deck:change", { detail: { index: i } }));
  }

  // After the editor adds, removes or reorders slides.
  function rebuild(target) {
    const keep = typeof target === "number" ? target : Math.max(0, index);
    prepare();
    index = -1;
    go(keep, true);
  }

  function fromHash() {
    const h = decodeURIComponent(location.hash.slice(1));
    if (!h) return 0;
    if (/^\d+$/.test(h)) return Number(h) - 1;
    const byId = slides.findIndex((s) => s.id === h);
    return byId >= 0 ? byId : Math.max(0, index);
  }

  function toggleNotes(force) {
    const open = typeof force === "boolean" ? force : !notes.classList.contains("is-open");
    notes.classList.toggle("is-open", open);
    notes.setAttribute("aria-hidden", open ? "false" : "true");
    document.body.classList.toggle("notes-open", open);
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen && document.exitFullscreen();
    else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
  }

  // Elements marked data-when="group:key" show only while that switch option is selected (the Profiles title).
  function applyWhen(scope, group, key) {
    scope.querySelectorAll(`[data-when^="${group}:"]`).forEach((el) => {
      el.hidden = el.dataset.when !== `${group}:${key}`;
    });
  }

  // Panel switch (role on the questions slide, language on the message slide): one panel at a time; R toggles it.
  function selectPanel(btn) {
    const sw = btn.closest(".switch");
    const scope = btn.closest(".slide");
    if (!sw || !scope) return;
    sw.querySelectorAll("[data-panel]").forEach((b) => b.setAttribute("aria-selected", b === btn ? "true" : "false"));
    // A switch with data-group drives the panels of that group (data-key); a slide can hold several groups.
    const group = sw.dataset.group;
    if (group) applyWhen(scope, group, btn.dataset.panel);
    const panels = group ? scope.querySelectorAll(`.qs__panel[data-group="${group}"]`) : scope.querySelectorAll(".qs__panel");
    panels.forEach((panel) => {
      const on = (group ? panel.dataset.key : panel.id) === btn.dataset.panel;
      if (on && !panel.classList.contains("is-current")) {
        panel.classList.remove("is-replay");
        void panel.offsetWidth; // restart the row stagger
        panel.classList.add("is-replay");
      }
      panel.classList.toggle("is-current", on);
      panel.inert = !on;
      panel.setAttribute("aria-hidden", on ? "false" : "true");
    });
  }

  // ---------------------------------------------------------------- the brief (a part label in the tab bar opens it)
  // The take-home brief lives in index.html. Opening it from a part marks that part's section, dims the rest and lists
  // the slides that answer it.
  const brief = document.getElementById("brief");
  function openBrief(part) {
    if (!brief || typeof brief.showModal !== "function") return;
    let marked = null;
    brief.querySelectorAll(".brief__sec").forEach((sec) => {
      const on = sec.dataset.part === String(part);
      sec.classList.toggle("is-marked", on);
      const list = sec.querySelector(".brief__in");
      if (!list) return;
      if (!on) {
        list.replaceChildren();
        return;
      }
      marked = sec;
      list.replaceChildren(document.createTextNode("In the deck "));
      slides.forEach((slide, i) => {
        if (parts[i] !== String(part)) return;
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.go = i;
        b.textContent = `${pad(i + 1)} ${slide.dataset.tab || ""}`.trim();
        list.appendChild(b);
      });
    });
    brief.dataset.part = String(part);
    if (!brief.open) brief.showModal();
    const panel = brief.querySelector(".brief__panel");
    const top = brief.querySelector(".brief__top");
    if (panel) {
      const y = marked ? marked.getBoundingClientRect().top - panel.getBoundingClientRect().top + panel.scrollTop : 0;
      panel.scrollTop = Math.max(0, y - (top ? top.offsetHeight : 0) - 4);
    }
  }

  // ---------------------------------------------------------------- editor (loaded on demand)
  let editorLoading = null;
  function loadEditor() {
    if (window.DeckEditor) return Promise.resolve(window.DeckEditor);
    if (editorLoading) return editorLoading;
    editorLoading = new Promise((resolve, reject) => {
      const v = (document.querySelector('script[src^="app.js"]').getAttribute("src").split("?v=")[1]) || "1";
      const css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = `editor.css?v=${v}`;
      document.head.appendChild(css);
      const js = document.createElement("script");
      js.src = `editor.js?v=${v}`;
      js.onload = () => resolve(window.DeckEditor);
      js.onerror = () => {
        editorLoading = null;
        reject(new Error("editor.js did not load"));
      };
      document.body.appendChild(js);
    });
    return editorLoading;
  }
  function openEditor() {
    if (!isOpen() || editing()) return;
    loadEditor()
      .then((ed) => ed.open())
      .catch(() => {});
  }

  // ---------------------------------------------------------------- input
  window.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || !isOpen() || e.metaKey || e.ctrlKey || e.altKey) return;
    if (brief && brief.open) return;
    const t = e.target;
    if (t && t.closest && t.closest('input, textarea, select, [contenteditable="true"], .ed-ui')) return;
    const k = e.key;
    const ch = t && t.closest && !t.closest("a") && t.closest("[data-ch]");
    if (ch && (k === "Enter" || k === " ")) {
      e.preventDefault();
      return pickChannel(ch);
    }
    if (k === "ArrowRight" || k === "ArrowDown" || k === "PageDown" || k === " ") {
      e.preventDefault();
      go(index + 1);
    } else if (k === "ArrowLeft" || k === "ArrowUp" || k === "PageUp") {
      e.preventDefault();
      go(index - 1);
    } else if (k === "Home") {
      e.preventDefault();
      go(0);
    } else if (k === "End") {
      e.preventDefault();
      go(slides.length - 1);
    } else if (/^[1-9]$/.test(k)) {
      go(Number(k) - 1);
    } else if (k === "n" || k === "N") {
      toggleNotes();
    } else if (k === "f" || k === "F") {
      toggleFullscreen();
    } else if (k === "r" || k === "R") {
      // R moves the slide's main switch (data-hotkey, else the first) to its next option.
      const slide = slides[index];
      const sw = slide && (slide.querySelector(".switch[data-hotkey]") || slide.querySelector(".switch"));
      const radar = slide && slide.querySelector(".radar");
      if (sw) {
        const btns = Array.from(sw.querySelectorAll("[data-panel]"));
        const at = btns.findIndex((b) => b.getAttribute("aria-selected") === "true");
        selectPanel(btns[(at + 1) % btns.length]);
      } else if (radar && radar.__r) {
        radarSelect(radar, (radar.__r.sel + 1) % radarNames(radar).length);
      }
    } else if (k === "e" || k === "E") {
      openEditor();
    } else if (k === "Escape") {
      toggleNotes(false);
    }
  });

  document.addEventListener("click", (e) => {
    const partBtn = e.target.closest(".tabs__part[data-brief]");
    if (partBtn) return openBrief(partBtn.dataset.brief);
    const goBtn = e.target.closest(".brief [data-go]");
    if (goBtn) {
      brief.close();
      return go(Number(goBtn.dataset.go));
    }
    if (brief && (e.target === brief || e.target.closest(".brief__close"))) return brief.close();
    const step = e.target.closest("[data-step]");
    if (step) return go(index + Number(step.dataset.step));
    const panelBtn = e.target.closest("[data-panel]");
    if (panelBtn) return selectPanel(panelBtn);
    const pipeBtn = e.target.closest(".pipe button");
    if (pipeBtn) return pipeClick(pipeBtn);
    const radarBtn = e.target.closest(".radar button");
    if (radarBtn) return radarClick(radarBtn);
    const rosterBtn = e.target.closest(".roster button");
    if (rosterBtn) return rosterClick(rosterBtn);
    const ch = e.target.closest("[data-ch]");
    if (ch && !e.target.closest("a")) return pickChannel(ch);
  });

  deck.addEventListener("input", (e) => {
    if (!e.target.closest) return;
    if (e.target.closest(".pipe")) pipeInput(e.target);
    else if (e.target.closest(".radar")) radarInput(e.target);
    else if (e.target.closest(".roster")) rosterInput(e.target);
  });

  // ---------------------------------------------------------------- view-only until unlocked
  // The pipeline and the channel scores can be changed only after the save code is entered (once per visit, here or
  // in the editor). Everyone else sees them read-only.
  let canEdit = false;
  function lockInputs(root) {
    root.classList.toggle("is-locked", !canEdit);
    root.querySelectorAll("input").forEach((input) => {
      input.readOnly = !canEdit;
      input.tabIndex = canEdit ? 0 : -1;
    });
  }
  async function unlockEditing() {
    try {
      const ed = await loadEditor();
      await ed.unlock();
    } catch (err) {
      /* stays view-only */
    }
  }
  deck.addEventListener("deck:unlock", () => {
    canEdit = true;
    deck.querySelectorAll(".pipe").forEach((p) => updatePipe(p));
    deck.querySelectorAll(".radar").forEach((r) => drawRadar(r));
  });

  // ---------------------------------------------------------------- pipeline and timeline (Expectations slide)
  // Phases with people and weeks. data-defaults holds my original numbers; data-saved, when present, holds the numbers
  // Jay published with Save, and everyone opens on those. The pass rate between phases, the totals and a dated timeline
  // update as you type. Save writes data-saved into the live deck.html (through the editor, with the save code);
  // Default puts the original numbers back on screen, and Save after it publishes them again.
  const OLD_PIPE_KEY = "jk-harvey-take-home-pipeline"; // the browser-only save this replaced
  const DAY = 864e5;
  // Fixed dates in Japan: month (0-based), day, length in days, label.
  const JAPAN = [
    [11, 5, 11, "Bonus"],
    [11, 29, 6, "New Year"],
    [0, 25, 7, "US FY end"],
    [2, 25, 7, "FY end"],
    [3, 29, 7, "Golden Week"],
    [5, 25, 16, "Bonus"],
    [7, 13, 4, "Obon"],
  ];
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const num = (v) => Math.max(0, Number(v) || 0);
  const fmtDate = (t, year) =>
    new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: year ? "numeric" : undefined, timeZone: "UTC" });
  const fmtWeeks = (w) => `${Math.round(w * 10) / 10} ${w === 1 ? "week" : "weeks"}`;
  const parseDay = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN;
  };

  function pipeClean(raw) {
    if (!raw || !Array.isArray(raw.phases) || raw.phases.length < 2) return null;
    return {
      start: Number.isNaN(parseDay(raw.start)) ? "2026-12-07" : raw.start,
      notice: num(raw.notice),
      phases: raw.phases.map((ph) => {
        const [name, people, weeks] = Array.isArray(ph) ? ph : [ph.name, ph.people, ph.weeks];
        return { name: String(name || "").slice(0, 60), people: Math.round(num(people)), weeks: num(weeks) };
      }),
    };
  }
  function pipeRead(raw) {
    try {
      return raw ? pipeClean(JSON.parse(raw)) : null;
    } catch (err) {
      return null;
    }
  }
  // The form written into data-saved: phases as [name, people, weeks], like data-defaults.
  const pipeCompact = (st) =>
    JSON.stringify({ start: st.start, notice: st.notice, phases: st.phases.map((p) => [p.name, p.people, p.weeks]) });

  function initPipe(pipe) {
    if (!pipe.__pipe) {
      const defaults = pipeRead(pipe.dataset.defaults);
      if (!defaults) return;
      const saved = pipeRead(pipe.dataset.saved);
      try {
        localStorage.removeItem(OLD_PIPE_KEY);
      } catch (err) {
        /* nothing to clear */
      }
      pipe.__pipe = {
        defaults: JSON.stringify(defaults),
        saved: saved ? JSON.stringify(saved) : null,
        state: JSON.parse(JSON.stringify(saved || defaults)),
        note: "",
        busy: false,
      };
    }
    if (pipe.querySelector(".pipe__row")) updatePipe(pipe);
    else renderPipe(pipe);
  }

  function renderPipe(pipe) {
    const out = pipe.querySelector(".pipe__out");
    const st = pipe.__pipe && pipe.__pipe.state;
    if (!out || !st) return;
    const last = st.phases.length - 1;
    const rows = st.phases
      .map(
        (ph, i) => `
      <li class="pipe__row" data-i="${i}">
        <span class="pipe__n">${i + 1}</span>
        <input class="pipe__name" type="text" maxlength="60" value="${esc(ph.name)}" aria-label="Phase ${i + 1} name">
        <input class="pipe__num pipe__people" type="number" inputmode="numeric" min="0" step="1" value="${ph.people}" aria-label="People in phase ${i + 1}">
        <span class="pipe__rate"></span>
        ${
          i < last
            ? `<input class="pipe__num pipe__weeks" type="number" inputmode="decimal" min="0" step="0.5" value="${ph.weeks}" aria-label="Weeks in phase ${i + 1}">`
            : '<span class="pipe__dash" aria-hidden="true">–</span>'
        }
        <button type="button" class="pipe__del" aria-label="Delete phase ${i + 1}"${st.phases.length <= 2 ? " disabled" : ""}>×</button>
      </li>`
      )
      .join("");
    const dense = st.phases.length > 7 ? ' data-dense="2"' : st.phases.length > 6 ? ' data-dense="1"' : "";
    out.innerHTML = `
      <div class="pipe__grid"${dense}>
        <div class="pipe__table">
          <div class="pipe__head" aria-hidden="true"><span></span><span>Phase</span><span>People</span><span>Move on</span><span>Weeks</span><span></span></div>
          <ol class="pipe__rows">${rows}
          </ol>
          <button type="button" class="pipe__add"><span aria-hidden="true">+</span> Add phase</button>
        </div>
        <div class="pipe__side">
          <div class="pipe__stat"><p class="pipe__big" data-out="ratio"></p><p class="pipe__small" data-out="ratio-t"></p></div>
          <div class="pipe__stat"><p class="pipe__big" data-out="weeks"></p><p class="pipe__small" data-out="weeks-t"></p></div>
          <div class="pipe__stat pipe__stat--end"><p class="pipe__big" data-out="start"></p><p class="pipe__small" data-out="start-t"></p></div>
          <div class="pipe__set">
            <label class="pipe__field"><span>Kickoff</span><input class="pipe__date" type="date" value="${esc(st.start)}"></label>
            <label class="pipe__field"><span>Notice + leave</span><input class="pipe__num pipe__notice" type="number" inputmode="decimal" min="0" step="1" value="${st.notice}"><span>weeks</span></label>
          </div>
          <div class="pipe__actions">
            <button type="button" class="pipe__btn pipe__unlock"><span class="ic ic--lock" aria-hidden="true"></span>Unlock to edit</button>
            <button type="button" class="pipe__btn pipe__save"><span class="ic ic--save" aria-hidden="true"></span>Save</button>
            <button type="button" class="pipe__btn pipe__reset"><span class="ic ic--loop" aria-hidden="true"></span>Default</button>
            <span class="pipe__status" aria-live="polite"></span>
          </div>
        </div>
      </div>
      <div class="pipe__time" role="img">
        <div class="pipe__lines" aria-hidden="true"></div>
        <div class="pipe__months" aria-hidden="true"></div>
        <span class="pipe__lname pipe__lname--lane">AE</span>
        <div class="pipe__lane" aria-hidden="true"></div>
        <span class="pipe__lname pipe__lname--jp">Japan</span>
        <div class="pipe__jp" aria-hidden="true"></div>
      </div>`;
    updatePipe(pipe);
  }

  function updatePipe(pipe) {
    const P = pipe.__pipe;
    if (!P) return;
    const st = P.state;
    const ph = st.phases;
    const last = ph.length - 1;
    // rates between phases
    pipe.querySelectorAll(".pipe__row").forEach((row, i) => {
      const r = row.querySelector(".pipe__rate");
      if (i >= last) {
        r.textContent = "";
        return;
      }
      const from = ph[i].people;
      const to = ph[i + 1].people;
      r.textContent = from ? `${Math.round((to / from) * 100)}%` : "–";
      r.classList.toggle("is-odd", from > 0 && to > from);
    });
    // totals
    const first = ph[0].people;
    const hires = ph[last].people;
    const weeks = ph.slice(0, last).reduce((a, p) => a + p.weeks, 0);
    const t0 = parseDay(st.start);
    const accept = t0 + weeks * 7 * DAY;
    const start = accept + st.notice * 7 * DAY;
    const set = (k, v) => {
      const el = pipe.querySelector(`[data-out="${k}"]`);
      if (el) el.textContent = v;
    };
    set("ratio", `${first} → ${hires}`);
    set(
      "ratio-t",
      first && hires
        ? `${ph[0].name || "First phase"} to ${ph[last].name || "last phase"}, ${((hires / first) * 100).toFixed(1)}% overall`
        : "No hire at these numbers"
    );
    set("weeks", fmtWeeks(weeks));
    const okDate = !Number.isNaN(t0);
    set("weeks-t", okDate ? `Kickoff to ${ph[last].name || "the last phase"} · ${fmtDate(accept)}` : "Set a kickoff date");
    set("start", okDate ? fmtDate(start) : "–");
    set(
      "start-t",
      okDate ? `Likely start in ${new Date(start).getUTCFullYear()}, after ${fmtWeeks(st.notice)} of notice and leave` : ""
    );
    // save state: what everyone sees is the saved numbers, or the defaults when nothing is saved
    const cur = JSON.stringify(st);
    const published = P.saved !== null ? P.saved : P.defaults;
    const isDefault = cur === P.defaults;
    const isPublished = cur === published;
    lockInputs(pipe);
    const status = pipe.querySelector(".pipe__status");
    if (status) {
      status.textContent = !canEdit
        ? "View only"
        : P.busy
        ? "Saving…"
        : P.note && isPublished
          ? P.note
          : isPublished
            ? P.saved !== null
              ? "Saved for everyone"
              : "Default numbers"
            : isDefault
              ? "Default numbers, not saved"
              : "Not saved";
    }
    const save = pipe.querySelector(".pipe__save");
    if (save) save.disabled = P.busy || isPublished;
    const reset = pipe.querySelector(".pipe__reset");
    if (reset) reset.disabled = P.busy || isDefault;
    if (okDate) drawTimeline(pipe, t0, accept, start);
  }

  function drawTimeline(pipe, t0, accept, start) {
    const st = pipe.__pipe.state;
    const ph = st.phases;
    const last = ph.length - 1;
    const time = pipe.querySelector(".pipe__time");
    if (!time) return;
    const span0 = Math.max(start - t0, 8 * 7 * DAY);
    const end = t0 + span0 + Math.max(14 * DAY, span0 * 0.1);
    const x = (t) => `${(((Math.min(Math.max(t, t0), end) - t0) / (end - t0)) * 100).toFixed(3)}%`;
    const w = (a, b) => `${(((Math.min(b, end) - Math.max(a, t0)) / (end - t0)) * 100).toFixed(3)}%`;
    // months
    let months = "";
    let lines = "";
    const d = new Date(t0);
    let m = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
    while (m < end) {
      const md = new Date(m);
      const pos = (m - t0) / (end - t0);
      const label =
        md.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }) +
        (md.getUTCMonth() === 0 ? ` ’${String(md.getUTCFullYear()).slice(2)}` : "");
      lines += `<span class="pipe__line" style="--x: ${x(m)}"></span>`;
      if (pos < 0.95) months += `<span class="pipe__month" style="--x: ${x(m)}">${label}</span>`;
      m = Date.UTC(md.getUTCFullYear(), md.getUTCMonth() + 1, 1);
    }
    pipe.querySelector(".pipe__lines").innerHTML = lines;
    pipe.querySelector(".pipe__months").innerHTML = months;
    // phases, then notice, then the start
    let at = t0;
    let lane = "";
    const said = [];
    ph.slice(0, last).forEach((p, i) => {
      const to = at + p.weeks * 7 * DAY;
      if (p.weeks > 0) {
        lane += `<span class="pipe__seg${i % 2 ? " pipe__seg--alt" : ""}" style="--x: ${x(at)}; --w: ${w(at, to)}" title="${esc(
          `${p.name} · ${fmtWeeks(p.weeks)} · ${fmtDate(at)} to ${fmtDate(to)}`
        )}"><span>${esc(p.name)}</span></span>`;
        said.push(`${p.name} ${fmtWeeks(p.weeks)}`);
      }
      at = to;
    });
    if (st.notice > 0) {
      lane += `<span class="pipe__seg pipe__seg--notice" style="--x: ${x(accept)}; --w: ${w(accept, start)}" title="${esc(
        `Notice and leave · ${fmtWeeks(st.notice)}`
      )}"><span>Notice + leave</span></span>`;
    }
    lane += `<span class="pipe__pin" style="--x: ${x(start)}"><span>Start</span></span>`;
    pipe.querySelector(".pipe__lane").innerHTML = lane;
    // Japan's fixed dates; a label drops to a second line when it would touch the one before
    const width = pipe.querySelector(".pipe__jp").clientWidth || 700;
    const marks = [];
    for (let y = new Date(t0).getUTCFullYear() - 1; y <= new Date(end).getUTCFullYear(); y++) {
      JAPAN.forEach(([mo, day, len, label]) => {
        const a = Date.UTC(y, mo, day);
        const b = a + len * DAY;
        if (b > t0 && a < end) marks.push({ a, b, label });
      });
    }
    marks.sort((p, q) => p.a - q.a);
    const ends = [-1, -1];
    let jp = "";
    marks.forEach(({ a, b, label }) => {
      const lw = label.length * 6.4 + 4;
      const left = Math.max(0, Math.min(((Math.max(a, t0) - t0) / (end - t0)) * width, width - lw));
      const row = left > ends[0] ? 0 : 1;
      ends[row] = left + lw + 8;
      jp += `<span class="pipe__band" style="--x: ${x(a)}; --w: ${w(a, b)}"></span>`;
      jp += `<span class="pipe__jl" style="--x: ${((left / width) * 100).toFixed(3)}%; --row: ${row}">${label}</span>`;
    });
    const jpEl = pipe.querySelector(".pipe__jp");
    jpEl.innerHTML = jp;
    jpEl.classList.toggle("is-two", ends[1] > -1);
    time.setAttribute(
      "aria-label",
      `Timeline from kickoff on ${fmtDate(t0, true)}: ${said.join(", ")}. Offer accepted ${fmtDate(accept, true)}; ` +
        `${fmtWeeks(st.notice)} of notice and leave; start ${fmtDate(start, true)}.`
    );
  }

  function pipeInput(el) {
    const pipe = el.closest(".pipe");
    if (!pipe || !pipe.__pipe || !canEdit) return;
    const st = pipe.__pipe.state;
    const row = el.closest(".pipe__row");
    const i = row ? Number(row.dataset.i) : -1;
    if (el.classList.contains("pipe__name") && st.phases[i]) st.phases[i].name = el.value.slice(0, 60);
    else if (el.classList.contains("pipe__people") && st.phases[i]) st.phases[i].people = Math.round(num(el.value));
    else if (el.classList.contains("pipe__weeks") && st.phases[i]) st.phases[i].weeks = num(el.value);
    else if (el.classList.contains("pipe__notice")) st.notice = num(el.value);
    else if (el.classList.contains("pipe__date")) {
      if (Number.isNaN(parseDay(el.value))) return;
      st.start = el.value;
    } else return;
    pipe.__pipe.note = "";
    updatePipe(pipe);
  }

  // Save: put the numbers in data-saved (none when they equal the defaults), then publish deck.html for everyone.
  async function pipeSave(pipe) {
    const P = pipe.__pipe;
    const cur = JSON.stringify(P.state);
    const before = pipe.getAttribute("data-saved");
    const toDefault = cur === P.defaults;
    if (toDefault) pipe.removeAttribute("data-saved");
    else pipe.setAttribute("data-saved", pipeCompact(P.state));
    const restore = () => {
      if (before === null) pipe.removeAttribute("data-saved");
      else pipe.setAttribute("data-saved", before);
    };
    P.busy = true;
    P.note = "";
    updatePipe(pipe);
    try {
      const ed = await loadEditor();
      const ok = await ed.publish(`Save the pipeline numbers (${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC)`);
      if (!ok) {
        restore();
      } else {
        P.saved = toDefault ? null : cur;
        P.note = "Saved for everyone · live in about a minute";
      }
    } catch (err) {
      restore();
      P.note = "";
      P.busy = false;
      updatePipe(pipe);
      const s = pipe.querySelector(".pipe__status");
      if (s) s.textContent = `Not saved: ${err.message || err}`;
      return;
    }
    P.busy = false;
    updatePipe(pipe);
  }

  function pipeClick(btn) {
    const pipe = btn.closest(".pipe");
    if (!pipe || !pipe.__pipe) return;
    const P = pipe.__pipe;
    if (btn.classList.contains("pipe__unlock")) return unlockEditing();
    if (P.busy || !canEdit) return;
    const st = P.state;
    let focus = null;
    if (btn.classList.contains("pipe__add")) {
      const at = st.phases.length - 1;
      st.phases.splice(at, 0, { name: "New phase", people: st.phases[Math.max(0, at - 1)].people, weeks: 1 });
      focus = at;
    } else if (btn.classList.contains("pipe__del")) {
      const i = Number(btn.closest(".pipe__row").dataset.i);
      if (st.phases.length <= 2) return;
      st.phases.splice(i, 1);
    } else if (btn.classList.contains("pipe__save")) {
      pipeSave(pipe);
      return;
    } else if (btn.classList.contains("pipe__reset")) {
      P.state = JSON.parse(P.defaults);
    } else return;
    P.note = "";
    renderPipe(pipe);
    if (focus !== null) {
      const input = pipe.querySelector(`.pipe__row[data-i="${focus}"] .pipe__name`);
      if (input) {
        input.focus();
        input.select();
      }
    }
  }


  // ---------------------------------------------------------------- channel scores (Channels slide)
  // A six-axis hexagon per channel, 1–99, higher is better on every axis. The channel rows (.chan__row[data-ch]) and the
  // "when and how" items pick the channel. data-defaults holds my scores; data-saved, when present, the scores Jay
  // published with Save, and everyone opens on those. Default puts my scores back on screen; Save after it publishes them.
  const AX_TIP = {
    Speed: "How fast it turns up qualified first interviews",
    Cost: "Cost per hire, inverted: higher is cheaper (agency fees, licences, ads, events)",
    "Niche fit": "Reaches passive, senior, bilingual enterprise sellers",
    Intent: "How warm and interested people are when they arrive",
    Volume: "How many people it can keep supplying",
    "Low lift": "How little recruiter and hiring-manager time it needs",
  };
  const score = (v) => Math.max(1, Math.min(99, Math.round(Number(v) || 1)));
  function radarRead(raw) {
    try {
      const o = raw ? JSON.parse(raw) : null;
      if (!o || !Array.isArray(o.scores) || !o.scores.length) return null;
      return { axes: Array.isArray(o.axes) ? o.axes.map(String) : null, scores: o.scores.map((r) => [0, 1, 2, 3, 4, 5].map((k) => score(r && r[k]))) };
    } catch (err) {
      return null;
    }
  }
  const radarNames = (radar) =>
    Array.from(radar.closest(".slide").querySelectorAll(".chan__row[data-ch]"), (r) => {
      const n = r.querySelector(".chan__name");
      return (n ? n.textContent : r.textContent).trim();
    });
  function initRadar(radar) {
    if (!radar.__r) {
      const d = radarRead(radar.dataset.defaults);
      if (!d || !d.axes || d.axes.length !== 6) return;
      const s = radarRead(radar.dataset.saved);
      const state = d.scores.map((row, i) => (s && s.scores[i] ? s.scores[i] : row).slice());
      radar.__r = {
        axes: d.axes,
        defaults: JSON.stringify(d.scores),
        saved: s ? JSON.stringify(state) : null,
        state,
        sel: 0,
        ghost: -1,
        busy: false,
        note: "",
      };
    }
    renderRadar(radar);
  }
  // Geometry in SVG units: radius 100 around 0,0; axis k points up, then clockwise every 60 degrees.
  const AX = (k, r) => {
    const a = ((-90 + k * 60) * Math.PI) / 180;
    return [Math.cos(a) * r, Math.sin(a) * r];
  };
  const poly = (vals) => vals.map((v, k) => AX(k, v).map((n) => n.toFixed(1)).join(",")).join(" ");
  function renderRadar(radar) {
    const R = radar.__r;
    const out = radar.querySelector(".radar__out");
    if (!R || !out) return;
    const rings = [25, 50, 75, 100].map((r) => `<polygon class="radar__ring" points="${poly([r, r, r, r, r, r])}"/>`).join("");
    const spokes = [0, 1, 2, 3, 4, 5].map((k) => `<line class="radar__spoke" x1="0" y1="0" x2="${AX(k, 100)[0].toFixed(1)}" y2="${AX(k, 100)[1].toFixed(1)}"/>`).join("");
    const labels = R.axes
      .map((name, k) => {
        const [x, y] = AX(k, 126);
        return `<label class="radar__ax${name === "Speed" ? " radar__ax--hot" : ""}" style="left:${(((x + 150) / 300) * 100).toFixed(2)}%;top:${(((y + 138) / 276) * 100).toFixed(2)}%" title="${esc(AX_TIP[name] || name)}"><span>${esc(name)}</span><input class="radar__in" data-k="${k}" type="number" inputmode="numeric" min="1" max="99" step="1"></label>`;
      })
      .join("");
    out.innerHTML = `
      <div class="radar__top"><p class="radar__name"></p><p class="radar__ovr"><span></span><small>avg</small></p></div>
      <div class="radar__plot">
        <svg viewBox="-150 -138 300 276" aria-hidden="true">${rings}${spokes}<polygon class="radar__ghost" points=""/><polygon class="radar__shape" points=""/></svg>
        ${labels}
      </div>
      <p class="radar__key">My scores, 1–99, higher is better on every axis.</p>
      <div class="radar__actions">
        <button type="button" class="pipe__btn radar__unlock"><span class="ic ic--lock" aria-hidden="true"></span>Unlock to edit</button>
        <button type="button" class="pipe__btn radar__save"><span class="ic ic--save" aria-hidden="true"></span>Save</button>
        <button type="button" class="pipe__btn radar__reset"><span class="ic ic--loop" aria-hidden="true"></span>Default</button>
        <span class="radar__status" aria-live="polite"></span>
      </div>`;
    drawRadar(radar);
  }
  function drawRadar(radar) {
    const R = radar.__r;
    if (!R || !radar.querySelector(".radar__shape")) return;
    const names = radarNames(radar);
    R.sel = Math.min(R.sel, Math.max(0, names.length - 1));
    const vals = R.state[R.sel] || [1, 1, 1, 1, 1, 1];
    radar.querySelector(".radar__name").textContent = names[R.sel] || "";
    radar.querySelector(".radar__ovr span").textContent = Math.round(vals.reduce((a, b) => a + b, 0) / 6);
    radar.querySelector(".radar__shape").setAttribute("points", poly(vals));
    const g = R.ghost >= 0 && R.ghost !== R.sel ? R.state[R.ghost] : null;
    radar.querySelector(".radar__ghost").setAttribute("points", g ? poly(g) : "");
    radar.querySelectorAll(".radar__in").forEach((input) => {
      if (document.activeElement !== input) input.value = vals[Number(input.dataset.k)];
    });
    const slide = radar.closest(".slide");
    slide.querySelectorAll("[data-ch]").forEach((el) => {
      const on = Number(el.dataset.ch) === R.sel;
      el.classList.toggle("is-on", on);
      if (el.classList.contains("chan__row")) el.setAttribute("aria-pressed", on ? "true" : "false");
    });
    const cur = JSON.stringify(R.state);
    const published = R.saved !== null ? R.saved : R.defaults;
    const isDefault = cur === R.defaults;
    const isPublished = cur === published;
    lockInputs(radar);
    const status = radar.querySelector(".radar__status");
    status.textContent = !canEdit
      ? ""
      : R.busy
      ? "Saving…"
      : R.note && isPublished
        ? R.note
        : isPublished
          ? R.saved !== null
            ? "Saved for everyone"
            : "Default scores"
          : isDefault
            ? "Default scores, not saved"
            : "Not saved";
    radar.querySelector(".radar__save").disabled = R.busy || isPublished;
    radar.querySelector(".radar__reset").disabled = R.busy || isDefault;
  }
  function radarSelect(radar, i) {
    if (!radar || !radar.__r) return;
    radar.__r.sel = i;
    radar.__r.ghost = -1;
    drawRadar(radar);
  }
  function pickChannel(el) {
    const radar = el.closest(".slide") && el.closest(".slide").querySelector(".radar");
    if (radar) radarSelect(radar, Number(el.dataset.ch) || 0);
  }
  function radarInput(el) {
    const radar = el.closest(".radar");
    const R = radar && radar.__r;
    if (!R || !canEdit || !el.classList.contains("radar__in") || el.value === "") return;
    R.state[R.sel][Number(el.dataset.k)] = score(el.value);
    R.note = "";
    drawRadar(radar);
  }
  async function radarSave(radar) {
    const R = radar.__r;
    const cur = JSON.stringify(R.state);
    const before = radar.getAttribute("data-saved");
    const toDefault = cur === R.defaults;
    if (toDefault) radar.removeAttribute("data-saved");
    else radar.setAttribute("data-saved", JSON.stringify({ scores: R.state }));
    R.busy = true;
    R.note = "";
    drawRadar(radar);
    try {
      const ed = await loadEditor();
      const ok = await ed.publish(`Save the channel scores (${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC)`);
      if (ok) {
        R.saved = toDefault ? null : cur;
        R.note = "Saved for everyone · live in about a minute";
      } else if (before === null) radar.removeAttribute("data-saved");
      else radar.setAttribute("data-saved", before);
    } catch (err) {
      if (before === null) radar.removeAttribute("data-saved");
      else radar.setAttribute("data-saved", before);
      R.busy = false;
      drawRadar(radar);
      radar.querySelector(".radar__status").textContent = `Not saved: ${err.message || err}`;
      return;
    }
    R.busy = false;
    drawRadar(radar);
  }
  function radarClick(btn) {
    const radar = btn.closest(".radar");
    const R = radar && radar.__r;
    if (!R) return;
    if (btn.classList.contains("radar__unlock")) return unlockEditing();
    if (R.busy || !canEdit) return;
    if (btn.classList.contains("radar__save")) return radarSave(radar);
    if (btn.classList.contains("radar__reset")) {
      R.state = JSON.parse(R.defaults);
      R.note = "";
      drawRadar(radar);
    }
  }
  // Hovering another channel draws its shape as a dashed outline, to compare.
  deck.addEventListener("mouseover", (e) => {
    const ch = e.target.closest && e.target.closest(".chan__row[data-ch]");
    const slide = e.target.closest && e.target.closest(".slide");
    const radar = slide && slide.querySelector(".radar");
    if (!radar || !radar.__r) return;
    const g = ch ? Number(ch.dataset.ch) : -1;
    if (g !== radar.__r.ghost) {
      radar.__r.ghost = g;
      drawRadar(radar);
    }
  });

  // ---------------------------------------------------------------- Harvey Enterprise AE roster (Profiles slide)
  // One row per AE, no names: [region, joined YYYY-MM, path, last company, last role, other employers, sector,
  // legal background Y/A/N, flags S(oftware) A(I-native) L(egal), tags IH(in-house) F(ounding)]. Filters by region and
  // year joined; a company search counts and lists who worked there.
  const RO_REG = { US: "US", UK: "UK & Ireland", DACH: "DACH", APAC: "APAC", CA: "Canada" };
  const RO_SEC = {
    saas: "Horizontal SaaS",
    sec: "Security & privacy",
    data: "Data & infra",
    int: "Moved up inside Harvey",
    ai: "AI-native",
    legal: "Legal tech & legal",
    fin: "Fintech & procurement",
    big: "Big Tech",
    other: "Other",
  };
  const RO_FLAGS = [
    ["S", "Software", "Sold B2B software before Harvey"],
    ["A", "AI-native", "Worked at an AI-first company (e.g. Hebbia, Cognition, WRITER)"],
    ["L", "Legal", "Legal tech, legal information or law practice"],
  ];
  const RO_COH = { all: "All years", old: "Before 2026", new: "2026" };
  const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
  const roJoined = (ym) => {
    const m = /^(\d{4})-(\d{2})$/.exec(ym);
    return m ? `${MONTHS[Number(m[2]) - 1]} ${m[1]}` : ym;
  };
  const roEmployers = (r) => [r[3], ...String(r[5] || "").split(";")].map((e) => e.trim()).filter(Boolean);
  const roCompany = (e) => e.replace(/\s*\((?:about|from|Head|co-founder|secondee)[^)]*\)/gi, "").trim();
  const pct = (k, n) => (n ? Math.round((k / n) * 100) : 0);
  function initRoster(el) {
    if (!el.__ro) {
      let rows = [];
      try {
        rows = JSON.parse((el.querySelector(".roster__data") || {}).textContent || "[]");
      } catch (err) {
        rows = [];
      }
      if (!rows.length) return;
      el.__ro = { rows, reg: "all", coh: "all", q: "" };
    }
    renderRoster(el);
  }
  function renderRoster(el) {
    const out = el.querySelector(".roster__out");
    if (!out || !el.__ro) return;
    out.innerHTML = `
      <div class="ro__bar">
        <div class="ro__chips" data-kind="reg" role="group" aria-label="Region"></div>
        <div class="ro__chips" data-kind="coh" role="group" aria-label="Joined Harvey"></div>
      </div>
      <div class="ro__grid">
        <div class="ro__col">
          <p class="label ro__h">Background <span>· overlap allowed</span></p>
          <div class="ro__flags"></div>
        </div>
        <div class="ro__col">
          <p class="label ro__h">Last company before the Enterprise AE seat</p>
          <ol class="ro__secs"></ol>
        </div>
        <div class="ro__col ro__col--search">
          <label class="ro__search"><span class="ic ic--search" aria-hidden="true"></span><input class="ro__q" type="search" placeholder="Type a company: Slack, OneTrust, Clio…" autocomplete="off" spellcheck="false"></label>
          <div class="ro__hits" aria-live="polite"></div>
        </div>
      </div>`;
    drawRoster(el);
  }
  function roFilter(rows, reg, coh) {
    return rows.filter(
      (r) => (reg === "all" || r[0] === reg) && (coh === "all" || (coh === "new" ? r[1] >= "2026" : r[1] < "2026"))
    );
  }
  function drawRoster(el) {
    const S = el.__ro;
    if (!S || !el.querySelector(".ro__flags")) return;
    const rows = roFilter(S.rows, S.reg, S.coh);
    const n = rows.length;
    // chips: region counts follow the year filter, year counts follow the region filter
    const chip = (kind, key, label, count) =>
      `<button type="button" class="ro__chip" data-kind="${kind}" data-key="${key}" aria-pressed="${S[kind] === key}">${esc(label)} <b>${count}</b></button>`;
    el.querySelector('.ro__chips[data-kind="reg"]').innerHTML =
      chip("reg", "all", "All regions", roFilter(S.rows, "all", S.coh).length) +
      Object.keys(RO_REG)
        .map((k) => chip("reg", k, RO_REG[k], roFilter(S.rows, k, S.coh).length))
        .join("");
    el.querySelector('.ro__chips[data-kind="coh"]').innerHTML = Object.keys(RO_COH)
      .map((k) => chip("coh", k, RO_COH[k], roFilter(S.rows, S.reg, k).length))
      .join("");
    // background shares, with joined-before-2026 vs 2026 under each
    const old = roFilter(S.rows, S.reg, "old");
    const neu = roFilter(S.rows, S.reg, "new");
    const share = (list, f) => list.filter((r) => r[8].includes(f)).length;
    el.querySelector(".ro__flags").innerHTML = RO_FLAGS.map(([f, name, tip]) => {
      const k = share(rows, f);
      const po = old.length ? `${pct(share(old, f), old.length)}%` : "–";
      const pn = neu.length ? `${pct(share(neu, f), neu.length)}%` : "–";
      return `<div class="ro__flag" title="${esc(tip)}">
          <p class="ro__flag-top"><span class="ro__flag-name">${name}</span><span class="ro__flag-pct">${pct(k, n)}%</span></p>
          <span class="ro__bar1"><i style="width:${pct(k, n)}%"></i></span>
          <p class="ro__flag-sub">${k} of ${n} · joined before 2026 ${po} → 2026 ${pn}</p>
        </div>`;
    }).join("");
    // last company sector
    const secs = {};
    rows.forEach((r) => (secs[r[6]] = (secs[r[6]] || 0) + 1));
    const top = Math.max(1, ...Object.values(secs));
    el.querySelector(".ro__secs").innerHTML = Object.entries(secs)
      .sort((a, b) => b[1] - a[1])
      .map(
        ([k, c]) =>
          `<li class="ro__sec${k === "legal" ? " is-legal" : ""}${k === "ai" ? " is-ai" : ""}"><span class="ro__sec-name">${esc(RO_SEC[k] || k)}</span><span class="ro__bar2"><i style="width:${((c / top) * 100).toFixed(1)}%"></i></span><span class="ro__sec-n">${c}<small> · ${pct(c, n)}%</small></span></li>`
      )
      .join("");
    drawHits(el, rows);
  }
  function drawHits(el, rows) {
    const S = el.__ro;
    const box = el.querySelector(".ro__hits");
    const n = rows.length;
    const q = S.q.trim().toLowerCase();
    if (q.length < 2) {
      // no search yet: the most common companies, each one a shortcut
      const count = {};
      rows.forEach((r) =>
        new Set(roEmployers(r).map(roCompany).filter((c) => c !== "Harvey")).forEach((c) => (count[c] = (count[c] || 0) + 1))
      );
      const list = Object.entries(count)
        .filter(([, c]) => c > 1)
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 12);
      box.innerHTML = `<p class="ro__hits-h">Most common companies, anywhere in the career</p>
        <div class="ro__picks">${list.map(([c, k]) => `<button type="button" class="ro__pick" data-q="${esc(c)}">${esc(c)} <b>${k}</b></button>`).join("") || '<span class="ro__none">None twice in this filter.</span>'}</div>`;
      return;
    }
    const hits = rows.filter((r) => roEmployers(r).some((e) => e.toLowerCase().includes(q)));
    const mark = (t) => {
      const i = t.toLowerCase().indexOf(q);
      return i < 0 ? esc(t) : `${esc(t.slice(0, i))}<mark>${esc(t.slice(i, i + q.length))}</mark>${esc(t.slice(i + q.length))}`;
    };
    box.innerHTML = `<p class="ro__hits-h"><b>${hits.length}</b> of ${n} worked at “${esc(S.q.trim())}” · <b>${n ? ((hits.length / n) * 100).toFixed(1) : 0}%</b></p>
      <ol class="ro__list">${hits
        .map((r) => {
          const last = r[3] === "Harvey" ? `${esc(r[4])} at Harvey` : `${esc(r[4])} · ${mark(r[3])}`;
          const also = r[5] ? `<span class="ro__also">Also ${mark(r[5])}</span>` : "";
          const tags = [r[9].includes("F") ? "founding" : "", r[9].includes("IH") ? "in-house" : ""].filter(Boolean).join(", ");
          return `<li class="ro__hit"><span class="ro__meta">${esc(RO_REG[r[0]] || r[0])} · joined ${esc(roJoined(r[1]))}${tags ? ` · ${tags}` : ""}</span><span class="ro__last">${last}</span>${also}</li>`;
        })
        .join("")}</ol>${hits.length ? "" : '<p class="ro__none">No one in this filter. Try another spelling or clear the filters.</p>'}`;
  }
  function rosterClick(btn) {
    const el = btn.closest(".roster");
    const S = el && el.__ro;
    if (!S) return;
    if (btn.classList.contains("ro__chip")) S[btn.dataset.kind] = btn.dataset.key;
    else if (btn.classList.contains("ro__pick")) {
      S.q = btn.dataset.q;
      const input = el.querySelector(".ro__q");
      if (input) input.value = S.q;
    } else return;
    drawRoster(el);
  }
  function rosterInput(input) {
    const el = input.closest(".roster");
    if (!el || !el.__ro || !input.classList.contains("ro__q")) return;
    el.__ro.q = input.value;
    drawHits(el, roFilter(el.__ro.rows, el.__ro.reg, el.__ro.coh));
  }

  // Swipe on touch screens.
  let sx = null;
  let sy = null;
  deck.addEventListener(
    "touchstart",
    (e) => {
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
    },
    { passive: true }
  );
  deck.addEventListener(
    "touchend",
    (e) => {
      if (sx === null || editing()) return;
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.2) go(index + (dx < 0 ? 1 : -1));
      sx = null;
    },
    { passive: true }
  );

  window.addEventListener("hashchange", () => {
    if (began) go(fromHash());
  });
  window.addEventListener("resize", () => {
    moveInk();
    deck.querySelectorAll(".pipe").forEach((p) => updatePipe(p));
  });

  // What the editor needs from the deck.
  window.Deck = {
    deck,
    get slides() {
      return slides;
    },
    get index() {
      return index;
    },
    go,
    rebuild,
    newId,
    selectPanel,
    get loadedSha() {
      return loadedSha;
    },
    setLoadedSha(sha) {
      loadedSha = Promise.resolve(sha);
    },
  };

  // ---------------------------------------------------------------- start
  // Begin once the slides are loaded, the faces are in (fallback after 700 ms) and the gate is open.
  let deckReady = false;
  let fontsReady = false;
  let began = false;
  function begin() {
    if (began || !deckReady || !fontsReady || !isOpen()) return;
    began = true;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        go(fromHash());
        if (/[?&]edit\b/.test(location.search)) openEditor();
      })
    );
    // The key hint fades after a few seconds.
    setTimeout(() => keys && keys.classList.add("is-hidden"), 6000);
  }

  // The git blob SHA of the deck.html this page loaded. The editor compares it with the repo before every save, so a
  // tab opened before someone else's save can't overwrite that save.
  let loadedSha = null;
  async function gitBlobSha(text) {
    const body = new TextEncoder().encode(text);
    const head = new TextEncoder().encode(`blob ${body.length}\0`);
    const all = new Uint8Array(head.length + body.length);
    all.set(head);
    all.set(body, head.length);
    const buf = await crypto.subtle.digest("SHA-1", all);
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  async function loadDeck() {
    try {
      const res = await fetch(`deck.html?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const text = await res.text();
      loadedSha = gitBlobSha(text).catch(() => null);
      deck.innerHTML = text;
    } catch (err) {
      deck.innerHTML =
        '<section class="slide" data-tab="Error" data-tone="smoke"><div class="slide__inner">' +
        '<h2 class="title title--m">The slides could not load.</h2>' +
        '<p class="lead">Reload the page. A file opened straight from disk cannot load them: serve the folder over http.</p>' +
        "</div></section>";
    }
    prepare();
    deckReady = true;
    begin();
  }

  const fontsIn = () => {
    fontsReady = true;
    begin();
  };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fontsIn);
  setTimeout(fontsIn, 700);
  loadDeck();
})();
