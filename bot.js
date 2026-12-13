// The trip-planner chat on kol-toda.co.il/kavim/ (user's request 11.12.2026). Engine: planner.js (KavPlan), data: data/plan.json.
(function () {
  "use strict";
  var IDX = null, PLAN = null, META = {}, LOADING = null, LOC = null, LAST = null, CTX = null;
  var DAYL = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
  var COLORS = { "אגד": "#1E8C45", "דן": "#1B5FAA", "קווים": "#D9801A", "אלקטרה אפיקים": "#6A3FA0", "סופרבוס": "#C0392B", "נתיב אקספרס": "#2C7A8C", "מטרופולין": "#E26A16", "אקסטרה": "#8E2D5A", "רכבת ישראל": "#3B4A9A", "בית שמש אקספרס": "#B8860B", "תנופה": "#0E8F83", "גלים": "#2E86C1", "אלקטרה אפיקים תחבורה": "#6A3FA0" };
  var log = document.getElementById("blog"), bq = document.getElementById("bq");
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  function clk(m) { m = ((m % 1440) + 1440) % 1440; return ("0" + Math.floor(m / 60)).slice(-2) + ":" + ("0" + m % 60).slice(-2); }
  function dur(m) { var h = Math.floor(m / 60), r = m % 60; return h ? (h === 1 ? "שעה" : h === 2 ? "שעתיים" : h + " שעות") + (r ? " ו-" + r + " דק'" : "") : r + " דק'"; }
  function chTxt(n) { return n === 0 ? "בלי החלפות" : n === 1 ? "החלפה אחת" : n + " החלפות"; }
  function scroll(e) { try { e.scrollIntoView({ behavior: "smooth", block: "nearest" }); } catch (x) {} }

  function load() {
    if (LOADING) return LOADING;
    LOADING = Promise.all([fetch("data/index.json").then(function (r) { return r.json(); }), fetch("data/plan.json").then(function (r) { return r.json(); })]).then(function (a) {
      IDX = a[0]; PLAN = a[1];
      IDX.routes.forEach(function (r) { META[r[0]] = { num: r[1], ag: IDX.agencies[r[2]], type: r[10] }; });
      IDX.nc = IDX.cities.map(KavPlan.norm);
      KavPlan.init(PLAN, function (id) { return META[id] || {}; });
    });
    LOADING.catch(function () { LOADING = null; });
    return LOADING;
  }
  function say(who, content) {
    var m = el("div", "bm " + who);
    if (typeof content === "string") m.textContent = content; else m.appendChild(content);
    log.appendChild(m); scroll(m); return m;
  }
  function btn(txt, fn) { var b = el("button", "chip", txt); b.type = "button"; b.onclick = fn; return b; }

  function ask(text, extra) {
    text = (text || "").trim(); if (!text) return;
    if (!extra || !extra.silent) say("u", text);
    try { history.replaceState(null, "", "#ask=" + encodeURIComponent(text)); } catch (e) {}
    var wait = IDX ? null : say("b", "⏳ טוען את לוח הזמנים של כל הארץ (פעם אחת, כמה שניות)…");
    load().then(function () {
      if (wait) wait.remove();
      answer(text, extra || {});
    }).catch(function () { if (wait) wait.textContent = "לא הצלחתי לטעון את לוח הזמנים. נסו לרענן את הדף."; });
  }

  // 13.12.2026 (user: "כך תוכל ללמוד מהטעויות"): every question and what the planner understood and answered goes to kol-bot
  // /notes as game "kavim-log" (read with torah-game/notes/notes_tool.py list --all --game kavim-log; the nightly notes check skips it).
  // No name and no location of the asker. Fire and forget.
  function logQ(text, R, res, ex) {
    try {
      if (ex && ex.silent) return;                      // the buttons under an answer ("later", "arrive by") – not a new question
      var C = IDX.cities, L = (res && res.list) || [], rec = L.filter(function (a) { return a.rec; })[0] || L[0], f = rec && rec.legs.filter(function (l) { return !l.walk; })[0];
      var info = "מ: " + (R.fromLoc ? "המקום שלי" : (R.from != null ? C[R.from] : "?")) + (R.fromWords && R.fromWords.length ? " (" + R.fromWords.join(" ") + ")" : "") +
        " | אל: " + (R.to != null ? C[R.to] : "?") + (R.words && R.words.length ? " (" + R.words.join(" ") + ")" : "") +
        " | " + (R.dayRel ? "בעוד " + R.dayRel + " ימים" : "היום") + " " + clk(R.t) + (R.timeSet ? "" : " (בלי שעה)") + (R.arriveBy ? " להגיע עד" : "") +
        " | " + (res ? (res.err ? "שגיאה: " + res.err : L.length + " תוצאות" + (f ? "; המלצה: קו " + f.num + " " + clk(f.dep) + " מ" + f.from + " → " + clk(rec.arr) : "")) : "לא הובן");
      fetch("https://kol-bot.kol-bot.workers.dev/notes", { method: "POST", headers: { "Content-Type": "application/json" }, keepalive: true,
        body: JSON.stringify({ game: "kavim-log", page: "kavim", text: String(text).slice(0, 500), item_text: info.slice(0, 600) }) }).catch(function () {});
    } catch (e) { /* never in the reader's way */ }
  }

  // 13.12.2026 (user: "הוא לא זוכר את השאלה הקודמת… זה כמו שאלה חדשה"): a short follow-up completes the last question.
  // After "מאיפה יוצאים?" a city is the departure; after "לאן?" it is the destination; after an answer, a place
  // ("מרכז זיו", "בבר יהודה בחיפה"), a time ("ובשעה 3?") or a day ("ומחר?") changes only that part. Kept 20 minutes.
  function follow(R, text, now) {
    var C = CTX && Date.now() - CTX.at < 20 * 60000 ? CTX : null;
    if (!C || (R.from != null && R.to != null) || (R.fromLoc && R.to != null)) return;
    var P0 = C.R, nCity = (R.from != null ? 1 : 0) + (R.to != null ? 1 : 0), ws = (R.fromWords || []).concat(R.words || []);
    var dayWord = /היום|עכשיו|מחר|מחרתיים|יום |בשבת|בשישי|מוצ/.test(text);
    if (!nCity && !ws.length && !R.timeSet && !dayWord && !R.fromLoc) return;          // "תודה" – not a follow-up
    function keepTime() {
      if (!R.timeSet) { R.t = P0.t; R.timeSet = P0.timeSet; R.arriveBy = P0.arriveBy; }
      if (!dayWord) { R.day = P0.day; R.dayRel = P0.dayRel; }
    }
    if (C.ask === "from" && P0.to != null) {                        // answer to "מאיפה יוצאים?"
      if (R.fromLoc) { R.to = P0.to; R.words = P0.words; keepTime(); return; }
      if (nCity === 1) { var c1 = R.to != null ? R.to : R.from; R.from = c1; R.fromWords = ws; R.to = P0.to; R.words = P0.words; keepTime(); }
      return;
    }
    if (C.ask === "to" && P0.from != null) {                        // answer to "לאן נוסעים?"
      if (nCity === 1) { R.to = R.to != null ? R.to : R.from; R.words = ws; R.from = P0.from; R.fromWords = P0.fromWords; keepTime(); }
      return;
    }
    if (P0.to == null || (P0.from == null && !P0.fromLoc)) return;
    var from = P0.from, fromLoc = P0.fromLoc, to = P0.to, fW = P0.fromWords || [], tW = P0.words || [];
    if (R.fromLoc) { fromLoc = true; from = null; fW = []; }
    if (nCity === 1) {
      var city = R.to != null ? R.to : R.from;
      if (city === P0.from) fW = ws;                                // "מרכז זיו בחיפה" – the departure city: a place in it
      else if (city === P0.to) tW = ws;
      else if (R.from != null) { from = city; fromLoc = false; fW = ws; }   // "ומנשר?" – another departure city
      else { to = city; tW = ws; }                                  // "ולנשר?" – another destination
    } else if (ws.length) {
      var w0 = text.trim().replace(/^ו/, "");
      var toSide = /^ל/.test(w0) ? true : /^מ/.test(w0) ? false : null;
      if (toSide === null) {
        var mt = KavPlan.stopsMatch(to, ws), mf = fromLoc ? 0 : KavPlan.stopsMatch(from, ws);
        toSide = mt >= mf;
      }
      if (toSide) tW = ws; else fW = ws;
    }
    R.from = from; R.fromLoc = fromLoc; R.to = to; R.fromWords = fW; R.words = tW;
    keepTime();
  }

  function answer(text, ex) {
    var now = new Date(), R = KavPlan.parseQ(text, IDX.cities, now, IDX.nc);
    if (ex.fromLoc) R.fromLoc = true;
    if (ex.from != null) R.from = ex.from;
    if (ex.t != null) { R.t = ex.t; R.timeSet = true; }
    if (ex.arriveBy != null) R.arriveBy = ex.arriveBy;
    if (ex.day != null) { R.day = ex.day; R.dayRel = (ex.day - now.getDay() + 7) % 7; }
    if (!ex.silent) follow(R, text, now);
    if (R.to == null) {
      logQ(text, R, null, ex);
      if (R.from != null) CTX = { R: R, ask: "to", at: Date.now() };
      var box = el("div"); box.appendChild(el("div", null, R.from != null ? "לאן נוסעים מ" + IDX.cities[R.from] + "? כתבו למשל: \"מ" + IDX.cities[R.from] + " לירושלים מחר ב-8\"." : "לא הבנתי לאן נוסעים. כתבו שם של עיר או ישוב, למשל: \"מקרית אתא לבני ברק בשעה 9\"."));
      say("b", box); return;
    }
    if (R.from == null && !R.fromLoc) {
      logQ(text, R, null, ex);
      CTX = { R: R, ask: "from", at: Date.now() };
      var b2 = el("div"); b2.appendChild(el("div", null, "מאיפה יוצאים ל" + IDX.cities[R.to] + "?"));
      var act = el("div", "bact");
      act.appendChild(btn("📍 מהמקום שלי", function () { ask(text, { fromLoc: true, silent: true }); }));
      var ata = IDX.nc.indexOf(KavPlan.norm("קרית אתא"));
      if (ata >= 0 && ata !== R.to) act.appendChild(btn("מקרית אתא", function () { ask(text, { from: ata, silent: true }); }));
      b2.appendChild(act); b2.appendChild(el("div", "small", "אפשר גם לכתוב: \"מ<עיר> ל" + IDX.cities[R.to] + "\"."));
      say("b", b2); return;
    }
    if (R.fromLoc && !LOC) {
      var w = say("b", "📍 מאתר את המקום שלך…");
      if (!navigator.geolocation) { w.textContent = "הדפדפן לא נותן לבדוק מיקום. כתבו מאיזו עיר יוצאים."; return; }
      navigator.geolocation.getCurrentPosition(function (p) { LOC = { lat: p.coords.latitude, lon: p.coords.longitude }; w.remove(); answer(text, ex); },
        function () { w.textContent = "לא קיבלתי מיקום (צריך לאשר בדפדפן). כתבו מאיזו עיר יוצאים, למשל \"מקרית אתא\"."; }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 120000 });
      return;
    }
    var date = new Date(now.getTime() + R.dayRel * 864e5), shab = R.day >= 5 ? KavPlan.shabbat(date) : null;
    var q = { fromCity: R.fromLoc ? null : R.from, loc: R.fromLoc ? LOC : null, toCity: R.to, words: R.words, fromWords: R.fromWords, day: R.day, t: R.t, arriveBy: R.arriveBy, shab: shab, date: date };
    var res = KavPlan.plan(q);
    logQ(text, R, res, ex);
    CTX = { R: R, ask: null, at: Date.now() };
    LAST = { text: text, R: R, q: q };
    render(res, R, q, text, ex);
  }

  function render(res, R, q, text, ex) {
    var box = el("div"), fromN = R.fromLoc ? "המקום שלך" : IDX.cities[R.from], toN = IDX.cities[R.to];
    var dayTxt = R.dayRel === 0 ? "היום" : R.dayRel === 1 ? "מחר" : "ביום " + DAYL[R.day];
    var head = el("div"); head.innerHTML = "<b>מ" + esc(fromN) + " ל" + esc(toN) + "</b> · " + dayTxt + " · " + (R.arriveBy ? "להגיע עד " : (R.timeSet ? "לצאת מ-" : "מעכשיו, ")) + clk(R.t);
    box.appendChild(head);
    if (res.err) { box.appendChild(el("div", null, res.err === "nosrc" ? "לא מצאתי תחנות ליד המקום שלך. כתבו מאיזו עיר יוצאים." : "לא מצאתי תחנות ב" + toN + ".")); say("b", box); return; }
    if (res.moved) box.appendChild(el("div", "small", (R.day === 5 || R.day === 6 ? "🕯️ בשבת לא נוסעים, ו" : "") + dayTxt + " כבר אין נסיעה מתאימה. הנה האפשרויות ביום " + DAYL[res.movedDay] + (res.movedDay === 6 ? " (במוצאי שבת)" : "") + ":"));
    else if (q.shab && R.day === 6) box.appendChild(el("div", "small", "🕯️ בשבת: רק נסיעות שיוצאות אחרי צאת השבת (בערך " + clk(q.shab.sat) + ")."));
    else if (q.shab && R.day === 5) box.appendChild(el("div", "small", "🕯️ ביום שישי: רק נסיעות שמגיעות לפני כניסת השבת (בערך " + clk(q.shab.fri) + ")."));
    var L = res.list || [];
    if (!L.length) {
      box.appendChild(el("div", null, R.arriveBy ? "לא מצאתי דרך להגיע עד " + clk(R.t) + ". נסו שעה מאוחרת יותר." : "לא מצאתי נסיעה עם עד 2 החלפות. נסו שעה אחרת, או יעד קרוב (עיר גדולה ליד)."));
      say("b", box); return;
    }
    if (res.fromNarrowed) box.appendChild(el("div", "small", "יציאה מהתחנות ב" + IDX.cities[R.from] + " שמתאימות ל\"" + R.fromWords.join(" ") + "\"."));
    if (res.narrowed) box.appendChild(el("div", "small", "חיפשתי עד התחנות ב" + toN + " שמתאימות ל\"" + R.words.join(" ") + "\"."));
    var rec = L.filter(function (a) { return a.rec; })[0];
    if (rec) {
      var f = rec.legs.filter(function (l) { return !l.walk; })[0];
      var rb = el("div", "rec");
      rb.innerHTML = "✅ <b>ההמלצה שלי:</b> " + (R.fromLoc && rec.leave < rec.dep ? "לצאת מהמקום שלך ב-" + clk(rec.leave) + ", " : "") + "לעלות ב-<b>" + clk(f.dep) + "</b> על " + (f.type === 2 ? "הרכבת" : "קו <b>" + esc(f.num) + "</b>") + " בתחנה \"" + esc(f.from) + "\", ולהגיע ב-<b>" + clk(rec.arr) + "</b> (" + dur(rec.arr - rec.leave) + ", " + chTxt(rec.ch) + ")." + (rec.tight ? " ⚠️ יש בה החלפה עם מרווח קטן – פרטים למטה." : "");
      box.appendChild(rb);
    }
    L.forEach(function (a) { box.appendChild(option(a, R)); });
    var act = el("div", "bact");
    var lastDep = Math.max.apply(null, L.map(function (a) { return a.dep; }));
    if (!R.arriveBy) act.appendChild(btn("⏩ אפשרויות מאוחרות יותר", function () { ask(text, { silent: true, t: (lastDep % 1440) + 1, from: R.from, fromLoc: R.fromLoc, day: res.moved ? res.movedDay : R.day, arriveBy: false }); }));
    if (R.timeSet) act.appendChild(btn(R.arriveBy ? "🔁 לצאת בשעה " + clk(R.t) + " (לא להגיע)" : "🔁 להגיע עד " + clk(R.t), function () { ask(text, { silent: true, from: R.from, fromLoc: R.fromLoc, t: R.t, day: R.day, arriveBy: !R.arriveBy }); }));
    act.appendChild(btn("🔗 העתקת קישור לתשובה", function () { var u = location.origin + location.pathname + "#ask=" + encodeURIComponent(text); try { navigator.clipboard.writeText(u); this.textContent = "✔ הקישור הועתק"; } catch (e) { prompt("הקישור:", u); } }));
    box.appendChild(act);
    box.appendChild(el("div", "small", "לפי הלוח הרשמי של משרד התחבורה לשבוע הזה. לא כולל עיכובים ופקקים, ובחגים הלוח שונה. נוסעים מהעיר כולה: המתכנן בוחר את התחנה הכי טובה בה. כדי להגיע לתחנה מסוימת, כתבו את שמה (למשל: \"לירושלים תחנה מרכזית\")."));
    say("b", box);
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function option(a, R) {
    var o = el("div", "op" + (a.rec ? " best" : "")), h = el("div", "oh");
    var tm = el("span", "tm"); tm.innerHTML = clk(a.leave) + " <small style='font-weight:400;color:#4d5d6e'>עד</small> " + clk(a.arr);
    h.appendChild(tm);
    var du = el("span", "du", dur(a.arr - a.leave) + " · " + chTxt(a.ch)); h.appendChild(du);
    if (a.rec) h.appendChild(el("span", "tg g", "⭐ מומלץ"));
    if (a.tags.indexOf("fast") >= 0) h.appendChild(el("span", "tg", "⚡ מגיע הכי מוקדם"));
    if (a.tags.indexOf("short") >= 0) h.appendChild(el("span", "tg", "⏱️ הכי קצר"));
    if (a.ch === 0) h.appendChild(el("span", "tg g", "🙂 ישיר"));
    if (a.tight) h.appendChild(el("span", "tg r", "⚠️ מרווח קטן"));
    var ls = el("span", "ls");
    a.legs.forEach(function (l, i) {
      if (l.walk) { if (l.min >= 3) ls.appendChild(el("span", "w", "🚶" + l.min)); return; }
      if (ls.childNodes.length) ls.appendChild(el("span", "w", "‹"));
      var n = el("span", "n", (l.type === 2 ? "🚆 " : "") + (l.num || "רכבת")); n.style.background = COLORS[l.ag] || "#0E6BA8"; ls.appendChild(n);
    });
    h.appendChild(ls); o.appendChild(h);
    var d = el("div", "od");
    a.legs.forEach(function (l) {
      if (l.walk) { d.appendChild(el("div", "wt", "🚶 הליכה " + l.min + " דק' " + (l.start ? "לתחנה \"" + l.to + "\"" : l.from === l.to ? "לתחנה השנייה של \"" + l.to + "\" (בצד השני)" : "מ\"" + l.from + "\" ל\"" + l.to + "\""))); return; }
      if (l.slack != null) {
        var wt = el("div", "wt" + (l.tight ? " bad" : ""), l.tight ? "⚠️ מרווח קטן להחלפה: " + Math.max(0, l.slack) + " דק' בלבד. אם הקודם מתעכב, אפשר לפספס" + (l.next != null ? " (ואז הבא ב-" + clk(l.next) + ")" : "") + "." : "⏳ מרווח " + l.slack + " דק' להחלפה" + (l.slack - l.need >= 6 ? " – נוח גם אם יש עיכוב קטן" : ""));
        d.appendChild(wt);
      }
      var x = el("div"); x.innerHTML = (l.type === 2 ? "🚆 <b>רכבת</b>" : "🚌 <b>קו " + esc(l.num) + "</b>") + " <span class='wt'>(" + esc(l.ag) + ", לכיוון " + esc(l.head) + ")</span><br>" +
        "<b>" + clk(l.dep) + "</b> עולים ב\"" + esc(l.from) + "\" ← <b>" + clk(l.arr) + "</b> יורדים ב\"" + esc(l.to) + "\" <span class='wt'>(" + l.stops + " תחנות)</span>" +
        (l.next != null ? "<br><span class='wt'>אם מפספסים: הקו הבא באותה תחנה ב-" + clk(l.next) + "</span>" : "");
      d.appendChild(x);
    });
    o.appendChild(d);
    h.onclick = function () { o.classList.toggle("open"); };
    if (a.rec) o.classList.add("open");
    return o;
  }

  document.getElementById("bform").onsubmit = function (e) { e.preventDefault(); var t = bq.value; bq.value = ""; ask(t); };
  var bex = document.getElementById("bex");
  ["מקרית אתא לירושלים מחר בשעה 8", "מקרית אתא לבני ברק עכשיו", "מקרית אתא לתל אביב להגיע עד 10:00", "מקרית אתא לצפת במוצאי שבת", "מהמקום שלי לחיפה מרכזית המפרץ"].forEach(function (t) {
    bex.appendChild(btn(t, function () { ask(t); }));
  });
  // warm up quietly when the person starts typing
  bq.addEventListener("focus", function () { load(); }, { once: true });
  var m = location.hash.match(/ask=([^&]*)/);
  if (m) { try { ask(decodeURIComponent(m[1])); } catch (e) {} }
})();
