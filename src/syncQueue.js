import {
  restoreEntity,
  saveDailyEntry,
  saveKnowledgeDoc,
  saveLongTermItem,
  saveSocialAccount,
  setEntityDeleted,
  updateBlockerState,
} from "./supabase";

const QUEUE_KEY = "genjintai-pending-sync-v1";
const listeners = new Set();
let running = false;

const readQueue = () => {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(QUEUE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const writeQueue = (queue) => {
  window.localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
};

const canonicalize = (value) => {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.keys(value)
      .filter((key) => key !== "revision")
      .sort()
      .map((key) => [key, canonicalize(value[key])])
  );
};

const cloudAlreadyHasPayload = (job, result) => {
  if (!result?.cloudPayload || !job?.payload) return false;
  if (!["save_daily_entry", "save_long_term_item", "save_social_account", "save_knowledge_doc"].includes(job.type)) {
    return false;
  }
  return JSON.stringify(canonicalize(result.cloudPayload)) ===
    JSON.stringify(canonicalize(job.payload));
};

const emit = (extra = {}) => {
  const queue = readQueue();
  const failed = queue.filter((job) => job.state === "failed").length;
  const conflicted = queue.filter((job) => job.state === "conflict").length;
  const state = {
    status: running ? "syncing" : conflicted ? "conflict" : failed ? "failed" : queue.length ? "pending" : "synced",
    pendingCount: queue.length,
    failedCount: failed,
    conflictCount: conflicted,
    ...extra,
  };
  listeners.forEach((listener) => listener(state));
  return state;
};

const execute = (job) => {
  const { type, payload, options } = job;
  if (type === "save_daily_entry") return saveDailyEntry(payload, options);
  if (type === "save_long_term_item") return saveLongTermItem(payload, options);
  if (type === "save_social_account") return saveSocialAccount(payload, options);
  if (type === "save_knowledge_doc") return saveKnowledgeDoc(payload, options);
  if (type === "update_blocker_state") return updateBlockerState(payload);
  if (type === "set_entity_deleted") return setEntityDeleted(payload);
  if (type === "restore_entity") return restoreEntity(payload);
  throw new Error(`未知同步动作：${type}`);
};

export const subscribeToSyncState = (listener) => {
  listeners.add(listener);
  listener(emit());
  return () => listeners.delete(listener);
};

export const getPendingOperations = () => readQueue();

export const overlayPendingOperations = (snapshot) => {
  const next = {
    ...snapshot,
    dailyEntries: [...(snapshot.dailyEntries || [])],
    longTermItems: [...(snapshot.longTermItems || [])],
    socialAccounts: [...(snapshot.socialAccounts || [])],
    knowledgeDocs: [...(snapshot.knowledgeDocs || [])],
  };
  readQueue().forEach((job) => {
    if (!job.payload || job.state === "conflict") return;
    if (job.type === "save_daily_entry") {
      next.dailyEntries = next.dailyEntries.filter(
        (entry) =>
          !(
            String(entry.memberId) === String(job.payload.memberId) &&
            entry.date === job.payload.date
          )
      );
      next.dailyEntries.push(job.payload);
    }
    if (job.type === "save_long_term_item") {
      next.longTermItems = next.longTermItems.filter((item) => item.id !== job.payload.id);
      next.longTermItems.push(job.payload);
    }
    if (job.type === "save_social_account") {
      next.socialAccounts = next.socialAccounts.filter((item) => item.id !== job.payload.id);
      next.socialAccounts.push(job.payload);
    }
    if (job.type === "save_knowledge_doc") {
      next.knowledgeDocs = next.knowledgeDocs.filter((item) => item.id !== job.payload.id);
      next.knowledgeDocs.push(job.payload);
    }
    if (job.type === "set_entity_deleted") {
      const { entityType, entityKey } = job.payload;
      if (entityType === "daily_entry") {
        const [memberId, date] = entityKey.split(":");
        next.dailyEntries = next.dailyEntries.filter(
          (item) => !(String(item.memberId) === memberId && item.date === date)
        );
      }
      if (entityType === "long_term_item") {
        next.longTermItems = next.longTermItems.filter((item) => item.id !== entityKey);
      }
      if (entityType === "social_account") {
        next.socialAccounts = next.socialAccounts.filter((item) => item.id !== entityKey);
      }
    }
  });
  return next;
};

export const enqueueOperation = async (type, payload, options = {}) => {
  const queue = readQueue();
  const dedupeKey =
    options.dedupeKey ||
    `${type}:${payload?.id || payload?.entityKey || `${payload?.memberId || ""}:${payload?.date || ""}`}`;
  const job = {
    id: crypto.randomUUID(),
    type,
    payload,
    options,
    dedupeKey,
    state: "pending",
    createdAt: new Date().toISOString(),
    retryCount: 0,
    lastError: "",
  };
  const next = queue.filter((item) => {
    if (item.dedupeKey === dedupeKey && item.state !== "conflict") return false;
    if (type !== "set_entity_deleted") return true;
    if (payload.entityType === "daily_entry") {
      const [memberId, entryDate] = String(payload.entityKey).split(":");
      if (
        item.type === "save_daily_entry" &&
        String(item.payload?.memberId) === memberId &&
        item.payload?.date === entryDate
      ) return false;
      if (
        item.type === "update_blocker_state" &&
        String(item.payload?.memberId) === memberId &&
        item.payload?.entryDate === entryDate
      ) return false;
    }
    if (
      payload.entityType === "long_term_item" &&
      item.type === "save_long_term_item" &&
      item.payload?.id === payload.entityKey
    ) return false;
    if (
      payload.entityType === "social_account" &&
      item.type === "save_social_account" &&
      item.payload?.id === payload.entityKey
    ) return false;
    return true;
  });
  next.push(job);
  writeQueue(next);
  emit();
  return flushSyncQueue();
};

export const flushSyncQueue = async () => {
  if (running || !navigator.onLine) return emit();
  running = true;
  emit();
  let lastResult = null;
  const attemptedJobIds = new Set();
  while (navigator.onLine) {
    const job = readQueue().find(
      (item) => item.state !== "conflict" && !attemptedJobIds.has(item.id)
    );
    if (!job) break;
    attemptedJobIds.add(job.id);
    try {
      const result = await execute(job);
      lastResult = result;
      let queue = readQueue();
      if (result?.status === "conflict" || result?.status === "target_conflict") {
        if (cloudAlreadyHasPayload(job, result)) {
          queue = queue.filter((item) => item.id !== job.id);
          lastResult = { status: "ok", payload: result.cloudPayload, alreadySynced: true };
        } else {
          queue = queue.map((item) =>
            item.id === job.id
              ? { ...item, state: "conflict", conflict: result, lastError: "云端版本已变化" }
              : item
          );
        }
      } else {
        queue = queue.filter((item) => item.id !== job.id);
      }
      writeQueue(queue);
    } catch (error) {
      const queue = readQueue().map((item) =>
        item.id === job.id
          ? {
              ...item,
              state: "failed",
              retryCount: item.retryCount + 1,
              lastError: error?.message || "同步失败",
            }
          : item
      );
      writeQueue(queue);
    }
  }
  running = false;
  return emit({ lastResult });
};

export const resolveConflict = async (jobId, resolution) => {
  let queue = readQueue();
  const job = queue.find((item) => item.id === jobId);
  if (!job) return emit();
  if (resolution === "cloud") {
    queue = queue.filter((item) => item.id !== jobId);
    writeQueue(queue);
    return emit({ loadedCloud: job.conflict?.cloudPayload });
  }
  queue = queue.map((item) => {
    if (item.id !== jobId) return item;
    const cloudRevision = job.conflict?.cloudRevision;
    if (item.type === "set_entity_deleted") {
      return {
        ...item,
        state: "pending",
        payload: { ...item.payload, expectedRevision: cloudRevision },
        lastError: "",
      };
    }
    return {
      ...item,
      state: "pending",
      options: { ...item.options, expectedRevision: cloudRevision, force: true },
      lastError: "",
    };
  });
  writeQueue(queue);
  return flushSyncQueue();
};

export const clearCompletedQueue = () => {
  writeQueue(readQueue().filter((item) => item.state === "conflict"));
  return emit();
};
