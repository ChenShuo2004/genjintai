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
  const fetchDailyRows = async () => {
    const rows = [];
    for (let offset = 0; ; offset += 1000) {
      const page = unwrap(await supabase.from("daily_entries").select(fields)
        .order("updated_at", { ascending: false })
        .order("entry_date", { ascending: false })
        .order("member_id", { ascending: true })
        .range(offset, offset + 999));
      rows.push(...page);
      if (page.length < 1000) return rows;
    }
  };
  const [dailyRows, longTermRows, accountRows, memberRows, notificationRows, knowledgeRows] = await Promise.all([
    fetchDailyRows(),
    supabase.from("long_term_items").select(fields).order("updated_at", { ascending: false }),
    supabase.from("social_accounts").select(fields).order("updated_at", { ascending: false }),
    supabase.from("members").select("*").eq("is_active", true).order("created_at"),
    supabase.from("team_notifications").select("*").order("created_at", { ascending: false }).limit(200),
    supabase.from("knowledge_docs").select(fields).order("updated_at", { ascending: false }),
  ]);
  const notificationsUnavailable = notificationRows.error?.code === "42P01";
  if (notificationRows.error && !notificationsUnavailable) throw notificationRows.error;
  const knowledgeUnavailable = Boolean(knowledgeRows.error);

  // Older knowledge RPCs store soft deletes only in the document payload.
  const knowledge = (knowledgeRows.data || []).map(row => ({
    ...withMetadata(row),
    deletedAt: row.deleted_at || row.payload?.deletedAt || null,
    deletedByMemberId: row.deleted_by_member_id || row.payload?.deletedByMemberId || "",
  }));
  const keep = (row) => includeDeleted || !row.deleted_at;
  return {
    dailyEntries: dailyRows.filter(keep).map(withMetadata),
    longTermItems: unwrap(longTermRows).filter(keep).map(withMetadata),
    socialAccounts: unwrap(accountRows).filter(keep).map(withMetadata),
    knowledgeReady: !knowledgeUnavailable,
    knowledgeDocs: knowledgeUnavailable ? [] : knowledge.filter(doc => includeDeleted || !doc.deletedAt),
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

export const saveKnowledgeDoc = (doc, options) =>
  callRpc("save_knowledge_doc", {
    p_payload: doc,
    p_expected_revision: Number(options?.expectedRevision || 0),
    p_actor_member_id: String(options?.actorMemberId),
    p_force: Boolean(options?.force),
  });

export const triggerSocialMetricsSync = async ({ dryRun = true, accountId = null } = {}) => {
  if (!supabase) {
    return {
      ok: true,
      mode: "local_preview",
      provider: "monid",
      configured: false,
      schedule: "every_7_days",
      message: "本地预览模式：同步接口契约已就绪，接入 Supabase + MONID_API_KEY 后即可开启每 7 天自动同步。",
    };
  }
  const { data, error } = await supabase.functions.invoke("social-metrics-sync", {
    body: { dryRun, accountId },
  });
  if (error) {
    return {
      ok: false,
      mode: "not_deployed",
      provider: "monid",
      configured: false,
      message: `同步函数尚未部署到云端或暂不可达（${error.message || "FunctionsFetchError"}），当前可继续使用人工/日报双轨数据。`,
    };
  }
  return data;
};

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

export const subscribeToCloudChanges = (onChange, onStatus) => {
  if (!supabase) return () => {};
  const channel = supabase
    .channel("genjintai-shared-data-v5")
    .on("postgres_changes", { event: "*", schema: "public", table: "daily_entries" }, onChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "long_term_items" }, onChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "social_accounts" }, onChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "knowledge_docs" }, onChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "team_notifications" }, onChange)
    .subscribe((status, error) => {
      onStatus?.(status, error);
    });
  return () => supabase.removeChannel(channel);
};
