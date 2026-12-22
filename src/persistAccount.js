import { isSupabaseConfigured } from "./supabase";
import { enqueueOperation } from "./syncQueue";

export const persistSocialAccount = async (setAccounts, currentMember, nextAccount, expectedRevision = 0) => {
  setAccounts((current) => {
    const exists = current.some((item) => item.id === nextAccount.id);
    if (exists) {
      return current.map((item) => (item.id === nextAccount.id ? nextAccount : item));
    }
    return [nextAccount, ...current];
  });
  if (isSupabaseConfigured) {
    await enqueueOperation("save_social_account", nextAccount, {
      expectedRevision: Number(expectedRevision || 0),
      actorMemberId: currentMember.id,
      dedupeKey: `social-account:${nextAccount.id}`,
    });
  }
};
