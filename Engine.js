/**
 * מנוע שיבוץ תורנויות וכוננויות - קוד ייחוס.
 * JavaScript רגיל, בלי שום קריאה לשירותי Google. מקבל אובייקט, מחזיר אובייקט.
 *
 * פונקציות לשימוש חיצוני:
 *   runEngine(input)                     מפיק לוח מלא
 *   checkSchedule(input, assign, trainees)  trainees לא חובה: { shiftId: traineeId }. בודק לוח קיים או מתוקן ידנית ומחזיר אזהרות
 *   suggestReplacements(input, assign, shiftId)  3 מחליפים מוצעים למשמרת
 *   openingBalances(rows)                מאזן פתיחה מטבלת 2026 (פעם אחת בלבד)
 *   closeMonth(input, assign)            מאזן מעודכן אחרי חודש, לפי מי שביצע
 *   traineePlan(done, settings)          תכנית חפיפה לחודש הבא לפי מה שכבר בוצע
 *
 * קלט (input):
 *   year, month
 *   people: [{ id, name, duty, onCall,          // כשירויות: true/false
 *              presence,                        // 0 עד 1, ברירת מחדל 1. רק המזכירה משנה
 *              balance: {T, F, K, N, W, P},     // ביצוע פחות צפוי: תורנויות, תורנות שישי, כוננויות, לילות, כוננות ו'-ש', העדפות שהתקבלו
 *              prefs: [{kind:'T', weekday:3}],  // העדפה קבועה. 0=ראשון ... 6=שבת
 *              canMentor }]                     // false = לא חונך
 *   blocks: [{ personId, date:'2027-01-08' או weekday:0-6, scope:'DAY' או קוד משמרת,
 *              level:'hard' או 'soft', reason }]
 *   wishes: [{ personId, date או weekday, scope:'DAY' או קוד משמרת }]   // העדפות החודש: "מעדיף לעבוד"
 *   prev:   [{ personId, date, code }]          // יומיים אחרונים של החודש הקודם
 *   locked: { shiftId: personId }               // תאים שהמזכירה קבעה
 *   trainees: [{ id, plan:{T15:2} או {K07:1,K15:2,K23:2}, fromDate, locked:{shiftId:true} }]
 *              // כמה חופפים שצריך. חופף יכול להופיע גם ב-people (תורן עצמאי שחופף בכוננות)
 *   specialDays: { '2027-04-22': [רשימת משמרות כמו ב-DAY_TYPES] }              // ריק כרגע
 *   weights: { }                                // לא חובה, דורס את WEIGHTS
 *
 * assign הוא אובייקט { shiftId: personId או '' }.
 * מזהה משמרת קבוע: תאריך|קוד|מקום, למשל 2027-01-08|T07|2
 */

// סוגי משמרות. שעת סיום מעל 24 = למחרת
const SHIFT_CODES = {
  T15: { kind: 'T', start: 15, end: 19, label: 'תורן 15:00-19:00' },
  T07: { kind: 'T', start: 7, end: 14, label: 'תורן שישי 07:00-14:00' },
  K07: { kind: 'K', start: 7, end: 15, label: 'כונן בוקר 07:00-15:00' },
  K15: { kind: 'K', start: 15, end: 23, label: 'כונן צהריים 15:00-23:00' },
  K23: { kind: 'K', start: 23, end: 31, label: 'כונן לילה 23:00-07:00' }
};

// אילו משמרות יש בכל יום בשבוע. שני T07 בשישי = מרחב דרום ומרחב צפון
const DAY_TYPES = {
  0: ['T15', 'K15', 'K23'], 1: ['T15', 'K15', 'K23'], 2: ['T15', 'K15', 'K23'],
  3: ['T15', 'K15', 'K23'], 4: ['T15', 'K15', 'K23'],
  5: ['T07', 'T07', 'K15', 'K23'],
  6: ['K07', 'K15', 'K23']
};

const WEIGHTS = {
  EMPTY: 1000000,      // משמרת ריקה
  OVERLAP: 2000000,    // חפיפת שעות: תמיד גרוע ממשמרת ריקה, ולכן לא נבחר
  QUOTA: 3000,         // סטייה ממכסה, בריבוע
  NIGHT_TO_FRI: 600,   // לילה ואז תורנות שישי 07:00
  LONG_16: 500,        // שתי כוננויות רצופות
  NIGHT_TO_15: 300,    // לילה ואז תורנות 15:00 באותו יום
  SOFT: 100,           // "עדיף שלא"
  CLOSE: 60,           // שתי כוננויות בהפרש של עד 24 שעות
  FRI_TWICE: 60,       // תורנות שישי שנייה באותו חודש
  BALANCE: 40,         // איזון לילות ואיזון ו'-ש', בריבוע
  FRIDAY: 40,          // איזון תורנויות שישי, בריבוע
  PREF: 30,            // בונוס להעדפה קבועה מהעבר (עמודת "העדפה קבועה")
  WISH: 150,           // בונוס להעדפה הראשונה שהתקבלה החודש
  WISH_STEP: 20,       // כל העדפה נוספת לאותו אדם שווה פחות, כדי שההעדפות יתחלקו בין כולם
  WISH_MIN: 60,
  WISH_BALANCE: 40     // קדימות למי שקיבל פחות העדפות בחודשים קודמים
};
const STEPS = 60000;            // צעדי שיפור בכל התחלה. מספר קבוע, לא שעון
const STARTS = 3;               // מספר התחלות; נבחרת הטובה
const MAX_FIX_PER_MONTH = 1;    // תיקון של עד משמרת אחת בחודש מהמאזן המצטבר

// ---------- תאריכים: שעות "על הקיר", בלי תלות בשעון קיץ ----------
function dayNumber_(date) {
  const p = date.split('-').map(Number);
  return Math.round(Date.UTC(p[0], p[1] - 1, p[2]) / 86400000);
}
function dateText_(num) { return new Date(num * 86400000).toISOString().slice(0, 10); }
function weekday_(num) { return new Date(num * 86400000).getUTCDay(); }
function shortDate_(date) { return Number(date.slice(8)) + '.' + Number(date.slice(5, 7)); }

function makeShift_(date, code, place) {
  const n = dayNumber_(date), c = SHIFT_CODES[code], w = weekday_(n);
  return {
    id: date + '|' + code + '|' + place, date: date, weekday: w, code: code, place: place,
    kind: c.kind, label: c.label, start: n * 24 + c.start, end: n * 24 + c.end,
    night: code === 'K23', weekend: c.kind === 'K' && w >= 5
  };
}

function buildShifts(input) {
  const first = Math.round(Date.UTC(input.year, input.month - 1, 1) / 86400000);
  const last = Math.round(Date.UTC(input.year, input.month, 0) / 86400000);
  const out = [];
  for (let n = first; n <= last; n++) {
    const date = dateText_(n), seen = {};
    const codes = (input.specialDays && input.specialDays[date]) || DAY_TYPES[weekday_(n)];
    codes.forEach(function (code) {
      seen[code] = (seen[code] || 0) + 1;
      out.push(makeShift_(date, code, seen[code]));
    });
  }
  return out;
}

// ---------- אילוצים ----------
// "יום שלם" תופס כל משמרת שנוגעת ביום, כולל הלילה שהתחיל אמש
function blockHits_(b, s) {
  if (b.scope && b.scope !== 'DAY') {
    return b.scope === s.code && (b.date ? b.date === s.date : b.weekday === s.weekday);
  }
  const from = Math.floor(s.start / 24), to = Math.floor((s.end - 1) / 24);
  for (let n = from; n <= to; n++) {
    if (b.date ? dayNumber_(b.date) === n : b.weekday === weekday_(n)) return true;
  }
  return false;
}

// ---------- מכסות ----------
// לכל אחד החלק היחסי שלו מעוגל למטה; את השארית מקבלים לפי סדר העדיפות compare
function quotas_(total, members, presence, compare) {
  const sum = members.reduce(function (a, i) { return a + presence[i]; }, 0), q = {}, frac = [];
  let left = total;
  members.forEach(function (i) {
    const share = sum ? total * presence[i] / sum : 0;
    q[i] = Math.floor(share + 1e-9); left -= q[i];
    if (share - q[i] > 1e-9) frac.push(i);
  });
  frac.sort(compare).slice(0, left).forEach(function (i) { q[i]++; });
  return q;
}

// ---------- הכנה משותפת לכל הפונקציות ----------
function prepare_(input) {
  const P = input.people, S = buildShifts(input), index = {}, sIndex = {};
  P.forEach(function (p, i) { index[p.id] = i; });
  S.forEach(function (s, j) { sIndex[s.id] = j; });
  const who = function (id) {
    if (!(id in index)) throw new Error('מזהה קב"ט לא מוכר: ' + id);
    return index[id];
  };
  const presence = P.map(function (p) { return p.presence === undefined ? 1 : p.presence; });
  const bal = P.map(function (p) { return Object.assign({ T: 0, F: 0, K: 0, N: 0, W: 0, P: 0 }, p.balance); });

  const hard = S.map(function () { return {}; }), soft = S.map(function () { return {}; });
  (input.blocks || []).forEach(function (b) {
    // חופף שאינו משובץ בעצמו: האילוצים שלו מטופלים בשלב החפיפה
    if (!(b.personId in index) && (input.trainees || []).some(function (t) { return t.id === b.personId; })) return;
    const i = who(b.personId);
    S.forEach(function (s, j) {
      if (blockHits_(b, s)) (b.level === 'soft' ? soft : hard)[j][i] = b.reason || 'ללא סיבה';
    });
  });

  const able = function (i, s) { return s.kind === 'T' ? P[i].duty : P[i].onCall; };
  const all = P.map(function (_, i) { return i; });
  // העדפות: כל העדפה מתפרקת לימים. wishOf[i][j] = אילו העדפות של אדם i מתמלאות במשמרת j
  const wishOf = P.map(function () { return {}; }), wishKeys = P.map(function () { return []; });
  (input.wishes || []).forEach(function (w) {
    if (!(w.personId in index)) return;
    const i = index[w.personId];
    S.forEach(function (s, j) {
      const day = w.date ? w.date === s.date : w.weekday === s.weekday;
      if (!day || (w.scope && w.scope !== 'DAY' && w.scope !== s.code) || !able(i, s) || i in hard[j]) return;
      const key = s.date + '|' + (w.scope || 'DAY');
      let k = wishKeys[i].indexOf(key);
      if (k < 0) k = wishKeys[i].push(key) - 1;
      const list = wishOf[i][j] = wishOf[i][j] || [];
      if (list.indexOf(k) < 0) list.push(k);
    });
  });
  const cands = S.map(function (s, j) {
    return all.filter(function (i) { return able(i, s) && presence[i] > 0 && !(i in hard[j]); });
  });

  const onCall = all.filter(function (i) { return P[i].onCall; });
  const duty = all.filter(function (i) { return P[i].duty; });
  const count = function (f) { return S.filter(f).length; };
  const nK = count(function (s) { return s.kind === 'K'; });
  const r = Math.round;
  // כוננות נוספת: מאזן כוננות נמוך, אחריו לילות+ו'-ש', אחריו סדר הסגל
  const qK = quotas_(nK, onCall, presence, function (a, b) {
    return r(bal[a].K) - r(bal[b].K) || (bal[a].N + bal[a].W) - (bal[b].N + bal[b].W) || a - b;
  });
  // תורנות נוספת: למי שהמאזן המצטבר שלו נמוך. כוננות מעל הבסיס נחשבת כאילו עשה עוד תורנות אחת
  const baseK = onCall.length ? Math.min.apply(null, onCall.map(function (i) { return qK[i]; })) : 0;
  const debtT = function (i) { return bal[i].T + (P[i].onCall && qK[i] > baseK ? 1 : 0); };
  const qT = quotas_(S.length - nK, duty, presence, function (a, b) { return debtT(a) - debtT(b) || a - b; });
  const sumP = onCall.reduce(function (a, i) { return a + presence[i]; }, 0) || 1;
  const sumD = duty.reduce(function (a, i) { return a + presence[i]; }, 0) || 1;
  // מי שמעדיף דרך קבע תורנות שישי לא נמדד בה, ומה שהוא לוקח יורד מהחלק של האחרים
  const nF = count(function (s) { return s.kind === 'T' && s.weekday === 5; });
  const fans = duty.filter(function (i) { return likesFriday_(P[i]); });
  const fanF = fans.reduce(function (a, i) { return a + Math.min(qT[i], nF / 2); }, 0);
  const restD = duty.reduce(function (a, i) { return a + (fans.indexOf(i) < 0 ? presence[i] : 0); }, 0) || 1;
  const nN = count(function (s) { return s.night; }), nW = count(function (s) { return s.weekend; });

  // משמרות סוף החודש הקודם: קבועות, משפיעות על רצפים בלבד ולא נספרות
  const prev = P.map(function () { return []; });
  (input.prev || []).forEach(function (x) {
    prev[who(x.personId)].push(makeShift_(x.date, x.code, 1));
  });
  const lock = {};
  Object.keys(input.locked || {}).forEach(function (id) {
    if (!(id in sIndex)) throw new Error('משמרת נעולה לא קיימת: ' + id);
    if (input.locked[id]) lock[sIndex[id]] = who(input.locked[id]);
  });
  return {
    P: P, S: S, sIndex: sIndex, who: who, able: able, hard: hard, soft: soft, cands: cands,
    qK: qK, qT: qT, bal: bal, presence: presence, prev: prev, lock: lock, sumP: sumP,
    sumD: sumD, nF: nF, avgF: Math.max(0, nF - fanF) / restD, wishOf: wishOf, wishKeys: wishKeys, avgN: nN / sumP, avgW: nW / sumP, nK: nK, nT: S.length - nK, nN: nN, nW: nW,
    W: Object.assign({}, WEIGHTS, input.weights)
  };
}

// יחס בין שתי משמרות של אותו אדם. a מתחילה לפני b
function pairIssue_(a, b) {
  const gap = b.start - a.end;
  if (gap < 0) return 'OVERLAP';
  if (a.night && b.kind === 'T' && gap === 0) return 'NIGHT_TO_FRI';
  if (a.night && b.kind === 'T' && gap === 8) return 'NIGHT_TO_15';
  if (a.kind === 'K' && b.kind === 'K' && gap === 0) return 'LONG_16';
  if (a.kind === 'K' && b.kind === 'K' && gap <= 24) return 'CLOSE';
  return '';
}
// כמה העדפות של אדם i התמלאו ברשימת המשמרות שלו
function wishCount_(c, i, list) {
  const got = {};
  list.forEach(function (j) { (c.wishOf[i][j] || []).forEach(function (k) { got[k] = true; }); });
  return Object.keys(got).length;
}
function likesFriday_(p) {
  return (p.prefs || []).some(function (x) { return x.kind === 'T' && x.weekday === 5; });
}
function clamp_(x) { return Math.max(-MAX_FIX_PER_MONTH, Math.min(MAX_FIX_PER_MONTH, x)); }

// ---------- הקנס של אדם אחד על כל המשמרות שלו ----------
function personCost_(c, i, list) {
  const W = c.W, prefs = c.P[i].prefs || [];
  let cost = 0, k = 0, t = 0, n = 0, w = 0, fri = 0;
  const own = list.map(function (j) { return c.S[j]; });
  const allS = c.prev[i].concat(own);
  own.forEach(function (s, x) {
    if (s.kind === 'K') { k++; if (s.night) n++; if (s.weekend) w++; }
    else { t++; if (s.weekday === 5) fri++; }
    if (i in c.soft[list[x]]) cost += W.SOFT;
    if (prefs.some(function (p) { return p.kind === s.kind && p.weekday === s.weekday; })) cost -= W.PREF;
  });
  for (let a = 0; a < allS.length; a++) {
    for (let b = a + 1; b < allS.length; b++) {
      const issue = allS[a].start <= allS[b].start ? pairIssue_(allS[a], allS[b]) : pairIssue_(allS[b], allS[a]);
      if (issue) cost += W[issue];
    }
  }
  const dK = k - (c.qK[i] || 0), dT = t - (c.qT[i] || 0);
  cost += W.QUOTA * (dK * dK + dT * dT);
  const likesFri = likesFriday_(c.P[i]) ||
    list.some(function (j) { return c.S[j].kind === 'T' && c.S[j].weekday === 5 && c.wishOf[i][j]; });
  if (fri > 1 && !likesFri) cost += W.FRI_TWICE * (fri - 1);
  if (c.P[i].duty && !likesFri) {
    const f = clamp_(c.bal[i].F) + fri - c.avgF * c.presence[i];
    cost += W.FRIDAY * f * f;
  }
  const got = c.wishKeys[i].length ? wishCount_(c, i, list) : 0;
  for (let x = 0; x < got; x++) cost -= Math.max(W.WISH_MIN, W.WISH - W.WISH_STEP * x) - W.WISH_BALANCE * Math.max(-2, Math.min(2, c.bal[i].P));
  if (c.P[i].onCall) {
    const u = clamp_(c.bal[i].N) + n - c.avgN * c.presence[i];
    const v = clamp_(c.bal[i].W) + w - c.avgW * c.presence[i];
    cost += W.BALANCE * (u * u + v * v);
  }
  return cost;
}

// מחולל מספרים עם זרע קבוע: אותו קלט נותן אותו לוח
function random_(seed) {
  let a = seed;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- התחלה אחת: שיבוץ ראשוני ואחריו שיפור ----------
function solveOnce_(c, seed) {
  const S = c.S, rnd = random_(seed), A = S.map(function () { return -1; });
  const L = c.P.map(function () { return []; });
  Object.keys(c.lock).forEach(function (j) { A[j] = c.lock[j]; L[A[j]].push(Number(j)); });
  const cost = c.P.map(function (_, i) { return personCost_(c, i, L[i]); });
  const free = S.map(function (_, j) { return j; }).filter(function (j) { return !(j in c.lock) && c.cands[j].length; });
  const drop = function (i, j) { L[i].splice(L[i].indexOf(j), 1); };

  // שיבוץ ראשוני: קודם המשמרת עם הכי מעט מועמדים, למועמד הזול ביותר
  free.slice().sort(function (a, b) { return c.cands[a].length - c.cands[b].length || a - b; }).forEach(function (j) {
    let best = -1, bestD = c.W.EMPTY;
    c.cands[j].forEach(function (i) {
      const d = personCost_(c, i, L[i].concat(j)) - cost[i];
      if (d < bestD) { bestD = d; best = i; }
    });
    if (best >= 0) { A[j] = best; L[best].push(j); cost[best] += bestD; }
  });

  const total = function () {
    return cost.reduce(function (a, b) { return a + b; }, 0) +
      c.W.EMPTY * A.filter(function (x) { return x < 0; }).length;
  };
  let cur = total(), best = cur, bestA = A.slice();
  // שיפור: העברת משמרת לאדם אחר, או החלפה בין שניים
  for (let step = 0; step < STEPS && free.length; step++) {
    const heat = 300 * Math.pow(1 / 300, step / STEPS);
    const j = free[Math.floor(rnd() * free.length)], a = A[j];
    let b, j2 = -1;
    if (rnd() < 0.5) {
      b = c.cands[j][Math.floor(rnd() * c.cands[j].length)];
      if (b === a) continue;
    } else {
      j2 = free[Math.floor(rnd() * free.length)]; b = A[j2];
      if (a < 0 || b < 0 || a === b || c.cands[j].indexOf(b) < 0 || c.cands[j2].indexOf(a) < 0) continue;
    }
    if (a >= 0) drop(a, j);
    if (j2 >= 0) { drop(b, j2); L[a].push(j2); }
    L[b].push(j);
    const ca = a >= 0 ? personCost_(c, a, L[a]) : 0, cb = personCost_(c, b, L[b]);
    const d = ca + cb - (a >= 0 ? cost[a] : c.W.EMPTY) - cost[b];
    if (d <= 0 || rnd() < Math.exp(-d / heat)) {
      if (a >= 0) cost[a] = ca;
      cost[b] = cb; A[j] = b; if (j2 >= 0) A[j2] = a;
      cur += d;
      if (cur < best - 1e-6) { best = cur; bestA = A.slice(); }
    } else {
      drop(b, j);
      if (j2 >= 0) { drop(a, j2); L[b].push(j2); }
      if (a >= 0) L[a].push(j);
    }
  }
  return { score: best, A: bestA };
}

// ---------- בדיקת לוח: אזהרות במילים ----------
// level: error = מונע פרסום, override = דורש אישור מפורש, warn = התראה בלבד
const ISSUE_TEXT = {
  OVERLAP: ['error', 'חפיפת שעות'], NIGHT_TO_FRI: ['warn', 'כונן לילה ומיד אחריו תורנות שישי 07:00'],
  NIGHT_TO_15: ['warn', 'כונן לילה ותורנות 15:00 באותו יום'], LONG_16: ['warn', 'שתי כוננויות רצופות, 16 שעות'],
  CLOSE: ['warn', 'שתי כוננויות בהפרש של עד 24 שעות']
};
function lists_(c, assign) {
  const L = c.P.map(function () { return []; });
  c.S.forEach(function (s, j) { if (assign[s.id]) L[c.who(assign[s.id])].push(j); });
  return L;
}
function check_(c, assign) {
  const out = [], add = function (level, type, s, i, text) {
    out.push({ level: level, type: type, shiftId: s ? s.id : '', personId: i < 0 ? '' : c.P[i].id, text: text });
  };
  const at = function (s) { return shortDate_(s.date) + ' ' + s.label; };
  c.S.forEach(function (s, j) {
    if (!assign[s.id]) {
      const names = Object.keys(c.hard[j]).filter(function (i) { return c.able(i, s); })
        .map(function (i) { return c.P[i].name + ' (' + c.hard[j][i] + ')'; });
      add('error', 'EMPTY', s, -1, at(s) + ': לא אויש.' + (names.length ? ' חסומים: ' + names.join(', ') : ''));
      return;
    }
    const i = c.who(assign[s.id]), name = c.P[i].name;
    if (!c.able(i, s)) add('error', 'NOT_ABLE', s, i, at(s) + ': ' + name + ' לא כשיר למשמרת זו');
    if (i in c.hard[j]) add('override', 'HARD_BLOCK', s, i, at(s) + ': ' + name + ' סימן "אי אפשר" (' + c.hard[j][i] + ')');
    if (i in c.soft[j]) add('warn', 'SOFT_BLOCK', s, i, at(s) + ': ' + name + ' סימן "עדיף שלא" (' + c.soft[j][i] + ')');
  });
  lists_(c, assign).forEach(function (l, i) {
    const own = l.map(function (j) { return c.S[j]; });
    const allS = c.prev[i].concat(own).sort(function (a, b) { return a.start - b.start; });
    allS.forEach(function (a, x) {
      allS.slice(x + 1).forEach(function (b) {
        const t = pairIssue_(a, b);
        if (t && c.sIndex[b.id] !== undefined) {
          add(ISSUE_TEXT[t][0], t, b, i, c.P[i].name + ': ' + ISSUE_TEXT[t][1] + ' (' + at(a) + ' / ' + at(b) + ')');
        }
      });
    });
    const k = own.filter(function (s) { return s.kind === 'K'; }).length, t = own.length - k;
    if (k !== (c.qK[i] || 0)) add('warn', 'QUOTA', null, i, c.P[i].name + ': ' + k + ' כוננויות במקום ' + (c.qK[i] || 0));
    if (t !== (c.qT[i] || 0)) add('warn', 'QUOTA', null, i, c.P[i].name + ': ' + t + ' תורנויות במקום ' + (c.qT[i] || 0));
  });
  return out;
}
function checkSchedule(input, assign, trainees) {
  const c = prepare_(input);
  return check_(c, assign).concat(checkTrainees_(input, c, assign, trainees || {}));
}
// חופף לא יכול להיות בשני מקומות: מול המשמרות שלו, מול חפיפה אחרת ומול האילוצים שלו
function checkTrainees_(input, c, assign, trainees) {
  const out = [], by = {};
  c.S.forEach(function (s) { const t = trainees[s.id]; if (t) (by[t] = by[t] || []).push(s); });
  Object.keys(by).forEach(function (t) {
    const name = ((input.trainees || []).filter(function (x) { return x.id === t; })[0] || {}).name || t;
    const add = function (level, type, s, text) {
      out.push({ level: level, type: type, shiftId: s.id, personId: t, text: name + ' בחפיפה ' + shortDate_(s.date) + ' ' + s.label + ': ' + text });
    };
    by[t].forEach(function (s, x) {
      if (!assign[s.id]) add('error', 'TRAINEE_ALONE', s, 'אין מי שמלווה');
      if (assign[s.id] === t) add('error', 'TRAINEE_SELF', s, 'משובץ באותה משמרת בעצמו');
      c.S.forEach(function (o) {
        if (o.id !== s.id && assign[o.id] === t && o.start < s.end && s.start < o.end) add('error', 'OVERLAP', s, 'חפיפת שעות עם ' + o.label);
      });
      by[t].slice(x + 1).forEach(function (o) { if (o.start < s.end && s.start < o.end) add('error', 'OVERLAP', s, 'חפיפת שעות עם חפיפה אחרת'); });
      (input.blocks || []).forEach(function (b) {
        if (b.personId === t && b.level !== 'soft' && blockHits_(b, s)) add('override', 'HARD_BLOCK', s, 'סימן "אי אפשר" (' + (b.reason || 'ללא סיבה') + ')');
      });
    });
  });
  return out;
}

// ---------- מחליפים מוצעים: הזולים ביותר לפי אותו ניקוד, עם הסבר ----------
function suggest_(c, L, j, currentId) {
  const s = c.S[j];
  return c.cands[j].filter(function (i) { return c.P[i].id !== currentId; }).map(function (i) {
    const why = [], after = L[i].concat(j);
    c.prev[i].concat(L[i].map(function (x) { return c.S[x]; })).forEach(function (o) {
      const t = o.start <= s.start ? pairIssue_(o, s) : pairIssue_(s, o);
      if (t) why.push(ISSUE_TEXT[t][1]);
    });
    if (i in c.soft[j]) why.push('סימן "עדיף שלא"');
    const n = after.filter(function (x) { return c.S[x].kind === s.kind; }).length;
    const q = (s.kind === 'K' ? c.qK[i] : c.qT[i]) || 0;
    why.push((s.kind === 'K' ? 'כוננויות' : 'תורנויות') + ' החודש אחרי השינוי: ' + n + ', מכסה: ' + q);
    return { personId: c.P[i].id, name: c.P[i].name, penalty: Math.round(personCost_(c, i, after) - personCost_(c, i, L[i])), why: why };
  }).filter(function (x) { return x.penalty < c.W.EMPTY; }) // מי שיוצר חפיפת שעות לא מוצע
    .sort(function (a, b) { return a.penalty - b.penalty; }).slice(0, 3);
}
function suggestReplacements(input, assign, shiftId) {
  const c = prepare_(input);
  if (!(shiftId in c.sIndex)) throw new Error('משמרת לא קיימת: ' + shiftId);
  return suggest_(c, lists_(c, assign), c.sIndex[shiftId], assign[shiftId]);
}

// ---------- חפיפה: שלב נפרד אחרי הלוח, לא משנה אותו ----------
// מחפש בחירה שמקיימת: ימים בין חפיפות, חונכים שונים, חסימות. אם אין - מרכך בהדרגה
function placeTrainee_(input, c, assign, t, taken) {
  const out = {}, notes = [], label = 'חפיפה ' + (t.name || t.id) + ': ';
  // המשמרות שהחופף ממלא בעצמו, אם הוא כבר תורן עצמאי
  const own = c.S.filter(function (s) { return assign[s.id] === t.id; });
  const clash = function (s) {
    return own.some(function (o) {
      const x = o.start <= s.start ? pairIssue_(o, s) : pairIssue_(s, o);
      return x === 'OVERLAP' || x === 'NIGHT_TO_FRI' || x === 'NIGHT_TO_15';
    });
  };
  const picked0 = [];
  Object.keys(t.locked || {}).forEach(function (id) {
    if (!t.locked[id]) return;
    if (!(id in c.sIndex)) throw new Error('משמרת חפיפה לא קיימת: ' + id);
    out[id] = t.id; picked0.push(c.S[c.sIndex[id]]);
  });
  const need = [];
  ['K07', 'K15', 'K23', 'T15', 'T07'].forEach(function (code) {
    const have = picked0.filter(function (s) { return s.code === code; }).length;
    for (let x = have; x < ((t.plan || {})[code] || 0); x++) need.push(code);
  });
  const mine = (input.blocks || []).filter(function (b) { return b.personId === t.id; });
  const options = c.S.filter(function (s) {
    return assign[s.id] && assign[s.id] !== t.id && !taken[s.id] && !out[s.id] && !clash(s) && (!t.fromDate || s.date >= t.fromDate) &&
      c.P[c.who(assign[s.id])].canMentor !== false &&
      !mine.some(function (b) { return blockHits_(b, s); });
  });
  const search = function (rule) {
    let tries = 0;
    const go = function (x, picked, from) {
      if (x === need.length) return picked;
      if (++tries > 20000) return null;
      for (let o = from; o < options.length; o++) {
        const s = options[o];
        if (s.code !== need[x]) continue;
        const ok = picked.every(function (p) {
          return Math.abs(dayNumber_(p.date) - dayNumber_(s.date)) >= rule.days &&
            (!rule.distinct || assign[p.id] !== assign[s.id]);
        });
        if (!ok) continue;
        const res = go(x + 1, picked.concat(s), need[x + 1] === need[x] ? o + 1 : 0);
        if (res) return res;
      }
      return null;
    };
    return go(0, picked0, 0);
  };
  const rules = [{ days: 3, distinct: true }, { days: 2, distinct: true }, { days: 2, distinct: false }];
  for (let x = 0; x < rules.length; x++) {
    const res = search(rules[x]);
    if (res) {
      res.forEach(function (s) { out[s.id] = t.id; });
      if (x) notes.push(label + 'רווח של ' + rules[x].days + ' ימים' + (rules[x].distinct ? '' : ', חונך חוזר'));
      return { shifts: out, notes: notes };
    }
  }
  notes.push(label + 'לא נמצא שיבוץ מלא, נדרשת השלמה ידנית');
  return { shifts: out, notes: notes };
}

// כמה חופפים: אחד אחרי השני, חופף אחד לכל היותר במשמרת
function placeTrainees_(input, c, assign) {
  const all = {}, notes = [];
  (input.trainees || []).forEach(function (t) {
    Object.keys(t.locked || {}).forEach(function (id) {
      if (!t.locked[id]) return;
      if (all[id] && all[id] !== t.id) notes.push('חפיפה ' + (t.name || t.id) + ': המשמרת ' + id + ' כבר תפוסה בידי חופף אחר (' + all[id] + '). השיבוץ הזה לא נקלט');
      else all[id] = t.id;
    });
  });
  (input.trainees || []).forEach(function (t0) {
    const mine = {};
    Object.keys(t0.locked || {}).forEach(function (id) { if (t0.locked[id] && all[id] === t0.id) mine[id] = true; });
    const t = Object.assign({}, t0, { locked: mine });
    const r = placeTrainee_(input, c, assign, t, all);
    Object.keys(r.shifts).forEach(function (id) { all[id] = t.id; });
    r.notes.forEach(function (n) { notes.push(n); });
  });
  return { shifts: all, notes: notes };
}

// ---------- מסלול חפיפה: 4 חפיפות תורנות ואחריהן 10 חפיפות כוננות ----------
// done: {T, K} = חפיפות שכבר בוצעו. מחזיר תכנית לחודש, שלב, והאם המסלול הושלם
function traineePlan(done, settings) {
  const g = Object.assign({ targetT: 4, targetK: 10, monthT: 2, monthK: 5 }, settings);
  const leftT = Math.max(0, g.targetT - (done.T || 0)), leftK = Math.max(0, g.targetK - (done.K || 0));
  if (leftT) return { stage: 'תורנות', plan: { T15: Math.min(leftT, g.monthT) }, complete: false };
  const plan = {}, order = ['K15', 'K23', 'K07', 'K15', 'K23'];
  for (let x = 0; x < Math.min(leftK, g.monthK); x++) plan[order[x % 5]] = (plan[order[x % 5]] || 0) + 1;
  return { stage: 'כוננות', plan: plan, complete: leftK === 0 };
}

// ---------- סיכום לאדם ----------
function summary_(c, assign) {
  return lists_(c, assign).map(function (l, i) {
    const own = l.map(function (j) { return c.S[j]; });
    const n = function (f) { return own.filter(f).length; };
    const k = n(function (s) { return s.kind === 'K'; });
    return {
      personId: c.P[i].id, name: c.P[i].name, T: own.length - k, K: k,
      fri: n(function (s) { return s.kind === 'T' && s.weekday === 5; }),
      N: n(function (s) { return s.night; }), W: n(function (s) { return s.weekend; }),
      quotaT: c.qT[i] || 0, quotaK: c.qK[i] || 0,
      hours: own.reduce(function (a, s) { return a + s.end - s.start; }, 0),
      wishes: c.wishKeys[i].length, wishesMet: wishCount_(c, i, l)
    };
  });
}

// ---------- הפונקציה הראשית ----------
function runEngine(input) {
  const c = prepare_(input);
  let best = null;
  for (let x = 1; x <= STARTS; x++) {
    const r = solveOnce_(c, (input.year * 100 + input.month) * 10 + x);
    if (!best || r.score < best.score - 1e-6) best = r;
  }
  const assign = {};
  c.S.forEach(function (s, j) { assign[s.id] = best.A[j] < 0 ? '' : c.P[best.A[j]].id; });
  const L = lists_(c, assign), tr = placeTrainees_(input, c, assign);
  return {
    assign: assign,
    shifts: c.S.map(function (s, j) {
      return {
        id: s.id, date: s.date, weekday: s.weekday, code: s.code, place: s.place, label: s.label,
        personId: assign[s.id], locked: j in c.lock, traineeId: tr.shifts[s.id] || '',
        alternatives: suggest_(c, L, j, assign[s.id])
      };
    }),
    warnings: check_(c, assign).concat(checkTrainees_(input, c, assign, tr.shifts)), notes: tr.notes, summary: summary_(c, assign), score: Math.round(best.score)
  };
}

// ---------- מאזן מצטבר ----------
// שורה: { personId, onCall, likesFriday, T, F, K, N, W, monthsT, monthsK }. מי שלא היה פעיל בסוג מסוים מקבל בו 0
// תורן בלבד (onCall:false) מושווה בתורנויות רק לתורנים בלבד, כי הוא לא עושה כוננויות
function openingBalances(rows) {
  const avg = function (list, f, m) {
    const months = list.reduce(function (a, r) { return a + (r[m] || 0); }, 0) || 1;
    return list.reduce(function (a, r) { return a + (r[f] || 0); }, 0) / months;
  };
  const out = {};
  rows.forEach(function (r) {
    const same = rows.filter(function (x) { return (x.onCall === false) === (r.onCall === false); });
    const sameF = same.filter(function (x) { return !x.likesFriday; });
    const mT = r.monthsT || 0, mK = r.monthsK || 0;
    out[r.personId] = {
      T: (r.T || 0) - mT * avg(same, 'T', 'monthsT'), F: r.likesFriday ? 0 : (r.F || 0) - mT * avg(sameF, 'F', 'monthsT'), P: 0,
      K: (r.K || 0) - mK * avg(rows, 'K', 'monthsK'), N: (r.N || 0) - mK * avg(rows, 'N', 'monthsK'), W: (r.W || 0) - mK * avg(rows, 'W', 'monthsK')
    };
  });
  return out;
}
// מאזן חדש = מאזן קודם + ביצוע - צפוי. assign = מי שביצע בפועל. להפעיל פעם אחת לכל חודש
function closeMonth(input, assign) {
  const c = prepare_(input), out = {};
  const sumT = c.P.reduce(function (a, p, i) { return a + (p.duty ? c.presence[i] : 0); }, 0) || 1;
  const sum = summary_(c, assign);
  // העדפות: הצפוי = כמה ביקש (עד גובה המכסה) כפול שיעור ההיענות הכללי באותו חודש
  const asked = sum.map(function (r) { return Math.min(r.wishes, r.quotaT + r.quotaK); });
  const met = sum.map(function (r, i) { return Math.min(r.wishesMet, asked[i]); });
  // תורנות שישי: הצפוי מחושב בלי מי שמעדיף שישי דרך קבע
  const others = sum.filter(function (r, i) { return c.P[i].duty && !likesFriday_(c.P[i]); });
  const friLeft = others.reduce(function (a, r) { return a + r.fri; }, 0);
  const friShare = c.P.reduce(function (a, p, i) { return a + (p.duty && !likesFriday_(p) ? c.presence[i] : 0); }, 0) || 1;
  const total = function (a) { return a.reduce(function (x, y) { return x + y; }, 0); };
  const rate = total(asked) ? total(met) / total(asked) : 0;
  sum.forEach(function (r, i) {
    const p = c.P[i], b = c.bal[i], fT = p.duty ? c.presence[i] / sumT : 0, fK = p.onCall ? c.presence[i] / c.sumP : 0;
    out[p.id] = { T: b.T + r.T - c.nT * fT, F: likesFriday_(p) ? 0 : b.F + r.fri - (p.duty ? friLeft * c.presence[i] / friShare : 0), P: b.P + met[i] - asked[i] * rate, K: b.K + r.K - c.nK * fK, N: b.N + r.N - c.nN * fK, W: b.W + r.W - c.nW * fK };
  });
  return out;
}

// רק להרצה מחוץ ל-Apps Script
if (typeof module !== 'undefined') {
  module.exports = { runEngine: runEngine, checkSchedule: checkSchedule, suggestReplacements: suggestReplacements,
    openingBalances: openingBalances, closeMonth: closeMonth, buildShifts: buildShifts, traineePlan: traineePlan };
}
