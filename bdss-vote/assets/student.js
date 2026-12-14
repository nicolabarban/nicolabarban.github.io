const SESSION_KEY = "bdss_student";
const view = {
  state: null,
  me: JSON.parse(localStorage.getItem(SESSION_KEY) || "null"),
  ranking: [],
  sentDay: null,
};
const SECTIONS = ["wait", "checkin", "lobby", "vote", "done", "reveal"];
const show = (name) => SECTIONS.forEach((s) => $(`#v-${s}`).classList.toggle("hide", s !== name));
const note = (sel, text, kind = "err") => { $(sel).innerHTML = text ? `<div class="msg ${kind}">${esc(text)}</div>` : ""; };

const PHASE_LABEL = { closed: "Doors closed", checkin: "Check-in open", voting: "Voting is LIVE", reveal: "Results time" };

function pickView() {
  const { phase } = view.state;
  if (phase === "closed") return "wait";
  if (phase === "reveal") return "reveal";
  if (!view.me) return "checkin";
  if (phase === "voting") return view.state.voted || view.sentDay === view.state.day ? "done" : "vote";
  return "lobby";
}

const candidates = () => view.state.groups.filter((g) => g.day === view.state.day && g.id !== view.me.group);

function renderEntries() {
  const others = candidates();
  const slots = ballotSlots(others.length);
  $("#entries").innerHTML = others.map((g) => {
    const i = view.ranking.indexOf(g.id);
    return `<button class="entry ${i >= 0 ? "on" : ""}" data-id="${g.id}"><span class="flag">${g.flag}</span>
      <span class="t">${esc(g.name)}<small>${esc(g.title)}</small><small>${esc(g.members)}</small></span><span class="pts">${i >= 0 ? slots[i] : "·"}</span></button>`;
  }).join("");
  $("#send").disabled = view.ranking.length !== slots.length;
  $("#send").textContent = view.ranking.length === slots.length ? "Send my points 🚀" : `Assign ${slots.length - view.ranking.length} more`;
}

function render() {
  const { state } = view;
  $("#status").innerHTML = `<span class="pill ${state.phase === "voting" ? "live" : ""}">${PHASE_LABEL[state.phase]}</span>`;
  $("#roomL").classList.toggle("hide", !state.needRoom); $("#room").classList.toggle("hide", !state.needRoom);
  const sel = $("#group");
  if (sel.options.length !== state.groups.length + 2) {
    sel.innerHTML = `<option value="">Choose…</option>` + state.groups.map((g) => `<option value="${g.id}">${g.flag} ${esc(g.name)}</option>`).join("") +
      `<option value="${NO_GROUP}">Not presenting live (video pitch / other)</option>`;
  }
  const v = pickView();
  show(v);
  if (view.me) $("#hello").textContent = `Welcome, ${view.me.name}! ${state.groups.find((g) => g.id === view.me.group)?.flag || ""}`;
  if (v === "vote" && $("#entries").dataset.day !== String(state.day)) {
    $("#entries").dataset.day = String(state.day); view.ranking = []; renderEntries();
  }
  $("#dayline").textContent = `Day ${state.day}: the projects presenting today`;
}

async function refresh() {
  try { view.state = await api("state", { id: view.me && view.me.id }); render(); } catch (e) { note("#m-checkin", e.message); }
}

$("#go").addEventListener("click", async () => {
  note("#m-checkin", "");
  $("#go").disabled = true;
  try {
    const me = await api("checkin", { room: $("#room").value, name: $("#name").value, group: $("#group").value });
    view.me = me; localStorage.setItem(SESSION_KEY, JSON.stringify(me));
    render();
  } catch (e) { note("#m-checkin", e.message); }
  $("#go").disabled = false;
});

$("#entries").addEventListener("click", (ev) => {
  const btn = ev.target.closest(".entry"); if (!btn) return;
  const max = ballotSlots(candidates().length).length;
  view.ranking = toggleRank(view.ranking, btn.dataset.id, max);
  renderEntries();
});

$("#send").addEventListener("click", async () => {
  const slots = ballotSlots(candidates().length);
  $("#send").disabled = true;
  try {
    await api("vote", { id: view.me.id, votes: view.ranking.map((group, i) => ({ group, points: slots[i] })) });
    view.sentDay = view.state.day; render();
  } catch (e) {
    if (/already voted/i.test(e.message)) { view.sentDay = view.state.day; render(); return; }
    if (/check in first/i.test(e.message)) { localStorage.removeItem(SESSION_KEY); view.me = null; render(); return; }
    note("#m-vote", e.message); $("#send").disabled = false;
  }
});

document.title = window.BDSS.TITLE;
$("#title").textContent = window.BDSS.TITLE;
$("#subtitle").textContent = window.BDSS.SUBTITLE + (isDemo() ? " · DEMO MODE" : "");
sparkles();
refresh();
(function poll() { setTimeout(async () => { if (!document.hidden) await refresh(); poll(); }, 12000 + Math.random() * 6000); })();
