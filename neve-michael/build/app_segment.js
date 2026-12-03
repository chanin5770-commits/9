  // ---- Mendy's home design + quiz flow (App.tsx 3.12), connected to Supabase ----
  var h = import_react31.default.createElement;
  var Fr = import_react31.default.Fragment;
  var stageBgClean = "./assets/stage-clean.jpg";
  // flame anchor points calibrated to stage-clean.jpg (candle cup tops)
  var HOME_LIGHTS = LIGHT_POS.map((p) => ({ x: p.x, y: 39.4 }));
  var HOME_SHAMASH = { x: SHAMASH_POS.x, y: 34 };
  var GATE_TITLES = ["", "מהו חג החנוכה?", "בית המקדש והמנורה", "גזרות היוונים", "מתתיהו והמכבים", "נס פך השמן", "מצוות הדלקת נרות", "מנהגי חנוכה", "האור שלנו"];
  var STATE_TEXT = { open: "פתוח", not_yet: "עוד לא נפתח", shabbat: "סגור בשבת", locked: "נעול כרגע", empty: "התוכן בהכנה", loading: "טוען..." };
  function errText(e) {
    const c = e && (e.code || e.message) || "";
    if (c.includes("day_closed")) return "השער הזה סגור כרגע.";
    if (c.includes("bad_code")) return "הכינוי או הקוד האישי לא נכונים. בדקו ונסו שוב.";
    if (c.includes("too_many")) return "יותר מדי ניסיונות. נסו שוב בעוד כמה דקות.";
    if (c.includes("bad_nick")) return "הכינוי צריך להיות באורך של 1 עד 20 תווים.";
    if (c.includes("bad_token")) return "צריך להירשם מחדש או להיכנס עם הקוד האישי.";
    return "אין חיבור כרגע. בדקו את האינטרנט ונסו שוב.";
  }
  // One question. The answer is checked on the server but NOT revealed during the round.
  function Answer({ q, onAnswer, num, total, last }) {
    const [picked, setPicked] = (0, import_react31.useState)(null);
    const [seq, setSeq] = (0, import_react31.useState)([]);
    const [busy, setBusy] = (0, import_react31.useState)(false);
    const [err, setErr] = (0, import_react31.useState)("");
    const order = (0, import_react31.useMemo)(() => shuffleStable(q.options, q.id), [q]);
    const isOrder = q.type === "order";
    const canNext = (isOrder ? seq.length === q.options.length : picked !== null) && !busy;
    const next = async () => {
      setBusy(true); setErr("");
      try { const r = await backend.check(q.id, isOrder ? seq : picked); onAnswer(!!r.correct); }
      catch (e) { setErr(errText(e)); setBusy(false); }
    };
    return h("section", { className: "mo-q", "aria-label": `שאלה ${num}` },
      h("p", { className: "mo-qnum" }, "שאלה ", num, " מתוך ", total),
      h("h3", null, q.prompt),
      !isOrder && h("div", { className: "mo-opts" }, (q.type === "mcq" ? order : q.options.map((_2, k) => k)).map((i) =>
        h("button", { type: "button", key: i, disabled: busy, className: `mo-opt ${picked === i ? "is-picked" : ""}`, onClick: () => setPicked(i) }, q.options[i]))),
      isOrder && h("div", { className: "mo-opts" },
        order.map((i) => { const pos = seq.indexOf(i); return h("button", { type: "button", key: i, disabled: busy, className: `mo-opt ${pos >= 0 ? "is-picked" : ""}`,
          onClick: () => setSeq((s) => s.includes(i) ? s.filter((x) => x !== i) : [...s, i]) }, pos >= 0 ? h("b", { className: "mo-pos" }, pos + 1) : null, q.options[i]); }),
        h("p", { className: "mo-hint" }, "לחצו על המאורעות לפי הסדר. לחיצה נוספת מבטלת.")),
      h("button", { type: "button", className: "mo-btn", disabled: !canNext, onClick: next }, busy ? "רגע..." : (last ? "לסיום הסבב" : "לשאלה הבאה")),
      err && h("p", { className: "mo-note", role: "alert" }, err));
  }
  function Quiz({ day, onExit, solved, finish, onTask, taskDone }) {
    const total = day.questions.length;
    const firstRound = day.questions.map((_2, k) => k).filter((k) => !solved.includes(day.questions[k].id));
    const [roundQs, setRoundQs] = (0, import_react31.useState)(firstRound);
    const [i, setI] = (0, import_react31.useState)(0);
    const [wrong, setWrong] = (0, import_react31.useState)([]);
    const [roundEnd, setRoundEnd] = (0, import_react31.useState)(false);
    const [rounds, setRounds] = (0, import_react31.useState)(1);
    const [result, setResult] = (0, import_react31.useState)(null);
    const [popup, setPopup] = (0, import_react31.useState)(true);
    const [busy, setBusy] = (0, import_react31.useState)(false);
    const [err, setErr] = (0, import_react31.useState)("");
    const doFinish = async () => {
      setBusy(true); setErr("");
      try { setResult(await finish()); } catch (e) { setErr(errText(e)); }
      setBusy(false);
    };
    (0, import_react31.useEffect)(() => { if (firstRound.length === 0) doFinish(); }, []);
    (0, import_react31.useEffect)(() => { if (result && typeof window !== "undefined") window.scrollTo(0, 0); }, [result]);
    if (result) {
      const popupEl = popup ? h("div", { className: "mo-popup", role: "alertdialog", "aria-modal": "true", "aria-label": "הודעת הגרלה" },
        h("div", { className: "mo-popup-in" },
          h("h2", null, "כל הכבוד!"),
          h("p", { className: "mo-big" }, "נכנסתם להגרלה היומית"),
          h("button", { type: "button", className: "mo-btn mo-gold", onClick: () => setPopup(false) }, "המשך"))) : null;
      return h("div", null, popupEl,
        h("div", { className: "mo-panel" },
          h("h2", null, "סיימתם את שער ", day.n, "!"),
          h("p", { className: "mo-big" }, "עניתם נכון על כל ", result.total, " השאלות"),
          h("p", null, "המשימה המשפחתית להיום: ", day.task),
          taskDone ? h("p", { className: "mo-bonus" }, "✓ סימנתם שהשלמתם את המשימה המשפחתית. כל הכבוד!")
            : h("button", { type: "button", className: "mo-btn", disabled: busy, onClick: async () => { setBusy(true); setErr(""); try { await onTask(); } catch (e) { setErr(errText(e)); } setBusy(false); } }, "השלמנו את המשימה המשפחתית"),
          h("p", { className: "mo-bonus" }, day.bonus),
          err && h("p", { className: "mo-note", role: "alert" }, err),
          h("h3", null, "חזרה על השאלות והתשובות"),
          (result.summary || []).map((q, k) => h("div", { key: q.id, className: "mo-review-q" },
            h("p", null, h("b", null, k + 1, ". ", q.prompt)),
            h("p", { className: "mo-correct-ans" }, "התשובה הנכונה: ", q.type === "order" ? q.answer.map((x) => q.options[x]).join(" ← ") : q.options[q.answer]),
            h("p", null, q.explanation),
            h("small", null, "מקור: ", q.source))),
          h("button", { type: "button", className: "mo-btn", onClick: onExit }, "חזרה למפת המסע")));
    }
    if (roundQs.length === 0 || (i >= roundQs.length && !roundEnd)) return h("div", { className: "mo-panel" },
      h("p", null, busy ? "מדליקים את הנר..." : ""),
      err && h("p", { className: "mo-note", role: "alert" }, err),
      !busy && err && h("button", { type: "button", className: "mo-btn", onClick: doFinish }, "נסו שוב"));
    if (roundEnd) {
      const solvedNow = day.questions.filter((q, k) => !wrong.includes(k)).length;
      return h("div", { className: "mo-panel" },
        h("h2", null, "שער ", day.n, ": תוצאות סבב ", rounds),
        h("p", { className: "mo-big" }, "צדקתם ב-", solvedNow, " מתוך ", total),
        h("ul", { className: "mo-reslist" }, day.questions.map((q, k) => h("li", { key: q.id, className: wrong.includes(k) ? "no" : "ok" }, "שאלה ", k + 1, ": ", wrong.includes(k) ? "נסו שוב" : "נכון"))),
        h("p", null, "לא נורא, נסה שוב! מה שצדקתם נשמר, ועכשיו רק ", wrong.length, " השאלות שנותרו."),
        h("button", { type: "button", className: "mo-btn mo-gold", onClick: () => { setRoundQs(wrong); setWrong([]); setI(0); setRoundEnd(false); setRounds((r) => r + 1); } }, "לנסות שוב את ", wrong.length, " השאלות"),
        h("button", { type: "button", className: "mo-btn", onClick: onExit }, "חזרה למפת המסע"));
    }
    const qIdx = roundQs[i];
    return h("div", null, h(Answer, { key: `${rounds}-${qIdx}`, q: day.questions[qIdx], num: qIdx + 1, total, last: i + 1 === roundQs.length, onAnswer: (ok) => {
      const w = ok ? wrong : [...wrong, qIdx];
      setWrong(w);
      if (i + 1 === roundQs.length) {
        if (w.length === 0) { setI(i + 1); doFinish(); }
        else setRoundEnd(true);
      } else setI(i + 1);
    } }));
  }
  function App() {
    const now = useNow();
    const [content, setContent] = (0, import_react31.useState)(null);
    const [me, setMe] = (0, import_react31.useState)(null);
    const [meReady, setMeReady] = (0, import_react31.useState)(false);
    const [netErr, setNetErr] = (0, import_react31.useState)("");
    const [community, setCommunity] = (0, import_react31.useState)(null);
    const [view, setView] = (0, import_react31.useState)(() => {
      const q = new URLSearchParams(location.search);
      if (q.has("prizes")) return "prizes";
      if (q.has("launch")) return "launch";
      return "home";
    });
    const [nick, setNick] = (0, import_react31.useState)("");
    const [age, setAge] = (0, import_react31.useState)("");
    const [parent, setParent] = (0, import_react31.useState)(false);
    const [mode, setMode] = (0, import_react31.useState)("register");
    const [code, setCode] = (0, import_react31.useState)("");
    const [busy, setBusy] = (0, import_react31.useState)(false);
    const [formErr, setFormErr] = (0, import_react31.useState)("");
    const loadContent = (0, import_react31.useCallback)(() => backend.content().then((c) => { setContent(c); setNetErr(""); }).catch((e) => setNetErr(errText(e))), []);
    const loadCommunity = (0, import_react31.useCallback)(() => backend.communityLight().then((c) => c && setCommunity(c)), []);
    (0, import_react31.useEffect)(() => {
      loadContent(); loadCommunity();
      backend.resume().then((d) => setMe(d)).catch((e) => setNetErr(errText(e))).finally(() => setMeReady(true));
      const t = setInterval(() => { loadContent(); loadCommunity(); }, 6e4);
      return () => clearInterval(t);
    }, [loadContent, loadCommunity]);
    (0, import_react31.useEffect)(() => { window.scrollTo(0, 0); }, [view]);
    const profile = me && me.profile;
    const progress = me && me.progress || {};
    const tasks = me && me.tasks || {};
    const solved = me && me.correct || [];
    const days = content ? content.days : GATE_TITLES.slice(1).map((t2, k) => ({ n: k + 1, title: t2, lesson: "", bonus: "", task: "", questions: [], state: "loading" }));
    const locked = !!(content && content.shabbat);
    const gateState = (d) => STATE_TEXT[d.state] || "נעול כרגע";
    const ready = meReady;
    const doneCount = Object.keys(progress).length;
    const tasksCount = Object.keys(tasks).length;
    const nextDay = days.find((d) => d.state === "open" && !progress["d" + d.n]);
    const curDay = typeof view === "number" ? days.find((x) => x.n === view) : null;
    const submitRegister = async () => {
      setBusy(true); setFormErr("");
      try { setMe(await backend.register(nick.trim(), age, parent)); loadCommunity(); } catch (e) { setFormErr(errText(e)); }
      setBusy(false);
    };
    const submitCode = async () => {
      setBusy(true); setFormErr("");
      try { setMe(await backend.loginCode(nick.trim(), code.trim())); } catch (e) { setFormErr(errText(e)); }
      setBusy(false);
    };
    const imgStyle = { width: "100%", maxWidth: 560, background: "#fff", borderRadius: 6, marginBottom: 10, display: "block" };
    return h(cu, { lang: "he", dir: "rtl" }, h("div", { className: "mo-root" },
      h("p", { className: "mo-bh" }, 'ב"ה'),
      h("header", { className: "mo-hero", style: { backgroundImage: `linear-gradient(180deg, rgba(8,14,48,.25), rgba(8,14,48,.85)), url(${hero_default})` } },
        h("h1", null, "משימת האור"),
        h("p", { className: "mo-sub" }, "מדליקים את נווה מיכאל!"),
        h("p", { className: "mo-slogan" }, "8 ימים. 80 שאלות. אינסוף רגעים של אור!"),
        h(Countdown, { now })),
      h("nav", { className: "mo-nav", "aria-label": "ניווט" },
        [["home", "מפת המסע"], ["events", "לוח אירועים"], ["rules", "מה צריך לדעת"], ["print", "להדפסה"], ["song", "השיר"], ["org", "למארגנים"]].map(([v, t2]) =>
          h("button", { key: v, type: "button", "aria-current": view === v, onClick: () => setView(v) }, t2))),
      netErr && h("p", { className: "mo-note", role: "alert" }, netErr),
      view === "home" && h(Fr, null,
        ready && !profile && mode === "register" && h("div", { className: "mo-panel" },
          h("h2", null, "מי משחק?"),
          h("label", null, "כינוי", h("input", { value: nick, maxLength: 20, onChange: (e) => setNick(e.target.value), placeholder: "שם פרטי או כינוי" })),
          h("label", null, "קבוצת גיל", h("select", { value: age, onChange: (e) => setAge(e.target.value) },
            h("option", { value: "" }, "בחרו"), h("option", null, "עד גיל 6"), h("option", null, "7 עד 10"), h("option", null, "11 עד 14"), h("option", null, "נוער ומבוגרים"))),
          h("label", { className: "mo-check" }, h("input", { type: "checkbox", checked: parent, onChange: (e) => setParent(e.target.checked) }), " אני הורה, או שהורה אישר לי להשתתף"),
          h("button", { type: "button", className: "mo-btn", disabled: !nick.trim() || !age || !parent || busy, onClick: submitRegister }, busy ? "רגע..." : "מתחילים"),
          formErr && h("p", { className: "mo-note", role: "alert" }, formErr),
          h("small", null, "נשמרים רק כינוי וקבוצת גיל, במאגר מאובטח. הם גלויים רק למארגנים ולא מוצגים למשתתפים אחרים."),
          h("p", null, h("button", { type: "button", className: "mo-back", onClick: () => { setMode("code"); setFormErr(""); } }, "כבר נרשמתם במכשיר אחר? כניסה עם הקוד האישי"))),
        ready && !profile && mode === "code" && h("div", { className: "mo-panel" },
          h("h2", null, "כניסה עם הקוד האישי"),
          h("label", null, "כינוי", h("input", { value: nick, maxLength: 20, onChange: (e) => setNick(e.target.value), placeholder: "הכינוי שנרשמתם איתו" })),
          h("label", null, "קוד אישי", h("input", { value: code, maxLength: 6, dir: "ltr", autoCapitalize: "characters", onChange: (e) => setCode(e.target.value.toUpperCase()), placeholder: "6 תווים" })),
          h("button", { type: "button", className: "mo-btn", disabled: !nick.trim() || code.trim().length !== 6 || busy, onClick: submitCode }, busy ? "רגע..." : "כניסה"),
          formErr && h("p", { className: "mo-note", role: "alert" }, formErr),
          h("p", null, h("button", { type: "button", className: "mo-back", onClick: () => { setMode("register"); setFormErr(""); } }, "חזרה להרשמה"))),
        profile && h("p", { className: "mo-hi" }, "שלום ", profile.nick, "! השלמתם ", doneCount, " מתוך 8 שערים."),
        profile && h("p", { className: "mo-note" }, "הקוד האישי שלכם: ", h("b", { dir: "ltr" }, profile.code), ". שמרו אותו כדי להמשיך מכל מכשיר."),
        locked && h("div", { className: "mo-panel mo-shabbat" }, h("h2", null, "שבת שלום וחנוכה שמח!"), h("p", null, "נמשיך להאיר יחד במוצאי שבת.")),
        h("div", { className: "mo-stage2 mo-stage-home", style: { backgroundImage: `url(${stageBgClean})` } },
          h("nav", { className: "mo-menu2", "aria-label": "תפריט" },
            h("button", { type: "button", className: "mo-menu2-btn", onClick: () => setView("prizes") }, h("span", { "aria-hidden": "true" }, "\u{1F3C6}"), "פרסים"),
            h("button", { type: "button", className: "mo-menu2-btn", onClick: () => setView("events") }, h("span", { "aria-hidden": "true" }, "\u{1F4C5}"), "לוח האירועים"),
            h("button", { type: "button", className: "mo-menu2-btn", onClick: () => setView("sources") }, h("span", { "aria-hidden": "true" }, "\u{1F4D6}"), "ספר המקורות"),
            h("button", { type: "button", className: "mo-menu2-btn", onClick: () => setView("launch") }, h("span", { "aria-hidden": "true" }, "\u{1F3AC}"), "סרטון ההשקה")),
          nextDay && h("div", { className: "mo-scroll2" }, h("b", null, "נר ", ORDINAL[nextDay.n]), h("span", null, SCROLL_DATE[nextDay.n]), h("span", null, SCROLL_DAY[nextDay.n])),
          h(Flame, { x: HOME_SHAMASH.x, y: HOME_SHAMASH.y, big: true }),
          [1, 2, 3, 4, 5, 6, 7, 8].filter((k) => progress["d" + k]).map((k) => h(Flame, { key: k, x: HOME_LIGHTS[k - 1].x, y: HOME_LIGHTS[k - 1].y })),
          nextDay && profile && h("button", { type: "button", className: "mo-cta2", onClick: () => setView(nextDay.n) }, "לחצו והדליקו את הנר ה", ORDINAL[nextDay.n], "! ", h("span", { "aria-hidden": "true" }, "\u{1F446}")),
          nextDay && !profile && ready && h("button", { type: "button", className: "mo-cta2", disabled: true }, "כדי להדליק את הנר ה", ORDINAL[nextDay.n], ",", h("br"), "נרשמים למעלה ומתחילים"),
          !nextDay && doneCount === 8 && h("button", { type: "button", className: "mo-cta2", disabled: true }, "כל שמונה הנרות דולקים. כל הכבוד!"),
          !nextDay && doneCount < 8 && !locked && h("button", { type: "button", className: "mo-cta2", disabled: true }, content && days.some((d) => d.state === "open") ? "השער של היום הושלם. ניפגש מחר!" : "השערים נפתחים ביום שישי 4.12"),
          !nextDay && doneCount < 8 && locked && h("button", { type: "button", className: "mo-cta2", disabled: true }, "סגור לכבוד שבת. ניפגש במוצאי שבת!"),
          h("p", { className: "mo-strip2" }, "זוהי המחשה דיגיטלית בלבד ואינה מחליפה את מצוות הדלקת נרות חנוכה בבית")),
        h("p", { className: "mo-community" }, "מד האור הקהילתי: ",
          community ? `${community.candles} נרות כבר דלקו בנווה מיכאל, בזכות ${community.participants} משתתפים!` : "טוען..."),
        doneCount === 8 && h("button", { type: "button", className: "mo-btn mo-gold", onClick: () => setView("cert") }, "התעודה שלי: שגריר האור"),
        h("div", { className: "mo-gates" }, days.map((d) => {
          const st = gateState(d);
          const open = d.state === "open";
          const done = progress["d" + d.n];
          return h("button", { type: "button", key: d.n, className: `mo-gate ${open ? "is-open" : "is-locked"}`, disabled: !open || !profile, onClick: () => setView(d.n) },
            h("span", { className: "mo-gn" }, "יום ", d.n),
            h("strong", null, d.title || GATE_TITLES[d.n]),
            h("span", { className: "mo-st" }, done ? "הושלם ✓" : st));
        })),
        locked && h("p", { className: "mo-note" }, "השערים סגורים בשבת. הם נפתחים שוב במוצאי שבת."),
        !profile && ready && h("p", { className: "mo-note" }, "כדי להיכנס לשערים צריך קודם להירשם למעלה.")),
      typeof view === "number" && curDay && h("div", null,
        h("button", { type: "button", className: "mo-back", onClick: () => setView("home") }, "חזרה למפה"),
        h("h2", null, "שער ", view, ": ", curDay.title),
        h(Menorah, { lit: view }),
        h("div", { className: "mo-panel" }, h("p", null, curDay.lesson)),
        h(Quiz, { key: view, day: curDay, solved, onExit: () => setView("home"), taskDone: !!tasks["d" + view],
          onTask: async () => { await backend.task(view); setMe((m) => ({ ...m, tasks: { ...m.tasks, ["d" + view]: true } })); },
          finish: async () => {
            const r = await backend.finish(view);
            setMe((m) => ({ ...m, progress: { ...m.progress, ["d" + view]: { score: r.score, total: r.total } }, lit: { ...m.lit, ["d" + view]: true } }));
            loadCommunity();
            return r;
          } })),
      view === "cert" && h("div", { className: "mo-certview" },
        h("button", { type: "button", className: "mo-back", onClick: () => setView("home") }, "חזרה למפה"),
        h("div", { className: "mo-stage mo-stage-final" }, h(MoshavScene, { level: 8 }), h(BigMenorah, { night: 8, newLit: true })),
        h("div", { className: "mo-panel mo-celebrate" }, h("h2", null, "בזכותכם נווה מיכאל מלא באור!"), h("p", { className: "mo-big" }, "שמונה ימים של למידה, שמחה ומעשים טובים!")),
        h(Certificate, { name: profile?.nick ?? "", tasks: tasksCount }),
        h("p", { className: "mo-note" }, "אפשר לצלם מסך של התעודה. ההורדה מהאתר חסומה."),
        h("p", { className: "mo-disclaimer" }, "מדובר בהמחשה דיגיטלית בלבד, שאינה מחליפה את מצוות הדלקת נרות חנוכה בבית.")),
      view === "print" && h("div", { className: "mo-print" },
        h("h2", null, "להדפסה"),
        h("p", null, "לחצו והחזיקו על התמונה כדי לשמור אותה, ואז הדפיסו בגודל A4."),
        [["פספורט האור", passport_default], ["תעודת הוקרה", certificate_default], ["תבנית סביבון לגזירה", dreidel_default], ["דף ניקוד לאליפות הסביבונים", scoresheet_default], ["מדליות", medals_default]].map(([t2, src]) =>
          h("div", { key: t2, className: "mo-panel" }, h("h3", null, t2), h("img", { src, alt: t2, style: { width: "100%", maxWidth: 520, background: "#fff", borderRadius: 6 } })))),
      view === "song" && h("div", { className: "mo-song" },
        h("h2", null, "משימת האור: השיר"),
        h("div", { className: "mo-panel" }, h("audio", { controls: true, preload: "metadata", src: song_default, style: { width: "100%" }, "aria-label": "השיר משימת האור" })),
        h("div", { className: "mo-panel" }, SONG.split("\n\n").map((blk, i) => {
          const ls = blk.split("\n");
          return h("p", { key: i, dir: "rtl", style: { textAlign: "right" } },
            h("b", { dir: "ltr", style: { display: "block", textAlign: "right" } }, ls[0]),
            ls.slice(1).map((l, j) => h(Fr, { key: j }, l, h("br"))));
        }))),
      view === "sources" && h("div", { className: "mo-print" },
        h("h2", null, "ספר המקורות"),
        h("p", null, "חוברת המקורות המלאה, כולל התשובות לכל שאלות החידון. לחצו והחזיקו על תמונה כדי לשמור."),
        h("div", { className: "mo-panel" }, ORG[3].imgs.map((src, i) => h("img", { key: i, src, alt: "ספר המקורות, עמוד " + (i + 1), loading: "lazy", style: imgStyle })))),
      view === "org" && h("div", { className: "mo-print" },
        h("h2", null, "למארגנים"),
        h("p", null, "חומרי הארגון, בצורת תמונות. כל החומרים בטיוטה עד אישור המארגן. לחצו והחזיקו על תמונה כדי לשמור."),
        h("p", null, h("a", { className: "mo-btn", href: "admin.html", style: { display: "inline-flex", alignItems: "center", textDecoration: "none" } }, "כניסת מנהלים")),
        ORG.map((g) => h("div", { key: g.title, className: "mo-panel" },
          h("h3", null, g.title),
          g.note && h("p", null, g.note),
          g.imgs.map((src, i) => h("img", { key: i, src, alt: g.title + ", " + (i + 1), loading: "lazy", style: imgStyle }))))),
      view === "prizes" && h("div", { className: "mo-panel" }, h("h2", null, "פרסים"), h("p", null, "בכל יום מתקיימת הגרלה בין כל מי שענה נכון על כל 10 השאלות של אותו יום. הפרסים יוכרזו בקרוב, בכפוף לאישור המארגן.")),
      view === "launch" && h("div", { className: "mo-panel" }, h("h2", null, "סרטון ההשקה"), h("p", null, "סרטון ההשקה יועלה כאן בקרוב. בינתיים אפשר לשמוע את השיר בלשונית \"השיר\".")),
      view === "events" && h("div", { className: "mo-events" },
        h("h2", null, 'לוח האירועים, חנוכה תשפ"ז'),
        events.map((e) => h("article", { key: e.n, className: "mo-ev" },
          h("div", null, h("b", null, e.date), h("span", null, e.title)),
          h("p", null, e.what),
          h("small", null, e.where))),
        h("p", { className: "mo-note" }, "ההדלקות בבית העם בערך בשעה 17:30. השעות הסופיות, ובמוצאי שבת שעה מאוחרת יותר, ימסרו בקרוב."),
        h("p", { className: "mo-note" }, "מוצאי שבת 12.12: סיום והגרלה מסכמת, בכפוף לאישור המארגן.")),
      view === "rules" && h("div", { className: "mo-rules" },
        h("h2", null, "הדלקת נרות חנוכה"),
        h("ul", null,
          h("li", null, "מדליקים נר אחד בלילה הראשון ומוסיפים נר בכל לילה, ועוד שמש. בלילה השמיני: 8 נרות ושמש."),
          h("li", null, "נר ראשון: שישי 4.12, לפני כניסת שבת והדלקת נרות שבת. נר שני: מוצאי שבת 5.12, אחרי צאת שבת והבדלה. מנר שלישי: בשקיעה, בערך 16:40 בישראל."),
          h("li", null, "מדליקים בנרות של אש, לא בנורות חשמל. מהודר בשמן זית או בנרות שעווה."),
          h("li", null, 'מדליקים במקום בטוח באחד הפתחים בבית, מול המזוזה. החנוכייה בגובה של יותר מ-24 ס"מ מהרצפה, ובמידת האפשר עד 80 ס"מ.'),
          h("li", null, 'הדלקה: מברכים שתי ברכות, ובלילה הראשון מוסיפים "שהחיינו". אחרי ההדלקה אומרים "הנרות הללו".')),
        h("p", { className: "mo-note" }, 'הדלקת האש בידי מבוגר בלבד. מקור: בית חב"ד, ', h("bdi", null, "he.chabad.org/library/article_cdo/aid/4970454"))),
      h("footer", { className: "mo-foot" }, "נשמרים רק כינוי, קבוצת גיל והתקדמות, במאגר מאובטח. אפשר להמשיך מכל מכשיר עם הקוד האישי. הגרלות ופרסים: בכפוף לאישור המארגן.")
    ));
  }

