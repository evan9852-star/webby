// Supabase Edge Function: admin
// 시크릿: ADMIN_EMAIL, OTP_PEPPER, SMTP_USER, SMTP_PASS, SMTP_FROM
// SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY는 자동 주입값을 쓴다.
import { createClient } from "npm:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";

// 허용 주소: 옛 github.io와 새 webbyslide.com(맥 앱 포함), Vercel 기본 주소
const ORIGINS = new Set([
  "https://evan9852-star.github.io",
  "https://webbyslide.com",
  "https://www.webbyslide.com",
  "https://webby-rose.vercel.app",
]);
const ORIGIN = "https://webbyslide.com";
const CORS = {
  "Access-Control-Allow-Origin": ORIGIN,
  "Access-Control-Allow-Headers": "authorization, content-type, x-admin-device, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
// 요청한 주소가 허용 목록에 있으면 그 주소를 그대로 돌려준다
function withCors(req: Request, res: Response) {
  const o = req.headers.get("origin") || "";
  const h = new Headers(res.headers);
  h.set("Access-Control-Allow-Origin", ORIGINS.has(o) ? o : ORIGIN);
  h.set("Vary", "Origin");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}
const DAY = 86400000;
const TRUST_DAYS = 90;
const OTP_TTL = 5 * 60000;
const COOLDOWN = 60000;
const MAX_TRY = 5;
const LOCK_MS = 15 * 60000;
const MAX_PAYLOAD = 5 * 1024 * 1024;

// 자동 주입값: 레거시 service_role 키가 없으면 새 secret 키를 쓴다
function serviceKey() {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    return keys.default || Object.values(keys)[0];
  } catch { return ""; }
}
const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  serviceKey() as string,
  { auth: { persistSession: false } },
);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

async function sha256(s: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function b64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function sixDigits() {
  // 거부 샘플링으로 편향 없는 0~999999
  const a = new Uint32Array(1);
  const limit = Math.floor(0xffffffff / 1000000) * 1000000;
  do crypto.getRandomValues(a); while (a[0] >= limit);
  return String(a[0] % 1000000).padStart(6, "0");
}

async function checkDevice(userId: string, token: string | null) {
  if (!token) return false;
  const hash = await sha256(token);
  const { data } = await db.from("admin_trusted_devices")
    .select("id,user_id,revoked,expires_at").eq("token_hash", hash).maybeSingle();
  if (!data || data.revoked || data.user_id !== userId || new Date(data.expires_at) <= new Date()) return false;
  const now = new Date();
  await db.from("admin_trusted_devices").update({
    expires_at: new Date(now.getTime() + TRUST_DAYS * DAY).toISOString(),
    last_used_at: now.toISOString(),
  }).eq("id", data.id);
  return true;
}

async function getLock(userId: string) {
  const { data } = await db.from("admin_lock").select("*").eq("user_id", userId).maybeSingle();
  return data ?? { user_id: userId, attempts: 0, locked_until: null };
}

async function sendMail(to: string, code: string) {
  const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465, // Supabase Edge Functions는 25, 587 포트를 막는다
    secure: true,
    auth: { user: Deno.env.get("SMTP_USER")!, pass: Deno.env.get("SMTP_PASS")! },
  });
  await transporter.sendMail({
    from: Deno.env.get("SMTP_FROM") || Deno.env.get("SMTP_USER")!,
    to,
    subject: "[웹 슬라이드 메이커] 관리자 인증코드",
    text: `인증코드는 ${code} 입니다.\n5분 안에 입력해 주세요.\n본인이 요청하지 않았다면 이 메일을 무시해 주세요.`,
    textEncoding: "base64",
  });
  transporter.close();
}

Deno.serve(async (req) => withCors(req, await handle(req)));

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u, error: uerr } = await db.auth.getUser(jwt);
  if (uerr || !u?.user) return json({ error: "unauthorized" }, 401);
  const user = u.user;

  let body: Record<string, any> = {};
  try { body = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
  const action = String(body.action || "");

  const adminEmail = (Deno.env.get("ADMIN_EMAIL") || "").trim().toLowerCase();
  const isAdmin = !!adminEmail && (user.email || "").toLowerCase() === adminEmail;
  const deviceToken = req.headers.get("x-admin-device");

  if (action === "whoami") {
    if (!isAdmin) return json({ admin: false, trusted: false });
    return json({ admin: true, trusted: await checkDevice(user.id, deviceToken) });
  }
  if (!isAdmin) return json({ error: "forbidden" }, 403);

  if (action === "otp_send") {
    const lock = await getLock(user.id);
    if (lock.locked_until && new Date(lock.locked_until) > new Date()) {
      return json({ error: "locked", until: lock.locked_until });
    }
    const { data: last } = await db.from("admin_otp").select("created_at")
      .eq("user_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (last) {
      const passed = Date.now() - new Date(last.created_at).getTime();
      if (passed < COOLDOWN) return json({ error: "cooldown", wait: Math.ceil((COOLDOWN - passed) / 1000) });
    }
    await db.from("admin_otp").update({ used: true }).eq("user_id", user.id).eq("used", false);
    const code = sixDigits();
    await db.from("admin_otp").insert({
      user_id: user.id,
      code_hash: await sha256(code + user.id + Deno.env.get("OTP_PEPPER")),
      expires_at: new Date(Date.now() + OTP_TTL).toISOString(),
    });
    try { await sendMail(user.email!, code); }
    catch (e) { console.error("mail", e); return json({ error: "mail_failed" }, 502); }
    return json({ ok: true });
  }

  if (action === "otp_verify") {
    const lock = await getLock(user.id);
    if (lock.locked_until && new Date(lock.locked_until) > new Date()) {
      return json({ error: "locked", until: lock.locked_until });
    }
    const { data: otp } = await db.from("admin_otp").select("*")
      .eq("user_id", user.id).eq("used", false)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!otp || new Date(otp.expires_at) <= new Date()) return json({ error: "expired" });

    const hash = await sha256(String(body.code ?? "").trim() + user.id + Deno.env.get("OTP_PEPPER"));
    if (hash !== otp.code_hash) {
      const attempts = (lock.attempts || 0) + 1;
      if (attempts >= MAX_TRY) {
        const until = new Date(Date.now() + LOCK_MS).toISOString();
        await db.from("admin_lock").upsert({ user_id: user.id, attempts: 0, locked_until: until });
        return json({ error: "locked", until });
      }
      await db.from("admin_lock").upsert({ user_id: user.id, attempts, locked_until: null });
      return json({ error: "wrong", left: MAX_TRY - attempts });
    }

    await db.from("admin_otp").update({ used: true }).eq("id", otp.id);
    await db.from("admin_lock").upsert({ user_id: user.id, attempts: 0, locked_until: null });
    const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
    await db.from("admin_trusted_devices").insert({
      user_id: user.id,
      token_hash: await sha256(token),
      device_label: body.label ? String(body.label).slice(0, 100) : null,
      expires_at: new Date(Date.now() + TRUST_DAYS * DAY).toISOString(),
    });
    return json({ ok: true, device_token: token });
  }

  // 여기부터는 신뢰 기기 필요
  if (!(await checkDevice(user.id, deviceToken))) return json({ error: "need_otp" }, 401);

  switch (action) {
    case "revoke_all": {
      const { data } = await db.from("admin_trusted_devices").update({ revoked: true })
        .eq("user_id", user.id).eq("revoked", false).select("id");
      await db.from("admin_otp").update({ used: true }).eq("user_id", user.id).eq("used", false);
      return json({ ok: true, count: data?.length ?? 0 });
    }
    case "template_list": {
      const { data, error } = await db.from("team_templates")
        .select("id,title,category,slide_count,updated_at").order("updated_at", { ascending: false });
      if (error) return json({ error: "db" }, 500);
      return json({ items: data });
    }
    case "template_publish": {
      if (!body.title || body.payload === undefined) return json({ error: "bad_input" }, 400);
      const size = new TextEncoder().encode(JSON.stringify(body.payload)).length;
      if (size > MAX_PAYLOAD) return json({ error: "too_big" });
      const row = {
        title: String(body.title),
        category: body.category ? String(body.category) : "공용",
        slide_count: Number(body.slide_count) || 0,
        payload: body.payload,
        updated_at: new Date().toISOString(),
      };
      const q = body.id
        ? db.from("team_templates").update(row).eq("id", body.id).select("id").single()
        : db.from("team_templates").insert(row).select("id").single();
      const { data, error } = await q;
      if (error) return json({ error: "db" }, 500);
      return json({ ok: true, id: data.id });
    }
    case "template_delete": {
      const { error } = await db.from("team_templates").delete().eq("id", body.id);
      if (error) return json({ error: "db" }, 500);
      return json({ ok: true });
    }
    case "notice_set": {
      const value = { on: !!body.on, text: String(body.text ?? "").slice(0, 8000) };
      const { error } = await db.from("app_config")
        .upsert({ key: "notice", value, updated_at: new Date().toISOString() });
      if (error) return json({ error: "db" }, 500);
      return json({ ok: true });
    }
    case "stats": {
      const { data, error } = await db.rpc("admin_stats");
      if (error) return json({ error: "db" }, 500);
      return json(data);
    }
    case "team_list_all": {
      const { data, error } = await db.rpc("admin_team_list");
      if (error) return json({ error: "db" }, 500);
      return json({ items: data ?? [] });
    }
    case "team_decks_all": {
      if (!body.team_id) return json({ error: "bad_input" }, 400);
      const { data, error } = await db.from("team_decks")
        .select("id,title,slide_count,version,updated_by,updated_at,editing_by,editing_until")
        .eq("team_id", body.team_id).order("updated_at", { ascending: false });
      if (error) return json({ error: "db" }, 500);
      return json({ items: data ?? [] });
    }
    case "team_deck_read": {
      if (!body.id) return json({ error: "bad_input" }, 400);
      const { data, error } = await db.from("team_decks")
        .select("id,title,slide_count,payload").eq("id", body.id).maybeSingle();
      if (error) return json({ error: "db" }, 500);
      if (!data) return json({ error: "not_found" }, 404);
      return json({ item: data });
    }
    case "member_list": {
      const { data, error } = await db.rpc("admin_member_list");
      if (error) return json({ error: "db" }, 500);
      const { data: cfg } = await db.from("app_config").select("value").eq("key", "signup_approval").maybeSingle();
      return json({ items: data ?? [], signup_approval: !!(cfg?.value as any)?.on });
    }
    case "member_status": {
      const uid = String(body.user_id || "");
      const st = String(body.status || "");
      if (!uid || !["active", "suspended"].includes(st)) return json({ error: "bad_input" }, 400);
      if (uid === user.id) return json({ error: "self" }, 400);
      const { error } = await db.from("user_profiles").upsert({ user_id: uid, status: st }, { onConflict: "user_id" });
      if (error) return json({ error: "db" }, 500);
      return json({ ok: true });
    }
    case "member_signout": {
      const uid = String(body.user_id || "");
      if (!uid) return json({ error: "bad_input" }, 400);
      if (uid === user.id) return json({ error: "self" }, 400);
      const { error } = await db.rpc("admin_signout_user", { p_user: uid });
      if (error) return json({ error: "db" }, 500);
      return json({ ok: true });
    }
    case "signup_approval_set": {
      const { error } = await db.from("app_config")
        .upsert({ key: "signup_approval", value: { on: !!body.on }, updated_at: new Date().toISOString() });
      if (error) return json({ error: "db" }, 500);
      return json({ ok: true });
    }
    case "app_version_bump": {
      const { data: cur } = await db.from("app_config").select("value").eq("key", "app_version").maybeSingle();
      const version = (Number((cur?.value as any)?.version) || 0) + 1;
      const note = String(body.note ?? "").slice(0, 120);
      const { error } = await db.from("app_config")
        .upsert({ key: "app_version", value: { version, note }, updated_at: new Date().toISOString() });
      if (error) return json({ error: "db" }, 500);
      return json({ ok: true, version, note });
    }
    case "maintenance_set": {
      const value = { on: !!body.on, text: String(body.text || "").slice(0, 200) };
      const { error } = await db.from("app_config")
        .upsert({ key: "maintenance", value, updated_at: new Date().toISOString() });
      if (error) return json({ error: "db" }, 500);
      return json({ ok: true });
    }
    case "member_rename": {
      const uid = String(body.user_id || "");
      const name = String(body.display_name ?? "").trim();
      if (!uid || !/^[가-힣a-zA-Z ]{2,20}$/.test(name)) return json({ error: "bad_input" }, 400);
      const { data: valid, error: ve } = await db.rpc("wsm_valid_name", { n: name });
      if (ve) return json({ error: "db" }, 500);
      if (!valid) return json({ error: "reserved" }, 400);
      const { data, error } = await db.from("user_profiles")
        .update({ display_name: name }).eq("user_id", uid).select("display_name").maybeSingle();
      if (error) return json({ error: "db" }, 500);
      if (!data) return json({ error: "not_found" }, 404);
      return json({ ok: true, display_name: data.display_name });
    }
    case "member_delete": {
      const uid = String(body.user_id || "");
      if (!uid) return json({ error: "bad_input" }, 400);
      if (uid === user.id) return json({ error: "forbidden" }, 403);
      // teams.created_by는 on delete cascade라서, 지우기 전에 이 사람이 만든 팀을
      // 가장 먼저 들어온 다른 멤버에게 넘긴다. 다른 멤버가 없는 팀은 함께 삭제된다.
      const { data: owned, error: oe } = await db.from("teams").select("id").eq("created_by", uid);
      if (oe) return json({ error: "db" }, 500);
      for (const t of owned ?? []) {
        const { data: next } = await db.from("team_members").select("user_id")
          .eq("team_id", t.id).neq("user_id", uid)
          .order("joined_at", { ascending: true }).limit(1).maybeSingle();
        if (!next) continue;
        const r1 = await db.from("teams").update({ created_by: next.user_id }).eq("id", t.id);
        const r2 = await db.from("team_members").update({ role: "owner" })
          .eq("team_id", t.id).eq("user_id", next.user_id);
        if (r1.error || r2.error) return json({ error: "db" }, 500);
      }
      const { error } = await db.auth.admin.deleteUser(uid);
      if (error) return json({ error: "db" }, 500);
      return json({ ok: true });
    }
    // ── v101: 보상 지급 ──
    case "reward_send": {
      const EGGS = ["cream","mint","berry","lemon","sky","cow","matcha","choco","soda","star","sakura","gold","aurora","rainbow_horse","snow_king","red_hare","softboil","quail","roasted","watermelon","strawberry","tangerine","cookie","bee","panda","cheese","pebble","cloud","daisy","stripe","doodle","disco","taro","ghost","cactus","porcelain","pixel","lava","snowball","galaxy","opal","clockwork","nebula","santa","rudolph"];
      const target = body.target == null || body.target === "" ? null : String(body.target);
      const coins = Number(body.coins ?? 0);
      const egg = body.egg_kind == null || body.egg_kind === "" ? null : String(body.egg_kind);
      const note = typeof body.note === "string" ? body.note.trim() : "";
    // 하트 보상: item = "heart:N"(1~50) 또는 hearts 정수(1~50) → item으로 정규화
    const hearts = body.hearts == null || body.hearts === "" ? null : Number(body.hearts);
    let item: string | null = body.item == null || body.item === "" ? null : String(body.item);
    if (hearts !== null) {
      if (!Number.isInteger(hearts) || hearts < 1 || hearts > 50) return json({ error: "bad_input" });
      if (item !== null && item !== "heart:" + hearts) return json({ error: "bad_input" });
      item = "heart:" + hearts;
    }
    if (item !== null && !/^heart:([1-9]|[1-4][0-9]|50)$/.test(item)) return json({ error: "bad_input" });
      if (!Number.isInteger(coins) || coins < 0 || coins > 10000) return json({ error: "bad_input" });
      if (coins === 0 && !egg && !item) return json({ error: "bad_input" });
      if (egg !== null && !EGGS.includes(egg)) return json({ error: "bad_input" });
      if ([...note].length < 1 || [...note].length > 60) return json({ error: "bad_input" });
      if (target !== null) {
        if (!/^[0-9a-f-]{36}$/i.test(target)) return json({ error: "bad_input" });
        const { data: prof, error: pe } = await db.from("user_profiles")
          .select("user_id").eq("user_id", target).maybeSingle();
        if (pe) return json({ error: "db" });
        if (!prof) return json({ error: "bad_input" });
      }
      const { data, error } = await db.from("pet_rewards")
        .insert({ target, coins, egg_kind: egg, item, note, kind: "admin", created_by: user.id })
        .select("id").single();
      if (error) return json({ error: "db" });
      return json({ ok: true, id: data.id });
    }
    case "reward_list": {
      const { data: rows, error } = await db.from("pet_rewards")
        .select("id,target,coins,egg_kind,item,note,kind,created_at")
        .order("id", { ascending: false }).limit(50);
      if (error) return json({ error: "db" });
      const ids = (rows ?? []).map((r) => r.id);
      const targets = [...new Set((rows ?? []).map((r) => r.target).filter(Boolean))];
      const names: Record<string, string> = {};
      if (targets.length) {
        const { data: ps } = await db.from("user_profiles")
          .select("user_id,display_name").in("user_id", targets);
        for (const p of ps ?? []) names[p.user_id] = p.display_name ?? "";
      }
      const counts: Record<number, number> = {};
      if (ids.length) {
        const { data: cs } = await db.from("pet_reward_claims")
          .select("reward_id").in("reward_id", ids);
        for (const c of cs ?? []) counts[c.reward_id] = (counts[c.reward_id] ?? 0) + 1;
      }
      return json({
        items: (rows ?? []).map((r) => ({
          ...r,
          target_name: r.target ? (names[r.target] ?? null) : null,
          claimed: counts[r.id] ?? 0,
        })),
      });
    }
    case "pdf_raw_list": {
      const { data, error } = await db.from("pdf_raw_requests")
        .select("id,user_name,deck_title,created_at")
        .eq("status", "pending")
        .order("created_at", { ascending: true }).limit(50);
      if (error) return json({ error: "db" }, 500);
      return json({ items: data ?? [] });
    }
    case "pdf_raw_decide": {
      const id = String(body.id || "");
      if (!id || typeof body.approve !== "boolean") return json({ error: "bad_input" });
      const now = Date.now();
      const patch = body.approve
        ? { status: "approved", decided_at: new Date(now).toISOString(), expires_at: new Date(now + 30 * 60000).toISOString() }
        : { status: "denied", decided_at: new Date(now).toISOString() };
      const { data, error } = await db.from("pdf_raw_requests")
        .update(patch).eq("id", id).eq("status", "pending").select("id");
      if (error) return json({ error: "db" }, 500);
      if (!data || !data.length) return json({ error: "done" });
      return json({ ok: true });
    }
    default:
      return json({ error: "unknown_action" }, 400);
  }
}
