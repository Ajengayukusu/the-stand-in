"use strict";
const $ = (id) => document.getElementById(id);
const state = {
  role: "guest", session: null, scenarios: [], recorder: null, chunks: [],
  prevMarks: 0, lastLine: "", shownScore: 0,
  reaction: "", reactionFromScore: 0, yarnLoose: false, sweaterScenario: null,
};
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- sweater ornaments: swap accessories to taste ----------
   Marker: ugly-sweater-ornaments. Eight toggleable ornaments drawn on
   every garment model, a scarf colour choice, and a light colour theme.
   Choices persist in localStorage and ride along in the card download. */
const ORNAMENTS = [
  ["hat", "Santa hat"], ["scarf", "Scarf"], ["garland", "Garland"],
  ["bells", "Bells"], ["canes", "Candy canes"], ["star", "Star"],
  ["brooch", "Snowflake"], ["wings", "Wings"],
];
const SCARF_COLORS = {
  crimson: ["#c1272d", "#f6eeda"], mint: ["#1d9e75", "#ffd75e"],
  gold: ["#e8a83e", "#7a1f4d"],
};
const LIGHT_THEMES = {
  model: null,
  multi: ["#ff5d47", "#ffd75e", "#3ddc97", "#ff8fb3", "#7fd4ff"],
  gold: ["#ffd75e", "#f2b63c", "#fff3c4", "#e8a83e", "#ffd75e"],
  icy: ["#bfe9ff", "#7fd4ff", "#ffffff", "#4db8e8", "#d8f4ff"],
};
state.ornaments = { on: [], scarf: "crimson", lights: "model" };
state.ornamentPop = "";
try {
  const saved = JSON.parse(localStorage.getItem("standin-ornaments-v1") || "null");
  if (saved && Array.isArray(saved.on)) {
    state.ornaments.on = saved.on.filter((id) =>
      ORNAMENTS.some(([k]) => k === id));
    if (SCARF_COLORS[saved.scarf]) state.ornaments.scarf = saved.scarf;
    if (saved.lights in LIGHT_THEMES) state.ornaments.lights = saved.lights;
  }
} catch { /* private mode: ornaments simply do not persist */ }
function saveOrnaments() {
  try {
    localStorage.setItem("standin-ornaments-v1", JSON.stringify(state.ornaments));
  } catch { /* ignore */ }
}
function renderOrnamentPicker() {
  const grid = $("ornamentGrid");
  if (!grid) return;
  grid.innerHTML = ORNAMENTS.map(([id, label]) => {
    const on = state.ornaments.on.includes(id);
    return `<button type="button" class="ornament-chip${on ? " is-on" : ""}" ` +
      `data-ornament="${id}" aria-pressed="${on}">` +
      `<span class="ornament-dot" aria-hidden="true"></span>${label}</button>`;
  }).join("");
  grid.querySelectorAll("[data-ornament]").forEach((chip) =>
    chip.addEventListener("click", () => {
      const id = chip.dataset.ornament;
      const on = state.ornaments.on.includes(id);
      state.ornaments.on = on
        ? state.ornaments.on.filter((x) => x !== id)
        : [...state.ornaments.on, id];
      state.ornamentPop = on ? "" : id;
      saveOrnaments(); renderOrnamentPicker(); drawSweater(state.session);
      state.ornamentPop = "";
    }));
  const swatch = (kind, value, label, bg) => {
    const on = state.ornaments[kind] === value;
    return `<button type="button" class="swatch${on ? " is-on" : ""}" ` +
      `data-swatch="${kind}:${value}" aria-pressed="${on}" aria-label="${label}" ` +
      `title="${label}"><span style="background:${bg}"></span></button>`;
  };
  $("scarfSwatches").innerHTML =
    swatch("scarf", "crimson", "Crimson scarf", "#c1272d") +
    swatch("scarf", "mint", "Mint scarf", "#1d9e75") +
    swatch("scarf", "gold", "Gold scarf", "#e8a83e");
  $("lightSwatches").innerHTML =
    swatch("lights", "model", "Model lights",
           "linear-gradient(135deg,#3ddc97,#f2b63c)") +
    swatch("lights", "multi", "Multicolor lights",
           "linear-gradient(135deg,#ff5d47,#ffd75e 45%,#3ddc97 75%,#7fd4ff)") +
    swatch("lights", "gold", "Gold lights",
           "linear-gradient(135deg,#fff3c4,#e8a83e)") +
    swatch("lights", "icy", "Icy lights",
           "linear-gradient(135deg,#ffffff,#4db8e8)");
  document.querySelectorAll("[data-swatch]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const [kind, value] = btn.dataset.swatch.split(":");
      state.ornaments[kind] = value;
      if (kind === "scarf" && !state.ornaments.on.includes("scarf")) {
        state.ornaments.on = [...state.ornaments.on, "scarf"];
        state.ornamentPop = "scarf";
      }
      saveOrnaments(); renderOrnamentPicker(); drawSweater(state.session);
      state.ornamentPop = "";
    }));
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { "Content-Type": "application/json",
               "X-Standin-Role": state.role, ...(opts.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}
const esc = (s) => String(s ?? "").replace(/[&<>"']/g,
  (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ---------- pages ---------- */
function showPage(name) {
  document.querySelectorAll(".page").forEach((p) => {
    const on = p.id === "page-" + name;
    p.classList.toggle("is-active", on);
    if (on && !reducedMotion) {           // replay the choreographed entrance
      p.querySelectorAll(":scope > *").forEach((el) => {
        el.style.animation = "none"; void el.offsetWidth; el.style.animation = "";
      });
    }
  });
  document.querySelectorAll(".navbtn").forEach((b) =>
    b.classList.toggle("is-active", b.dataset.page === name));
  if (name === "proof") loadProof();
  if (name === "eval") loadEval();
  window.scrollTo({ top: 0 });
}
document.querySelectorAll("[data-page]").forEach((el) =>
  el.addEventListener("click", (e) => { e.preventDefault(); showPage(el.dataset.page); }));

/* ---------- role ---------- */
$("roleSelect").addEventListener("change", (e) => {
  state.role = e.target.value;
  try { localStorage.setItem("standin-role-v1", state.role); } catch {}
  applyRole();
});
function applyRole() {
  const viewer = state.role === "viewer";
  $("sendBtn").disabled = viewer || !state.session;
  $("micBtn").disabled = viewer;
  $("turnInput").disabled = viewer;
  $("rewindBtn").disabled = viewer || !state.session;
  $("letterBtn").disabled = viewer || !state.session;
  $("coachBox").hidden = !(state.role === "coach" || state.role === "owner") || !state.session;
  const owner = state.role === "owner";
  for (const id of ["fileLetterBtn", "fileScoreBtn", "drillBtn"]) {
    const btn = $(id);
    if (btn) { btn.disabled = !owner; btn.title = owner ? "" : "Owner only"; }
  }
  $("composerNote").textContent = viewer
    ? "Viewer is read-only. Switch role to rehearse." : "";
}

/* ---------- sweater status board: a different ugly sweater per scenario ----------
   Marker: ugly-sweater-max ugly-sweater-max-2 ugly-sweater-models ugly-sweater-flyio-christmas.
   Every scenario switch changes the WHOLE garment: body colour, collar,
   sleeve silhouette, band pattern, centrepiece, light colours, pom-pom
   placement. Landlord is a green reindeer crew neck, manager a navy
   turtleneck with argyle and a briefcase clock, clinic a cream and teal
   three-quarter sleeve with a medical cross and heartbeat, custom a plum
   bell sleeve with a star. All share full yarn stitch texture, THE STAND-IN
   knitted across the chest, lights that fill with score and react live,
   pom-poms, and a loose yarn thread when the boundary breaks. Marks
   recolor band stitches in order. */
function drawSweater(session) {
  const svg = $("sweater");
  svg.setAttribute("viewBox", "0 0 320 264");
  const scenario = session ? session.scenario : "landlord";
  const marks = [];
  if (session) {
    for (const t of session.turns) for (const m of t.marks || []) marks.push(m.kind);
  }
  const score = session ? session.score : 0;
  const lastMark = marks.length ? marks[marks.length - 1] : "";
  const color = { boundary_kept: "#c4b5fd", boundary_breached: "#f0abfc",
                  clear_ask: "#e9d5ff", fact_used: "#ffffff",
                  next_step: "#a78bfa", delay: "#8b5cf6", apology: "#e879f9" };

  /* One complete garment design per scenario. Nothing but the data layer
     (mark stitches, score band) is shared between models. */
  const THEMES = {
    landlord: {
      body: ["#4c1d95", "#312e81", "#1e1b4b"], outline: "#170f38",
      collar: "crew", collarMain: "#c1272d", collarTrim: "#ddd6fe",
      nameGround: "#701a75", nameTrim: ["#f0abfc", "#34d399"],
      namePalette: ["#ffffff", "#f0abfc", "#ddd6fe", "#fbbf24", "#ffffff"],
      bandStyle: "fairisle", bandGround: "#7e22ce", bandTrim: ["#f0abfc", "#34d399"],
      sleeveStripes: ["#f0abfc", "#c1272d", "#ddd6fe"],
      cuff: "#c1272d", hem: "#1e1b4b", hemRib: "#6d28d9",
      wire: "#170f38", offBulb: "#4c1d95",
      bulbs: ["#f0abfc", "#ffffff", "#fbbf24", "#34d399", "#e879f9"],
      scoreFill: "#f0abfc", scoreEmpty: "#2e1065", centre: "reindeer",
      poms: [[160, 38, 7, "#ffffff", "#f0abfc"], [76, 230, 7.5, "#e879f9", "#ffffff"],
             [244, 230, 7.5, "#e879f9", "#ffffff"], [38, 184, 6.5, "#fbbf24", "#f0abfc"],
             [282, 184, 6.5, "#fbbf24", "#f0abfc"]],
    },
    manager: {
      body: ["#2b3a7d", "#1d2a5e", "#131c42"], outline: "#0a1030",
      collar: "turtle", collarMain: "#7a1f2d", collarTrim: "#f2b63c",
      nameGround: "#7a1f2d", nameTrim: ["#f2b63c", "#f6eeda"],
      namePalette: ["#ffd75e", "#f6eeda", "#ffd75e", "#f6eeda", "#ffd75e"],
      bandStyle: "argyle", bandGround: "#7a1f2d", bandTrim: ["#f2b63c", "#f6eeda"],
      sleeveStripes: ["#f2b63c", "#7a1f2d", "#f6eeda"],
      cuff: "#7a1f2d", hem: "#131c42", hemRib: "#2b3a7d",
      wire: "#0a1030", offBulb: "#2c3a6e",
      bulbs: ["#ffd75e", "#f6eeda", "#ff5d47", "#ffd75e", "#f6eeda"],
      scoreFill: "#ffd75e", scoreEmpty: "#101736", centre: "briefcase",
      poms: [[84, 232, 7, "#ffd75e", "#7a1f2d"], [236, 232, 7, "#ffd75e", "#7a1f2d"],
             [160, 234, 6.5, "#f6eeda", "#ffd75e"]],
    },
    clinic: {
      body: ["#f7efdc", "#f1e4c8", "#e6d3ac"], outline: "#9a7c4f",
      collar: "crew", collarMain: "#0e7c86", collarTrim: "#ff5d47",
      nameGround: "#0e7c86", nameTrim: ["#ff5d47", "#ffd75e"],
      namePalette: ["#ffffff", "#ffd75e", "#ffffff", "#ffb3ab", "#ffffff"],
      bandStyle: "snow", bandGround: "#0e7c86", bandTrim: ["#ffd75e", "#ff8fb3"],
      sleeveStripes: ["#ff5d47", "#0e7c86", "#ffd75e"],
      cuff: "#0e7c86", hem: "#e6d3ac", hemRib: "#0e7c86",
      wire: "#0b5560", offBulb: "#b9a67f",
      bulbs: ["#ff5d47", "#ffffff", "#14b8c4", "#ff8fb3", "#ffd75e"],
      scoreFill: "#0e7c86", scoreEmpty: "#d8c49a", centre: "clinic",
      poms: [[92, 232, 6.5, "#ff5d47", "#ffffff"], [126, 234, 6.5, "#14b8c4", "#ffffff"],
             [160, 235, 6.5, "#ffd75e", "#ff8fb3"], [194, 234, 6.5, "#14b8c4", "#ffffff"],
             [228, 232, 6.5, "#ff5d47", "#ffffff"]],
    },
    custom: {
      body: ["#a855f7", "#7c3aed", "#581c87"], outline: "#3b0764",
      collar: "mock", collarMain: "#ede9fe", collarTrim: "#e879f9",
      nameGround: "#3b0764", nameTrim: ["#f0abfc", "#fbbf24"],
      namePalette: ["#fbbf24", "#f0abfc", "#ffffff", "#34d399", "#fbbf24"],
      bandStyle: "zigzag", bandGround: "#3b0764", bandTrim: ["#fbbf24", "#34d399"],
      sleeveStripes: ["#fbbf24", "#f0abfc", "#34d399"],
      cuff: "#ede9fe", hem: "#581c87", hemRib: "#a855f7",
      wire: "#3b0764", offBulb: "#6d28d9",
      bulbs: ["#fbbf24", "#f0abfc", "#ffffff", "#34d399", "#e879f9"],
      scoreFill: "#f0abfc", scoreEmpty: "#3b0764", centre: "star",
      poms: [[124, 34, 6, "#fbbf24", "#f0abfc"], [160, 30, 7, "#f0abfc", "#fbbf24"],
             [196, 34, 6, "#ffffff", "#fbbf24"], [76, 230, 7, "#fbbf24", "#f0abfc"],
             [244, 230, 7, "#fbbf24", "#f0abfc"]],
    },
  };
  const T = THEMES[scenario] || THEMES.custom;

  /* Silhouette per model: long crew, squared turtleneck, three-quarter
     sleeve, bell sleeve. Every path mirror exact around x=160. */
  const BODIES = {
    landlord: "M112 26 L74 34 L40 52 L24 178 L58 186 L70 128 L70 230 L250 230 " +
              "L250 128 L262 186 L296 178 L280 52 L246 34 L208 26 " +
              "C192 44 128 44 112 26 Z",
    manager: "M110 24 L70 30 L38 48 L24 178 L58 186 L70 128 L70 230 L250 230 " +
             "L250 128 L262 186 L296 178 L282 48 L250 30 L210 24 " +
             "C194 38 126 38 110 24 Z",
    clinic: "M112 26 L74 34 L42 52 L32 148 L64 154 L70 124 L70 230 L250 230 " +
            "L250 124 L256 154 L288 148 L278 52 L246 34 L208 26 " +
            "C192 44 128 44 112 26 Z",
    custom: "M112 26 L74 34 L42 52 L16 184 L60 192 L70 128 L70 230 L250 230 " +
            "L250 128 L260 192 L304 184 L278 52 L246 34 L208 26 " +
            "C192 44 128 44 112 26 Z",
  };
  const body = BODIES[scenario] || BODIES.custom;
  const torso = "M70 34 L250 34 L250 230 L70 230 Z";

  /* Pixel-knit helper: one yarn pixel with a darker under-edge. */
  const px = (x, y, s, fill) =>
    `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="1.4" fill="${fill}" ` +
    `stroke="rgba(20,8,4,.35)" stroke-width=".7"/>`;

  function snowflake(cx, cy, r, ink, dot) {
    const d = r * .72;
    return `<g stroke="${ink}" stroke-width="2.6" stroke-linecap="round">` +
      `<line x1="${cx - r}" y1="${cy}" x2="${cx + r}" y2="${cy}"/>` +
      `<line x1="${cx}" y1="${cy - r}" x2="${cx}" y2="${cy + r}"/>` +
      `<line x1="${cx - d}" y1="${cy - d}" x2="${cx + d}" y2="${cy + d}"/>` +
      `<line x1="${cx + d}" y1="${cy - d}" x2="${cx - d}" y2="${cy + d}"/></g>` +
      `<circle cx="${cx}" cy="${cy}" r="2.2" fill="${dot}"/>`;
  }
  function pixelTree(cx, cy) {
    return px(cx - 3, cy - 9, 6, "#3ddc97") + px(cx - 6, cy - 3, 6, "#3ddc97") +
           px(cx, cy - 3, 6, "#3ddc97") + px(cx - 9, cy + 3, 6, "#2bb673") +
           px(cx - 3, cy + 3, 6, "#2bb673") + px(cx + 3, cy + 3, 6, "#2bb673") +
           px(cx - 2.5, cy + 9, 5, "#8a5a33") +
           `<circle cx="${cx}" cy="${cy - 11}" r="2.4" fill="#ffd75e"/>`;
  }

  /* Chest bands, a different knit pattern for every model. */
  function band(y, flip) {
    let out = `<rect x="70" y="${y}" width="180" height="24" fill="${T.bandGround}"/>` +
      `<rect x="70" y="${y - 4}" width="180" height="3" fill="${T.bandTrim[0]}"/>` +
      `<rect x="70" y="${y + 25}" width="180" height="3" fill="${T.bandTrim[1]}"/>`;
    if (T.bandStyle === "argyle") {
      const fills = ["#2b3a7d", "#f2b63c", "#f6eeda"];
      for (let i = 0; i < 6; i++) {
        const cx = 85 + i * 30, cy = y + 12;
        out += `<path d="M${cx} ${cy - 11} L${cx + 13} ${cy} L${cx} ${cy + 11} L${cx - 13} ${cy} Z" ` +
               `fill="${fills[(i + flip) % 3]}" stroke="rgba(20,8,4,.4)" stroke-width="1"/>` +
               `<path d="M${cx - 13} ${cy - 11} L${cx + 13} ${cy + 11} M${cx + 13} ${cy - 11} ` +
               `L${cx - 13} ${cy + 11}" stroke="#f6eeda" stroke-width="1.6" ` +
               `stroke-dasharray="3.4 3" fill="none"/>`;
      }
    } else if (T.bandStyle === "zigzag") {
      const rows = [["#fbbf24", 5], ["#f0abfc", 12], ["#34d399", 19]];
      for (const [ink, dy] of rows) {
        let d = `M70 ${y + dy + 3}`;
        for (let i = 0; i < 12; i++) {
          d += ` L${77.5 + i * 15} ${y + dy - 3} L${85 + i * 15} ${y + dy + 3}`;
        }
        out += `<path d="${d}" fill="none" stroke="${ink}" stroke-width="3.2" ` +
               `stroke-linejoin="round" stroke-linecap="round"/>`;
      }
      for (let i = 0; i < 6; i++) {
        out += `<circle cx="${85 + i * 30}" cy="${y + 12}" r="2.4" fill="#ffffff"/>`;
      }
    } else if (T.bandStyle === "snow") {
      for (let i = 0; i < 6; i++) {
        const cx = 85 + i * 30, cy = y + 12;
        out += snowflake(cx, cy, 8, "#ffffff", (i + flip) % 2 ? "#ff5d47" : "#ffd75e");
      }
    } else {
      for (let i = 0; i < 6; i++) {
        const cx = 85 + i * 30, cy = y + 12;
        out += (i + flip) % 2 === 0
          ? snowflake(cx, cy, 7, "#f6eeda", "#f2b63c") : pixelTree(cx, cy);
      }
    }
    return out;
  }

  /* Fly.io balloon knitted into landlord and custom centrepieces only. */
  function flyBalloon(cx, cy, scale, main, accent) {
    const w=31*scale,h=29*scale;
    return `<g><path d="M${cx} ${cy+h} C${cx-w} ${cy+h*.45} ${cx-w*.82} ${cy-h} ${cx} ${cy-h} C${cx+w*.82} ${cy-h} ${cx+w} ${cy+h*.45} ${cx} ${cy+h} Z" fill="${main}" stroke="#170f38" stroke-width="${2.2*scale}" stroke-linejoin="round"/>`+
    `<path d="M${cx} ${cy-h} C${cx-w*.38} ${cy-h*.35} ${cx-w*.34} ${cy+h*.42} ${cx} ${cy+h} C${cx+w*.34} ${cy+h*.42} ${cx+w*.38} ${cy-h*.35} ${cx} ${cy-h} Z" fill="#ffffff"/>`+
    `<path d="M${cx-w*.72} ${cy+h*.18} Q${cx} ${cy+h*.48} ${cx+w*.72} ${cy+h*.18}" fill="none" stroke="${accent}" stroke-width="${3*scale}" stroke-linecap="round" stroke-dasharray="${5*scale} ${4*scale}"/>`+
    `<circle cx="${cx}" cy="${cy+h+5*scale}" r="${4.5*scale}" fill="#ffffff" stroke="#170f38" stroke-width="${1.6*scale}"/>`+
    snowflake(cx-w-5*scale,cy-h*.55,5.5*scale,"#ffffff",accent)+snowflake(cx+w+5*scale,cy-h*.55,5.5*scale,"#ffffff",accent)+`</g>`;
  }
  function spriteGarland(y) {
    let out=`<path d="M82 ${y} Q160 ${y+24} 238 ${y}" fill="none" stroke="#14532d" stroke-width="6" stroke-linecap="round"/><path d="M82 ${y} Q160 ${y+24} 238 ${y}" fill="none" stroke="#34d399" stroke-width="3" stroke-linecap="round" stroke-dasharray="6 7"/>`;
    const cols=["#f0abfc","#ffffff","#fbbf24","#e879f9","#34d399"];
    for(let i=0;i<9;i++){const t=(i+.5)/9,u=1-t,x=u*u*82+2*u*t*160+t*t*238,yy=u*u*y+2*u*t*(y+24)+t*t*y;out+=`<circle cx="${x.toFixed(1)}" cy="${(yy+4).toFixed(1)}" r="4.6" fill="${cols[i%5]}" stroke="rgba(23,15,56,.45)"/><circle cx="${(x-1.4).toFixed(1)}" cy="${(yy+2.4).toFixed(1)}" r="1.3" fill="#fff"/>`;}
    return out;
  }

  /* Centrepieces, one per model, each mirror exact. */
  function reindeer() {
    const s = 6.7, cx = 160, top = 100;
    const cell = (col, row, fill) => px(cx + col * s - s / 2, top + row * s, s, fill);
    const both = (col, row, fill) => cell(col, row, fill) + cell(-col, row, fill);
    let out = "";
    const antler = [[8, 0], [7, 1], [6, 2], [5, 3], [4, 4], [6, 0], [6, 1],
                    [4, 1], [4, 2], [4, 3], [8, 2]];
    for (const [c, r] of antler) out += both(c, r, "#e8a83e");
    for (const c of [5, 6, 7]) out += both(c, 5, "#c98d54");
    out += both(6, 5, "#ff8fb3");
    const headRows = { 4: 3, 5: 4, 6: 4, 7: 4, 8: 3, 9: 3, 10: 2 };
    for (const [row, half] of Object.entries(headRows)) {
      for (let c = -half; c <= half; c++) out += cell(c, Number(row), "#f0c98a");
    }
    out += both(2, 6, "#2a1608");
    out += both(4, 7, "#ff8fb3");
    for (let c = -2; c <= 2; c++) out += cell(c, 9, "#f6eeda");
    out += cell(-1, 9, "#ff3b30") + cell(0, 9, "#ff5d47") + cell(1, 9, "#ff3b30");
    out += cell(0, 10, "#8a5a33");
    for (let c = -5; c <= 5; c++) out += cell(c, 11, c % 2 ? "#3ddc97" : "#ff5d47");
    for (const c of [-5, -4]) out += cell(c, 12, "#ff5d47") + cell(c, 13, "#ff5d47");
    for (const c of [4, 5]) out += cell(c, 12, "#3ddc97") + cell(c, 13, "#3ddc97");
    for (const c of [-5, -4, 4, 5]) {
      out += `<line x1="${cx + c * s}" y1="${top + 14 * s}" x2="${cx + c * s}" ` +
             `y2="${top + 14 * s + 5}" stroke="#f6eeda" stroke-width="2" stroke-linecap="round"/>`;
    }
    // House and key flanking the reindeer, mirrored pair.
    const grids = {
      house: { rows: ["..RRR..", ".RRRRR.", "RRRRRRR", ".WBDBW.", ".WBDBW.", ".WWWWW."],
               ink: { R: "#ff5d47", W: "#f6eeda", B: "#7fd4ff", D: "#8a5a33" } },
      key: { rows: [".GGG...", "G...G..", "G.G.G..", ".GGG...", "...G...", "...GG..", "...G.G."],
             ink: { G: "#ffd75e" } },
    };
    const ms = 4.4;
    function motif(name, mcx, flip) {
      const g = grids[name];
      let m = "";
      g.rows.forEach((row, r) => {
        [...row].forEach((ch, c) => {
          if (ch === ".") return;
          const col = flip ? row.length - 1 - c : c;
          m += px(mcx + (col - 3) * ms - ms / 2, 114 + r * ms, ms, g.ink[ch]);
        });
      });
      return m;
    }
    return out + flyBalloon(92,128,.82,"#7c3aed","#f0abfc") + flyBalloon(228,128,.82,"#581c87","#fbbf24") + spriteGarland(190);
  }

  function briefcaseClock() {
    let out = "";
    // Clock above the briefcase: cream face, gold rim, hands near five.
    out += `<circle cx="160" cy="116" r="21" fill="#f6eeda" stroke="#f2b63c" stroke-width="5"/>` +
      `<circle cx="160" cy="116" r="21" fill="none" stroke="rgba(20,8,4,.35)" stroke-width="1.4"/>`;
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      out += `<circle cx="${(160 + 16.5 * Math.sin(a)).toFixed(1)}" ` +
             `cy="${(116 - 16.5 * Math.cos(a)).toFixed(1)}" r="${i % 3 ? 1.3 : 2}" fill="#7a1f2d"/>`;
    }
    out += `<line x1="160" y1="116" x2="160" y2="103" stroke="#1d2a5e" stroke-width="3.4" stroke-linecap="round"/>` +
      `<line x1="160" y1="116" x2="171" y2="122" stroke="#c1272d" stroke-width="3.4" stroke-linecap="round"/>` +
      `<circle cx="160" cy="116" r="3" fill="#f2b63c"/>`;
    // Holly sprigs mirrored beside the clock.
    for (const dir of [-1, 1]) {
      const hx = 160 + dir * 44;
      out += `<ellipse cx="${hx}" cy="108" rx="11" ry="5" fill="#2bb673" ` +
             `transform="rotate(${dir * -32} ${hx} 108)"/>` +
             `<ellipse cx="${hx}" cy="122" rx="11" ry="5" fill="#1d6b3c" ` +
             `transform="rotate(${dir * 32} ${hx} 122)"/>` +
             `<circle cx="${hx - dir * 4}" cy="115" r="4" fill="#ff3b30"/>` +
             `<circle cx="${hx + dir * 4}" cy="119" r="3.4" fill="#ff5d47"/>`;
    }
    // Briefcase: brown body, straps, gold clasps, handle under the clock.
    out += `<path d="M138 146 L138 138 C138 132 182 132 182 138 L182 146" fill="none" ` +
           `stroke="#5a3418" stroke-width="6" stroke-linecap="round"/>` +
           `<rect x="106" y="144" width="108" height="48" rx="8" fill="#a86a2e" ` +
           `stroke="#5a3418" stroke-width="2.6"/>` +
           `<path d="M106 152 L214 152 L214 166 C186 176 134 176 106 166 Z" fill="#c07f3a" ` +
           `stroke="#5a3418" stroke-width="2.2"/>` +
           `<rect x="122" y="144" width="9" height="48" fill="#5a3418"/>` +
           `<rect x="189" y="144" width="9" height="48" fill="#5a3418"/>` +
           `<rect x="119" y="164" width="15" height="11" rx="2.5" fill="#ffd75e" stroke="#5a3418" stroke-width="1.8"/>` +
           `<rect x="186" y="164" width="15" height="11" rx="2.5" fill="#ffd75e" stroke="#5a3418" stroke-width="1.8"/>` +
           `<rect x="150" y="166" width="20" height="13" rx="3" fill="#ffd75e" stroke="#5a3418" stroke-width="2"/>` +
           `<circle cx="160" cy="172.5" r="3.2" fill="#7a1f2d"/>`;
    // Pixel snow dots in the navy field, mirrored.
    for (const [dx, dy] of [[52, 108], [64, 132], [48, 162], [66, 184]]) {
      out += `<circle cx="${160 - dx}" cy="${dy}" r="2.6" fill="#f6eeda"/>` +
             `<circle cx="${160 + dx}" cy="${dy}" r="2.6" fill="#f6eeda"/>`;
    }
    return out;
  }

  function clinicCross() {
    let out = "";
    // Big medical cross in a teal ring.
    out += `<circle cx="160" cy="128" r="34" fill="#ffffff" stroke="#0e7c86" stroke-width="6"/>` +
      `<circle cx="160" cy="128" r="34" fill="none" stroke="rgba(20,8,4,.25)" stroke-width="1.4"/>` +
      `<path d="M149 106 L171 106 L171 117 L182 117 L182 139 L171 139 L171 150 ` +
      `L149 150 L149 139 L138 139 L138 117 L149 117 Z" fill="#ff3b30" ` +
      `stroke="#b91c1c" stroke-width="2" stroke-linejoin="round"/>`;
    // Heartbeat line knitted across the chest under the cross.
    out += `<path d="M78 178 L118 178 L128 164 L140 190 L150 178 L170 178 L180 164 ` +
           `L192 190 L202 178 L242 178" fill="none" stroke="#0e7c86" stroke-width="5" ` +
           `stroke-linecap="round" stroke-linejoin="round"/>` +
           `<path d="M78 178 L118 178 L128 164 L140 190 L150 178 L170 178 L180 164 ` +
           `L192 190 L202 178 L242 178" fill="none" stroke="#ff5d47" stroke-width="2.2" ` +
           `stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="7 9"/>`;
    // Small crosses and snowflakes mirrored in the cream field.
    for (const dir of [-1, 1]) {
      const cx = 160 + dir * 62;
      out += `<path d="M${cx - 4} 106 L${cx + 4} 106 L${cx + 4} 112 L${cx + 10} 112 ` +
             `L${cx + 10} 120 L${cx + 4} 120 L${cx + 4} 126 L${cx - 4} 126 L${cx - 4} 120 ` +
             `L${cx - 10} 120 L${cx - 10} 112 L${cx - 4} 112 Z" fill="#14b8c4"/>` +
             snowflake(cx, 152, 8, "#0e7c86", "#ff5d47");
    }
    return out;
  }

  function starCentre() {
    function star(cx, cy, r, fill, stroke) {
      let d = "";
      for (let i = 0; i < 10; i++) {
        const rad = i % 2 ? r * .46 : r;
        const a = -Math.PI / 2 + i * Math.PI / 5;
        d += `${i ? "L" : "M"}${(cx + rad * Math.cos(a)).toFixed(1)} ` +
             `${(cy + rad * Math.sin(a)).toFixed(1)} `;
      }
      return `<path d="${d}Z" fill="${fill}" stroke="${stroke}" stroke-width="2.4" ` +
             `stroke-linejoin="round"/>`;
    }
    let out = star(160, 140, 40, "#ffd75e", "#c98a12") +
      star(160, 140, 24, "#ffcf3d", "#e8a83e") +
      `<circle cx="152" cy="134" r="3" fill="#3a1545"/>` +
      `<circle cx="168" cy="134" r="3" fill="#3a1545"/>` +
      `<path d="M151 146 C156 152 164 152 169 146" fill="none" stroke="#3a1545" ` +
      `stroke-width="3" stroke-linecap="round"/>` +
      `<circle cx="145" cy="143" r="4" fill="#ff8fb3"/>` +
      `<circle cx="175" cy="143" r="4" fill="#ff8fb3"/>`;
    // Crescent moons and small stars mirrored around it.
    for (const dir of [-1, 1]) {
      const mx = 160 + dir * 54;
      out += `<path d="M${mx + dir * 8} 104 A17 17 0 1 0 ${mx + dir * 8} 136 ` +
             `A13.5 13.5 0 1 1 ${mx + dir * 8} 104 Z" fill="#f6eeda"/>` +
             star(mx, 162, 13, "#ff8fb3", "#d94f7d") +
             star(160 + dir * 40, 108, 9, "#7fd4ff", "#3d8fc4");
    }
    return out + flyBalloon(92,130,.84,"#3b0764","#f0abfc") + flyBalloon(228,130,.84,"#581c87","#fbbf24") + spriteGarland(188);
  }

  const CENTRES = { reindeer, briefcase: briefcaseClock,
                    clinic: clinicCross, star: starCentre };

  /* Mark stitches: two rows of 12 chunky chevrons riding the chest bands.
     Each mark knits the next stitch in its colour. */
  function markStitches() {
    let out = "";
    const rowsY = [80, 202], cols = 12, cw = 14.4, x0 = 73.6;
    for (let i = 0; i < 24; i++) {
      const r = Math.floor(i / cols), c = i % cols;
      const x = x0 + c * cw, y = rowsY[r];
      const earned = i < marks.length;
      const fill = earned ? (color[marks[i]] || "#f6eeda") : "rgba(246,238,218,.34)";
      const fresh = earned && i >= state.prevMarks;
      const cls = fresh ? ' class="stitch stitch-new"' : ' class="stitch"';
      const delay = fresh
        ? ` style="animation-delay:${Math.min(i - state.prevMarks, 10) * 55}ms"` : "";
      if (earned) {
        out += `<path d="M${x + 1} ${y + 12.6} L${x + cw / 2} ${y + 2.4} L${x + cw - 1} ${y + 12.6}" ` +
               `fill="none" stroke="rgba(20,8,4,.55)" stroke-width="5.6" ` +
               `stroke-linecap="round" stroke-linejoin="round"/>`;
      }
      out += `<path${cls}${delay} d="M${x + 1} ${y + 10.6} L${x + cw / 2} ${y + .6} ` +
             `L${x + cw - 1} ${y + 10.6}" fill="none" stroke="${fill}" ` +
             `stroke-width="${earned ? 4.6 : 3}" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    return out;
  }

  /* Draped Christmas lights: two sagging strands, bulbs light with score.
     Bulb palette and wire colour belong to the model. */
  function lights() {
    const strands = [
      { x1: 76, y1: 72, cx: 160, cy: 94, x2: 244, y2: 72 },
      { x1: 76, y1: 188, cx: 160, cy: 210, x2: 244, y2: 188 },
    ];
    const per = 9, total = per * strands.length;
    const reacting = state.reaction && !reducedMotion;
    const lit = reacting ? total : Math.round(score / 100 * total);
    let out = "", n = 0;
    for (const st of strands) {
      out += `<path d="M${st.x1} ${st.y1} Q${st.cx} ${st.cy} ${st.x2} ${st.y2}" ` +
             `fill="none" stroke="${T.wire}" stroke-width="2.2"/>`;
      for (let i = 0; i < per; i++, n++) {
        const t = (i + .5) / per, u = 1 - t;
        const x = u * u * st.x1 + 2 * u * t * st.cx + t * t * st.x2;
        const y = u * u * st.y1 + 2 * u * t * st.cy + t * t * st.y2;
        const palette = LIGHT_THEMES[state.ornaments.lights] || T.bulbs;
        const c = palette[n % palette.length];
        const on = n < lit;
        const flash = on && lastMark === "boundary_breached" &&
                      (c === "#ff5d47" || n % 5 === 0);
        let cls = flash ? "bulb bulb-flash" : (on ? "bulb bulb-on" : "bulb");
        let delay = on && !reducedMotion ? ` style="animation-delay:${(n % 6) * 240}ms"` : "";
        if (reacting && state.reaction === "breach" && on) {
          cls = "bulb bulb-out";
          delay = ` style="animation-delay:${n * 85}ms"`;
        } else if (reacting && state.reaction === "agree") {
          cls = "bulb bulb-chase";
          delay = ` style="animation-delay:${n * 75}ms"`;
        }
        out += `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${x.toFixed(1)}" ` +
               `y2="${(y + 4).toFixed(1)}" stroke="${T.wire}" stroke-width="2"/>`;
        if (on) {
          out += `<circle cx="${x.toFixed(1)}" cy="${(y + 9).toFixed(1)}" r="9" ` +
                 `fill="${c}" opacity=".28"/>`;
        }
        out += `<circle class="${cls}"${delay} cx="${x.toFixed(1)}" cy="${(y + 9).toFixed(1)}" ` +
               `r="4.6" fill="${on ? c : T.offBulb}" stroke="rgba(20,8,4,.4)" stroke-width=".8"/>` +
               `<circle cx="${(x - 1.5).toFixed(1)}" cy="${(y + 7.4).toFixed(1)}" r="1.4" ` +
               `fill="rgba(255,255,255,${on ? .85 : .25})"/>`;
      }
    }
    return out;
  }

  /* Pom-pom: a tight cluster of yarn puffs. */
  function pompom(cx, cy, r, main, accent) {
    const bounce = state.reaction === "agree" && !reducedMotion;
    let out = bounce
      ? `<g class="pom pom-bounce" style="animation-delay:${Math.abs(cx - 160)}ms">`
      : `<g class="pom">`;
    out += `<circle cx="${cx}" cy="${cy + 1.6}" r="${r}" fill="rgba(20,8,4,.35)"/>`;
    const puffs = [[0, 0, 1], [-.62, -.3, .62], [.62, -.3, .62], [-.55, .42, .6],
                   [.55, .42, .6], [0, -.68, .6], [0, .66, .58]];
    puffs.forEach(([dx, dy, k], i) => {
      out += `<circle cx="${(cx + dx * r).toFixed(1)}" cy="${(cy + dy * r).toFixed(1)}" ` +
             `r="${(r * k).toFixed(1)}" fill="${i % 2 ? accent : main}"/>`;
    });
    return out + "</g>";
  }

  /* Ribbing: even vertical ribs inside a clipped band. */
  function ribs(x1, x2, y1, y2, step, stroke) {
    let out = "";
    for (let x = x1; x <= x2; x += step) {
      out += `<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="${stroke}" ` +
             `stroke-width="2.8" stroke-linecap="round"/>`;
    }
    return out;
  }

  /* Knitted name across the chest: stitch-pixel letters on the model band. */
  function nameBand() {
    const glyphs = {
      T: ["111","010","010","010","010"], H: ["101","101","111","101","101"],
      E: ["111","100","110","100","111"], S: ["111","100","111","001","111"],
      A: ["010","101","111","101","101"], N: ["101","111","111","101","101"],
      D: ["110","101","101","101","110"], I: ["111","010","010","010","111"],
      "-": ["000","000","111","000","000"], " ": ["000","000","000","000","000"],
    };
    const word = "THE STAND-IN";
    const s = 3.35, unit = 4 * s, width = word.length * unit - s;
    const x0 = 160 - width / 2, y0 = 50.5;
    let out = `<rect x="70" y="46" width="180" height="24" fill="${T.nameGround}"/>` +
      `<rect x="70" y="42" width="180" height="3" fill="${T.nameTrim[0]}"/>` +
      `<rect x="70" y="71" width="180" height="3" fill="${T.nameTrim[1]}"/>`;
    [...word].forEach((ch, i) => {
      const g = glyphs[ch], fill = T.namePalette[i % T.namePalette.length];
      g.forEach((row, r) => {
        [...row].forEach((bit, c) => {
          if (bit === "1") out += px(x0 + i * unit + c * s, y0 + r * s, s, fill);
        });
      });
    });
    return out;
  }

  /* Sleeve decoration per model: stripes, elbow patches, or bell trim. */
  function sleeveDecor() {
    const [a, b, c] = T.sleeveStripes;
    let out = `<g stroke-linecap="round" fill="none">` +
      `<path d="M37 118 L69 126" stroke="${a}" stroke-width="4"/>` +
      `<path d="M283 118 L251 126" stroke="${a}" stroke-width="4"/>` +
      `<path d="M34 130 L66 138" stroke="${b}" stroke-width="9"/>` +
      `<path d="M286 130 L254 138" stroke="${b}" stroke-width="9"/>` +
      `<path d="M31 144 L63 152" stroke="${c}" stroke-width="4"/>` +
      `<path d="M289 144 L257 152" stroke="${c}" stroke-width="4"/></g>`;
    if (scenario === "manager") {
      // Elbow patches, stitched on, mirrored.
      for (const dir of [-1, 1]) {
        const ex = 160 + dir * 112;
        out += `<ellipse cx="${ex}" cy="104" rx="13" ry="17" fill="#7a1f2d" ` +
               `stroke="#f2b63c" stroke-width="2.4" stroke-dasharray="4.5 3.5" ` +
               `transform="rotate(${dir * 14} ${ex} 104)"/>`;
      }
    }
    if (scenario === "custom") {
      // Bell sleeve flare trim: zigzag along both wide cuffs.
      for (const dir of [-1, 1]) {
        let d = "";
        for (let i = 0; i <= 4; i++) {
          const x = 160 + dir * (96 + i * 11), y = 168 + (i % 2 ? 7 : 0) + i * 1.6;
          d += `${i ? "L" : "M"}${x} ${y.toFixed(1)} `;
        }
        out += `<path d="${d}" fill="none" stroke="#ff8fb3" stroke-width="3.4" ` +
               `stroke-linejoin="round" stroke-linecap="round"/>`;
      }
    }
    return out;
  }

  /* Cuffs shaped to the sleeve silhouette of the model. */
  function cuffs() {
    if (scenario === "clinic") {
      return `<path d="M32 136 L64 142 L64 154 L32 148 Z" fill="${T.cuff}"/>` +
             `<path d="M288 136 L256 142 L256 154 L288 148 Z" fill="${T.cuff}"/>` +
             `<path d="M45 139 L51 139 L51 142 L54 142 L54 148 L51 148 L51 151 ` +
             `L45 151 L45 148 L42 148 L42 142 L45 142 Z" fill="#ffffff"/>` +
             `<path d="M269 139 L275 139 L275 142 L278 142 L278 148 L275 148 L275 151 ` +
             `L269 151 L269 148 L266 148 L266 142 L269 142 Z" fill="#ffffff"/>`;
    }
    if (scenario === "custom") {
      return `<path d="M16 172 L60 180 L60 192 L16 184 Z" fill="${T.cuff}"/>` +
             `<path d="M304 172 L260 180 L260 192 L304 184 Z" fill="${T.cuff}"/>`;
    }
    return `<path d="M24 166 L58 174 L58 186 L24 178 Z" fill="${T.cuff}"/>` +
           `<path d="M296 166 L262 174 L262 186 L296 178 Z" fill="${T.cuff}"/>`;
  }

  /* Collar per model: crew, turtleneck, or mock neck. */
  function collar() {
    if (T.collar === "turtle") {
      return `<path d="M126 34 L126 12 C126 5 194 5 194 12 L194 34 ` +
             `C178 44 142 44 126 34 Z" fill="${T.collarMain}" ` +
             `stroke="rgba(20,8,4,.4)" stroke-width="1.6"/>` +
             ribs(133, 188, 10, 36, 7.5, "rgba(0,0,0,.34)") +
             `<path d="M126 15 C144 8 176 8 194 15" fill="none" stroke="${T.collarTrim}" ` +
             `stroke-width="3.4" stroke-linecap="round"/>`;
    }
    if (T.collar === "mock") {
      return `<path d="M118 30 C132 44 188 44 202 30 L202 18 C188 30 132 30 118 18 Z" ` +
             `fill="${T.collarMain}" stroke="rgba(20,8,4,.35)" stroke-width="1.4"/>` +
             `<path d="M118 24 C132 36 188 36 202 24" fill="none" stroke="${T.collarTrim}" ` +
             `stroke-width="3" stroke-linecap="round"/>`;
    }
    return `<path d="M112 26 C128 44 192 44 208 26" fill="none" stroke="${T.collarMain}" ` +
      `stroke-width="11" stroke-linecap="round"/>` +
      `<path d="M112 26 C128 44 192 44 208 26" fill="none" stroke="rgba(0,0,0,.28)" ` +
      `stroke-width="11" stroke-linecap="round" stroke-dasharray="2.6 5.2"/>` +
      `<path d="M118 35 C132 50 188 50 202 35" fill="none" stroke="${T.collarTrim}" ` +
      `stroke-width="3" stroke-linecap="round"/>`;
  }

  /* Ornaments: accessories the wearer swaps to taste. Each sits clear of
     the centrepiece and the data layer, on every garment model. */
  const hasOrn = (id) => state.ornaments.on.includes(id);
  const orn = (id, inner) =>
    `<g class="ornament${state.ornamentPop === id ? " ornament-new" : ""}">${inner}</g>`;

  function ornWings() {
    if (!hasOrn("wings")) return "";
    let out = "";
    for (const dir of [-1, 1]) {
      const rows = [[104, 78, -34], [112, 108, -12], [108, 138, 12]];
      for (const [dx, cy, tilt] of rows) {
        const cx = 160 + dir * dx;
        out += `<ellipse cx="${cx}" cy="${cy}" rx="36" ry="13.5" fill="#f6eeda" ` +
               `stroke="#d9b96a" stroke-width="2" ` +
               `transform="rotate(${dir * tilt} ${cx} ${cy})"/>` +
               `<ellipse cx="${cx + dir * 8}" cy="${cy}" rx="24" ry="8" fill="#ffd9e4" ` +
               `transform="rotate(${dir * tilt} ${cx} ${cy})"/>`;
      }
    }
    return orn("wings", out);
  }

  function ornScarf() {
    if (!hasOrn("scarf")) return "";
    const [main, stripe] = SCARF_COLORS[state.ornaments.scarf];
    // Wrap across the neck, one striped tail down the left shoulder,
    // clear of the knitted name band and the brooch on the right.
    return orn("scarf",
      `<path d="M104 22 C130 38 190 38 216 22 L216 36 C190 52 130 52 104 36 Z" ` +
      `fill="${main}" stroke="rgba(20,8,4,.4)" stroke-width="1.8"/>` +
      `<path d="M114 31 C138 45 182 45 206 31" fill="none" stroke="${stripe}" ` +
      `stroke-width="4" stroke-linecap="round"/>` +
      `<circle cx="86" cy="33" r="7.5" fill="${main}" ` +
      `stroke="rgba(20,8,4,.4)" stroke-width="1.6"/>` +
      `<path d="M80 36 L62 31 L56 94 L74 98 Z" fill="${main}" ` +
      `stroke="rgba(20,8,4,.4)" stroke-width="1.8" stroke-linejoin="round"/>` +
      `<path d="M77 54 L59 49 M75 70 L57 65 M73 86 L55 81" stroke="${stripe}" ` +
      `stroke-width="5" stroke-linecap="round"/>` +
      `<path d="M71 98 L72 106 M65 97 L65 105 M58 95 L57 103" ` +
      `stroke="${stripe}" stroke-width="2.6" stroke-linecap="round"/>`);
  }

  function ornGarland() {
    if (!hasOrn("garland")) return "";
    const palette = LIGHT_THEMES[state.ornaments.lights] || T.bulbs;
    let out = `<path d="M74 216 Q160 242 246 216" fill="none" stroke="#14532d" ` +
              `stroke-width="8" stroke-linecap="round"/>` +
              `<path d="M74 216 Q160 242 246 216" fill="none" stroke="#2bb673" ` +
              `stroke-width="4.5" stroke-linecap="round" stroke-dasharray="6 7"/>`;
    for (let i = 0; i < 9; i++) {
      const t = (i + .5) / 9, u = 1 - t;
      const x = u * u * 74 + 2 * u * t * 160 + t * t * 246;
      const y = u * u * 216 + 2 * u * t * 242 + t * t * 216;
      const c = palette[i % palette.length];
      out += `<circle cx="${x.toFixed(1)}" cy="${(y + 4).toFixed(1)}" r="5.2" fill="${c}" ` +
             `stroke="rgba(20,8,4,.4)" stroke-width=".9"/>` +
             `<circle cx="${(x - 1.7).toFixed(1)}" cy="${(y + 2.2).toFixed(1)}" r="1.5" ` +
             `fill="rgba(255,255,255,.85)"/>`;
    }
    // Bow at the lowest point of the swag.
    out += `<path d="M160 231 L146 223 L146 239 Z M160 231 L174 223 L174 239 Z" ` +
           `fill="#ff3b30" stroke="#b91c1c" stroke-width="1.6" stroke-linejoin="round"/>` +
           `<circle cx="160" cy="231" r="4.2" fill="#c1272d"/>`;
    return orn("garland", out);
  }

  function ornBells() {
    if (!hasOrn("bells")) return "";
    const cuffY = scenario === "clinic" ? 154 : scenario === "custom" ? 192 : 186;
    const bellX = scenario === "clinic" ? 48 : 41;
    let out = "";
    for (const dir of [-1, 1]) {
      const cx = 160 + dir * (160 - bellX), top = cuffY + 8;
      out += `<line x1="${cx}" y1="${cuffY - 2}" x2="${cx}" y2="${top + 4}" ` +
             `stroke="#7a1f2d" stroke-width="3.4" stroke-linecap="round"/>` +
             `<circle cx="${cx}" cy="${top + 6}" r="4" fill="none" stroke="#c98a12" stroke-width="2.6"/>` +
             `<path d="M${cx - 11} ${top + 26} C${cx - 11} ${top + 12} ${cx - 6} ${top + 8} ` +
             `${cx} ${top + 8} C${cx + 6} ${top + 8} ${cx + 11} ${top + 12} ${cx + 11} ${top + 26} ` +
             `L${cx + 13} ${top + 30} L${cx - 13} ${top + 30} Z" fill="#ffd75e" ` +
             `stroke="#c98a12" stroke-width="2" stroke-linejoin="round"/>` +
             `<line x1="${cx - 6}" y1="${top + 30}" x2="${cx + 6}" y2="${top + 30}" ` +
             `stroke="#8a5a12" stroke-width="2.6" stroke-linecap="round"/>` +
             `<circle cx="${cx}" cy="${top + 34}" r="3.4" fill="#c98a12"/>` +
             `<circle cx="${cx - 5}" cy="${top + 16}" r="2.2" fill="rgba(255,255,255,.8)"/>`;
    }
    return orn("bells", out);
  }

  function ornCanes() {
    if (!hasOrn("canes")) return "";
    let out = "";
    for (const dir of [-1, 1]) {
      const x = 160 + dir * 76;
      const d = `M${x} 174 L${x} 130 A10.5 10.5 0 0 ${dir < 0 ? 1 : 0} ` +
                `${x - dir * 21} 130`;
      out += `<path d="${d}" fill="none" stroke="rgba(20,8,4,.4)" stroke-width="12" ` +
             `stroke-linecap="round"/>` +
             `<path d="${d}" fill="none" stroke="#ffffff" stroke-width="9.4" ` +
             `stroke-linecap="round"/>` +
             `<path d="${d}" fill="none" stroke="#ff3b30" stroke-width="9.4" ` +
             `stroke-linecap="butt" stroke-dasharray="7.5 10.5" stroke-dashoffset="4"/>`;
    }
    return orn("canes", out);
  }

  function ornBrooch() {
    if (!hasOrn("brooch")) return "";
    return orn("brooch",
      `<circle cx="270" cy="84" r="14.5" fill="#2c0f38" stroke="#f2b63c" stroke-width="3"/>` +
      snowflake(270, 84, 8.5, "#ffffff", "#7fd4ff"));
  }

  function ornHat() {
    if (!hasOrn("hat")) return "";
    return orn("hat",
      `<g transform="rotate(-13 104 30)">` +
      `<path d="M76 36 C82 14 100 3 120 5 C111 13 117 20 128 22 ` +
      `C115 26 109 32 109 40 L80 40 Z" fill="#d92323" ` +
      `stroke="rgba(20,8,4,.4)" stroke-width="1.8" stroke-linejoin="round"/>` +
      `<path d="M88 32 C92 18 102 10 114 8" fill="none" stroke="rgba(255,255,255,.4)" ` +
      `stroke-width="4" stroke-linecap="round"/>` +
      `<rect x="72" y="34" width="60" height="12" rx="6" fill="#ffffff" ` +
      `stroke="rgba(20,8,4,.25)" stroke-width="1.4"/>` +
      `<circle cx="130" cy="24" r="8" fill="#ffffff" stroke="rgba(20,8,4,.2)" stroke-width="1.2"/>` +
      `<circle cx="124" cy="19" r="4.6" fill="#ffffff"/><circle cx="136" cy="29" r="4.6" fill="#ffffff"/>` +
      `</g>`);
  }

  function ornStar() {
    if (!hasOrn("star")) return "";
    let d = "";
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 ? 7.4 : 16;
      const a = -Math.PI / 2 + i * Math.PI / 5;
      d += `${i ? "L" : "M"}${(160 + rad * Math.cos(a)).toFixed(1)} ` +
           `${(19 + rad * Math.sin(a)).toFixed(1)} `;
    }
    return orn("star",
      `<circle cx="160" cy="19" r="21" fill="#ffd75e" opacity=".22"/>` +
      `<path d="${d}Z" fill="#ffd75e" stroke="#c98a12" stroke-width="2.2" ` +
      `stroke-linejoin="round"/>` +
      `<circle cx="160" cy="19" r="3" fill="#fff3c4"/>`);
  }

  /* Loose yarn: the hem unravels when the boundary breaks. */
  function looseYarn() {
    if (!state.yarnLoose) return "";
    return `<path class="yarn-strand" d="M236 227 C 248 240, 254 231, 261 240" ` +
      `fill="none" stroke="#ff5d47" stroke-width="3" stroke-linecap="round"/>` +
      `<g class="yarn-ball"><circle cx="270" cy="248" r="11" fill="#ff5d47"/>` +
      `<path d="M260 243 C 266 238, 274 238, 280 244 M259 250 C 266 245, 275 245, 281 251 ` +
      `M264 239 C 261 246, 261 252, 265 258 M276 239 C 279 246, 279 252, 275 258" ` +
      `fill="none" stroke="#c1272d" stroke-width="2.2" stroke-linecap="round"/>` +
      `<circle cx="266" cy="243" r="2.4" fill="rgba(255,255,255,.55)"/></g>`;
  }

  // Score band under the hem, one segment per step of score.
  const cols = 12, cw = 14.4, x0 = 73.6;
  const filled = Math.round(score / 100 * cols);
  let bandCells = "";
  for (let c = 0; c < cols; c++) {
    bandCells += `<rect x="${x0 + c * cw + 1}" y="242" width="${cw - 3}" height="10" rx="3" ` +
      `fill="${c < filled ? T.scoreFill : T.scoreEmpty}" stroke="rgba(20,8,4,.35)" stroke-width=".7"/>`;
  }

  svg.innerHTML =
    `<defs>` +
    `<linearGradient id="knitBody" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0" stop-color="${T.body[0]}"/><stop offset=".55" stop-color="${T.body[1]}"/>` +
    `<stop offset="1" stop-color="${T.body[2]}"/></linearGradient>` +
    `<radialGradient id="knitLight" cx=".5" cy="0" r=".95">` +
    `<stop offset="0" stop-color="rgba(255,215,94,.20)"/><stop offset="1" stop-color="rgba(255,215,94,0)"/>` +
    `</radialGradient>` +
    // Yarn stitch texture: shadow V under a lit V, tiled over the whole garment.
    `<pattern id="yarnV" width="11" height="9.5" patternUnits="userSpaceOnUse">` +
    `<path d="M1 8.6 L5.5 3.4 L10 8.6" fill="none" stroke="rgba(0,0,0,.30)" ` +
    `stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="M1 7.2 L5.5 2 L10 7.2" fill="none" stroke="rgba(255,255,255,.20)" ` +
    `stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></pattern>` +
    `<clipPath id="garmentClip"><path d="${body}"/></clipPath>` +
    `<clipPath id="torsoClip"><path d="${torso}"/></clipPath></defs>` +

    // Wings peek out behind the garment, then the garment base.
    ornWings() +
    `<path d="${body}" fill="url(#knitBody)" stroke="${T.outline}" stroke-width="2.4" stroke-linejoin="round"/>` +
    `<g clip-path="url(#garmentClip)">` +
    `<rect x="14" y="20" width="56" height="210" fill="rgba(0,0,0,.16)"/>` +
    `<rect x="250" y="20" width="56" height="210" fill="rgba(0,0,0,.16)"/>` +
    sleeveDecor() +
    // Torso bands and centrepiece, then yarn texture over everything.
    `<g clip-path="url(#torsoClip)">` +
    nameBand() + band(74, 0) + band(196, 1) + CENTRES[T.centre]() +
    `</g>` +
    `<path d="${body}" fill="url(#yarnV)"/>` +
    `<path d="${body}" fill="url(#knitLight)"/>` +
    // Hem ribbing over the bottom band edge.
    `<rect x="70" y="214" width="180" height="16" fill="${T.hem}"/>` +
    ribs(76, 246, 216, 228, 8.5, T.hemRib) +
    cuffs() +
    `</g>` +
    collar() +
    // Ornaments under the data layer so stitches and lights stay readable.
    ornScarf() + ornCanes() + ornBrooch() + ornGarland() + ornBells() +
    // Data layer: mark stitches, lights, pom-poms, score band.
    markStitches() + lights() +
    T.poms.map(([cx, cy, r, main, accent]) => pompom(cx, cy, r, main, accent)).join("") +
    looseYarn() + bandCells +
    // Hat and star sit on top of the collar.
    ornHat() + ornStar();

  /* Scenario switch flips the whole garment to the new model. */
  if (state.sweaterScenario && state.sweaterScenario !== scenario && !reducedMotion) {
    svg.classList.remove("sweater-flip");
    void svg.getBoundingClientRect();
    svg.classList.add("sweater-flip");
    setTimeout(() => svg.classList.remove("sweater-flip"), 720);
  }
  state.sweaterScenario = scenario;
  state.prevMarks = marks.length;
}

function rollScore(to) {
  const el = $("scoreValue");
  const from = state.shownScore;
  state.shownScore = to;
  if (reducedMotion || from === to) { el.textContent = to; return; }
  const t0 = performance.now(), dur = 520;
  (function frame(t) {
    const k = Math.min((t - t0) / dur, 1);
    const eased = 1 - Math.pow(1 - k, 3);
    el.textContent = Math.round(from + (to - from) * eased);
    if (k < 1 && state.shownScore === to) requestAnimationFrame(frame);
    else el.textContent = to;
  })(t0);
}

/* ---------- session rendering ---------- */
const PLACEHOLDERS = {
  landlord: "Your line. Try: I can accept half today.",
  manager: "Your line. Try: I can take six extra hours this week.",
  clinic: "Your line. Try: I can pay $600 today to close this.",
  custom: "Your line. Say it plainly, with your floor in it.",
};
function renderSession(s) {
  state.session = s;
  try { localStorage.setItem("standin-session-v1", s.id); } catch {}
  $("turnInput").placeholder = PLACEHOLDERS[s.scenario] || PLACEHOLDERS.custom;
  const brief = s.brief;
  $("counterpartName").textContent = brief.counterpart;
  const lastCounter = [...s.turns].reverse().find((t) => t.role === "counterpart");
  const lineText = lastCounter ? lastCounter.text : "";
  $("counterpartLine").textContent = lineText;
  if (lineText && lineText !== state.lastLine && !reducedMotion) {
    const line = $("counterpartLine"), orb = $("orb");
    line.classList.remove("cue-in"); void line.offsetWidth; line.classList.add("cue-in");
    orb.classList.remove("cue-pulse"); void orb.offsetWidth; orb.classList.add("cue-pulse");
    setTimeout(() => orb.classList.remove("cue-pulse"), 780);
  }
  state.lastLine = lineText;
  $("speakBtn").disabled = !lastCounter;
  $("orb").classList.toggle("is-pressing",
    !!lastCounter && ["pocket", "guilt", "paperwork", "delay"].includes(lastCounter.tactic));
  const scored = s.turns.some((t) => t.role === "user");
  document.querySelector(".score-max").style.visibility = scored ? "visible" : "hidden";
  if (scored) rollScore(s.score);
  else { state.shownScore = 0; $("scoreValue").textContent = "–"; }
  const f = brief.floor;
  $("floorLine").textContent = f.kind === "hours_cap"
    ? `Your cap: ${f.amount} extra hours a week. Goal: ${brief.goal}`
    : `Your ${f.label.toLowerCase()}: $${f.amount.toLocaleString()}. Goal: ${brief.goal}`;

  const lastCounterIdx = lastCounter ? lastCounter.idx : -1;
  $("transcript").innerHTML = s.turns.filter((t) => t.idx !== lastCounterIdx).map((t) => {
    const who = t.role === "user" ? "You" : brief.counterpart_short;
    const tactic = t.tactic && t.tactic !== "opening"
      ? `<p class="turn-tactic">tactic: ${esc(t.tactic.replace("_", " "))}</p>` : "";
    const rewind = t.role === "user"
      ? `<button type="button" class="ghostbtn turn-rewind" data-rewind="${t.idx}">Rewind to before this line</button>` : "";
    return `<li class="turn turn-${t.role}"><p class="turn-who">${esc(who)}</p>` +
           `<p class="turn-text">${esc(t.text)}</p>${tactic}${rewind}</li>`;
  }).join("");
  $("transcript").scrollTop = $("transcript").scrollHeight;
  document.querySelectorAll("[data-rewind]").forEach((b) =>
    b.addEventListener("click", () => rewind(Number(b.dataset.rewind))));

  const marks = [];
  for (const t of s.turns) for (const m of t.marks || []) marks.push(m);
  $("marksTitle").hidden = !marks.length;
  $("marksList").innerHTML = marks.slice(-8).reverse().map((m) =>
    `<li class="mark mark-${esc(m.kind)}"><span class="mark-points">${m.points > 0 ? "+" : ""}${m.points}</span> ` +
    `${esc(m.reason)}<span class="mark-sentence">“${esc(m.sentence)}”</span></li>`).join("");

  $("commitTitle").hidden = !s.commitments.length;
  $("commitList").innerHTML = s.commitments.map((c) =>
    `<li><b>${esc(c.owner)}:</b> ${esc(c.text)}</li>`).join("");

  const branches = s.branches || [];
  if (s.branch_of || branches.length) {
    $("branchBox").hidden = false;
    let html = s.branch_of
      ? `You are on a rewind branch from turn ${s.branch_point}. The original line stays in history. `
      : "";
    html += branches.map((b) =>
      `<button type="button" class="ghostbtn" data-branch="${b.id}">Branch at turn ${b.branch_point} · score ${b.score}</button>`).join("");
    if (s.branch_of) html += `<button type="button" class="ghostbtn" data-branch="${s.branch_of}">Back to original</button>`;
    $("branchBox").innerHTML = html;
    document.querySelectorAll("[data-branch]").forEach((b) =>
      b.addEventListener("click", () => loadSession(b.dataset.branch)));
  } else {
    $("branchBox").hidden = true;
  }

  $("noteList").innerHTML = (s.notes || []).map((n) =>
    `<li><b>${esc(n.role)}:</b> ${esc(n.text)}</li>`).join("");

  // Brief page mirrors the live session.
  $("briefDemoLabel").textContent = s.demo_brief
    ? "Demo brief, illustrative facts." : "Your brief, in your own words.";
  $("briefGoal").textContent = brief.goal;
  $("briefFloor").textContent = f.kind === "hours_cap"
    ? `Cap: ${f.amount} extra hours a week`
    : `${f.label}: $${f.amount.toLocaleString()}`;
  $("factList").innerHTML = brief.facts.map((fact) =>
    `<li><b>${esc(fact.id)}</b> ${esc(fact.text)}</li>`).join("");

  document.querySelectorAll("#scenarioRow .chip").forEach((chip) =>
    chip.classList.toggle("is-active", chip.dataset.scenario === s.scenario));
  drawSweater(s);
  applyRole();
}

async function loadSession(id) {
  const { data } = await api(`/api/sessions/${id}`);
  if (data.id) renderSession(data);
}

async function startScenario(id) {
  const { status, data } = await api("/api/sessions", {
    method: "POST", body: JSON.stringify({ scenario: id }) });
  if (status >= 300) { $("composerNote").textContent = data.error || "Could not start."; return; }
  state.prevMarks = 0; state.shownScore = 0; state.lastLine = "";
  state.reaction = ""; state.yarnLoose = false;
  renderSession(data);
  $("turnInput").focus();
}

$("turnForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = $("turnInput").value.trim();
  if (!text) { $("composerNote").textContent = "Type your line first."; $("turnInput").focus(); return; }
  if (!state.session) { $("composerNote").textContent = "Start a rehearsal first."; return; }
  $("sendBtn").disabled = true;
  const { status, data } = await api(`/api/sessions/${state.session.id}/turn`, {
    method: "POST", body: JSON.stringify({ text }) });
  $("sendBtn").disabled = false;
  if (status >= 300) { $("composerNote").textContent = data.error || "Turn failed."; return; }
  $("turnInput").value = "";
  const breach = (data.last_marks || []).some((m) => m.kind === "boundary_breached");
  const accepted = !!(data.last_reply && data.last_reply.accepted);
  state.reactionFromScore = state.session ? state.session.score : 0;
  state.reaction = reducedMotion ? "" : breach ? "breach" : accepted ? "agree" : "";
  state.yarnLoose = breach;
  renderSession(data);
  if (state.reaction) {
    const scene = $("sweaterScene");
    if (state.reaction === "agree") scene.classList.add("is-celebrating");
    setTimeout(() => {
      state.reaction = "";
      scene.classList.remove("is-celebrating");
      if (state.session) drawSweater(state.session);
    }, 2100);
  }
  if (breach && !reducedMotion) {
    const stage = $("page-stage"), scene = $("sweaterScene");
    stage.classList.remove("breach-flash"); void stage.offsetWidth;
    stage.classList.add("breach-flash");
    scene.classList.remove("is-shaken"); void scene.offsetWidth;
    scene.classList.add("is-shaken");
    setTimeout(() => { stage.classList.remove("breach-flash");
                       scene.classList.remove("is-shaken"); }, 720);
  }
  $("composerNote").textContent = breach
    ? "Boundary breached. Rewind and say it stronger."
    : data.last_reply && data.last_reply.accepted
      ? "Agreement reached. Take the follow-up letter."
      : "";
  $("turnInput").focus();
});

async function rewind(turnIdx) {
  if (!state.session) return;
  const { status, data } = await api(`/api/sessions/${state.session.id}/rewind`, {
    method: "POST", body: JSON.stringify(turnIdx == null ? {} : { turn_idx: turnIdx }) });
  if (status >= 300) { $("composerNote").textContent = data.error || "Rewind failed."; return; }
  state.reaction = ""; state.yarnLoose = false;
  if (!reducedMotion) {
    const main = $("stageMain");
    main.classList.add("is-rewinding");
    setTimeout(() => main.classList.remove("is-rewinding"), 330);
  }
  renderSession(data);
  $("composerNote").textContent =
    `Rewound to before turn ${data.rewound_turn}. Same counterpart, stronger line.`;
  $("turnInput").focus();
}
$("rewindBtn").addEventListener("click", () => rewind(null));

$("letterBtn").addEventListener("click", async () => {
  if (!state.session) return;
  const res = await fetch(`/api/sessions/${state.session.id}/letter`,
    { headers: { "X-Standin-Role": state.role } });
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    $("composerNote").textContent = d.error || "Letter failed.";
    return;
  }
  const blob = await res.blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "stand-in-letter.txt";
  a.click();
  URL.revokeObjectURL(a.href);
  const btn = $("letterBtn"), label = $("letterLabel");
  btn.classList.add("is-done"); label.textContent = "Letter downloaded";
  setTimeout(() => { btn.classList.remove("is-done");
                     label.textContent = "Follow-up letter"; }, 2200);
});

$("coachBtn").addEventListener("click", async () => {
  const text = $("coachInput").value.trim();
  if (!text || !state.session) return;
  const { status, data } = await api(`/api/sessions/${state.session.id}/note`, {
    method: "POST", body: JSON.stringify({ text }) });
  if (status >= 300) { $("composerNote").textContent = data.error; return; }
  $("coachInput").value = "";
  renderSession(data);
});

/* ---------- voice: Deepgram through the gateway, honest when absent ---------- */
$("micBtn").addEventListener("click", async () => {
  if (state.recorder && state.recorder.state === "recording") {
    state.recorder.stop();
    return;
  }
  if (!navigator.mediaDevices || !window.MediaRecorder) {
    $("voiceStatus").textContent = "No recording in this browser. Type your line.";
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    state.chunks = [];
    state.recorder = new MediaRecorder(stream);
    state.recorder.ondataavailable = (e) => state.chunks.push(e.data);
    state.recorder.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      $("micLabel").textContent = "Speak";
      $("micBtn").classList.remove("is-recording");
      $("micBtn").setAttribute("aria-pressed", "false");
      $("orb").classList.remove("is-listening");
      const blob = new Blob(state.chunks, { type: state.recorder.mimeType || "audio/webm" });
      $("voiceStatus").textContent = "Transcribing…";
      const res = await fetch("/api/voice/transcribe", {
        method: "POST", body: blob,
        headers: { "Content-Type": blob.type, "X-Standin-Role": state.role } });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.transcript) {
        $("turnInput").value = data.transcript;
        $("voiceStatus").textContent = `Heard in ${data.latency_ms} ms. Edit, then say it.`;
        $("turnInput").focus();
      } else {
        $("voiceStatus").textContent = data.error || "Transcription failed. Type your line.";
      }
    };
    state.recorder.start();
    $("micLabel").textContent = "Stop";
    $("micBtn").classList.add("is-recording");
    $("micBtn").setAttribute("aria-pressed", "true");
    $("orb").classList.add("is-listening");
    $("voiceStatus").textContent = "Listening. Say your line, then stop.";
  } catch {
    $("voiceStatus").textContent = "Microphone denied. Type your line.";
  }
});

$("speakBtn").addEventListener("click", async () => {
  const text = $("counterpartLine").textContent;
  if (!text) return;
  $("voiceStatus").textContent = "Loading the counterpart voice…";
  const res = await fetch("/api/voice/speak", {
    method: "POST", body: JSON.stringify({ text }),
    headers: { "Content-Type": "application/json", "X-Standin-Role": state.role } });
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    $("voiceStatus").textContent = d.error || "Voice failed. The line stays on screen.";
    return;
  }
  const blob = await res.blob();
  const audio = new Audio(URL.createObjectURL(blob));
  $("orb").classList.add("is-speaking");
  audio.onended = () => $("orb").classList.remove("is-speaking");
  await audio.play().catch(() => {});
  $("voiceStatus").textContent = "Counterpart voice, via Deepgram.";
});

/* ---------- brief page ---------- */
$("customForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const { status, data } = await api("/api/sessions", {
    method: "POST",
    body: JSON.stringify({ scenario: "custom",
      counterpart: fd.get("counterpart"), goal: fd.get("goal"),
      facts: fd.get("facts"), floor: fd.get("floor") }) });
  if (status >= 300) { $("customNote").textContent = data.error || "Could not build brief."; return; }
  renderSession(data);
  showPage("stage");
  $("composerNote").textContent = "They open low. Hold your floor.";
});

$("askForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!state.session) { $("askResult").textContent = "Start a rehearsal first."; return; }
  const question = $("askInput").value.trim();
  if (!question) { $("askResult").textContent = "Ask a question first."; $("askInput").focus(); return; }
  const { data } = await api(`/api/sessions/${state.session.id}/ask`, {
    method: "POST", body: JSON.stringify({ question }) });
  $("askSource").textContent = data.source ? `source: ${data.source}` : "";
  $("askResult").innerHTML = data.refused
    ? `<span class="refused">Refused.</span> ${esc(data.reason)}`
    : `${esc(data.answer)}` + (data.citations || []).map((c) =>
        `<span class="cite">cited ${esc(c.fact_id)}: ${esc(c.text)}</span>`).join("");
});

$("indexBtn").addEventListener("click", async () => {
  if (!state.session) { $("indexStatus").textContent = "start a rehearsal first"; return; }
  const { status, data } = await api(`/api/sessions/${state.session.id}/index`,
    { method: "POST", body: "{}" });
  $("indexStatus").textContent = status < 300
    ? `indexed via Pinecone, HTTP ${data.http}`
    : (data.error || "index failed");
});

/* ---------- proof page ---------- */
function connectorRows(list) {
  return list.map((c) => {
    const cls = c.status === "CONNECTED" ? "status-connected"
      : c.status === "NOT CONNECTED" ? "status-not" : "status-error";
    const extra = c.http ? ` · HTTP ${c.http}` : "";
    const lat = c.latency_ms != null ? ` · ${c.latency_ms} ms` : "";
    return `<li><span class="connector-name">${esc(c.provider)}</span>` +
           `<span class="status ${cls}">${esc(c.status)}${extra}${lat}</span></li>`;
  }).join("");
}

function renderProof(data, withConnectors) {
  if (withConnectors) $("connectorList").innerHTML = connectorRows(data.connectors || []);
  const imp = data.improvement;
  $("improvementLine").textContent = imp
    ? `Score across ${imp.sessions_scored} scored sessions: ${imp.first_score} to ${imp.latest_score} (${imp.delta >= 0 ? "+" : ""}${imp.delta}).`
    : "Two scored sessions reveal the delta.";
  const recent = (data.sessions || []).slice(0, 8);
  $("sessionHeading").textContent = `${recent.length} most recent sessions`;
  $("sessionList").innerHTML = recent.map((s) =>
    `<li>${esc(s.scenario)} · score ${s.score} · ${esc(s.status)}` +
    `${s.branch_of ? " · rewind branch" : ""} · ` +
    `${new Date(s.created * 1000).toLocaleString(undefined, { timeZoneName: "short" })}</li>`).join("")
    || "<li>None yet.</li>";
  $("callList").innerHTML = (data.recent_calls || []).map((c) =>
    `<li>${esc(c.provider)} ${esc(c.method)} ${esc(c.path)} to HTTP ${c.http} · ${c.latency_ms} ms</li>`).join("")
    || "<li>None yet.</li>";
  $("automationOut").textContent = data.automation
    ? JSON.stringify(data.automation, null, 2)
    : "No drill has run yet.";
  renderRoles(data.roles, data.workos_auth_url);
}
async function loadProof() {
  const fast = await api("/api/proof?fast=1");
  renderProof(fast.data, false);
  const { data } = await api("/api/proof");
  renderProof(data, true);
}
async function loadRoles() {
  const { data } = await api("/api/roles");
  renderRoles(data.roles, data.workos_auth_url);
}

function renderRoles(roles, authUrl) {
  if (!roles) return;
  const label = { rehearse: "rehearse", download: "download letter",
                  coach_note: "coach notes", file_box: "file to Box", drill: "run drill" };
  $("rolesList").innerHTML = Object.entries(roles).map(([role, perms]) => {
    const can = Object.keys(label).filter((k) => perms[k]).map((k) => label[k]);
    return `<li><b>${esc(role)}</b> ${can.length ? can.join(", ") : "read only"}</li>`;
  }).join("");
  $("workosNote").innerHTML = authUrl
    ? `WorkOS: <a href="${esc(authUrl)}">sign in to the private room</a>. Guest stays open.`
    : "Guest needs no login. WorkOS not connected, roles run locally.";
}

$("probeBtn").addEventListener("click", loadProof);
$("githubBtn").addEventListener("click", async () => {
  const { data } = await api("/api/github/proof");
  $("connectorOut").textContent = JSON.stringify(data, null, 2);
});
$("boxListBtn").addEventListener("click", async () => {
  const { data } = await api("/api/box/list");
  $("connectorOut").textContent = JSON.stringify(data, null, 2).slice(0, 1200);
});
async function fileToBox(kind) {
  if (!state.session) { $("fileOut").textContent = "Start a rehearsal first."; return; }
  const { data } = await api(`/api/sessions/${state.session.id}/file`, {
    method: "POST", body: JSON.stringify({ kind }) });
  $("fileOut").textContent = JSON.stringify(data, null, 2).slice(0, 1200);
  loadProof();
}
$("fileLetterBtn").addEventListener("click", () => fileToBox("letter"));
$("fileScoreBtn").addEventListener("click", () => fileToBox("scorecard"));
$("drillBtn").addEventListener("click", async () => {
  const { data } = await api("/api/automation/drill", { method: "POST", body: "{}" });
  $("automationOut").textContent = JSON.stringify(data, null, 2);
  loadProof();
});

/* ---------- eval page ---------- */
function renderEval(r) {
  const m = r.metrics;
  const metric = (k, label) =>
    `<div class="eval-metric"><span class="v">${m[k].precision} / ${m[k].recall}</span>` +
    `<span class="k">${label} precision / recall</span></div>`;
  $("evalSummary").innerHTML =
    `<div class="eval-metric"><span class="v">${r.passed}/${r.turns}</span><span class="k">turns fully correct</span></div>` +
    metric("breach", "Boundary breach") + metric("clear_ask", "Clear ask") +
    metric("fact", "Fact used") +
    `<div class="eval-metric"><span class="v">${r.latency_ms_avg} ms</span>` +
    `<span class="k">avg scoring latency · p95 ${r.latency_ms_p95} ms</span></div>`;
  const yn = (b) => b ? "yes" : "no";
  const cell = (got, exp) =>
    `<td class="${got === exp ? "pass" : "fail"}">${yn(got)}${got === exp ? "" : " (want " + yn(exp) + ")"}</td>`;
  $("evalTable").hidden = false;
  $("evalTable").querySelector("tbody").innerHTML = r.rows.map((row) =>
    `<tr><td>${esc(row.scenario)}</td><td>${esc(row.text)}</td>` +
    cell(row.got.breach, row.expected.breach) +
    cell(row.got.clear_ask, row.expected.clear_ask) +
    cell(row.got.fact, row.expected.fact) +
    `<td>${row.score}</td></tr>`).join("");
}
async function loadEval() {
  const { data } = await api("/api/eval");
  const r = data.latest && data.latest.result;
  if (r && r.latency_ms_avg != null && r.latency_ms_p95 != null) renderEval(r);
  else {
    const run = await api("/api/eval/run", { method: "POST", body: "{}" });
    if (run.data && run.data.turns) renderEval(run.data);
  }
}
$("evalRunBtn").addEventListener("click", async () => {
  $("evalRunBtn").disabled = true;
  const { data } = await api("/api/eval/run", { method: "POST", body: "{}" });
  $("evalRunBtn").disabled = false;
  renderEval(data);
});

/* ---------- downloadable sweater card ---------- */
async function downloadSweaterCard() {
  const btn = $("sweaterCardBtn"), label = $("sweaterCardLabel");
  const session = state.session;
  const score = session ? session.score : 0;
  const found = state.scenarios.find((x) => session && x.id === session.scenario);
  const scenarioName = found ? found.title
    : session && session.scenario === "custom" ? "Your own conversation"
    : "Rehearse the hard conversation";
  const clone = $("sweater").cloneNode(true);
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", "960");
  clone.setAttribute("height", "792");
  const svgText = new XMLSerializer().serializeToString(clone);
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svgText], { type: "image/svg+xml" }));
  try {
    await new Promise((resolve, reject) => {
      img.onload = resolve; img.onerror = reject; img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = 1200; canvas.height = 1500;
    const ctx = canvas.getContext("2d");
    const bg = ctx.createLinearGradient(0, 0, 0, 1500);
    bg.addColorStop(0, "#7c3aed"); bg.addColorStop(.55, "#4c1d95");
    bg.addColorStop(1, "#312e81");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 1200, 1500);
    const glow = ctx.createRadialGradient(600, 130, 40, 600, 130, 720);
    glow.addColorStop(0, "rgba(196,181,253,.34)"); glow.addColorStop(1, "rgba(196,181,253,0)");
    ctx.fillStyle = glow; ctx.fillRect(0, 0, 1200, 1500);
    ctx.strokeStyle = "rgba(221,214,254,.65)"; ctx.lineWidth = 3;
    ctx.strokeRect(36, 36, 1128, 1428);
    ctx.textAlign = "center";
    ctx.fillStyle = "#faf7ff";
    ctx.font = "700 74px Georgia, serif";
    ctx.fillText("THE STAND-IN", 600, 142);
    ctx.fillStyle = "#e9d5ff";
    ctx.font = "600 34px Georgia, serif";
    ctx.fillText(scenarioName, 600, 202, 1040);
    ctx.drawImage(img, 120, 238, 960, 792);
    ctx.fillStyle = "#faf7ff";
    ctx.font = "700 118px Georgia, serif";
    ctx.fillText(String(score), 600, 1188);
    ctx.fillStyle = "#ddd0ff";
    ctx.font = "34px Georgia, serif";
    ctx.fillText("session score / 100", 600, 1246);
    ctx.fillStyle = "#e9d5ff";
    ctx.font = "600 36px Georgia, serif";
    ctx.fillText("Rehearse the hard conversation before it costs you.", 600, 1332, 1040);
    ctx.fillStyle = "#bda8f2";
    ctx.font = "30px monospace";
    ctx.fillText("the-stand-in-catza.sprites.app", 600, 1404);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "stand-in-sweater.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    btn.classList.add("is-done"); label.textContent = "Card downloaded";
    setTimeout(() => { btn.classList.remove("is-done");
                       label.textContent = "Download sweater card"; }, 2200);
  } catch {
    label.textContent = "Card failed, try again";
    setTimeout(() => { label.textContent = "Download sweater card"; }, 2200);
  } finally {
    URL.revokeObjectURL(url);
  }
}
$("sweaterCardBtn").addEventListener("click", downloadSweaterCard);

/* ---------- sweater 3D tilt ---------- */
(function tilt() {
  const scene = $("sweaterScene"), panel = $("sweaterTilt");
  if (!scene || reducedMotion || !window.matchMedia("(hover: hover)").matches) return;
  scene.addEventListener("pointermove", (e) => {
    const r = scene.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - .5;
    const py = (e.clientY - r.top) / r.height - .5;
    panel.style.transform =
      `rotateY(${(px * 15).toFixed(2)}deg) rotateX(${(-py * 11).toFixed(2)}deg)`;
    panel.style.setProperty("--sheen", String(50 + px * 90));
  });
  scene.addEventListener("pointerleave", () => {
    panel.style.transform = "";
    panel.style.setProperty("--sheen", "50");
  });
})();


/* ---------- 3D background parallax + particles ---------- */
(function scene3d() {
  const scene = $("scene3d"), layer = $("particleLayer");
  if (!scene || !layer) return;
  const small = window.innerWidth < 760;
  const count = reducedMotion ? 26 : (small ? 42 : 86);
  const frag = document.createDocumentFragment();
  for (let i = 0; i < count; i++) {
    const el = document.createElement("span");
    const star = i % 6 === 0;
    el.className = "particle" + (star ? " star" : "");
    const size = star ? 7 + Math.random() * 8 : 1.6 + Math.random() * 3.6;
    el.style.width = el.style.height = size.toFixed(1) + "px";
    el.style.left = (Math.random() * 100).toFixed(2) + "%";
    el.style.top = star ? (Math.random() * 62).toFixed(2) + "%" : (-4 - Math.random() * 8).toFixed(2) + "%";
    el.style.opacity = (0.35 + Math.random() * 0.65).toFixed(2);
    el.style.setProperty("--drift", (Math.random() * 90 - 45).toFixed(0) + "px");
    el.style.animationDuration = star ? (2.2 + Math.random() * 3).toFixed(2) + "s"
      : (9 + Math.random() * 15).toFixed(2) + "s";
    el.style.animationDelay = (-Math.random() * 18).toFixed(2) + "s";
    frag.appendChild(el);
  }
  layer.appendChild(frag);
  if (reducedMotion) return;
  let tx = 0, ty = 0, cx = 0, cy = 0, raf = 0;
  const tick = () => {
    cx += (tx - cx) * 0.055; cy += (ty - cy) * 0.055;
    scene.style.setProperty("--mx", cx.toFixed(3));
    scene.style.setProperty("--my", cy.toFixed(3));
    if (Math.abs(tx - cx) > 0.001 || Math.abs(ty - cy) > 0.001) raf = requestAnimationFrame(tick);
    else raf = 0;
  };
  const wake = () => { if (!raf) raf = requestAnimationFrame(tick); };
  if (window.matchMedia("(hover: hover)").matches) {
    window.addEventListener("pointermove", (e) => {
      tx = e.clientX / window.innerWidth - 0.5;
      ty = e.clientY / window.innerHeight - 0.5;
      wake();
    }, { passive: true });
  }
  let scrollRaf = 0;
  window.addEventListener("scroll", () => {
    if (scrollRaf) return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = 0;
      scene.style.setProperty("--sy", Math.min(window.scrollY / 900, 1).toFixed(3));
    });
  }, { passive: true });
})();

/* ---------- boot ---------- */
(async function boot() {
  const { data } = await api("/api/scenarios");
  state.scenarios = data.scenarios || [];
  $("scenarioRow").innerHTML = state.scenarios.map((s) =>
    `<button type="button" class="chip" data-scenario="${esc(s.id)}">${esc(s.title)}</button>`).join("") +
    `<button type="button" class="chip" data-scenario="custom">Your own conversation</button>`;
  document.querySelectorAll("#scenarioRow .chip").forEach((chip) =>
    chip.addEventListener("click", () => {
      if (chip.dataset.scenario === "custom") showPage("brief");
      else startScenario(chip.dataset.scenario);
    }));
  renderOrnamentPicker();
  drawSweater(null);
  try {
    const savedRole = localStorage.getItem("standin-role-v1");
    if (["guest", "viewer", "coach", "owner"].includes(savedRole)) {
      state.role = savedRole; $("roleSelect").value = savedRole;
    }
  } catch {}
  applyRole();
  loadRoles();
  loadEval();
  let restored = false;
  try {
    const savedId = localStorage.getItem("standin-session-v1");
    if (savedId) {
      const { status, data } = await api(`/api/sessions/${savedId}`);
      if (status < 300 && data.id) { renderSession(data); restored = true; }
    }
  } catch {}
  if (!restored) await startScenario("landlord");
})();
