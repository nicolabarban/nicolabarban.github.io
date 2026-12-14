const ROW_GAP = 8;
const rv = { data: null, groups: [], mode: "1", steps: [], i: 0 };
const byId = (id) => rv.data.groups.find((g) => g.id === id);

/* ---- pure scoring ---- */
const rankToPoints = (ids) => ids.slice(0, POINTS.length).map((id, i) => ({ group: id, points: POINTS[i] }));

const televoteRanking = (groups) =>
  [...groups].sort((a, b) => b.tele - a.tele).map((g) => g.id);

/* Grand final: one ranking of every project from both days. Days differ in turnout and in the
   number of projects, so each project is scored against the average of its own day:
   index = points received / (points given that day / projects that day); 1.0 = day average.
   The Eurovision scale (12, 10, 8 ... 1) then goes to the top 10 overall, plus jury points. */
function perVoter(d, g) {
  const sameDay = d.groups.filter((x) => x.day === g.day);
  const given = sameDay.reduce((sum, x) => sum + x.tele, 0);
  return given ? g.tele / (given / sameDay.length) : 0;
}

function buildFinalSteps(d) {
  const ranked = d.groups.map((g, order) => ({ g, order, avg: perVoter(d, g) }))
    .sort((a, b) => b.avg - a.avg || b.g.tele - a.g.tele || a.order - b.order);
  const all = ranked.map(({ g, order, avg }, rank) => ({
    kind: "final", group: g.id, order, avg, points: (POINTS[rank] || 0) + (d.jury[g.id] || 0) }));
  const sorted = [...all].sort((a, b) => a.points - b.points || b.avg - a.avg || b.order - a.order);
  return [{ kind: "intro" }, { kind: "finalIntro" }, ...sorted, { kind: "winner" }];
}

function buildSteps(d, groups) {
  const k = slotsFor(groups.length).length;
  const juryOk = groups.every((g) => Number.isInteger(d.jury[g.id]));
  const jury = juryOk
    ? groups.map((g, order) => ({ kind: "jury", group: g.id, points: d.jury[g.id], order }))
        .sort((a, b) => a.points - b.points || a.order - b.order)
    : [];
  const tele = rankToPoints(televoteRanking(groups)).slice(0, k).reverse().map((s) => ({ kind: "tele", ...s }));
  return [
    { kind: "intro" },
    ...(jury.length ? [{ kind: "juryIntro" }, ...jury] : []),
    { kind: "teleIntro" }, ...tele, { kind: "winner" },
  ];
}

function standings(d, steps, upto) {
  const base = new Map(rv.groups.map((g, order) => [g.id, { id: g.id, order, total: 0, tele: 0 }]));
  const rows = steps.slice(0, upto + 1).reduce((acc, s) => {
    if (!s.group) return acc;
    const cur = acc.get(s.group);
    return new Map(acc).set(s.group, { ...cur, total: cur.total + s.points, tele: cur.tele + (s.kind === "tele" ? s.points : 0) });
  }, base);
  return [...rows.values()].sort((a, b) => b.total - a.total || b.tele - a.tele || a.order - b.order);
}

/* ---- rendering ---- */
function rowHeight() { return Math.max(30, Math.min(58, (window.innerHeight * 0.72) / rv.groups.length - ROW_GAP)); }

function mountBoard() {
  const h = rowHeight();
  $("#board").style.height = `${rv.groups.length * (h + ROW_GAP)}px`;
  $("#board").style.setProperty("--h", `${h}px`);
  $("#board").innerHTML = rv.groups.map((g) =>
    `<div class="lrow" id="r-${g.id}"><span class="rk"></span><span class="fl">${g.flag}</span><span class="nm">${esc(g.name)}${g.members ? `: <span class="mb">${esc(g.members)}</span>` : ""}</span><span class="sc">0</span></div>`).join("");
}

function paintBoard(table, hotId) {
  const h = rowHeight();
  table.forEach((row, rank) => {
    const el = $(`#r-${row.id}`);
    el.style.top = `${rank * (h + ROW_GAP)}px`;
    el.classList.toggle("hot", row.id === hotId);
    $(".rk", el).textContent = rank + 1;
    $(".sc", el).textContent = row.total;
  });
}

function joinBlock() {
  const url = new URL("index.html", location.href).href.replace(/\?.*$/, "");
  return `<div class="join"><img alt="" src="https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(url)}" onerror="this.remove()">
    <div><div class="muted">Join at</div><div style="font-size:20px;font-weight:600">${esc(url.replace(/^https?:\/\//, ""))}</div>
    ${rv.data.room ? `<div class="muted" style="margin-top:8px">Room code</div><div class="room">${esc(rv.data.room)}</div>` : ""}</div></div>`;
}

function announceHtml(s) {
  const g = s.group ? byId(s.group) : null;
  const pts = (label) => `<div class="kick">${label}</div><div class="big12 pop" key="${s.group}">${s.points}</div>
    <div class="who pop">${g.flag} ${esc(g.name)}</div><div class="proj">${esc(g.title)}</div><div class="muted" style="margin-top:6px">${esc(g.members)}</div>`;
  switch (s.kind) {
    case "intro": return `<div class="kick">Welcome to the</div><div class="big12" style="font-size:80px">${esc(window.BDSS.TITLE)}</div>
      <p class="muted" style="font-size:20px">${rv.mode === "all" ? rv.data.voters + " votes over two days" : (rv.data.votersByDay[rv.mode] || 0) + " voters"} · ${rv.groups.length} projects · one winner</p>${joinBlock()}`;
    case "finalIntro": return `<div class="kick">Grand final</div><div class="who pop">🏁 Both days, combined</div><p class="muted" style="font-size:20px">One ranking for all projects: points compared with each day's average, then 12, 10, 8 … 1 to the top ten</p>`;
    case "final": return pts("🏁 Combined score");
    case "juryIntro": return `<div class="kick">First</div><div class="who pop">🎩 The jury has spoken</div><p class="muted" style="font-size:20px">Every project gets a score from 1 to 10…</p>`;
    case "teleIntro": return `<div class="kick">And now</div><div class="who pop">📱 The televote</div><p class="muted" style="font-size:20px">${rv.mode === "all" ? rv.data.voters : (rv.data.votersByDay[rv.mode] || 0)} of you voted. Here are your points…</p>`;
    case "jury": return pts(`🎩 Jury gives`);
    case "tele": return pts(`📱 Televote gives`);
    default: return "";
  }
}

function winnerHtml(first) {
  const g = byId(first.id);
  return `<div class="kick">🏆 The winner is</div><div class="big12 pop" style="font-size:clamp(60px,9vw,120px)">${g.flag}</div>
    <div class="who pop">${esc(g.name)}</div><div class="proj">${esc(g.title)}</div><div class="muted" style="margin-top:6px">${esc(g.members)}</div><div class="who" style="color:var(--gold);margin-top:10px">${first.total} points</div>`;
}

function show(i) {
  rv.i = Math.max(0, Math.min(rv.steps.length - 1, i));
  const s = rv.steps[rv.i];
  const table = standings(rv.data, rv.steps, rv.i);
  const winner = s.kind === "winner";
  $("#announce").innerHTML = winner ? winnerHtml(table[0]) : announceHtml(s);
  paintBoard(table, s.group || (winner ? table[0].id : null));
  if (winner) confetti();
}

/* ---- confetti ---- */
function confetti() {
  const cv = $("#confetti"), ctx = cv.getContext("2d");
  cv.width = innerWidth; cv.height = innerHeight;
  const bits = Array.from({ length: 220 }, () => ({ x: Math.random() * cv.width, y: -Math.random() * cv.height, v: 2 + Math.random() * 5, s: 5 + Math.random() * 8, c: `hsl(${Math.random() * 360},90%,60%)`, r: Math.random() * 6 }));
  let frames = 0;
  (function tick() {
    ctx.clearRect(0, 0, cv.width, cv.height);
    bits.forEach((b) => { b.y += b.v; b.r += 0.1; ctx.fillStyle = b.c; ctx.fillRect(b.x + Math.sin(b.r) * 20, b.y, b.s, b.s * 0.6); });
    if (++frames < 420) requestAnimationFrame(tick); else ctx.clearRect(0, 0, cv.width, cv.height);
  })();
}

async function boot() {
  document.title = `${window.BDSS.TITLE} · Big screen`;
  $("#title").textContent = window.BDSS.TITLE; $("#subtitle").textContent = window.BDSS.SUBTITLE;
  sparkles(60);
  const pin = sessionStorage.getItem("bdss_pin") || prompt("Admin PIN");
  try {
    rv.data = await api("a_results", { pin });
    sessionStorage.setItem("bdss_pin", pin);
  } catch (e) { $("#announce").innerHTML = `<div class="msg err">${esc(e.message)}</div>`; return; }
  rv.mode = new URLSearchParams(location.search).get("day") || String(rv.data.day);
  rv.groups = rv.mode === "all" ? rv.data.groups : rv.data.groups.filter((g) => String(g.day) === rv.mode);
  rv.steps = rv.mode === "all" ? buildFinalSteps(rv.data) : buildSteps(rv.data, rv.groups);
  mountBoard(); show(0);
  addEventListener("keydown", (e) => {
    if ([" ", "Enter", "ArrowRight"].includes(e.key)) { e.preventDefault(); show(rv.i + 1); }
    if (e.key === "ArrowLeft") show(rv.i - 1);
  });
  $("#announce").addEventListener("click", () => show(rv.i + 1));
}
boot();
