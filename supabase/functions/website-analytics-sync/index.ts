import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const API_URL = "https://aiyouwendu.com/api/internal/analytics-stats";
const SITE_ID = "aiyouwendu";
const API_SECRET = Deno.env.get("ANALYTICS_STATS_API_SECRET") || "";
const CRON_SECRET = Deno.env.get("WEBSITE_ANALYTICS_CRON_SECRET") || "";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });

const formatDateKey = (date: Date) => {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(date);
};

const dateKeysForDays = (days: number) => {
  const today = new Date();
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() - (days - index - 1));
    return formatDateKey(date);
  });
};

const asNumber = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const fetchMetric = async (date: string) => {
  const url = new URL(API_URL);
  url.searchParams.set("modules", "overview,funnels");
  url.searchParams.set("funnelLimit", "12");
  url.searchParams.set("range", "custom");
  url.searchParams.set("from", date);
  url.searchParams.set("to", date);

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${API_SECRET}` },
  });
  if (!response.ok) {
    throw new Error(`analytics API returned ${response.status} for ${date}`);
  }
  const payload = await response.json();
  if (!payload?.ok || !payload?.overview?.traffic) {
    throw new Error(`analytics API returned invalid data for ${date}`);
  }
  const traffic = payload.overview.traffic;
  return {
    site_id: SITE_ID,
    metric_date: date,
    pv: Math.round(asNumber(traffic.pv)),
    uv: Math.round(asNumber(traffic.uv)),
    ip_count: Math.round(asNumber(traffic.ipCount)),
    session_count: Math.round(asNumber(traffic.sessionCount)),
    bounce_rate: asNumber(traffic.bounceRate),
    avg_duration_seconds: asNumber(traffic.avgDurationSeconds),
    registration_count: Math.round(asNumber(traffic.registrationCount)),
    conversion_count: Math.round(asNumber(traffic.conversionCountCompatible)),
    source_updated_at: new Date().toISOString(),
    synced_at: new Date().toISOString(),
    raw_payload: { range: payload.range, traffic, funnels: payload.funnels || [] },
  };
};

const mapWithConcurrency = async <T, R>(
  values: T[],
  concurrency: number,
  worker: (value: T) => Promise<R>
) => {
  const results: R[] = [];
  let cursor = 0;
  const runners = Array.from({ length: Math.min(concurrency, values.length) }, async () => {
    while (cursor < values.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(values[index]);
    }
  });
  await Promise.all(runners);
  return results;
};

Deno.serve(async (request) => {
  if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
  if (!API_SECRET || !CRON_SECRET || !SUPABASE_URL || !SERVICE_ROLE_KEY) {
    return json({ error: "server configuration is incomplete" }, 500);
  }
  if (request.headers.get("x-cron-secret") !== CRON_SECRET) {
    return json({ error: "unauthorized" }, 401);
  }

  let body: Record<string, unknown> = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });

  if (body.action === "activate") {
    const { error } = await supabase.rpc("configure_website_analytics_cron", {
      p_cron_secret: CRON_SECRET,
    });
    if (error) return json({ error: error.message }, 500);
    return json({ ok: true, schedule: "每天 21:00（Asia/Shanghai）同步当天网站数据" });
  }

  const requestedDays = Math.max(1, Math.min(31, Math.floor(asNumber(body.days) || 1)));
  const dates = typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
    ? [body.date]
    : dateKeysForDays(requestedDays);

  try {
    const rows = await mapWithConcurrency(dates, 5, fetchMetric);
    const { error } = await supabase
      .from("website_metrics")
      .upsert(rows, { onConflict: "site_id,metric_date" });
    if (error) throw error;
    return json({
      ok: true,
      synced: rows.length,
      from: dates[0],
      to: dates[dates.length - 1],
    });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : String(error) }, 502);
  }
});
