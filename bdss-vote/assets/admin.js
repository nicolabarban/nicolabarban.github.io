const PIN_KEY = "bdss_pin";
const adm = { pin: sessionStorage.getItem(PIN_KEY) || "", data: null, jury: {}, juryTouched: false, timer: null };
const call = (action, extra = {}) => api(action, { pin: adm.pin, ...extra });
const say = (sel, text, kind = "err") => { $(sel).innerHTML = text ? `<div class="msg ${kind}">${esc(text)}</div>` : ""; };

const PHASE_BTNS = [["closed", "🚪 Closed"], ["checkin", "✨ Check-in"], ["voting", "🗳️ Voting"], ["reveal", "📺 Reveal"]];

function renderDays() {
  $("#days").innerHTML = [1, 2].map((d) => `<button class="${adm.data.day === d ? "" : "ghost"}" data-day="${d}">📅 Day ${d}</button>`).join("");
}

function renderPhases() {
  $("#phases").innerHTML = PHASE_BTNS.map(([k, l]) =>
    `<button class="${adm.data.phase === k ? "" : "ghost"}" data-phase="${k}">${l}</button>`).join("");
}

function renderLive() {
  const d = adm.data;
  $("#live").innerHTML = `<p><b>${d.students}</b> checked in · <b>${d.voters}</b> have voted${d.room ? ` · room code <b>${esc(d.room)}</b>` : ""}</p>
    <p>Active day: <b>${d.day}</b> · voters day 1: <b>${d.votersByDay[1]}</b>, day 2: <b>${d.votersByDay[2]}</b></p>
    <table><tr><th></th><th>Group</th><th>Day</th><th>Check-ins</th><th>Televote pts</th></tr>
    ${d.groups.map((g) => `<tr><td>${g.flag}</td><td>${esc(g.name)}</td><td>${g.day}</td><td>${g.checkins}</td><td>${g.tele}</td></tr>`).join("")}</table>`;
}

const juryScores = () => (adm.juryTouched ? adm.jury : adm.data.jury);
const dayGroups = (day) => adm.data.groups.filter((g) => g.day === day);
const completeDays = () => [1, 2].filter((day) => dayGroups(day).length && dayGroups(day).every((g) => juryScores()[g.id]));
const scoreOptions = (cur) => `<option value="">–</option>` +
  Array.from({ length: JURY_MAX - JURY_MIN + 1 }, (_, i) => i + JURY_MIN).map((n) => `<option ${n === cur ? "selected" : ""}>${n}</option>`).join("");

function renderJury() {
  if (document.activeElement && document.activeElement.classList.contains("jscore")) return;
  const d = adm.data, scores = juryScores();
  $("#jury").innerHTML = d.groups.map((g) => `${g.id === dayGroups(g.day)[0].id ? `<p class="muted" style="margin:12px 0 6px"><b>Day ${g.day}</b></p>` : ""}<div class="entry" style="cursor:default"><span class="flag">${g.flag}</span>
      <span class="t">${esc(g.name)}<small>${esc(g.title)}</small><small>${esc(g.members)}</small></span>
      <select class="jscore" data-id="${g.id}" style="width:80px;margin-left:auto">${scoreOptions(scores[g.id])}</select></div>`).join("");
  updateJurySave();
}
const updateJurySave = () => {
  $("#savejury").disabled = !(adm.juryTouched && completeDays().length);
};

async function refresh() {
  try {
    adm.data = await call("a_results");
    renderDays(); renderPhases(); renderLive(); renderJury();
    for (const day of [1, 2]) {
      const box = $(`#groups${day}`);
      if (document.activeElement !== box && !box.value)
        box.value = dayGroups(day).map((g) => `${g.name} | ${g.title} | ${g.members}`).join("\n");
    }
    if (!$("#roomcode").value && adm.data.room) $("#roomcode").value = adm.data.room;
  } catch (e) { say("#m-phase", e.message); }
}

async function login() {
  adm.pin = $("#pin").value || adm.pin;
  try {
    await call("a_login");
    sessionStorage.setItem(PIN_KEY, adm.pin);
    $("#login").classList.add("hide"); $("#panel").classList.remove("hide");
    await refresh(); adm.timer = setInterval(refresh, 4000);
  } catch (e) { say("#m-login", e.message); sessionStorage.removeItem(PIN_KEY); }
}

const parseDay = (text, day) => text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
  const [name, title = "", members = ""] = l.split("|").map((x) => x.trim());
  return { name, title, members, day };
});
const parseAllGroups = () => [...parseDay($("#groups1").value, 1), ...parseDay($("#groups2").value, 2)]
  .map((g, i) => ({ ...g, flag: FLAGS[(i * 5 + 1) % FLAGS.length] }));

$("#enter").addEventListener("click", login);
$("#pin").addEventListener("keydown", (e) => e.key === "Enter" && login());
$("#save").addEventListener("click", async () => {
  try { await call("a_setup", { groups: parseAllGroups(), room: $("#roomcode").value }); say("#m-setup", "Saved ✔", "ok"); adm.juryTouched = false; await refresh(); }
  catch (e) { say("#m-setup", e.message); }
});
$("#phases").addEventListener("click", async (ev) => {
  const b = ev.target.closest("[data-phase]"); if (!b) return;
  try { await call("a_phase", { phase: b.dataset.phase }); say("#m-phase", ""); await refresh(); } catch (e) { say("#m-phase", e.message); }
});
$("#days").addEventListener("click", async (ev) => {
  const b = ev.target.closest("[data-day]"); if (!b) return;
  try { await call("a_day", { day: Number(b.dataset.day) }); say("#m-phase", ""); await refresh(); } catch (e) { say("#m-phase", e.message); }
});
$("#jury").addEventListener("change", (ev) => {
  const sel = ev.target.closest(".jscore"); if (!sel) return;
  const next = { ...juryScores() };
  if (sel.value) next[sel.dataset.id] = Number(sel.value); else delete next[sel.dataset.id];
  adm.jury = next; adm.juryTouched = true; updateJurySave();
});
$("#savejury").addEventListener("click", async () => {
  try {
    for (const day of completeDays()) await call("a_jury", { day, scores: adm.jury });
    adm.juryTouched = false; say("#m-jury", `Jury points saved for day ${completeDays().join(" + ")} ✔`, "ok"); await refresh();
  }
  catch (e) { say("#m-jury", e.message); }
});
for (const [id, what] of [["#rvotes", "votes"], ["#rall", "all"]]) {
  $(id).addEventListener("click", async () => {
    if (!confirm(what === "votes" ? "Delete all votes?" : "Delete all votes AND check-ins?")) return;
    try { await call("a_reset", { what }); say("#m-reset", "Cleared ✔", "ok"); await refresh(); } catch (e) { say("#m-reset", e.message); }
  });
}
async function seedDemo() {
  const mk = (n, day, off) => Array.from({ length: n }, (_, i) => ({ name: `Group ${off + i}`, title: `Project about topic ${off + i}`, members: "Ada Lovelace, Alan Turing, Grace Hopper", day }));
  const groups = [...mk(10, 1, 1), ...mk(9, 2, 11)].map((g, i) => ({ ...g, flag: FLAGS[(i * 5 + 1) % FLAGS.length] }));
  await call("a_reset", { what: "all" });
  await call("a_setup", { groups, room: "DOUZE" });
  for (const day of [1, 2]) {
    await call("a_day", { day });
    await call("a_phase", { phase: "voting" });
    const st = await api("state");
    const today = st.groups.filter((g) => g.day === day);
    for (const g of st.groups) for (let k = 0; k < 2; k++) {
      const me = await api("checkin", { name: `Student ${g.id}-${k}`, group: g.id, room: "douze" });
      const others = today.filter((x) => x.id !== g.id).map((x) => x.id).sort(() => Math.random() - 0.5);
      const slots = ballotSlots(others.length);
      await api("vote", { id: me.id, votes: others.slice(0, slots.length).map((group, i) => ({ group, points: slots[i] })) });
    }
    await call("a_jury", { day, scores: Object.fromEntries(today.map((g) => [g.id, 1 + Math.floor(Math.random() * 10)])) });
  }
  await call("a_phase", { phase: "reveal" });
  await refresh();
}
$("#seed").addEventListener("click", async () => { $("#seed").disabled = true; try { await seedDemo(); } finally { $("#seed").disabled = false; } });
if (isDemo()) $("#demobox").classList.remove("hide");
$("#subtitle").textContent = isDemo() ? "DEMO MODE · PIN: demo" : window.BDSS.SUBTITLE;
sparkles();
if (adm.pin) login();
