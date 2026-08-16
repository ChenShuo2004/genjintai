const PASSWORD_HASH = (Deno.env.get("SHARED_ACCESS_PASSWORD_SHA256") || "").trim().toLowerCase();
const SESSION_SECRET = Deno.env.get("SHARED_ACCESS_SESSION_SECRET") || "";
const SESSION_DURATION_SECONDS = 365 * 24 * 60 * 60;

const allowedOrigins = new Set([
  "https://genjin.shiguang.love",
  "https://genjintai.vercel.app",
  "http://127.0.0.1:5333",
  "http://localhost:5333",
]);

const encoder = new TextEncoder();

const encodeBase64Url = (bytes: Uint8Array) => {
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
};

const decodeBase64Url = (value: string) => {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
};

const constantTimeEqual = (left: string, right: string) => {
  const leftBytes = encoder.encode(left);
  const rightBytes = encoder.encode(right);
  const length = Math.max(leftBytes.length, rightBytes.length);
  let difference = leftBytes.length ^ rightBytes.length;
  for (let index = 0; index < length; index += 1) {
    difference |= (leftBytes[index] || 0) ^ (rightBytes[index] || 0);
  }
  return difference === 0;
};

const sha256Hex = async (value: string) => {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
};

const getSigningKey = () =>
  crypto.subtle.importKey(
    "raw",
    encoder.encode(SESSION_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );

const createSessionToken = async () => {
  const issuedAt = Math.floor(Date.now() / 1000);
  const payload = {
    version: 1,
    issuedAt,
    expiresAt: issuedAt + SESSION_DURATION_SECONDS,
    nonce: crypto.randomUUID(),
  };
  const encodedPayload = encodeBase64Url(encoder.encode(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign(
    "HMAC",
    await getSigningKey(),
    encoder.encode(encodedPayload)
  );
  return {
    token: `${encodedPayload}.${encodeBase64Url(new Uint8Array(signature))}`,
    expiresAt: payload.expiresAt,
  };
};

const verifySessionToken = async (token: string) => {
  const [encodedPayload, encodedSignature, extra] = token.split(".");
  if (!encodedPayload || !encodedSignature || extra) return null;
  try {
    const validSignature = await crypto.subtle.verify(
      "HMAC",
      await getSigningKey(),
      decodeBase64Url(encodedSignature),
      encoder.encode(encodedPayload)
    );
    if (!validSignature) return null;
    const payload = JSON.parse(new TextDecoder().decode(decodeBase64Url(encodedPayload)));
    const now = Math.floor(Date.now() / 1000);
    if (
      payload?.version !== 1 ||
      !Number.isFinite(payload?.expiresAt) ||
      payload.expiresAt <= now
    ) {
      return null;
    }
    return payload as { version: number; issuedAt: number; expiresAt: number; nonce: string };
  } catch {
    return null;
  }
};

const corsHeaders = (request: Request) => {
  const origin = request.headers.get("origin") || "";
  return {
    "access-control-allow-origin": allowedOrigins.has(origin) ? origin : "https://genjin.shiguang.love",
    "access-control-allow-headers": "content-type",
    "access-control-allow-methods": "POST, OPTIONS",
    "vary": "Origin",
  };
};

const json = (request: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(request),
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  }
  if (request.method !== "POST") {
    return json(request, { error: "Method not allowed" }, 405);
  }
  if (!PASSWORD_HASH || !SESSION_SECRET) {
    return json(request, { error: "访问验证服务尚未配置" }, 503);
  }

  let body: { action?: string; password?: string; token?: string };
  try {
    body = await request.json();
  } catch {
    return json(request, { error: "请求格式不正确" }, 400);
  }

  if (body.action === "login") {
    const submittedHash = await sha256Hex(String(body.password || ""));
    if (!constantTimeEqual(submittedHash, PASSWORD_HASH)) {
      await new Promise((resolve) => setTimeout(resolve, 650));
      return json(request, { error: "密码不正确" }, 401);
    }
    const session = await createSessionToken();
    return json(request, { ok: true, ...session });
  }

  if (body.action === "validate") {
    const payload = await verifySessionToken(String(body.token || ""));
    if (!payload) return json(request, { ok: false }, 401);
    return json(request, { ok: true, expiresAt: payload.expiresAt });
  }

  return json(request, { error: "未知操作" }, 400);
});
