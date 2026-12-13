// Trip planner ("how do I get from Kiryat Ata to Jerusalem at 8?") for kol-toda.co.il/kavim/ – user's request 11.12.2026.
// Data: data/plan.json (build_plan.py). Search: RAPTOR over the weekly MOT timetable, up to 2 changes, short walks between stops.
// Works in the browser (window.KavPlan) and in node (module.exports) for testing (test_planner.js).
(function (root) {
  "use strict";
  var INF = 1e9, MAXW = 450, P = null, NS = 0, RK = [], RO = [], RD = [], RID = [], BYS = null, GRID = null, NBC = {}, META = null;

  function init(plan, meta) {           // meta(routeId) -> {num, ag, type, to}
    P = plan; META = meta; NS = plan.n.length; RK = []; RO = []; RD = []; RID = []; NBC = {};
    for (var id in plan.r) { var v = plan.r[id]; RID.push(+id); RK.push(v[0]); RO.push(v[1]); RD.push(v[2]); }
    BYS = new Array(NS);
    for (var r = 0; r < RK.length; r++) for (var p = 0; p < RK[r].length; p++) { var k = RK[r][p]; (BYS[k] || (BYS[k] = [])).push(r, p); }
    GRID = {};
    for (k = 0; k < NS; k++) if (plan.y[k]) { var g = cell(plan.y[k], plan.x[k]); (GRID[g] || (GRID[g] = [])).push(k); }
  }
  function cell(y, x) { return Math.floor(y / 450) + "_" + Math.floor(x / 450); }
  function distLL(y1, x1, y2, x2) {
    var a = y1 / 1e5, b = x1 / 1e5, c = y2 / 1e5, d = x2 / 1e5;
    var X = (d - b) * Math.PI / 180 * Math.cos((a + c) / 2 * Math.PI / 180), Y = (c - a) * Math.PI / 180;
    return 6371000 * Math.sqrt(X * X + Y * Y);
  }
  function walkMin(m) { return Math.max(1, Math.ceil(m * 1.25 / 75)); }      // ~4.5 km/h, streets are not straight
  function around(y, x, lim) {                                             // stops within lim metres: [k, metres]
    var out = [], n = Math.ceil(lim / 450), gy = Math.floor(y / 450), gx = Math.floor(x / 450);
    for (var i = -n; i <= n; i++) for (var j = -n; j <= n; j++) {
      var L = GRID[(gy + i) + "_" + (gx + j)]; if (!L) continue;
      for (var t = 0; t < L.length; t++) { var m = distLL(y, x, P.y[L[t]], P.x[L[t]]); if (m <= lim) out.push([L[t], m]); }
    }
    return out;
  }
  function nbs(k) {
    if (NBC[k]) return NBC[k];
    var res = [];
    if (P.y[k]) around(P.y[k], P.x[k], MAXW).forEach(function (a) { if (a[0] !== k) res.push(a[0], walkMin(a[1]) + 1); });
    return (NBC[k] = res);
  }
  // Safety margin for a change (user, 11.12.2026: "a small traffic jam must not leave someone stuck halfway"):
  // at least 3 minutes, more after a long ride (delays grow with the distance) – 3' after a short city ride, ~7' after 1.5 hours, at most 10'.
  function margin(rideMin) { return 3 + Math.min(7, Math.floor(Math.max(0, rideMin) / 20)); }
  var COMFY = 6;   // minutes beyond the margin that count as a relaxed change; less than that is preferred less
  function first(a, v) { var lo = 0, hi = a.length; while (lo < hi) { var m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } return lo; }
  // earliest departure (minutes from the start of `day`) >= need; also next day's trips and the previous day's after-midnight ones
  function depAt(r, day, need) {
    var best = INF, A = RD[r][day], i = first(A, need);
    if (i < A.length) best = A[i];
    var B = RD[r][(day + 6) % 7], j = first(B, need + 1440);
    if (j < B.length && B[j] - 1440 < best) best = B[j] - 1440;
    if (best === INF) { var C = RD[r][(day + 1) % 7], h = first(C, need - 1440); if (h < C.length) best = C[h] + 1440; }
    return best;
  }

  // src: [[stop, minute]] ; isDst: Uint8Array ; returns journeys (one per number of rides that improves the arrival)
  function search(src, isDst, day, maxRides) {
    var best = new Int32Array(NS).fill(INF), prev = new Int32Array(NS).fill(INF), ride = new Uint8Array(NS), lab = [{}];   // ride[k] = margin needed before boarding at k (0 = no ride yet)
    var marked = [], isM = new Uint8Array(NS), bestDst = INF, out = [], lastBest = INF;
    src.forEach(function (s) { if (s[1] < prev[s[0]]) { prev[s[0]] = s[1]; best[s[0]] = s[1]; lab[0][s[0]] = { o: 1, w: s[2] || 0 }; if (!isM[s[0]]) { isM[s[0]] = 1; marked.push(s[0]); } } });
    for (var r = 1; r <= maxRides && marked.length; r++) {
      var Q = new Map();
      marked.forEach(function (k) { isM[k] = 0; var L = BYS[k]; if (!L) return; for (var i = 0; i < L.length; i += 2) { var q = Q.get(L[i]); if (q === undefined || q > L[i + 1]) Q.set(L[i], L[i + 1]); } });
      marked = [];
      var cur = new Int32Array(prev), curRide = new Uint8Array(ride), L = (lab[r] = {});
      var prevRide = ride;
      Q.forEach(function (p0, rr) {
        var ks = RK[rr], of = RO[rr], dep = -1, bp = -1;
        for (var pos = p0; pos < ks.length; pos++) {
          var k = ks[pos];
          if (dep >= 0) {
            var ta = dep + of[pos];
            if (ta < best[k] && ta < bestDst) {
              cur[k] = ta; best[k] = ta; curRide[k] = margin(of[pos] - of[bp]); L[k] = { rr: rr, dep: dep, b: bp, a: pos };
              if (!isM[k]) { isM[k] = 1; marked.push(k); }
              if (isDst[k]) bestDst = ta;
            }
          }
          var tp = prev[k];
          if (tp < INF) {
            var need = tp + prevRide[k] - of[pos];          // the safety margin after a ride (also after walking to another stop)
            if (dep < 0 || need < dep) { var d = depAt(rr, day, need); if (d < INF && (dep < 0 || d < dep)) { dep = d; bp = pos; } }
          }
        }
      });
      // short walks from the stops reached by bus/train in this round
      marked.slice().forEach(function (k) {
        var N = nbs(k);
        for (var i = 0; i < N.length; i += 2) {
          var j = N[i], t2 = cur[k] + N[i + 1];
          if (t2 < best[j] && t2 < bestDst) {
            cur[j] = t2; best[j] = t2; curRide[j] = curRide[k]; L[j] = { walk: k, w: N[i + 1] };
            if (!isM[j]) { isM[j] = 1; marked.push(j); }
            if (isDst[j]) bestDst = t2;
          }
        }
      });
      var bk = -1, bt = INF;
      for (var k in L) if (isDst[k] && cur[k] < bt) { bt = cur[k]; bk = +k; }
      if (bk >= 0 && bt < lastBest) { lastBest = bt; out.push(trace(lab, r, bk)); }
      prev = cur; ride = curRide;
    }
    return out;
  }
  function trace(lab, r, k) {
    var legs = [];
    while (r > 0) {
      var L = lab[r][k];
      if (!L) { r--; continue; }
      if (L.walk != null) { legs.unshift({ walk: 1, f: L.walk, t: k, w: L.w }); k = L.walk; L = lab[r][k]; if (!L || L.rr == null) { r--; continue; } }
      var of = RO[L.rr], ks = RK[L.rr];
      legs.unshift({ rr: L.rr, f: ks[L.b], t: ks[L.a], d: L.dep + of[L.b], a: L.dep + of[L.a], dep: L.dep, b: L.b, ai: L.a });
      k = ks[L.b]; r--;
    }
    var o = lab[0][k];
    if (o && o.w) legs.unshift({ walk: 1, f: -1, t: k, w: o.w, start: 1 });
    return legs;
  }

  var CURDAY = 0;
  function leg2(l) {
    if (l.walk) return { walk: true, from: l.f >= 0 ? P.n[l.f] : "המקום שלך", to: l.t >= 0 ? P.n[l.t] : "היעד", min: l.w,
      fll: l.f >= 0 ? [P.y[l.f] / 1e5, P.x[l.f] / 1e5] : null, tll: l.t >= 0 ? [P.y[l.t] / 1e5, P.x[l.t] / 1e5] : null, end: !!l.end };
    var id = RID[l.rr], m = META ? META(id) : {};
    return { walk: false, rid: id, num: m.num || "", ag: m.ag || "", type: m.type || 3, head: P.n[RK[l.rr][RK[l.rr].length - 1]],
      from: P.n[l.f], to: P.n[l.t], fromCity: P.c[l.f], toCity: P.c[l.t], dep: l.d, arr: l.a, stops: l.ai - l.b,
      sl: RK[l.rr].slice(l.b, l.ai + 1).map(function (k, i) { return [P.n[k], P.y[k] / 1e5, P.x[k] / 1e5, l.dep + RO[l.rr][l.b + i]]; }),
      next: (function () { var d = depAt(l.rr, CURDAY, l.dep + 1); return d < INF ? d + RO[l.rr][l.b] : null; })() };
  }
  // q: {fromCity | loc:{lat,lon}, toCity, words:[...] (to narrow the destination stops), day 0-6, t minutes, arriveBy}
  function plan(q) {
    var isDst = new Uint8Array(NS), dstN = 0, src = [], k; CURDAY = q.day;
    // 13.12.2026: a word that is in no stop name of that city ("בדיקה", "הגדול") is left out instead of spoiling the narrowing
    var inCity = function (city, w) { for (var j = 0; j < NS; j++) if (P.c[j] === city && norm(P.n[j]).indexOf(w) >= 0) return true; return false; };
    var wn = (q.words || []).map(norm).filter(function (w) { return w.length > 1 && inCity(q.toCity, w); });
    var DW = {};                                                    // destination stop -> walking minutes to the destination point
    if (q.dstLoc) {
      var dy = Math.round(q.dstLoc.lat * 1e5), dx = Math.round(q.dstLoc.lon * 1e5);
      [500, 900, 1500, 2500].some(function (lim) { around(dy, dx, lim).forEach(function (a) { if (!isDst[a[0]]) { isDst[a[0]] = 1; dstN++; } DW[a[0]] = walkMin(a[1]); }); return dstN >= 2; });
    }
    for (var pass = 0; pass < 2 && !dstN && !q.dstLoc; pass++)
      for (k = 0; k < NS; k++) if (P.c[k] === q.toCity && (pass || !wn.length || wn.every(function (w) { return norm(P.n[k]).indexOf(w) >= 0; }))) { isDst[k] = 1; dstN++; }
    var narrowed = wn.length && dstN < countCity(q.toCity);
    if (q.loc) {
      var y = Math.round(q.loc.lat * 1e5), x = Math.round(q.loc.lon * 1e5);
      [700, 1300, 2500].some(function (lim) { src = around(y, x, lim).map(function (a) { return [a[0], 0, walkMin(a[1])]; }); return src.length >= 3; });
    } else {
      var fw = (q.fromWords || []).map(norm).filter(function (w) { return w.length > 1 && inCity(q.fromCity, w); });     // "מרכז זיו": only the stops of that place
      for (var fp = 0; fp < 2 && !src.length; fp++)
        for (k = 0; k < NS; k++) if (P.c[k] === q.fromCity && (fp || !fw.length || fw.every(function (w) { return norm(P.n[k]).indexOf(w) >= 0; }))) src.push([k, 0]);
      var fromNarrowed = fw.length && src.length < countCity(q.fromCity);
    }
    if (!src.length) return { err: "nosrc" };
    if (!dstN) return { err: "nodst" };
    if (q.shab && q.day === 6 && q.t < q.shab.sat && !q.arriveBy) q.t = q.shab.sat;
    var seen = {}, list = [], t0 = q.t, tries = 0, endT = q.arriveBy ? q.t : q.t + 480;
    if (q.arriveBy) {
      var est = INF;
      [q.t - 420, q.t - 240, q.t - 120].forEach(function (tt) {
        search(src.map(function (s) { return [s[0], tt + (s[2] || 0), s[2]]; }), isDst, q.day, 3).forEach(function (legs) {
          legs = trimLocal(legs, q); var rd = legs.filter(function (l) { return !l.walk; }); if (rd.length) est = Math.min(est, rd[rd.length - 1].a - rd[0].d); });
      });
      t0 = q.t - (est < INF ? est : 240) - 50;
    }
    while (tries++ < (q.arriveBy ? 22 : 14) && t0 <= endT) {
      var S = src.map(function (s) { return [s[0], t0 + (s[2] || 0), s[2]]; });
      var js = search(S, isDst, q.day, 3), firstDep = INF;
      js.forEach(function (legs) {
        legs = squeeze(trimLocal(legs, q), q.day);
        if (q.dstLoc) {                                             // finish on foot from the stop to the destination point
          var lastL = legs[legs.length - 1];
          if (lastL.walk && !DW[lastL.t]) { legs.pop(); lastL = legs[legs.length - 1]; if (!lastL || lastL.walk) return; }
          if (!DW[lastL.t]) return;
          legs.push({ walk: 1, f: lastL.t, t: -1, w: DW[lastL.t], end: 1 }); }
        var rides = legs.filter(function (l) { return !l.walk; });
        if (!rides.length) return;
        if (q.shab && q.day === 5 && rides[rides.length - 1].a > q.shab.fri) return;
        if (q.shab && q.day === 6 && rides[0].d < q.shab.sat) return;
        var dep = rides[0].d, w0 = legs[0].walk && legs[0].start ? legs[0].w : 0, arr = rides[rides.length - 1].a;
        if (legs[legs.length - 1].walk) arr += legs[legs.length - 1].w;
        firstDep = Math.min(firstDep, dep);
        var key = rides.map(function (l) { return RID[l.rr] + "@" + l.dep; }).join("|");
        if (seen[key]) return; seen[key] = 1;
        list.push({ dep: dep, leave: dep - w0, arr: arr, ch: rides.length - 1, legs: legs.map(leg2) });
      });
      if (firstDep === INF) break;
      t0 = Math.max(firstDep + 1 - (q.loc ? Math.min.apply(null, src.map(function (s) { return s[2]; })) : 0), q.arriveBy ? t0 + 6 : 0);
      if (!q.arriveBy && list.length >= 8) break;
    }
    // a ride of 1-3 minutes that only leads to a walk to another stop is pointless – walk straight there (11.12.2026)
    if (q.loc) { var useful = list.filter(function (a) { return !a.legs.some(function (l, i) { return !l.walk && l.arr - l.dep <= 3 && l.stops <= 3 && a.legs.length > 2; }); });
      if (useful.length) list = useful; }
    // drop options that another option beats on everything (leaves no earlier, arrives no later, no more changes)
    list = list.filter(function (a) {
      return !list.some(function (b) { return b !== a && b.ch <= a.ch && ((b.dep >= a.dep && b.arr <= a.arr && (b.dep > a.dep || b.arr < a.arr || b.ch < a.ch)) || (b.arr <= a.arr - 20 && b.dep >= a.dep - 10) || (b.ch < a.ch && b.arr <= a.arr + 8 * (a.ch - b.ch) && b.dep >= a.dep - 5)); });
    });
    if (q.arriveBy) list = list.filter(function (a) { return a.arr <= q.t; }).sort(function (a, b) { return b.dep - a.dep; }).slice(0, 5).reverse();
    else list = list.sort(function (a, b) { return a.dep - b.dep || a.arr - b.arr; }).slice(0, 6);
    list.forEach(function (a) {
      var last = null; a.tight = false; a.wait = 0;
      a.legs.forEach(function (l) {
        if (l.walk) { if (last) last.walkAfter = (last.walkAfter || 0) + l.min; return; }
        if (last) {
          l.slack = l.dep - last.arr - (last.walkAfter || 0); l.need = margin(last.arr - last.dep); a.wait += Math.max(0, l.slack);
          var spare = l.slack - l.need;                     // minutes beyond the required margin
          if (spare < 2) { l.tight = true; a.tight = true; }
          if (spare < COMFY) a.risk = (a.risk || 0) + (COMFY - spare) * 3;
          a.minSlack = Math.min(a.minSlack == null ? 99 : a.minSlack, l.slack);
        }
        last = l;
      });
      a.score = a.arr + 12 * a.ch + (a.risk || 0);
    });
    if (list.length) {
      var fa = Math.min.apply(null, list.map(function (a) { return a.arr; })), fd = Math.min.apply(null, list.map(function (a) { return a.arr - a.leave; }));
      var fc = Math.min.apply(null, list.map(function (a) { return a.ch; }));
      list.forEach(function (a) { a.tags = []; if (a.arr === fa) a.tags.push("fast"); if (a.arr - a.leave === fd) a.tags.push("short"); if (a.ch === fc && list.some(function (b) { return b.ch > fc; })) a.tags.push("few"); });
      // one "fastest" tag only: the earliest arrival that leaves last
      var f = list.filter(function (a) { return a.tags.indexOf("fast") >= 0; }); f.slice(0, -1).forEach(function (a) { a.tags.splice(a.tags.indexOf("fast"), 1); });
      // the recommendation: arrives early, few changes, no tight change (and, for "arrive by", leaves as late as possible)
      var rec = list.slice().sort(function (a, b) { return q.arriveBy ? (a.ch + (a.tight ? 1 : 0)) - (b.ch + (b.tight ? 1 : 0)) || b.dep - a.dep : a.score - b.score; })[0];
      rec.rec = true;
    }
    return { list: list, narrowed: narrowed, dstCount: dstN, fromNarrowed: !!fromNarrowed };
  }
  function planAny(q) {
    var res = plan(q);
    if (res.err || res.list.length || q.arriveBy) return res;
    for (var i = 1; i <= 2; i++) {
      var q2 = {}; for (var x in q) q2[x] = q[x];
      q2.day = (q.day + i) % 7; q2.t = 240;
      if (q.date && q2.day >= 5) { var dd = new Date(q.date.getTime() + i * 864e5); q2.shab = shabbat(dd); }
      var r2 = plan(q2);
      if (r2.list.length) { r2.moved = i; r2.movedDay = q2.day; return r2; }
    }
    return res;
  }
  // take each earlier ride as late as possible while still making the next one (no needless waiting at a stop)
  function squeeze(legs, day) {
    for (var i = legs.length - 1; i >= 0; i--) {
      var l = legs[i]; if (l.walk) continue;
      var j = i + 1, walk = 0; while (j < legs.length && legs[j].walk) { walk += legs[j].w; j++; }
      if (j >= legs.length) continue;
      var nx = legs[j], of = RO[l.rr], limit = nx.d - walk - margin(of[l.ai] - of[l.b]), best = l.dep;
      var A = RD[l.rr][day];
      for (var t = first(A, l.dep + 1); t < A.length && A[t] + of[l.ai] <= limit; t++) best = A[t];
      if (best !== l.dep) { l.dep = best; l.d = best + of[l.b]; l.a = best + of[l.ai]; }
    }
    return legs;
  }
  // Shabbat (11.12.2026): no trips that end after candle lighting on Friday or start before Shabbat is out
  function sunsetMin(date) {
    var y = date.getFullYear(), n = Math.round((Date.UTC(y, date.getMonth(), date.getDate()) - Date.UTC(y, 0, 0)) / 864e5);
    var g = 2 * Math.PI / 365 * (n - 1), lat = 32.3 * Math.PI / 180, lon = 35.0;
    var eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
    var dc = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
    var ha = Math.acos(Math.cos(90.833 * Math.PI / 180) / (Math.cos(lat) * Math.cos(dc)) - Math.tan(lat) * Math.tan(dc));
    var utc = 720 - 4 * (lon + ha * 180 / Math.PI) - eqt;
    utc = 720 - 4 * lon + 4 * ha * 180 / Math.PI - eqt;
    var off = 120;
    try { var h = +new Date(Date.UTC(y, date.getMonth(), date.getDate(), 12)).toLocaleString("en-US", { timeZone: "Asia/Jerusalem", hour: "numeric", hour12: false }); off = (h - 12) * 60; } catch (e) {}
    return Math.round(utc + off);
  }
  function shabbat(dateOfDay) {          // {fri: last arrival on Friday, sat: first departure on Saturday} in minutes
    return { fri: sunsetMin(dateOfDay) - 30, sat: sunsetMin(dateOfDay) + 40 };
  }
  function countCity(c) { var n = 0; for (var k = 0; k < NS; k++) if (P.c[k] === c) n++; return n; }
  // a first ride that stays inside the city you leave from is dropped (you get to the real departure stop yourself)
  function trimLocal(legs, q) {
    if (q.loc) return legs;
    while (legs.length > 1) {
      var l = legs[0];
      if (l.walk && !l.start) { legs = legs.slice(1); continue; }
      if (!l.walk && P.c[l.t] === q.fromCity && legs.slice(1).some(function (x) { return !x.walk; })) { legs = legs.slice(1); continue; }
      break;
    }
    return legs;
  }

  // ---------- understanding the question (Hebrew, free text) ----------
  function norm(s) { return (s || "").replace(/["'״׳`\-–(),.\/?!]/g, " ").replace(/יי/g, "י").replace(/וו/g, "ו").replace(/\s+/g, " ").trim(); }
  var ALIAS = [[/ (תל אביב|תא)(?! יפו) /g, " תל אביב יפו "], [/ קרית ספר /g, " מודיעין עילית "], [/ מודיעין(?! עילית| מכבים) /g, " מודיעין מכבים רעות "],
    [/ ביתר(?! עילית) /g, " ביתר עילית "], [/ נצרת עילית /g, " נוף הגליל "], [/ ראשלצ /g, " ראשון לציון "], [/ פת /g, " פתח תקוה "], [/ פתח תקווה /g, " פתח תקוה "],
    [/ בב /g, " בני ברק "], [/ ים /g, " ירושלים "], [/ נתבג /g, " נמל תעופה בן גוריון "], [/ שדה התעופה /g, " נמל תעופה בן גוריון "]];
  var NUMW = { "אחת": 1, "אחד": 1, "שתיים": 2, "שתים": 2, "שלוש": 3, "ארבע": 4, "חמש": 5, "שש": 6, "שבע": 7, "שמונה": 8, "תשע": 9, "עשר": 10, "אחת עשרה": 11, "שתים עשרה": 12, "שתיים עשרה": 12 };
  var DAYW = [["ראשון", 0], ["שני", 1], ["שלישי", 2], ["רביעי", 3], ["חמישי", 4], ["שישי", 5], ["שבת", 6], ["א", 0], ["ב", 1], ["ג", 2], ["ד", 3], ["ה", 4], ["ו", 5]];
  // cities: array of names, now: Date ; returns {from, to, fromLoc, t, day, arriveBy, words, timeSet, dayLabel, missing}
  function parseQ(text, cities, now, ncache) {
    var nc = ncache || cities.map(norm), R = { t: now.getHours() * 60 + now.getMinutes(), day: now.getDay(), timeSet: false, arriveBy: false, dayRel: 0 };
    var s = " " + text.replace(/[״"]/g, '"').replace(/נתב"?ג|שדה התעופה|נמל התעופה/g, "נמל תעופה בן גוריון") + " ";
    // 13.12.2026: follow-ups in a conversation – "ומחר?", "ולנשר?", "ובשעה 3?": the question mark and the "ו" before a prefix go
    s = s.replace(/[?!؟]+/g, " ").replace(/(^|\s)ו(?=(מחר|מחרתיים|למחר|היום|עכשיו|בשעה|ב-?\d|ל-?\d|[מלב][א-ת]))/g, "$1");
    // day
    if (/מוצ"ש|מוצאי שבת|במוצש|מוצש/.test(s)) { R.day = 6; R.dayRel = (6 - now.getDay() + 7) % 7; R.dayName = "מוצאי שבת"; if (!/\d|בבוקר|בערב/.test(s)) { R.t = 20 * 60; } s = s.replace(/במוצ"ש|מוצ"ש|במוצאי שבת|מוצאי שבת|במוצש|מוצש/g, " "); R.motzash = true; }
    else if (/(^|\s)מחרתיים(\s|$)/.test(s)) { R.dayRel = 2; s = s.replace(/מחרתיים/g, " "); }
    else if (/(^|\s)(מחר|למחר)(\s|$)/.test(s)) { R.dayRel = 1; s = s.replace(/(^|\s)(מחר|למחר)(?=\s|$)/g, " "); }
    else {
      var dm = s.match(/(?:^|\s)(?:ב?יום\s+)(ראשון|שני|שלישי|רביעי|חמישי|שישי|שבת|[אבגדהו]['׳]?)(?=\s|$)/) || s.match(/(?:^|\s)(ב?שבת|בשישי)(?=\s|$)/);
      if (dm) { var dn = dm[1].replace(/^ב/, "").replace(/['׳]/, ""); if (dn === "ישי") dn = "שישי"; DAYW.some(function (x) { if (x[0] === dn) { R.dayRel = (x[1] - now.getDay() + 7) % 7; return true; } }); s = s.replace(dm[0], " "); }
      s = s.replace(/(^|\s)(היום|עכשיו|כעת|ממש עכשיו)(?=\s|$)/g, " ");
    }
    R.day = (now.getDay() + R.dayRel) % 7;
    // arrive by?
    if (/להגיע\s*(עד|לפני|ב-?|בשעה|עד השעה|ל)|עד השעה|לפני השעה|(^|\s)עד\s*(ה)?-?\d|(^|\s)לפני\s*\d|שאגיע\s*(עד|ב|לפני)|להיות שם/.test(s)) R.arriveBy = true;
    // time ("8:30", "ב-8", "בשעה 8 בבוקר", "שמונה וחצי", "6 בערב")
    var orig = s, h = null, mi = 0, hasMin = false, tm = s.match(/(\d{1,2})[:.](\d{2})(?!\d)/);
    if (tm && +tm[1] <= 24 && +tm[2] < 60) { h = +tm[1]; mi = +tm[2]; hasMin = true; s = s.replace(tm[0], " "); }
    else {
      tm = s.match(/(?:^|\s)(?:[בלהמ]-?|עד\s+ה?-?|בשעה\s+|לפני\s+|אחרי\s+|בסביבות\s+|סביב\s+)?(\d{1,2})(?=\s|$)/);
      if (tm && +tm[1] <= 24) { h = +tm[1]; s = s.replace(tm[0], " "); }
      else for (var w in NUMW) {
        var mm = s.match(new RegExp("(?:^|\\s)(?:בשעה\\s+|עד\\s+|לפני\\s+|ב|ל)?" + w + "(?=\\s|$)"));
        if (mm && (/בשעה|^\s*ב|^\s*ל|עד|לפני/.test(mm[0]) || /בבוקר|בערב|בצהריים|בלילה|וחצי|ורבע/.test(orig))) { h = NUMW[w]; s = s.replace(mm[0], " "); break; }
      }
    }
    if (h != null) {
      if (/וחצי/.test(orig)) mi = 30; else if (/ורבע/.test(orig)) mi = 15;
      // 13.12.2026: "\\s" – it was "\s" (just the letter s in a string), so "בלילה" was never recognised and "1 בלילה" became 13:00
      var M = function (re) { return new RegExp("(^|\\s)(" + re + ")(?=\\s|$)").test(orig); };
      if (M('בערב|ערב|בלילה|אחה"צ|אחר הצהריים|אחרי הצהריים|אחה צ') && h < 12) { if (!(M("בלילה") && h <= 4)) h += 12; }
      else if (M("בלילה") && h === 12) h = 0;                 // "12 בלילה" = midnight
      else if (M("בצהריים|צהריים") && h < 6) h += 12;
      else if (!hasMin && !M("בבוקר|בוקר") && h >= 1 && h <= 6) h += 12;
      if (h >= 24) h -= 24;
      R.t = h * 60 + mi; R.timeSet = true;
    }
    s = s.replace(/וחצי|ורבע/g, " ");
    s = s.replace(/בבוקר|בערב|בלילה|בצהריים|אחה"צ|אחר הצהריים|אחרי הצהריים/g, " ");
    // where from
    if (/(מהמקום שלי|מהמיקום שלי|מכאן|מפה|ממני|מאיפה שאני|מהבית שלי|מאיפה שאני נמצא|לידי)/.test(s)) { R.fromLoc = true; s = s.replace(/מהמקום שלי|מהמיקום שלי|מכאן|מפה|ממני|מאיפה שאני נמצא|מאיפה שאני|מהבית שלי|לידי/g, " "); }
    var t = " " + norm(s) + " ", found = [];
    ALIAS.forEach(function (a) { var re = new RegExp(" (מ|ל|ב|אל |מן |עד )?" + a[0].source.slice(1), "g"); t = t.replace(re, function (m0, pre) { return " " + (pre || "") + a[1].slice(1); }); t = t.replace(re, function (m0, pre) { return " " + (pre || "") + a[1].slice(1); }); });
    var order = nc.map(function (c, i) { return i; }).filter(function (i) { return nc[i].length > 1; }).sort(function (a, b) { return nc[b].length - nc[a].length; });
    order.forEach(function (i) {
      var c = " " + nc[i] + " ", p = -1, pre = "";
      ["מ", "ל", "אל ", "ב", "מן ", "עד ", ""].some(function (x) { var pp = t.indexOf(" " + x + nc[i] + " "); if (pp >= 0) { p = pp; pre = x.trim(); return true; } });
      if (p >= 0) { found.push({ p: p, i: i, pre: pre }); var len = c.length + (pre ? (pre.length + (pre.length > 1 ? 1 : 0)) : 0); t = t.slice(0, p) + " " + Array(len - 1).join("·") + " " + t.slice(p + len); }
    });
    found.sort(function (a, b) { return a.p - b.p; });
    var to = found.filter(function (f) { return f.pre === "ל" || f.pre === "אל" || f.pre === "עד"; })[0];
    var fr = found.filter(function (f) { return f.pre === "מ" || f.pre === "מן"; })[0];
    if (found.length >= 2) {
      if (to && !fr) fr = found.filter(function (f) { return f !== to; })[0];
      if (fr && !to) to = found.filter(function (f) { return f !== fr; })[0];
      if (!fr && !to) { fr = found[0]; to = found[1]; }
    } else if (found.length === 1) {
      if (fr === found[0] && !R.fromLoc) to = null; else { to = found[0]; fr = null; }
    }
    R.from = fr && !R.fromLoc ? fr.i : null; R.to = to ? to.i : null;
    if (R.from != null && R.from === R.to) R.to = null;
    var STOP = /^(מ|ל|אל|עד|דרך|קו|קווים|אוטובוס|אוטובוסים|את|של|ו|ב|שעה|בשעה|איך|אני|רוצה|לנסוע|לצאת|להגיע|מגיעים|מגיע|מה|האפשרויות|אפשרויות|תבדוק|בדוק|לי|הכי|מהר|טוב|טובה|דרך|נסיעה|יש|אפשר|שם|צריך|תגיד|תראה|בבקשה|רכבת|ברכבת|נוסע|לפני|אחרי|עד|סביב|בסביבות|הדרך|הטובה|ביותר|מהיר|מהירה|שאגיע|להיות|נא|יום|ה|כמה|זמן|לוקח|לקחת|האם|או|ואני|שלי|עם|לכיוון|כן|לא)$/;
    // 13.12.2026 (user: "ממרכז זיו בחיפה … לקרית אתא" started at צומת קרית אתא): a place name belongs to the city mention that
    // follows it ("מרכז זיו בחיפה"), or to the side its own prefix says ("ממרכז" = from, "לתחנה" = to). Words of the departure
    // side narrow the departure stops (R.fromWords); the rest narrow the destination stops, as before.
    var fromP = fr && !R.fromLoc ? fr.p : -1, toP = to ? to.p : -1, pos = 0;
    R.words = []; R.fromWords = [];
    t.split(" ").forEach(function (w0) {
      var at = pos; pos += w0.length + 1;
      if (!w0 || /·/.test(w0) || STOP.test(w0) || /^\d+$/.test(w0) || w0.length < 2) return;
      var side = null;
      if (/^מ(?=תחנה|התחנה|תחנת|מרכז|המרכז|קניון|צומת|רחוב|שכונת|בית|כיכר)/.test(w0)) side = "from";
      else if (/^ל(?=תחנה|התחנה|תחנת|מרכז|המרכז|קניון|צומת|רחוב|שכונת|בית|כיכר)/.test(w0)) side = "to";
      else {
        var nf = fromP > at ? fromP : Infinity, nt = toP > at ? toP : Infinity;     // the first city mention after the word
        if (nf < nt) side = "from"; else if (nt < nf) side = "to";
      }
      var w = w0.replace(/^[מל](?=תחנה|התחנה|תחנת|מרכז|המרכז|קניון|צומת|רחוב|שכונת|בית|כיכר)/, "").replace(/^ה(?=..)/, "");
      if (/^(תחנה|תחנת|ת)$/.test(w)) return;
      (side === "from" && fromP >= 0 ? R.fromWords : R.words).push(w);
    });
    return R;
  }

  // "which line am I on?" (user 11.12.2026: "שינסה לזהות באיזה קו אני נמצא… בכמה דקות… באיזה תחנה לרדת"):
  // track = [[lat, lon], …] oldest → newest (GPS while riding); dst = {lat, lon}. Lines that pass the current point AFTER an earlier
  // point of the track (same direction) and later stop near the destination. Returns the best first.
  // opt {day, t}: keep only lines with a trip scheduled at this point now (±); every track point must lie on the line's path.
  function segProj(y, x, k1, k2) {                                   // point vs the straight piece between two stops: {d metres, t 0..1 along it}
    var ay = P.y[k1], ax = P.x[k1], by = P.y[k2], bx = P.x[k2], cs = Math.cos(ay / 1e5 * Math.PI / 180);
    var vx = (bx - ax) * cs, vy = by - ay, wx = (x - ax) * cs, wy = y - ay, L2 = vx * vx + vy * vy, t = L2 ? Math.max(0, Math.min(1, (wx * vx + wy * vy) / L2)) : 0;
    return { d: distLL(y, x, Math.round(ay + vy * t), Math.round(ax + (bx - ax) * t)), t: t };
  }
  // where on line r is the point? best segment between stops lo..hi -> {z, t, d}
  function onLine(r, y, x, lo, hi) {
    var ks = RK[r], best = { d: INF };
    for (var z = Math.max(0, lo); z < Math.min(ks.length - 1, hi); z++) { var q = segProj(y, x, ks[z], ks[z + 1]); if (q.d < best.d) best = { d: q.d, z: z, t: q.t }; }
    return best;
  }
  // "which line am I on?" (user 11.12.2026: "אם אני כבר בתוך האוטובוס הוא צריך לזהות באיזה קו אני… בעוד כמה תחנות אני יורד"):
  // track = [[lat, lon], …] oldest → newest (GPS while riding); dst = {lat, lon}; opt = {day, t} (now) to keep only lines with a trip due here.
  // A line counts when the current point lies on its path, an earlier point of the track lies on it BEHIND (same direction),
  // and every track point lies along it (lines that split at a junction drop out). Then: next stop, drop-off near dst, stops/minutes left.
  function onBoard(track, dst, opt) {
    if (!track.length) return [];
    var cur = track[track.length - 1], cy = Math.round(cur[0] * 1e5), cx = Math.round(cur[1] * 1e5), old = null;
    for (var i = track.length - 2; i >= 0; i--) if (distLL(cy, cx, Math.round(track[i][0] * 1e5), Math.round(track[i][1] * 1e5)) > 150) { old = track[i]; break; }
    var dy = dst ? Math.round(dst.lat * 1e5) : 0, dx = dst ? Math.round(dst.lon * 1e5) : 0, tried = {}, done = {}, out = [];
    around(cy, cx, 1200).forEach(function (a) {
      var L = BYS[a[0]]; if (!L) return;
      for (var q = 0; q < L.length; q += 2) {
        var r = L[q], pos = L[q + 1], ks = RK[r];
        if (done[r] || tried[r + "_" + pos]) continue; tried[r + "_" + pos] = 1;
        var me = onLine(r, cy, cx, pos - 1, pos + 1); if (me.d > 120) continue;          // not on this line's path here
        if (old) { var oy = Math.round(old[0] * 1e5), ox = Math.round(old[1] * 1e5), o = onLine(r, oy, ox, me.z - 25, me.z + 1);
          if (o.d > 250 || o.z > me.z || (o.z === me.z && o.t >= me.t)) continue; }    // came from behind, along the line
        var bad = false;
        for (var ti = 0; ti < track.length - 1 && !bad; ti++) { var w = onLine(r, Math.round(track[ti][0] * 1e5), Math.round(track[ti][1] * 1e5), me.z - 30, me.z + 1); if (w.d > 300) bad = true; }
        if (bad) continue;
        var nx = me.z + 1;                                                             // the stop ahead
        if (me.t < 0.08 && distLL(cy, cx, P.y[ks[me.z]], P.x[ks[me.z]]) < 60) nx = me.z; // standing at a stop
        var off = -1, offW = INF;
        if (dst) for (var j = nx; j < ks.length; j++) { var ww = distLL(dy, dx, P.y[ks[j]], P.x[ks[j]]); if (ww < offW) { offW = ww; off = j; } }
        if (dst && (off < 0 || offW > 2500)) continue;
        var due = null, here = RO[r][me.z] + (RO[r][Math.min(ks.length - 1, me.z + 1)] - RO[r][me.z]) * me.t;
        if (opt && opt.t != null) { var A = RD[r][opt.day], f = first(A, opt.t - here - 25);
          for (; f < A.length && A[f] + here <= opt.t + 12; f++) { var dd = Math.round(opt.t - (A[f] + here)); if (due == null || Math.abs(dd) < Math.abs(due)) due = dd; } }
        done[r] = 1;
        var id = RID[r], m = META ? META(id) : {};
        out.push({ rid: id, num: m.num || "", ag: m.ag || "", type: m.type || 3, head: P.n[ks[ks.length - 1]], sure: !!old, due: due, onD: Math.round(me.d),
          next: P.n[ks[nx]], nextIdx: nx, off: off >= 0 ? P.n[ks[off]] : null, offLL: off >= 0 ? [P.y[ks[off]] / 1e5, P.x[ks[off]] / 1e5] : null,
          offWalk: off >= 0 ? walkMin(offW) : null, stopsLeft: off >= 0 ? off - nx + 1 : null, minLeft: off >= 0 ? Math.max(1, Math.round(RO[r][off] - here)) : null,
          sl: (off >= 0 ? ks.slice(nx, off + 1) : ks.slice(nx, nx + 1)).map(function (k, i) { return [P.n[k], P.y[k] / 1e5, P.x[k] / 1e5, Math.round(RO[r][nx + i] - here)]; }) });
      }
    });
    // a trip of the line must be due here now (when some are); one entry per line number + direction; soonest at the destination first
    if (opt && opt.t != null && out.some(function (c) { return c.due != null; })) out = out.filter(function (c) { return c.due != null; });
    var by = {}; out.forEach(function (c) { var k = c.num + "|" + c.head; if (!by[k] || (c.offWalk || 99) < (by[k].offWalk || 99)) by[k] = c; });
    return Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return ((a.minLeft || 999) + (a.offWalk || 99)) - ((b.minLeft || 999) + (b.offWalk || 99)); }).slice(0, 8);
  }

  // how many of the words are in some stop name of the city (bot.js: which side a follow-up place belongs to)
  function stopsMatch(city, words) {
    var n = 0; (words || []).map(norm).forEach(function (w) { if (w.length < 2) return; for (var j = 0; j < NS; j++) if (P.c[j] === city && norm(P.n[j]).indexOf(w) >= 0) { n++; return; } });
    return n;
  }
  var api = { init: init, shabbat: shabbat, plan: planAny, parseQ: parseQ, norm: norm, onBoard: onBoard, stopsMatch: stopsMatch };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.KavPlan = api;
})(this);
