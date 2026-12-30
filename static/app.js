"use strict";
const $ = (id) => document.getElementById(id);
const state = {
  role: "guest", session: null, scenarios: [], recorder: null, chunks: [],
  prevMarks: 0, lastLine: "", shownScore: 0,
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

/* ---------- sweater status board ---------- */
function drawSweater(session) {
  const svg = $("sweater");
  const marks = [];
  if (session) {
    for (const t of session.turns) for (const m of t.marks || []) marks.push(m.kind);
  }
  const score = session ? session.score : 0;
  const color = { boundary_kept: "#3ddc97", boundary_breached: "#ff5d47",
                  clear_ask: "#f2b63c", fact_used: "#f6eeda",
                  next_step: "#7fd4ff", delay: "#8a6d5c", apology: "#c96f4a" };
  // Stitch grid lives strictly inside the torso, clipped to the body.
  const cols = 12, rows = 8, cw = 13.5, ch = 14.5, x0 = 79, y0 = 60;
  const band = (r) => r === 1 || r === 6;               // fair-isle bands
  const motif = (r, c) =>                                // centred diamond
    (r === 3 && (c === 5 || c === 6)) || (r === 4 && (c === 4 || c === 7)) ||
    (r === 5 && (c === 5 || c === 6));
  let cells = "";
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      let fill = (r + c) % 2 ? "#3a1f3e" : "#432647";    // quiet plum knit
      let w = 3.1, op = .95;
      if (band(r)) { fill = (c % 2) ? "#e8a83e" : "#c94f6d"; w = 3.4; }
      if (motif(r, c)) { fill = "#f6eeda"; w = 3.6; }
      if (r === 4 && (c === 5 || c === 6)) { fill = "#ff5d47"; w = 3.6; }
      const earned = i < marks.length;
      if (earned) { fill = color[marks[i]] || "#f6eeda"; w = 4.3; op = 1; }
      const x = x0 + c * cw, y = y0 + r * ch;
      const fresh = earned && i >= state.prevMarks;
      const cls = fresh ? ' class="stitch stitch-new"' : ' class="stitch"';
      const delay = fresh ? ` style="animation-delay:${Math.min(i - state.prevMarks, 10) * 55}ms"` : "";
      if (earned) {
        cells += `<path d="M${x + 1} ${y + ch - 1.6} L${x + cw / 2} ${y + 2.2} L${x + cw - 1} ${y + ch - 1.6}" ` +
                 `fill="none" stroke="rgba(0,0,0,.5)" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"/>`;
      }
      cells += `<path${cls}${delay} d="M${x + 1} ${y + ch - 3.4} L${x + cw / 2} ${y + .6} L${x + cw - 1} ${y + ch - 3.4}" ` +
               `fill="none" stroke="${fill}" stroke-width="${w}" ` +
               `stroke-linecap="round" stroke-linejoin="round" opacity="${op}"/>`;
    }
  }
  // Score band under the hem, one segment per step of score.
  const filled = Math.round(score / 100 * cols);
  let bandCells = "";
  for (let c = 0; c < cols; c++) {
    bandCells += `<rect x="${x0 + c * cw + 1}" y="205" width="${cw - 3}" height="9" rx="2.5" ` +
            `fill="${c < filled ? "#f2b63c" : "#3a1f3d"}"/>`;
  }
  // Hem ribbing, even vertical ribs across the torso only.
  let ribs = "";
  for (let x = 84; x <= 238; x += 9) {
    ribs += `<line x1="${x}" y1="180" x2="${x}" y2="194" stroke="#55305a" stroke-width="2.6" stroke-linecap="round"/>`;
  }
  const body = "M108 24 L66 36 L34 104 L70 118 L70 196 L250 196 L250 118 L286 104 L254 36 L212 24 " +
               "C196 42 124 42 108 24 Z";
  svg.innerHTML =
    `<defs><linearGradient id="knitBody" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0" stop-color="#2c1730"/><stop offset="1" stop-color="#1a0b1d"/></linearGradient>` +
    `<radialGradient id="knitLight" cx=".5" cy="0" r=".95">` +
    `<stop offset="0" stop-color="rgba(242,182,60,.16)"/><stop offset="1" stop-color="rgba(242,182,60,0)"/>` +
    `</radialGradient>` +
    `<clipPath id="torsoClip"><rect x="70" y="24" width="180" height="172"/></clipPath></defs>` +
    `<path d="${body}" fill="url(#knitBody)" stroke="#6b4066" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="${body}" fill="url(#knitLight)"/>` +
    // sleeve cuff stripes, mirrored
    `<path d="M44 92 L76 104" stroke="#c94f6d" stroke-width="5" stroke-linecap="round"/>` +
    `<path d="M276 92 L244 104" stroke="#c94f6d" stroke-width="5" stroke-linecap="round"/>` +
    `<path d="M40 101 L72 113" stroke="#e8a83e" stroke-width="5" stroke-linecap="round"/>` +
    `<path d="M280 101 L248 113" stroke="#e8a83e" stroke-width="5" stroke-linecap="round"/>` +
    `<g clip-path="url(#torsoClip)">${cells}` +
    `<rect x="70" y="177" width="180" height="19" fill="#241026"/>${ribs}</g>` +
    // ribbed collar, two clean arcs
    `<path d="M108 24 C124 42 196 42 212 24" fill="none" stroke="#6b4066" stroke-width="5" stroke-linecap="round"/>` +
    `<path d="M114 31 C128 45 192 45 206 31" fill="none" stroke="#e8a83e" stroke-width="2.6" stroke-linecap="round"/>` +
    bandCells;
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
  renderSession(data);
  const breach = (data.last_marks || []).some((m) => m.kind === "boundary_breached");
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
