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
  const [dailyRows, longTermRows, accountRows, memberRows] = await Promise.all([
    supabase.from("daily_entries").select(fields).order("updated_at", { ascending: false }),
    supabase.from("long_term_items").select(fields).order("updated_at", { ascending: false }),
    supabase.from("social_accounts").select(fields).order("updated_at", { ascending: false }),
    supabase.from("members").select("*").eq("is_active", true).order("created_at"),
  ]);

  const keep = (row) => includeDeleted || !row.deleted_at;
  return {
    dailyEntries: unwrap(dailyRows).filter(keep).map(withMetadata),
    longTermItems: unwrap(longTermRows).filter(keep).map(withMetadata),
    socialAccounts: unwrap(accountRows).filter(keep).map(withMetadata),
    members: unwrap(memberRows),
  };
};

const callRpc = async (name, parameters) => {
  if (!supabase) throw new Error("Supabase 尚未配置");
  const result = unwrap(await supabase.rpc(name, parameters));
  return result;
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

export const subscribeToCloudChanges = (onChange) => {
  if (!supabase) return () => {};
  const channel = supabase
    .channel("genjintai-shared-data-v3")
    .on("postgres_changes", { event: "*", schema: "public", table: "daily_entries" }, onChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "long_term_items" }, onChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "social_accounts" }, onChange)
    .subscribe();
  return () => supabase.removeChannel(channel);
};

// These aliases keep an old tab functional during the migration window.
export const upsertDailyEntry = async (entry, options = {}) =>
  saveDailyEntry(entry, {
    expectedRevision: entry.revision || 0,
    actorMemberId: options.actorMemberId || entry.memberId,
  });
export const upsertLongTermItem = async (item, options = {}) =>
  saveLongTermItem(item, {
    expectedRevision: item.revision || 0,
    actorMemberId: options.actorMemberId || item.ownerId || "observer-thinking",
  });
export const upsertSocialAccount = async (account, options = {}) =>
  saveSocialAccount(account, {
    expectedRevision: account.revision || 0,
    actorMemberId: options.actorMemberId || account.ownerId || "observer-thinking",
  });
export const deleteLongTermItem = async (itemId, options = {}) =>
  setEntityDeleted({
    entityType: "long_term_item",
    entityKey: String(itemId),
    actorMemberId: options.actorMemberId || "observer-thinking",
    expectedRevision: options.expectedRevision || 0,
  });
export const deleteSocialAccount = async (accountId, options = {}) =>
  setEntityDeleted({
    entityType: "social_account",
    entityKey: String(accountId),
    actorMemberId: options.actorMemberId || "observer-thinking",
    expectedRevision: options.expectedRevision || 0,
  });
