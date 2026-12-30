import { getStore } from "@netlify/blobs";
import crypto from "node:crypto";

const CHUNK = 4 * 1024 * 1024; // 4 MB raw bytes per chunk (Netlify Function body limit ~6 MB)
const MAX_MEDIA = {
  image: 10 * 1024 * 1024,  // 10 MB
  video: 100 * 1024 * 1024, // 100 MB
};

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/x-icon",
  "image/vnd.microsoft.icon",
]);

const ALLOWED_VIDEO_TYPES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/ogg",
]);

const ORDER_STATUSES = ["جديد", "قيد المتابعة", "تم التواصل", "مكتمل", "ملغي"];
const VALID_ICONS = new Set(["camera", "mic", "clapper", "broadcast", "drone", "edit", "audio"]);
const VALID_CATS = new Set(["events", "podcast", "video"]);
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

// In-memory login brute-force guard (per warm isolate)
const loginAttempts = new Map();

const dataStore = () => getStore({ name: "tawatur-data", consistency: "strong" });
const mediaStore = () => getStore({ name: "tawatur-media", consistency: "strong" });

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...extraHeaders,
    },
  });
}

function getClientIp(req) {
  const fwd = req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for") || "unknown";
  return fwd.split(",")[0].trim().slice(0, 64);
}

function hashIp(ip) {
  return crypto.createHash("sha256").update("tawatur-rl:" + ip).digest("hex").slice(0, 24);
}

function sha256Buf(str) {
  return crypto.createHash("sha256").update(String(str)).digest();
}

function constantTimeEqual(a, b) {
  const ba = sha256Buf(a);
  const bb = sha256Buf(b);
  return crypto.timingSafeEqual(ba, bb);
}

function signToken(secret) {
  const now = Date.now();
  const payloadObj = { sub: "owner", iat: now, exp: now + SESSION_TTL_MS };
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", "tawatur-session:" + secret)
    .update(payload)
    .digest("base64url");
  return { token: payload + "." + sig, expiresAt: payloadObj.exp };
}

function verifyToken(req) {
  const secret = process.env.SAWT_ADMIN_KEY;
  if (!secret) return { ok: false, status: 503, error: "not_configured" };
  const auth = req.headers.get("authorization") || "";
  const m = /^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(auth.trim());
  if (!m) return { ok: false, status: 401, error: "unauthorized" };
  const [payload, sig] = m[1].split(".");
  const expected = crypto
    .createHmac("sha256", "tawatur-session:" + secret)
    .update(payload)
    .digest("base64url");
  if (!constantTimeEqual(sig, expected)) {
    return { ok: false, status: 401, error: "unauthorized" };
  }
  try {
    const obj = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!obj || obj.sub !== "owner" || typeof obj.exp !== "number" || Date.now() > obj.exp) {
      return { ok: false, status: 401, error: "expired" };
    }
    return { ok: true };
  } catch {
    return { ok: false, status: 401, error: "unauthorized" };
  }
}

function riyadhNow() {
  const now = new Date();
  const riyadhMs = now.getTime() + 3 * 60 * 60 * 1000;
  const r = new Date(riyadhMs);
  const pad = (n) => String(n).padStart(2, "0");
  const Y = r.getUTCFullYear();
  const M = pad(r.getUTCMonth() + 1);
  const D = pad(r.getUTCDate());
  const h = pad(r.getUTCHours());
  const m = pad(r.getUTCMinutes());
  const s = pad(r.getUTCSeconds());
  return {
    ymd: `${Y}${M}${D}`,
    iso: `${Y}-${M}-${D}T${h}:${m}:${s}+03:00`,
    display: `${Y}-${M}-${D} ${h}:${m} (توقيت الرياض)`,
  };
}

function str(v, maxLen) {
  return typeof v === "string" ? v.trim().slice(0, maxLen) : "";
}

function safeUrl(v, maxLen = 600) {
  const s = str(v, maxLen);
  if (!s) return "";
  // Allow relative paths (no protocol) or http/https URLs only
  if (/^(https?:\/\/|\/|images\/|brand\/|media\/)/i.test(s)) {
    if (/[\u0000-\u001f]/.test(s)) return "";
    return s;
  }
  return "";
}

function sanitizeContent(d) {
  if (!d || typeof d !== "object") return null;
  const seo = {
    title: str(d.seo?.title, 180),
    description: str(d.seo?.description, 400),
  };
  const hero = {
    brandName: str(d.hero?.brandName, 80),
    brandNameEn: str(d.hero?.brandNameEn, 80),
    subtitle: str(d.hero?.subtitle, 280),
    ctaPrimary: str(d.hero?.ctaPrimary, 60),
    ctaSecondary: str(d.hero?.ctaSecondary, 60),
    ctaReel: str(d.hero?.ctaReel, 60),
    headerCta: str(d.hero?.headerCta, 60),
  };
  const sections = {
    servicesTitle: str(d.sections?.servicesTitle, 120),
    servicesIntro: str(d.sections?.servicesIntro, 400),
    workTitle: str(d.sections?.workTitle, 120),
    workIntro: str(d.sections?.workIntro, 400),
    btsTitle: str(d.sections?.btsTitle, 120),
    btsIntro: str(d.sections?.btsIntro, 400),
    processTitle: str(d.sections?.processTitle, 120),
    processIntro: str(d.sections?.processIntro, 400),
    contactTitle: str(d.sections?.contactTitle, 120),
    contactIntro: str(d.sections?.contactIntro, 400),
  };
  const services = Array.isArray(d.services)
    ? d.services.slice(0, 20).map((sv, idx) => ({
        id: str(sv?.id, 40).replace(/[^a-zA-Z0-9_-]/g, "") || `svc-${idx + 1}`,
        title: str(sv?.title, 140),
        description: str(sv?.description, 600),
        items: Array.isArray(sv?.items)
          ? sv.items.slice(0, 12).map((it) => str(it, 160)).filter(Boolean)
          : [],
        icon: VALID_ICONS.has(sv?.icon) ? sv.icon : "camera",
        ctaLabel: str(sv?.ctaLabel, 80),
        orderValue: str(sv?.orderValue, 80),
        image: safeUrl(sv?.image, 600),
        featured: Boolean(sv?.featured),
      })).filter((sv) => sv.title)
    : [];

  const bts = {
    aboutText: str(d.bts?.aboutText, 1200),
    gallery: Array.isArray(d.bts?.gallery)
      ? d.bts.gallery.slice(0, 12).map((g) => ({
          caption: str(g?.caption, 120),
          image: safeUrl(g?.image, 600),
          alt: str(g?.alt, 180),
        }))
      : [],
    capabilities: Array.isArray(d.bts?.capabilities)
      ? d.bts.capabilities.slice(0, 20).map((c) => ({
          icon: VALID_ICONS.has(c?.icon) ? c.icon : "camera",
          label: str(c?.label, 120),
        })).filter((c) => c.label)
      : [],
  };

  const steps = Array.isArray(d.steps)
    ? d.steps.slice(0, 12).map((st) => ({
        title: str(st?.title, 120),
        description: str(st?.description, 400),
      })).filter((st) => st.title)
    : [];

  const work = Array.isArray(d.work)
    ? d.work.slice(0, 60).map((w, idx) => ({
        id: str(w?.id, 60).replace(/[^a-zA-Z0-9_-]/g, "") || `work-${idx + 1}`,
        title: str(w?.title, 160),
        category: VALID_CATS.has(w?.category) ? w.category : "video",
        thumb: safeUrl(w?.thumb, 600),
        videoUrl: safeUrl(w?.videoUrl, 600),
        isSample: Boolean(w?.isSample),
        ...(str(w?.description, 600) ? { description: str(w?.description, 600) } : {}),
      })).filter((w) => w.title)
    : [];

  const contact = {
    phone: str(d.contact?.phone, 60),
    email: str(d.contact?.email, 120),
    address: str(d.contact?.address, 240),
    whatsapp: str(d.contact?.whatsapp, 80),
    social: {
      x: safeUrl(d.contact?.social?.x, 300),
      instagram: safeUrl(d.contact?.social?.instagram, 300),
      tiktok: safeUrl(d.contact?.social?.tiktok, 300),
      youtube: safeUrl(d.contact?.social?.youtube, 300),
      snapchat: safeUrl(d.contact?.social?.snapchat, 300),
      linkedin: safeUrl(d.contact?.social?.linkedin, 300),
    },
  };

  const join = {
    title: str(d.join?.title, 120),
    text1: str(d.join?.text1, 800),
    text2: str(d.join?.text2, 800),
    whatsapp: normalizeWaNumber(d.join?.whatsapp) || DEFAULT_JOIN_WHATSAPP,
  };

  const footer = {
    tagline: str(d.footer?.tagline, 280),
    copyright: str(d.footer?.copyright, 240),
  };

  return {
    seo,
    hero,
    sections,
    services,
    bts,
    steps,
    work,
    contact,
    join,
    footer,
    updatedAt: riyadhNow().iso,
  };
}

async function getMediaMap(ms) {
  return (await ms.get("map", { type: "json" })) || {};
}

async function removeMediaFile(ms, id) {
  if (!id) return;
  const meta = await ms.get(`meta/${id}`, { type: "json" });
  if (meta && meta.chunks > 0) {
    const deletes = [];
    for (let i = 0; i < meta.chunks; i++) {
      deletes.push(ms.delete(`chunk/${id}/${i}`));
    }
    await Promise.all(deletes);
  }
  await ms.delete(`meta/${id}`);
}


// ==================== JOIN US (applications) ====================
const DEFAULT_JOIN_WHATSAPP = "966568565622";
const APPLICATION_STATUSES = ["جديد", "قيد المراجعة", "مقبول", "غير مناسب"];
const JOIN_TRACKS = ["كتابة المحتوى", "التصوير", "التعليق الصوتي", "الإخراج", "الإضاءة", "التصميم", "المونتاج", "أخرى"];
const APPLY_CHUNK = CHUNK;
const MB = 1024 * 1024;
const APPLY_LIMITS = { cv: 10 * MB, doc: 10 * MB, image: 10 * MB, video: 100 * MB };
const APPLY_TYPES = {
  "application/pdf": { kind: "doc", ext: "pdf", roles: ["cv", "work"] },
  "application/msword": { kind: "doc", ext: "doc", roles: ["cv"] },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": { kind: "doc", ext: "docx", roles: ["cv"] },
  "image/jpeg": { kind: "image", ext: "jpg", roles: ["cv", "work"] },
  "image/png": { kind: "image", ext: "png", roles: ["cv", "work"] },
  "image/webp": { kind: "image", ext: "webp", roles: ["cv", "work"] },
  "video/mp4": { kind: "video", ext: "mp4", roles: ["work"] },
  "video/webm": { kind: "video", ext: "webm", roles: ["work"] },
  "video/quicktime": { kind: "video", ext: "mov", roles: ["work"] },
};
const EXT_TYPES = {
  pdf: "application/pdf", doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
  mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", mov: "video/quicktime",
};
const APPLY_ID_RE = /^[a-f0-9]{32}$/;
const APP_ID_RE = /^APP-[0-9]{8}-[A-F0-9]{6}$/;

function normalizeWaNumber(v) {
  if (typeof v !== "string") return "";
  let d = v.replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("00")) d = d.slice(2);
  if (/^05\d{8}$/.test(d)) d = "966" + d.slice(1);
  else if (/^5\d{8}$/.test(d)) d = "966" + d;
  return /^\d{8,15}$/.test(d) ? d : "";
}

function normalizeAsciiDigits(v) {
  return String(v || "")
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) - 0x06f0));
}

// Saudi mobile: 05XXXXXXXX or +9665XXXXXXXX (also accepts 00966 / 966 without +)
function normalizeSaudiMobile(v) {
  let s = normalizeAsciiDigits(v).replace(/[\s\-().]/g, "");
  if (s.startsWith("00966")) s = "+" + s.slice(2);
  if (/^05\d{8}$/.test(s)) return "+966" + s.slice(1);
  if (/^(\+?966)5\d{8}$/.test(s)) return "+966" + s.replace(/^\+?966/, "");
  return "";
}

function safePortfolioUrl(v) {
  let s = str(v, 500);
  if (!s) return "";
  if (!/^https?:\/\//i.test(s)) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return ""; // javascript:, data:, etc.
    s = "https://" + s;
  }
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    if (!u.hostname.includes(".")) return "";
    return u.toString().slice(0, 600);
  } catch {
    return "";
  }
}

function cleanFileName(name, fallbackExt) {
  let n = str(name, 160).replace(/[\\\/:*?"<>|\u0000-\u001f\u007f]/g, "_").trim();
  if (!n) n = "file." + fallbackExt;
  return n.slice(0, 120);
}

function resolveApplyType(type, name, role) {
  let t = String(type || "").split(";")[0].trim().toLowerCase();
  const ext = (String(name || "").split(".").pop() || "").toLowerCase();
  if (!APPLY_TYPES[t]) {
    // iOS sometimes sends an empty or generic type; fall back to the extension
    if ((!t || t === "application/octet-stream") && EXT_TYPES[ext]) t = EXT_TYPES[ext];
  }
  const info = APPLY_TYPES[t];
  if (!info || !info.roles.includes(role)) return null;
  return { type: t, ...info };
}

function sniffMatches(type, buf) {
  const b = new Uint8Array(buf);
  const ascii = (start, len) => String.fromCharCode(...b.slice(start, start + len));
  if (b.length < 4) return false;
  switch (type) {
    case "application/pdf":
      return ascii(0, 4) === "%PDF";
    case "application/msword":
      return b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
      return b[0] === 0x50 && b[1] === 0x4b && (b[2] === 0x03 || b[2] === 0x05);
    case "image/jpeg":
      return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    case "image/png":
      return b[0] === 0x89 && ascii(1, 3) === "PNG";
    case "image/webp":
      return ascii(0, 4) === "RIFF" && b.length >= 12 && ascii(8, 4) === "WEBP";
    case "video/mp4":
    case "video/quicktime": {
      if (b.length < 12) return false;
      const box = ascii(4, 4);
      return ["ftyp", "moov", "mdat", "wide", "free", "skip"].includes(box);
    }
    case "video/webm":
      return b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3;
    default:
      return false;
  }
}

async function rateLimit(ds, bucket, ip, max, windowMs) {
  const key = `ratelimit/${bucket}/` + hashIp(ip);
  const nowMs = Date.now();
  const rl = (await ds.get(key, { type: "json" })) || { times: [] };
  const recent = (Array.isArray(rl.times) ? rl.times : []).filter((t) => nowMs - t < windowMs);
  if (recent.length >= max) return false;
  recent.push(nowMs);
  await ds.setJSON(key, { times: recent });
  return true;
}

async function deleteApplyFile(ms, id) {
  if (!APPLY_ID_RE.test(id || "")) return;
  const meta = await ms.get(`apply/meta/${id}`, { type: "json" });
  if (meta && meta.chunks > 0) {
    await Promise.all(Array.from({ length: meta.chunks }, (_, i) => ms.delete(`apply/chunk/${id}/${i}`)));
  }
  await ms.delete(`apply/meta/${id}`);
}

async function cleanupStaleApplyFiles(ms) {
  // Best-effort: remove uploads never attached to an application after 48h
  try {
    const listed = await ms.list({ prefix: "apply/meta/" });
    const cutoff = Date.now() - 48 * 60 * 60 * 1000;
    for (const b of (listed?.blobs || []).slice(0, 200)) {
      const meta = await ms.get(b.key, { type: "json" });
      if (meta && !meta.applicationId && meta.createdMs && meta.createdMs < cutoff) {
        await deleteApplyFile(ms, b.key.split("/")[2]);
      }
    }
  } catch {}
}

function contentDisposition(meta) {
  const inline = meta.kind !== "doc" || meta.ext === "pdf";
  const asciiName = (meta.name || "file").replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "'");
  const utf8Name = encodeURIComponent(meta.name || "file").replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
  return `${inline ? "inline" : "attachment"}; filename="${asciiName}"; filename*=UTF-8''${utf8Name}`;
}

async function serveApplyFile(req, ms, id) {
  if (!APPLY_ID_RE.test(id)) return new Response("Bad request", { status: 400 });
  const meta = await ms.get(`apply/meta/${id}`, { type: "json" });
  if (!meta || meta.status !== "ready") return new Response("Not found", { status: 404 });
  const base = {
    "content-type": meta.type,
    "content-disposition": contentDisposition(meta),
    "accept-ranges": "bytes",
    "x-content-type-options": "nosniff",
    "x-robots-tag": "noindex, nofollow",
    "cache-control": "private, max-age=3600",
  };
  if (req.method === "HEAD") {
    return new Response(null, { status: 200, headers: { ...base, "content-length": String(meta.size) } });
  }
  const range = req.headers.get("range");
  if (range || meta.size > APPLY_CHUNK) {
    let start = 0;
    let end = meta.size - 1;
    const m = /bytes=(\d*)-(\d*)/.exec(range || "");
    if (m) {
      if (m[1] === "" && m[2]) start = Math.max(0, meta.size - Number(m[2]));
      else {
        start = Number(m[1]) || 0;
        if (m[2]) end = Math.min(Number(m[2]), meta.size - 1);
      }
    }
    if (start >= meta.size || start > end) {
      return new Response(null, { status: 416, headers: { "content-range": `bytes */${meta.size}` } });
    }
    if (!range && meta.kind !== "video") {
      const n = meta.chunks;
      let i = 0;
      const body = new ReadableStream({
        async pull(controller) {
          if (i >= n) return controller.close();
          const buf = await ms.get(`apply/chunk/${id}/${i++}`, { type: "arrayBuffer" });
          controller.enqueue(new Uint8Array(buf));
        },
      });
      return new Response(body, { headers: { ...base, "content-length": String(meta.size) } });
    }
    const ci = Math.floor(start / APPLY_CHUNK);
    end = Math.min(end, (ci + 1) * APPLY_CHUNK - 1);
    const buf = await ms.get(`apply/chunk/${id}/${ci}`, { type: "arrayBuffer" });
    if (!buf) return new Response("Not found", { status: 404 });
    const slice = buf.slice(start - ci * APPLY_CHUNK, end - ci * APPLY_CHUNK + 1);
    return new Response(slice, {
      status: 206,
      headers: { ...base, "content-range": `bytes ${start}-${end}/${meta.size}`, "content-length": String(slice.byteLength) },
    });
  }
  const buf = await ms.get(`apply/chunk/${id}/0`, { type: "arrayBuffer" });
  if (!buf) return new Response("Not found", { status: 404 });
  return new Response(buf, { headers: { ...base, "content-length": String(buf.byteLength) } });
}

async function handleApply(req, url, parts) {
  const ds = dataStore();
  const ms = mediaStore();
  const op = parts[1] || "";

  // Public: serve an uploaded applicant file by unguessable id
  if ((req.method === "GET" || req.method === "HEAD") && op === "file") {
    return serveApplyFile(req, ms, parts[2] || "");
  }

  // Public: start an upload (returns unguessable id)
  if (req.method === "POST" && op === "upload") {
    let body;
    try { body = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
    const role = body?.role === "cv" ? "cv" : body?.role === "work" ? "work" : "";
    if (!role) return json({ error: "bad_role" }, 400);
    const info = resolveApplyType(body?.type, body?.name, role);
    if (!info) return json({ error: "bad_type" }, 415);
    const size = Number(body?.size);
    const limit = role === "cv" ? APPLY_LIMITS.cv : APPLY_LIMITS[info.kind];
    if (!Number.isInteger(size) || size <= 0) return json({ error: "bad_size" }, 400);
    if (size > limit) return json({ error: "too_large", limit }, 413);
    const chunks = Math.ceil(size / APPLY_CHUNK);
    if (!(await rateLimit(ds, "apply-upload", getClientIp(req), 40, 60 * 60 * 1000))) {
      return json({ error: "rate_limited" }, 429);
    }
    const id = crypto.randomBytes(16).toString("hex");
    await ms.setJSON(`apply/meta/${id}`, {
      role, type: info.type, kind: info.kind, ext: info.ext, size, chunks,
      name: cleanFileName(body?.name, info.ext),
      status: "uploading", applicationId: "",
      createdMs: Date.now(), createdAt: riyadhNow().iso,
    });
    if (Math.random() < 0.1) await cleanupStaleApplyFiles(ms);
    return json({ ok: true, id, chunks, chunkSize: APPLY_CHUNK });
  }

  // Public: upload one chunk
  if (req.method === "POST" && op === "chunk") {
    const id = url.searchParams.get("id") || "";
    const i = Number(url.searchParams.get("i"));
    if (!APPLY_ID_RE.test(id) || !Number.isInteger(i) || i < 0 || i >= 25) return json({ error: "bad_params" }, 400);
    const meta = await ms.get(`apply/meta/${id}`, { type: "json" });
    if (!meta || meta.status !== "uploading" || i >= meta.chunks) return json({ error: "not_found" }, 404);
    const buf = await req.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > APPLY_CHUNK) return json({ error: "chunk_size" }, 413);
    await ms.set(`apply/chunk/${id}/${i}`, buf);
    return json({ ok: true });
  }

  // Public: finish an upload (verifies size and real file type)
  if (req.method === "POST" && op === "commit") {
    let body;
    try { body = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
    const id = String(body?.id || "");
    if (!APPLY_ID_RE.test(id)) return json({ error: "bad_id" }, 400);
    const meta = await ms.get(`apply/meta/${id}`, { type: "json" });
    if (!meta) return json({ error: "not_found" }, 404);
    if (meta.status === "ready") return json({ ok: true, id, url: `/api/apply/file/${id}`, name: meta.name, size: meta.size, type: meta.type });
    let total = 0;
    let first = null;
    for (let i = 0; i < meta.chunks; i++) {
      const buf = await ms.get(`apply/chunk/${id}/${i}`, { type: "arrayBuffer" });
      if (!buf) { await deleteApplyFile(ms, id); return json({ error: "missing_chunk" }, 400); }
      if (i === 0) first = buf;
      total += buf.byteLength;
    }
    if (total !== meta.size) { await deleteApplyFile(ms, id); return json({ error: "size_mismatch" }, 400); }
    if (!sniffMatches(meta.type, first)) { await deleteApplyFile(ms, id); return json({ error: "bad_type" }, 415); }
    meta.status = "ready";
    await ms.setJSON(`apply/meta/${id}`, meta);
    return json({ ok: true, id, url: `/api/apply/file/${id}`, name: meta.name, size: meta.size, type: meta.type, kind: meta.kind });
  }

  // Public: submit an application
  if (req.method === "POST" && !op) {
    const raw = await req.text();
    if (raw.length > 20_000) return json({ error: "too_large" }, 413);
    let p;
    try { p = JSON.parse(raw); } catch { return json({ error: "bad_json" }, 400); }
    if (!p || typeof p !== "object") return json({ error: "bad_json" }, 400);
    if (str(p["bot-field"] || p.website, 200)) return json({ ok: true, ignored: true });

    const name = str(p.name, 120);
    const track = str(p.track, 60);
    const trackOther = str(p.trackOther, 80);
    const phoneRaw = str(p.phone, 40);
    const portfolioRaw = str(p.portfolio, 500);
    const cvId = str(p.cvId, 40);
    const workIds = Array.isArray(p.workIds) ? p.workIds.map((x) => str(x, 40)).filter(Boolean) : [];

    const errors = {};
    if (name.length < 2) errors.name = "name";
    if (!JOIN_TRACKS.includes(track)) errors.track = "track";
    if (track === "أخرى" && !trackOther) errors.trackOther = "trackOther";
    const phone = normalizeSaudiMobile(phoneRaw);
    if (!phone) errors.phone = "phone";
    const portfolio = portfolioRaw ? safePortfolioUrl(portfolioRaw) : "";
    if (portfolioRaw && !portfolio) errors.portfolio = "portfolio";
    if (workIds.length > 3) errors.works = "too_many";
    if (new Set(workIds).size !== workIds.length) errors.works = "duplicate";
    if (Object.keys(errors).length) return json({ error: "validation", fields: errors }, 400);

    // Validate files
    let cv = null;
    if (cvId) {
      if (!APPLY_ID_RE.test(cvId)) return json({ error: "validation", fields: { cv: "bad" } }, 400);
      const m = await ms.get(`apply/meta/${cvId}`, { type: "json" });
      if (!m || m.status !== "ready" || m.role !== "cv" || m.applicationId) return json({ error: "validation", fields: { cv: "bad" } }, 400);
      cv = { id: cvId, name: m.name, size: m.size, type: m.type, kind: m.kind };
    }
    const works = [];
    for (const wid of workIds) {
      if (!APPLY_ID_RE.test(wid) || wid === cvId) return json({ error: "validation", fields: { works: "bad" } }, 400);
      const m = await ms.get(`apply/meta/${wid}`, { type: "json" });
      if (!m || m.status !== "ready" || m.role !== "work" || m.applicationId) return json({ error: "validation", fields: { works: "bad" } }, 400);
      works.push({ id: wid, name: m.name, size: m.size, type: m.type, kind: m.kind });
    }

    if (!(await rateLimit(ds, "apply-submit", getClientIp(req), 6, 60 * 60 * 1000))) {
      return json({ error: "rate_limited" }, 429);
    }

    const ts = riyadhNow();
    const id = `APP-${ts.ymd}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const application = {
      id,
      createdAtIso: ts.iso,
      createdAtDisplay: ts.display,
      updatedAtIso: ts.iso,
      name,
      track,
      trackOther: track === "أخرى" ? trackOther : "",
      phone,
      portfolio,
      cv,
      works,
      status: "جديد",
      note: "",
    };
    await ds.setJSON(`application/${id}`, application);
    for (const f of [cv, ...works].filter(Boolean)) {
      const m = await ms.get(`apply/meta/${f.id}`, { type: "json" });
      if (m) { m.applicationId = id; await ms.setJSON(`apply/meta/${f.id}`, m); }
    }

    const content = await ds.get("content", { type: "json" });
    const whatsapp = normalizeWaNumber(content?.join?.whatsapp) || DEFAULT_JOIN_WHATSAPP;
    return json({
      ok: true,
      id,
      whatsapp,
      application: {
        ...application,
        cv: cv ? { ...cv, url: `/api/apply/file/${cv.id}` } : null,
        works: works.map((w) => ({ ...w, url: `/api/apply/file/${w.id}` })),
      },
    }, 201);
  }

  return json({ error: "not_found" }, 404);
}

async function handleApplicationsAdmin(req, parts) {
  const auth = verifyToken(req);
  if (!auth.ok) return json({ error: auth.error }, auth.status);
  const ds = dataStore();
  const ms = mediaStore();
  const appId = parts[1] || "";

  if (req.method === "GET" && !appId) {
    const listed = await ds.list({ prefix: "application/" });
    const items = (
      await Promise.all((listed?.blobs || []).map((b) => ds.get(b.key, { type: "json" }).catch(() => null)))
    ).filter(Boolean);
    items.sort((a, b) => String(b.createdAtIso || "").localeCompare(String(a.createdAtIso || "")));
    const withUrls = items.map((a) => ({
      ...a,
      cv: a.cv ? { ...a.cv, url: `/api/apply/file/${a.cv.id}` } : null,
      works: (a.works || []).map((w) => ({ ...w, url: `/api/apply/file/${w.id}` })),
    }));
    const counts = { all: items.length };
    for (const st of APPLICATION_STATUSES) counts[st] = 0;
    for (const a of items) if (counts[a.status] !== undefined) counts[a.status] += 1;
    return json({ applications: withUrls, counts });
  }

  if (!APP_ID_RE.test(appId)) return json({ error: "bad_id" }, 400);

  if (req.method === "PATCH") {
    const existing = await ds.get(`application/${appId}`, { type: "json" });
    if (!existing) return json({ error: "not_found" }, 404);
    let body;
    try { body = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
    if (typeof body.status === "string") {
      if (!APPLICATION_STATUSES.includes(body.status)) return json({ error: "bad_status" }, 400);
      existing.status = body.status;
    }
    if (typeof body.note === "string") existing.note = body.note.slice(0, 2000);
    existing.updatedAtIso = riyadhNow().iso;
    await ds.setJSON(`application/${appId}`, existing);
    return json({ ok: true, application: existing });
  }

  if (req.method === "DELETE") {
    const existing = await ds.get(`application/${appId}`, { type: "json" });
    if (!existing) return json({ error: "not_found" }, 404);
    for (const f of [existing.cv, ...(existing.works || [])].filter(Boolean)) {
      await deleteApplyFile(ms, f.id);
    }
    await ds.delete(`application/${appId}`);
    return json({ ok: true });
  }

  return json({ error: "method_not_allowed" }, 405);
}

export default async (req) => {
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
  const resource = parts[0] || "";

  // ==================== AUTH ====================
  if (resource === "auth") {
    const op = parts[1] || "";
    if (op === "login" && req.method === "POST") {
      const secret = process.env.SAWT_ADMIN_KEY;
      if (!secret) return json({ error: "not_configured" }, 503);

      const ip = getClientIp(req);
      const now = Date.now();
      const rec = loginAttempts.get(ip) || { count: 0, resetAt: now + 5 * 60 * 1000 };
      if (now > rec.resetAt) {
        rec.count = 0;
        rec.resetAt = now + 5 * 60 * 1000;
      }
      if (rec.count >= 15) {
        return json({ error: "too_many_attempts" }, 429);
      }
      rec.count += 1;
      loginAttempts.set(ip, rec);

      let body;
      try {
        body = await req.json();
      } catch {
        return json({ error: "bad_json" }, 400);
      }
      const passcode = typeof body?.passcode === "string" ? body.passcode : "";
      if (!passcode || !constantTimeEqual(passcode, secret)) {
        return json({ error: "invalid_passcode" }, 401);
      }
      loginAttempts.delete(ip);
      const { token, expiresAt } = signToken(secret);
      return json({ ok: true, token, expiresAt });
    }
    if (op === "verify" && req.method === "GET") {
      const v = verifyToken(req);
      if (!v.ok) return json({ error: v.error }, v.status);
      return json({ ok: true });
    }
    return json({ error: "not_found" }, 404);
  }

  // ==================== CONTENT ====================
  if (resource === "content") {
    const ds = dataStore();
    if (req.method === "GET") {
      const ms = mediaStore();
      const [content, media] = await Promise.all([
        ds.get("content", { type: "json" }),
        getMediaMap(ms),
      ]);
      return json({ content: content || null, media: media || {} });
    }
    const auth = verifyToken(req);
    if (!auth.ok) return json({ error: auth.error }, auth.status);

    if (req.method === "PUT") {
      const raw = await req.text();
      if (raw.length > 500_000) return json({ error: "too_large" }, 413);
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        return json({ error: "bad_json" }, 400);
      }
      const clean = sanitizeContent(parsed);
      if (!clean) return json({ error: "bad_data" }, 400);
      await ds.setJSON("content", clean);
      return json({ ok: true, content: clean });
    }
    if (req.method === "DELETE") {
      await ds.delete("content");
      return json({ ok: true });
    }
    return json({ error: "method_not_allowed" }, 405);
  }

  // ==================== ORDERS ====================
  if (resource === "orders") {
    const ds = dataStore();
    const orderId = parts[1] || "";

    // Public: create order
    if (req.method === "POST" && !orderId) {
      const raw = await req.text();
      if (raw.length > 20_000) return json({ error: "too_large" }, 413);

      let payload = {};
      const ct = (req.headers.get("content-type") || "").toLowerCase();
      if (ct.includes("application/json")) {
        try {
          payload = JSON.parse(raw);
        } catch {
          return json({ error: "bad_json" }, 400);
        }
      } else {
        const sp = new URLSearchParams(raw);
        for (const [k, v] of sp.entries()) payload[k] = v;
      }

      // Honeypot spam check
      if (str(payload["bot-field"] || payload.website, 200)) {
        return json({ ok: true, ignored: true });
      }

      // Rate sanity check (10 orders per 10 minutes per IP)
      const ipKey = "ratelimit/" + hashIp(getClientIp(req));
      const nowMs = Date.now();
      const rl = (await ds.get(ipKey, { type: "json" })) || { times: [] };
      const recent = (Array.isArray(rl.times) ? rl.times : []).filter((t) => nowMs - t < 10 * 60 * 1000);
      if (recent.length >= 10) {
        return json({ error: "rate_limited" }, 429);
      }

      const service = str(payload.service, 100);
      const name = str(payload.name, 120);
      const contact = str(payload.contact, 160);
      const eventDate = str(payload["event-date"] || payload.eventDate, 40);
      const city = str(payload.city, 100);
      const message = str(payload.message, 3000);

      if (!name || !contact || !service || !message) {
        return json({ error: "missing_fields" }, 400);
      }

      const ts = riyadhNow();
      const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
      const id = `ORD-${ts.ymd}-${rand}`;

      const order = {
        id,
        createdAtIso: ts.iso,
        createdAtDisplay: ts.display,
        updatedAtIso: ts.iso,
        service,
        name,
        contact,
        eventDate,
        city,
        message,
        status: "جديد",
        note: "",
      };

      recent.push(nowMs);
      await Promise.all([
        ds.setJSON(`order/${id}`, order),
        ds.setJSON(ipKey, { times: recent }),
      ]);

      return json({ ok: true, id, order }, 201);
    }

    // Admin-only order routes
    const auth = verifyToken(req);
    if (!auth.ok) return json({ error: auth.error }, auth.status);

    if (req.method === "GET" && !orderId) {
      const listed = await ds.list({ prefix: "order/" });
      const blobs = listed?.blobs || [];
      const items = (
        await Promise.all(blobs.map((b) => ds.get(b.key, { type: "json" }).catch(() => null)))
      ).filter(Boolean);

      items.sort((a, b) => String(b.createdAtIso || "").localeCompare(String(a.createdAtIso || "")));

      const counts = { all: items.length };
      for (const st of ORDER_STATUSES) counts[st] = 0;
      for (const o of items) {
        if (counts[o.status] !== undefined) counts[o.status] += 1;
      }
      return json({ orders: items, counts });
    }

    if (orderId && !/^ORD-[A-Z0-9-]+$/i.test(orderId)) {
      return json({ error: "bad_id" }, 400);
    }

    if (req.method === "PATCH" && orderId) {
      const existing = await ds.get(`order/${orderId}`, { type: "json" });
      if (!existing) return json({ error: "not_found" }, 404);
      let body;
      try {
        body = await req.json();
      } catch {
        return json({ error: "bad_json" }, 400);
      }
      if (typeof body.status === "string") {
        if (!ORDER_STATUSES.includes(body.status)) return json({ error: "bad_status" }, 400);
        existing.status = body.status;
      }
      if (typeof body.note === "string") {
        existing.note = body.note.slice(0, 2000);
      }
      existing.updatedAtIso = riyadhNow().iso;
      await ds.setJSON(`order/${orderId}`, existing);
      return json({ ok: true, order: existing });
    }

    if (req.method === "DELETE" && orderId) {
      await ds.delete(`order/${orderId}`);
      return json({ ok: true });
    }

    return json({ error: "method_not_allowed" }, 405);
  }

  // ==================== JOIN US ====================
  if (resource === "apply") {
    return handleApply(req, url, parts);
  }
  if (resource === "applications") {
    return handleApplicationsAdmin(req, parts);
  }

  // ==================== MEDIA ====================
  if (resource === "media") {
    const ms = mediaStore();
    const op = parts[1] || "list";

    if (req.method === "GET" && op === "list") {
      return json(await getMediaMap(ms));
    }

    if ((req.method === "GET" || req.method === "HEAD") && op === "file") {
      const id = parts[2] || "";
      if (!/^[a-z0-9-]{8,64}$/.test(id)) return new Response("Bad request", { status: 400 });
      const meta = await ms.get(`meta/${id}`, { type: "json" });
      if (!meta) return new Response("Not found", { status: 404 });

      const base = {
        "content-type": meta.type,
        "accept-ranges": "bytes",
        "x-content-type-options": "nosniff",
        "cache-control": "public, max-age=31536000, immutable",
      };

      if (req.method === "HEAD") {
        return new Response(null, { status: 200, headers: { ...base, "content-length": String(meta.size) } });
      }

      const range = req.headers.get("range");
      if (range || meta.size > CHUNK) {
        let start = 0;
        let end = meta.size - 1;
        const m = /bytes=(\d*)-(\d*)/.exec(range || "");
        if (m) {
          if (m[1] === "" && m[2]) {
            start = Math.max(0, meta.size - Number(m[2]));
          } else {
            start = Number(m[1]) || 0;
            if (m[2]) end = Math.min(Number(m[2]), meta.size - 1);
          }
        }
        if (start >= meta.size || start > end) {
          return new Response(null, { status: 416, headers: { "content-range": `bytes */${meta.size}` } });
        }
        if (!range && meta.type.startsWith("image/")) {
          const n = meta.chunks;
          let i = 0;
          const body = new ReadableStream({
            async pull(controller) {
              if (i >= n) return controller.close();
              const buf = await ms.get(`chunk/${id}/${i++}`, { type: "arrayBuffer" });
              controller.enqueue(new Uint8Array(buf));
            },
          });
          return new Response(body, { headers: { ...base, "content-length": String(meta.size) } });
        }
        const ci = Math.floor(start / CHUNK);
        end = Math.min(end, (ci + 1) * CHUNK - 1);
        const buf = await ms.get(`chunk/${id}/${ci}`, { type: "arrayBuffer" });
        if (!buf) return new Response("Not found", { status: 404 });
        const slice = buf.slice(start - ci * CHUNK, end - ci * CHUNK + 1);
        return new Response(slice, {
          status: 206,
          headers: {
            ...base,
            "content-range": `bytes ${start}-${end}/${meta.size}`,
            "content-length": String(slice.byteLength),
          },
        });
      }

      const buf = await ms.get(`chunk/${id}/0`, { type: "arrayBuffer" });
      if (!buf) return new Response("Not found", { status: 404 });
      return new Response(buf, { headers: { ...base, "content-length": String(buf.byteLength) } });
    }

    // Admin-only media mutations
    const auth = verifyToken(req);
    if (!auth.ok) return json({ error: auth.error }, auth.status);

    if (req.method === "POST" && op === "chunk") {
      const id = url.searchParams.get("id") || "";
      const i = Number(url.searchParams.get("i"));
      if (!/^[a-z0-9-]{8,64}$/.test(id) || !Number.isInteger(i) || i < 0 || i >= 30) {
        return json({ error: "bad_params" }, 400);
      }
      const buf = await req.arrayBuffer();
      if (buf.byteLength === 0 || buf.byteLength > CHUNK) {
        return json({ error: "chunk_size" }, 413);
      }
      await ms.set(`chunk/${id}/${i}`, buf);
      return json({ ok: true });
    }

    if (req.method === "POST" && op === "commit") {
      let body;
      try {
        body = await req.json();
      } catch {
        return json({ error: "bad_json" }, 400);
      }
      const { slot, id, type, size, chunks } = body || {};
      const cleanType = String(type || "").split(";")[0].trim().toLowerCase();
      const kind = cleanType.startsWith("image/") ? "image" : cleanType.startsWith("video/") ? "video" : "";

      if (!/^[a-z0-9-]{8,64}$/.test(String(id || ""))) return json({ error: "bad_id" }, 400);
      if (kind === "image" && !ALLOWED_IMAGE_TYPES.has(cleanType)) return json({ error: "bad_type" }, 415);
      if (kind === "video" && !ALLOWED_VIDEO_TYPES.has(cleanType)) return json({ error: "bad_type" }, 415);
      if (!kind) return json({ error: "bad_type" }, 415);
      if (typeof size !== "number" || size <= 0 || size > MAX_MEDIA[kind]) return json({ error: "too_large" }, 413);
      if (chunks !== Math.ceil(size / CHUNK)) return json({ error: "bad_chunks" }, 400);

      await ms.setJSON(`meta/${id}`, { type: cleanType, kind, size, chunks, createdAt: riyadhNow().iso });
      const entry = {
        id,
        kind,
        type: cleanType,
        size,
        v: Date.now(),
        url: `/api/media/file/${id}`,
      };

      const slotName = typeof slot === "string" ? slot.trim() : "";
      if (slotName && slotName !== "free") {
        if (!/^[a-z0-9_-]{2,48}$/i.test(slotName)) return json({ error: "bad_slot" }, 400);
        const map = await getMediaMap(ms);
        const old = map[slotName];
        map[slotName] = entry;
        await ms.setJSON("map", map);
        if (old && old.id && old.id !== id) {
          await removeMediaFile(ms, old.id);
        }
      }

      return json({ ok: true, ...entry });
    }

    if (req.method === "DELETE" && op === "slot") {
      const slotName = parts[2] || "";
      if (!/^[a-z0-9_-]{2,48}$/i.test(slotName)) return json({ error: "bad_slot" }, 400);
      const map = await getMediaMap(ms);
      const old = map[slotName];
      delete map[slotName];
      await ms.setJSON("map", map);
      if (old && old.id) await removeMediaFile(ms, old.id);
      return json({ ok: true });
    }

    if (req.method === "DELETE" && op === "file") {
      const id = parts[2] || "";
      if (!/^[a-z0-9-]{8,64}$/.test(id)) return json({ error: "bad_id" }, 400);
      await removeMediaFile(ms, id);
      return json({ ok: true });
    }

    return json({ error: "not_found" }, 404);
  }

  return json({ error: "not_found" }, 404);
};

export const config = {
  path: "/api/*",
};
