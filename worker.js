const DEFAULT_ALLOWED_ORIGINS = [
  "https://arenalive.dpdns.org",
  "https://www.arenalive.dpdns.org",
  "https://Youssef-mehrzi.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:5500"
];

// البروتوكولات المسموحة فقط لروابط المشغّل (يمنع javascript:, data:, blob: الخطيرة)
const ALLOWED_EMBED_PROTOCOLS = new Set(["https:", "http:"]);

function getAllowedOrigins(env) {
  if (env && typeof env.ALLOWED_ORIGINS === "string" && env.ALLOWED_ORIGINS.trim()) {
    return env.ALLOWED_ORIGINS
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean);
  }
  return DEFAULT_ALLOWED_ORIGINS;
}

function buildCorsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = getAllowedOrigins(env);
  const isAllowed = allowed.includes("*") || allowed.includes(origin);

  return {
    "Access-Control-Allow-Origin": isAllowed ? origin || "*" : allowed[0] || "https://arenalive.dpdns.org",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Vary": "Origin"
  };
}

function buildSecurityHeaders(isHtml = false) {
  const headers = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()"
  };

  if (isHtml) {
    // سياسة أمان تمنع تحميل إطارات غير https/http وتمنع حقن كائنات خارجية مثل Flash/Embed
    headers["Content-Security-Policy"] = [
      "default-src 'self' https: data: blob:",
      "script-src 'self' 'unsafe-inline' https:",
      "style-src 'self' 'unsafe-inline' https:",
      "img-src 'self' https: data: blob:",
      "media-src 'self' https: blob:",
      "frame-src https: http:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'"
    ].join("; ");
  }

  return headers;
}

function isValidDate(dateStr) {
  return typeof dateStr === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateStr);
}

function sanitizeStreamUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  try {
    const parsed = new URL(trimmed);
    if (!ALLOWED_EMBED_PROTOCOLS.has(parsed.protocol)) {
      return null;
    }
    // منع الروابط التي تحتوي على بيانات اعتماد أو محاولات حقن
    if (parsed.username || parsed.password) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

async function fetchMatches(dateStr, env) {
  if (!env || !env.MATCHES_API_URL) {
    return {
      date: dateStr,
      total: 0,
      quota: null,
      matches: []
    };
  }

  const endpoint = new URL(env.MATCHES_API_URL);
  endpoint.searchParams.set("date", dateStr);

  const headers = { Accept: "application/json" };
  if (env.MATCHES_API_KEY) {
    headers["Authorization"] = `Bearer ${env.MATCHES_API_KEY}`;
    headers["x-api-key"] = env.MATCHES_API_KEY;
  }

  const res = await fetch(endpoint.toString(), { headers });
  if (!res.ok) {
    throw new Error(`Upstream API error: ${res.status}`);
  }

  const data = await res.json();
  const matches = Array.isArray(data.matches) ? data.matches : [];

  return {
    date: dateStr,
    total: typeof data.total === "number" ? data.total : matches.length,
    quota: data.quota ?? null,
    matches
  };
}

export default {
  async fetch(request, env) {
    const corsHeaders = buildCorsHeaders(request, env);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);
    const pathname = url.pathname;
    const dateParam = url.searchParams.get("date");

    // 1. مسار التحقق وتنظيف رابط البث قبل وضعه في الساندبوكس
    if (pathname === "/api/validate-stream") {
      const target = url.searchParams.get("url");
      const safeUrl = sanitizeStreamUrl(target);
      if (!safeUrl) {
        return new Response(
          JSON.stringify({ valid: false, error: "Blocked or invalid stream URL" }),
          {
            status: 400,
            headers: {
              ...corsHeaders,
              ...buildSecurityHeaders(false),
              "Content-Type": "application/json; charset=utf-8"
            }
          }
        );
      }
      return new Response(
        JSON.stringify({
          valid: true,
          url: safeUrl,
          sandbox: "allow-scripts allow-same-origin allow-forms allow-presentation"
        }),
        {
          status: 200,
          headers: {
            ...corsHeaders,
            ...buildSecurityHeaders(false),
            "Content-Type": "application/json; charset=utf-8"
          }
        }
      );
    }

    // 2. مسار بيانات المباريات (سواء عبر /api/matches أو ?date=YYYY-MM-DD)
    if (pathname === "/api/matches" || url.searchParams.has("date")) {
      if (!isValidDate(dateParam)) {
        return new Response(
          JSON.stringify({ error: "Invalid date. Use YYYY-MM-DD" }),
          {
            status: 400,
            headers: {
              ...corsHeaders,
              ...buildSecurityHeaders(false),
              "Content-Type": "application/json; charset=utf-8"
            }
          }
        );
      }

      try {
        const payload = await fetchMatches(dateParam, env);
        return new Response(JSON.stringify(payload), {
          status: 200,
          headers: {
            ...corsHeaders,
            ...buildSecurityHeaders(false),
            "Content-Type": "application/json; charset=utf-8"
          }
        });
      } catch (err) {
        return new Response(
          JSON.stringify({
            date: dateParam,
            total: 0,
            quota: null,
            matches: [],
            error: err instanceof Error ? err.message : "Failed to fetch matches"
          }),
          {
            status: 502,
            headers: {
              ...corsHeaders,
              ...buildSecurityHeaders(false),
              "Content-Type": "application/json; charset=utf-8"
            }
          }
        );
      }
    }

    // 3. تقديم ملفات الواجهة (index.html, app.js, style.css, config.js, sources.js...)
    if (env && env.ASSETS) {
      const assetResponse = await env.ASSETS.fetch(request);
      const newHeaders = new Headers(assetResponse.headers);
      const contentType = newHeaders.get("Content-Type") || "";
      const isHtml = contentType.includes("text/html");

      const secHeaders = buildSecurityHeaders(isHtml);
      for (const [key, value] of Object.entries(secHeaders)) {
        newHeaders.set(key, value);
      }

      return new Response(assetResponse.body, {
        status: assetResponse.status,
        statusText: assetResponse.statusText,
        headers: newHeaders
      });
    }

    return new Response("Not Found", {
      status: 404,
      headers: buildSecurityHeaders(false)
    });
  }
};
