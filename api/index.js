// server/apiApp.ts
import express from "express";

// server/authTokens.ts
import crypto from "crypto";
var EPHEMERAL_SECRET = crypto.randomBytes(32).toString("hex");
function getSigningSecret() {
  const configured = process.env.SESSION_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_SECRET;
}
var SESSION_TTL_MS = 1e3 * 60 * 60 * 12;
function toBase64Url(input) {
  return Buffer.from(input).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromBase64Url(input) {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - padded.length % 4) % 4;
  return Buffer.from(padded + "=".repeat(padLen), "base64").toString("utf8");
}
function sign(data) {
  return toBase64Url(
    crypto.createHmac("sha256", getSigningSecret()).update(data).digest()
  );
}
function createSessionToken(user) {
  const payload = {
    username: user.username,
    fullName: user.fullName,
    nickname: user.nickname,
    role: user.role,
    rowIndex: user.rowIndex,
    exp: Date.now() + SESSION_TTL_MS
  };
  const encoded = toBase64Url(JSON.stringify(payload));
  const sig = sign(encoded);
  return `${encoded}.${sig}`;
}
function verifySessionToken(token) {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  const expectedSig = sign(encoded);
  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(fromBase64Url(encoded));
    if (!parsed.username || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
function hashPin(pin) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(pin, salt, 32).toString("hex");
  return `scrypt:${salt}:${derived}`;
}
function verifyPin(inputPin, storedValue) {
  const cleanStored = String(storedValue || "").replace(/^'/, "").trim();
  const cleanInput = String(inputPin || "").trim();
  if (!/^\d{4}$/.test(cleanInput)) return false;
  if (cleanStored.startsWith("scrypt:")) {
    const parts = cleanStored.split(":");
    if (parts.length !== 3) return false;
    const [, salt, storedHash] = parts;
    const derived = crypto.scryptSync(cleanInput, salt, 32);
    const storedBuf = Buffer.from(storedHash, "hex");
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  }
  const normalized = /^\d{1,3}$/.test(cleanStored) ? cleanStored.padStart(4, "0") : cleanStored;
  const a = Buffer.from(cleanInput, "utf8");
  const b = Buffer.from(normalized, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// server/sheetsBackend.ts
import crypto2 from "crypto";
var DEFAULT_SPREADSHEET_ID = "1ApwdHGfQmwJ9hDrD9Pw7oY0dBRc-kRRMcx31gdKn9N8";
var USER_HEADERS = [
  "\u0E0A\u0E37\u0E48\u0E2D-\u0E19\u0E32\u0E21\u0E2A\u0E01\u0E38\u0E25",
  "\u0E0A\u0E37\u0E48\u0E2D\u0E40\u0E25\u0E48\u0E19",
  "\u0E40\u0E1A\u0E2D\u0E23\u0E4C\u0E42\u0E17\u0E23",
  "user",
  "pin",
  "\u0E2A\u0E34\u0E17\u0E18\u0E34\u0E4C",
  "\u0E27\u0E31\u0E19\u0E17\u0E35\u0E48\u0E2A\u0E21\u0E31\u0E04\u0E23",
  "\u0E2A\u0E16\u0E32\u0E19\u0E30"
];
var STOCK_HEADERS = [
  "\u0E27\u0E31\u0E19\u0E17\u0E35\u0E48",
  "\u0E40\u0E27\u0E25\u0E32",
  "\u0E0A\u0E37\u0E48\u0E2D\u0E27\u0E31\u0E2A\u0E14\u0E38",
  "\u0E08\u0E33\u0E19\u0E27\u0E19",
  "\u0E1C\u0E39\u0E49\u0E40\u0E1E\u0E34\u0E48\u0E21",
  "\u0E2B\u0E21\u0E27\u0E14\u0E2B\u0E21\u0E39\u0E48",
  "\u0E2B\u0E19\u0E48\u0E27\u0E22\u0E19\u0E31\u0E1A",
  "\u0E08\u0E33\u0E19\u0E27\u0E19\u0E15\u0E31\u0E49\u0E07\u0E15\u0E49\u0E19",
  "\u0E27\u0E31\u0E19\u0E2B\u0E21\u0E14\u0E2D\u0E32\u0E22\u0E38",
  "\u0E08\u0E38\u0E14\u0E08\u0E31\u0E14\u0E40\u0E01\u0E47\u0E1A",
  "\u0E2B\u0E21\u0E32\u0E22\u0E40\u0E2B\u0E15\u0E38",
  "\u0E23\u0E2B\u0E31\u0E2A\u0E27\u0E31\u0E2A\u0E14\u0E38"
];
var DISBURSEMENT_HEADERS = [
  "\u0E23\u0E2B\u0E31\u0E2A\u0E04\u0E33\u0E02\u0E2D",
  "\u0E27\u0E31\u0E19\u0E17\u0E35\u0E48\u0E02\u0E2D",
  "\u0E40\u0E27\u0E25\u0E32",
  "\u0E23\u0E2B\u0E31\u0E2A\u0E27\u0E31\u0E2A\u0E14\u0E38",
  "\u0E0A\u0E37\u0E48\u0E2D\u0E27\u0E31\u0E2A\u0E14\u0E38",
  "\u0E2B\u0E21\u0E27\u0E14\u0E2B\u0E21\u0E39\u0E48",
  "\u0E08\u0E33\u0E19\u0E27\u0E19\u0E17\u0E35\u0E48\u0E02\u0E2D",
  "\u0E2B\u0E19\u0E48\u0E27\u0E22\u0E19\u0E31\u0E1A",
  "\u0E1C\u0E39\u0E49\u0E02\u0E2D\u0E40\u0E1A\u0E34\u0E01",
  "\u0E0A\u0E37\u0E48\u0E2D\u0E1C\u0E39\u0E49\u0E43\u0E0A\u0E49\u0E1C\u0E39\u0E49\u0E02\u0E2D",
  "\u0E27\u0E31\u0E15\u0E16\u0E38\u0E1B\u0E23\u0E30\u0E2A\u0E07\u0E04\u0E4C",
  "\u0E2A\u0E16\u0E32\u0E19\u0E30",
  "\u0E1C\u0E39\u0E49\u0E2D\u0E19\u0E38\u0E21\u0E31\u0E15\u0E34",
  "\u0E27\u0E31\u0E19\u0E17\u0E35\u0E48\u0E14\u0E33\u0E40\u0E19\u0E34\u0E19\u0E01\u0E32\u0E23",
  "\u0E2B\u0E21\u0E32\u0E22\u0E40\u0E2B\u0E15\u0E38\u0E1C\u0E39\u0E49\u0E2D\u0E19\u0E38\u0E21\u0E31\u0E15\u0E34"
];
var LOG_HEADERS = [
  "\u0E27\u0E31\u0E19\u0E17\u0E35\u0E48",
  "\u0E40\u0E27\u0E25\u0E32",
  "\u0E1C\u0E39\u0E49\u0E14\u0E33\u0E40\u0E19\u0E34\u0E19\u0E01\u0E32\u0E23",
  "\u0E01\u0E32\u0E23\u0E01\u0E23\u0E30\u0E17\u0E33",
  "\u0E23\u0E32\u0E22\u0E01\u0E32\u0E23",
  "\u0E23\u0E32\u0E22\u0E25\u0E30\u0E40\u0E2D\u0E35\u0E22\u0E14"
];
var MATERIAL_CATEGORIES = [
  "\u0E27\u0E31\u0E2A\u0E14\u0E38\u0E2A\u0E33\u0E19\u0E31\u0E01\u0E07\u0E32\u0E19",
  "\u0E2D\u0E38\u0E1B\u0E01\u0E23\u0E13\u0E4C",
  "\u0E22\u0E32",
  "\u0E27\u0E31\u0E04\u0E0B\u0E35\u0E19",
  "\u0E2D\u0E37\u0E48\u0E19\u0E46"
];
var BackendSheetsError = class extends Error {
  constructor(message, status = 500) {
    super(message);
    this.name = "BackendSheetsError";
    this.status = status;
  }
};
function getSpreadsheetId() {
  return process.env.GOOGLE_SPREADSHEET_ID?.trim() || DEFAULT_SPREADSHEET_ID;
}
function getBackendMode() {
  const saEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const saKey = process.env.GOOGLE_PRIVATE_KEY?.trim();
  if (saEmail && saKey) return "service_account";
  const scriptUrl = process.env.GOOGLE_APPS_SCRIPT_URL?.trim();
  if (scriptUrl) return "apps_script";
  return "unconfigured";
}
function getNowDate() {
  const now = /* @__PURE__ */ new Date();
  const bangkok = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Bangkok" }));
  const y = bangkok.getFullYear();
  const m = String(bangkok.getMonth() + 1).padStart(2, "0");
  const d = String(bangkok.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
function getNowTime() {
  const now = /* @__PURE__ */ new Date();
  const bangkok = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Bangkok" }));
  const hh = String(bangkok.getHours()).padStart(2, "0");
  const mm = String(bangkok.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}
var cachedSaToken = null;
function base64UrlEncode(input) {
  return Buffer.from(input).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function getServiceAccountAccessToken() {
  if (cachedSaToken && cachedSaToken.exp > Date.now() + 6e4) {
    return cachedSaToken.token;
  }
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const rawKey = process.env.GOOGLE_PRIVATE_KEY?.trim();
  if (!email || !rawKey) {
    throw new BackendSheetsError(
      "\u0E22\u0E31\u0E07\u0E44\u0E21\u0E48\u0E44\u0E14\u0E49\u0E15\u0E31\u0E49\u0E07\u0E04\u0E48\u0E32 GOOGLE_SERVICE_ACCOUNT_EMAIL \u0E2B\u0E23\u0E37\u0E2D GOOGLE_PRIVATE_KEY",
      503
    );
  }
  const privateKey = rawKey.replace(/\\n/g, "\n");
  const nowSec = Math.floor(Date.now() / 1e3);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: email,
      scope: "https://www.googleapis.com/auth/spreadsheets",
      aud: "https://oauth2.googleapis.com/token",
      exp: nowSec + 3600,
      iat: nowSec
    })
  );
  const signingInput = `${header}.${claim}`;
  const signer = crypto2.createSign("RSA-SHA256");
  signer.update(signingInput);
  const signature = base64UrlEncode(signer.sign(privateKey));
  const assertion = `${signingInput}.${signature}`;
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion
    })
  });
  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    throw new BackendSheetsError(
      `\u0E44\u0E21\u0E48\u0E2A\u0E32\u0E21\u0E32\u0E23\u0E16\u0E22\u0E37\u0E19\u0E22\u0E31\u0E19\u0E15\u0E31\u0E27\u0E15\u0E19 Service Account \u0E44\u0E14\u0E49 (${tokenRes.status}): ${errText.slice(0, 180)}`,
      502
    );
  }
  const data = await tokenRes.json();
  cachedSaToken = {
    token: data.access_token,
    exp: Date.now() + (data.expires_in || 3600) * 1e3
  };
  return data.access_token;
}
async function saFetch(path, options) {
  const token = await getServiceAccountAccessToken();
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${getSpreadsheetId()}`;
  const res = await fetch(`${base}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...options?.headers || {}
    }
  });
  if (!res.ok) {
    let msg = `Google Sheets API error (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error?.message) msg = errBody.error.message;
    } catch {
    }
    throw new BackendSheetsError(msg, res.status);
  }
  return await res.json();
}
function validateAppsScriptUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new BackendSheetsError("\u0E04\u0E48\u0E32 GOOGLE_APPS_SCRIPT_URL \u0E44\u0E21\u0E48\u0E16\u0E39\u0E01\u0E15\u0E49\u0E2D\u0E07", 503);
  }
  if (parsed.protocol !== "https:") {
    throw new BackendSheetsError("GOOGLE_APPS_SCRIPT_URL \u0E15\u0E49\u0E2D\u0E07\u0E43\u0E0A\u0E49 HTTPS \u0E40\u0E17\u0E48\u0E32\u0E19\u0E31\u0E49\u0E19", 503);
  }
  const allowedHosts = ["script.google.com", "script.googleusercontent.com"];
  if (!allowedHosts.includes(parsed.hostname.toLowerCase())) {
    throw new BackendSheetsError(
      "GOOGLE_APPS_SCRIPT_URL \u0E15\u0E49\u0E2D\u0E07\u0E40\u0E1B\u0E47\u0E19\u0E42\u0E14\u0E40\u0E21\u0E19\u0E02\u0E2D\u0E07 script.google.com \u0E40\u0E17\u0E48\u0E32\u0E19\u0E31\u0E49\u0E19",
      503
    );
  }
  return parsed;
}
async function appsScriptCall(action, payload = {}) {
  const rawUrl = process.env.GOOGLE_APPS_SCRIPT_URL?.trim();
  if (!rawUrl) {
    throw new BackendSheetsError("\u0E22\u0E31\u0E07\u0E44\u0E21\u0E48\u0E44\u0E14\u0E49\u0E15\u0E31\u0E49\u0E07\u0E04\u0E48\u0E32 GOOGLE_APPS_SCRIPT_URL", 503);
  }
  const url = validateAppsScriptUrl(rawUrl);
  const secret = process.env.GOOGLE_APPS_SCRIPT_SECRET?.trim() || "";
  const res = await fetch(url.toString(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    redirect: "follow",
    body: JSON.stringify({
      action,
      secret,
      spreadsheetId: getSpreadsheetId(),
      ...payload
    })
  });
  if (!res.ok) {
    throw new BackendSheetsError(
      `Google Apps Script \u0E15\u0E2D\u0E1A\u0E01\u0E25\u0E31\u0E1A\u0E02\u0E49\u0E2D\u0E1C\u0E34\u0E14\u0E1E\u0E25\u0E32\u0E14 (${res.status})`,
      502
    );
  }
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new BackendSheetsError(
      '\u0E44\u0E21\u0E48\u0E2A\u0E32\u0E21\u0E32\u0E23\u0E16\u0E2D\u0E48\u0E32\u0E19\u0E1C\u0E25\u0E25\u0E31\u0E1E\u0E18\u0E4C\u0E08\u0E32\u0E01 Google Apps Script \u0E44\u0E14\u0E49 \u0E01\u0E23\u0E38\u0E13\u0E32\u0E15\u0E23\u0E27\u0E08\u0E2A\u0E2D\u0E1A\u0E27\u0E48\u0E32\u0E44\u0E14\u0E49\u0E15\u0E31\u0E49\u0E07\u0E04\u0E48\u0E32\u0E01\u0E32\u0E23\u0E40\u0E02\u0E49\u0E32\u0E16\u0E36\u0E07\u0E40\u0E1B\u0E47\u0E19 "\u0E17\u0E38\u0E01\u0E04\u0E19 (Anyone)" \u0E41\u0E25\u0E49\u0E27',
      502
    );
  }
  if (json?.ok === false) {
    throw new BackendSheetsError(json.error || "\u0E40\u0E01\u0E34\u0E14\u0E02\u0E49\u0E2D\u0E1C\u0E34\u0E14\u0E1E\u0E25\u0E32\u0E14\u0E08\u0E32\u0E01 Google Apps Script", 400);
  }
  return json;
}
function quoteTab(tabName) {
  return `'${tabName.replace(/'/g, "''")}'`;
}
function normalizeHeader(h) {
  return String(h || "").trim().toLowerCase().replace(/\s+/g, "");
}
function matchTab(tabs, candidates) {
  for (const cand of candidates) {
    const found = tabs.find((t) => t.title.trim().toLowerCase() === cand.toLowerCase());
    if (found) return found.title;
  }
  return null;
}
function getColIndex(headers, aliases, fallbackIndex) {
  const norm = headers.map(normalizeHeader);
  for (const alias of aliases) {
    const idx = norm.indexOf(normalizeHeader(alias));
    if (idx >= 0) return idx;
  }
  return fallbackIndex;
}
function parseNumber(raw, fallback = 0) {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  const cleaned = String(raw ?? "").replace(/,/g, "").trim();
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}
function parseCategory(raw) {
  const val = String(raw || "").trim();
  if (MATERIAL_CATEGORIES.includes(val)) return val;
  if (val.includes("\u0E27\u0E31\u0E04\u0E0B\u0E35\u0E19")) return "\u0E27\u0E31\u0E04\u0E0B\u0E35\u0E19";
  if (val.includes("\u0E22\u0E32") || val.includes("\u0E40\u0E27\u0E0A\u0E20\u0E31\u0E13\u0E11\u0E4C")) return "\u0E22\u0E32";
  if (val.includes("\u0E2D\u0E38\u0E1B\u0E01\u0E23\u0E13\u0E4C") || val.includes("\u0E40\u0E04\u0E23\u0E37\u0E48\u0E2D\u0E07\u0E21\u0E37\u0E2D")) return "\u0E2D\u0E38\u0E1B\u0E01\u0E23\u0E13\u0E4C";
  if (val.includes("\u0E2A\u0E33\u0E19\u0E31\u0E01\u0E07\u0E32\u0E19") || val.includes("\u0E01\u0E23\u0E30\u0E14\u0E32\u0E29") || val.includes("\u0E1B\u0E32\u0E01\u0E01\u0E32")) {
    return "\u0E27\u0E31\u0E2A\u0E14\u0E38\u0E2A\u0E33\u0E19\u0E31\u0E01\u0E07\u0E32\u0E19";
  }
  return "\u0E2D\u0E37\u0E48\u0E19\u0E46";
}
function parseRole(raw) {
  const val = String(raw || "").trim().toLowerCase();
  if (val === "admin" || val === "\u0E41\u0E2D\u0E14\u0E21\u0E34\u0E19" || val === "\u0E1C\u0E39\u0E49\u0E14\u0E39\u0E41\u0E25\u0E23\u0E30\u0E1A\u0E1A") return "admin";
  return "user";
}
function parseAccountStatus(raw) {
  const val = String(raw || "").trim().toLowerCase();
  if (val === "inactive" || val === "\u0E1B\u0E34\u0E14\u0E43\u0E0A\u0E49\u0E07\u0E32\u0E19" || val === "\u0E23\u0E30\u0E07\u0E31\u0E1A") return "inactive";
  return "active";
}
function parseDisbursementStatus(raw) {
  const val = String(raw || "").trim();
  if (val === "\u0E2D\u0E19\u0E38\u0E21\u0E31\u0E15\u0E34\u0E41\u0E25\u0E49\u0E27" || val === "approved" || val === "\u0E2D\u0E19\u0E38\u0E21\u0E31\u0E15\u0E34") return "\u0E2D\u0E19\u0E38\u0E21\u0E31\u0E15\u0E34\u0E41\u0E25\u0E49\u0E27";
  if (val === "\u0E44\u0E21\u0E48\u0E2D\u0E19\u0E38\u0E21\u0E31\u0E15\u0E34" || val === "rejected" || val === "\u0E1B\u0E0F\u0E34\u0E40\u0E2A\u0E18") return "\u0E44\u0E21\u0E48\u0E2D\u0E19\u0E38\u0E21\u0E31\u0E15\u0E34";
  if (val === "\u0E22\u0E01\u0E40\u0E25\u0E34\u0E01" || val === "cancelled" || val === "canceled") return "\u0E22\u0E01\u0E40\u0E25\u0E34\u0E01";
  return "\u0E23\u0E2D\u0E2D\u0E19\u0E38\u0E21\u0E31\u0E15\u0E34";
}
function parseUsers(rows) {
  if (!rows || rows.length <= 1) return [];
  const header = rows[0] || [];
  const iFullName = getColIndex(header, ["\u0E0A\u0E37\u0E48\u0E2D-\u0E19\u0E32\u0E21\u0E2A\u0E01\u0E38\u0E25", "\u0E0A\u0E37\u0E48\u0E2D\u0E19\u0E32\u0E21\u0E2A\u0E01\u0E38\u0E25", "fullname", "name", "\u0E0A\u0E37\u0E48\u0E2D"], 0);
  const iNickname = getColIndex(header, ["\u0E0A\u0E37\u0E48\u0E2D\u0E40\u0E25\u0E48\u0E19", "nickname"], 1);
  const iPhone = getColIndex(header, ["\u0E40\u0E1A\u0E2D\u0E23\u0E4C\u0E42\u0E17\u0E23", "\u0E42\u0E17\u0E23\u0E28\u0E31\u0E1E\u0E17\u0E4C", "phone", "tel"], 2);
  const iUsername = getColIndex(header, ["user", "username", "\u0E0A\u0E37\u0E48\u0E2D\u0E1C\u0E39\u0E49\u0E43\u0E0A\u0E49"], 3);
  const iPin = getColIndex(header, ["pin", "\u0E23\u0E2B\u0E31\u0E2A\u0E1C\u0E48\u0E32\u0E19", "password", "pin4\u0E2B\u0E25\u0E31\u0E01"], 4);
  const iRole = getColIndex(header, ["\u0E2A\u0E34\u0E17\u0E18\u0E34\u0E4C", "role", "level", "\u0E23\u0E30\u0E14\u0E31\u0E1A"], 5);
  const iReg = getColIndex(header, ["\u0E27\u0E31\u0E19\u0E17\u0E35\u0E48\u0E2A\u0E21\u0E31\u0E04\u0E23", "registeredat", "date", "\u0E27\u0E31\u0E19\u0E17\u0E35\u0E48"], 6);
  const iStatus = getColIndex(header, ["\u0E2A\u0E16\u0E32\u0E19\u0E30", "status"], 7);
  const users = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const username = String(row[iUsername] ?? "").trim();
    const fullName = String(row[iFullName] ?? "").trim();
    if (!username && !fullName) continue;
    const rawPin = String(row[iPin] ?? "").replace(/^'/, "").trim();
    users.push({
      rowIndex: r + 1,
      fullName: fullName || username,
      nickname: String(row[iNickname] ?? "").trim(),
      phone: String(row[iPhone] ?? "").replace(/^'/, "").trim(),
      username,
      pin: "",
      // Never expose stored PIN to API clients
      storedPin: rawPin,
      role: parseRole(String(row[iRole] ?? "user")),
      registeredAt: String(row[iReg] ?? "").trim(),
      status: parseAccountStatus(String(row[iStatus] ?? "active"))
    });
  }
  return users;
}
function parseDisbursements(rows) {
  if (!rows || rows.length <= 1) return [];
  const header = rows[0] || [];
  const iReqId = getColIndex(header, ["\u0E23\u0E2B\u0E31\u0E2A\u0E04\u0E33\u0E02\u0E2D", "requestid", "id"], 0);
  const iDate = getColIndex(header, ["\u0E27\u0E31\u0E19\u0E17\u0E35\u0E48\u0E02\u0E2D", "\u0E27\u0E31\u0E19\u0E17\u0E35\u0E48", "requestdate", "date"], 1);
  const iTime = getColIndex(header, ["\u0E40\u0E27\u0E25\u0E32", "requesttime", "time"], 2);
  const iCode = getColIndex(header, ["\u0E23\u0E2B\u0E31\u0E2A\u0E27\u0E31\u0E2A\u0E14\u0E38", "itemcode", "code"], 3);
  const iName = getColIndex(header, ["\u0E0A\u0E37\u0E48\u0E2D\u0E27\u0E31\u0E2A\u0E14\u0E38", "\u0E23\u0E32\u0E22\u0E01\u0E32\u0E23", "itemname"], 4);
  const iCat = getColIndex(header, ["\u0E2B\u0E21\u0E27\u0E14\u0E2B\u0E21\u0E39\u0E48", "category"], 5);
  const iQty = getColIndex(header, ["\u0E08\u0E33\u0E19\u0E27\u0E19\u0E17\u0E35\u0E48\u0E02\u0E2D", "\u0E08\u0E33\u0E19\u0E27\u0E19", "qty", "quantity"], 6);
  const iUnit = getColIndex(header, ["\u0E2B\u0E19\u0E48\u0E27\u0E22\u0E19\u0E31\u0E1A", "\u0E2B\u0E19\u0E48\u0E27\u0E22", "unit"], 7);
  const iReqName = getColIndex(header, ["\u0E1C\u0E39\u0E49\u0E02\u0E2D\u0E40\u0E1A\u0E34\u0E01", "\u0E1C\u0E39\u0E49\u0E40\u0E1A\u0E34\u0E01", "requestername"], 8);
  const iReqUser = getColIndex(header, ["\u0E0A\u0E37\u0E48\u0E2D\u0E1C\u0E39\u0E49\u0E43\u0E0A\u0E49\u0E1C\u0E39\u0E49\u0E02\u0E2D", "requesterusername", "user"], 9);
  const iPurpose = getColIndex(header, ["\u0E27\u0E31\u0E15\u0E16\u0E38\u0E1B\u0E23\u0E30\u0E2A\u0E07\u0E04\u0E4C", "\u0E40\u0E2B\u0E15\u0E38\u0E1C\u0E25", "purpose"], 10);
  const iStatus = getColIndex(header, ["\u0E2A\u0E16\u0E32\u0E19\u0E30", "status"], 11);
  const iApprover = getColIndex(header, ["\u0E1C\u0E39\u0E49\u0E2D\u0E19\u0E38\u0E21\u0E31\u0E15\u0E34", "approver"], 12);
  const iActionDate = getColIndex(header, ["\u0E27\u0E31\u0E19\u0E17\u0E35\u0E48\u0E14\u0E33\u0E40\u0E19\u0E34\u0E19\u0E01\u0E32\u0E23", "actiondate"], 13);
  const iNote = getColIndex(header, ["\u0E2B\u0E21\u0E32\u0E22\u0E40\u0E2B\u0E15\u0E38\u0E1C\u0E39\u0E49\u0E2D\u0E19\u0E38\u0E21\u0E31\u0E15\u0E34", "\u0E2B\u0E21\u0E32\u0E22\u0E40\u0E2B\u0E15\u0E38", "note"], 14);
  const list = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const itemName = String(row[iName] ?? "").trim();
    const requestId = String(row[iReqId] ?? "").trim();
    if (!itemName && !requestId) continue;
    list.push({
      rowIndex: r + 1,
      requestId: requestId || `REQ-${r}`,
      requestDate: String(row[iDate] ?? "").trim(),
      requestTime: String(row[iTime] ?? "").trim(),
      itemCode: String(row[iCode] ?? "").trim(),
      itemName,
      category: parseCategory(String(row[iCat] ?? "")),
      quantity: Math.max(0, parseNumber(row[iQty], 0)),
      unit: String(row[iUnit] ?? "").trim() || "\u0E0A\u0E34\u0E49\u0E19",
      requesterName: String(row[iReqName] ?? "").trim(),
      requesterUsername: String(row[iReqUser] ?? "").trim(),
      purpose: String(row[iPurpose] ?? "").trim(),
      status: parseDisbursementStatus(String(row[iStatus] ?? "\u0E23\u0E2D\u0E2D\u0E19\u0E38\u0E21\u0E31\u0E15\u0E34")),
      approverName: String(row[iApprover] ?? "").trim(),
      actionDate: String(row[iActionDate] ?? "").trim(),
      approverNote: String(row[iNote] ?? "").trim()
    });
  }
  return list;
}
function parseStock(rows, disbursements) {
  if (!rows || rows.length <= 1) return [];
  const header = rows[0] || [];
  const iDate = getColIndex(header, ["\u0E27\u0E31\u0E19\u0E17\u0E35\u0E48", "date"], 0);
  const iTime = getColIndex(header, ["\u0E40\u0E27\u0E25\u0E32", "time"], 1);
  const iName = getColIndex(header, ["\u0E0A\u0E37\u0E48\u0E2D\u0E27\u0E31\u0E2A\u0E14\u0E38", "\u0E23\u0E32\u0E22\u0E01\u0E32\u0E23\u0E27\u0E31\u0E2A\u0E14\u0E38", "\u0E23\u0E32\u0E22\u0E01\u0E32\u0E23", "name", "material"], 2);
  const iQty = getColIndex(header, ["\u0E08\u0E33\u0E19\u0E27\u0E19", "\u0E04\u0E07\u0E40\u0E2B\u0E25\u0E37\u0E2D", "\u0E08\u0E33\u0E19\u0E27\u0E19\u0E04\u0E07\u0E40\u0E2B\u0E25\u0E37\u0E2D", "qty", "quantity"], 3);
  const iAddedBy = getColIndex(header, ["\u0E1C\u0E39\u0E49\u0E40\u0E1E\u0E34\u0E48\u0E21", "addedby", "admin"], 4);
  const iCategory = getColIndex(header, ["\u0E2B\u0E21\u0E27\u0E14\u0E2B\u0E21\u0E39\u0E48", "\u0E1B\u0E23\u0E30\u0E40\u0E20\u0E17", "category"], 5);
  const iUnit = getColIndex(header, ["\u0E2B\u0E19\u0E48\u0E27\u0E22\u0E19\u0E31\u0E1A", "\u0E2B\u0E19\u0E48\u0E27\u0E22", "unit"], 6);
  const iInit = getColIndex(header, ["\u0E08\u0E33\u0E19\u0E27\u0E19\u0E15\u0E31\u0E49\u0E07\u0E15\u0E49\u0E19", "\u0E08\u0E33\u0E19\u0E27\u0E19\u0E40\u0E23\u0E34\u0E48\u0E21\u0E15\u0E49\u0E19", "\u0E08\u0E33\u0E19\u0E27\u0E19\u0E41\u0E23\u0E01\u0E40\u0E02\u0E49\u0E32", "initialquantity", "initial"], 7);
  const iExpiry = getColIndex(header, ["\u0E27\u0E31\u0E19\u0E2B\u0E21\u0E14\u0E2D\u0E32\u0E22\u0E38", "expirydate", "exp"], 8);
  const iLocation = getColIndex(header, ["\u0E08\u0E38\u0E14\u0E08\u0E31\u0E14\u0E40\u0E01\u0E47\u0E1A", "\u0E17\u0E35\u0E48\u0E40\u0E01\u0E47\u0E1A", "location"], 9);
  const iNote = getColIndex(header, ["\u0E2B\u0E21\u0E32\u0E22\u0E40\u0E2B\u0E15\u0E38", "note", "remark"], 10);
  const iCode = getColIndex(header, ["\u0E23\u0E2B\u0E31\u0E2A\u0E27\u0E31\u0E2A\u0E14\u0E38", "\u0E23\u0E2B\u0E31\u0E2A", "code", "id"], 11);
  const outByCode = /* @__PURE__ */ new Map();
  const outByName = /* @__PURE__ */ new Map();
  for (const d of disbursements) {
    if (d.status !== "\u0E2D\u0E19\u0E38\u0E21\u0E31\u0E15\u0E34\u0E41\u0E25\u0E49\u0E27") continue;
    if (d.itemCode) {
      outByCode.set(
        d.itemCode.toLowerCase(),
        (outByCode.get(d.itemCode.toLowerCase()) || 0) + d.quantity
      );
    }
    if (d.itemName) {
      outByName.set(
        d.itemName.toLowerCase(),
        (outByName.get(d.itemName.toLowerCase()) || 0) + d.quantity
      );
    }
  }
  const items = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const name = String(row[iName] ?? "").trim();
    if (!name) continue;
    const qty = Math.max(0, parseNumber(row[iQty], 0));
    const code = String(row[iCode] ?? "").trim();
    const rawInit = String(row[iInit] ?? "").trim();
    const disbursedSoFar = (code ? outByCode.get(code.toLowerCase()) : void 0) ?? outByName.get(name.toLowerCase()) ?? 0;
    let initialQuantity = rawInit ? parseNumber(rawInit, 0) : qty + disbursedSoFar;
    if (initialQuantity < qty) initialQuantity = qty;
    items.push({
      rowIndex: r + 1,
      date: String(row[iDate] ?? "").trim(),
      time: String(row[iTime] ?? "").trim(),
      name,
      quantity: qty,
      addedBy: String(row[iAddedBy] ?? "").trim(),
      category: parseCategory(String(row[iCategory] ?? "")),
      unit: String(row[iUnit] ?? "").trim() || "\u0E0A\u0E34\u0E49\u0E19",
      initialQuantity,
      expiryDate: String(row[iExpiry] ?? "").trim(),
      location: String(row[iLocation] ?? "").trim(),
      note: String(row[iNote] ?? "").trim(),
      code: code || `MAT-${String(r).padStart(4, "0")}`
    });
  }
  return items;
}
function parseLogs(rows) {
  if (!rows || rows.length <= 1) return [];
  const logs = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r] || [];
    if (!row.some((c) => String(c || "").trim())) continue;
    logs.push({
      rowIndex: r + 1,
      date: String(row[0] ?? "").trim(),
      time: String(row[1] ?? "").trim(),
      actor: String(row[2] ?? "").trim(),
      action: String(row[3] ?? "").trim(),
      target: String(row[4] ?? "").trim(),
      details: String(row[5] ?? "").trim()
    });
  }
  return logs.reverse();
}
async function fetchRawWorkspace() {
  const mode = getBackendMode();
  if (mode === "unconfigured") {
    throw new BackendSheetsError(
      "\u0E22\u0E31\u0E07\u0E44\u0E21\u0E48\u0E44\u0E14\u0E49\u0E40\u0E0A\u0E37\u0E48\u0E2D\u0E21\u0E15\u0E48\u0E2D\u0E10\u0E32\u0E19\u0E02\u0E49\u0E2D\u0E21\u0E39\u0E25 Google Sheets \u0E1A\u0E19\u0E40\u0E0B\u0E34\u0E23\u0E4C\u0E1F\u0E40\u0E27\u0E2D\u0E23\u0E4C (\u0E01\u0E23\u0E38\u0E13\u0E32\u0E15\u0E31\u0E49\u0E07\u0E04\u0E48\u0E32 GOOGLE_APPS_SCRIPT_URL \u0E2B\u0E23\u0E37\u0E2D Service Account \u0E43\u0E19 Environment Variables)",
      503
    );
  }
  let title = "Disbursement";
  let tabs = [];
  let userRows = [];
  let stockRows = [];
  let disbursementRows = [];
  let logRows = [];
  if (mode === "apps_script") {
    const res = await appsScriptCall("readAll");
    title = res.title || "Disbursement";
    tabs = (res.tabs || []).map((t, idx) => ({
      sheetId: typeof t.sheetId === "number" ? t.sheetId : idx,
      title: String(t.title || t)
    }));
    const data = res.data || {};
    const resolvedPreview = {
      user: matchTab(tabs, ["user", "users", "\u0E1C\u0E39\u0E49\u0E43\u0E0A\u0E49\u0E07\u0E32\u0E19", "\u0E1C\u0E39\u0E49\u0E43\u0E0A\u0E49"]),
      stock: matchTab(tabs, ["stock", "stocks", "\u0E04\u0E25\u0E31\u0E07\u0E27\u0E31\u0E2A\u0E14\u0E38", "\u0E27\u0E31\u0E2A\u0E14\u0E38"]),
      disbursement: matchTab(tabs, ["disbursement", "disbursements", "\u0E40\u0E1A\u0E34\u0E01\u0E08\u0E48\u0E32\u0E22", "\u0E01\u0E32\u0E23\u0E40\u0E1A\u0E34\u0E01"]),
      logs: matchTab(tabs, ["logs", "log", "history", "\u0E1B\u0E23\u0E30\u0E27\u0E31\u0E15\u0E34"])
    };
    userRows = resolvedPreview.user ? data[resolvedPreview.user] || [] : [];
    stockRows = resolvedPreview.stock ? data[resolvedPreview.stock] || [] : [];
    disbursementRows = resolvedPreview.disbursement ? data[resolvedPreview.disbursement] || [] : [];
    logRows = resolvedPreview.logs ? data[resolvedPreview.logs] || [] : [];
  } else {
    const metaData = await saFetch(
      "?fields=properties.title,sheets.properties(sheetId,title)"
    );
    title = metaData.properties?.title || "Disbursement";
    tabs = (metaData.sheets || []).map((s) => ({
      sheetId: s.properties.sheetId,
      title: s.properties.title
    }));
    const resolvedPreview = {
      user: matchTab(tabs, ["user", "users", "\u0E1C\u0E39\u0E49\u0E43\u0E0A\u0E49\u0E07\u0E32\u0E19", "\u0E1C\u0E39\u0E49\u0E43\u0E0A\u0E49"]),
      stock: matchTab(tabs, ["stock", "stocks", "\u0E04\u0E25\u0E31\u0E07\u0E27\u0E31\u0E2A\u0E14\u0E38", "\u0E27\u0E31\u0E2A\u0E14\u0E38"]),
      disbursement: matchTab(tabs, ["disbursement", "disbursements", "\u0E40\u0E1A\u0E34\u0E01\u0E08\u0E48\u0E32\u0E22", "\u0E01\u0E32\u0E23\u0E40\u0E1A\u0E34\u0E01"]),
      logs: matchTab(tabs, ["logs", "log", "history", "\u0E1B\u0E23\u0E30\u0E27\u0E31\u0E15\u0E34"])
    };
    const ranges = [];
    if (resolvedPreview.user) ranges.push({ key: "user", range: `${quoteTab(resolvedPreview.user)}!A1:J1000` });
    if (resolvedPreview.stock) ranges.push({ key: "stock", range: `${quoteTab(resolvedPreview.stock)}!A1:P2000` });
    if (resolvedPreview.disbursement) {
      ranges.push({
        key: "disbursement",
        range: `${quoteTab(resolvedPreview.disbursement)}!A1:P3000`
      });
    }
    if (resolvedPreview.logs) ranges.push({ key: "logs", range: `${quoteTab(resolvedPreview.logs)}!A1:H2000` });
    if (ranges.length > 0) {
      const q = ranges.map((r) => `ranges=${encodeURIComponent(r.range)}`).join("&");
      const batch = await saFetch(`/values:batchGet?${q}`);
      const valueRanges = batch.valueRanges || [];
      ranges.forEach((entry, idx) => {
        const vals = valueRanges[idx]?.values || [];
        if (entry.key === "user") userRows = vals;
        if (entry.key === "stock") stockRows = vals;
        if (entry.key === "disbursement") disbursementRows = vals;
        if (entry.key === "logs") logRows = vals;
      });
    }
  }
  const resolvedTabs = {
    user: matchTab(tabs, ["user", "users", "\u0E1C\u0E39\u0E49\u0E43\u0E0A\u0E49\u0E07\u0E32\u0E19", "\u0E1C\u0E39\u0E49\u0E43\u0E0A\u0E49"]),
    stock: matchTab(tabs, ["stock", "stocks", "\u0E04\u0E25\u0E31\u0E07\u0E27\u0E31\u0E2A\u0E14\u0E38", "\u0E27\u0E31\u0E2A\u0E14\u0E38"]),
    disbursement: matchTab(tabs, ["disbursement", "disbursements", "\u0E40\u0E1A\u0E34\u0E01\u0E08\u0E48\u0E32\u0E22", "\u0E01\u0E32\u0E23\u0E40\u0E1A\u0E34\u0E01"]),
    logs: matchTab(tabs, ["logs", "log", "history", "\u0E1B\u0E23\u0E30\u0E27\u0E31\u0E15\u0E34"])
  };
  const metadata = {
    spreadsheetId: getSpreadsheetId(),
    title,
    tabs,
    resolvedTabs
  };
  const users = parseUsers(userRows);
  const disbursements = parseDisbursements(disbursementRows);
  const stock = parseStock(stockRows, disbursements);
  const logs = parseLogs(logRows);
  return {
    metadata,
    users,
    stock,
    disbursements,
    logs,
    syncedAt: `${getNowDate()} ${getNowTime()}`
  };
}
async function ensureRequiredTabsServer() {
  const mode = getBackendMode();
  if (mode === "unconfigured") {
    throw new BackendSheetsError("\u0E22\u0E31\u0E07\u0E44\u0E21\u0E48\u0E44\u0E14\u0E49\u0E15\u0E31\u0E49\u0E07\u0E04\u0E48\u0E32\u0E01\u0E32\u0E23\u0E40\u0E0A\u0E37\u0E48\u0E2D\u0E21\u0E15\u0E48\u0E2D Google Sheets", 503);
  }
  if (mode === "apps_script") {
    await appsScriptCall("initTabs", {
      tabs: [
        { title: "user", headers: USER_HEADERS },
        { title: "stock", headers: STOCK_HEADERS },
        { title: "disbursement", headers: DISBURSEMENT_HEADERS },
        { title: "logs", headers: LOG_HEADERS }
      ]
    });
    return;
  }
  const raw = await fetchRawWorkspace();
  const required = [
    { key: "user", title: "user", headers: USER_HEADERS },
    { key: "stock", title: "stock", headers: STOCK_HEADERS },
    { key: "disbursement", title: "disbursement", headers: DISBURSEMENT_HEADERS },
    { key: "logs", title: "logs", headers: LOG_HEADERS }
  ];
  const addRequests = required.filter((r) => !raw.metadata.resolvedTabs[r.key]).map((r) => ({ addSheet: { properties: { title: r.title } } }));
  if (addRequests.length > 0) {
    await saFetch(":batchUpdate", {
      method: "POST",
      body: JSON.stringify({ requests: addRequests })
    });
  }
  const refreshed = await fetchRawWorkspace();
  for (const r of required) {
    const tabName = refreshed.metadata.resolvedTabs[r.key];
    if (!tabName) continue;
    const check = await saFetch(
      `/values/${encodeURIComponent(`${quoteTab(tabName)}!A1:P1`)}`
    );
    const firstRow = check?.values?.[0] || [];
    if (firstRow.length === 0 || firstRow.every((c) => !String(c || "").trim())) {
      await saFetch(
        `/values/${encodeURIComponent(`${quoteTab(tabName)}!A1`)}?valueInputOption=USER_ENTERED`,
        {
          method: "PUT",
          body: JSON.stringify({ values: [r.headers] })
        }
      );
    }
  }
}
function sanitizeSheetValue(val) {
  if (typeof val !== "string") return val;
  if (/^[=+\-@]/.test(val)) {
    return `'${val}`;
  }
  return val;
}
async function appendRowsServer(tabName, rows) {
  const safeRows = rows.map((row) => row.map(sanitizeSheetValue));
  const mode = getBackendMode();
  if (mode === "apps_script") {
    await appsScriptCall("appendRows", { sheetName: tabName, rows: safeRows });
    return;
  }
  await saFetch(
    `/values/${encodeURIComponent(`${quoteTab(tabName)}!A1`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: "POST",
      body: JSON.stringify({ values: safeRows })
    }
  );
}
async function updateRowServer(tabName, rowIndex, endColLetter, values) {
  const safeValues = values.map(sanitizeSheetValue);
  const mode = getBackendMode();
  if (mode === "apps_script") {
    await appsScriptCall("updateRow", { sheetName: tabName, rowIndex, values: safeValues });
    return;
  }
  await saFetch(
    `/values/${encodeURIComponent(`${quoteTab(tabName)}!A${rowIndex}:${endColLetter}${rowIndex}`)}?valueInputOption=USER_ENTERED`,
    {
      method: "PUT",
      body: JSON.stringify({ values: [safeValues] })
    }
  );
}
async function deleteRowServer(metadata, tabName, rowIndex) {
  const mode = getBackendMode();
  if (mode === "apps_script") {
    await appsScriptCall("deleteRow", { sheetName: tabName, rowIndex });
    return;
  }
  const tab = metadata.tabs.find((t) => t.title === tabName);
  if (!tab) throw new BackendSheetsError(`\u0E44\u0E21\u0E48\u0E1E\u0E1A\u0E41\u0E1C\u0E48\u0E19\u0E07\u0E32\u0E19 ${tabName}`, 404);
  await saFetch(":batchUpdate", {
    method: "POST",
    body: JSON.stringify({
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId: tab.sheetId,
              dimension: "ROWS",
              startIndex: rowIndex - 1,
              endIndex: rowIndex
            }
          }
        }
      ]
    })
  });
}
async function appendLogServer(metadata, actor, action, target, details) {
  const tab = metadata.resolvedTabs.logs;
  if (!tab) return;
  try {
    await appendRowsServer(tab, [[getNowDate(), getNowTime(), actor, action, target, details]]);
  } catch {
  }
}

// server/apiApp.ts
var VALID_CATEGORIES = [
  "\u0E27\u0E31\u0E2A\u0E14\u0E38\u0E2A\u0E33\u0E19\u0E31\u0E01\u0E07\u0E32\u0E19",
  "\u0E2D\u0E38\u0E1B\u0E01\u0E23\u0E13\u0E4C",
  "\u0E22\u0E32",
  "\u0E27\u0E31\u0E04\u0E0B\u0E35\u0E19",
  "\u0E2D\u0E37\u0E48\u0E19\u0E46"
];
function sanitizeCategory(raw) {
  const str = String(raw || "").trim();
  return VALID_CATEGORIES.includes(str) ? str : "\u0E2D\u0E37\u0E48\u0E19\u0E46";
}
function generateCode(category, count) {
  const map = {
    "\u0E27\u0E31\u0E2A\u0E14\u0E38\u0E2A\u0E33\u0E19\u0E31\u0E01\u0E07\u0E32\u0E19": "OFF",
    "\u0E2D\u0E38\u0E1B\u0E01\u0E23\u0E13\u0E4C": "EQP",
    "\u0E22\u0E32": "MED",
    "\u0E27\u0E31\u0E04\u0E0B\u0E35\u0E19": "VAC",
    "\u0E2D\u0E37\u0E48\u0E19\u0E46": "OTH"
  };
  return `${map[category] || "MAT"}-${String(count + 1).padStart(4, "0")}`;
}
function generateReqId() {
  const now = new Date((/* @__PURE__ */ new Date()).toLocaleString("en-US", { timeZone: "Asia/Bangkok" }));
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  const rand = Math.floor(100 + Math.random() * 900);
  return `REQ-${yy}${mm}${dd}-${rand}`;
}
function extractBearer(req) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return null;
  return header.slice(7).trim();
}
function requireAuth(req, res, next) {
  const session = verifySessionToken(extractBearer(req));
  if (!session) {
    res.status(401).json({ error: "\u0E40\u0E0B\u0E2A\u0E0A\u0E31\u0E19\u0E2B\u0E21\u0E14\u0E2D\u0E32\u0E22\u0E38 \u0E01\u0E23\u0E38\u0E13\u0E32\u0E40\u0E02\u0E49\u0E32\u0E2A\u0E39\u0E48\u0E23\u0E30\u0E1A\u0E1A\u0E43\u0E2B\u0E21\u0E48\u0E2D\u0E35\u0E01\u0E04\u0E23\u0E31\u0E49\u0E07" });
    return;
  }
  req.session = session;
  next();
}
function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.session?.role !== "admin") {
      res.status(403).json({ error: "\u0E2A\u0E34\u0E17\u0E18\u0E34\u0E4C\u0E44\u0E21\u0E48\u0E40\u0E1E\u0E35\u0E22\u0E07\u0E1E\u0E2D \u0E40\u0E09\u0E1E\u0E32\u0E30\u0E1C\u0E39\u0E49\u0E14\u0E39\u0E41\u0E25\u0E23\u0E30\u0E1A\u0E1A (Admin) \u0E40\u0E17\u0E48\u0E32\u0E19\u0E31\u0E49\u0E19" });
      return;
    }
    next();
  });
}
function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res)).catch(next);
  };
}
function createApiRouter() {
  const router = express.Router();
  router.get("/health", (_req, res) => {
    const mode = getBackendMode();
    res.json({
      ok: true,
      configured: mode !== "unconfigured",
      mode,
      spreadsheetId: getSpreadsheetId()
    });
  });
  router.get(
    "/auth/status",
    asyncHandler(async (_req, res) => {
      const mode = getBackendMode();
      if (mode === "unconfigured") {
        res.json({
          configured: false,
          mode,
          spreadsheetId: getSpreadsheetId(),
          hasUsers: false,
          hasAdmin: false,
          sheetTitle: "Disbursement",
          missingTabs: []
        });
        return;
      }
      const raw = await fetchRawWorkspace();
      const missingTabs = ["user", "stock", "disbursement"].filter(
        (key) => !raw.metadata.resolvedTabs[key]
      );
      const hasAdmin = raw.users.some(
        (u) => u.role === "admin" && u.status === "active"
      );
      res.json({
        configured: true,
        mode,
        spreadsheetId: raw.metadata.spreadsheetId,
        sheetTitle: raw.metadata.title,
        hasUsers: raw.users.length > 0,
        hasAdmin,
        missingTabs
      });
    })
  );
  router.post(
    "/sheets/init",
    asyncHandler(async (req, res) => {
      const raw = await fetchRawWorkspace();
      const missingTabs = ["user", "stock", "disbursement"].filter(
        (key) => !raw.metadata.resolvedTabs[key]
      );
      const session = verifySessionToken(extractBearer(req));
      if (missingTabs.length === 0 && session?.role !== "admin") {
        res.status(403).json({ error: "\u0E40\u0E09\u0E1E\u0E32\u0E30\u0E1C\u0E39\u0E49\u0E14\u0E39\u0E41\u0E25\u0E23\u0E30\u0E1A\u0E1A (Admin) \u0E40\u0E17\u0E48\u0E32\u0E19\u0E31\u0E49\u0E19" });
        return;
      }
      await ensureRequiredTabsServer();
      res.json({ ok: true });
    })
  );
  router.post(
    "/auth/login",
    asyncHandler(async (req, res) => {
      const username = String(req.body?.username || "").trim();
      const pin = String(req.body?.pin || "").trim();
      if (!username) {
        res.status(400).json({ error: "\u0E01\u0E23\u0E38\u0E13\u0E32\u0E01\u0E23\u0E2D\u0E01\u0E0A\u0E37\u0E48\u0E2D\u0E1C\u0E39\u0E49\u0E43\u0E0A\u0E49 (user)" });
        return;
      }
      if (!/^\d{4}$/.test(pin)) {
        res.status(400).json({ error: "\u0E01\u0E23\u0E38\u0E13\u0E32\u0E01\u0E23\u0E2D\u0E01\u0E23\u0E2B\u0E31\u0E2A PIN \u0E40\u0E1B\u0E47\u0E19\u0E15\u0E31\u0E27\u0E40\u0E25\u0E02 4 \u0E2B\u0E25\u0E31\u0E01" });
        return;
      }
      const raw = await fetchRawWorkspace();
      const found = raw.users.find(
        (u) => u.username.toLowerCase() === username.toLowerCase()
      );
      if (!found) {
        res.status(401).json({ error: "\u0E0A\u0E37\u0E48\u0E2D\u0E1C\u0E39\u0E49\u0E43\u0E0A\u0E49\u0E2B\u0E23\u0E37\u0E2D\u0E23\u0E2B\u0E31\u0E2A PIN \u0E44\u0E21\u0E48\u0E16\u0E39\u0E01\u0E15\u0E49\u0E2D\u0E07" });
        return;
      }
      if (found.status === "inactive") {
        res.status(403).json({ error: "\u0E1A\u0E31\u0E0D\u0E0A\u0E35\u0E19\u0E35\u0E49\u0E16\u0E39\u0E01\u0E23\u0E30\u0E07\u0E31\u0E1A\u0E01\u0E32\u0E23\u0E43\u0E0A\u0E49\u0E07\u0E32\u0E19\u0E0A\u0E31\u0E48\u0E27\u0E04\u0E23\u0E32\u0E27 \u0E01\u0E23\u0E38\u0E13\u0E32\u0E15\u0E34\u0E14\u0E15\u0E48\u0E2D\u0E1C\u0E39\u0E49\u0E14\u0E39\u0E41\u0E25\u0E23\u0E30\u0E1A\u0E1A" });
        return;
      }
      if (!verifyPin(pin, found.storedPin)) {
        res.status(401).json({ error: "\u0E0A\u0E37\u0E48\u0E2D\u0E1C\u0E39\u0E49\u0E43\u0E0A\u0E49\u0E2B\u0E23\u0E37\u0E2D\u0E23\u0E2B\u0E31\u0E2A PIN \u0E44\u0E21\u0E48\u0E16\u0E39\u0E01\u0E15\u0E49\u0E2D\u0E07" });
        return;
      }
      const token = createSessionToken({
        username: found.username,
        fullName: found.fullName,
        nickname: found.nickname,
        role: found.role,
        rowIndex: found.rowIndex
      });
      const { storedPin: _ignored, ...safeUser } = found;
      res.json({ token, user: safeUser });
    })
  );
  router.post(
    "/auth/register",
    asyncHandler(async (req, res) => {
      const fullName = String(req.body?.fullName || "").trim();
      const nickname = String(req.body?.nickname || "").trim();
      const phone = String(req.body?.phone || "").trim().replace(/\s+/g, "");
      const username = String(req.body?.username || "").trim().replace(/\s+/g, "");
      const pin = String(req.body?.pin || "").trim();
      const requestedRole = String(req.body?.role || "user").trim().toLowerCase();
      if (!fullName || !nickname) {
        res.status(400).json({ error: "\u0E01\u0E23\u0E38\u0E13\u0E32\u0E01\u0E23\u0E2D\u0E01\u0E0A\u0E37\u0E48\u0E2D-\u0E19\u0E32\u0E21\u0E2A\u0E01\u0E38\u0E25 \u0E41\u0E25\u0E30\u0E0A\u0E37\u0E48\u0E2D\u0E40\u0E25\u0E48\u0E19\u0E43\u0E2B\u0E49\u0E04\u0E23\u0E1A\u0E16\u0E49\u0E27\u0E19" });
        return;
      }
      if (!phone || phone.length < 9) {
        res.status(400).json({ error: "\u0E01\u0E23\u0E38\u0E13\u0E32\u0E01\u0E23\u0E2D\u0E01\u0E40\u0E1A\u0E2D\u0E23\u0E4C\u0E42\u0E17\u0E23\u0E28\u0E31\u0E1E\u0E17\u0E4C\u0E17\u0E35\u0E48\u0E16\u0E39\u0E01\u0E15\u0E49\u0E2D\u0E07" });
        return;
      }
      if (username.length < 3 || username.length > 40) {
        res.status(400).json({ error: "\u0E0A\u0E37\u0E48\u0E2D\u0E1C\u0E39\u0E49\u0E43\u0E0A\u0E49\u0E15\u0E49\u0E2D\u0E07\u0E21\u0E35\u0E04\u0E27\u0E32\u0E21\u0E22\u0E32\u0E27 3\u201340 \u0E15\u0E31\u0E27\u0E2D\u0E31\u0E01\u0E29\u0E23" });
        return;
      }
      if (!/^\d{4}$/.test(pin)) {
        res.status(400).json({ error: "\u0E01\u0E23\u0E38\u0E13\u0E32\u0E01\u0E33\u0E2B\u0E19\u0E14\u0E23\u0E2B\u0E31\u0E2A PIN \u0E40\u0E1B\u0E47\u0E19\u0E15\u0E31\u0E27\u0E40\u0E25\u0E02 4 \u0E2B\u0E25\u0E31\u0E01\u0E40\u0E17\u0E48\u0E32\u0E19\u0E31\u0E49\u0E19" });
        return;
      }
      let raw = await fetchRawWorkspace();
      if (!raw.metadata.resolvedTabs.user) {
        await ensureRequiredTabsServer();
        raw = await fetchRawWorkspace();
      }
      const userTab = raw.metadata.resolvedTabs.user;
      if (!userTab) {
        throw new BackendSheetsError("\u0E44\u0E21\u0E48\u0E1E\u0E1A\u0E41\u0E1C\u0E48\u0E19\u0E07\u0E32\u0E19 user \u0E43\u0E19 Google Sheets", 500);
      }
      if (raw.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
        res.status(409).json({ error: `\u0E0A\u0E37\u0E48\u0E2D\u0E1C\u0E39\u0E49\u0E43\u0E0A\u0E49 "${username}" \u0E21\u0E35\u0E2D\u0E22\u0E39\u0E48\u0E43\u0E19\u0E23\u0E30\u0E1A\u0E1A\u0E41\u0E25\u0E49\u0E27 \u0E01\u0E23\u0E38\u0E13\u0E32\u0E43\u0E0A\u0E49\u0E0A\u0E37\u0E48\u0E2D\u0E2D\u0E37\u0E48\u0E19` });
        return;
      }
      const hasAdmin = raw.users.some(
        (u) => u.role === "admin" && u.status === "active"
      );
      const assignedRole = !hasAdmin && requestedRole === "admin" ? "admin" : "user";
      const storedPinHash = hashPin(pin);
      const registeredAt = `${getNowDate()} ${getNowTime()}`;
      await appendRowsServer(userTab, [
        [fullName, nickname, `'${phone}`, username, storedPinHash, assignedRole, registeredAt, "active"]
      ]);
      await appendLogServer(
        raw.metadata,
        fullName,
        "\u0E2A\u0E21\u0E31\u0E04\u0E23\u0E2A\u0E21\u0E32\u0E0A\u0E34\u0E01",
        username,
        `\u0E25\u0E07\u0E17\u0E30\u0E40\u0E1A\u0E35\u0E22\u0E19\u0E1C\u0E39\u0E49\u0E43\u0E0A\u0E49\u0E07\u0E32\u0E19\u0E43\u0E2B\u0E21\u0E48 \u0E2A\u0E34\u0E17\u0E18\u0E34\u0E4C: ${assignedRole === "admin" ? "\u0E1C\u0E39\u0E49\u0E14\u0E39\u0E41\u0E25\u0E23\u0E30\u0E1A\u0E1A" : "\u0E1C\u0E39\u0E49\u0E43\u0E0A\u0E49\u0E07\u0E32\u0E19"}`
      );
      const refreshed = await fetchRawWorkspace();
      const created = refreshed.users.find(
        (u) => u.username.toLowerCase() === username.toLowerCase()
      );
      if (!created) {
        throw new BackendSheetsError("\u0E1A\u0E31\u0E19\u0E17\u0E36\u0E01\u0E02\u0E49\u0E2D\u0E21\u0E39\u0E25\u0E41\u0E25\u0E49\u0E27\u0E41\u0E15\u0E48\u0E44\u0E21\u0E48\u0E1E\u0E1A\u0E1A\u0E31\u0E0D\u0E0A\u0E35\u0E17\u0E35\u0E48\u0E2A\u0E23\u0E49\u0E32\u0E07\u0E43\u0E2B\u0E21\u0E48", 500);
      }
      const token = createSessionToken({
        username: created.username,
        fullName: created.fullName,
        nickname: created.nickname,
        role: created.role,
        rowIndex: created.rowIndex
      });
      const { storedPin: _ignored, ...safeUser } = created;
      res.status(201).json({ token, user: safeUser });
    })
  );
  router.get(
    "/workspace",
    requireAuth,
    asyncHandler(async (req, res) => {
      const session = req.session;
      const raw = await fetchRawWorkspace();
      const current = raw.users.find(
        (u) => u.username.toLowerCase() === session.username.toLowerCase()
      );
      if (!current || current.status === "inactive") {
        res.status(401).json({ error: "\u0E1A\u0E31\u0E0D\u0E0A\u0E35\u0E19\u0E35\u0E49\u0E16\u0E39\u0E01\u0E23\u0E30\u0E07\u0E31\u0E1A\u0E2B\u0E23\u0E37\u0E2D\u0E16\u0E39\u0E01\u0E25\u0E1A\u0E2D\u0E2D\u0E01\u0E08\u0E32\u0E01\u0E23\u0E30\u0E1A\u0E1A\u0E41\u0E25\u0E49\u0E27" });
        return;
      }
      const isAdmin = current.role === "admin";
      const safeCurrent = {
        rowIndex: current.rowIndex,
        fullName: current.fullName,
        nickname: current.nickname,
        phone: current.phone,
        username: current.username,
        pin: "",
        role: current.role,
        registeredAt: current.registeredAt,
        status: current.status
      };
      const safeUsers = isAdmin ? raw.users.map(({ storedPin: _s, ...u }) => u) : [safeCurrent];
      const scopedDisbursements = isAdmin ? raw.disbursements : raw.disbursements.filter(
        (d) => d.requesterUsername.toLowerCase() === current.username.toLowerCase()
      );
      res.json({
        currentUser: safeCurrent,
        snapshot: {
          metadata: raw.metadata,
          users: safeUsers,
          stock: raw.stock,
          disbursements: scopedDisbursements,
          logs: isAdmin ? raw.logs : [],
          syncedAt: raw.syncedAt
        }
      });
    })
  );
  router.post(
    "/stock",
    requireAdmin,
    asyncHandler(async (req, res) => {
      const session = req.session;
      const name = String(req.body?.name || "").trim();
      const quantity = Number(req.body?.quantity);
      const category = sanitizeCategory(req.body?.category);
      const unit = String(req.body?.unit || "").trim() || "\u0E0A\u0E34\u0E49\u0E19";
      const expiryDate = String(req.body?.expiryDate || "").trim();
      const location = String(req.body?.location || "").trim();
      const note = String(req.body?.note || "").trim();
      if (!name) {
        res.status(400).json({ error: "\u0E01\u0E23\u0E38\u0E13\u0E32\u0E01\u0E23\u0E2D\u0E01\u0E0A\u0E37\u0E48\u0E2D\u0E27\u0E31\u0E2A\u0E14\u0E38" });
        return;
      }
      if (!Number.isFinite(quantity) || quantity <= 0) {
        res.status(400).json({ error: "\u0E01\u0E23\u0E38\u0E13\u0E32\u0E01\u0E23\u0E2D\u0E01\u0E08\u0E33\u0E19\u0E27\u0E19\u0E17\u0E35\u0E48\u0E21\u0E32\u0E01\u0E01\u0E27\u0E48\u0E32 0" });
        return;
      }
      let raw = await fetchRawWorkspace();
      if (!raw.metadata.resolvedTabs.stock) {
        await ensureRequiredTabsServer();
        raw = await fetchRawWorkspace();
      }
      const stockTab = raw.metadata.resolvedTabs.stock;
      const date = getNowDate();
      const time = getNowTime();
      const code = generateCode(category, raw.stock.length);
      await appendRowsServer(stockTab, [
        [date, time, name, quantity, session.fullName, category, unit, quantity, expiryDate, location, note, code]
      ]);
      await appendLogServer(
        raw.metadata,
        session.fullName,
        "\u0E40\u0E1E\u0E34\u0E48\u0E21\u0E27\u0E31\u0E2A\u0E14\u0E38\u0E40\u0E02\u0E49\u0E32\u0E04\u0E25\u0E31\u0E07",
        name,
        `\u0E08\u0E33\u0E19\u0E27\u0E19 ${quantity} ${unit} (${category})`
      );
      res.status(201).json({ ok: true, code });
    })
  );
  router.put(
    "/stock/:rowIndex",
    requireAdmin,
    asyncHandler(async (req, res) => {
      const session = req.session;
      const rowIndex = Number(req.params.rowIndex);
      if (!Number.isInteger(rowIndex) || rowIndex < 2) {
        res.status(400).json({ error: "\u0E2B\u0E21\u0E32\u0E22\u0E40\u0E25\u0E02\u0E41\u0E16\u0E27\u0E44\u0E21\u0E48\u0E16\u0E39\u0E01\u0E15\u0E49\u0E2D\u0E07" });
        return;
      }
      const raw = await fetchRawWorkspace();
      const stockTab = raw.metadata.resolvedTabs.stock;
      if (!stockTab) throw new BackendSheetsError("\u0E44\u0E21\u0E48\u0E1E\u0E1A\u0E41\u0E1C\u0E48\u0E19\u0E07\u0E32\u0E19 stock", 404);
      const existing = raw.stock.find((s) => s.rowIndex === rowIndex);
      if (!existing) {
        res.status(404).json({ error: "\u0E44\u0E21\u0E48\u0E1E\u0E1A\u0E23\u0E32\u0E22\u0E01\u0E32\u0E23\u0E27\u0E31\u0E2A\u0E14\u0E38\u0E17\u0E35\u0E48\u0E15\u0E49\u0E2D\u0E07\u0E01\u0E32\u0E23\u0E41\u0E01\u0E49\u0E44\u0E02" });
        return;
      }
      const name = String(req.body?.name ?? existing.name).trim();
      const quantity = Number(req.body?.quantity ?? existing.quantity);
      const initialQuantity = Number(req.body?.initialQuantity ?? existing.initialQuantity);
      const category = sanitizeCategory(req.body?.category ?? existing.category);
      const unit = String(req.body?.unit ?? existing.unit).trim() || "\u0E0A\u0E34\u0E49\u0E19";
      const expiryDate = String(req.body?.expiryDate ?? existing.expiryDate).trim();
      const location = String(req.body?.location ?? existing.location).trim();
      const note = String(req.body?.note ?? existing.note).trim();
      const isRestock = req.body?.actionLabel === "\u0E40\u0E15\u0E34\u0E21\u0E2A\u0E15\u0E47\u0E2D\u0E01\u0E40\u0E02\u0E49\u0E32\u0E04\u0E25\u0E31\u0E07";
      if (!name || !Number.isFinite(quantity) || quantity < 0) {
        res.status(400).json({ error: "\u0E02\u0E49\u0E2D\u0E21\u0E39\u0E25\u0E23\u0E32\u0E22\u0E01\u0E32\u0E23\u0E27\u0E31\u0E2A\u0E14\u0E38\u0E44\u0E21\u0E48\u0E16\u0E39\u0E01\u0E15\u0E49\u0E2D\u0E07" });
        return;
      }
      const safeInit = Math.max(
        Number.isFinite(initialQuantity) && initialQuantity > 0 ? initialQuantity : quantity,
        quantity
      );
      await updateRowServer(stockTab, rowIndex, "L", [
        isRestock ? getNowDate() : existing.date,
        isRestock ? getNowTime() : existing.time,
        name,
        quantity,
        isRestock ? session.fullName : existing.addedBy,
        category,
        unit,
        safeInit,
        expiryDate,
        location,
        note,
        existing.code
      ]);
      await appendLogServer(
        raw.metadata,
        session.fullName,
        isRestock ? "\u0E40\u0E15\u0E34\u0E21\u0E2A\u0E15\u0E47\u0E2D\u0E01\u0E40\u0E02\u0E49\u0E32\u0E04\u0E25\u0E31\u0E07" : "\u0E41\u0E01\u0E49\u0E44\u0E02\u0E23\u0E32\u0E22\u0E01\u0E32\u0E23\u0E27\u0E31\u0E2A\u0E14\u0E38",
        name,
        String(req.body?.detail || `\u0E04\u0E07\u0E40\u0E2B\u0E25\u0E37\u0E2D ${quantity}/${safeInit} ${unit}`)
      );
      res.json({ ok: true });
    })
  );
  router.delete(
    "/stock/:rowIndex",
    requireAdmin,
    asyncHandler(async (req, res) => {
      const session = req.session;
      const rowIndex = Number(req.params.rowIndex);
      if (!Number.isInteger(rowIndex) || rowIndex < 2) {
        res.status(400).json({ error: "\u0E2B\u0E21\u0E32\u0E22\u0E40\u0E25\u0E02\u0E41\u0E16\u0E27\u0E44\u0E21\u0E48\u0E16\u0E39\u0E01\u0E15\u0E49\u0E2D\u0E07" });
        return;
      }
      const raw = await fetchRawWorkspace();
      const stockTab = raw.metadata.resolvedTabs.stock;
      if (!stockTab) throw new BackendSheetsError("\u0E44\u0E21\u0E48\u0E1E\u0E1A\u0E41\u0E1C\u0E48\u0E19\u0E07\u0E32\u0E19 stock", 404);
      const existing = raw.stock.find((s) => s.rowIndex === rowIndex);
      if (!existing) {
        res.status(404).json({ error: "\u0E44\u0E21\u0E48\u0E1E\u0E1A\u0E23\u0E32\u0E22\u0E01\u0E32\u0E23\u0E27\u0E31\u0E2A\u0E14\u0E38\u0E17\u0E35\u0E48\u0E15\u0E49\u0E2D\u0E07\u0E01\u0E32\u0E23\u0E25\u0E1A" });
        return;
      }
      await deleteRowServer(raw.metadata, stockTab, rowIndex);
      await appendLogServer(
        raw.metadata,
        session.fullName,
        "\u0E25\u0E1A\u0E23\u0E32\u0E22\u0E01\u0E32\u0E23\u0E27\u0E31\u0E2A\u0E14\u0E38",
        existing.name,
        `\u0E25\u0E1A\u0E23\u0E2B\u0E31\u0E2A ${existing.code} (\u0E04\u0E07\u0E40\u0E2B\u0E25\u0E37\u0E2D\u0E40\u0E14\u0E34\u0E21 ${existing.quantity} ${existing.unit})`
      );
      res.json({ ok: true });
    })
  );
  router.post(
    "/disbursements",
    requireAuth,
    asyncHandler(async (req, res) => {
      const session = req.session;
      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      const purpose = String(req.body?.purpose || "").trim();
      if (items.length === 0) {
        res.status(400).json({ error: "\u0E01\u0E23\u0E38\u0E13\u0E32\u0E40\u0E25\u0E37\u0E2D\u0E01\u0E27\u0E31\u0E2A\u0E14\u0E38\u0E2D\u0E22\u0E48\u0E32\u0E07\u0E19\u0E49\u0E2D\u0E22 1 \u0E23\u0E32\u0E22\u0E01\u0E32\u0E23" });
        return;
      }
      if (!purpose) {
        res.status(400).json({ error: "\u0E01\u0E23\u0E38\u0E13\u0E32\u0E23\u0E30\u0E1A\u0E38\u0E27\u0E31\u0E15\u0E16\u0E38\u0E1B\u0E23\u0E30\u0E2A\u0E07\u0E04\u0E4C\u0E2B\u0E23\u0E37\u0E2D\u0E2A\u0E16\u0E32\u0E19\u0E17\u0E35\u0E48\u0E43\u0E0A\u0E49\u0E07\u0E32\u0E19" });
        return;
      }
      let raw = await fetchRawWorkspace();
      if (!raw.metadata.resolvedTabs.disbursement) {
        await ensureRequiredTabsServer();
        raw = await fetchRawWorkspace();
      }
      const tab = raw.metadata.resolvedTabs.disbursement;
      const requestId = generateReqId();
      const requestDate = getNowDate();
      const requestTime = getNowTime();
      const rowsToAppend = [];
      const summaryParts = [];
      for (const entry of items) {
        const code = String(entry?.itemCode || "").trim();
        const name = String(entry?.itemName || "").trim();
        const qty = Number(entry?.quantity);
        if (!Number.isFinite(qty) || qty <= 0) {
          res.status(400).json({ error: "\u0E08\u0E33\u0E19\u0E27\u0E19\u0E17\u0E35\u0E48\u0E02\u0E2D\u0E40\u0E1A\u0E34\u0E01\u0E15\u0E49\u0E2D\u0E07\u0E21\u0E32\u0E01\u0E01\u0E27\u0E48\u0E32 0" });
          return;
        }
        const matchedStock = raw.stock.find((s) => code && s.code === code) || raw.stock.find((s) => s.name.toLowerCase() === name.toLowerCase());
        if (!matchedStock) {
          res.status(404).json({ error: `\u0E44\u0E21\u0E48\u0E1E\u0E1A\u0E23\u0E32\u0E22\u0E01\u0E32\u0E23 "${name}" \u0E43\u0E19\u0E04\u0E25\u0E31\u0E07\u0E27\u0E31\u0E2A\u0E14\u0E38` });
          return;
        }
        if (qty > matchedStock.quantity) {
          res.status(400).json({
            error: `\u0E23\u0E32\u0E22\u0E01\u0E32\u0E23 "${matchedStock.name}" \u0E04\u0E07\u0E40\u0E2B\u0E25\u0E37\u0E2D\u0E40\u0E1E\u0E35\u0E22\u0E07 ${matchedStock.quantity} ${matchedStock.unit}`
          });
          return;
        }
        rowsToAppend.push([
          requestId,
          requestDate,
          requestTime,
          matchedStock.code,
          matchedStock.name,
          matchedStock.category,
          qty,
          matchedStock.unit,
          session.fullName,
          session.username,
          purpose,
          "\u0E23\u0E2D\u0E2D\u0E19\u0E38\u0E21\u0E31\u0E15\u0E34",
          "",
          "",
          ""
        ]);
        summaryParts.push(`${matchedStock.name} x${qty}`);
      }
      await appendRowsServer(tab, rowsToAppend);
      await appendLogServer(
        raw.metadata,
        session.fullName,
        "\u0E2A\u0E48\u0E07\u0E04\u0E33\u0E02\u0E2D\u0E40\u0E1A\u0E34\u0E01\u0E27\u0E31\u0E2A\u0E14\u0E38",
        requestId,
        `${rowsToAppend.length} \u0E23\u0E32\u0E22\u0E01\u0E32\u0E23: ${summaryParts.join(", ")}`
      );
      res.status(201).json({ ok: true, requestId });
    })
  );
  router.post(
    "/disbursements/:rowIndex/approve",
    requireAdmin,
    asyncHandler(async (req, res) => {
      const session = req.session;
      const rowIndex = Number(req.params.rowIndex);
      const approverNote = String(req.body?.note || "").trim();
      const raw = await fetchRawWorkspace();
      const stockTab = raw.metadata.resolvedTabs.stock;
      const disbTab = raw.metadata.resolvedTabs.disbursement;
      if (!stockTab || !disbTab) {
        throw new BackendSheetsError("\u0E44\u0E21\u0E48\u0E1E\u0E1A\u0E41\u0E1C\u0E48\u0E19\u0E07\u0E32\u0E19 stock \u0E2B\u0E23\u0E37\u0E2D disbursement", 404);
      }
      const record = raw.disbursements.find((d) => d.rowIndex === rowIndex);
      if (!record) {
        res.status(404).json({ error: "\u0E44\u0E21\u0E48\u0E1E\u0E1A\u0E04\u0E33\u0E02\u0E2D\u0E40\u0E1A\u0E34\u0E01\u0E17\u0E35\u0E48\u0E23\u0E30\u0E1A\u0E38" });
        return;
      }
      if (record.status !== "\u0E23\u0E2D\u0E2D\u0E19\u0E38\u0E21\u0E31\u0E15\u0E34") {
        res.status(409).json({ error: "\u0E04\u0E33\u0E02\u0E2D\u0E19\u0E35\u0E49\u0E16\u0E39\u0E01\u0E14\u0E33\u0E40\u0E19\u0E34\u0E19\u0E01\u0E32\u0E23\u0E44\u0E1B\u0E41\u0E25\u0E49\u0E27" });
        return;
      }
      const targetStock = raw.stock.find((s) => s.code && record.itemCode && s.code === record.itemCode) || raw.stock.find(
        (s) => s.name.trim().toLowerCase() === record.itemName.trim().toLowerCase()
      );
      if (!targetStock) {
        res.status(400).json({ error: `\u0E44\u0E21\u0E48\u0E1E\u0E1A\u0E23\u0E32\u0E22\u0E01\u0E32\u0E23 "${record.itemName}" \u0E43\u0E19\u0E04\u0E25\u0E31\u0E07\u0E27\u0E31\u0E2A\u0E14\u0E38` });
        return;
      }
      if (targetStock.quantity < record.quantity) {
        res.status(400).json({
          error: `\u0E2A\u0E15\u0E47\u0E2D\u0E01 "${targetStock.name}" \u0E44\u0E21\u0E48\u0E40\u0E1E\u0E35\u0E22\u0E07\u0E1E\u0E2D (\u0E04\u0E07\u0E40\u0E2B\u0E25\u0E37\u0E2D ${targetStock.quantity} ${targetStock.unit})`
        });
        return;
      }
      const newQty = targetStock.quantity - record.quantity;
      const actionDate = `${getNowDate()} ${getNowTime()}`;
      await updateRowServer(stockTab, targetStock.rowIndex, "L", [
        targetStock.date,
        targetStock.time,
        targetStock.name,
        newQty,
        targetStock.addedBy,
        targetStock.category,
        targetStock.unit,
        targetStock.initialQuantity,
        targetStock.expiryDate,
        targetStock.location,
        targetStock.note,
        targetStock.code
      ]);
      await updateRowServer(disbTab, record.rowIndex, "O", [
        record.requestId,
        record.requestDate,
        record.requestTime,
        record.itemCode,
        record.itemName,
        record.category,
        record.quantity,
        record.unit,
        record.requesterName,
        record.requesterUsername,
        record.purpose,
        "\u0E2D\u0E19\u0E38\u0E21\u0E31\u0E15\u0E34\u0E41\u0E25\u0E49\u0E27",
        session.fullName,
        actionDate,
        approverNote
      ]);
      await appendLogServer(
        raw.metadata,
        session.fullName,
        "\u0E2D\u0E19\u0E38\u0E21\u0E31\u0E15\u0E34\u0E04\u0E33\u0E02\u0E2D\u0E40\u0E1A\u0E34\u0E01",
        record.requestId,
        `${record.itemName} \u0E08\u0E33\u0E19\u0E27\u0E19 ${record.quantity} ${record.unit} (\u0E04\u0E07\u0E40\u0E2B\u0E25\u0E37\u0E2D\u0E43\u0E2B\u0E21\u0E48 ${newQty})`
      );
      res.json({ ok: true });
    })
  );
  router.post(
    "/disbursements/:rowIndex/reject",
    requireAdmin,
    asyncHandler(async (req, res) => {
      const session = req.session;
      const rowIndex = Number(req.params.rowIndex);
      const approverNote = String(req.body?.note || "").trim();
      const raw = await fetchRawWorkspace();
      const disbTab = raw.metadata.resolvedTabs.disbursement;
      if (!disbTab) throw new BackendSheetsError("\u0E44\u0E21\u0E48\u0E1E\u0E1A\u0E41\u0E1C\u0E48\u0E19\u0E07\u0E32\u0E19 disbursement", 404);
      const record = raw.disbursements.find((d) => d.rowIndex === rowIndex);
      if (!record) {
        res.status(404).json({ error: "\u0E44\u0E21\u0E48\u0E1E\u0E1A\u0E04\u0E33\u0E02\u0E2D\u0E40\u0E1A\u0E34\u0E01\u0E17\u0E35\u0E48\u0E23\u0E30\u0E1A\u0E38" });
        return;
      }
      if (record.status !== "\u0E23\u0E2D\u0E2D\u0E19\u0E38\u0E21\u0E31\u0E15\u0E34") {
        res.status(409).json({ error: "\u0E04\u0E33\u0E02\u0E2D\u0E19\u0E35\u0E49\u0E16\u0E39\u0E01\u0E14\u0E33\u0E40\u0E19\u0E34\u0E19\u0E01\u0E32\u0E23\u0E44\u0E1B\u0E41\u0E25\u0E49\u0E27" });
        return;
      }
      await updateRowServer(disbTab, record.rowIndex, "O", [
        record.requestId,
        record.requestDate,
        record.requestTime,
        record.itemCode,
        record.itemName,
        record.category,
        record.quantity,
        record.unit,
        record.requesterName,
        record.requesterUsername,
        record.purpose,
        "\u0E44\u0E21\u0E48\u0E2D\u0E19\u0E38\u0E21\u0E31\u0E15\u0E34",
        session.fullName,
        `${getNowDate()} ${getNowTime()}`,
        approverNote
      ]);
      await appendLogServer(
        raw.metadata,
        session.fullName,
        "\u0E44\u0E21\u0E48\u0E2D\u0E19\u0E38\u0E21\u0E31\u0E15\u0E34\u0E04\u0E33\u0E02\u0E2D\u0E40\u0E1A\u0E34\u0E01",
        record.requestId,
        `${record.itemName} \u0E40\u0E2B\u0E15\u0E38\u0E1C\u0E25: ${approverNote || "-"}`
      );
      res.json({ ok: true });
    })
  );
  router.post(
    "/disbursements/:rowIndex/cancel",
    requireAuth,
    asyncHandler(async (req, res) => {
      const session = req.session;
      const rowIndex = Number(req.params.rowIndex);
      const raw = await fetchRawWorkspace();
      const disbTab = raw.metadata.resolvedTabs.disbursement;
      if (!disbTab) throw new BackendSheetsError("\u0E44\u0E21\u0E48\u0E1E\u0E1A\u0E41\u0E1C\u0E48\u0E19\u0E07\u0E32\u0E19 disbursement", 404);
      const record = raw.disbursements.find((d) => d.rowIndex === rowIndex);
      if (!record) {
        res.status(404).json({ error: "\u0E44\u0E21\u0E48\u0E1E\u0E1A\u0E04\u0E33\u0E02\u0E2D\u0E40\u0E1A\u0E34\u0E01\u0E17\u0E35\u0E48\u0E23\u0E30\u0E1A\u0E38" });
        return;
      }
      const isOwner = record.requesterUsername.toLowerCase() === session.username.toLowerCase();
      if (!isOwner && session.role !== "admin") {
        res.status(403).json({ error: "\u0E04\u0E38\u0E13\u0E44\u0E21\u0E48\u0E21\u0E35\u0E2A\u0E34\u0E17\u0E18\u0E34\u0E4C\u0E22\u0E01\u0E40\u0E25\u0E34\u0E01\u0E04\u0E33\u0E02\u0E2D\u0E19\u0E35\u0E49" });
        return;
      }
      if (record.status !== "\u0E23\u0E2D\u0E2D\u0E19\u0E38\u0E21\u0E31\u0E15\u0E34") {
        res.status(409).json({ error: "\u0E2A\u0E32\u0E21\u0E32\u0E23\u0E16\u0E22\u0E01\u0E40\u0E25\u0E34\u0E01\u0E44\u0E14\u0E49\u0E40\u0E09\u0E1E\u0E32\u0E30\u0E04\u0E33\u0E02\u0E2D\u0E17\u0E35\u0E48\u0E23\u0E2D\u0E2D\u0E19\u0E38\u0E21\u0E31\u0E15\u0E34\u0E40\u0E17\u0E48\u0E32\u0E19\u0E31\u0E49\u0E19" });
        return;
      }
      await updateRowServer(disbTab, record.rowIndex, "O", [
        record.requestId,
        record.requestDate,
        record.requestTime,
        record.itemCode,
        record.itemName,
        record.category,
        record.quantity,
        record.unit,
        record.requesterName,
        record.requesterUsername,
        record.purpose,
        "\u0E22\u0E01\u0E40\u0E25\u0E34\u0E01",
        record.approverName,
        `${getNowDate()} ${getNowTime()}`,
        record.approverNote
      ]);
      await appendLogServer(
        raw.metadata,
        session.fullName,
        "\u0E22\u0E01\u0E40\u0E25\u0E34\u0E01\u0E04\u0E33\u0E02\u0E2D\u0E40\u0E1A\u0E34\u0E01",
        record.requestId,
        `${record.itemName} \u0E08\u0E33\u0E19\u0E27\u0E19 ${record.quantity} ${record.unit}`
      );
      res.json({ ok: true });
    })
  );
  router.put(
    "/users/:rowIndex",
    requireAdmin,
    asyncHandler(async (req, res) => {
      const session = req.session;
      const rowIndex = Number(req.params.rowIndex);
      const raw = await fetchRawWorkspace();
      const userTab = raw.metadata.resolvedTabs.user;
      if (!userTab) throw new BackendSheetsError("\u0E44\u0E21\u0E48\u0E1E\u0E1A\u0E41\u0E1C\u0E48\u0E19\u0E07\u0E32\u0E19 user", 404);
      const target = raw.users.find((u) => u.rowIndex === rowIndex);
      if (!target) {
        res.status(404).json({ error: "\u0E44\u0E21\u0E48\u0E1E\u0E1A\u0E1A\u0E31\u0E0D\u0E0A\u0E35\u0E1C\u0E39\u0E49\u0E43\u0E0A\u0E49\u0E07\u0E32\u0E19" });
        return;
      }
      const nextRole = req.body?.role === "admin" || req.body?.role === "user" ? req.body.role : target.role;
      const nextStatus = req.body?.status === "active" || req.body?.status === "inactive" ? req.body.status : target.status;
      const isSelf = target.username.toLowerCase() === session.username.toLowerCase();
      if (isSelf && (nextRole !== "admin" || nextStatus !== "active")) {
        res.status(400).json({ error: "\u0E44\u0E21\u0E48\u0E2A\u0E32\u0E21\u0E32\u0E23\u0E16\u0E25\u0E14\u0E2A\u0E34\u0E17\u0E18\u0E34\u0E4C\u0E2B\u0E23\u0E37\u0E2D\u0E23\u0E30\u0E07\u0E31\u0E1A\u0E1A\u0E31\u0E0D\u0E0A\u0E35\u0E15\u0E31\u0E27\u0E40\u0E2D\u0E07\u0E44\u0E14\u0E49" });
        return;
      }
      let storedPinToWrite = target.storedPin;
      if (typeof req.body?.pin === "string" && req.body.pin.trim() !== "") {
        const cleanPin = req.body.pin.trim();
        if (!/^\d{4}$/.test(cleanPin)) {
          res.status(400).json({ error: "\u0E23\u0E2B\u0E31\u0E2A PIN \u0E15\u0E49\u0E2D\u0E07\u0E40\u0E1B\u0E47\u0E19\u0E15\u0E31\u0E27\u0E40\u0E25\u0E02 4 \u0E2B\u0E25\u0E31\u0E01\u0E40\u0E17\u0E48\u0E32\u0E19\u0E31\u0E49\u0E19" });
          return;
        }
        storedPinToWrite = hashPin(cleanPin);
      }
      await updateRowServer(userTab, rowIndex, "H", [
        target.fullName,
        target.nickname,
        `'${target.phone}`,
        target.username,
        storedPinToWrite,
        nextRole,
        target.registeredAt || `${getNowDate()} ${getNowTime()}`,
        nextStatus
      ]);
      await appendLogServer(
        raw.metadata,
        session.fullName,
        "\u0E41\u0E01\u0E49\u0E44\u0E02\u0E1C\u0E39\u0E49\u0E43\u0E0A\u0E49",
        target.username,
        String(req.body?.detail || `\u0E1B\u0E23\u0E31\u0E1A\u0E2A\u0E34\u0E17\u0E18\u0E34\u0E4C\u0E40\u0E1B\u0E47\u0E19 ${nextRole} \u0E2A\u0E16\u0E32\u0E19\u0E30 ${nextStatus}`)
      );
      res.json({ ok: true });
    })
  );
  router.delete(
    "/users/:rowIndex",
    requireAdmin,
    asyncHandler(async (req, res) => {
      const session = req.session;
      const rowIndex = Number(req.params.rowIndex);
      const raw = await fetchRawWorkspace();
      const userTab = raw.metadata.resolvedTabs.user;
      if (!userTab) throw new BackendSheetsError("\u0E44\u0E21\u0E48\u0E1E\u0E1A\u0E41\u0E1C\u0E48\u0E19\u0E07\u0E32\u0E19 user", 404);
      const target = raw.users.find((u) => u.rowIndex === rowIndex);
      if (!target) {
        res.status(404).json({ error: "\u0E44\u0E21\u0E48\u0E1E\u0E1A\u0E1A\u0E31\u0E0D\u0E0A\u0E35\u0E1C\u0E39\u0E49\u0E43\u0E0A\u0E49\u0E07\u0E32\u0E19" });
        return;
      }
      if (target.username.toLowerCase() === session.username.toLowerCase()) {
        res.status(400).json({ error: "\u0E44\u0E21\u0E48\u0E2A\u0E32\u0E21\u0E32\u0E23\u0E16\u0E25\u0E1A\u0E1A\u0E31\u0E0D\u0E0A\u0E35\u0E15\u0E31\u0E27\u0E40\u0E2D\u0E07\u0E02\u0E13\u0E30\u0E43\u0E0A\u0E49\u0E07\u0E32\u0E19\u0E2D\u0E22\u0E39\u0E48\u0E44\u0E14\u0E49" });
        return;
      }
      await deleteRowServer(raw.metadata, userTab, rowIndex);
      await appendLogServer(
        raw.metadata,
        session.fullName,
        "\u0E25\u0E1A\u0E1C\u0E39\u0E49\u0E43\u0E0A\u0E49",
        target.username,
        `\u0E25\u0E1A\u0E1A\u0E31\u0E0D\u0E0A\u0E35 ${target.fullName}`
      );
      res.json({ ok: true });
    })
  );
  router.use((err, _req, res, _next) => {
    if (err instanceof BackendSheetsError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    const msg = err instanceof Error ? err.message : "\u0E40\u0E01\u0E34\u0E14\u0E02\u0E49\u0E2D\u0E1C\u0E34\u0E14\u0E1E\u0E25\u0E32\u0E14\u0E20\u0E32\u0E22\u0E43\u0E19\u0E40\u0E0B\u0E34\u0E23\u0E4C\u0E1F\u0E40\u0E27\u0E2D\u0E23\u0E4C";
    console.error("[API Error]", msg);
    res.status(500).json({ error: msg });
  });
  return router;
}
function createApiApp() {
  const app2 = express();
  app2.disable("x-powered-by");
  app2.use(express.json({ limit: "1mb" }));
  app2.use("/api", createApiRouter());
  return app2;
}

// server/vercelEntry.ts
var app = createApiApp();
app.use((req, res) => {
  res.status(404).json({ error: `\u0E44\u0E21\u0E48\u0E1E\u0E1A\u0E40\u0E2A\u0E49\u0E19\u0E17\u0E32\u0E07 API: ${req.method} ${req.url}` });
});
function handler(req, res) {
  try {
    return app(req, res);
  } catch (err) {
    const message = err instanceof Error ? err.message : "\u0E40\u0E01\u0E34\u0E14\u0E02\u0E49\u0E2D\u0E1C\u0E34\u0E14\u0E1E\u0E25\u0E32\u0E14\u0E20\u0E32\u0E22\u0E43\u0E19\u0E40\u0E0B\u0E34\u0E23\u0E4C\u0E1F\u0E40\u0E27\u0E2D\u0E23\u0E4C";
    console.error("[Vercel Handler Error]", message);
    res.status(500).json({ error: message });
  }
}
export {
  handler as default
};
