const DEFAULT_ALLOWED_ORIGINS = [
  "https://arenalive.dpdns.org",
  "https://www.arenalive.dpdns.org",
  "https://Youssef-mehrzi.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:5500"
];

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
    "Vary": "Origin",
    "Content-Type": "application/json; charset=utf-8"
  };
}

function isValidDate(dateStr) {
  return typeof dateStr === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateStr);
}

async function fetchMatches(dateStr, env) {
  // إذا كان لديك رابط API أو مفتاح في Runtime variables and secrets:
  // مثلاً: env.MATCHES_API_URL و env.MATCHES_API_KEY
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
    const dateParam = url.searchParams.get("date");

    if (!isValidDate(dateParam)) {
      return new Response(
        JSON.stringify({ error: "Invalid date. Use YYYY-MM-DD" }),
        { status: 400, headers: corsHeaders }
      );
    }

    try {
      const payload = await fetchMatches(dateParam, env);
      return new Response(JSON.stringify(payload), { status: 200, headers: corsHeaders });
    } catch (err) {
      return new Response(
        JSON.stringify({
          date: dateParam,
          total: 0,
          quota: null,
          matches: [],
          error: err instanceof Error ? err.message : "Failed to fetch matches"
        }),
        { status: 502, headers: corsHeaders }
      );
    }
  }
};
