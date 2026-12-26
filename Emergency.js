/**
 * מנוע תורנות חירום - קוד ייחוס. JavaScript רגיל, בלי קריאות ל-Google.
 * פועל במקביל ללוח הרגיל ואינו משנה אותו. משתמש בפונקציות עזר מ-Engine.gs, ולכן שני הקבצים באותו פרויקט.
 *
 *   emergencyShifts({ eventId, date:'2027-01-12', time:'10:30', days:2 })   רשימת המשמרות
 *   emergencyReport(input)     דוח: משובצים, להכרעה, רזרבה, נדחים, חוסרים והצעות
 *   אין "כל הקודם זוכה": בלי תחרות נקבע אוטומטית, ובתחרות המזכירה מכריעה
 *   emergencyCheck(input, personId, shiftId)   האם מותר לשבץ אדם, ולמה לא
 *
 * input:
 *   shifts:  מה ש-emergencyShifts החזירה
 *   need:    { shiftId: כמה נדרשים }  או מספר אחד לכל המשמרות
 *   people:  [{ id, name }]           // מי שיכול להשתבץ. לא כולל סטטוס "חפיפה" ו"לא פעיל"
 *   regular: [{ personId, date, code, place }]   // הלוח הרגיל שפורסם, כולל יום לפני ויום אחרי
 *   blocks:  כמו ב-Engine.gs
 *   signups: [{ personId, shiftId, level:'want' או 'can' }]   // רוצה / יכול. בלי level = יכול
 *   fixed:   [{ personId, shiftId }]  // מי שהמזכירה קבעה
 *   counts:  { personId: משמרות חירום שביצע עד היום }
 */
const EMERGENCY_BOUNDS = [7, 15, 23];   // שעות ההחלפה
const EMERGENCY_MAX_RUN = 16;           // מעל זה המערכת לא משבצת מעצמה. המזכירה רשאית
const EMERGENCY_MIN_FIRST = 2;          // קטע ראשון קצר משעתיים מצטרף למשמרת הבאה

function emergencyShifts(e) {
  const t = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(e.time || '');
  if (!t) throw new Error('שעת הפעלה חייבת להיות בפורמט HH:MM');
  if (!(e.days >= 1)) throw new Error('מספר הימים חייב להיות 1 לפחות');
  const start = dayNumber_(e.date) * 24 + Number(t[1]) + Number(t[2]) / 60, end = start + 24 * e.days;
  const cuts = [];
  for (let d = Math.floor(start / 24) - 1; d * 24 <= end + 24; d++) {
    EMERGENCY_BOUNDS.forEach(function (h) { cuts.push(d * 24 + h); });
  }
  const next = cuts.filter(function (x) { return x > start; });
  if (next[0] - start < EMERGENCY_MIN_FIRST) next.shift();
  const out = [];
  let from = start;
  for (let x = 0; from < end; x++) {
    out.push(emergencyShift_(e.eventId, from, next[x])); from = next[x];
  }
  return out;
}
function emergencyClock_(h) {
  const m = Math.round((h % 24) * 60), z = function (n) { return (n < 10 ? '0' : '') + n; };
  return z(Math.floor(m / 60)) + ':' + z(m % 60);
}
function emergencyShift_(eventId, start, end) {
  const date = dateText_(Math.floor(start / 24));
  return {
    id: 'E|' + eventId + '|' + date + '|' + emergencyClock_(start), date: date, start: start, end: end, code: 'EMG',
    weekday: weekday_(Math.floor(start / 24)), label: 'תורנות חירום ' + emergencyClock_(start) + '-' + emergencyClock_(end)
  };
}

// blocked = אסור. warn = מותר, אבל כדאי לשים לב
function emergencyTest_(input, personId, s, mine) {
  const blocked = [], warn = [];
  const look = function (o, name) {
    if (o.start < s.end && s.start < o.end) blocked.push(name + ' באותן שעות');
    else if (o.end === s.start || s.end === o.start) warn.push('רצוף ל' + name);
  };
  (input.regular || []).forEach(function (x) {
    if (x.personId === personId) { const o = makeShift_(x.date, x.code, x.place || 1); look(o, o.label); }
  });
  mine.forEach(function (o) { if (o.id !== s.id) look(o, o.label); });
  return { blocked: blocked, warn: warn };
}
// כמה שעות ברצף יהיו לאדם במשמרת s, כולל הלוח הרגיל
function emergencyRun_(input, personId, s, mine) {
  const all = (input.regular || []).filter(function (x) { return x.personId === personId; })
    .map(function (x) { return makeShift_(x.date, x.code, x.place || 1); }).concat(mine);
  let from = s.start, to = s.end;
  for (let x = 0; x <= all.length; x++) {
    all.forEach(function (o) { if (o.end === from) from = o.start; if (o.start === to) to = o.end; });
  }
  return to - from;
}
function emergencyAway_(input, personId, s) {
  const b = (input.blocks || []).filter(function (x) { return x.personId === personId && blockHits_(x, s); });
  const hard = b.filter(function (x) { return x.level !== 'soft'; })[0];
  return hard ? (hard.reason || 'ללא סיבה') : '';
}
function emergencyCheck(input, personId, shiftId) {
  const s = input.shifts.filter(function (x) { return x.id === shiftId; })[0];
  if (!s) throw new Error('משמרת חירום לא קיימת: ' + shiftId);
  const mine = input.shifts.filter(function (x) {
    return (input.fixed || []).some(function (f) { return f.personId === personId && f.shiftId === x.id; });
  });
  return emergencyTest_(input, personId, s, mine);
}

function emergencyReport(input) {
  const P = input.people, known = {}, mine = {}, load = {}, rows = {};
  P.forEach(function (p) { known[p.id] = p.name; mine[p.id] = []; load[p.id] = (input.counts || {})[p.id] || 0; });
  const need = function (s) { return typeof input.need === 'number' ? input.need : (input.need || {})[s.id] || 0; };
  const put = function (id, s, how) { rows[s.id].assigned.push({ personId: id, name: known[id], how: how }); mine[id].push(s); load[id]++; };
  const want = {};
  input.shifts.forEach(function (s) {
    rows[s.id] = { shiftId: s.id, date: s.date, label: s.label, need: need(s), assigned: [], decide: 0, candidates: [], reserve: [], rejected: [] };
    const seen = {};
    want[s.id] = (input.signups || []).filter(function (x) {
      const ok = x.shiftId === s.id && known[x.personId] && !seen[x.personId]; if (ok) seen[x.personId] = true; return ok;
    });
  });
  // קודם מה שהמזכירה קבעה
  input.shifts.forEach(function (s) {
    (input.fixed || []).filter(function (f) { return f.shiftId === s.id; }).forEach(function (f) {
      if (!known[f.personId]) {
        rows[s.id].rejected.push({ personId: f.personId, name: f.personId, why: ['הסטטוס שלו אינו מאפשר חירום'] }); return;
      }
      const t = emergencyTest_(input, f.personId, s, mine[f.personId]);
      if (t.blocked.length) rows[s.id].rejected.push({ personId: f.personId, name: known[f.personId], why: t.blocked });
      else if (!rows[s.id].assigned.some(function (a) { return a.personId === f.personId; })) put(f.personId, s, 'קבעה המזכירה');
    });
  });
  // אחר כך הנרשמים, לפי סדר הזמן
  input.shifts.forEach(function (s) {
    const row = rows[s.id], ok = [];
    want[s.id].forEach(function (x) {
      const id = x.personId;
      if (row.assigned.some(function (a) { return a.personId === id; })) return;
      const t = emergencyTest_(input, id, s, mine[id]);
      if (t.blocked.length) { row.rejected.push({ personId: id, name: known[id], why: t.blocked }); return; }
      const c = { personId: id, name: known[id], level: x.level === 'want' ? 'want' : 'can', load: load[id], warn: t.warn };
      const long = emergencyRun_(input, id, s, mine[id]) > EMERGENCY_MAX_RUN, away = emergencyAway_(input, id, s);
      if (long) c.warn.push('מעל ' + EMERGENCY_MAX_RUN + ' שעות ברצף, רק בהחלטת המזכירה');
      if (away) c.warn.push('נרשם, אבל סימן "אי אפשר" (' + away + '). רק בהחלטת המזכירה');
      if (long || away) row.reserve.push(c); else ok.push(c);
    });
    // סדר ההמלצה: בלי משמרת צמודה, ואז מי שעשה פחות חירום
    ok.sort(function (a, b) { return a.warn.length - b.warn.length || a.load - b.load; });
    let open = Math.max(0, row.need - row.assigned.length);
    [ok.filter(function (c) { return c.level === 'want'; }), ok.filter(function (c) { return c.level === 'can'; })].forEach(function (group) {
      if (!open) group.forEach(function (c) { row.reserve.push(c); });
      else if (group.length <= open) {                       // יש מקום לכולם: נקבע אוטומטית
        group.forEach(function (c) { put(c.personId, s, c.level === 'want' ? 'רצה, בלי תחרות' : 'יכול, בלי תחרות'); });
        open -= group.length;
      } else { row.decide = open; row.candidates = group; open = 0; }   // תחרות: המזכירה מכריעה
    });
  });
  // חוסרים והצעות: פנויים שלא נרשמו, בלי מי שסימן "אי אפשר"
  return input.shifts.map(function (s) {
    const row = rows[s.id];
    row.missing = Math.max(0, row.need - row.assigned.length - row.decide);
    row.status = row.decide ? 'להכרעת המזכירה' : row.missing ? 'חסר' : 'מלא';
    row.warnings = row.assigned.length > row.need && row.need > 0 ? ['שובצו ' + row.assigned.length + ' במקום ' + row.need + ' (תגבור)'] : [];
    row.assigned.forEach(function (a) {
      emergencyTest_(input, a.personId, s, mine[a.personId]).warn.forEach(function (w) { row.warnings.push(a.name + ': ' + w); });
      const away = emergencyAway_(input, a.personId, s);
      if (away) row.warnings.push(a.name + ': סימן "אי אפשר" (' + away + ')');
      if (emergencyRun_(input, a.personId, s, mine[a.personId]) > EMERGENCY_MAX_RUN) row.warnings.push(a.name + ': מעל ' + EMERGENCY_MAX_RUN + ' שעות ברצף');
    });
    row.suggest = !row.missing ? [] : P.filter(function (p) {
      return !row.assigned.some(function (a) { return a.personId === p.id; }) && !emergencyAway_(input, p.id, s);
    }).map(function (p) {
      const t = emergencyTest_(input, p.id, s, mine[p.id]);
      return { personId: p.id, name: p.name, blocked: t.blocked.length > 0, warn: t.warn, load: load[p.id] };
    }).filter(function (x) { return !x.blocked; }).sort(function (a, b) { return a.warn.length - b.warn.length || a.load - b.load; })
      .map(function (x) { return { personId: x.personId, name: x.name, warn: x.warn, load: x.load }; });
    return row;
  });
}

// רק להרצה מחוץ ל-Apps Script
if (typeof module !== 'undefined') {
  module.exports = { emergencyShifts: emergencyShifts, emergencyReport: emergencyReport, emergencyCheck: emergencyCheck };
}
