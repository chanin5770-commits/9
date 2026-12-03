  // ---- Supabase-connected app (Question / Quiz / App) ----
  var h = import_react31.default.createElement;
  var Fr = import_react31.default.Fragment;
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
  function Question({ q: q2, onDone, num, total }) {
    const [picked, setPicked] = (0, import_react31.useState)(null);
    const [seq, setSeq] = (0, import_react31.useState)([]);
    const [res, setRes] = (0, import_react31.useState)(null);
    const [busy, setBusy] = (0, import_react31.useState)(false);
    const [err, setErr] = (0, import_react31.useState)("");
    const checked = res !== null;
    const order = (0, import_react31.useMemo)(() => shuffleStable(q2.options, q2.id), [q2]);
    const isOrder = q2.type === "order";
    const correct = !!(res && res.correct);
    const ans = res ? res.answer : null;
    const canCheck = (isOrder ? seq.length === q2.options.length : picked !== null) && !busy;
    const check = async () => {
      setBusy(true); setErr("");
      try { setRes(await backend.check(q2.id, isOrder ? seq : picked)); } catch (e) { setErr(errText(e)); }
      setBusy(false);
    };
    return h("section", { className: "mo-q", "aria-label": `שאלה ${num}` },
      h("p", { className: "mo-qnum" }, "שאלה ", num, " מתוך ", total),
      h("h3", null, q2.prompt),
      !isOrder && h("div", { className: "mo-opts" }, (q2.type === "mcq" ? order : q2.options.map((_2, k3) => k3)).map((i) => h("button", {
        key: i, type: "button", disabled: checked || busy,
        className: `mo-opt ${picked === i ? "is-picked" : ""} ${checked && i === ans ? "is-right" : ""} ${checked && picked === i && i !== ans ? "is-wrong" : ""}`,
        onClick: () => setPicked(i)
      }, q2.options[i]))),
      isOrder && h("div", { className: "mo-opts" },
        order.map((i) => {
          const pos = seq.indexOf(i);
          return h("button", { key: i, type: "button", disabled: checked || busy, className: `mo-opt ${pos >= 0 ? "is-picked" : ""}`,
            onClick: () => setSeq((s) => s.includes(i) ? s.filter((x2) => x2 !== i) : [...s, i]) },
            pos >= 0 ? h("b", { className: "mo-pos" }, pos + 1) : null, q2.options[i]);
        }),
        h("p", { className: "mo-hint" }, "לחצו על המאורעות לפי הסדר. לחיצה נוספת מבטלת.")),
      !checked && h("button", { type: "button", className: "mo-btn", disabled: !canCheck, onClick: check }, busy ? "בודקים..." : "בדיקה"),
      err && h("p", { className: "mo-note", role: "alert" }, err),
      checked && h("div", { className: `mo-fb ${correct ? "ok" : "no"}`, role: "status" },
        h("strong", null, correct ? "נכון! נר נוסף נדלק." : "כמעט. התשובה הנכונה מסומנת בהסבר."),
        !correct && isOrder && Array.isArray(ans) && h("p", null, "הסדר הנכון: ", ans.map((i) => q2.options[i]).join(" ← ")),
        !correct && !isOrder && h("p", null, "התשובה: ", q2.options[ans]),
        h("p", null, res.explanation),
        h("small", null, "מקור: ", res.source),
        h("button", { type: "button", className: "mo-btn", onClick: () => onDone(correct) }, num === total ? "לסיום" : "לשאלה הבאה"))
    );
  }
  function Quiz({ day, onExit, save, taskDone, onTask }) {
    const [i, setI] = (0, import_react31.useState)(0);
    const [result, setResult] = (0, import_react31.useState)(null);
    const [err, setErr] = (0, import_react31.useState)("");
    const [busy, setBusy] = (0, import_react31.useState)(false);
    const finish = async () => {
      setBusy(true); setErr("");
      try { setResult(await save()); } catch (e) { setErr(errText(e)); }
      setBusy(false);
    };
    if (result) return h("div", { className: "mo-panel" },
      h("h2", null, "סיימתם את שער ", day.n),
      h(Menorah, { lit: Math.round(result.score / result.total * 8) }),
      h("p", { className: "mo-big" }, result.score, " מתוך ", result.total),
      h("p", null, "המשימה המשפחתית להיום: ", day.task),
      taskDone ? h("p", { className: "mo-bonus" }, "✓ סימנתם שהשלמתם את המשימה המשפחתית. כל הכבוד!")
        : h("button", { type: "button", className: "mo-btn", disabled: busy, onClick: async () => { setBusy(true); setErr(""); try { await onTask(); } catch (e) { setErr(errText(e)); } setBusy(false); } }, "השלמנו את המשימה המשפחתית"),
      h("p", { className: "mo-bonus" }, day.bonus),
      err && h("p", { className: "mo-note", role: "alert" }, err),
      h("button", { type: "button", className: "mo-btn", onClick: onExit }, "חזרה למפת המסע"));
    if (i >= day.questions.length) return h("div", { className: "mo-panel" },
      h("p", null, busy ? "מחשבים את הציון..." : ""),
      err && h("p", { className: "mo-note", role: "alert" }, err),
      !busy && h("button", { type: "button", className: "mo-btn", onClick: finish }, err ? "נסו שוב" : "לסיום"));
    return h("div", null, h(Question, { key: i, q: day.questions[i], num: i + 1, total: day.questions.length, onDone: () => {
      if (i + 1 === day.questions.length) { setI(i + 1); finish(); } else setI(i + 1);
    } }));
  }
  function App() {
    const now = useNow();
    const [content, setContent] = (0, import_react31.useState)(null);
    const [me, setMe] = (0, import_react31.useState)(null);
    const [meReady, setMeReady] = (0, import_react31.useState)(false);
    const [netErr, setNetErr] = (0, import_react31.useState)("");
    const [community, setCommunity] = (0, import_react31.useState)(null);
    const [muted, setMuted] = yl("mishimat-or.mute.v1", false);
    const [view, setView] = (0, import_react31.useState)("home");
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
    const profile = me && me.profile;
    const progress = me && me.progress || {};
    const litDays = me && me.lit || {};
    const tasks = me && me.tasks || {};
    const days = content ? content.days : GATE_TITLES.slice(1).map((t2, k3) => ({ n: k3 + 1, title: t2, lesson: "", bonus: "", task: "", questions: [], state: "loading" }));
    const locked = !!(content && content.shabbat);
    const gateState = (d) => STATE_TEXT[d.state] || "נעול כרגע";
    const ready = meReady;
    const immersive = typeof view === "number" && !litDays["d" + view];
    const doneCount = Object.keys(progress).length;
    const tasksCount = Object.keys(tasks).length;
    const litLevel = Math.max(0, ...Object.keys(litDays).filter((k3) => litDays[k3]).map((k3) => Number(k3.slice(1))));
    const curDay = typeof view === "number" ? days.find((x2) => x2.n === view) : null;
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
    return h(cu, { lang: "he", dir: "rtl" }, h("div", { className: "mo-root" },
      h("p", { className: "mo-bh" }, 'ב"ה'),
      !immersive && h(Fr, null,
        h("header", { className: "mo-hero", style: { backgroundImage: `linear-gradient(180deg, rgba(8,14,48,.25), rgba(8,14,48,.85)), url(${hero_default})` } },
          h("h1", null, "משימת האור"),
          h("p", { className: "mo-sub" }, "מדליקים את נווה מיכאל!"),
          h("p", { className: "mo-slogan" }, "8 ימים. 80 שאלות. אינסוף רגעים של אור!"),
          h(Countdown, { now })),
        h("nav", { className: "mo-nav", "aria-label": "ניווט" },
          [["home", "מפת המסע"], ["events", "לוח אירועים"], ["rules", "מה צריך לדעת"], ["print", "להדפסה"], ["song", "השיר"], ["org", "למארגנים"]].map(([v, t2]) =>
            h("button", { key: v, type: "button", "aria-current": view === v, onClick: () => setView(v) }, t2)))),
      netErr && !immersive && h("p", { className: "mo-note", role: "alert" }, netErr),
      view === "home" && h(Fr, null,
        ready && !profile && mode === "register" && h("div", { className: "mo-panel" },
          h("h2", null, "מי משחק?"),
          h("label", null, "כינוי", h("input", { value: nick, maxLength: 20, onChange: (e2) => setNick(e2.target.value), placeholder: "שם פרטי או כינוי" })),
          h("label", null, "קבוצת גיל", h("select", { value: age, onChange: (e2) => setAge(e2.target.value) },
            h("option", { value: "" }, "בחרו"), h("option", null, "עד גיל 6"), h("option", null, "7 עד 10"), h("option", null, "11 עד 14"), h("option", null, "נוער ומבוגרים"))),
          h("label", { className: "mo-check" }, h("input", { type: "checkbox", checked: parent, onChange: (e2) => setParent(e2.target.checked) }), " אני הורה, או שהורה אישר לי להשתתף"),
          h("button", { type: "button", className: "mo-btn", disabled: !nick.trim() || !age || !parent || busy, onClick: submitRegister }, busy ? "רגע..." : "מתחילים"),
          formErr && h("p", { className: "mo-note", role: "alert" }, formErr),
          h("small", null, "הכינוי וקבוצת הגיל נשמרים במאגר מאובטח, גלויים רק למארגנים, ולא מוצגים למשתתפים אחרים."),
          h("p", null, h("button", { type: "button", className: "mo-back", onClick: () => { setMode("code"); setFormErr(""); } }, "כבר נרשמתם במכשיר אחר? כניסה עם הקוד האישי"))),
        ready && !profile && mode === "code" && h("div", { className: "mo-panel" },
          h("h2", null, "כניסה עם הקוד האישי"),
          h("label", null, "כינוי", h("input", { value: nick, maxLength: 20, onChange: (e2) => setNick(e2.target.value), placeholder: "הכינוי שנרשמתם איתו" })),
          h("label", null, "קוד אישי", h("input", { value: code, maxLength: 6, dir: "ltr", autoCapitalize: "characters", onChange: (e2) => setCode(e2.target.value.toUpperCase()), placeholder: "6 תווים" })),
          h("button", { type: "button", className: "mo-btn", disabled: !nick.trim() || code.trim().length !== 6 || busy, onClick: submitCode }, busy ? "רגע..." : "כניסה"),
          formErr && h("p", { className: "mo-note", role: "alert" }, formErr),
          h("p", null, h("button", { type: "button", className: "mo-back", onClick: () => { setMode("register"); setFormErr(""); } }, "חזרה להרשמה"))),
        profile && h("p", { className: "mo-hi" }, "שלום ", profile.nick, "! השלמתם ", doneCount, " מתוך 8 שערים."),
        profile && h("p", { className: "mo-note" }, "הקוד האישי שלכם: ", h("b", { dir: "ltr" }, profile.code), ". שמרו אותו כדי להמשיך מכל מכשיר."),
        locked && h("div", { className: "mo-panel mo-shabbat" }, h("h2", null, "שבת שלום וחנוכה שמח!"), h("p", null, "נמשיך להאיר יחד במוצאי שבת.")),
        h("div", { className: "mo-panel mo-mycard" },
          h("h3", null, "האור שלך בנווה מיכאל"),
          h("div", { className: "mo-mini" }, h(MoshavScene, { level: litLevel })),
          h("p", null, litLevel === 0 ? "עוד לא הדלקתם נר. בחרו שער פתוח כדי להדליק." : `הדלקתם ${litLevel} נרות. זה האור שלכם בנווה מיכאל.`),
          h("small", null, "ההתקדמות נשמרת אוטומטית, ואפשר להמשיך מכל מכשיר עם הקוד האישי."),
          h("p", { className: "mo-community" }, "מד האור הקהילתי: ",
            community ? `${community.candles} נרות כבר דלקו בנווה מיכאל, בזכות ${community.participants} משתתפים!` : "טוען..."),
          doneCount === 8 && litLevel === 8 && h("button", { type: "button", className: "mo-btn mo-gold", onClick: () => setView("cert") }, "התעודה שלי: שגריר האור")),
        h("div", { className: "mo-gates" }, days.map((d) => {
          const st3 = gateState(d);
          const open = d.state === "open";
          const done = progress["d" + d.n];
          return h("button", { key: d.n, type: "button", className: `mo-gate ${open ? "is-open" : "is-locked"}`, disabled: !open || !profile, onClick: () => setView(d.n) },
            h("span", { className: "mo-gn" }, "יום ", d.n),
            h("strong", null, d.title || GATE_TITLES[d.n]),
            h("span", { className: "mo-st" }, done ? `הושלם: ${done.score} מתוך ${done.total}` : st3));
        })),
        locked && h("p", { className: "mo-note" }, "השערים סגורים בשבת. הם נפתחים שוב במוצאי שבת."),
        !profile && ready && h("p", { className: "mo-note" }, "כדי להיכנס לשערים צריך קודם להירשם למעלה.")),
      typeof view === "number" && curDay && h("div", null,
        h("button", { type: "button", className: "mo-back", onClick: () => setView("home") }, "חזרה למפה"),
        !litDays["d" + view] && h(LightScene, { key: view, night: view, muted, onMute: () => setMuted(!muted), onNav: (v) => setView(v), onDone: () => {
          const d = view;
          setMe((m) => ({ ...m, lit: { ...m.lit, ["d" + d]: true } }));
          backend.light(d).then(loadCommunity).catch((e) => { setNetErr(errText(e)); backend.resume().then((x) => x && setMe(x)); });
        } }),
        litDays["d" + view] && h(Fr, null,
          h("button", { type: "button", className: "mo-mute", onClick: () => setMuted(!muted), "aria-pressed": muted }, muted ? "הפעלת צלילים" : "השתקה"),
          h("h2", null, "שער ", view, ": ", curDay.title),
          h(Menorah, { lit: view }),
          h("div", { className: "mo-panel" }, h("p", null, curDay.lesson)),
          h(Quiz, { key: view, day: curDay, onExit: () => setView("home"), taskDone: !!tasks["d" + view],
            onTask: async () => { await backend.task(view); setMe((m) => ({ ...m, tasks: { ...m.tasks, ["d" + view]: true } })); },
            save: async () => {
              const r = await backend.finish(view);
              setMe((m) => ({ ...m, progress: { ...m.progress, ["d" + view]: r } }));
              return r;
            } }))),
      view === "cert" && h("div", { className: "mo-certview" },
        h("button", { type: "button", className: "mo-back", onClick: () => setView("home") }, "חזרה למפה"),
        h("div", { className: "mo-stage mo-stage-final" }, h(MoshavScene, { level: 8 }), h(BigMenorah, { night: 8, newLit: true })),
        h("div", { className: "mo-panel mo-celebrate" }, h("h2", null, "בזכותכם נווה מיכאל מלא באור!"), h("p", { className: "mo-big" }, "שמונה ימים של למידה, שמחה ומעשים טובים!")),
        h(Certificate, { name: profile?.nick ?? "", tasks: tasksCount }),
        h("p", { className: "mo-note" }, "אפשר לצלם מסך של התעודה. ההורדה מהאתר חסומה. המספרים כאן הם ההתקדמות השמורה שלכם."),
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
          const ls2 = blk.split("\n");
          return h("p", { key: i, dir: "rtl", style: { textAlign: "right" } },
            h("b", { dir: "ltr", style: { display: "block", textAlign: "right" } }, ls2[0]),
            ls2.slice(1).map((l2, j) => h(Fr, { key: j }, l2, h("br")))) ;
        }))),
      view === "sources" && h("div", { className: "mo-print" },
        h("h2", null, "ספר המקורות"),
        h("p", null, "חוברת המקורות המלאה, כולל התשובות לכל שאלות החידון. לחצו והחזיקו על תמונה כדי לשמור."),
        h("div", { className: "mo-panel" }, ORG[3].imgs.map((src, i) => h("img", { key: i, src, alt: "ספר המקורות, עמוד " + (i + 1), loading: "lazy", style: { width: "100%", maxWidth: 560, background: "#fff", borderRadius: 6, marginBottom: 10, display: "block" } })))),
      view === "org" && h("div", { className: "mo-print" },
        h("h2", null, "למארגנים"),
        h("p", null, "חומרי הארגון, בצורת תמונות. כל החומרים בטיוטה עד אישור המארגן. לחצו והחזיקו על תמונה כדי לשמור."),
        h("p", null, h("a", { className: "mo-btn", href: "admin.html", style: { display: "inline-flex", alignItems: "center", textDecoration: "none" } }, "כניסת מנהלים")),
        ORG.map((g) => h("div", { key: g.title, className: "mo-panel" },
          h("h3", null, g.title),
          g.note && h("p", null, g.note),
          g.imgs.map((src, i) => h("img", { key: i, src, alt: g.title + ", " + (i + 1), loading: "lazy", style: { width: "100%", maxWidth: 560, background: "#fff", borderRadius: 6, marginBottom: 10, display: "block" } }))))),
      view === "events" && h("div", { className: "mo-events" },
        h("h2", null, 'לוח האירועים, חנוכה תשפ"ז'),
        events.map((e2) => h("article", { key: e2.n, className: "mo-ev" },
          h("div", null, h("b", null, e2.date), h("span", null, e2.title)),
          h("p", null, e2.what),
          h("small", null, e2.where))),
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
      h("footer", { className: "mo-foot" }, "ההרשמה, התשובות וההתקדמות נשמרות במאגר מאובטח, ואפשר להמשיך מכל מכשיר. הגרלות ופרסים: בכפוף לאישור המארגן.")
    ));
  }

