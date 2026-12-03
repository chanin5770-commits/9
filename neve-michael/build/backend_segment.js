  // src/backend.ts  (Supabase: all writes go through secure server functions)
  var NM = window.NM_CONFIG || {};
  var NM_TOKEN_KEY = "nm.token.v1";
  function nmGetToken() { try { return localStorage.getItem(NM_TOKEN_KEY); } catch { return null; } }
  function nmSetToken(t) { try { t ? localStorage.setItem(NM_TOKEN_KEY, t) : localStorage.removeItem(NM_TOKEN_KEY); } catch {} }
  async function nmRpc(fn, args) {
    const r = await fetch(`${NM.url}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: NM.anonKey, "Content-Type": "application/json" }, body: JSON.stringify(args || {}) });
    const txt = await r.text();
    let data = null;
    try { data = txt ? JSON.parse(txt) : null; } catch {}
    if (!r.ok) { const e = new Error(data && data.message || "http_" + r.status); e.code = data && data.message || ""; throw e; }
    return data;
  }
  var backend = {
    mode: "remote",
    content: () => nmRpc("get_content"),
    register: async (nick, age, parent) => { const d = await nmRpc("register", { p_nick: nick, p_age: age, p_parent: parent }); nmSetToken(d.token); return d; },
    loginCode: async (nick, code) => { const d = await nmRpc("login_with_code", { p_nick: nick, p_code: code }); nmSetToken(d.token); return d; },
    resume: async () => {
      const t = nmGetToken();
      if (!t) return null;
      try { return await nmRpc("resume", { p_token: t }); } catch (e) { if (e.code === "bad_token") { nmSetToken(null); return null; } throw e; }
    },
    light: (day) => nmRpc("light_candle", { p_token: nmGetToken(), p_day: day }),
    check: (qid, ans) => nmRpc("check_answer", { p_token: nmGetToken(), p_question: qid, p_answer: ans }),
    finish: (day) => nmRpc("finish_day", { p_token: nmGetToken(), p_day: day }),
    task: (day) => nmRpc("complete_task", { p_token: nmGetToken(), p_day: day }),
    communityLight: () => nmRpc("community_light").catch(() => null)
  };

