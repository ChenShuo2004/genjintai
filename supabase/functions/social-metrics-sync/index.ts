// 预留的第三方自媒体数据抓取同步接口（默认面向 Monid 小红书 API 及其他平台适配器）
// 当前阶段：未配置 MONID_API_KEY 时自动运行在预检/干跑（dry-run）模式，不会产生任何外部扣费。
// 确认接入后：在 Supabase Edge Function Secrets 中配置 MONID_API_KEY（及可选 MONID_BASE_URL），
// 再通过 pg_cron 设置每 7 天调用一次，即可自动同步所有状态为「运营中」的账号数据。

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface SocialAccountRecord {
  id: string;
  platform: string;
  name: string;
  url: string;
  owner?: string;
  status?: string;
  currentFollowers?: number;
}

interface SyncedMetricPayload {
  accountId: string;
  platform: string;
  followers: number;
  followersDelta7d: number;
  posts7d: number;
  likes7d: number;
  saves7d: number;
  comments7d: number;
  exposure7d: number;
  source: "monid" | "api";
  rawPayload: Record<string, unknown>;
}

async function fetchFromMonidAdapter(
  account: SocialAccountRecord,
  apiKey: string,
  baseUrl: string,
): Promise<SyncedMetricPayload | null> {
  // 预留标准请求结构：确认 Monid 最终 endpoint 与计费方式后在此补充解析
  const endpoint = `${baseUrl.replace(/\/$/, "")}/v1/xiaohongshu/user/profile`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ profileUrl: account.url }),
  });

  if (!response.ok) {
    throw new Error(`Monid API error (${response.status}): ${await response.text()}`);
  }

  const raw = (await response.json()) as Record<string, unknown>;
  const data = (raw.data as Record<string, unknown>) || raw;
  const followers = Number(data.fans ?? data.followers ?? account.currentFollowers ?? 0);
  const previousFollowers = Number(account.currentFollowers || 0);

  return {
    accountId: account.id,
    platform: account.platform,
    followers,
    followersDelta7d: previousFollowers > 0 ? followers - previousFollowers : 0,
    posts7d: Number(data.notes_7d ?? data.posts_7d ?? 0),
    likes7d: Number(data.likes_7d ?? 0),
    saves_7d: Number(data.collects_7d ?? data.saves_7d ?? 0),
    comments_7d: Number(data.comments_7d ?? 0),
    exposure7d: Number(data.exposure_7d ?? data.views_7d ?? 0),
    source: "monid",
    rawPayload: raw,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const monidApiKey = Deno.env.get("MONID_API_KEY") || "";
    const monidBaseUrl = Deno.env.get("MONID_BASE_URL") || "https://api.monid.ai";

    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const dryRun = Boolean(body?.dryRun) || !monidApiKey;
    const requestedAccountId = body?.accountId ? String(body.accountId) : null;

    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(
        JSON.stringify({
          ok: false,
          mode: "unconfigured",
          message: "Supabase 服务端环境变量未配置",
        }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey);
    const { data: rows, error } = await supabase
      .from("social_accounts")
      .select("payload")
      .is("deleted_at", null);

    if (error) throw error;

    const accounts = (rows || [])
      .map((row) => row.payload as SocialAccountRecord)
      .filter((acc) => acc && acc.id)
      .filter((acc) => (!requestedAccountId ? (acc.status || "运营中") === "运营中" : acc.id === requestedAccountId));

    if (dryRun) {
      return new Response(
        JSON.stringify({
          ok: true,
          mode: "dry_run",
          provider: "monid",
          configured: Boolean(monidApiKey),
          schedule: "every_7_days",
          eligibleAccountCount: accounts.length,
          eligibleAccounts: accounts.map((acc) => ({
            id: acc.id,
            platform: acc.platform,
            name: acc.name,
            url: acc.url,
            status: acc.status || "运营中",
          })),
          message: monidApiKey
            ? "当前为干跑模式，未实际发起外部请求。"
            : "Monid API Key 尚未配置，已就绪预检接口；确认后配置 MONID_API_KEY 即可启用每 7 天自动同步。",
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const results = [];
    const today = new Date().toISOString().slice(0, 10);

    for (const account of accounts) {
      if (account.platform !== "小红书") {
        results.push({ accountId: account.id, status: "skipped", reason: "暂仅预置小红书 Monid 适配器" });
        continue;
      }
      try {
        const metrics = await fetchFromMonidAdapter(account, monidApiKey, monidBaseUrl);
        if (!metrics) continue;
        await supabase.rpc("upsert_social_account_snapshot", {
          p_account_id: metrics.accountId,
          p_platform: metrics.platform,
          p_snapshot_date: today,
          p_followers: metrics.followers,
          p_followers_delta_7d: metrics.followersDelta7d,
          p_posts_7d: metrics.posts7d,
          p_likes_7d: metrics.likes7d,
          p_saves_7d: metrics.saves7d,
          p_comments_7d: metrics.comments7d,
          p_exposure_7d: metrics.exposure7d,
          p_source: metrics.source,
          p_raw_payload: metrics.rawPayload,
        });
        results.push({ accountId: account.id, status: "synced", followers: metrics.followers });
      } catch (err) {
        results.push({ accountId: account.id, status: "error", error: String(err) });
      }
    }

    return new Response(
      JSON.stringify({
        ok: true,
        mode: "live",
        provider: "monid",
        syncedAt: new Date().toISOString(),
        results,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (error) {
    return new Response(
      JSON.stringify({ ok: false, error: String(error) }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
