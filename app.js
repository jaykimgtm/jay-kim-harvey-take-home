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
    deck.querySelectorAll(".calc").forEach((c) => updateCalc(c));
    deck.querySelectorAll(".pipe").forEach((p) => initPipe(p));
    const seen = new Set();
    slides.forEach((slide) => {
      if (!slide.id || seen.has(slide.id)) slide.id = newId();
      seen.add(slide.id);
      slide.setAttribute("role", "tabpanel");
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
        const label = document.createElement("span");
        label.className = "tabs__part";
        label.setAttribute("aria-hidden", "true");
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

  // Panel switch (role on the questions slide, language on the message slide): one panel at a time; R toggles it.
  function selectPanel(btn) {
    const sw = btn.closest(".switch");
    const scope = btn.closest(".slide");
    if (!sw || !scope) return;
    sw.querySelectorAll("[data-panel]").forEach((b) => b.setAttribute("aria-selected", b === btn ? "true" : "false"));
    // A switch with data-group drives the panels of that group (data-key); a slide can hold several groups.
    const group = sw.dataset.group;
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
    const t = e.target;
    if (t && t.closest && t.closest('input, textarea, select, [contenteditable="true"], .ed-ui')) return;
    const k = e.key;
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
      if (sw) {
        const btns = Array.from(sw.querySelectorAll("[data-panel]"));
        const at = btns.findIndex((b) => b.getAttribute("aria-selected") === "true");
        selectPanel(btns[(at + 1) % btns.length]);
      }
    } else if (k === "e" || k === "E") {
      openEditor();
    } else if (k === "Escape") {
      toggleNotes(false);
    }
  });

  document.addEventListener("click", (e) => {
    const step = e.target.closest("[data-step]");
    if (step) return go(index + Number(step.dataset.step));
    const panelBtn = e.target.closest("[data-panel]");
    if (panelBtn) return selectPanel(panelBtn);
    const reset = e.target.closest(".calc__reset");
    if (reset) return resetCalc(reset.closest(".calc"));
    const pipeBtn = e.target.closest(".pipe button");
    if (pipeBtn) return pipeClick(pipeBtn);
  });

  // ---------------------------------------------------------------- hiring funnel (Channels slide)
  // Each step is a number input; the rate between two steps and the overall line update as you type.
  function updateCalc(calc) {
    if (!calc) return;
    const nums = Array.from(calc.querySelectorAll(".calc__in"), (i) => Math.max(0, Number(i.value) || 0));
    calc.querySelectorAll(".calc__rate").forEach((r, k) => {
      const from = nums[k];
      const to = nums[k + 1];
      r.textContent = from ? `${Math.round((to / from) * 100)}%` : "–";
      r.classList.toggle("is-odd", from > 0 && to > from);
    });
    const sum = calc.querySelector(".calc__sum");
    const first = nums[0];
    const last = nums[nums.length - 1];
    if (sum) {
      sum.textContent =
        first && last
          ? `1 hire per ${Math.round(first / last).toLocaleString("en-US")} approaches (${((last / first) * 100).toFixed(1)}%)`
          : "No hire at these numbers";
    }
  }
  function resetCalc(calc) {
    if (!calc) return;
    const defs = (calc.dataset.defaults || "").split(",");
    calc.querySelectorAll(".calc__in").forEach((input, k) => {
      if (defs[k] !== undefined) input.value = defs[k];
    });
    updateCalc(calc);
  }
  deck.addEventListener("input", (e) => {
    if (e.target.classList && e.target.classList.contains("calc__in")) updateCalc(e.target.closest(".calc"));
    else if (e.target.closest && e.target.closest(".pipe")) pipeInput(e.target);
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
    const status = pipe.querySelector(".pipe__status");
    if (status) {
      status.textContent = P.busy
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
    if (!pipe || !pipe.__pipe) return;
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
    if (P.busy) return;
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

  async function loadDeck() {
    try {
      const res = await fetch(`deck.html?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      deck.innerHTML = await res.text();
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
