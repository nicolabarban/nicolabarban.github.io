/* ===== Apps Script glue: storage in Script Properties (config) + Sheet tabs (students, votes) ===== */
const SHEET_STUDENTS = "students";
const SHEET_VOTES = "votes";

function setAdminPin() {
  // 1) Edit the PIN below, 2) run this function once, 3) delete the PIN from the code again.
  PropertiesService.getScriptProperties().setProperty("pin", "CHANGE-ME");
}

function sheet_(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(name) || ss.insertSheet(name);
}

function loadDb_() {
  const raw = PropertiesService.getScriptProperties().getProperty("config");
  const config = { ...emptyDb().config, ...(raw ? JSON.parse(raw) : {}),
                   pin: PropertiesService.getScriptProperties().getProperty("pin") || "" };
  const rows = (name) => { const v = sheet_(name).getDataRange().getValues(); return v[0] && v[0][0] === "" && v.length === 1 ? [] : v; };
  const students = rows(SHEET_STUDENTS).map(([id, name, group, ts]) => ({ id, name, group, ts }));
  const votes = rows(SHEET_VOTES).map(([id, day, ts, json]) => ({ id, day: Number(day), ts, votes: JSON.parse(json) }));
  return { config, students, votes };
}

function saveDb_(prev, next) {
  const { pin, ...config } = next.config;
  PropertiesService.getScriptProperties().setProperty("config", JSON.stringify(config));
  const rewrite = (name, rows) => {
    const sh = sheet_(name); sh.clear();
    if (rows.length) sh.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
  };
  const grew = (a, b) => b.length > a.length && a.every((x, i) => x === b[i]);
  const append = (name, a, b, toRow) => {
    if (grew(a, b)) { const rows = b.slice(a.length).map(toRow); sheet_(name).getRange(sheet_(name).getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows); }
    else if (a !== b) rewrite(name, b.map(toRow));
  };
  append(SHEET_STUDENTS, prev.students, next.students, (s) => [s.id, s.name, s.group, s.ts]);
  append(SHEET_VOTES, prev.votes, next.votes, (v) => [v.id, v.day, v.ts, JSON.stringify(v.votes)]);
}

function respond_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

const READ_ONLY = ["state", "a_login", "a_results"];

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); }
  catch (err) { return respond_({ ok: false, error: "Bad request." }); }
  // Reads never change the db: serve them without the lock so polling cannot starve votes.
  if (READ_ONLY.includes(req.action)) {
    try { return respond_(run(loadDb_(), req.action, req, Date.now()).response); }
    catch (err) { console.error(err); return respond_({ ok: false, error: "Server busy, please retry." }); }
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return respond_({ ok: false, error: "Server busy, please tap again." });
  try {
    const prev = loadDb_();
    const out = run(prev, req.action, req, Date.now());
    if (out.db !== prev) saveDb_(prev, out.db);
    return respond_(out.response);
  } catch (err) {
    console.error(err);
    return respond_({ ok: false, error: "Server error, please retry." });
  } finally {
    lock.releaseLock();
  }
}

function doGet() { return respond_({ ok: true, data: "BDSS contest backend is alive" }); }
