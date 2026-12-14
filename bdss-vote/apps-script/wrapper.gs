/* ===== Apps Script glue =====
   Durable store: Script Properties (config) + Sheet tabs (students, votes), append-only.
   Hot copy: the whole db as JSON in CacheService, so requests never re-read the Sheet.
   Reads (state, results) take no lock; writes hold the lock only for a cache read + one append. */
const SHEET_STUDENTS = "students";
const SHEET_VOTES = "votes";
const CACHE_KEY = "db_v2";
const CACHE_TTL = 21600;            // 6 h, the CacheService maximum
const READ_ONLY = ["state", "a_login", "a_results"];

function setAdminPin() {
  // 1) Edit the PIN below, 2) run this function once, 3) delete the PIN from the code again.
  PropertiesService.getScriptProperties().setProperty("pin", "CHANGE-ME");
}

/* Run once from the editor after pasting a new version (or after editing the Sheet by hand). */
function clearCache() { CacheService.getScriptCache().remove(CACHE_KEY); }

function sheet_(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(name) || ss.insertSheet(name);
}

function readSheets_() {
  const raw = PropertiesService.getScriptProperties().getProperty("config");
  const config = { ...emptyDb().config, ...(raw ? JSON.parse(raw) : {}) };
  const rows = (name) => {
    const sh = sheet_(name);
    if (sh.getLastRow() === 0) return [];
    return sh.getRange(1, 1, sh.getLastRow(), 4).getValues().filter((r) => r[0] !== "");
  };
  const students = rows(SHEET_STUDENTS).map(([id, name, group, ts]) => ({ id: String(id), name, group, ts }));
  const votes = rows(SHEET_VOTES).map(([id, day, ts, json]) => ({ id: String(id), day: Number(day), ts, votes: JSON.parse(json) }));
  return { config: { ...config, pin: "" }, students, votes };
}

function loadDb_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get(CACHE_KEY);
  const db = hit ? JSON.parse(hit) : readSheets_();
  if (!hit) cache.put(CACHE_KEY, JSON.stringify(db), CACHE_TTL);
  return db;
}

function withPin_(db) {
  const pin = PropertiesService.getScriptProperties().getProperty("pin") || "";
  return { ...db, config: { ...db.config, pin } };
}

function saveDb_(prev, next) {
  const { pin, ...config } = next.config;
  const stored = { ...next, config: { ...config, pin: "" } };
  if (JSON.stringify(prev.config) !== JSON.stringify(stored.config)) {
    PropertiesService.getScriptProperties().setProperty("config", JSON.stringify(config));
  }
  const rewrite = (name, rows) => {
    const sh = sheet_(name); sh.clear();
    if (rows.length) sh.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
  };
  const grew = (a, b) => b.length > a.length && a.every((x, i) => x === b[i]);
  const append = (name, a, b, toRow) => {
    if (a === b) return;
    if (grew(a, b)) {
      const rows = b.slice(a.length).map(toRow);
      sheet_(name).getRange(sheet_(name).getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
    } else rewrite(name, b.map(toRow));
  };
  append(SHEET_STUDENTS, prev.students, next.students, (s) => [s.id, s.name, s.group, s.ts]);
  append(SHEET_VOTES, prev.votes, next.votes, (v) => [v.id, v.day, v.ts, JSON.stringify(v.votes)]);
  CacheService.getScriptCache().put(CACHE_KEY, JSON.stringify(stored), CACHE_TTL);
}

function respond_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); }
  catch (err) { return respond_({ ok: false, error: "Bad request." }); }
  const needsPin = String(req.action || "").startsWith("a_");
  if (READ_ONLY.includes(req.action)) {
    try {
      const db = loadDb_();
      return respond_(run(needsPin ? withPin_(db) : db, req.action, req, Date.now()).response);
    } catch (err) { console.error(err); return respond_({ ok: false, error: "Server busy, please retry." }); }
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return respond_({ ok: false, error: "Server busy, please tap again." });
  try {
    const prev = loadDb_();
    const out = run(needsPin ? withPin_(prev) : prev, req.action, req, Date.now());
    if (out.response.ok && out.db.config !== undefined) {
      const changed = out.db.students !== prev.students || out.db.votes !== prev.votes ||
        JSON.stringify({ ...out.db.config, pin: "" }) !== JSON.stringify(prev.config);
      if (changed) saveDb_(prev, out.db);
    }
    return respond_(out.response);
  } catch (err) {
    console.error(err);
    return respond_({ ok: false, error: "Server error, please retry." });
  } finally {
    lock.releaseLock();
  }
}

function doGet() { return respond_({ ok: true, data: "BDSS contest backend is alive" }); }
