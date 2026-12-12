// ChaniLi push server (Supabase Edge Function).
// Routes (POST JSON, ?action=...): config | register | sync | unregister | cron
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import webpush from "npm:web-push@3.6.7";

const env = (k: string) => Deno.env.get(k) ?? "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
webpush.setVapidDetails(env("VAPID_SUBJECT") || "mailto:noreply@example.com", env("VAPID_PUBLIC_KEY"), env("VAPID_PRIVATE_KEY"));

const ALLOWED_ORIGIN = env("ALLOWED_ORIGIN") || "*"; // set to the app's origin, e.g. https://<user>.github.io
const cors = { "Access-Control-Allow-Origin": ALLOWED_ORIGIN, "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "content-type": "application/json" } });

const enc = new TextEncoder();
const sha256 = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)))).map((b) => b.toString(16).padStart(2, "0")).join("");
const safeEq = (a: string, b: string) => { if (!a || a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };
const randomSecret = () => Array.from(crypto.getRandomValues(new Uint8Array(32))).map((b) => b.toString(16).padStart(2, "0")).join("");
const validSub = (s: any) => s && typeof s.endpoint === "string" && /^https:\/\//.test(s.endpoint) && s.keys && typeof s.keys.p256dh === "string" && typeof s.keys.auth === "string";

async function device(id: unknown, secret: unknown) {
  if (typeof id !== "string" || typeof secret !== "string") return null;
  const { data } = await db.from("chanili_devices").select("*").eq("id", id).maybeSingle();
  if (!data || !safeEq(data.secret_hash, await sha256(secret))) return null;
  return data;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const action = new URL(req.url).searchParams.get("action");
  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }

  if (action === "config") return json({ vapidPublicKey: env("VAPID_PUBLIC_KEY") });

  if (action === "register") {
    // Single-user lock: registering needs the private pairing code known only to the owner.
    if (!safeEq(String(body.code ?? ""), env("PAIRING_CODE"))) { await new Promise((r) => setTimeout(r, 800)); return json({ error: "code" }, 403); }
    if (!validSub(body.subscription)) return json({ error: "subscription" }, 400);
    const { count } = await db.from("chanili_devices").select("id", { count: "exact", head: true });
    if ((count ?? 0) >= Number(env("MAX_DEVICES") || 3)) return json({ error: "too_many_devices" }, 409);
    const secret = randomSecret();
    const { data, error } = await db.from("chanili_devices").insert({ secret_hash: await sha256(secret), subscription: body.subscription }).select("id").single();
    if (error) return json({ error: "db" }, 500);
    return json({ deviceId: data.id, secret });
  }

  if (action === "sync" || action === "unregister") {
    const d = await device(body.deviceId, body.secret);
    if (!d) return json({ error: "auth" }, 401);
    if (action === "unregister") { await db.from("chanili_devices").delete().eq("id", d.id); return json({ ok: true }); }
    const now = Date.now(), max = now + 31 * 864e5;
    const times = (Array.isArray(body.times) ? body.times : []).map(Number).filter((t: number) => Number.isFinite(t) && t > now && t < max).slice(0, 200);
    const upd: Record<string, unknown> = { last_seen: new Date().toISOString() };
    if (validSub(body.subscription)) upd.subscription = body.subscription;
    await db.from("chanili_devices").update(upd).eq("id", d.id);
    await db.from("chanili_reminders").delete().eq("device_id", d.id).is("sent_at", null);
    if (times.length) {
      const { error } = await db.from("chanili_reminders").upsert(times.map((t: number) => ({ device_id: d.id, fire_at: new Date(t).toISOString() })), { onConflict: "device_id,fire_at", ignoreDuplicates: true });
      if (error) return json({ error: "db" }, 500);
    }
    return json({ ok: true, scheduled: times.length });
  }

  if (action === "cron") {
    if (!safeEq(req.headers.get("x-cron-secret") ?? "", env("CRON_SECRET"))) return json({ error: "auth" }, 401);
    const nowIso = new Date().toISOString(), oldest = new Date(Date.now() - 6 * 3600e3).toISOString();
    const { data: due } = await db.from("chanili_reminders").select("id, device_id, chanili_devices(subscription)").is("sent_at", null).lte("fire_at", nowIso).gte("fire_at", oldest).limit(100);
    const byDevice = new Map<string, { ids: number[]; sub: any }>();
    for (const r of due ?? []) { const e = byDevice.get(r.device_id) ?? { ids: [], sub: (r as any).chanili_devices?.subscription }; e.ids.push(r.id); byDevice.set(r.device_id, e); }
    let sent = 0;
    for (const [id, e] of byDevice) {
      try {
        // Empty "wake-up" push: the phone computes the reminder text from its own local data.
        await webpush.sendNotification(e.sub, JSON.stringify({ wake: true }), { TTL: 6 * 3600, urgency: "high" });
        sent++;
      } catch (err: any) {
        if (err?.statusCode === 404 || err?.statusCode === 410) { await db.from("chanili_devices").delete().eq("id", id); continue; }
      }
      await db.from("chanili_reminders").update({ sent_at: nowIso }).in("id", e.ids);
    }
    await db.from("chanili_reminders").delete().lt("fire_at", new Date(Date.now() - 7 * 864e5).toISOString());
    return json({ ok: true, devices: byDevice.size, sent });
  }
  return json({ error: "action" }, 400);
});
