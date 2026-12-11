/* Shared contest logic. Pure functions: (db, action, params, now) -> { db, result }.
   Used verbatim by the browser demo backend (mock.js) and by the Apps Script backend (Code.gs). */
const POINTS = [12, 10, 8, 7, 6, 5, 4, 3, 2, 1];   // televote rank -> points
const STUDENT_POINTS = [5, 4, 3];                   // each student backs 3 projects
const JURY_MIN = 1, JURY_MAX = 10;                  // the jury scores every project
const PHASES = ["closed", "checkin", "voting", "reveal"];
const NO_GROUP = "none";   // audience member whose group is not presenting live

const emptyDb = () => ({
  config: { phase: "closed", day: 1, room: "", groups: [], jury: {}, pin: "" },
  students: [],
  votes: [],
});

const slotsFor = (nGroups) => POINTS.slice(0, Math.min(nGroups, POINTS.length));
const ballotSlots = (nOthers) => STUDENT_POINTS.slice(0, Math.min(nOthers, STUDENT_POINTS.length));
const norm = (s) => String(s || "").trim().replace(/\s+/g, " ");
const hashKey = (s) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
};
const fail = (msg) => { throw new Error(msg); };
const publicGroup = (g) => ({ id: g.id, name: g.name, title: g.title, members: g.members || "", flag: g.flag, day: g.day || 1 });

const hasVotedToday = (db, id) => db.votes.some((v) => v.id === id && v.day === db.config.day);

function publicState(db, p = {}) {
  const c = db.config;
  return { phase: c.phase, day: c.day, needRoom: !!c.room, groups: c.groups.map(publicGroup),
           voted: p.id ? hasVotedToday(db, p.id) : false };
}

function requireAdmin(db, p) {
  if (!db.config.pin) fail("Admin PIN not set on the server (run setAdminPin in Apps Script).");
  if (p.pin !== db.config.pin) fail("Wrong PIN.");
}

function doCheckin(db, p, now) {
  const { phase, room, groups } = db.config;
  if (phase !== "checkin" && phase !== "voting") fail("Check-in is not open right now.");
  if (room && norm(p.room).toLowerCase() !== room.toLowerCase()) fail("Wrong room code. Look at the big screen!");
  const name = norm(p.name);
  if (name.length < 2 || name.length > 60) fail("Please enter your name (2-60 characters).");
  if (p.group !== NO_GROUP && !groups.some((g) => g.id === p.group)) fail("Pick your group from the list.");
  const id = hashKey(`${name.toLowerCase()}|${p.group}`);
  const existing = db.students.find((s) => s.id === id);
  const students = existing ? db.students : [...db.students, { id, name, group: p.group, ts: now }];
  return { db: { ...db, students }, result: { id, name, group: p.group, voted: hasVotedToday(db, id) } };
}

function checkBallot(db, student, votes) {
  const others = db.config.groups.filter((g) => g.day === db.config.day && g.id !== student.group);
  const expected = ballotSlots(others.length);
  if (!Array.isArray(votes) || votes.length !== expected.length) fail("Please assign all your points.");
  const ids = votes.map((v) => v.group);
  if (new Set(ids).size !== ids.length) fail("Each project can only get points once.");
  if (!ids.every((id) => others.some((g) => g.id === id))) fail("You cannot vote for your own group!");
  const given = votes.map((v) => v.points).sort((a, b) => b - a);
  if (given.some((pt, i) => pt !== expected[i])) fail("Invalid points.");
}

function doVote(db, p, now) {
  if (db.config.phase !== "voting") fail("Voting is not open.");
  const student = db.students.find((s) => s.id === p.id);
  if (!student) fail("Check in first.");
  if (hasVotedToday(db, student.id)) fail("You have already voted.");
  checkBallot(db, student, p.votes);
  const votes = [...db.votes, { id: student.id, day: db.config.day, ts: now, votes: p.votes.map(({ group, points }) => ({ group, points })) }];
  return { db: { ...db, votes }, result: { voted: true } };
}

function doSetup(db, p) {
  if (db.votes.length) fail("Votes already exist: reset them before changing the groups.");
  const raw = Array.isArray(p.groups) ? p.groups : [];
  if (raw.length < 2 || raw.length > 60) fail("Provide between 2 and 60 groups.");
  const groups = raw.map((g, i) => ({
    id: `g${i + 1}`, day: g.day === 2 ? 2 : 1, name: norm(g.name).slice(0, 60), title: norm(g.title).slice(0, 160), members: norm(g.members).slice(0, 200), flag: g.flag || "🏳️",
  }));
  if (groups.some((g) => !g.name)) fail("Every group needs a name.");
  const config = { ...db.config, groups, room: norm(p.room), jury: {} };
  return { db: { ...db, config, students: [] }, result: { groups: groups.map(publicGroup) } };
}

function doJury(db, p) {
  const day = p.day === 2 ? 2 : 1;
  const ids = db.config.groups.filter((g) => g.day === day).map((g) => g.id);
  const s = p.scores || {};
  const valid = ids.every((id) => Number.isInteger(s[id]) && s[id] >= JURY_MIN && s[id] <= JURY_MAX);
  if (!valid) fail(`The jury must give every project a score from ${JURY_MIN} to ${JURY_MAX}.`);
  const jury = { ...(Array.isArray(db.config.jury) ? {} : db.config.jury), ...Object.fromEntries(ids.map((id) => [id, s[id]])) };
  return { db: { ...db, config: { ...db.config, jury } }, result: { jury } };
}

function doResults(db) {
  const tele = {}, received = {};
  db.votes.forEach((v) => v.votes.forEach(({ group, points }) => {
    tele[group] = (tele[group] || 0) + points;
    received[group] = (received[group] || 0) + 1;
  }));
  const groups = db.config.groups.map((g) => ({
    ...publicGroup(g),
    checkins: db.students.filter((s) => s.group === g.id).length,
    tele: tele[g.id] || 0,
    votesReceived: received[g.id] || 0,
  }));
  const jury = Array.isArray(db.config.jury) ? {} : db.config.jury;
  const votersByDay = { 1: 0, 2: 0, ...Object.fromEntries([1, 2].map((d) => [d, db.votes.filter((v) => v.day === d).length])) };
  return { phase: db.config.phase, day: db.config.day, room: db.config.room, groups, jury,
           students: db.students.length, voters: db.votes.length, votersByDay };
}

function doReset(db, p) {
  const keepStudents = p.what === "votes";
  return { db: { ...db, votes: [], students: keepStudents ? db.students : [] }, result: { reset: p.what } };
}

function handle(db, action, p, now) {
  switch (action) {
    case "state": return { db, result: publicState(db, p) };
    case "checkin": return doCheckin(db, p, now);
    case "vote": return doVote(db, p, now);
  }
  requireAdmin(db, p);
  switch (action) {
    case "a_login": return { db, result: doResults(db) };
    case "a_results": return { db, result: doResults(db) };
    case "a_setup": return doSetup(db, p);
    case "a_jury": return doJury(db, p);
    case "a_reset": return doReset(db, p);
    case "a_day":
      if (p.day !== 1 && p.day !== 2) fail("Day must be 1 or 2.");
      return { db: { ...db, config: { ...db.config, day: p.day } }, result: { day: p.day } };
    case "a_phase":
      if (!PHASES.includes(p.phase)) fail("Unknown phase.");
      return { db: { ...db, config: { ...db.config, phase: p.phase } }, result: { phase: p.phase } };
  }
  return fail("Unknown action.");
}

function run(db, action, p, now) {
  try {
    const out = handle(db, action, p || {}, now);
    return { db: out.db, response: { ok: true, data: out.result } };
  } catch (e) {
    return { db, response: { ok: false, error: e.message } };
  }
}
