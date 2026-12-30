"use strict";
const $ = (id) => document.getElementById(id);
const state = {
  role: "guest", session: null, scenarios: [], recorder: null, chunks: [],
  prevMarks: 0, lastLine: "", shownScore: 0,
  reaction: "", reactionFromScore: 0, yarnLoose: false,
};
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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
  $("composerNote").textContent = viewer
    ? "Viewer is read-only. Switch role to rehearse." : "";
}

/* ---------- sweater status board: the ugly sweater, knitted from data ----------
   Marker: ugly-sweater-max ugly-sweater-max-2. A real ugly Christmas
   sweater: full yarn stitch texture, pixel-knit reindeer flanked by the
   scenario motif, THE STAND-IN knitted across the chest, fair-isle bands,
   lights that fill with score and react live, pom-poms, and a loose yarn
   thread when the boundary breaks. Marks recolor band stitches in order. */
function drawSweater(session) {
  const svg = $("sweater");
  svg.setAttribute("viewBox", "0 0 320 264");
  const marks = [];
  if (session) {
    for (const t of session.turns) for (const m of t.marks || []) marks.push(m.kind);
  }
  const score = session ? session.score : 0;
  const lastMark = marks.length ? marks[marks.length - 1] : "";
  const color = { boundary_kept: "#3ddc97", boundary_breached: "#ff5d47",
                  clear_ask: "#f2b63c", fact_used: "#f6eeda",
                  next_step: "#7fd4ff", delay: "#c9a37e", apology: "#ff9d5c" };

  /* Silhouette: long sleeves, crew neck, straight hem. Perfectly symmetric. */
  const body = "M112 26 L74 34 L40 52 L24 178 L58 186 L70 128 L70 230 L250 230 " +
               "L250 128 L262 186 L296 178 L280 52 L246 34 L208 26 " +
               "C192 44 128 44 112 26 Z";
  const torso = "M70 34 L250 34 L250 230 L70 230 Z";

  /* Pixel-knit helper: one yarn pixel with a darker under-edge. */
  const px = (x, y, s, fill) =>
    `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="1.4" fill="${fill}" ` +
    `stroke="rgba(20,8,4,.35)" stroke-width=".7"/>`;

  /* Fair-isle band: clashing ground, snowflakes and diamonds alternating,
     mirrored around the centre so the pattern is exact. */
  function band(y, ground, flip) {
    let out = `<rect x="70" y="${y}" width="180" height="24" fill="${ground}"/>` +
      `<rect x="70" y="${y - 4}" width="180" height="3" fill="#f2b63c"/>` +
      `<rect x="70" y="${y + 25}" width="180" height="3" fill="#ff8fb3"/>`;
    for (let i = 0; i < 6; i++) {
      const cx = 85 + i * 30, cy = y + 12;
      if ((i + flip) % 2 === 0) {           // snowflake
        out += `<g stroke="#f6eeda" stroke-width="2.6" stroke-linecap="round">` +
          `<line x1="${cx - 7}" y1="${cy}" x2="${cx + 7}" y2="${cy}"/>` +
          `<line x1="${cx}" y1="${cy - 7}" x2="${cx}" y2="${cy + 7}"/>` +
          `<line x1="${cx - 5}" y1="${cy - 5}" x2="${cx + 5}" y2="${cy + 5}"/>` +
          `<line x1="${cx + 5}" y1="${cy - 5}" x2="${cx - 5}" y2="${cy + 5}"/></g>` +
          `<circle cx="${cx}" cy="${cy}" r="2.2" fill="#f2b63c"/>`;
      } else {                              // pixel tree
        out += px(cx - 3, cy - 9, 6, "#3ddc97") + px(cx - 6, cy - 3, 6, "#3ddc97") +
               px(cx, cy - 3, 6, "#3ddc97") + px(cx - 9, cy + 3, 6, "#2bb673") +
               px(cx - 3, cy + 3, 6, "#2bb673") + px(cx + 3, cy + 3, 6, "#2bb673") +
               px(cx - 2.5, cy + 9, 5, "#8a5a33") +
               `<circle cx="${cx}" cy="${cy - 11}" r="2.4" fill="#ffd75e"/>`;
      }
    }
    return out;
  }

  /* Centrepiece: pixel-knit reindeer, antlers to scarf, mirror exact. */
  function reindeer() {
    const s = 6.7, cx = 160, top = 100;
    const cell = (col, row, fill) => px(cx + col * s - s / 2, top + row * s, s, fill);
    const both = (col, row, fill) => cell(col, row, fill) + cell(-col, row, fill);
    let out = "";
    // Antlers: main beam sweeping out and up, two tines each side.
    const antler = [[8, 0], [7, 1], [6, 2], [5, 3], [4, 4], [6, 0], [6, 1],
                    [4, 1], [4, 2], [4, 3], [8, 2]];
    for (const [c, r] of antler) out += both(c, r, "#e8a83e");
    // Ears with pink inners.
    for (const c of [5, 6, 7]) out += both(c, 5, "#c98d54");
    out += both(6, 5, "#ff8fb3");
    // Head.
    const headRows = { 4: 3, 5: 4, 6: 4, 7: 4, 8: 3, 9: 3, 10: 2 };
    for (const [row, half] of Object.entries(headRows)) {
      for (let c = -half; c <= half; c++) out += cell(c, Number(row), "#f0c98a");
    }
    out += both(2, 6, "#2a1608");           // eyes
    out += both(4, 7, "#ff8fb3");           // cheeks
    for (let c = -2; c <= 2; c++) out += cell(c, 9, "#f6eeda");   // muzzle
    out += cell(-1, 9, "#ff3b30") + cell(0, 9, "#ff5d47") + cell(1, 9, "#ff3b30");
    out += cell(0, 10, "#8a5a33");          // mouth stitch
    // Scarf: coral and mint stripes, tails with fringe.
    for (let c = -5; c <= 5; c++) out += cell(c, 11, c % 2 ? "#3ddc97" : "#ff5d47");
    for (const c of [-5, -4]) out += cell(c, 12, "#ff5d47") + cell(c, 13, "#ff5d47");
    for (const c of [4, 5]) out += cell(c, 12, "#3ddc97") + cell(c, 13, "#3ddc97");
    for (const c of [-5, -4, 4, 5]) {
      out += `<line x1="${cx + c * s}" y1="${top + 14 * s}" x2="${cx + c * s}" ` +
             `y2="${top + 14 * s + 5}" stroke="#f6eeda" stroke-width="2" stroke-linecap="round"/>`;
    }
    return out;
  }

  /* Mark stitches: two rows of 12 chunky chevrons riding the fair-isle
     bands. Each mark knits the next stitch in its colour. */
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

  /* Draped Christmas lights: two sagging strands, bulbs light with score. */
  function lights() {
    const bulbColors = ["#ff5d47", "#ffd75e", "#3ddc97", "#ff8fb3", "#7fd4ff"];
    const strands = [
      { x1: 76, y1: 72, cx: 160, cy: 94, x2: 244, y2: 72 },
      { x1: 76, y1: 188, cx: 160, cy: 210, x2: 244, y2: 188 },
    ];
    const per = 9, total = per * strands.length;
    const reacting = state.reaction && !reducedMotion;
    const lit = reacting && state.reaction === "agree" ? total
      : reacting && state.reaction === "breach" ? total
        : Math.round(score / 100 * total);
    let out = "", n = 0;
    for (const st of strands) {
      out += `<path d="M${st.x1} ${st.y1} Q${st.cx} ${st.cy} ${st.x2} ${st.y2}" ` +
             `fill="none" stroke="#123d24" stroke-width="2.2"/>`;
      for (let i = 0; i < per; i++, n++) {
        const t = (i + .5) / per, u = 1 - t;
        const x = u * u * st.x1 + 2 * u * t * st.cx + t * t * st.x2;
        const y = u * u * st.y1 + 2 * u * t * st.cy + t * t * st.y2;
        const c = bulbColors[n % bulbColors.length];
        const on = n < lit;
        const flash = on && lastMark === "boundary_breached" && c === "#ff5d47";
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
               `y2="${(y + 4).toFixed(1)}" stroke="#123d24" stroke-width="2"/>`;
        if (on) {
          out += `<circle cx="${x.toFixed(1)}" cy="${(y + 9).toFixed(1)}" r="9" ` +
                 `fill="${c}" opacity=".28"/>`;
        }
        out += `<circle class="${cls}"${delay} cx="${x.toFixed(1)}" cy="${(y + 9).toFixed(1)}" ` +
               `r="4.6" fill="${on ? c : "#33523d"}" stroke="rgba(20,8,4,.4)" stroke-width=".8"/>` +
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

  /* Knitted name across the chest: stitch-pixel letters, festive colours. */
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
    const palette = ["#f6eeda", "#ffd75e", "#ff8fb3", "#3ddc97", "#7fd4ff"];
    let out = `<rect x="70" y="46" width="180" height="24" fill="#7a1f4d"/>` +
      `<rect x="70" y="42" width="180" height="3" fill="#f2b63c"/>` +
      `<rect x="70" y="71" width="180" height="3" fill="#3ddc97"/>`;
    [...word].forEach((ch, i) => {
      const g = glyphs[ch], fill = palette[i % palette.length];
      g.forEach((row, r) => {
        [...row].forEach((bit, c) => {
          if (bit === "1") out += px(x0 + i * unit + c * s, y0 + r * s, s, fill);
        });
      });
    });
    return out;
  }

  /* Per-scenario pixel-knit motifs flanking the reindeer, mirrored pair. */
  function scenarioMotifs() {
    const scenario = session ? session.scenario : "landlord";
    const grids = {
      house: { rows: ["..RRR..", ".RRRRR.", "RRRRRRR", ".WBDBW.",
                       ".WBDBW.", ".WWWWW."], ink: { R: "#ff5d47", W: "#f6eeda",
                       B: "#7fd4ff", D: "#8a5a33" } },
      key: { rows: [".GGG...", "G...G..", "G.G.G..", ".GGG...",
                     "...G...", "...GG..", "...G.G."],
             ink: { G: "#ffd75e" } },
      briefcase: { rows: ["..GGG..", ".G...G.", "DDDDDDD", "DBBGBBD",
                           "DBBBBBD", ".DDDDD."],
                   ink: { B: "#e09a4a", G: "#ffd75e", D: "#5a3418" } },
      cross: { rows: ["..RRR..", "..RRR..", "RRRRRRR", "RRRRRRR",
                       "..RRR..", "..RRR.."], ink: { R: "#ff3b30" } },
      star: { rows: ["...Y...", "..YYY..", "YYYYYYY", ".YYYYY.",
                      "..YYY..", ".Y...Y.", "Y.....Y"], ink: { Y: "#ffd75e" } },
    };
    const pair = scenario === "landlord" ? ["house", "key"]
      : scenario === "manager" ? ["briefcase", "briefcase"]
      : scenario === "clinic" ? ["cross", "cross"] : ["star", "star"];
    const s = 4.4;
    function draw(name, cx, flip) {
      const g = grids[name], top = 114;
      let out = "";
      g.rows.forEach((row, r) => {
        [...row].forEach((ch, c) => {
          if (ch === ".") return;
          const col = flip ? row.length - 1 - c : c;
          out += px(cx + (col - 3) * s - s / 2, top + r * s, s, g.ink[ch]);
        });
      });
      return out;
    }
    return draw(pair[0], 89, false) + draw(pair[1], 231, true);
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
      `fill="${c < filled ? "#f2b63c" : "#2c1730"}" stroke="rgba(20,8,4,.35)" stroke-width=".7"/>`;
  }

  svg.innerHTML =
    `<defs>` +
    `<linearGradient id="knitBody" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0" stop-color="#1d6b3c"/><stop offset=".55" stop-color="#14532d"/>` +
    `<stop offset="1" stop-color="#0d3d20"/></linearGradient>` +
    `<radialGradient id="knitLight" cx=".5" cy="0" r=".95">` +
    `<stop offset="0" stop-color="rgba(255,215,94,.20)"/><stop offset="1" stop-color="rgba(255,215,94,0)"/>` +
    `</radialGradient>` +
    // Yarn stitch texture: shadow V under a lit V, tiled over the whole garment.
    `<pattern id="yarnV" width="11" height="9.5" patternUnits="userSpaceOnUse">` +
    `<path d="M1 8.6 L5.5 3.4 L10 8.6" fill="none" stroke="rgba(0,0,0,.34)" ` +
    `stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="M1 7.2 L5.5 2 L10 7.2" fill="none" stroke="rgba(255,255,255,.20)" ` +
    `stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></pattern>` +
    `<clipPath id="garmentClip"><path d="${body}"/></clipPath>` +
    `<clipPath id="torsoClip"><path d="${torso}"/></clipPath></defs>` +

    // Garment base and sleeve shading.
    `<path d="${body}" fill="url(#knitBody)" stroke="#082a15" stroke-width="2.4" stroke-linejoin="round"/>` +
    `<g clip-path="url(#garmentClip)">` +
    `<rect x="24" y="26" width="46" height="204" fill="rgba(0,0,0,.20)"/>` +
    `<rect x="250" y="26" width="46" height="204" fill="rgba(0,0,0,.20)"/>` +
    // Sleeve fair-isle stripes, mirrored, riding the arm angle.
    `<g stroke-linecap="round" fill="none">` +
    `<path d="M34 130 L66 138" stroke="#c1272d" stroke-width="9"/>` +
    `<path d="M286 130 L254 138" stroke="#c1272d" stroke-width="9"/>` +
    `<path d="M31 144 L63 152" stroke="#f2b63c" stroke-width="4"/>` +
    `<path d="M289 144 L257 152" stroke="#f2b63c" stroke-width="4"/>` +
    `<path d="M37 118 L69 126" stroke="#ff8fb3" stroke-width="4"/>` +
    `<path d="M283 118 L251 126" stroke="#ff8fb3" stroke-width="4"/></g>` +
    // Torso bands, reindeer, then yarn texture over everything.
    `<g clip-path="url(#torsoClip)">` +
    nameBand() + band(74, "#c1272d", 0) + band(196, "#c1272d", 1) + reindeer() + scenarioMotifs() +
    `</g>` +
    `<path d="${body}" fill="url(#yarnV)"/>` +
    `<path d="${body}" fill="url(#knitLight)"/>` +
    // Hem ribbing over the bottom band edge.
    `<rect x="70" y="214" width="180" height="16" fill="#0d3d20"/>` +
    ribs(76, 246, 216, 228, 8.5, "#1d6b3c") +
    // Cuffs: ribbed ends on both sleeves.
    `<path d="M24 166 L58 174 L58 186 L24 178 Z" fill="#c1272d"/>` +
    `<path d="M296 166 L262 174 L262 186 L296 178 Z" fill="#c1272d"/>` +
    `</g>` +
    // Collar: thick ribbed crew neck in coral with gold trim.
    `<path d="M112 26 C128 44 192 44 208 26" fill="none" stroke="#c1272d" ` +
    `stroke-width="11" stroke-linecap="round"/>` +
    `<path d="M112 26 C128 44 192 44 208 26" fill="none" stroke="rgba(0,0,0,.28)" ` +
    `stroke-width="11" stroke-linecap="round" stroke-dasharray="2.6 5.2"/>` +
    `<path d="M118 35 C132 50 188 50 202 35" fill="none" stroke="#f2b63c" ` +
    `stroke-width="3" stroke-linecap="round"/>` +
    // Data layer: mark stitches, lights, pom-poms, score band.
    markStitches() + lights() +
    pompom(160, 38, 7, "#f6eeda", "#ff8fb3") +
    pompom(76, 230, 7.5, "#ff5d47", "#f6eeda") +
    pompom(244, 230, 7.5, "#ff5d47", "#f6eeda") +
    pompom(38, 184, 6.5, "#ffd75e", "#ff8fb3") +
    pompom(282, 184, 6.5, "#ffd75e", "#ff8fb3") +
    looseYarn() + bandCells;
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
function renderSession(s) {
  state.session = s;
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
  rollScore(s.score);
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
  if (!text || !state.session) return;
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
  if (!question) return;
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

async function loadProof() {
  const { data } = await api("/api/proof");
  $("connectorList").innerHTML = connectorRows(data.connectors || []);
  const imp = data.improvement;
  $("improvementLine").textContent = imp
    ? `Score across ${imp.sessions_scored} sessions: ${imp.first_score} → ${imp.latest_score} (${imp.delta >= 0 ? "+" : ""}${imp.delta}).`
    : "Two scored sessions reveal the delta.";
  $("sessionList").innerHTML = (data.sessions || []).slice(0, 8).map((s) =>
    `<li>${esc(s.scenario)} · score ${s.score} · ${esc(s.status)}` +
    `${s.branch_of ? " · rewind branch" : ""} · ${new Date(s.created * 1000).toLocaleString()}</li>`).join("")
    || "<li>None yet.</li>";
  $("callList").innerHTML = (data.recent_calls || []).map((c) =>
    `<li>${esc(c.provider)} ${esc(c.method)} ${esc(c.path)} → HTTP ${c.http} · ${c.latency_ms} ms</li>`).join("")
    || "<li>None yet.</li>";
  $("automationOut").textContent = data.automation
    ? JSON.stringify(data.automation, null, 2)
    : "No drill has run yet.";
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
  if (data.latest) renderEval(data.latest.result);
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
    bg.addColorStop(0, "#2b1428"); bg.addColorStop(.55, "#170914");
    bg.addColorStop(1, "#100510");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 1200, 1500);
    const glow = ctx.createRadialGradient(600, 130, 40, 600, 130, 720);
    glow.addColorStop(0, "rgba(242,182,60,.30)"); glow.addColorStop(1, "rgba(242,182,60,0)");
    ctx.fillStyle = glow; ctx.fillRect(0, 0, 1200, 1500);
    ctx.strokeStyle = "rgba(242,182,60,.55)"; ctx.lineWidth = 3;
    ctx.strokeRect(36, 36, 1128, 1428);
    ctx.textAlign = "center";
    ctx.fillStyle = "#f5ecdd";
    ctx.font = "700 74px Georgia, serif";
    ctx.fillText("THE STAND-IN", 600, 142);
    ctx.fillStyle = "#f2b63c";
    ctx.font = "600 34px Georgia, serif";
    ctx.fillText(scenarioName, 600, 202, 1040);
    ctx.drawImage(img, 120, 238, 960, 792);
    ctx.fillStyle = "#f5ecdd";
    ctx.font = "700 118px Georgia, serif";
    ctx.fillText(String(score), 600, 1188);
    ctx.fillStyle = "#cdb29f";
    ctx.font = "34px Georgia, serif";
    ctx.fillText("session score / 100", 600, 1246);
    ctx.fillStyle = "#f2b63c";
    ctx.font = "600 36px Georgia, serif";
    ctx.fillText("Rehearse the hard conversation before it costs you.", 600, 1332, 1040);
    ctx.fillStyle = "#a0806d";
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
  drawSweater(null);
  const proof = await api("/api/connectors");
  renderRoles(proof.data.roles, proof.data.workos_auth_url);
  await startScenario("landlord");
})();
