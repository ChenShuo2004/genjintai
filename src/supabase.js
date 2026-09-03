import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    })
  : null;

const sharedAccessEndpoint = supabaseUrl
  ? `${supabaseUrl.replace(/\/$/, "")}/functions/v1/shared-access`
  : "";

const requestSharedAccess = async (payload) => {
  if (!sharedAccessEndpoint) throw new Error("访问验证服务尚未配置");
  let response;
  try {
    response = await fetch(sharedAccessEndpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error("暂时无法连接验证服务，请检查网络后重试");
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error || "访问验证失败");
    error.status = response.status;
    throw error;
  }
  return result;
};

export const authenticateSharedAccess = (password) =>
  requestSharedAccess({ action: "login", password });

export const validateSharedAccess = (token) =>
  requestSharedAccess({ action: "validate", token });

const unwrap = ({ data, error }) => {
  if (error) throw error;
  return data;
};

const withMetadata = (row) => ({
  ...row.payload,
  revision: Number(row.revision || row.payload?.revision || 1),
  updatedByMemberId: row.updated_by_member_id || "",
  deletedAt: row.deleted_at || null,
  deletedByMemberId: row.deleted_by_member_id || "",
});

export const fetchCloudSnapshot = async ({ includeDeleted = true } = {}) => {
  if (!supabase) return null;

  const fields = "payload,revision,updated_by_member_id,deleted_at,deleted_by_member_id";
  const [dailyRows, longTermRows, accountRows, memberRows] = await Promise.all([
    supabase.from("daily_entries").select(fields).order("updated_at", { ascending: false }),
    supabase.from("long_term_items").select(fields).order("updated_at", { ascending: false }),
    supabase.from("social_accounts").select(fields).order("updated_at", { ascending: false }),
    supabase.from("members").select("*").eq("is_active", true).order("created_at"),
  ]);
  const notificationRows = await supabase
    .from("team_notifications")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);
  const notificationsUnavailable = notificationRows.error?.code === "42P01";
  if (notificationRows.error && !notificationsUnavailable) throw notificationRows.error;

  const keep = (row) => includeDeleted || !row.deleted_at;
  return {
    dailyEntries: unwrap(dailyRows).filter(keep).map(withMetadata),
    longTermItems: unwrap(longTermRows).filter(keep).map(withMetadata),
    socialAccounts: unwrap(accountRows).filter(keep).map(withMetadata),
    members: unwrap(memberRows),
    teamNotifications: notificationsUnavailable ? [] : notificationRows.data || [],
  };
};

const callRpc = async (name, parameters) => {
  if (!supabase) throw new Error("Supabase 尚未配置");
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 12_000);
  try {
    return unwrap(await supabase.rpc(name, parameters).abortSignal(controller.signal));
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error("同步请求超时，请检查网络后重试");
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
};

export const saveDailyEntry = (entry, options) =>
  callRpc("save_daily_entry", {
    p_payload: entry,
    p_expected_revision: Number(options?.expectedRevision || 0),
    p_actor_member_id: String(options?.actorMemberId),
    p_force: Boolean(options?.force),
    p_original_member_id: String(options?.originalMemberId || entry.memberId),
    p_original_entry_date: options?.originalEntryDate || entry.date,
  });

export const saveLongTermItem = (item, options) =>
  callRpc("save_long_term_item", {
    p_payload: item,
    p_expected_revision: Number(options?.expectedRevision || 0),
    p_actor_member_id: String(options?.actorMemberId),
    p_force: Boolean(options?.force),
    p_broadcast: Boolean(options?.broadcast),
  });

export const markTeamNotificationRead = ({ notificationId, memberId }) =>
  callRpc("mark_team_notification_read", {
    p_notification_id: notificationId,
    p_member_id: String(memberId),
  });

export const saveSocialAccount = (account, options) =>
  callRpc("save_social_account", {
    p_payload: account,
    p_expected_revision: Number(options?.expectedRevision || 0),
    p_actor_member_id: String(options?.actorMemberId),
    p_force: Boolean(options?.force),
  });

export const updateBlockerState = ({
  memberId,
  entryDate,
  status,
  actorMemberId,
  resolutionNote = "",
  markRead = false,
  expectedRevision,
}) =>
  callRpc("update_blocker_state", {
    p_member_id: String(memberId),
    p_entry_date: entryDate,
    p_status: status,
    p_actor_member_id: String(actorMemberId),
    p_resolution_note: resolutionNote,
    p_mark_read: markRead,
    p_expected_revision: Number(expectedRevision || 0),
  });

export const setEntityDeleted = ({ entityType, entityKey, actorMemberId, expectedRevision }) =>
  callRpc("set_entity_deleted", {
    p_entity_type: entityType,
    p_entity_key: entityKey,
    p_actor_member_id: String(actorMemberId),
    p_expected_revision: Number(expectedRevision || 0),
  });

export const restoreEntity = ({ entityType, entityKey, actorMemberId }) =>
  callRpc("restore_entity", {
    p_entity_type: entityType,
    p_entity_key: entityKey,
    p_actor_member_id: String(actorMemberId),
  });

export const getAuditHistory = ({ entityType, entityKey, viewerMemberId }) =>
  callRpc("get_audit_history", {
    p_entity_type: entityType,
    p_entity_key: entityKey,
    p_viewer_member_id: String(viewerMemberId),
  });

export const fetchDailyEntriesPage = async ({
  beforeDate,
  beforeUpdatedAt,
  memberId,
  limit = 50,
} = {}) => {
  if (!supabase) return [];
  let query = supabase
    .from("daily_entries")
    .select("payload,revision,updated_by_member_id,deleted_at,deleted_by_member_id")
    .is("deleted_at", null)
    .order("entry_date", { ascending: false })
    .order("updated_at", { ascending: false })
    .limit(limit);
  if (memberId) query = query.eq("member_id", String(memberId));
  if (beforeDate) query = query.lt("entry_date", beforeDate);
  if (beforeUpdatedAt && beforeDate) {
    query = query.or(
      `entry_date.lt.${beforeDate},and(entry_date.eq.${beforeDate},updated_at.lt.${beforeUpdatedAt})`
    );
  }
  return unwrap(await query).map(withMetadata);
};

export const fetchWebsiteMetrics = async ({ days = 30 } = {}) => {
  if (!supabase) return [];
  const from = new Date();
  from.setDate(from.getDate() - Math.max(1, days - 1));
  const fromKey = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, "0")}-${String(from.getDate()).padStart(2, "0")}`;
  const rows = await supabase
    .from("website_metrics")
    .select("metric_date,pv,uv,ip_count,session_count,bounce_rate,avg_duration_seconds,registration_count,conversion_count,synced_at,raw_payload")
    .gte("metric_date", fromKey)
    .order("metric_date", { ascending: true });
  return unwrap(rows).map((row) => ({
    date: row.metric_date,
    pv: Number(row.pv || 0),
    uv: Number(row.uv || 0),
    ipCount: Number(row.ip_count || 0),
    sessionCount: Number(row.session_count || 0),
    bounceRate: Number(row.bounce_rate || 0),
    avgDurationSeconds: Number(row.avg_duration_seconds || 0),
    registrationCount: Number(row.registration_count || 0),
    conversionCount: Number(row.conversion_count || 0),
    syncedAt: row.synced_at,
    rawPayload: row.raw_payload || {},
  }));
};

export const subscribeToWebsiteMetrics = (onChange, onStatus) => {
  if (!supabase) return () => {};
  const channel = supabase
    .channel("genjintai-website-metrics")
    .on("postgres_changes", { event: "*", schema: "public", table: "website_metrics" }, onChange)
    .subscribe((status, error) => onStatus?.(status, error));
  return () => supabase.removeChannel(channel);
};

export const subscribeToCloudChanges = (onChange, onStatus) => {
  if (!supabase) return () => {};
  const channel = supabase
    .channel("genjintai-shared-data-v4")
    .on("postgres_changes", { event: "*", schema: "public", table: "daily_entries" }, onChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "long_term_items" }, onChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "social_accounts" }, onChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "team_notifications" }, onChange)
    .subscribe((status, error) => {
      onStatus?.(status, error);
    });
  return () => supabase.removeChannel(channel);
};
