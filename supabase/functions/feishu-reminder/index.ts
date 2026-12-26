import { createClient } from "npm:@supabase/supabase-js@2";

const FEISHU_API = "https://open.feishu.cn/open-apis";
const SITE_URL = Deno.env.get("SITE_URL") || "https://genjin.shiguang.love";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const getSupabaseServerKey = () => {
  const secretKeys = Deno.env.get("SUPABASE_SECRET_KEYS") || "";
  if (secretKeys) {
    try {
      const parsed = JSON.parse(secretKeys) as Record<string, string>;
      if (parsed.default) return parsed.default;
      const firstKey = Object.values(parsed).find(Boolean);
      if (firstKey) return firstKey;
    } catch {
      // Keep the legacy key as a compatibility fallback.
    }
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
};
const SERVICE_ROLE_KEY = getSupabaseServerKey();
const APP_ID = Deno.env.get("FEISHU_APP_ID") || "";
const APP_SECRET = Deno.env.get("FEISHU_APP_SECRET") || "";
const CHAT_ID = Deno.env.get("FEISHU_CHAT_ID") || "";
const decodeBase64Utf8 = (value: string) => {
  if (!value) return "";
  try {
    return new TextDecoder().decode(
      Uint8Array.from(atob(value), (character) => character.charCodeAt(0)),
    );
  } catch {
    return "";
  }
};
const CHAT_NAME =
  decodeBase64Utf8(Deno.env.get("FEISHU_CHAT_NAME_B64") || "") ||
  Deno.env.get("FEISHU_CHAT_NAME") ||
  "";
const REVIEW_WEBHOOK_URL = Deno.env.get("FEISHU_REVIEW_WEBHOOK_URL") || "";
const REVIEW_WEBHOOK_SECRET = Deno.env.get("FEISHU_REVIEW_WEBHOOK_SECRET") || "";
const CRON_SECRET = Deno.env.get("CRON_SECRET") || "";

type ReminderMode = "fill" | "review";
type MonitorType = "fill_followup" | "review" | "fill_final" | "review_update";
type Member = { id: string; name: string; participates_in_daily?: boolean };
type Link = { member_id: string; feishu_open_id: string; feishu_name: string };
type OrderRecord = {
  memberId: string;
  reporterName: string;
  sellerName: string;
  quantity: number;
  orderType: string;
  amount: number;
  amountMode: "unit" | "total";
  deliveryCycle: string;
  legacy?: boolean;
};
const ORDER_REPORTER_NAMES = new Set(["清源", "小昌", "陈硕"]);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });

const shanghaiDate = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

const numberValue = (value: unknown) => {
  const parsed = Number(value || 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

const orderTotalAmount = (item: OrderRecord) =>
  Math.max(0, item.amount) * (item.amountMode === "total" ? 1 : item.quantity);

const REVIEW_RETRY_DELAYS_MS = [5_000, 15_000, 45_000];
const DATA_RETRY_DELAYS_MS = [3_000, 10_000, 30_000];
const wait = (milliseconds: number) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));
const isRetryableDataFailure = (message: string) =>
  /jwt issued at future|fetch|network|timeout|connection|temporar|502|503|504/i.test(message);
const isRetryableFeishuFailure = (response: Response, message: string) =>
  response.status === 429 ||
  response.status >= 500 ||
  /frequency\s*limited|rate\s*limit|11232|230020|appID\[1500\]/i.test(message);

const escapeMarkdown = (value: unknown) =>
  String(value ?? "").replace(/[\\*_~`]/g, "\\$&");

const createWebhookSign = async (timestamp: string, secret: string) => {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(`${timestamp}\n${secret}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new Uint8Array());
  return btoa(String.fromCharCode(...new Uint8Array(signature)));
};

const sendReviewWebhookWithRetry = async (card: Record<string, unknown>) => {
  let lastMessage = "飞书回看消息发送失败";
  for (let attempt = 0; attempt <= REVIEW_RETRY_DELAYS_MS.length; attempt += 1) {
    if (attempt > 0) await wait(REVIEW_RETRY_DELAYS_MS[attempt - 1]);
    try {
      const timestamp = String(Math.floor(Date.now() / 1000));
      const webhookBody: Record<string, unknown> = {
        msg_type: "interactive",
        card,
      };
      if (REVIEW_WEBHOOK_SECRET) {
        webhookBody.timestamp = timestamp;
        webhookBody.sign = await createWebhookSign(timestamp, REVIEW_WEBHOOK_SECRET);
      }
      const response = await fetch(REVIEW_WEBHOOK_URL, {
        method: "POST",
        headers: { "content-type": "application/json; charset=utf-8" },
        body: JSON.stringify(webhookBody),
      });
      const result = await response.json().catch(() => ({}));
      if (response.ok && result.code === 0) {
        return { result, attempts: attempt + 1 };
      }
      lastMessage = String(result.msg || `HTTP ${response.status}`);
      if (
        attempt === REVIEW_RETRY_DELAYS_MS.length ||
        !isRetryableFeishuFailure(response, lastMessage)
      ) {
        throw new Error(lastMessage);
      }
    } catch (error) {
      lastMessage = error instanceof Error ? error.message : String(error);
      const isNetworkFailure = /fetch|network|timeout|connection/i.test(lastMessage);
      if (attempt === REVIEW_RETRY_DELAYS_MS.length || !isNetworkFailure) {
        throw new Error(
          attempt > 0 ? `${lastMessage}（已重试 ${attempt} 次）` : lastMessage,
        );
      }
    }
  }
  throw new Error(lastMessage);
};

const getTenantToken = async () => {
  const response = await fetch(`${FEISHU_API}/auth/v3/tenant_access_token/internal`, {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify({ app_id: APP_ID, app_secret: APP_SECRET }),
  });
  const result = await response.json();
  if (!response.ok || result.code !== 0 || !result.tenant_access_token) {
    throw new Error(`获取飞书 tenant token 失败：${result.msg || response.status}`);
  }
  return result.tenant_access_token as string;
};

const loadReminderSourceData = async (
  supabase: any,
  date: string,
): Promise<{
  memberRows: Array<Record<string, any>>;
  entryRows: Array<Record<string, any>>;
  blockerRows: Array<Record<string, any>>;
  itemRows: Array<Record<string, any>>;
  attempts: number;
}> => {
  let lastMessage = "读取提醒数据失败";
  for (let attempt = 0; attempt <= DATA_RETRY_DELAYS_MS.length; attempt += 1) {
    if (attempt > 0) await wait(DATA_RETRY_DELAYS_MS[attempt - 1]);
    try {
      const [memberResult, entryResult, blockerResult, itemResult] = await Promise.all([
        supabase.from("members").select("id,name,participates_in_daily").eq("is_active", true),
        supabase
          .from("daily_entries")
          .select("member_id,payload,submission_status,blocker_status,blocker_assignee_id")
          .eq("entry_date", date)
          .is("deleted_at", null),
        supabase
          .from("daily_entries")
          .select("member_id,entry_date,payload,submission_status,blocker_status,blocker_assignee_id")
          .eq("submission_status", "submitted")
          .is("deleted_at", null)
          .or("blocker_status.is.null,blocker_status.neq.resolved"),
        supabase.from("long_term_items").select("id,payload").is("deleted_at", null),
      ]);
      const error = memberResult.error || entryResult.error || blockerResult.error || itemResult.error;
      if (!error) {
        return {
          memberRows: memberResult.data || [],
          entryRows: entryResult.data || [],
          blockerRows: blockerResult.data || [],
          itemRows: itemResult.data || [],
          attempts: attempt + 1,
        };
      }
      lastMessage = error.message;
      if (attempt === DATA_RETRY_DELAYS_MS.length || !isRetryableDataFailure(lastMessage)) {
        throw new Error(lastMessage);
      }
    } catch (error) {
      lastMessage = error instanceof Error ? error.message : String(error);
      if (attempt === DATA_RETRY_DELAYS_MS.length || !isRetryableDataFailure(lastMessage)) {
        throw new Error(
          attempt > 0 ? `${lastMessage}（读取数据已重试 ${attempt} 次）` : lastMessage,
        );
      }
    }
  }
  throw new Error(lastMessage);
};

const resolveChatId = async (
  token: string,
  configuredId: string,
  configuredName: string,
  label: string,
) => {
  if (configuredId) return configuredId;
  if (!configuredName) throw new Error(`尚未配置${label}`);

  let pageToken = "";
  do {
    const query = new URLSearchParams({ page_size: "100" });
    if (pageToken) query.set("page_token", pageToken);
    const response = await fetch(`${FEISHU_API}/im/v1/chats?${query.toString()}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    const result = await response.json();
    if (!response.ok || result.code !== 0) {
      throw new Error(`读取机器人所在群失败：${result.msg || response.status}`);
    }
    const matched = (result.data?.items || []).find((item: { name?: string }) =>
      item.name?.trim() === configuredName.trim()
    );
    if (matched?.chat_id) return matched.chat_id as string;
    pageToken = result.data?.has_more ? result.data?.page_token || "" : "";
  } while (pageToken);

  throw new Error(`机器人尚未加入${label}“${configuredName}”，或群名称不完全一致`);
};

const syncMemberLinks = async (
  token: string,
  supabase: any,
  members: Member[],
  chatId: string,
) => {
  const groupMembers: Array<{ member_id: string; name: string }> = [];
  let pageToken = "";
  do {
    const query = new URLSearchParams({ member_id_type: "open_id", page_size: "100" });
    if (pageToken) query.set("page_token", pageToken);
    const response = await fetch(
      `${FEISHU_API}/im/v1/chats/${chatId}/members?${query.toString()}`,
      { headers: { authorization: `Bearer ${token}` } },
    );
    const result = await response.json();
    if (!response.ok || result.code !== 0) {
      throw new Error(`读取飞书群成员失败：${result.msg || response.status}`);
    }
    groupMembers.push(...(result.data?.items || []));
    pageToken = result.data?.has_more ? result.data?.page_token || "" : "";
  } while (pageToken);

  const links = members.flatMap((member) => {
    const targetName = member.name.trim();
    const matched = groupMembers.find((item) => {
      const groupName = item.name.trim();
      return groupName === targetName ||
        groupName.startsWith(`${targetName}【`) ||
        groupName.endsWith(targetName);
    });
    return matched
      ? [{
          member_id: member.id,
          feishu_open_id: matched.member_id,
          feishu_name: matched.name,
          synced_at: new Date().toISOString(),
        }]
      : [];
  });
  if (links.length) {
    const { error } = await supabase.from("feishu_member_links").upsert(links);
    if (error) throw error;
  }
  const { data: savedLinks, error: savedLinksError } = await supabase
    .from("feishu_member_links")
    .select("member_id,feishu_open_id,feishu_name");
  if (savedLinksError) throw savedLinksError;
  return {
    links: (savedLinks || []) as Link[],
    groupMemberNames: groupMembers.map((member) => member.name).filter(Boolean),
  };
};

const mentionNames = (members: Member[], links: Link[]) =>
  members.map((member) => {
    const link = links.find((item) => item.member_id === member.id);
    return link
      ? `<at id=${link.feishu_open_id}></at>`
      : escapeMarkdown(member.name);
  }).join("、");

const buildCard = ({
  mode,
  isTest,
  isFollowup,
  isLateFollowup,
  isReviewUpdate,
  date,
  submitted,
  participants,
  unsubmitted,
  links,
  blockers,
  orders,
  memberProgress,
  projectGroups,
  social,
}: {
  mode: ReminderMode;
  isTest?: boolean;
  isFollowup?: boolean;
  isLateFollowup?: boolean;
  isReviewUpdate?: boolean;
  date: string;
  submitted: number;
  participants: number;
  unsubmitted: Member[];
  links: Link[];
  blockers: Array<{ memberName: string; description: string; assigneeName: string }>;
  orders: OrderRecord[];
  memberProgress: Array<{ memberName: string; updates: string[] }>;
  projectGroups: Array<{ title: string; count: number; members: string[] }>;
  social: { posts: number; exposure: number; engagement: number; followers: number };
}) => {
  const isFill = mode === "fill";
  const totalOrderCount = orders.reduce((sum, item) => sum + item.quantity, 0);
  const totalOrderAmount = orders.reduce(
    (sum, item) => sum + orderTotalAmount(item),
    0,
  );
  const unsubmittedText = unsubmitted.length
    ? mentionNames(unsubmitted, links)
    : "全员已提交 🎉";
  const blockerText = blockers.length
    ? blockers.slice(0, 5).map((item) =>
        `• **${escapeMarkdown(item.memberName)}**：${escapeMarkdown(item.description)}${
          item.assigneeName ? `（需要 ${escapeMarkdown(item.assigneeName)} 协助）` : ""
        }`
      ).join("\n")
    : "今日暂无未解决卡点";
  const projectText = projectGroups.length
    ? projectGroups.slice(0, 6).map((item) =>
        `• **${escapeMarkdown(item.title)}**：${item.count} 次推进 · ${item.members.map(escapeMarkdown).join("、")}`
      ).join("\n")
    : "今日暂无长期事项推进";
  const orderElements = [{
    tag: "markdown",
    content: orders.length
      ? `**今日出单 · ${totalOrderCount} 单 · 总金额 ¥${totalOrderAmount.toLocaleString("zh-CN", { maximumFractionDigits: 2 })}**\n${orders.map((item) => {
          const details = [
            `${item.quantity} 单`,
            escapeMarkdown(item.orderType),
            item.amount > 0
              ? `总价 ¥${orderTotalAmount(item).toLocaleString("zh-CN", { maximumFractionDigits: 2 })}`
              : "",
            item.deliveryCycle ? `交付 ${escapeMarkdown(item.deliveryCycle)}` : "",
          ].filter(Boolean).join(" · ");
          return `• **${escapeMarkdown(item.sellerName)}**：${details}`;
        }).join("\n")}`
      : "**今日出单 · 0 单 · 总金额 ¥0**\n今日无出单",
    text_size: "normal_v2",
    margin: "0px 0px 14px 0px",
  }];
  if (!isFill) {
    const progressRows = memberProgress.length
      ? memberProgress.map((member) => ({
          tag: "column_set",
          flex_mode: "none",
          background_style: "grey",
          horizontal_spacing: "12px",
          margin: "0px 0px 6px 0px",
          columns: [
            {
              tag: "column",
              width: "weighted",
              weight: 1,
              vertical_align: "top",
              elements: [{
                tag: "markdown",
                content: `**${escapeMarkdown(member.memberName)}**`,
                text_size: "normal_v2",
                margin: "0px",
              }],
            },
            {
              tag: "column",
              width: "weighted",
              weight: 5,
              vertical_align: "top",
              elements: [{
                tag: "markdown",
                content: member.updates.length
                  ? member.updates.map((update) => `• ${escapeMarkdown(update)}`).join("\n")
                  : "未填写具体推进",
                text_size: "normal_v2",
                margin: "0px",
              }],
            },
          ],
        }))
      : [{
          tag: "markdown",
          content: "今日暂无成员提交推进",
          text_size: "normal_v2",
          margin: "0px 0px 8px 0px",
        }];

    return {
      schema: "2.0",
      config: {
        update_multi: true,
        style: {
          text_size: {
            normal_v2: { default: "normal", pc: "normal", mobile: "normal" },
          },
        },
      },
      header: {
        template: "green",
        title: {
          tag: "plain_text",
          content: `${isTest ? "【测试】" : ""}跟进台｜${date} 今日回看${isReviewUpdate ? "（22:29 更新）" : ""}`,
        },
      },
      body: {
        direction: "vertical",
        elements: [
          ...orderElements,
          {
            tag: "markdown",
            content: `**今日提交　${submitted} / ${participants}**`,
            text_size: "heading",
            margin: "0px 0px 14px 0px",
          },
          {
            tag: "markdown",
            content: `**成员今日推进**　${memberProgress.length} 人`,
            text_size: "heading",
            margin: "0px 0px 8px 0px",
          },
          ...progressRows,
          {
            tag: "markdown",
            content: `**长期事项推进**\n${projectText}`,
            text_size: "normal_v2",
            margin: "12px 0px 0px 0px",
          },
          {
            tag: "markdown",
            content: `**未解决卡点**\n${blockerText}`,
            text_size: "normal_v2",
            margin: "12px 0px 0px 0px",
          },
          {
            tag: "markdown",
            content: `**自媒体数据**\n发布 ${social.posts} 条　·　曝光 ${social.exposure.toLocaleString("zh-CN")}　·　互动 ${social.engagement.toLocaleString("zh-CN")}　·　涨粉 ${social.followers}`,
            text_size: "normal_v2",
            margin: "12px 0px",
          },
          {
            tag: "button",
            type: "primary",
            width: "default",
            size: "medium",
            text: { tag: "plain_text", content: "查看今日总览" },
            behaviors: [{
              type: "open_url",
              default_url: `${SITE_URL}/?page=dashboard`,
            }],
            margin: "0px",
          },
          {
            tag: "markdown",
            content: isTest
              ? `测试消息 · 不影响今天 ${isReviewUpdate ? "22:29 更新回看" : "22:08 正式提醒"}`
              : isReviewUpdate
              ? "22:13 发现仍有成员未填写后，于 22:29 发送更新回看"
              : "每天 22:08 发送到火华与思考中的回看群",
            text_size: "notation",
            margin: "12px 0px 0px 0px",
          },
        ],
      },
    };
  }

  return {
    config: { wide_screen_mode: true, enable_forward: true },
    header: {
      template: "orange",
      title: {
        tag: "plain_text",
        content: `跟进台｜${date} ${isLateFollowup ? "22:15 再次补填提醒" : isFollowup ? "21:55 补填提醒" : "填写提醒"}`,
      },
    },
    elements: [
      {
        tag: "div",
        text: {
          tag: "lark_md",
          content: `**提交情况：${submitted} / ${participants}**`,
        },
      },
      {
        tag: "div",
        text: {
          tag: "lark_md",
          content: isFollowup
            ? `**以下成员仍未提交，请尽快填写**\n${unsubmittedText}`
            : `**尚未提交**\n${unsubmittedText}`,
        },
      },
      ...(!isFollowup ? [
        { tag: "hr" },
        {
          tag: "div",
          text: {
            tag: "lark_md",
            content: "**协作提醒**\n请在消息通知栏查看需要你协助的卡点；未解决的请求会每天继续提醒。",
          },
        },
        {
          tag: "div",
          text: {
            tag: "lark_md",
            content: "**待办确认**\n请查看此前写下的“明日待办事项”：完成请选择“已推进”，没有完成请选择“未推进”，未推进事项会继续保留。",
          },
        },
      ] : []),
      {
        tag: "action",
        actions: [
          {
            tag: "button",
            type: "primary",
            text: { tag: "plain_text", content: "填写今日进度" },
            url: `${SITE_URL}/?page=entry`,
          },
        ],
      },
    ],
  };
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "content-type, x-cron-secret",
      },
    });
  }
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!CRON_SECRET || request.headers.get("x-cron-secret") !== CRON_SECRET) {
    return json({ error: "Unauthorized" }, 401);
  }

  let body: {
    mode?: ReminderMode | "monitor";
    monitorType?: MonitorType;
    dryRun?: boolean;
    force?: boolean;
    test?: boolean;
    followup?: boolean;
    lateFollowup?: boolean;
    reviewUpdate?: boolean;
    date?: string;
    action?: "validate" | "activate";
  } = {};
  try {
    body = await request.json();
  } catch {
    return json({ error: "请求体必须是 JSON" }, 400);
  }
  const mode = body.mode || (body.action ? "fill" : undefined);
  if (mode !== "fill" && mode !== "review" && mode !== "monitor") {
    return json({ error: "mode 必须是 fill、review 或 monitor" }, 400);
  }
  if (body.followup && mode !== "fill") {
    return json({ error: "followup 仅支持填写提醒" }, 400);
  }
  if (body.lateFollowup && mode !== "fill") {
    return json({ error: "lateFollowup 仅支持填写提醒" }, 400);
  }
  if (body.reviewUpdate && mode !== "review") {
    return json({ error: "reviewUpdate 仅支持总结回看" }, 400);
  }
  if (
    mode === "monitor" &&
    body.monitorType !== "fill_followup" &&
    body.monitorType !== "review" &&
    body.monitorType !== "fill_final" &&
    body.monitorType !== "review_update"
  ) {
    return json({ error: "monitorType 必须是 fill_followup、review、fill_final 或 review_update" }, 400);
  }
  const reminderType = mode === "monitor"
    ? body.monitorType as MonitorType
    : mode === "fill" && body.lateFollowup
    ? "fill_final"
    : mode === "fill" && body.followup
    ? "fill_followup"
    : mode === "review" && body.reviewUpdate
    ? "review_update"
    : mode;
  if (
    body.date &&
    (!(body.test || body.force) || !/^\d{4}-\d{2}-\d{2}$/.test(body.date))
  ) {
    return json({ error: "仅测试或强制补发支持 YYYY-MM-DD 格式的指定日期" }, 400);
  }
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    return json({ error: "Supabase 服务端配置缺失" }, 500);
  }
  if (!body.dryRun && (!APP_ID || !APP_SECRET || (!CHAT_ID && !CHAT_NAME))) {
    return json({ error: "飞书应用或填写提醒群配置缺失" }, 503);
  }
  if (!body.dryRun && (mode === "review" || body.action === "activate") && !REVIEW_WEBHOOK_URL) {
    return json({ error: "22:08 回看群自定义机器人 Webhook 尚未配置" }, 503);
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const date = (body.test || body.force) && body.date ? body.date : shanghaiDate();

  if (mode === "monitor") {
    const monitoredType = body.monitorType as MonitorType;
    const expectedStatuses = monitoredType === "review" ? ["sent"] : ["sent", "skipped"];
    let delivery: Record<string, any> | null = null;
    let alertRecord: Record<string, any> | null = null;
    let ownerLink: Record<string, any> | null = null;
    let lastReadError = "";
    for (let attempt = 0; attempt <= DATA_RETRY_DELAYS_MS.length; attempt += 1) {
      if (attempt > 0) await wait(DATA_RETRY_DELAYS_MS[attempt - 1]);
      const [deliveryResult, alertResult, ownerLinkResult] = await Promise.all([
        supabase
          .from("feishu_reminder_deliveries")
          .select("status,error_message,sent_at,summary")
          .eq("reminder_date", date)
          .eq("reminder_type", monitoredType)
          .order("sent_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from("feishu_reminder_watchdog_alerts")
          .select("status,sent_at")
          .eq("reminder_date", date)
          .eq("monitored_type", monitoredType)
          .maybeSingle(),
        supabase
          .from("feishu_member_links")
          .select("feishu_open_id,feishu_name")
          .eq("member_id", "1")
          .maybeSingle(),
      ]);
      const readError = deliveryResult.error || alertResult.error || ownerLinkResult.error;
      if (!readError) {
        delivery = deliveryResult.data;
        alertRecord = alertResult.data;
        ownerLink = ownerLinkResult.data;
        break;
      }
      lastReadError = readError.message;
      if (attempt === DATA_RETRY_DELAYS_MS.length || !isRetryableDataFailure(lastReadError)) {
        return json({ error: `巡检读取执行记录失败：${lastReadError}` }, 500);
      }
    }

    let reviewFollowupCheck: Record<string, unknown> | null = null;
    let reviewFollowupCheckError = "";
    if (monitoredType === "review") {
      try {
        const sourceData = await loadReminderSourceData(supabase, date);
        const participants = (sourceData.memberRows || []).filter(
          (member) => member.participates_in_daily,
        ) as Member[];
        const submittedIds = new Set(
          (sourceData.entryRows || [])
            .filter((row) =>
              row.submission_status === "submitted" || row.payload?.submissionStatus === "submitted"
            )
            .map((row) => String(row.member_id)),
        );
        const unsubmittedMembers = participants.filter(
          (member) => !submittedIds.has(String(member.id)),
        );
        reviewFollowupCheck = {
          checkedAt: new Date().toISOString(),
          participants: participants.length,
          submitted: participants.length - unsubmittedMembers.length,
          unsubmitted: unsubmittedMembers.map((member) => member.name),
          shouldSendLateFollowup: unsubmittedMembers.length > 0,
        };
        if (!body.dryRun) {
          const { error: checkSaveError } = await supabase
            .from("feishu_reminder_deliveries")
            .upsert({
              reminder_date: date,
              reminder_type: "review_followup_check",
              chat_id: "system-check",
              message_id: null,
              status: unsubmittedMembers.length > 0 ? "sent" : "skipped",
              summary: reviewFollowupCheck,
              error_message: null,
              sent_at: new Date().toISOString(),
            }, { onConflict: "reminder_date,reminder_type,chat_id" });
          if (checkSaveError) throw checkSaveError;
        }
      } catch (error) {
        reviewFollowupCheckError = error instanceof Error ? error.message : String(error);
      }
    }

    const deliveryHealthy = Boolean(delivery && expectedStatuses.includes(String(delivery.status)));
    const followupCheckHealthy = monitoredType !== "review" || !reviewFollowupCheckError;
    if (deliveryHealthy && followupCheckHealthy) {
      return json({
        ok: true,
        healthy: true,
        date,
        monitoredType,
        delivery,
        reviewFollowupCheck,
      });
    }
    if (alertRecord?.status === "sent") {
      return json({ ok: true, healthy: false, skipped: "alert_already_sent", date, monitoredType });
    }
    if (body.dryRun) {
      return json({
        ok: true,
        dryRun: true,
        healthy: false,
        wouldAlert: true,
        date,
        monitoredType,
        failure: reviewFollowupCheckError || delivery?.error_message || "missing_completion_record",
        reviewFollowupCheck,
      });
    }

    try {
      const token = await getTenantToken();
      const targetChatId = await resolveChatId(token, CHAT_ID, CHAT_NAME, "填写提醒群");
      const ownerMention = ownerLink?.feishu_open_id
        ? `<at id=${ownerLink.feishu_open_id}></at>`
        : "火华";
      const taskLabel = monitoredType === "fill_followup"
        ? "21:55 补填轮询"
        : monitoredType === "fill_final"
        ? "22:15 再次补填提醒"
        : monitoredType === "review_update"
        ? "22:29 更新回看"
        : "22:08 总结回看与 22:13 未填写巡检";
      const taskError = reviewFollowupCheckError || delivery?.error_message || "";
      const failureDetail = taskError
        ? `\n失败原因：${escapeMarkdown(taskError)}`
        : "\n系统没有检测到正常完成记录，请检查定时任务与函数日志。";
      const alertCard = {
        config: { wide_screen_mode: true },
        header: {
          template: "red",
          title: { tag: "plain_text", content: "跟进台｜推送异常提醒" },
        },
        elements: [{
          tag: "div",
          text: {
            tag: "lark_md",
            content: `${ownerMention}\n**${date} ${taskLabel}未正常完成**${failureDetail}`,
          },
        }],
      };
      let result: Record<string, any> = {};
      let alertError = "异常提醒发送失败";
      for (let attempt = 0; attempt <= DATA_RETRY_DELAYS_MS.length; attempt += 1) {
        if (attempt > 0) await wait(DATA_RETRY_DELAYS_MS[attempt - 1]);
        try {
          const response = await fetch(`${FEISHU_API}/im/v1/messages?receive_id_type=chat_id`, {
            method: "POST",
            headers: {
              authorization: `Bearer ${token}`,
              "content-type": "application/json; charset=utf-8",
            },
            body: JSON.stringify({
              receive_id: targetChatId,
              msg_type: "interactive",
              content: JSON.stringify(alertCard),
            }),
          });
          result = await response.json().catch(() => ({}));
          if (response.ok && result.code === 0) break;
          alertError = String(result.msg || `HTTP ${response.status}`);
          if (attempt === DATA_RETRY_DELAYS_MS.length || !isRetryableFeishuFailure(response, alertError)) {
            throw new Error(alertError);
          }
        } catch (error) {
          alertError = error instanceof Error ? error.message : String(error);
          if (attempt === DATA_RETRY_DELAYS_MS.length || !/fetch|network|timeout|connection/i.test(alertError)) {
            throw new Error(alertError);
          }
        }
      }
      const { error: saveAlertError } = await supabase
        .from("feishu_reminder_watchdog_alerts")
        .upsert({
          reminder_date: date,
          monitored_type: monitoredType,
          status: "sent",
          message_id: result.data?.message_id || null,
          error_message: taskError || null,
          sent_at: new Date().toISOString(),
        }, { onConflict: "reminder_date,monitored_type" });
      if (saveAlertError) throw saveAlertError;
      return json({ ok: true, healthy: false, alerted: true, date, monitoredType });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await supabase.from("feishu_reminder_watchdog_alerts").upsert({
        reminder_date: date,
        monitored_type: monitoredType,
        status: "failed",
        error_message: message,
        sent_at: new Date().toISOString(),
      }, { onConflict: "reminder_date,monitored_type" });
      return json({ error: `异常提醒发送失败：${message}`, date, monitoredType }, 502);
    }
  }

  let sourceData;
  try {
    sourceData = await loadReminderSourceData(supabase, date);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : String(error) }, 500);
  }
  const { memberRows, entryRows, blockerRows, itemRows } = sourceData;

  const allMembers = (memberRows || []) as Member[];
  const members = allMembers.filter((member) => member.participates_in_daily);
  const submittedEntries = (entryRows || []).filter((row) =>
    row.submission_status === "submitted" || row.payload?.submissionStatus === "submitted"
  );
  const submittedIds = new Set(submittedEntries.map((row) => String(row.member_id)));
  const unsubmitted = members.filter((member) => !submittedIds.has(member.id));
  const memberNameById = new Map(allMembers.map((member) => [member.id, member.name]));
  const itemTitleById = new Map(
    (itemRows || []).map((row) => [String(row.id), row.payload?.title || row.payload?.name || "未命名事项"]),
  );

  const blockers = (blockerRows || []).flatMap((row) => {
    const payload = row.payload || {};
    if (payload.blockerType === "none" || row.blocker_status === "resolved") return [];
    return [{
      memberName: memberNameById.get(String(row.member_id)) || payload.memberName || "成员",
      description: `${row.entry_date} · ${payload.blockerDescription || "未填写具体内容"}`,
      assigneeName: memberNameById.get(String(row.blocker_assignee_id || payload.blockerAssigneeId)) || "",
    }];
  });

  const projects = new Map<string, { title: string; count: number; members: Set<string> }>();
  const orders: OrderRecord[] = [];
  const memberProgress: Array<{ memberId: string; memberName: string; updates: string[] }> = [];
  const social = { posts: 0, exposure: 0, engagement: 0, followers: 0 };
  for (const row of submittedEntries) {
    const payload = row.payload || {};
    const memberName = memberNameById.get(String(row.member_id)) || payload.memberName || "成员";
    if (ORDER_REPORTER_NAMES.has(memberName) && payload.orderStatus === "yes") {
      if (Array.isArray(payload.orderItems) && payload.orderItems.length) {
        for (const item of payload.orderItems) {
          if (item?.excludedFromTotals === true) continue;
          const sellerName = memberName === "陈硕"
            ? "陈硕"
            : String(item?.sellerName || "").trim();
          const orderType = String(item?.orderType || "").trim();
          if (!sellerName || !orderType) continue;
          orders.push({
            memberId: String(row.member_id),
            reporterName: memberName,
            sellerName,
            quantity: Math.max(1, Math.trunc(numberValue(item?.quantity) || 1)),
            orderType,
            amount: Math.max(0, numberValue(item?.amount)),
            amountMode: item?.amountMode === "total" || (memberName === "清源" && !item?.amountMode)
              ? "total" : "unit",
            deliveryCycle: String(item?.deliveryCycle || "").trim(),
          });
        }
      } else {
        const count = Math.max(0, Math.trunc(numberValue(payload.orderCount)));
        const orderType = String(payload.orderSummary || "").trim();
        if (count > 0 && orderType) {
          orders.push({
            memberId: String(row.member_id),
            reporterName: memberName,
            sellerName: memberName,
            quantity: count,
            orderType,
            amount: 0,
            amountMode: "unit",
            deliveryCycle: "",
            legacy: true,
          });
        }
      }
    }
    const progressSource = Array.isArray(payload.workItems) && payload.workItems.length
      ? payload.workItems
      : Array.isArray(payload.deliveries) && payload.deliveries.length
      ? payload.deliveries.map((content: unknown) => ({ content }))
      : payload.projectUpdates || [];
    const updates = progressSource
      .map((update: { content?: unknown }) => String(update?.content || "").trim())
      .filter(Boolean);
    memberProgress.push({
      memberId: String(row.member_id),
      memberName,
      updates,
    });
    for (const update of payload.projectUpdates || []) {
      if (!update?.longTermItemId || !String(update?.content || "").trim()) continue;
      const id = String(update.longTermItemId);
      const current = projects.get(id) || {
        title: itemTitleById.get(id) || "已删除事项",
        count: 0,
        members: new Set<string>(),
      };
      current.count += 1;
      current.members.add(memberName);
      projects.set(id, current);
    }
    for (const metric of Object.values(payload.socialMetrics || {}) as Array<Record<string, unknown>>) {
      if (!metric?.enabled) continue;
      social.posts += numberValue(metric.posts);
      social.exposure += numberValue(metric.exposure);
      social.engagement += numberValue(metric.likes) + numberValue(metric.comments) + numberValue(metric.saves);
      social.followers += numberValue(metric.newFollowers);
    }
  }
  const projectGroups = [...projects.values()].map((item) => ({
    title: item.title,
    count: item.count,
    members: [...item.members],
  }));
  const memberOrder = new Map(members.map((member, index) => [member.id, index]));
  memberProgress.sort((left, right) =>
    (memberOrder.get(left.memberId) ?? Number.MAX_SAFE_INTEGER) -
    (memberOrder.get(right.memberId) ?? Number.MAX_SAFE_INTEGER)
  );
  orders.sort((left, right) =>
    (memberOrder.get(left.memberId) ?? Number.MAX_SAFE_INTEGER) -
    (memberOrder.get(right.memberId) ?? Number.MAX_SAFE_INTEGER)
  );

  let links: Link[] = [];
  let groupMemberNames: string[] = [];
  let syncWarning = "";
  let targetChatId = CHAT_ID;
  if (!body.dryRun) {
    let token = "";
    try {
      token = await getTenantToken();
      targetChatId = await resolveChatId(token, CHAT_ID, CHAT_NAME, "填写提醒群");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return json({ error: message }, 503);
    }
    try {
      const syncResult = await syncMemberLinks(token, supabase, allMembers, targetChatId);
      links = syncResult.links;
      groupMemberNames = syncResult.groupMemberNames;
    } catch (error) {
      syncWarning = error instanceof Error ? error.message : String(error);
      const { data } = await supabase.from("feishu_member_links").select("*");
      links = (data || []) as Link[];
    }
  }
  const summary = {
    date,
    mode,
    reminderType,
    submitted: submittedEntries.length,
    participants: members.length,
    unsubmitted: unsubmitted.map((member) => member.name),
    blockers: blockers.length,
    projectUpdates: projectGroups.reduce((sum, item) => sum + item.count, 0),
    orderCount: orders.reduce((sum, item) => sum + item.quantity, 0),
    orderAmount: orders.reduce(
      (sum, item) => sum + orderTotalAmount(item),
      0,
    ),
    orders: orders.map(({ reporterName, sellerName, quantity, orderType, amount, amountMode, deliveryCycle }) => ({
      reporterName,
      sellerName,
      quantity,
      orderType,
      amount,
      amountMode,
      totalAmount: amountMode === "total" ? amount : amount * quantity,
      deliveryCycle,
    })),
    social,
    linkedMembers: links.length,
    syncWarning: syncWarning || null,
  };
  let lateFlowGate: Record<string, any> | null = null;
  const isConditionalLateFlow = Boolean(body.lateFollowup || body.reviewUpdate);
  if (isConditionalLateFlow && !body.force && !body.test) {
    const { data: gateData, error: gateError } = await supabase
      .from("feishu_reminder_deliveries")
      .select("status,summary,sent_at")
      .eq("reminder_date", date)
      .eq("reminder_type", "review_followup_check")
      .eq("chat_id", "system-check")
      .maybeSingle();
    if (gateError) {
      return json({ error: `读取 22:13 未填写巡检结果失败：${gateError.message}`, summary }, 500);
    }
    lateFlowGate = gateData;
  }
  const lateFlowGateOpen = !isConditionalLateFlow || Boolean(
    body.force || body.test || lateFlowGate?.status === "sent",
  );
  const card = buildCard({
    mode,
    isTest: body.test,
    isFollowup: Boolean(body.followup || body.lateFollowup),
    isLateFollowup: Boolean(body.lateFollowup),
    isReviewUpdate: Boolean(body.reviewUpdate),
    date,
    submitted: submittedEntries.length,
    participants: members.length,
    unsubmitted,
    links,
    blockers,
    orders,
    memberProgress,
    projectGroups,
    social,
  });
  if (body.dryRun) {
    return json({
      ok: true,
      dryRun: true,
      wouldSkip:
        !lateFlowGateOpen ||
        (mode === "fill" && Boolean(body.followup || body.lateFollowup) && unsubmitted.length === 0),
      lateFlowGate,
      summary,
      card,
    });
  }
  if (body.action === "validate") {
    return json({
      ok: true,
      validated: true,
      targetChatName: CHAT_NAME,
      targetChatId,
      linkedMembers: links.map((link) => ({
        memberId: link.member_id,
        feishuName: link.feishu_name,
      })),
      groupMemberNames,
      reviewWebhookConfigured: Boolean(REVIEW_WEBHOOK_URL),
      reviewWebhookSigned: Boolean(REVIEW_WEBHOOK_SECRET),
      summary,
      card,
    });
  }
  if (body.action === "activate") {
    if (!REVIEW_WEBHOOK_URL) {
      return json({
        error: "22:08 回看群 Webhook 尚未配置，未启用回看定时任务",
      }, 409);
    }
    const { error } = await supabase.rpc("configure_feishu_reminder_cron", {
      p_cron_secret: CRON_SECRET,
    });
    if (error) return json({ error: `启用飞书 Cron 失败：${error.message}` }, 500);
    return json({
      ok: true,
      activated: true,
      schedule: [
        "每天 21:00 Asia/Shanghai：群内填写提醒",
        "每天 21:55 Asia/Shanghai：仅艾特仍未提交的成员",
        "每天 22:08 Asia/Shanghai：自定义机器人发送到独立回看群",
        "每天 22:13 Asia/Shanghai：检查 22:08 回看并记录仍未填写成员",
        "每天 22:15 Asia/Shanghai：仅在 22:13 仍有人未填时再次艾特",
        "每天 22:29 Asia/Shanghai：仅在 22:13 仍有人未填时发送更新回看",
      ],
      targetChatName: CHAT_NAME,
      targetChatId,
      reviewWebhookConfigured: true,
      reviewWebhookSigned: Boolean(REVIEW_WEBHOOK_SECRET),
      linkedMembers: links.length,
    });
  }
  if (mode === "review" && !REVIEW_WEBHOOK_URL) {
    return json({
      error: "尚未配置 22:08 回看群 Webhook",
      summary,
    }, 503);
  }
  if (!lateFlowGateOpen) {
    const conditionalChatId = body.reviewUpdate ? "review-webhook" : targetChatId;
    const { error: skippedError } = await supabase.from("feishu_reminder_deliveries").upsert({
      reminder_date: date,
      reminder_type: reminderType,
      chat_id: conditionalChatId,
      message_id: null,
      status: "skipped",
      summary: { ...summary, skipReason: "no_unsubmitted_at_2213" },
      error_message: null,
      sent_at: new Date().toISOString(),
    }, { onConflict: "reminder_date,reminder_type,chat_id" });
    if (skippedError) {
      return json({ error: `保存条件任务跳过结果失败：${skippedError.message}`, summary }, 500);
    }
    return json({ ok: true, skipped: "no_unsubmitted_at_2213", summary, results: [] });
  }
  if (mode === "fill" && Boolean(body.followup || body.lateFollowup) && unsubmitted.length === 0) {
    const { error: skippedError } = await supabase.from("feishu_reminder_deliveries").upsert({
      reminder_date: date,
      reminder_type: reminderType,
      chat_id: targetChatId,
      message_id: null,
      status: "skipped",
      summary,
      error_message: null,
      sent_at: new Date().toISOString(),
    }, { onConflict: "reminder_date,reminder_type,chat_id" });
    if (skippedError) {
      return json({ error: `保存补填轮询结果失败：${skippedError.message}`, summary }, 500);
    }
    return json({ ok: true, skipped: "all_submitted", summary, results: [] });
  }
  const recipients = mode === "fill"
    ? [{ member_id: "group", feishu_open_id: targetChatId, feishu_name: CHAT_NAME }]
    : [{
        member_id: "review-group",
        feishu_open_id: "review-webhook",
        feishu_name: body.reviewUpdate ? "22:29 更新回看群" : "22:08 回看群",
      }];
  const token = mode === "fill" ? await getTenantToken() : "";
  const results: Array<Record<string, unknown>> = [];

  for (const recipient of recipients) {
    const recipientId = recipient.feishu_open_id;
    if (!body.force && !body.test) {
      const { data: existing } = await supabase
        .from("feishu_reminder_deliveries")
        .select("id,message_id")
        .eq("reminder_date", date)
        .eq("reminder_type", reminderType)
        .eq("chat_id", recipientId)
        .eq("status", "sent")
        .maybeSingle();
      if (existing) {
        results.push({
          memberId: recipient.member_id,
          feishuName: recipient.feishu_name,
          skipped: "already_sent",
          messageId: existing.message_id,
        });
        continue;
      }
    }

    try {
      let result: Record<string, any>;
      let reviewAttempts = 1;
      if (mode === "review") {
        const reviewResult = await sendReviewWebhookWithRetry(card);
        result = reviewResult.result;
        reviewAttempts = reviewResult.attempts;
      } else {
        const response = await fetch(`${FEISHU_API}/im/v1/messages?receive_id_type=chat_id`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json; charset=utf-8",
          },
          body: JSON.stringify({
            receive_id: recipientId,
            msg_type: "interactive",
            content: JSON.stringify(card),
          }),
        });
        result = await response.json();
        if (!response.ok || result.code !== 0) {
          throw new Error(result.msg || `HTTP ${response.status}`);
        }
      }
      if (!body.test) {
        await supabase.from("feishu_reminder_deliveries").upsert({
          reminder_date: date,
          reminder_type: reminderType,
          chat_id: recipientId,
          message_id: result.data?.message_id || null,
          status: "sent",
          summary,
          error_message: null,
          sent_at: new Date().toISOString(),
        }, { onConflict: "reminder_date,reminder_type,chat_id" });
      }
      results.push({
        memberId: recipient.member_id,
        feishuName: recipient.feishu_name,
        messageId: mode === "review" ? null : result.data?.message_id || null,
        status: "sent",
        test: Boolean(body.test),
        attempts: reviewAttempts,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!body.test) {
        await supabase.from("feishu_reminder_deliveries").upsert({
          reminder_date: date,
          reminder_type: reminderType,
          chat_id: recipientId,
          status: "failed",
          summary,
          error_message: message,
          sent_at: new Date().toISOString(),
        }, { onConflict: "reminder_date,reminder_type,chat_id" });
      }
      results.push({
        memberId: recipient.member_id,
        feishuName: recipient.feishu_name,
        status: "failed",
        error: message,
      });
    }
  }

  const failed = results.filter((result) => result.status === "failed");
  if (failed.length) {
    return json({ error: "部分飞书消息发送失败", summary, results }, 502);
  }
  return json({ ok: true, summary, results });
});
