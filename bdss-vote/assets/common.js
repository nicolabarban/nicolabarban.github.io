/* Client helpers: API wrapper (real or demo backend), flags, tiny DOM utils. */
const FLAGS = ["🇸🇪","🇮🇹","🇬🇧","🇫🇷","🇪🇸","🇩🇪","🇳🇴","🇫🇮","🇮🇪","🇭🇺","🇦🇹","🇨🇭","🇬🇷","🇵🇹","🇳🇱","🇧🇪","🇵🇱","🇭🇷","🇨🇾","🇲🇹","🇮🇸","🇱🇹","🇦🇺","🇨🇿"];

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const $ = (sel, root = document) => root.querySelector(sel);

const DEMO_KEY = "bdss_demo_db";
const loadDemo = () => {
  try { return JSON.parse(localStorage.getItem(DEMO_KEY)) || { ...emptyDb(), config: { ...emptyDb().config, pin: "demo" } }; }
  catch { return { ...emptyDb(), config: { ...emptyDb().config, pin: "demo" } }; }
};

async function api(action, params = {}) {
  const url = (window.BDSS || {}).API_URL;
  if (!url) {
    const { db, response } = run(loadDemo(), action, params, Date.now());
    localStorage.setItem(DEMO_KEY, JSON.stringify(db));
    if (!response.ok) throw new Error(response.error);
    return response.data;
  }
  let res;
  try {
    res = await fetch(url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ action, ...params }) });
  } catch { throw new Error("Cannot reach the server. Check your connection."); }
  const body = await res.json().catch(() => fail("The server sent an unreadable answer."));
  if (!body.ok) throw new Error(body.error);
  return body.data;
}

const isDemo = () => !(window.BDSS || {}).API_URL;

/* Tap-to-rank: order of taps decides points (first tap = 12). Immutable toggle. */
const toggleRank = (ranking, id, max) =>
  ranking.includes(id) ? ranking.filter((x) => x !== id) : ranking.length < max ? [...ranking, id] : ranking;

function sparkles(n = 40) {
  const host = document.createElement("div");
  host.className = "sparkles";
  host.innerHTML = Array.from({ length: n }, () =>
    `<i style="left:${Math.random() * 100}%;top:${Math.random() * 100}%;animation-delay:${(Math.random() * 4).toFixed(2)}s;font-size:${6 + Math.random() * 10}px"></i>`).join("");
  document.body.prepend(host);
}
