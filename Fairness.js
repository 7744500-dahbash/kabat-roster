/**
 * מנוע ההוגנות - קוד ייחוס. JavaScript רגיל, בלי קריאות ל-Google. משתמש בפונקציות מ-Engine.gs.
 * המאזנים עצמם נצברים ב-closeMonth ומשפיעים על השיבוץ בתוך runEngine. כאן: מדידה והסבר.
 *
 *   fairnessReport(input, assign)   טבלת הוגנות לכל אדם, חריגים, ומדד לכל תחום
 *   explainWishes(input, assign)    כל העדפה: התקבלה או לא, ולמה
 */
const FAIR_FIELDS = [
  { key: 'T', name: 'תורנויות', group: 'duty', limit: 2 },
  { key: 'F', name: 'תורנויות שישי', group: 'duty', limit: 2 },
  { key: 'K', name: 'כוננויות', group: 'onCall', limit: 2 },
  { key: 'N', name: 'לילות', group: 'onCall', limit: 2 },
  { key: 'W', name: 'כוננות סוף שבוע', group: 'onCall', limit: 2 },
  { key: 'P', name: 'העדפות שהתקבלו', group: 'duty', limit: 2 }
];

// מאזן חיובי = עשה יותר מהצפוי. בהעדפות: חיובי = קיבל יותר מהממוצע
function fairnessReport(input, assign) {
  const c = prepare_(input), after = closeMonth(input, assign), month = summary_(c, assign), flags = [];
  const rows = month.map(function (m, i) {
    const p = c.P[i], before = c.bal[i], a = after[p.id];
    const row = {
      personId: p.id, name: p.name, T: m.T, F: m.fri, K: m.K, N: m.N, W: m.W, hours: m.hours,
      wishes: m.wishes, wishesMet: m.wishesMet, balance: a, trend: {}
    };
    FAIR_FIELDS.forEach(function (f) {
      if (!p[f.group] || (f.key === 'F' && likesFriday_(p))) return;
      // מתקרב לאיזון, יציב או מתרחק
      const d = Math.abs(a[f.key]) - Math.abs(before[f.key]);
      row.trend[f.key] = d < -0.25 ? 'מתקרב' : d > 0.25 ? 'מתרחק' : 'יציב';
      if (Math.abs(a[f.key]) > f.limit) {
        flags.push({
          personId: p.id, field: f.key, value: Math.round(a[f.key] * 10) / 10,
          text: p.name + ': ' + f.name + ' ' + (a[f.key] > 0 ? 'מעל' : 'מתחת') + ' לממוצע ב-' + Math.abs(a[f.key]).toFixed(1) + ' (' + row.trend[f.key] + ')'
        });
      }
    });
    return row;
  });
  // מדד לכל תחום: הפער בין הגבוה לנמוך
  const gaps = {};
  FAIR_FIELDS.forEach(function (f) {
    const v = rows.filter(function (r, i) { return c.P[i][f.group] && !(f.key === 'F' && likesFriday_(c.P[i])); }).map(function (r) { return r.balance[f.key]; });
    gaps[f.key] = v.length ? Math.round((Math.max.apply(null, v) - Math.min.apply(null, v)) * 10) / 10 : 0;
  });
  flags.sort(function (a, b) { return Math.abs(b.value) - Math.abs(a.value); });
  return { rows: rows, flags: flags, gaps: gaps };
}

function explainWishes(input, assign) {
  const c = prepare_(input), L = lists_(c, assign), out = [];
  const seen = {};
  (input.wishes || []).forEach(function (w) {
    const i = c.P.map(function (p) { return p.id; }).indexOf(w.personId);
    if (i < 0) return;
    const p = c.P[i], days = {};
    c.S.forEach(function (s, j) {
      const day = w.date ? w.date === s.date : w.weekday === s.weekday;
      if (day && (!w.scope || w.scope === 'DAY' || w.scope === s.code)) (days[s.date] = days[s.date] || []).push(j);
    });
    Object.keys(days).forEach(function (date) {
      const key = p.id + '|' + date + '|' + (w.scope || 'DAY');
      if (seen[key]) return; seen[key] = true;
      const mine = days[date].filter(function (j) { return assign[c.S[j].id] === p.id; });
      const add = function (met, why) { out.push({ personId: p.id, name: p.name, date: date, scope: w.scope || 'DAY', met: met, why: why }); };
      if (mine.length) return add(true, c.S[mine[0]].label);
      const fit = days[date].filter(function (j) { return c.able(i, c.S[j]); });
      if (!fit.length) return add(false, 'אין באותו יום משמרת שמתאימה לתפקיד');
      const open = fit.filter(function (j) { return !(i in c.hard[j]); });
      if (!open.length) return add(false, 'סומן גם "אי אפשר" לאותו זמן');
      const rivals = open.map(function (j) { return c.who(assign[c.S[j].id] || p.id); }).filter(function (o) { return o !== i; });
      const wished = open.map(function (j) {
        const o = assign[c.S[j].id] ? c.who(assign[c.S[j].id]) : i;
        return o !== i && c.wishOf[o][j] ? c.P[o].name : '';
      }).filter(String);
      if (wished.length) return add(false, 'גם ' + wished[0] + ' ביקש את המשמרת');
      const clash = open.every(function (j) {
        return c.prev[i].concat(L[i].map(function (x) { return c.S[x]; })).some(function (o) {
          const t = o.start <= c.S[j].start ? pairIssue_(o, c.S[j]) : pairIssue_(c.S[j], o);
          return t && t !== 'CLOSE';
        });
      });
      if (clash) return add(false, 'מתנגש עם משמרת אחרת או עם כלל המנוחה');
      const full = open.every(function (j) {
        const kind = c.S[j].kind, n = L[i].filter(function (x) { return c.S[x].kind === kind; }).length;
        return n >= ((kind === 'K' ? c.qK[i] : c.qT[i]) || 0);
      });
      if (full) return add(false, 'המכסה החודשית מולאה במשמרות אחרות');
      add(false, rivals.length ? 'נדחה לטובת איזון העומס' : 'המשמרת לא אוישה');
    });
  });
  return out;
}

// רק להרצה מחוץ ל-Apps Script
if (typeof module !== 'undefined') {
  module.exports = { fairnessReport: fairnessReport, explainWishes: explainWishes };
}
