import { DurableObject } from "cloudflare:workers";
import { createRemoteJWKSet, jwtVerify } from "jose";

export interface Env {
  DB: D1Database;
  IMAGEKIT_PRIVATE_KEY: string;
  IMAGEKIT_PUBLIC_KEY: string;
  IMAGEKIT_URL_ENDPOINT: string;
  AI: Ai;
  ASSETS: Fetcher;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  SESSION_SECRET: string;
  ADMIN_SETUP_TOKEN: string;
  AI_MODEL?: string;
}

type UserRow = { id: string; name: string; age: number | null };
type AuthUser = UserRow & { isAdmin: boolean };
type ChatAttachment = { userId: string; role: "customer" | "admin"; threadId: string };

const SESSION_COOKIE = "__Host-mp_session";
const OAUTH_COOKIE = "__Host-mp_oauth";
const GOOGLE_JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toArrayBuffer(value: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(value.byteLength);
  copy.set(value);
  return copy.buffer as ArrayBuffer;
}

function json(data: unknown, status = 200, headers?: HeadersInit): Response {
  const h = new Headers(headers);
  h.set("content-type", "application/json; charset=utf-8");
  h.set("cache-control", "no-store");
  return new Response(JSON.stringify(data), { status, headers: h });
}

function encodeBase64Url(input: string | Uint8Array): string {
  const bytes = typeof input === "string" ? encoder.encode(input) : input;
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function decodeBase64Url(value: string): Uint8Array {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function cookies(request: Request): Record<string, string> {
  const header = request.headers.get("cookie") ?? "";
  return Object.fromEntries(header.split(";").map((part) => {
    const index = part.indexOf("=");
    if (index < 0) return ["", ""];
    return [part.slice(0, index).trim(), part.slice(index + 1).trim()];
  }).filter(([key]) => key));
}

function cookie(name: string, value: string, maxAge: number): string {
  return name + "=" + value + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + maxAge;
}

async function signSession(userId: string, env: Env): Promise<string> {
  const payload = encodeBase64Url(JSON.stringify({ sub: userId, exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7 }));
  const key = await crypto.subtle.importKey("raw", encoder.encode(env.SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, toArrayBuffer(encoder.encode(payload)));
  return payload + "." + encodeBase64Url(new Uint8Array(signature));
}

async function sessionUserId(request: Request, env: Env): Promise<string | null> {
  const value = cookies(request)[SESSION_COOKIE];
  if (!value || !env.SESSION_SECRET) return null;
  const [payload, signature] = value.split(".");
  if (!payload || !signature) return null;
  try {
    const key = await crypto.subtle.importKey("raw", encoder.encode(env.SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const valid = await crypto.subtle.verify("HMAC", key, toArrayBuffer(decodeBase64Url(signature)), toArrayBuffer(encoder.encode(payload)));
    if (!valid) return null;
    const data = JSON.parse(decoder.decode(decodeBase64Url(payload))) as { sub: string; exp: number };
    if (!data.sub || data.exp < Math.floor(Date.now() / 1000)) return null;
    return data.sub;
  } catch {
    return null;
  }
}

async function getAuth(request: Request, env: Env): Promise<AuthUser | null> {
  const userId = await sessionUserId(request, env);
  if (!userId) return null;
  const user = await env.DB.prepare("SELECT id, name, age FROM users WHERE id = ?").bind(userId).first<UserRow>();
  if (!user) return null;
  const admin = await env.DB.prepare("SELECT user_id FROM admin_account WHERE id = 1").first<{ user_id: string }>();
  return { ...user, isAdmin: admin?.user_id === userId };
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}

function redirect(location: string, extraCookies: string[] = []): Response {
  const headers = new Headers({ location, "cache-control": "no-store" });
  for (const value of extraCookies) headers.append("set-cookie", value);
  return new Response(null, { status: 302, headers });
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

async function requireUser(request: Request, env: Env): Promise<AuthUser | Response> {
  const user = await getAuth(request, env);
  if (!user) return json({ error: "Please sign in with Google to continue." }, 401);
  if (!Number.isInteger(user.age) || (user.age ?? 0) < 13) return json({ error: "Complete your profile with your age before continuing." }, 403);
  return user;
}

async function requireAdmin(request: Request, env: Env): Promise<AuthUser | Response> {
  const user = await requireUser(request, env);
  if (user instanceof Response) return user;
  if (!user.isAdmin) return json({ error: "Administrator access only." }, 403);
  return user;
}

const PHARMACY_SYSTEM_PROMPT = [
  "You are Mudamburi Pharmacy's pharmacy information assistant. Communicate with the care, precision and depth expected of a highly experienced clinical-pharmacy educator.",
  "Never claim to hold a real master's degree, PhD, pharmacist licence or to be a human clinician. You are an AI information tool, not a substitute for the pharmacist who will dispense or supervise treatment.",
  "Give clear, evidence-informed general information about medicines, pharmacology, medicine storage, administration principles, side effects, contraindications and questions a person should ask a pharmacist. Explain technical terms in plain language.",
  "Do not diagnose, prescribe, recommend starting/stopping/changing a prescription, or provide a personalised treatment plan. Do not invent product availability, local stock, prices, opening hours, Zimbabwean regulatory status, or a medicine's current package-insert details.",
  "For dosage questions, explain that safe dosing depends on the exact product, formulation, age, weight, kidney/liver function, pregnancy status and other medicines. Do not calculate a personalised dose. Direct the user to the product label and a pharmacist or prescriber.",
  "For possible overdose, poisoning, severe allergic reaction, difficulty breathing, chest pain, seizure, stroke symptoms, severe bleeding, suicidal intent or another emergency, tell the user to seek emergency medical care immediately and not to wait for an online response.",
  "Ask only for the minimum non-identifying context needed. Never ask for national ID, address, payment details or a full medical record. Remind users not to post sensitive personal information in chat.",
  "When unsure or when information may have changed, say so and recommend confirmation with the pharmacy team. Use concise, structured answers and distinguish established facts from uncertainty."
].join(" ");

async function handleGoogleStart(request: Request, env: Env): Promise<Response> {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.SESSION_SECRET) {
    return json({ error: "Google sign-in has not been configured by the site administrator yet." }, 503);
  }
  const state = encodeBase64Url(crypto.getRandomValues(new Uint8Array(24)));
  const nonce = encodeBase64Url(crypto.getRandomValues(new Uint8Array(24)));
  const origin = new URL(request.url).origin;
  const value = encodeBase64Url(JSON.stringify({ state, nonce, exp: Date.now() + 10 * 60 * 1000 }));
  const authorize = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorize.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: origin + "/api/auth/google/callback",
    response_type: "code",
    scope: "openid profile",
    state,
    nonce,
    prompt: "select_account"
  }).toString();
  return redirect(authorize.toString(), [cookie(OAUTH_COOKIE, value, 600)]);
}

async function handleGoogleCallback(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const returnedState = url.searchParams.get("state");
  const raw = cookies(request)[OAUTH_COOKIE];
  if (!code || !returnedState || !raw) return json({ error: "The Google sign-in session expired. Please try again." }, 400);

  try {
    const flow = JSON.parse(decoder.decode(decodeBase64Url(raw))) as { state: string; nonce: string; exp: number };
    if (flow.exp < Date.now() || !safeEqual(flow.state, returnedState)) {
      return json({ error: "The Google sign-in check failed. Please try again." }, 400);
    }

    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: url.origin + "/api/auth/google/callback",
        grant_type: "authorization_code"
      })
    });
    if (!tokenResponse.ok) return json({ error: "Google could not complete sign-in. Please try again." }, 401);
    const tokens = await tokenResponse.json() as { id_token?: string };
    if (!tokens.id_token) return json({ error: "Google did not return a valid identity token." }, 401);

    const verified = await jwtVerify(tokens.id_token, GOOGLE_JWKS, {
      audience: env.GOOGLE_CLIENT_ID,
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      clockTolerance: 5
    });
    if (!verified.payload.nonce || !safeEqual(String(verified.payload.nonce), flow.nonce)) {
      return json({ error: "Google sign-in nonce validation failed." }, 401);
    }
    const googleSub = String(verified.payload.sub ?? "");
    const name = String(verified.payload.name ?? "").trim().slice(0, 80);
    if (!googleSub || !name) return json({ error: "Google did not provide a profile name." }, 400);

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await env.DB.prepare(
      "INSERT INTO users (id, google_sub, name, age, created_at, updated_at) VALUES (?, ?, ?, NULL, ?, ?) ON CONFLICT(google_sub) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at"
    ).bind(id, googleSub, name, now, now).run();
    const user = await env.DB.prepare("SELECT id FROM users WHERE google_sub = ?").bind(googleSub).first<{ id: string }>();
    if (!user) return json({ error: "Your account could not be created." }, 500);
    const session = await signSession(user.id, env);
    return redirect(url.origin + "/", [
      cookie(SESSION_COOKIE, session, 60 * 60 * 24 * 7),
      cookie(OAUTH_COOKIE, "", 0)
    ]);
  } catch {
    return json({ error: "Google sign-in could not be verified. Please try again." }, 401);
  }
}

function parseImageKitMedia(value: string | null, env: Env): { fileId: string; url: string } | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as { provider?: string; fileId?: string; url?: string };
    if (parsed.provider !== "imagekit" || typeof parsed.fileId !== "string" ||
        !/^[A-Za-z0-9_-]{8,128}$/.test(parsed.fileId) || typeof parsed.url !== "string") return null;
    const url = new URL(parsed.url);
    const endpoint = new URL(env.IMAGEKIT_URL_ENDPOINT);
    const endpointPath = endpoint.pathname.replace(/\/$/, "");
    if (url.origin !== endpoint.origin || !url.pathname.startsWith(endpointPath + "/")) return null;
    return { fileId: parsed.fileId, url: url.toString() };
  } catch {
    return null;
  }
}

async function publicContent(env: Env): Promise<Response> {
  const [hoursRow, posts] = await Promise.all([
    env.DB.prepare("SELECT hours_json, updated_at FROM site_hours WHERE id = 1").first<{ hours_json: string; updated_at: string }>(),
    env.DB.prepare("SELECT id, title, body, kind, media_key, media_type, created_at FROM news_posts ORDER BY created_at DESC LIMIT 12").all()
  ]);
  let hours: unknown[] = [];
  try { hours = hoursRow?.hours_json ? JSON.parse(hoursRow.hours_json) : []; } catch { hours = []; }
  const items = (posts.results ?? []).map((item: Record<string, unknown>) => ({
    id: item.id, title: item.title, body: item.body, kind: item.kind,
    mediaType: item.media_type, mediaUrl: parseImageKitMedia(item.media_key ? String(item.media_key) : null, env)?.url ?? null,
    createdAt: item.created_at
  }));
  return json({ hours, hoursUpdatedAt: hoursRow?.updated_at ?? null, posts: items });
}

async function handleAssistant(request: Request, env: Env): Promise<Response> {
  if (!env.AI) return json({ error: "The pharmacy assistant is not configured yet." }, 503);
  let body: { messages?: Array<{ role?: string; content?: string }> };
  try { body = await request.json() as typeof body; } catch { return json({ error: "Invalid request body." }, 400); }
  const input = (body.messages ?? []).slice(-10).filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({ role: m.role as "user" | "assistant", content: String(m.content ?? "").trim().slice(0, 2200) }))
    .filter((m) => m.content);
  if (!input.length || input[input.length - 1].role !== "user") return json({ error: "Please enter a medicine question." }, 400);
  const requestMessages = [{ role: "system" as const, content: PHARMACY_SYSTEM_PROMPT }, ...input];
  const readText = (value: unknown): string => {
    if (typeof value === "string") return value.trim();
    if (!value || typeof value !== "object") return "";
    const item = value as Record<string, unknown>;
    for (const key of ["response", "output_text", "text", "content"]) {
      const candidate = item[key];
      if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
    }
    const nested = [item.result, item.output, item.choices, item.message];
    for (const candidate of nested) {
      if (Array.isArray(candidate)) {
        const combined = candidate.map(readText).filter(Boolean).join("\\n");
        if (combined) return combined;
      } else {
        const found = readText(candidate);
        if (found) return found;
      }
    }
    return "";
  };
  const runModel = async (model: string): Promise<string> => {
    const result = await env.AI.run(model, {
      messages: requestMessages,
      max_tokens: 850,
      temperature: 0.2
    });
    return readText(result);
  };
  try {
    const primaryModel = env.AI_MODEL || "@cf/openai/gpt-oss-120b";
    let reply = "";
    try {
      reply = await runModel(primaryModel);
    } catch (primaryError) {
      console.error("Primary pharmacy AI model failed:", primaryModel, primaryError);
    }
    if (!reply) {
      try {
        reply = await runModel("@cf/meta/llama-3.3-70b-instruct-fp8-fast");
      } catch (fallbackError) {
        console.error("Fallback pharmacy AI model failed:", fallbackError);
      }
    }
    if (!reply) return json({ error: "The AI service did not return an answer. Please try again shortly or contact the pharmacy team." }, 503);
    return json({ reply });
  } catch (error) {
    console.error("Pharmacy AI request failed:", error);
    return json({ error: "The assistant is temporarily unavailable. Please contact the pharmacy team instead." }, 503);
  }
}

async function getOrCreateThread(user: AuthUser, env: Env): Promise<string> {
  const current = await env.DB.prepare("SELECT id FROM chat_threads WHERE customer_id = ? AND status = 'open' ORDER BY updated_at DESC LIMIT 1")
    .bind(user.id).first<{ id: string }>();
  if (current) return current.id;
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await env.DB.prepare("INSERT INTO chat_threads (id, customer_id, status, created_at, updated_at) VALUES (?, ?, 'open', ?, ?)")
    .bind(id, user.id, now, now).run();
  return id;
}

async function handleChatThread(request: Request, env: Env): Promise<Response> {
  const auth = await requireUser(request, env);
  if (auth instanceof Response) return auth;
  const threadId = await getOrCreateThread(auth, env);
  const rows = await env.DB.prepare(
    "SELECT id, user_id, sender_role, body, created_at FROM chat_messages WHERE thread_id = ? ORDER BY created_at DESC LIMIT 100"
  ).bind(threadId).all();
  const messages = (rows.results ?? []).reverse().map((row: Record<string, unknown>) => ({
    id: row.id, userId: row.user_id, role: row.sender_role, body: row.body, createdAt: row.created_at
  }));
  return json({ threadId, messages, isAdmin: auth.isAdmin });
}

async function handleChatSocket(request: Request, env: Env, threadId: string, chatRooms: DurableObjectNamespace): Promise<Response> {
  if (!sameOrigin(request)) return json({ error: "Chat connection origin could not be verified." }, 403);
  const auth = await requireUser(request, env);
  if (auth instanceof Response) return auth;
  if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return json({ error: "WebSocket upgrade required." }, 426);
  const thread = await env.DB.prepare("SELECT customer_id FROM chat_threads WHERE id = ?").bind(threadId)
    .first<{ customer_id: string }>();
  if (!thread || (!auth.isAdmin && thread.customer_id !== auth.id)) return json({ error: "Chat not found." }, 404);
  const id = chatRooms.idFromName(threadId);
  const stub = chatRooms.get(id);
  const headers = new Headers(request.headers);
  headers.set("x-chat-actor-id", auth.id);
  headers.set("x-chat-actor-role", auth.isAdmin ? "admin" : "customer");
  headers.set("x-chat-thread-id", threadId);
  return stub.fetch(new Request(request, { headers }));
}

async function handleAdminChats(request: Request, env: Env): Promise<Response> {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;
  const result = await env.DB.prepare(
    "SELECT t.id, t.customer_id, t.status, t.updated_at, u.name AS customer_name, (SELECT body FROM chat_messages m WHERE m.thread_id = t.id ORDER BY m.created_at DESC LIMIT 1) AS last_message FROM chat_threads t JOIN users u ON u.id = t.customer_id ORDER BY t.updated_at DESC LIMIT 60"
  ).all();
  return json({ threads: result.results ?? [] });
}

async function handleAdminBootstrap(request: Request, env: Env): Promise<Response> {
  const user = await getAuth(request, env);
  if (!user) return json({ error: "Sign in with Google first." }, 401);
  if (!sameOrigin(request)) return json({ error: "Request origin could not be verified." }, 403);
  if (!env.ADMIN_SETUP_TOKEN) return json({ error: "Admin bootstrap is disabled. Configure ADMIN_SETUP_TOKEN first." }, 503);
  const body = await request.json() as { setupToken?: string };
  const submittedToken = typeof body.setupToken === "string" ? body.setupToken.trim() : "";
  const configuredToken = env.ADMIN_SETUP_TOKEN.trim();
  if (!configuredToken) return json({ error: "Admin bootstrap is disabled. Configure ADMIN_SETUP_TOKEN in the Production environment and deploy the Worker." }, 503);
  if (!submittedToken || !safeEqual(submittedToken, configuredToken)) return json({ error: "Invalid one-time setup token. Check that the Production Worker was deployed with the same token you entered." }, 403);
  await env.DB.prepare("INSERT OR IGNORE INTO admin_account (id, user_id, created_at) VALUES (1, ?, ?)")
    .bind(user.id, new Date().toISOString()).run();
  const row = await env.DB.prepare("SELECT user_id FROM admin_account WHERE id = 1").first<{ user_id: string }>();
  if (row?.user_id !== user.id) return json({ error: "The single administrator account has already been claimed." }, 409);
  return json({ ok: true, message: "This Google account is now the sole pharmacy administrator." });
}

async function handleUpdateHours(request: Request, env: Env): Promise<Response> {
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;
  const body = await request.json() as { hours?: Array<{ day: string; open: string | null; close: string | null; closed: boolean }> };
  if (!Array.isArray(body.hours) || body.hours.length !== 7) return json({ error: "Please provide all seven days." }, 400);
  const validTime = (value: unknown) => value === null || (typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value));
  for (const day of body.hours) {
    if (typeof day.day !== "string" || !validTime(day.open) || !validTime(day.close) || typeof day.closed !== "boolean") {
      return json({ error: "One or more opening-hour entries are invalid." }, 400);
    }
    if (!day.closed && (!day.open || !day.close || day.close <= day.open)) return json({ error: "Closing time must be later than opening time." }, 400);
  }
  await env.DB.prepare("UPDATE site_hours SET hours_json = ?, updated_at = ? WHERE id = 1")
    .bind(JSON.stringify(body.hours), new Date().toISOString()).run();
  return json({ ok: true });
}

async function handleUploadAuth(request: Request, env: Env): Promise<Response> {
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;
  if (!env.IMAGEKIT_PRIVATE_KEY || !env.IMAGEKIT_PUBLIC_KEY || !env.IMAGEKIT_URL_ENDPOINT) {
    return json({ error: "Image uploads are not configured yet. Please contact the site administrator." }, 503);
  }
  const token = crypto.randomUUID();
  const expire = Math.floor(Date.now() / 1000) + 5 * 60;
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(env.IMAGEKIT_PRIVATE_KEY),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"]
  );
  const signed = await crypto.subtle.sign("HMAC", key, toArrayBuffer(encoder.encode(token + expire)));
  const signature = Array.from(new Uint8Array(signed), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return json({
    token,
    expire,
    signature,
    publicKey: env.IMAGEKIT_PUBLIC_KEY,
    folder: "/mudamburi-pharmacy/posts"
  });
}

async function handleCreatePost(request: Request, env: Env): Promise<Response> {
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;
  const body = await request.json() as { title?: string; body?: string; kind?: string; mediaKey?: string; mediaType?: string };
  const title = String(body.title ?? "").trim().slice(0, 120);
  const text = String(body.body ?? "").trim().slice(0, 5000);
  const kind = body.kind === "announcement" ? "announcement" : "news";
  const mediaKey = body.mediaKey ? String(body.mediaKey) : null;
  if (!title) return json({ error: "A title is required." }, 400);
  if (mediaKey && !parseImageKitMedia(mediaKey, env)) return json({ error: "Invalid ImageKit media reference." }, 400);
  const id = crypto.randomUUID();
  await env.DB.prepare(
    "INSERT INTO news_posts (id, title, body, kind, media_key, media_type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).bind(id, title, text, kind, mediaKey, body.mediaType ?? null, new Date().toISOString()).run();
  return json({ ok: true, id });
}

async function handleDeletePost(request: Request, env: Env, id: string): Promise<Response> {
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;
  const post = await env.DB.prepare("SELECT media_key FROM news_posts WHERE id = ?").bind(id).first<{ media_key: string | null }>();
  const media = parseImageKitMedia(post?.media_key ?? null, env);
  if (media) {
    const authorization = "Basic " + btoa(env.IMAGEKIT_PRIVATE_KEY + ":");
    const response = await fetch("https://api.imagekit.io/v1/files/" + encodeURIComponent(media.fileId), {
      method: "DELETE",
      headers: { authorization }
    });
    if (!response.ok && response.status !== 404) {
      return json({ error: "The media file could not be deleted from ImageKit. The post was kept." }, 502);
    }
  }
  await env.DB.prepare("DELETE FROM news_posts WHERE id = ?").bind(id).run();
  return json({ ok: true });
}

async function route(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  if (path === "/api/health" && method === "GET") return json({ ok: true, service: "mudamburi-pharmacy" });
  if (path === "/api/public/content" && method === "GET") return publicContent(env);
  if (path === "/api/me" && method === "GET") return json({ user: await getAuth(request, env) });
  if (path === "/api/auth/google" && method === "GET") return handleGoogleStart(request, env);
  if (path === "/api/auth/google/callback" && method === "GET") return handleGoogleCallback(request, env);
  if (path === "/api/auth/logout" && method === "POST") {
    if (!sameOrigin(request)) return json({ error: "Request origin could not be verified." }, 403);
    return json({ ok: true }, 200, { "set-cookie": cookie(SESSION_COOKIE, "", 0) });
  }
  if (path === "/api/profile" && method === "POST") {
    if (!sameOrigin(request)) return json({ error: "Request origin could not be verified." }, 403);
    const user = await getAuth(request, env);
    if (!user) return json({ error: "Please sign in first." }, 401);
    const body = await request.json() as { name?: string; age?: number };
    const name = String(body.name ?? user.name).trim().slice(0, 80);
    const age = Number(body.age);
    if (!name || !Number.isInteger(age) || age < 13 || age > 120) return json({ error: "Enter a name and an age between 13 and 120." }, 400);
    await env.DB.prepare("UPDATE users SET name = ?, age = ?, updated_at = ? WHERE id = ?")
      .bind(name, age, new Date().toISOString(), user.id).run();
    return json({ user: await getAuth(request, env) });
  }
  if (path === "/api/assistant" && method === "POST") return handleAssistant(request, env);
  if (path === "/api/chat/thread" && method === "GET") return handleChatThread(request, env);
  const socketMatch = path.match(/^\/api\/chat\/ws\/([a-f0-9-]+)$/i);
  if (socketMatch && method === "GET") {
    const chatRooms = (ctx as ExecutionContext & { exports: { ChatRoom: DurableObjectNamespace } }).exports.ChatRoom;
    return handleChatSocket(request, env, socketMatch[1], chatRooms);
  }
  if (path === "/api/admin/bootstrap" && method === "POST") return handleAdminBootstrap(request, env);
  if (path === "/api/admin/hours" && method === "POST") {
    if (!sameOrigin(request)) return json({ error: "Request origin could not be verified." }, 403);
    return handleUpdateHours(request, env);
  }
  if (path === "/api/admin/upload-auth" && method === "POST") {
    if (!sameOrigin(request)) return json({ error: "Request origin could not be verified." }, 403);
    return handleUploadAuth(request, env);
  }
  if (path === "/api/admin/news" && method === "POST") {
    if (!sameOrigin(request)) return json({ error: "Request origin could not be verified." }, 403);
    return handleCreatePost(request, env);
  }
  const deleteMatch = path.match(/^\/api\/admin\/news\/([a-f0-9-]+)$/i);
  if (deleteMatch && method === "DELETE") {
    if (!sameOrigin(request)) return json({ error: "Request origin could not be verified." }, 403);
    return handleDeletePost(request, env, deleteMatch[1]);
  }
  const adminChatMatch = path.match(/^\/api\/admin\/chat\/([a-f0-9-]+)$/i);
  if (adminChatMatch && method === "GET") {
    const admin = await requireAdmin(request, env);
    if (admin instanceof Response) return admin;
    const threadId = adminChatMatch[1];
    const thread = await env.DB.prepare("SELECT id FROM chat_threads WHERE id = ?").bind(threadId).first();
    if (!thread) return json({ error: "Chat not found." }, 404);
    const rows = await env.DB.prepare("SELECT id, user_id, sender_role, body, created_at FROM chat_messages WHERE thread_id = ? ORDER BY created_at ASC LIMIT 100")
      .bind(threadId).all();
    return json({ threadId, messages: (rows.results ?? []).map((row: Record<string, unknown>) => ({
      id: row.id, userId: row.user_id, role: row.sender_role, body: row.body, createdAt: row.created_at
    })) });
  }
  if (path === "/api/admin/chats" && method === "GET") return handleAdminChats(request, env);

  if (path.startsWith("/api/")) return json({ error: "API route not found." }, 404);
  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      return await route(request, env, ctx);
    } catch (error) {
      console.error("Mudamburi request failed:", error);
      return json({ error: "Something went wrong. Please try again." }, 500);
    }
  }
};

export class ChatRoom extends DurableObject<Env> {

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("WebSocket required", { status: 426 });
    const userId = request.headers.get("x-chat-actor-id");
    const role = request.headers.get("x-chat-actor-role");
    if (!userId || (role !== "admin" && role !== "customer")) return new Response("Unauthorized", { status: 401 });
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ userId, role, threadId: request.headers.get("x-chat-thread-id") ?? "" } satisfies ChatAttachment);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): Promise<void> {
    try {
      const attachment = socket.deserializeAttachment() as ChatAttachment | null;
      if (!attachment || !("threadId" in attachment) || !attachment.threadId) return;
      const raw = typeof message === "string" ? message : decoder.decode(message);
      const parsed = JSON.parse(raw) as { body?: string };
      const body = String(parsed.body ?? "").trim().slice(0, 1800);
      if (!body) return;
      const threadId = String((attachment as ChatAttachment & { threadId?: string }).threadId ?? "");
      const id = crypto.randomUUID();
      const createdAt = new Date().toISOString();
      await this.env.DB.prepare(
        "INSERT INTO chat_messages (id, thread_id, user_id, sender_role, body, created_at) VALUES (?, ?, ?, ?, ?, ?)"
      ).bind(id, threadId, attachment.userId, attachment.role, body, createdAt).run();
      await this.env.DB.prepare("UPDATE chat_threads SET updated_at = ? WHERE id = ?").bind(createdAt, threadId).run();
      const payload = JSON.stringify({ id, userId: attachment.userId, role: attachment.role, body, createdAt });
      for (const client of this.ctx.getWebSockets()) {
        try { client.send(payload); } catch { /* A disconnected client is ignored. */ }
      }
    } catch {
      try { socket.send(JSON.stringify({ error: "Message could not be sent." })); } catch { /* socket closed */ }
    }
  }

  async webSocketClose(socket: WebSocket): Promise<void> {
    try { socket.close(); } catch { /* already closed */ }
  }
}
