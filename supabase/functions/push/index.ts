// Skickar notiser till familjens telefoner (Web Push).
// VAPID-nycklarna skapas av funktionen själv första gången och sparas i tabellen private_kv,
// som bara funktionen (service role) kan läsa.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    let secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (!secret) { try { const all = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"); secret = String(Object.values(all)[0] || ""); } catch { /* */ } }
    if (!secret) return json({ error: "ingen servernyckel" }, 500);
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, secret, { auth: { persistSession: false } });
    // Bara inloggade i familjen får använda funktionen.
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = token ? await admin.auth.getUser(token) : { data: { user: null } };
    if (!u?.user) return json({ error: "inte inloggad" }, 401);
    let { data: row } = await admin.from("private_kv").select("data").eq("id", "vapid").maybeSingle();
    if (!row) {
      const k = webpush.generateVAPIDKeys();
      await admin.from("private_kv").insert({ id: "vapid", data: k });
      ({ data: row } = await admin.from("private_kv").select("data").eq("id", "vapid").single());
    }
    const keys = row!.data as { publicKey: string; privateKey: string };
    const body = await req.json().catch(() => ({}));
    if (body.action === "key") return json({ publicKey: keys.publicKey });
    if (body.action !== "send") return json({ error: "okänd åtgärd" }, 400);

    webpush.setVapidDetails("https://andreegorg.github.io/sysslor/", keys.publicKey, keys.privateKey);
    const { data: subs } = await admin.from("docs").select("id,data").eq("col", "push");
    const payload = JSON.stringify({
      title: String(body.title || "Husets hjältar").slice(0, 80),
      body: String(body.body || "").slice(0, 200),
      url: "/sysslor/",
      tag: String(body.tag || "hh"),
    });
    let sent = 0, removed = 0;
    await Promise.all((subs || []).map(async (s) => {
      const d = s.data as { sub: webpush.PushSubscription; who?: string };
      if (!d?.sub?.endpoint || (body.except && d.sub.endpoint === body.except)) return;
      try { await webpush.sendNotification(d.sub, payload, { TTL: 60 * 60 * 24 }); sent++; }
      catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) { await admin.from("docs").delete().eq("col", "push").eq("id", s.id); removed++; }
      }
    }));
    return json({ sent, removed });
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
