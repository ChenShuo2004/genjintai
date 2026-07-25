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

export const fetchCloudSnapshot = async () => {
  if (!supabase) return null;

  const [dailyRows, longTermRows, accountRows] = await Promise.all([
    supabase.from("daily_entries").select("payload").order("updated_at", { ascending: false }),
    supabase.from("long_term_items").select("payload").order("updated_at", { ascending: false }),
    supabase.from("social_accounts").select("payload").order("updated_at", { ascending: false }),
  ]);

  return {
    dailyEntries: unwrap(dailyRows).map((row) => row.payload),
    longTermItems: unwrap(longTermRows).map((row) => row.payload),
    socialAccounts: unwrap(accountRows).map((row) => row.payload),
  };
};

export const upsertDailyEntry = async (entry) => {
  if (!supabase) return;
  unwrap(await supabase.from("daily_entries").upsert(
    {
      member_id: String(entry.memberId),
      entry_date: entry.date,
      payload: entry,
      submission_status: entry.submissionStatus,
      updated_at: entry.updatedAt || new Date().toISOString(),
    },
    { onConflict: "member_id,entry_date" }
  ));
};

export const upsertLongTermItem = async (item) => {
  if (!supabase) return;
  unwrap(await supabase.from("long_term_items").upsert({
    id: String(item.id),
    payload: item,
    updated_at: item.updatedAt || new Date().toISOString(),
  }));
};

export const deleteLongTermItem = async (itemId) => {
  if (!supabase) return;
  unwrap(await supabase.from("long_term_items").delete().eq("id", String(itemId)));
};

export const upsertSocialAccount = async (account) => {
  if (!supabase) return;
  unwrap(await supabase.from("social_accounts").upsert({
    id: String(account.id),
    payload: account,
    updated_at: account.updatedAt || new Date().toISOString(),
  }));
};

export const deleteSocialAccount = async (accountId) => {
  if (!supabase) return;
  unwrap(await supabase.from("social_accounts").delete().eq("id", String(accountId)));
};

export const subscribeToCloudChanges = (onChange) => {
  if (!supabase) return () => {};

  const channel = supabase
    .channel("genjintai-shared-data")
    .on("postgres_changes", { event: "*", schema: "public", table: "daily_entries" }, onChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "long_term_items" }, onChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "social_accounts" }, onChange)
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
};
