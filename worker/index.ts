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
    scope: "openid profile email",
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
    const email = String(verified.payload.email ?? "").trim().toLowerCase();
    const emailVerified = verified.payload.email_verified === true;
    if (!googleSub || !name) return json({ error: "Google did not provide a profile name." }, 400);
    if (email === "mudamburipharm23@gmail.com" && !emailVerified) {
      return json({ error: "Google could not verify the designated administrator email address." }, 403);
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await env.DB.prepare(
      "INSERT INTO users (id, google_sub, name, age, created_at, updated_at) VALUES (?, ?, ?, NULL, ?, ?) ON CONFLICT(google_sub) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at"
    ).bind(id, googleSub, name, now, now).run();
    const user = await env.DB.prepare("SELECT id FROM users WHERE google_sub = ?").bind(googleSub).first<{ id: string }>();
    if (!user) return json({ error: "Your account could not be created." }, 500);
    if (email === "mudamburipharm23@gmail.com" && emailVerified) {
      await env.DB.prepare(
        "INSERT INTO admin_account (id, user_id, created_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET user_id = excluded.user_id, created_at = excluded.created_at"
      ).bind(user.id, now).run();
    }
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

async function readLimitedRequestText(request: Request, maxBytes: number): Promise<string> {
  const reader = request.body?.getReader();
  if (!reader) return "";
  let total = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error("REQUEST_BODY_TOO_LARGE");
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return text;
  } finally {
    reader.releaseLock();
  }
}

async function handleAssistant(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (!env.AI) return json({ error: "The pharmacy assistant is not configured yet." }, 503);

  const ipAddress = request.headers.get("cf-connecting-ip") ?? "unknown";
  const rateLimitKey = await crypto.subtle.importKey(
    "raw", encoder.encode(env.SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const ipDigest = new Uint8Array(await crypto.subtle.sign("HMAC", rateLimitKey, encoder.encode(ipAddress)));
  const limiterName = Array.from(ipDigest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  try {
    const namespaces = (ctx as ExecutionContext & { exports: { AiRateLimiter: DurableObjectNamespace } }).exports;
    const limiter = namespaces.AiRateLimiter.get(namespaces.AiRateLimiter.idFromName("assistant:" + limiterName));
    const decision = await limiter.fetch("https://rate-limit/check", { method: "POST" });
    if (decision.status === 429) {
      const retryAfter = decision.headers.get("retry-after") ?? "60";
      return json({ error: "Too many assistant questions in a short period. Please try again shortly." }, 429, { "retry-after": retryAfter });
    }
    if (!decision.ok) return json({ error: "The assistant is temporarily unavailable. Please try again shortly." }, 503);
  } catch (error) {
    console.error("Pharmacy assistant rate limiter failed:", error);
    return json({ error: "The assistant is temporarily unavailable. Please try again shortly." }, 503);
  }

  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > 24 * 1024) {
    return json({ error: "Your question is too large. Please shorten it and try again." }, 413);
  }
  let body: { messages?: unknown };
  try {
    const raw = await readLimitedRequestText(request, 24 * 1024);
    body = JSON.parse(raw) as typeof body;
  } catch (error) {
    if (error instanceof Error && error.message === "REQUEST_BODY_TOO_LARGE") {
      return json({ error: "Your question is too large. Please shorten it and try again." }, 413);
    }
    return json({ error: "Invalid request body." }, 400);
  }
  if (!Array.isArray(body.messages)) return json({ error: "Please enter a medicine question." }, 400);
  const input = body.messages.slice(-10)
    .filter((m): m is { role: string; content: string } => !!m && typeof m === "object" &&
      ((m as { role?: unknown }).role === "user" || (m as { role?: unknown }).role === "assistant") &&
      typeof (m as { content?: unknown }).content === "string")
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content.trim().slice(0, 1800) }))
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


async function signedChatVoiceUrl(filePath: string, env: Env): Promise<string> {
  const endpoint = env.IMAGEKIT_URL_ENDPOINT.replace(/\/+$/, "");
  const expires = Math.floor(Date.now() / 1000) + 15 * 60;
  const key = await crypto.subtle.importKey("raw", encoder.encode(env.IMAGEKIT_PRIVATE_KEY), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const signatureBytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(filePath + expires)));
  const signature = Array.from(signatureBytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return endpoint + filePath + "?ik-t=" + expires + "&ik-s=" + signature;
}

async function presentChatMessage(row: Record<string, unknown>, env: Env) {
  let body = String(row.body ?? "");
  try {
    const parsed = JSON.parse(body) as { type?: string; filePath?: string; mimeType?: string; duration?: number };
    if (parsed.type === "voice" && typeof parsed.filePath === "string" &&
      parsed.filePath.startsWith("/mudamburi-pharmacy/private-chat/" + String(row.thread_id ?? "") + "/")) {
      body = JSON.stringify({
        type: "voice",
        url: await signedChatVoiceUrl(parsed.filePath, env),
        mimeType: String(parsed.mimeType ?? "audio/webm"),
        duration: Number(parsed.duration ?? 0)
      });
    }
  } catch { /* Ordinary text message. */ }
  return { id: row.id, userId: row.user_id, role: row.sender_role, body, createdAt: row.created_at };
}

async function handleChatUpload(request: Request, env: Env): Promise<Response> {
  const user = await requireUser(request, env);
  if (user instanceof Response) return user;
  if (!env.IMAGEKIT_PRIVATE_KEY?.trim() || !env.IMAGEKIT_URL_ENDPOINT?.trim()) {
    return json({ error: "Private voice storage is not configured." }, 503);
  }
  let form: FormData;
  try { form = await request.formData(); } catch { return json({ error: "Could not read the voice recording." }, 400); }
  const threadId = String(form.get("threadId") ?? "");
  const file = form.get("file");
  const duration = Number(form.get("duration"));
  if (!/^[a-f0-9-]{36}$/i.test(threadId)) return json({ error: "Invalid chat thread." }, 400);
  const thread = await env.DB.prepare("SELECT customer_id FROM chat_threads WHERE id = ?").bind(threadId).first<{ customer_id: string }>();
  if (!thread || (!user.isAdmin && thread.customer_id !== user.id)) return json({ error: "Chat not found." }, 404);
  if (!(file instanceof File) || !file.size || file.size > 8 * 1024 * 1024) return json({ error: "Voice recordings must be smaller than 8 MB." }, 413);
  const allowed = new Set(["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav"]);
  if (!allowed.has(file.type)) return json({ error: "Unsupported voice format. Please use a supported browser." }, 415);
  if (!Number.isInteger(duration) || duration < 1 || duration > 60) return json({ error: "Voice messages are limited to 60 seconds." }, 400);
  const extension = file.type === "audio/ogg" ? ".ogg"
    : file.type === "audio/mp4" ? ".m4a"
    : file.type === "audio/mpeg" ? ".mp3"
    : file.type === "audio/wav" ? ".wav" : ".webm";
  const upload = new FormData();
  upload.append("file", file, "voice-" + crypto.randomUUID() + extension);
  upload.append("fileName", "voice-" + crypto.randomUUID());
  upload.append("folder", "/mudamburi-pharmacy/private-chat/" + threadId);
  upload.append("isPrivateFile", "true");
  upload.append("useUniqueFileName", "true");
  upload.append("overwriteFile", "false");
  let response: Response;
  try {
    response = await fetch("https://upload.imagekit.io/api/v1/files/upload", {
      method: "POST",
      headers: { authorization: "Basic " + btoa(env.IMAGEKIT_PRIVATE_KEY + ":") },
      body: upload
    });
  } catch { return json({ error: "Could not reach private voice storage. Please retry." }, 502); }
  const raw = await response.text();
  let result: { filePath?: string; message?: string } = {};
  try { result = JSON.parse(raw) as typeof result; } catch { /* handled below */ }
  if (!response.ok || !result.filePath || !result.filePath.startsWith("/mudamburi-pharmacy/private-chat/" + threadId + "/")) {
    console.error("Private chat voice upload rejected:", response.status, raw.slice(0, 500));
    return json({ error: "Private voice upload failed. Please try again." }, 502);
  }
  return json({ filePath: result.filePath, mimeType: file.type, duration });
}

async function handleChatThread(request: Request, env: Env): Promise<Response> {
  const auth = await requireUser(request, env);
  if (auth instanceof Response) return auth;
  const threadId = await getOrCreateThread(auth, env);
  const rows = await env.DB.prepare(
    "SELECT id, thread_id, user_id, sender_role, body, created_at FROM chat_messages WHERE thread_id = ? ORDER BY created_at DESC LIMIT 100"
  ).bind(threadId).all();
  const messages = await Promise.all((rows.results ?? []).reverse().map((row: Record<string, unknown>) => presentChatMessage(row, env)));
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
  const threads = (result.results ?? []).map((row: Record<string, unknown>) => {
    let lastMessage = row.last_message == null ? null : String(row.last_message);
    try {
      const parsed = JSON.parse(lastMessage ?? "") as { type?: string };
      if (parsed.type === "voice") lastMessage = "Voice message";
    } catch { /* Ordinary text preview. */ }
    return { ...row, last_message: lastMessage };
  });
  return json({ threads });
}

async function handleUpdateHours(request: Request, env: Env): Promise<Response> {
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;
  let body: { hours?: Array<{ day: string; open: string | null; close: string | null; closed: boolean }> };
  try { body = await request.json() as typeof body; }
  catch { return json({ error: "Invalid opening-hours request." }, 400); }
  if (!Array.isArray(body.hours) || body.hours.length !== 7) return json({ error: "Please provide all seven days." }, 400);
  const expectedDays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const validTime = (value: unknown) => value === null || (typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value));
  for (const [index, day] of body.hours.entries()) {
    if (!day || typeof day !== "object" ||
        day.day !== expectedDays[index] || !validTime(day.open) || !validTime(day.close) || typeof day.closed !== "boolean") {
      return json({ error: "One or more opening-hour entries are invalid or out of order." }, 400);
    }
    if (day.closed && (day.open !== null || day.close !== null)) {
      return json({ error: "Closed days must not include opening or closing times." }, 400);
    }
    if (!day.closed && (!day.open || !day.close || day.close <= day.open)) return json({ error: "Closing time must be later than opening time." }, 400);
  }
  await env.DB.prepare("UPDATE site_hours SET hours_json = ?, updated_at = ? WHERE id = 1")
    .bind(JSON.stringify(body.hours), new Date().toISOString()).run();
  return json({ ok: true });
}

async function handleMediaUpload(request: Request, env: Env): Promise<Response> {
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;
  const privateKey = env.IMAGEKIT_PRIVATE_KEY?.trim();
  if (!privateKey || !env.IMAGEKIT_PUBLIC_KEY?.trim() || !env.IMAGEKIT_URL_ENDPOINT?.trim()) {
    return json({ error: "Image uploads are not configured. Check the ImageKit API keys and URL endpoint in Cloudflare." }, 503);
  }

  let incoming: FormData;
  try { incoming = await request.formData(); }
  catch { return json({ error: "The upload form could not be read. Please choose the file again." }, 400); }
  const file = incoming.get("file");
  if (!(file instanceof File) || !file.size) return json({ error: "Choose an image, video or audio file to upload." }, 400);
  const isVideo = file.type.startsWith("video/");
  const maxBytes = (isVideo ? 90 : 24) * 1024 * 1024;
  if (file.size > maxBytes) {
    return json({ error: isVideo ? "Videos must be 90 MB or smaller on this hosting plan." : "Images and audio files must be 24 MB or smaller." }, 413);
  }
  const allowed = new Set(["image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm", "audio/mpeg", "audio/mp4", "audio/ogg", "audio/wav"]);
  if (!allowed.has(file.type)) return json({ error: "This file type is not supported. Use JPG, PNG, WebP, MP4, WebM, MP3, M4A, OGG or WAV." }, 415);

  const upload = new FormData();
  upload.append("file", file, file.name || "pharmacy-update");
  upload.append("fileName", (file.name || "pharmacy-update").slice(0, 180));
  upload.append("folder", "/mudamburi-pharmacy/posts");
  upload.append("useUniqueFileName", "true");
  upload.append("overwriteFile", "false");

  let response: Response;
  try {
    response = await fetch("https://upload.imagekit.io/api/v1/files/upload", {
      method: "POST",
      headers: { authorization: "Basic " + btoa(privateKey + ":") },
      body: upload
    });
  } catch (error) {
    console.error("ImageKit upload connection failed:", error);
    return json({ error: "Could not connect to ImageKit. Please try again." }, 502);
  }

  const raw = await response.text();
  let result: { fileId?: string; url?: string; message?: string; help?: string } = {};
  try { result = JSON.parse(raw) as typeof result; } catch { /* handled below */ }
  if (!response.ok || !result.fileId || !result.url) {
    console.error("ImageKit upload rejected:", response.status, raw.slice(0, 1000));
    const message = response.status === 401 || response.status === 403
      ? "ImageKit rejected the server API key. Verify that IMAGEKIT_PRIVATE_KEY is the active private_ key from the same ImageKit account as the public key."
      : (result.message || "ImageKit could not accept this file. Check the file size and account upload limits.");
    return json({ error: message }, response.status === 401 || response.status === 403 ? 502 : 502);
  }
  return json({ fileId: result.fileId, url: result.url });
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

const API_CATALOG = "/.well-known/api-catalog";
const API_DESCRIPTION = {
  name: "Mudamburi Pharmacy public API",
  description: "Read-only public information endpoints for Mudamburi Pharmacy in Chivi, Zimbabwe.",
  version: "1.0.0",
  documentation: "/api-docs",
  specification: "/openapi.json",
  endpoints: [
    { path: "/api/health", method: "GET", purpose: "Service health status", authentication: "none" },
    { path: "/api/public/content", method: "GET", purpose: "Published pharmacy opening hours and public news", authentication: "none" }
  ]
};

function discoveryResponse(path: string, method: string): Response | null {
  if (path === API_CATALOG && (method === "GET" || method === "HEAD")) {
    const headers = new Headers({
      "content-type": "application/linkset+json; profile=\"https://www.rfc-editor.org/info/rfc9727\"",
      "cache-control": "public, max-age=300",
      "link": '</.well-known/api-catalog>; rel="api-catalog"'
    });
    const body = JSON.stringify({
      linkset: [{
        anchor: "https://mudamburipharmacy.co.zw/",
        item: [
          { href: "https://mudamburipharmacy.co.zw/api/health", title: "Service health", type: "application/json" },
          { href: "https://mudamburipharmacy.co.zw/api/public/content", title: "Published pharmacy content", type: "application/json" }
        ]
      }]
    });
    return new Response(method === "HEAD" ? null : body, { status: 200, headers });
  }
  if (path === "/openapi.json" && (method === "GET" || method === "HEAD")) {
    const body = {
      openapi: "3.1.0",
      info: { title: "Mudamburi Pharmacy Public API", version: "1.0.0", description: API_DESCRIPTION.description },
      servers: [{ url: "https://mudamburipharmacy.co.zw" }],
      paths: {
        "/api/health": {
          get: {
            summary: "Check service health",
            responses: {
              "200": {
                description: "Service is available",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        ok: { type: "boolean" },
                        service: { type: "string" }
                      }
                    }
                  }
                }
              }
            }
          }
        },
        "/api/public/content": {
          get: {
            summary: "Get published opening hours and pharmacy updates",
            responses: {
              "200": {
                description: "Public pharmacy content",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        hours: { type: "array", items: { type: "object" } },
                        posts: { type: "array", items: { type: "object" } }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    };
    return new Response(method === "HEAD" ? null : JSON.stringify(body), { status: 200, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=300" } });
  }
  if (path === "/site-description.json" && (method === "GET" || method === "HEAD")) {
    return new Response(method === "HEAD" ? null : JSON.stringify(API_DESCRIPTION), { status: 200, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=300" } });
  }
  if (path === "/api-docs" && (method === "GET" || method === "HEAD")) {
    const body = "# Mudamburi Pharmacy API\\n\\nRead-only public endpoints:\\n\\n- GET /api/health — service health.\\n- GET /api/public/content — published opening hours and pharmacy news.\\n\\nThe API catalog is available at /.well-known/api-catalog and the OpenAPI description at /openapi.json. No authentication is required for these two public endpoints.\\n";
    return new Response(method === "HEAD" ? null : body, { status: 200, headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=300" } });
  }
  return null;
}

async function route(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  // No MCP or A2A agent resources are published by this pharmacy website.
  // Return a real 404 rather than SPA fallback HTML at ARD's well-known paths.
  if ((path === "/.well-known/ard.json" || path === "/.well-known/ai-catalog.json") && (method === "GET" || method === "HEAD")) {
    return new Response(method === "HEAD" ? null : "Not Found", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300" }
    });
  }

  const discovery = discoveryResponse(path, method);
  if (discovery) return discovery;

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
  if (path === "/api/assistant" && method === "POST") {
    if (!sameOrigin(request)) return json({ error: "Request origin could not be verified." }, 403);
    return handleAssistant(request, env, ctx);
  }
  if (path === "/api/chat/thread" && method === "GET") return handleChatThread(request, env);
  if (path === "/api/chat/upload" && method === "POST") {
    if (!sameOrigin(request)) return json({ error: "Request origin could not be verified." }, 403);
    return handleChatUpload(request, env);
  }
  const socketMatch = path.match(/^\/api\/chat\/ws\/([a-f0-9-]+)$/i);
  if (socketMatch && method === "GET") {
    const chatRooms = (ctx as ExecutionContext & { exports: { ChatRoom: DurableObjectNamespace } }).exports.ChatRoom;
    return handleChatSocket(request, env, socketMatch[1], chatRooms);
  }
  if (path === "/api/admin/hours" && method === "POST") {
    if (!sameOrigin(request)) return json({ error: "Request origin could not be verified." }, 403);
    return handleUpdateHours(request, env);
  }
  if (path === "/api/admin/upload" && method === "POST") {
    if (!sameOrigin(request)) return json({ error: "Request origin could not be verified." }, 403);
    return handleMediaUpload(request, env);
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
    const rows = await env.DB.prepare("SELECT id, thread_id, user_id, sender_role, body, created_at FROM chat_messages WHERE thread_id = ? ORDER BY created_at DESC LIMIT 100")
      .bind(threadId).all();
    const latestMessages = (rows.results ?? []).reverse();
    return json({ threadId, messages: await Promise.all(latestMessages.map((row: Record<string, unknown>) => presentChatMessage(row, env))) });
  }
  if (path === "/api/admin/chats" && method === "GET") return handleAdminChats(request, env);

  if (path.startsWith("/api/")) return json({ error: "API route not found." }, 404);

  const publicPages = new Set(["/", "/care", "/medicine-guide", "/updates", "/hours", "/contact", "/privacy"]);
  const isPageRequest = method === "GET" || method === "HEAD";
  const looksLikeAsset = /\.[^/]+$/.test(path);
  if (isPageRequest && !publicPages.has(path) && !looksLikeAsset) {
    const rootUrl = new URL("/", url);
    const appRequest = new Request(rootUrl.toString(), { method, headers: request.headers });
    const appResponse = await env.ASSETS.fetch(appRequest);
    const headers = new Headers(appResponse.headers);
    headers.set("cache-control", "no-store");
    return new Response(appResponse.body, { status: 404, statusText: "Not Found", headers });
  }
  return env.ASSETS.fetch(request);
}

function withSecurityHeaders(response: Response): Response {
  if (response.status === 101) return response;
  const headers = new Headers(response.headers);
  headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  headers.set("x-content-type-options", "nosniff");
  headers.set("x-frame-options", "DENY");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  headers.set("permissions-policy", "camera=(self), microphone=(self), geolocation=(), payment=()");
  headers.set("cross-origin-opener-policy", "same-origin-allow-popups");
  headers.set("cross-origin-resource-policy", "same-origin");
  if ((headers.get("content-type") ?? "").includes("text/html")) {
    headers.set("content-security-policy", [
      "default-src 'self'", "base-uri 'self'", "object-src 'none'", "frame-ancestors 'none'",
      "form-action 'self'", "script-src 'self'", "script-src-attr 'none'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "img-src 'self' data: blob: https://images.unsplash.com https://ik.imagekit.io https://*.googleusercontent.com",
      "media-src 'self' blob: https://videos.pexels.com https://ik.imagekit.io",
      "connect-src 'self' wss: stun: https://upload.imagekit.io https://ik.imagekit.io",
      "frame-src https://www.youtube-nocookie.com https://www.google.com https://maps.google.com",
      "upgrade-insecure-requests", "require-trusted-types-for 'script'", "trusted-types react"
    ].join("; "));
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      const incomingUrl = new URL(request.url);
      if (incomingUrl.hostname === "www.mudamburipharmacy.co.zw") {
        incomingUrl.hostname = "mudamburipharmacy.co.zw";
        return withSecurityHeaders(new Response(null, {
          status: 308,
          headers: { location: incomingUrl.toString(), "cache-control": "public, max-age=3600" }
        }));
      }
      const response = await route(request, env, ctx);
      const url = new URL(request.url);
      if (url.pathname === "/" && (request.method === "GET" || request.method === "HEAD")) {
        const headers = new Headers(response.headers);
        headers.append("Link", '</.well-known/api-catalog>; rel="api-catalog"');
        headers.append("Link", '</openapi.json>; rel="service-desc"');
        headers.append("Link", '</api-docs>; rel="service-doc"');
        headers.append("Link", '</site-description.json>; rel="describedby"');
        return withSecurityHeaders(new Response(response.body, { status: response.status, statusText: response.statusText, headers }));
      }
      return withSecurityHeaders(response);
    } catch (error) {
      console.error("Mudamburi request failed:", error);
      return withSecurityHeaders(json({ error: "Something went wrong. Please try again." }, 500));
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
      if (raw.length > 64000) return;
      const parsed = JSON.parse(raw) as { body?: string; type?: string; filePath?: string; mimeType?: string; duration?: number; clientMessageId?: string; signal?: { kind?: string; media?: string; sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit } };
      const clientMessageId = typeof parsed.clientMessageId === "string" && /^[a-f0-9-]{36}$/i.test(parsed.clientMessageId)
        ? parsed.clientMessageId : undefined;
      const threadId = attachment.threadId;
      if (parsed.type === "call-signal") {
        const signal = parsed.signal;
        if (!signal || !["offer", "answer", "candidate", "hangup"].includes(String(signal.kind))) return;
        if (signal.media && signal.media !== "audio" && signal.media !== "video") return;
        const payload = JSON.stringify({ type: "call-signal", fromUserId: attachment.userId, signal });
        for (const client of this.ctx.getWebSockets()) {
          const other = client.deserializeAttachment() as ChatAttachment | null;
          if (other && other.userId !== attachment.userId) {
            try { client.send(payload); } catch { /* disconnected participant */ }
          }
        }
        return;
      }
      let body = String(parsed.body ?? "").trim().slice(0, 1800);
      if (parsed.type === "voice") {
        const allowedAudio = new Set(["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav"]);
        if (typeof parsed.filePath !== "string" ||
          !parsed.filePath.startsWith("/mudamburi-pharmacy/private-chat/" + threadId + "/") ||
          !allowedAudio.has(String(parsed.mimeType)) ||
          !Number.isInteger(parsed.duration) || Number(parsed.duration) < 1 || Number(parsed.duration) > 60) return;
        body = JSON.stringify({ type: "voice", filePath: parsed.filePath, mimeType: parsed.mimeType, duration: parsed.duration });
      }
      if (!body) return;
      const id = crypto.randomUUID();
      const createdAt = new Date().toISOString();
      await this.env.DB.prepare(
        "INSERT INTO chat_messages (id, thread_id, user_id, sender_role, body, created_at) VALUES (?, ?, ?, ?, ?, ?)"
      ).bind(id, threadId, attachment.userId, attachment.role, body, createdAt).run();
      await this.env.DB.prepare("UPDATE chat_threads SET updated_at = ? WHERE id = ?").bind(createdAt, threadId).run();
      let outgoingBody = body;
      if (parsed.type === "voice") {
        const voice = JSON.parse(body) as { filePath: string; mimeType: string; duration: number };
        outgoingBody = JSON.stringify({ type: "voice", url: await signedChatVoiceUrl(voice.filePath, this.env), mimeType: voice.mimeType, duration: voice.duration });
      }
      const payload = JSON.stringify({ id, userId: attachment.userId, role: attachment.role, body: outgoingBody, createdAt, clientMessageId });
      for (const client of this.ctx.getWebSockets()) {
        try { client.send(payload); } catch { /* A disconnected client is ignored. */ }
      }
    } catch {
      const rawMessage = typeof message === "string" ? message : "";
      let clientMessageId: string | undefined;
      try {
        const parsed = JSON.parse(rawMessage) as { clientMessageId?: unknown };
        if (typeof parsed.clientMessageId === "string" && /^[a-f0-9-]{36}$/i.test(parsed.clientMessageId)) {
          clientMessageId = parsed.clientMessageId;
        }
      } catch { /* The original message was malformed. */ }
      try { socket.send(JSON.stringify({ error: "Message could not be sent. Your text is still available to retry.", clientMessageId })); } catch { /* socket closed */ }
    }
  }

  async webSocketClose(socket: WebSocket): Promise<void> {
    try { socket.close(); } catch { /* already closed */ }
  }
}


/**
 * Per-IP fixed-window limiter for the public pharmacy information assistant.
 * The visitor IP is hashed before choosing a Durable Object name; only a
 * request counter and time window are stored by the object.
 */
export class AiRateLimiter extends DurableObject<Env> {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
    const now = Date.now();
    const window = Math.floor(now / 60_000);
    const decision = await this.ctx.storage.transaction(async (transaction) => {
      const record = await transaction.get<{ window: number; count: number }>("assistant-rate");
      const count = record?.window === window ? record.count : 0;
      if (count >= 12) {
        return {
          allowed: false,
          retryAfter: Math.max(1, Math.ceil(((window + 1) * 60_000 - now) / 1000))
        };
      }
      await transaction.put("assistant-rate", { window, count: count + 1 });
      return { allowed: true, retryAfter: 0 };
    });
    if (!decision.allowed) {
      return json({ allowed: false }, 429, { "retry-after": String(decision.retryAfter) });
    }
    await this.ctx.storage.setAlarm((window + 2) * 60_000);
    return json({ allowed: true });
  }

  async alarm(): Promise<void> {
    const record = await this.ctx.storage.get<{ window: number; count: number }>("assistant-rate");
    if (!record || Date.now() >= (record.window + 2) * 60_000) {
      await this.ctx.storage.delete("assistant-rate");
    }
  }
}
