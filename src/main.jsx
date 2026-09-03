import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import teamLogo from "./assets/team-logo.png";
import { deriveBlockerLifecycle } from "./blocker-state.js";
import {
  AlertCircle,
  ArrowRight,
  Bell,
  BarChart3,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cloud,
  CloudOff,
  Clock3,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  History,
  LayoutDashboard,
  Link2,
  LoaderCircle,
  LockKeyhole,
  Menu,
  PenLine,
  Plus,
  Search,
  Send,
  Settings,
  ShieldCheck,
  RotateCcw,
  Target,
  Trash2,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  authenticateSharedAccess,
  fetchCloudSnapshot,
  fetchWebsiteMetrics,
  getAuditHistory,
  isSupabaseConfigured,
  markTeamNotificationRead,
  restoreEntity,
  subscribeToCloudChanges,
  subscribeToWebsiteMetrics,
  updateBlockerState,
  validateSharedAccess,
} from "./supabase";
import {
  enqueueOperation,
  flushSyncQueue,
  getPendingOperations,
  overlayPendingOperations,
  resolveConflict,
  subscribeToSyncState,
} from "./syncQueue";
import "./styles.css";

const members = [
  { id: 1, name: "火华", initials: "火", color: "#d36c47" },
  { id: 2, name: "麦橙", initials: "麦", color: "#627c69" },
  { id: 3, name: "佳昌", initials: "佳", color: "#6b7f9f" },
  { id: 4, name: "大昌", initials: "大", color: "#a26e55" },
  { id: 5, name: "小昌", initials: "小", color: "#7a6e91" },
  { id: 6, name: "阿宝", initials: "宝", color: "#ad8450" },
  { id: 7, name: "陈硕", initials: "陈", color: "#69858a" },
  { id: 8, name: "清源", initials: "清", color: "#989b97" },
];

const observerMember = {
  id: "observer-thinking",
  name: "思考中",
  initials: "思",
  color: "#3f5547",
  isObserver: true,
};

const loginProfiles = [...members, observerMember];
const MEMBER_STORAGE_KEY = "genjintai-current-member";
const ACCESS_SESSION_STORAGE_KEY = "genjintai-access-session";
const requestedPageForMember = (member) => {
  const requestedPage = new URLSearchParams(window.location.search).get("page");
  if (requestedPage === "entry" && !member?.isObserver) return "entry";
  if (requestedPage === "dashboard") return "dashboard";
  return member?.isObserver ? "dashboard" : null;
};
const AUDIT_DATA_MARKER = "系统验收临时";
const isAuditData = (value) => {
  try {
    return JSON.stringify(value).includes(AUDIT_DATA_MARKER);
  } catch {
    return false;
  }
};

const formatDateKey = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const URL_PATTERN = /((?:https?:\/\/|www\.)[^\s<>"']+)/gi;
const URL_TRAILING_PUNCTUATION = /[.,!?，。！？；;：:）)\]】}]+$/;

function LinkifiedText({ children }) {
  const content = String(children || "");
  if (!content) return null;

  return content.split(URL_PATTERN).map((part, index) => {
    if (!/^(?:https?:\/\/|www\.)/i.test(part)) {
      return <React.Fragment key={`${index}:${part}`}>{part}</React.Fragment>;
    }

    const trailing = part.match(URL_TRAILING_PUNCTUATION)?.[0] || "";
    const url = trailing ? part.slice(0, -trailing.length) : part;
    const href = /^www\./i.test(url) ? `https://${url}` : url;

    return (
      <React.Fragment key={`${index}:${part}`}>
        <a
          className="inline-record-link"
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`打开链接：${url}`}
        >
          <span>{url}</span>
          <ExternalLink size={13} aria-hidden="true" />
        </a>
        {trailing}
      </React.Fragment>
    );
  });
}

const calendarDaysBetween = (startDateKey, endDateKey) => {
  const start = new Date(`${startDateKey}T12:00:00`);
  const end = new Date(`${endDateKey}T12:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
  return Math.floor((end.getTime() - start.getTime()) / 86400000);
};

const defaultDashboardDateForMember = (member) => {
  const date = new Date();
  if (member?.isObserver) date.setDate(date.getDate() - 1);
  return formatDateKey(date);
};

const formatTime = (date) =>
  date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });

const formatDisplayDate = (date) => {
  const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 · ${weekdays[date.getDay()]}`;
};

const dailyEntryKey = (memberId, dateKey) => `daily-entry:${memberId}:${dateKey}`;
const temporaryEntryKey = (memberId, dateKey) =>
  `daily-entry-form-draft:${memberId}:${dateKey}`;

const downloadTextFile = (content, type, filename) => {
  const blobUrl = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1200);
};

const readDailyEntry = (memberId, dateKey) => {
  try {
    const stored = window.localStorage.getItem(dailyEntryKey(memberId, dateKey));
    const entry = stored ? JSON.parse(stored) : null;
    return entry && !isAuditData(entry) ? entry : null;
  } catch {
    return null;
  }
};

const readTemporaryEntry = (memberId, dateKey) => {
  try {
    const stored = window.localStorage.getItem(temporaryEntryKey(memberId, dateKey));
    const entry = stored ? JSON.parse(stored) : null;
    return entry && !isAuditData(entry) ? entry : null;
  } catch {
    return null;
  }
};

const readAllDailyEntries = () => {
  const entries = [];
  const pendingDailyStates = new Map(
    getPendingOperations()
      .filter((job) => job.type === "save_daily_entry" && job.payload)
      .map((job) => [
        `${job.payload.memberId}:${job.payload.date}`,
        job.state || "pending",
      ])
  );
  try {
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (!key?.startsWith("daily-entry:")) continue;
      const value = window.localStorage.getItem(key);
      if (!value) continue;
      const entry = JSON.parse(value);
      if (entry?.memberId && entry?.date && !isAuditData(entry)) {
        entries.push({
          ...entry,
          localSyncState: pendingDailyStates.get(`${entry.memberId}:${entry.date}`) || "",
        });
      }
    }
  } catch {
    return [];
  }
  return entries.sort((first, second) => {
    const dateComparison = String(second.date).localeCompare(String(first.date));
    if (dateComparison !== 0) return dateComparison;
    return String(second.updatedAt || "").localeCompare(String(first.updatedAt || ""));
  });
};

const isEntryConfirmed = (entry) =>
  entry?.submissionStatus === "submitted" && !entry?.localSyncState;

const entryStatusLabel = (entry) => {
  if (entry?.localSyncState === "failed") return "同步失败";
  if (entry?.localSyncState === "conflict") return "版本冲突";
  if (entry?.localSyncState) return "待同步";
  if (entry?.submissionStatus === "submitted") return "已提交";
  return entry ? "草稿" : "未填写";
};

const formatShortDate = (dateKey) => {
  const [, month, day] = String(dateKey).split("-");
  return month && day ? `${month}月${day}日` : dateKey;
};

const socialData = [
  { key: "x", name: "X / Twitter", short: "𝕏", color: "#252825" },
  { key: "red", name: "小红书", short: "RED", color: "#d4564f" },
  { key: "douyin", name: "抖音", short: "抖", color: "#536f73" },
];

const SOCIAL_ACCOUNT_STORAGE_KEY = "genjintai-social-accounts";
const LONG_TERM_STORAGE_KEY = "genjintai-long-term-items";
const socialAccountPlatforms = ["X / Twitter", "小红书", "抖音", "视频号", "B站", "公众号"];
const longTermVersionStatuses = ["未标注", "待开发", "开发中", "已上线", "暂停维护"];
const longTermAreas = [
  { id: "ai-tools", name: "AI 工具", mark: "AI", description: "产品、实验与可用工具" },
  { id: "reading-room", name: "阅览室", mark: "阅", description: "内容更新、框架与体验" },
  { id: "knowledge-map", name: "知识地图", mark: "图", description: "主题知识与案例结构" },
  { id: "daily-work", name: "日常工作事宜", mark: "日", description: "运营、协作与日常事务" },
];
const DEMO_SOCIAL_ACCOUNT_IDS = new Set(["account-x-1", "account-red-1", "account-douyin-1"]);
const socialMetricFields = [
  { key: "posts", label: "发布内容", unit: "条" },
  { key: "exposure", label: "曝光量 / 播放量", unit: "次" },
  { key: "likes", label: "点赞", unit: "次" },
  { key: "comments", label: "评论", unit: "条" },
  { key: "saves", label: "收藏", unit: "次" },
  { key: "newFollowers", label: "新增粉丝", unit: "人" },
];

const readSocialAccounts = () => {
  try {
    const stored = window.localStorage.getItem(SOCIAL_ACCOUNT_STORAGE_KEY);
    if (!stored) return [];
    return JSON.parse(stored).filter(
      (account) => !DEMO_SOCIAL_ACCOUNT_IDS.has(account.id) && !isAuditData(account)
    );
  } catch {
    return [];
  }
};

const readLongTermItems = () => {
  try {
    const stored = window.localStorage.getItem(LONG_TERM_STORAGE_KEY);
    if (!stored) return [];
    const items = JSON.parse(stored);
    return Array.isArray(items)
      ? items.filter((item) => !isAuditData(item)).map((item) => ({
          ...item,
          areaId: longTermAreas.some((area) => area.id === item.areaId)
            ? item.areaId
            : longTermAreas[0].id,
        }))
      : [];
  } catch {
    return [];
  }
};

const getEntryProjectUpdates = (entry) =>
  Array.isArray(entry?.projectUpdates)
    ? entry.projectUpdates.filter((update) => update?.content?.trim())
    : [];

const createBlankWorkItem = () => ({
  id: `work-item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  type: "custom",
  content: "",
});

const normalizeEntryWorkItems = (entry) => {
  if (Array.isArray(entry?.workItems) && entry.workItems.length) {
    return entry.workItems.map((item) => ({
      id: item.id || `work-item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type: item.type === "longTerm" ? "longTerm" : "custom",
      longTermItemId: item.longTermItemId || "",
      content: item.content || "",
    }));
  }

  const projectItems = (entry?.projectUpdates || []).map((update) => ({
    id: update.id || `work-item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type: "longTerm",
    longTermItemId: update.longTermItemId,
    content: update.content || "",
  }));
  const customItems = (entry?.deliveries || [])
    .filter((delivery) => delivery?.trim())
    .filter((delivery) => !projectItems.some((item) => item.content.trim() === delivery.trim()))
    .map((delivery) => ({
      id: `work-item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type: "custom",
      content: delivery,
    }));

  return [...projectItems, ...customItems];
};

const getEntryDeliveryContents = (entry) => {
  if (Array.isArray(entry?.workItems)) {
    return entry.workItems.map((item) => item?.content?.trim()).filter(Boolean);
  }
  return (entry?.deliveries || []).filter((delivery) => delivery?.trim());
};

const buildTodayProjectGroups = (entries, longTermItems, dashboardMembers) => {
  const groups = new Map();

  entries.forEach((entry) => {
    const member = dashboardMembers.find(
      (record) => String(record.id) === String(entry.memberId)
    );

    getEntryProjectUpdates(entry).forEach((update) => {
      const item = longTermItems.find(
        (record) => String(record.id) === String(update.longTermItemId)
      );
      const groupKey = item?.id || update.longTermItemId;
      if (!groupKey) return;

      if (!groups.has(groupKey)) {
        groups.set(groupKey, {
          id: groupKey,
          title: item?.title || "已移除的长期事项",
          areaId: item?.areaId || longTermAreas[0].id,
          updates: [],
        });
      }

      groups.get(groupKey).updates.push({
        id: update.id || `${entry.memberId}-${groupKey}`,
        content: update.content.trim(),
        member,
      });
    });
  });

  return Array.from(groups.values()).sort((a, b) => {
    const areaIndexA = longTermAreas.findIndex((area) => area.id === a.areaId);
    const areaIndexB = longTermAreas.findIndex((area) => area.id === b.areaId);
    return areaIndexA - areaIndexB || a.title.localeCompare(b.title, "zh-CN");
  });
};

const numberValue = (value) => Number(value || 0);

const formatEntryTime = (timestamp) => {
  if (!timestamp) return "—";
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? "—" : formatTime(date);
};

const planKey = (plan) => `${plan.sourceDate}:${plan.content}`;

const applyPreviousPlanChecks = (plans, entry) => {
  const next = new Map(plans.map((plan) => [planKey(plan), plan]));
  const checks = Array.isArray(entry?.previousPlanChecks)
    ? entry.previousPlanChecks
    : [];
  checks.forEach((check) => {
    if (!check?.sourceDate || !String(check?.content || "").trim()) return;
    const normalized = {
      sourceDate: check.sourceDate,
      content: String(check.content).trim(),
    };
    const key = planKey(normalized);
    if (check.status === "done") next.delete(key);
    if (check.status === "pending" && !next.has(key)) next.set(key, normalized);
  });
  if (!checks.length && entry?.previousPlanAdvanced) {
    const latestKey = [...next.keys()].at(-1);
    if (latestKey) next.delete(latestKey);
  }
  return [...next.values()];
};

const buildPendingPlansBeforeDate = (entries, memberId, beforeDate) => {
  let pending = [];
  entries
    .filter(
      (entry) =>
        String(entry.memberId) === String(memberId) &&
        entry.date < beforeDate &&
        !entry.deletedAt
    )
    .sort((left, right) => left.date.localeCompare(right.date))
    .forEach((entry) => {
      pending = applyPreviousPlanChecks(pending, entry);
      const content = String(entry.tomorrowPlan || "").trim();
      if (content) {
        const plan = { sourceDate: entry.date, content };
        const key = planKey(plan);
        if (!pending.some((item) => planKey(item) === key)) pending.push(plan);
      }
    });
  return pending;
};

const buildOutstandingPlansAtDate = (entries, memberId, date) => {
  const pending = buildPendingPlansBeforeDate(entries, memberId, date);
  const entry = entries.find(
    (record) =>
      String(record.memberId) === String(memberId) &&
      record.date === date &&
      !record.deletedAt
  );
  return applyPreviousPlanChecks(pending, entry);
};

const buildDashboardMembers = (entries) => {
  const longTermItems = readLongTermItems();
  return members.map((member) => {
    const entry = entries.find((record) => String(record.memberId) === String(member.id));
    if (!entry) {
      return {
        ...member,
        work: "今天还没有提交进度",
        result: "—",
        tomorrow: "—",
        status: "未填写",
        time: "—",
        blocker: undefined,
        projectNames: [],
      };
    }
    const localStatus = entryStatusLabel(entry);
    const isPendingSync = Boolean(entry.localSyncState);
    const isSubmitted = isEntryConfirmed(entry);
    const localRecordName = entry.submissionStatus === "submitted" ? "提交" : "草稿";
    const helper = members.find((item) => String(item.id) === String(entry.blockerAssigneeId));
    const deliveryContents = getEntryDeliveryContents(entry);
    const projectNames = getEntryProjectUpdates(entry)
      .map((update) => longTermItems.find((item) => item.id === update.longTermItemId)?.title)
      .filter(Boolean);
    return {
      ...member,
      work: isPendingSync
        ? localStatus === "同步失败"
          ? `${localRecordName}已保存在本机，但同步失败；请点击顶部状态重新同步`
          : localStatus === "版本冲突"
            ? `${localRecordName}已保存在本机，但云端版本有变化；请先处理版本冲突`
            : `${localRecordName}已保存在本机，正在等待同步到团队`
        : isSubmitted
          ? deliveryContents.join("；") || "今天没有填写推进"
          : "草稿已保存，尚未提交今日进度",
      result: isSubmitted ? entry.discovery || "—" : "—",
      tomorrow: isSubmitted ? entry.tomorrowPlan || "—" : "—",
      status: isPendingSync ? localStatus : isSubmitted ? "已提交" : "草稿",
      time: formatEntryTime(entry.updatedAt),
      blocker:
        isSubmitted && entry.blockerType !== "none" && entry.blockerStatus !== "resolved"
          ? entry.blockerDescription
          : undefined,
      help:
        entry.blockerType === "team" ? "需要团队协助" : "自己处理中",
      owner: helper?.name || member.name,
      helper,
      entry,
      projectNames,
    };
  });
};

const buildSocialSummary = (entries) => {
  const accounts = readSocialAccounts();
  return socialData.map((platform) => {
    let posts = 0;
    let exposure = 0;
    let engagement = 0;
    let followers = 0;
    const owners = new Set();
    const accountIds = new Set();
    const contributions = [];

    entries.forEach((entry) => {
      Object.entries(entry.socialMetrics || {}).forEach(([accountId, metric]) => {
        const account = accounts.find((item) => item.id === accountId);
        if (!metric?.enabled || account?.platform !== platform.name) return;
        posts += numberValue(metric.posts);
        exposure += numberValue(metric.exposure);
        engagement += numberValue(metric.likes) + numberValue(metric.comments) + numberValue(metric.saves);
        followers += numberValue(metric.newFollowers);
        accountIds.add(accountId);
        const owner = members.find((member) => String(member.id) === String(entry.memberId));
        if (owner) owners.add(owner.initials);
        contributions.push({
          accountId,
          accountName: account?.name || "已删除账户",
          memberId: entry.memberId,
          memberName: owner?.name || entry.memberName || "未知成员",
          posts: numberValue(metric.posts),
          exposure: numberValue(metric.exposure),
          interaction: numberValue(metric.likes) + numberValue(metric.comments) + numberValue(metric.saves),
          followers: numberValue(metric.newFollowers),
        });
      });
    });

    return {
      ...platform,
      posts,
      exposure: exposure.toLocaleString("zh-CN"),
      exposureValue: exposure,
      engagement: engagement.toLocaleString("zh-CN"),
      followers,
      owners: [...owners],
      accountCount: accountIds.size,
      contributions,
    };
  });
};

const socialTrendMetrics = [
  { key: "exposure", label: "曝光 / 播放" },
  { key: "engagement", label: "互动" },
  { key: "followers", label: "新增粉丝" },
  { key: "posts", label: "发布内容" },
];

const getRecentDateKeys = (endDateKey, count = 7) => {
  const endDate = new Date(`${endDateKey}T12:00:00`);
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(endDate);
    date.setDate(endDate.getDate() - (count - index - 1));
    return formatDateKey(date);
  });
};

const buildSocialTrendData = ({ entries, accounts, platformName, endDate }) => {
  const dateKeys = getRecentDateKeys(endDate);
  const dateIndex = new Map(dateKeys.map((date, index) => [date, index]));
  const platformAccounts = accounts.filter((account) => account.platform === platformName);
  const platformAccountIds = new Set(platformAccounts.map((account) => String(account.id)));
  const memberSeries = new Map();

  entries
    .filter(
      (entry) =>
        isEntryConfirmed(entry) &&
        dateIndex.has(entry.date)
    )
    .forEach((entry) => {
      Object.entries(entry.socialMetrics || {}).forEach(([accountId, metric]) => {
        if (!metric?.enabled || !platformAccountIds.has(String(accountId))) return;
        const member = members.find((item) => String(item.id) === String(entry.memberId));
        if (!member) return;
        if (!memberSeries.has(member.id)) {
          memberSeries.set(member.id, {
            member,
            accountIds: new Set(),
            exposure: Array(dateKeys.length).fill(0),
            engagement: Array(dateKeys.length).fill(0),
            followers: Array(dateKeys.length).fill(0),
            posts: Array(dateKeys.length).fill(0),
          });
        }
        const series = memberSeries.get(member.id);
        const index = dateIndex.get(entry.date);
        series.accountIds.add(String(accountId));
        series.exposure[index] += numberValue(metric.exposure);
        series.engagement[index] +=
          numberValue(metric.likes) +
          numberValue(metric.comments) +
          numberValue(metric.saves);
        series.followers[index] += numberValue(metric.newFollowers);
        series.posts[index] += numberValue(metric.posts);
      });
    });

  return {
    dateKeys,
    series: [...memberSeries.values()].map((record) => ({
      ...record,
      accountCount: record.accountIds.size,
      totals: {
        exposure: record.exposure.reduce((sum, value) => sum + value, 0),
        engagement: record.engagement.reduce((sum, value) => sum + value, 0),
        followers: record.followers.reduce((sum, value) => sum + value, 0),
        posts: record.posts.reduce((sum, value) => sum + value, 0),
      },
    })),
  };
};

const statusClass = {
  进行中: "blue",
  开发中: "blue",
  待开发: "amber",
  已上线: "green",
  暂停维护: "gray",
  未标注: "muted",
  已完成: "green",
  已提交: "green",
  待同步: "amber",
  同步失败: "amber",
  版本冲突: "amber",
  等待反馈: "amber",
  暂停: "gray",
  草稿: "gray",
  未填写: "muted",
};

function Avatar({ member, small = false }) {
  return (
    <span
      className={`avatar ${small ? "avatar-small" : ""}`}
      style={{ background: member.color || "#64756a" }}
      aria-label={member.name}
    >
      {member.initials || member.name.slice(0, 1)}
    </span>
  );
}

function Sidebar({ page, setPage, mobileOpen, setMobileOpen, currentMember, onSwitchMember, submittedCount }) {
  const nav = [
    { id: "dashboard", label: "今日总览", icon: LayoutDashboard },
    { id: "entry", label: "填写进度", icon: PenLine },
    { id: "longTerm", label: "长期事项", icon: Target },
    { id: "socialAccounts", label: "自媒体账户", icon: Link2 },
    { id: "websiteAnalytics", label: "网站数据", icon: BarChart3 },
    { id: "history", label: "历史记录", icon: History },
    { id: "recycle", label: "回收站", icon: Trash2 },
  ].filter((item) => !(currentMember.isObserver && item.id === "entry"));
  return (
    <>
      {mobileOpen && <button className="mobile-scrim" onClick={() => setMobileOpen(false)} aria-label="关闭导航" />}
      <aside className={`sidebar ${mobileOpen ? "open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">
            <img className="brand-logo-image" src={teamLogo} alt="" />
          </div>
          <div>
            <strong>跟进台</strong>
            <span>看见每天真实的变化</span>
          </div>
          <button className="close-mobile" onClick={() => setMobileOpen(false)}><X size={18} /></button>
        </div>

        <div className="side-label">每日进度</div>
        <nav className="nav-list">
          {nav.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                className={page === item.id ? "active" : ""}
                onClick={() => {
                  setPage(item.id);
                  setMobileOpen(false);
                }}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="side-note">
          <span className="pulse" />
          <div>
            <strong>今日 {submittedCount} 人已提交</strong>
            <span>{submittedCount === members.length ? "今日已全部提交" : `还差 ${members.length - submittedCount} 位成员`}</span>
          </div>
        </div>

        <div className="user-card">
          <Avatar member={currentMember} small />
          <div>
            <strong>{currentMember.name}</strong>
            {currentMember.isObserver && <span>查看数据</span>}
            <button onClick={onSwitchMember}>切换成员</button>
          </div>
        </div>
      </aside>
    </>
  );
}

function MobileNavigation({ page, setPage, currentMember }) {
  const navigation = currentMember.isObserver
    ? [
        { id: "dashboard", label: "总览", icon: LayoutDashboard },
        { id: "longTerm", label: "事项", icon: Target },
        { id: "socialAccounts", label: "账户", icon: Link2 },
        { id: "websiteAnalytics", label: "网站", icon: BarChart3 },
        { id: "history", label: "记录", icon: History },
        { id: "recycle", label: "回收站", icon: Trash2 },
      ]
    : [
        { id: "dashboard", label: "总览", icon: LayoutDashboard },
        { id: "entry", label: "填写", icon: PenLine },
        { id: "longTerm", label: "事项", icon: Target },
        { id: "socialAccounts", label: "账户", icon: Link2 },
        { id: "websiteAnalytics", label: "网站", icon: BarChart3 },
        { id: "history", label: "记录", icon: History },
      ];
  return (
    <nav className="mobile-bottom-nav" aria-label="手机端主导航">
      {navigation.map((item) => {
        const Icon = item.icon;
        const active = page === item.id;
        return (
          <button
            key={item.id}
            type="button"
            className={active ? "active" : ""}
            aria-current={active ? "page" : undefined}
            onClick={() => {
              setPage(item.id);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <Icon size={19} />
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

function Topbar({
  page,
  setMobileOpen,
  currentMember,
  currentEntry,
  notifications,
  onOpenNotification,
  syncState,
}) {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  useEffect(() => {
    const timer = window.setInterval(() => setCurrentDate(new Date()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const titles = {
    dashboard: "今日总览",
    entry: "填写进度",
    history: "历史记录",
    longTerm: "长期事项",
    socialAccounts: "自媒体账户",
    websiteAnalytics: "网站数据",
    recycle: "回收站",
  };
  const localEntryStateLabels = {
    failed: "同步失败",
    conflict: "版本冲突",
  };
  const localRecordName = currentEntry?.submissionStatus === "submitted" ? "本机已提交" : "草稿";
  const entryState = currentMember.isObserver
    ? "数据查看"
    : currentEntry?.localSyncState
      ? `${localRecordName}，${localEntryStateLabels[currentEntry.localSyncState] || "等待同步"}`
      : isEntryConfirmed(currentEntry)
        ? "今日已提交"
        : "今日未提交";
  const isSubmitted = isEntryConfirmed(currentEntry);
  const versionNotifications = notifications.filter((notification) => notification.kind === "version");
  const resolutionNotifications = notifications.filter((notification) => notification.kind === "blockerResolved");
  const blockerNotifications = notifications.filter((notification) => notification.kind === "blocker");
  const unreadNotificationCount = notifications.filter((notification) =>
    notification.kind === "version" || notification.kind === "blockerResolved"
      ? !notification.read
      : !notification.entry.blockerReadAt && notification.entry.blockerStatus !== "resolved"
  ).length;
  const unresolvedNotifications = blockerNotifications.filter(
    (notification) => notification.entry.blockerStatus !== "resolved"
  );
  const resolvedNotifications = blockerNotifications.filter(
    (notification) => notification.entry.blockerStatus === "resolved"
  );
  return (
    <header className="topbar">
      <div className="topbar-left">
        <button className="menu-button" onClick={() => setMobileOpen(true)}><Menu size={20} /></button>
        <div>
          <span className="topbar-eyebrow">每日进度</span>
          <strong>{titles[page]}</strong>
        </div>
      </div>
      <div className="topbar-right">
        <button
          type="button"
          className={`sync-pill sync-${syncState.status}`}
          onClick={() => syncState.status !== "synced" && flushSyncQueue()}
          title={syncState.status === "synced" ? "团队数据已同步" : "点击重新同步"}
        >
          {syncState.status === "synced" ? <Cloud size={14} /> : <CloudOff size={14} />}
          {syncState.status === "syncing"
            ? "正在同步"
            : syncState.status === "failed"
              ? `同步失败 · ${syncState.failedCount}`
              : syncState.status === "conflict"
                ? `版本冲突 · ${syncState.conflictCount}`
                : syncState.status === "pending"
                  ? `待同步 · ${syncState.pendingCount}`
                  : "已同步"}
        </button>
        <span className="date-pill"><CalendarDays size={15} /> {formatDisplayDate(currentDate)}</span>
        <span className={`save-state ${!isSubmitted ? "not-started" : ""} ${currentMember.isObserver ? "observer-state" : ""}`}>
          {currentMember.isObserver ? <Settings size={15} /> : isSubmitted ? <CheckCircle2 size={15} /> : <Clock3 size={15} />} {entryState}
        </span>
        <div className="notification-wrap">
          <button
            className={`notification-button ${notificationsOpen ? "active" : ""}`}
            onClick={() => setNotificationsOpen((current) => !current)}
            aria-label={`团队通知，${unreadNotificationCount} 条未读`}
            aria-expanded={notificationsOpen}
          >
            <Bell size={17} />
            {unreadNotificationCount > 0 && <i>{unreadNotificationCount}</i>}
          </button>
          {notificationsOpen && (
            <div className="notification-panel">
              <div className="notification-head">
                <div><strong>团队通知</strong><span>{unreadNotificationCount} 条未读 · {unresolvedNotifications.length} 条卡点未解决</span></div>
                <button onClick={() => setNotificationsOpen(false)} aria-label="关闭通知"><X size={15} /></button>
              </div>
              {notifications.length ? (
                <div className="notification-list">
                  {versionNotifications.length > 0 && <div className="notification-history-label">版本更新</div>}
                  {versionNotifications.map((notification) => (
                    <button
                      className={notification.read ? "resolved" : ""}
                      key={notification.id}
                      onClick={() => {
                        setNotificationsOpen(false);
                        onOpenNotification(notification);
                      }}
                    >
                      <Avatar member={notification.actor} small />
                      <span>
                        <strong>{notification.title}</strong>
                        <p>{notification.actor.name}：{notification.message}</p>
                        <small>{new Date(notification.createdAt).toLocaleString("zh-CN")}</small>
                      </span>
                      <ChevronRight size={15} />
                    </button>
                  ))}
                  {resolutionNotifications.length > 0 && <div className="notification-history-label">协助结果</div>}
                  {resolutionNotifications.map((notification) => (
                    <button
                      className={notification.read ? "resolved" : ""}
                      key={notification.id}
                      onClick={() => {
                        setNotificationsOpen(false);
                        onOpenNotification(notification);
                      }}
                    >
                      <Avatar member={notification.actor} small />
                      <span>
                        <strong>{notification.title}</strong>
                        <p>{notification.message}</p>
                        <small>{new Date(notification.createdAt).toLocaleString("zh-CN")}</small>
                      </span>
                      <ChevronRight size={15} />
                    </button>
                  ))}
                  {unresolvedNotifications.length > 0 && <div className="notification-history-label">协助请求</div>}
                  {unresolvedNotifications.map((notification) => (
                    <button
                      key={`${notification.entry.memberId}-${notification.entry.date}`}
                      onClick={() => {
                        setNotificationsOpen(false);
                        onOpenNotification(notification);
                      }}
                    >
                      <Avatar member={notification.requester} small />
                      <span>
                        <strong>{notification.requester.name} 需要你协助 · {notification.entry.blockerStatus === "in_progress" ? "处理中" : "待处理"}</strong>
                        <p>{notification.entry.blockerDescription}</p>
                        <small>{formatShortDate(notification.entry.date)} · {formatEntryTime(notification.entry.updatedAt)} 提交</small>
                      </span>
                      <ChevronRight size={15} />
                    </button>
                  ))}
                  {resolvedNotifications.length > 0 && (
                    <div className="notification-history-label">已解决历史</div>
                  )}
                  {resolvedNotifications.map((notification) => (
                    <button
                      className="resolved"
                      key={`resolved-${notification.entry.memberId}-${notification.entry.date}`}
                      onClick={() => {
                        setNotificationsOpen(false);
                        onOpenNotification(notification);
                      }}
                    >
                      <Avatar member={notification.requester} small />
                      <span>
                        <strong>{notification.requester.name} 的请求已解决</strong>
                        <p>{notification.entry.blockerResolutionNote || notification.entry.blockerDescription}</p>
                        <small>{formatShortDate(notification.entry.date)}</small>
                      </span>
                      <ChevronRight size={15} />
                    </button>
                  ))}
                </div>
              ) : (
                <div className="notification-empty">
                  <CheckCircle2 size={21} />
                  <strong>目前没有团队通知</strong>
                  <span>版本更新、协助请求或解决回执会出现在这里。</span>
                </div>
              )}
            </div>
          )}
        </div>
        <Avatar member={currentMember} small />
      </div>
    </header>
  );
}

function StatCard({ label, value, suffix, note, icon: Icon, accent, onClick, actionText }) {
  const Card = onClick ? "button" : "article";
  return (
    <Card
      className={`stat-card ${accent ? "stat-accent" : ""} ${onClick ? "stat-action" : ""}`}
      {...(onClick ? { type: "button", onClick } : {})}
    >
      <div className="stat-head">
        <span>{label}</span>
        <span className="stat-icon"><Icon size={17} /></span>
      </div>
      <div className="stat-value">{value}<small>{suffix}</small></div>
      <div className="stat-note">
        <span>{note}</span>
        {actionText && <span className="stat-link">{actionText} <ChevronRight size={12} /></span>}
      </div>
    </Card>
  );
}

function MemberRow({ member, onOpen, mode = "全部" }) {
  const pendingMode = mode === "待办未完成" && member.pendingPlans?.length;
  const blockerMode = mode === "有卡点" && member.openBlockers?.length;
  const firstPendingPlan = member.pendingPlans?.[0];
  const firstOpenBlocker = member.openBlockers?.[0];
  return (
    <button className={`member-row ${member.status === "未填写" ? "unsubmitted" : ""}`} onClick={() => onOpen(member)}>
      <div className="member-person">
        <Avatar member={member} />
        <div>
          <strong>{member.name}</strong>
          <span>
            {member.projectNames?.length
              ? member.projectNames.join(" · ")
              : member.status === "已提交"
                ? "今日记录已提交"
              : ["待同步", "同步失败", "版本冲突"].includes(member.status)
                ? member.work
                : member.status === "草稿"
                  ? "有一份未提交草稿"
                  : "今日尚未填写"}
          </span>
        </div>
      </div>
      <div className="member-main">
        <p>
          {pendingMode
            ? `${member.pendingPlans.length} 项待办尚未推进`
            : blockerMode
              ? `${member.openBlockers.length} 个卡点尚未解决`
              : member.work}
        </p>
        <span>
          {pendingMode ? <Clock3 size={14} /> : blockerMode ? <AlertCircle size={14} /> : <Check size={14} />}
          {pendingMode
            ? firstPendingPlan.content
            : blockerMode
              ? firstOpenBlocker.blockerDescription || "未填写具体卡点"
              : member.result}
        </span>
      </div>
      <div className="member-tomorrow">
        <span>{pendingMode ? "最早写于" : blockerMode ? "提出日期" : "明日动作"}</span>
        <p>
          {pendingMode
            ? formatShortDate(firstPendingPlan.sourceDate)
            : blockerMode
              ? formatShortDate(firstOpenBlocker.date)
              : member.tomorrow}
        </p>
      </div>
      <div className="member-state">
        <span className={`status ${statusClass[member.status]}`}>{member.status}</span>
        <small>{member.time}</small>
      </div>
      <ChevronRight size={17} className="row-chevron" />
    </button>
  );
}

function SocialCard({ item, dayLabel = "今天", onOpen }) {
  return (
    <article
      className="social-card social-card-clickable"
      role="button"
      tabIndex={0}
      aria-label={`查看${item.name}最近 7 天成员数据趋势`}
      onClick={() => onOpen(item)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen(item);
        }
      }}
    >
      <div className="social-title">
        <span className="platform-mark" style={{ color: item.color }}>{item.short}</span>
        <div><strong>{item.name}</strong><span>{item.posts} 条内容发布</span></div>
        <span className="account-total">{item.accountCount} 个账户</span>
      </div>
      <div className="social-metrics">
        <div><span>曝光 / 播放</span><strong>{item.exposure}</strong></div>
        <div><span>互动</span><strong>{item.engagement}</strong></div>
        <div><span>新增粉丝</span><strong>+{item.followers}</strong></div>
      </div>
      <div className="social-foot">
        <div className="mini-avatars">
          {item.owners.map((owner, index) => <i key={owner} style={{ zIndex: 4 - index }}>{owner}</i>)}
        </div>
        <span>{item.owners.length ? `${item.owners.length} 位成员已提交` : `${dayLabel}还没有提交数据`}</span>
        <span className="social-trend-link">查看 7 天趋势 <ChevronRight size={12} /></span>
      </div>
    </article>
  );
}

function SocialTrendChart({ trend, metric }) {
  const width = 760;
  const height = 250;
  const padding = { top: 18, right: 18, bottom: 38, left: 52 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const values = trend.series.flatMap((record) => record[metric]);
  let minValue = Math.min(0, ...values);
  let maxValue = Math.max(0, ...values);
  if (minValue === maxValue) maxValue = minValue + 1;
  if (values.every(Number.isInteger) && maxValue - minValue < 4) {
    maxValue = minValue + 4;
  }
  const valueRange = maxValue - minValue;
  const gridValues = [0, .25, .5, .75, 1].map(
    (ratio) => Math.round((minValue + valueRange * ratio) * 100) / 100
  );
  const xAt = (index) =>
    padding.left + (trend.dateKeys.length === 1 ? plotWidth / 2 : (plotWidth * index) / (trend.dateKeys.length - 1));
  const yAt = (value) => padding.top + plotHeight - ((value - minValue) / valueRange) * plotHeight;

  return (
    <div className="social-trend-chart-wrap">
      <svg
        className="social-trend-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="最近 7 天成员数据折线图"
      >
        {gridValues.map((value, index) => {
          const y = yAt(value);
          return (
            <g key={`${value}-${index}`}>
              <line x1={padding.left} y1={y} x2={width - padding.right} y2={y} />
              <text x={padding.left - 10} y={y + 3} textAnchor="end">
                {value.toLocaleString("zh-CN")}
              </text>
            </g>
          );
        })}
        {trend.dateKeys.map((date, index) => (
          <text
            key={date}
            x={xAt(index)}
            y={height - 12}
            textAnchor="middle"
            className="social-trend-date"
          >
            {formatShortDate(date).replace("月", "/").replace("日", "")}
          </text>
        ))}
        {trend.series.map((record) => {
          const points = record[metric]
            .map((value, index) => `${xAt(index)},${yAt(value)}`)
            .join(" ");
          return (
            <g key={record.member.id}>
              <polyline points={points} style={{ stroke: record.member.color }} />
              {record[metric].map((value, index) => (
                <circle
                  key={`${record.member.id}-${trend.dateKeys[index]}`}
                  cx={xAt(index)}
                  cy={yAt(value)}
                  r="4"
                  style={{ fill: record.member.color }}
                >
                  <title>{`${record.member.name} · ${formatShortDate(trend.dateKeys[index])} · ${value.toLocaleString("zh-CN")}`}</title>
                </circle>
              ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function SocialTrendModal({ platform, entries, accounts, selectedDate, onClose }) {
  const [metric, setMetric] = useState("exposure");
  const trend = useMemo(
    () => buildSocialTrendData({
      entries,
      accounts,
      platformName: platform.name,
      endDate: selectedDate,
    }),
    [entries, accounts, platform.name, selectedDate]
  );
  const dateRange = `${formatShortDate(trend.dateKeys[0])} — ${formatShortDate(trend.dateKeys.at(-1))}`;

  return (
    <div className="modal-layer social-trend-layer" onMouseDown={onClose}>
      <section
        className="social-trend-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`${platform.name}成员数据趋势`}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="social-trend-head">
          <div className="social-trend-heading">
            <span className="platform-mark" style={{ color: platform.color }}>{platform.short}</span>
            <div>
              <span>平台数据对比</span>
              <h2>{platform.name} · 成员趋势</h2>
              <p>{dateRange}，仅统计正式提交的日报。</p>
            </div>
          </div>
          <button className="icon-button" aria-label="关闭趋势窗口" onClick={onClose}><X size={17} /></button>
        </header>

        <div className="social-trend-toolbar">
          <div className="segmented social-trend-metrics" aria-label="趋势指标">
            {socialTrendMetrics.map((item) => (
              <button
                key={item.key}
                className={metric === item.key ? "active" : ""}
                onClick={() => setMetric(item.key)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <span>{trend.series.length} 位成员有数据</span>
        </div>

        {trend.series.length ? (
          <>
            <div className="social-trend-legend">
              {trend.series.map((record) => (
                <span key={record.member.id}>
                  <i style={{ background: record.member.color }} />
                  {record.member.name}
                </span>
              ))}
            </div>
            <SocialTrendChart trend={trend} metric={metric} />
            <div className="social-comparison-wrap">
              <div className="social-comparison-table social-comparison-head">
                <span>成员</span><span>账户</span><span>发布</span><span>曝光 / 播放</span><span>互动</span><span>新增粉丝</span>
              </div>
              {trend.series
                .slice()
                .sort((first, second) => second.totals[metric] - first.totals[metric])
                .map((record) => (
                  <div className="social-comparison-table" key={record.member.id}>
                    <span className="social-comparison-member"><Avatar member={record.member} small /> <strong>{record.member.name}</strong></span>
                    <span>{record.accountCount}</span>
                    <span>{record.totals.posts.toLocaleString("zh-CN")}</span>
                    <span>{record.totals.exposure.toLocaleString("zh-CN")}</span>
                    <span>{record.totals.engagement.toLocaleString("zh-CN")}</span>
                    <span className={record.totals.followers >= 0 ? "positive" : "negative"}>
                      {record.totals.followers >= 0 ? "+" : ""}{record.totals.followers.toLocaleString("zh-CN")}
                    </span>
                  </div>
                ))}
            </div>
          </>
        ) : (
          <div className="social-trend-empty">
            <TrendingUp size={24} />
            <strong>最近 7 天还没有可比较的数据</strong>
            <span>成员提交这个平台的账户数据后，会在这里形成折线和对比表。</span>
          </div>
        )}
      </section>
    </div>
  );
}

function Dashboard({
  setPage,
  openMember,
  currentMember,
  todayEntries,
  allEntries,
  longTermItems,
  socialAccounts,
  selectedDate,
  onDateChange,
}) {
  const [filter, setFilter] = useState("未提交");
  const [selectedSocialPlatform, setSelectedSocialPlatform] = useState(null);
  const [websiteMetrics, setWebsiteMetrics] = useState([]);
  const submittedEntries = useMemo(
    () => todayEntries.filter(isEntryConfirmed),
    [todayEntries]
  );
  const unresolvedBlockers = useMemo(
    () =>
      allEntries.filter(
        (entry) =>
          isEntryConfirmed(entry) &&
          entry.blockerType !== "none" &&
          entry.blockerStatus !== "resolved"
      ),
    [allEntries]
  );
  const dashboardMembers = useMemo(
    () =>
      buildDashboardMembers(todayEntries).map((member) => ({
        ...member,
        pendingPlans: buildOutstandingPlansAtDate(allEntries, member.id, selectedDate),
        openBlockers: unresolvedBlockers.filter(
          (entry) => String(entry.memberId) === String(member.id)
        ),
      })),
    [todayEntries, allEntries, selectedDate, unresolvedBlockers]
  );
  const teamBlockerCount = unresolvedBlockers.filter(
    (entry) => entry.blockerType === "team"
  ).length;
  const socialSummary = useMemo(
    () => buildSocialSummary(submittedEntries),
    [submittedEntries]
  );
  const totalExposure = socialSummary.reduce((sum, item) => sum + item.exposureValue, 0);
  const submittedPercentage = Math.round((submittedEntries.length / members.length) * 100);
  const filledSocialAccounts = socialSummary.reduce((sum, item) => sum + item.accountCount, 0);
  const todayProjectGroups = useMemo(
    () => buildTodayProjectGroups(submittedEntries, longTermItems, dashboardMembers),
    [submittedEntries, longTermItems, dashboardMembers]
  );
  const todayProjectUpdateCount = todayProjectGroups.reduce(
    (sum, group) => sum + group.updates.length,
    0
  );
  const [, currentMonth, currentDay] = selectedDate.split("-");
  const isToday = selectedDate === formatDateKey(new Date());
  const selectedWebsiteMetric = useMemo(
    () => websiteMetrics.find((row) => row.date === selectedDate)
      || websiteMetrics.filter((row) => row.date <= selectedDate).at(-1),
    [websiteMetrics, selectedDate]
  );
  const websiteMetricUsesEarlierDate = Boolean(selectedWebsiteMetric && selectedWebsiteMetric.date !== selectedDate);
  useEffect(() => {
    let active = true;
    const loadWebsiteMetric = async () => {
      if (!isSupabaseConfigured) return;
      try {
        const rows = await fetchWebsiteMetrics({ days: 30 });
        if (active) setWebsiteMetrics(rows);
      } catch {
        // 首页网站卡片保持安静失败，完整错误状态由网站数据页承接。
      }
    };
    loadWebsiteMetric();
    const unsubscribe = subscribeToWebsiteMetrics(loadWebsiteMetric);
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);
  const filtered = useMemo(() => {
    const membersInView = filter === "有卡点"
      ? dashboardMembers.filter((member) => member.openBlockers.length)
      : filter === "未提交"
        ? dashboardMembers.filter((member) => member.status !== "已提交")
        : filter === "待办未完成"
          ? dashboardMembers.filter((member) => member.pendingPlans.length)
          : dashboardMembers;
    return [...membersInView].sort(
      (first, second) => Number(first.status === "已提交") - Number(second.status === "已提交")
    );
  }, [dashboardMembers, filter]);
  const jumpToTeamProgress = (nextFilter) => {
    setFilter(nextFilter);
    window.requestAnimationFrame(() => {
      document.getElementById("team-progress")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };
  const jumpToSocialData = () => {
    document.getElementById("today-social-data")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return (
    <div className="page dashboard-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow"><span /> {isToday ? "TODAY" : "REVIEW"} · {currentMonth} / {currentDay}</div>
          <h1>{isToday ? "今天，团队推进到了这里" : `${currentMonth}月${currentDay}日，团队推进到了这里`}</h1>
          <p>先看结果和卡点，再决定下一步需要谁介入。</p>
        </div>
        <div className="dashboard-heading-actions">
          <label className="dashboard-date-picker">
            <CalendarDays size={14} />
            <input
              type="date"
              value={selectedDate}
              max={formatDateKey(new Date())}
              onInput={(event) => onDateChange(event.currentTarget.value)}
              onChange={(event) => onDateChange(event.target.value)}
            />
          </label>
          {currentMember.isObserver ? (
            <span className="observer-badge"><Settings size={16} /> 数据查看视角</span>
          ) : (
            <button className="primary-button" onClick={() => setPage("entry")}><PenLine size={17} /> 填写进度</button>
          )}
        </div>
      </div>

      <section className="stats-grid">
        <StatCard
          label="已提交成员"
          value={submittedEntries.length}
          suffix={`/ ${members.length}`}
          note={`${submittedPercentage}% 已完成填写`}
          icon={Users}
        />
        <StatCard
          label="需要处理的卡点"
          value={unresolvedBlockers.length}
          suffix="个"
          note={teamBlockerCount ? `跨日期累计 · ${teamBlockerCount} 个需要成员协助` : "当前没有未解决卡点"}
          icon={AlertCircle}
          accent
          onClick={() => jumpToTeamProgress("有卡点")}
          actionText="查看卡点"
        />
        <StatCard
          label={`${isToday ? "今日" : "当天"}总曝光`}
          value={totalExposure.toLocaleString("zh-CN")}
          suffix="次"
          note={`${filledSocialAccounts} 个账户已提交数据`}
          icon={TrendingUp}
          onClick={jumpToSocialData}
          actionText="查看数据"
        />
        <StatCard
          label={`${isToday ? "今日" : "当天"}事项推进`}
          value={todayProjectUpdateCount}
          suffix="次"
          note={todayProjectGroups.length
            ? `涉及 ${todayProjectGroups.length} 个长期事项`
            : "今天还没有提交事项推进"}
          icon={Target}
          onClick={() => setPage("longTerm")}
          actionText="打开长期事项"
        />
        <button
          type="button"
          className="stat-card stat-action website-stat-card"
          onClick={() => setPage("websiteAnalytics")}
          aria-label={`${selectedWebsiteMetric ? `${formatShortDate(selectedWebsiteMetric.date)}网站访问` : "网站访问"}：PV ${selectedWebsiteMetric?.pv || 0}，UV ${selectedWebsiteMetric?.uv || 0}。查看网站趋势`}
        >
          <div className="stat-head">
            <span>{websiteMetricUsesEarlierDate ? `网站访问 · ${formatShortDate(selectedWebsiteMetric.date)}` : `${isToday ? "今日" : "当天"}网站访问`}</span>
            <span className="stat-icon"><BarChart3 size={17} /></span>
          </div>
          <div className="website-stat-values">
            <span><strong>{formatAnalyticsNumber(selectedWebsiteMetric?.pv)}</strong><small>PV</small></span>
            <i />
            <span><strong>{formatAnalyticsNumber(selectedWebsiteMetric?.uv)}</strong><small>UV</small></span>
          </div>
          <div className="stat-note">
            <span>{selectedWebsiteMetric ? "每日 21:00 更新" : "暂无已同步网站数据"}</span>
            <span className="stat-link">查看趋势 <ChevronRight size={12} /></span>
          </div>
        </button>
      </section>

      <section className="section-card progress-section" id="team-progress">
        <div className="section-heading">
          <div><h2>团队{isToday ? "今日" : "当天"}进度</h2><p>结果在前，过程在后。点击成员查看完整记录。</p></div>
          <div className="segmented">
            {["未提交", "全部", "有卡点", "待办未完成"].map((name) => (
              <button key={name} className={filter === name ? "active" : ""} onClick={() => setFilter(name)}>{name}</button>
            ))}
          </div>
        </div>
        <div className="member-labels">
          <span>成员 / 项目</span><span>今天推进与结果</span><span>明日动作</span><span>状态</span>
        </div>
        <div className="member-list">
          {filtered.length ? (
            filtered.map((member) => <MemberRow key={member.id} member={member} onOpen={openMember} mode={filter} />)
          ) : (
            <div className="member-filter-empty">
              <CheckCircle2 size={20} />
              <strong>
                {filter === "有卡点"
                  ? "当前没有未解决卡点"
                  : filter === "待办未完成"
                    ? "当前没有未完成待办"
                    : "当前筛选下没有成员"}
              </strong>
              <span>
                {filter === "有卡点"
                  ? "卡点会跨日期保留，直到成员明确标记已解决。"
                  : filter === "待办未完成"
                    ? "成员选择“未推进”的待办会继续留在这里。"
                    : "可以切换其他筛选条件查看。"}
              </span>
            </div>
          )}
        </div>
      </section>

      <section className="section-card" id="today-social-data">
        <div className="section-heading compact">
          <div><h2>{isToday ? "今日" : "当天"}自媒体数据</h2><p>只展示所选日期发生的变化</p></div>
        </div>
        <div className="social-list">
          {socialSummary.map((item) => (
            <SocialCard
              key={item.key}
              item={item}
              dayLabel={isToday ? "今天" : "当天"}
              onOpen={setSelectedSocialPlatform}
            />
          ))}
        </div>
      </section>
      {selectedSocialPlatform && (
        <SocialTrendModal
          platform={selectedSocialPlatform}
          entries={allEntries}
          accounts={socialAccounts}
          selectedDate={selectedDate}
          onClose={() => setSelectedSocialPlatform(null)}
        />
      )}
    </div>
  );
}

function Entry(props) {
  const todayKey = formatDateKey(new Date());
  const [selectedDate, setSelectedDate] = useState(todayKey);

  return (
    <EntryForm
      key={`${props.currentMember.id}-${selectedDate}`}
      {...props}
      selectedDate={selectedDate}
      onDateChange={setSelectedDate}
      todayKey={todayKey}
    />
  );
}

function EntryForm({
  setPage,
  currentMember,
  onEntryChange,
  allEntries,
  longTermItems,
  socialAccounts,
  onBlockerAction,
  selectedDate,
  onDateChange,
  todayKey,
}) {
  const now = new Date();
  const selectedDateValue = new Date(`${selectedDate}T12:00:00`);
  const isToday = selectedDate === todayKey;
  const dayLabel = isToday ? "今天" : "当天";
  const storedTodayEntry = readDailyEntry(currentMember.id, selectedDate);
  const temporaryEntry = readTemporaryEntry(currentMember.id, selectedDate);
  const initialEntry = temporaryEntry || storedTodayEntry;
  const pendingPreviousPlans = buildPendingPlansBeforeDate(
    readAllDailyEntries(),
    currentMember.id,
    selectedDate
  );
  const overdueBlockers = useMemo(
    () =>
      (allEntries || [])
        .filter((entry) => {
          if (
            entry.submissionStatus !== "submitted" ||
            entry.blockerType === "none" ||
            entry.blockerStatus === "resolved" ||
            !entry.date ||
            calendarDaysBetween(entry.date, selectedDate) < 3
          ) {
            return false;
          }
          if (entry.blockerType === "team") {
            return String(entry.blockerAssigneeId) === String(currentMember.id);
          }
          return String(entry.memberId) === String(currentMember.id);
        })
        .map((entry) => ({
          ...entry,
          ageDays: calendarDaysBetween(entry.date, selectedDate),
          requester: members.find(
            (member) => String(member.id) === String(entry.memberId)
          ),
        }))
        .sort((first, second) => second.ageDays - first.ageDays),
    [allEntries, currentMember.id, selectedDate]
  );
  const fallbackTomorrow = "";

  const availableSocialAccounts = socialAccounts;
  const [platform, setPlatform] = useState(() => {
    const firstOwnedPlatform = socialData.find((item) =>
      availableSocialAccounts.some(
        (account) => account.owner === currentMember.name && account.platform === item.name
      )
    );
    return firstOwnedPlatform?.key || "x";
  });
  const [saved, setSaved] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [hasTemporaryDraft, setHasTemporaryDraft] = useState(Boolean(temporaryEntry));
  const didInitializeTemporarySave = useRef(false);
  const suppressTemporarySaveOnce = useRef(false);
  const [clearMessage, setClearMessage] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmSocialClear, setConfirmSocialClear] = useState(false);
  const [validationError, setValidationError] = useState("");
  const [workItems, setWorkItems] = useState(() => normalizeEntryWorkItems(initialEntry));
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showLongTermPicker, setShowLongTermPicker] = useState(false);
  const [discovery, setDiscovery] = useState(initialEntry?.discovery || "");
  const [blocker, setBlocker] = useState(initialEntry?.blockerType || "none");
  const [blockerDescription, setBlockerDescription] = useState(
    initialEntry?.blockerDescription || ""
  );
  const [blockerAssigneeId, setBlockerAssigneeId] = useState(
    initialEntry?.blockerAssigneeId || ""
  );
  const [tomorrowPlan, setTomorrowPlan] = useState(
    initialEntry?.tomorrowPlan ?? fallbackTomorrow
  );
  const [previousPlanChecks, setPreviousPlanChecks] = useState(() => {
    const savedChecks = Array.isArray(initialEntry?.previousPlanChecks)
      ? initialEntry.previousPlanChecks
      : [];
    return Object.fromEntries(
      pendingPreviousPlans.map((plan) => {
        const saved = savedChecks.find((check) => planKey(check) === planKey(plan));
        const legacyStatus = initialEntry?.previousPlanAdvanced ? "done" : "";
        return [planKey(plan), saved?.status || legacyStatus];
      })
    );
  });
  const [socialMetrics, setSocialMetrics] = useState(
    initialEntry?.socialMetrics || {}
  );

  const activePlatform = socialData.find((item) => item.key === platform) || socialData[0];
  const platformAccounts = availableSocialAccounts.filter(
    (account) =>
      account.owner === currentMember.name &&
      account.platform === activePlatform.name
  );
  const selectedPlatformAccounts = platformAccounts.filter(
    (account) => socialMetrics[account.id]?.enabled
  );
  const platformAccountCount = (platformName) =>
    availableSocialAccounts.filter(
      (account) => account.owner === currentMember.name && account.platform === platformName
    ).length;
  const updateSocialMetric = (accountId, field, value) => {
    setSocialMetrics((current) => ({
      ...current,
      [accountId]: {
        ...current[accountId],
        enabled: current[accountId]?.enabled ?? true,
        [field]: value,
      },
    }));
  };
  const toggleSocialAccount = (accountId) => {
    setSocialMetrics((current) => ({
      ...current,
      [accountId]: {
        ...current[accountId],
        enabled: !current[accountId]?.enabled,
      },
    }));
  };
  const summaryValue = (field) =>
    selectedPlatformAccounts.reduce(
      (sum, account) => sum + Number(socialMetrics[account.id]?.[field] || 0),
      0
    );
  const selectableLongTermItems = longTermItems.filter(
    (item) => item.versionStatus !== "暂停维护"
  );
  const addCustomWorkItem = () => {
    setWorkItems((current) => [...current, createBlankWorkItem()]);
    setShowAddMenu(false);
    setShowLongTermPicker(false);
  };
  const addLongTermWorkItem = (itemId) => {
    setWorkItems((current) => [
      ...current,
      {
        id: `work-item-${Date.now()}-${itemId}`,
        type: "longTerm",
        longTermItemId: itemId,
        content: "",
      },
    ]);
    setShowAddMenu(false);
    setShowLongTermPicker(false);
  };
  const updateWorkItem = (itemId, content) => {
    setWorkItems((current) =>
      current.map((item) => item.id === itemId ? { ...item, content } : item)
    );
  };
  const removeWorkItem = (itemId) => {
    setWorkItems((current) => current.filter((item) => item.id !== itemId));
  };

  const projectUpdates = workItems
    .filter((item) => item.type === "longTerm" && item.longTermItemId)
    .map((item) => ({
      id: item.id,
      longTermItemId: item.longTermItemId,
      content: item.content,
    }));

  const createEntryRecord = (submissionStatus = "draft") => {
    const blockerLifecycle = deriveBlockerLifecycle({
      storedEntry: storedTodayEntry,
      blockerType: blocker,
      blockerDescription,
      blockerAssigneeId,
    });

    const normalizedPreviousPlanChecks = pendingPreviousPlans.map((plan) => ({
      ...plan,
      status: previousPlanChecks[planKey(plan)] || "",
    }));

    return {
      version: 6,
      memberId: currentMember.id,
      memberName: currentMember.name,
      date: selectedDate,
      workItems,
      projectUpdates,
      deliveries: workItems.map((item) => item.content).filter(Boolean),
      discovery,
      blockerType: blocker,
      blockerDescription: blockerLifecycle.description,
      blockerAssigneeId: blockerLifecycle.assigneeId,
      blockerStatus: blockerLifecycle.status,
      blockerReadAt: blockerLifecycle.readAt,
      blockerStatusUpdatedAt: blockerLifecycle.statusUpdatedAt,
      blockerResolvedAt: blockerLifecycle.resolvedAt,
      blockerResolvedBy: blockerLifecycle.resolvedBy,
      blockerResolutionNote: blockerLifecycle.resolutionNote,
      tomorrowPlan,
      previousPlanChecks: normalizedPreviousPlanChecks,
      previousPlanAdvanced:
        normalizedPreviousPlanChecks.length > 0 &&
        normalizedPreviousPlanChecks.every((check) => check.status === "done"),
      socialMetrics,
      submissionStatus,
      updatedAt: new Date().toISOString(),
      revision: Number(storedTodayEntry?.revision || 0),
    };
  };

  useEffect(() => {
    if (!didInitializeTemporarySave.current) {
      didInitializeTemporarySave.current = true;
      return;
    }
    if (suppressTemporarySaveOnce.current) {
      suppressTemporarySaveOnce.current = false;
      window.localStorage.removeItem(temporaryEntryKey(currentMember.id, selectedDate));
      setHasTemporaryDraft(false);
      return;
    }
    const record = createEntryRecord("draft");
    window.localStorage.setItem(
      temporaryEntryKey(currentMember.id, selectedDate),
      JSON.stringify(record)
    );
    setHasTemporaryDraft(true);
  }, [
    workItems,
    discovery,
    blocker,
    blockerDescription,
    blockerAssigneeId,
    tomorrowPlan,
    previousPlanChecks,
    socialMetrics,
  ]);

  const persistEntry = async (submissionStatus = "draft") => {
    const record = createEntryRecord(submissionStatus);
    window.localStorage.setItem(
      dailyEntryKey(currentMember.id, selectedDate),
      JSON.stringify(record)
    );
    window.localStorage.removeItem(temporaryEntryKey(currentMember.id, selectedDate));
    setHasTemporaryDraft(false);
    onEntryChange(record);
    if (isSupabaseConfigured) {
      const syncResult = await enqueueOperation(
        "save_daily_entry",
        record,
        {
          expectedRevision: Number(storedTodayEntry?.revision || 0),
          actorMemberId: currentMember.id,
          originalMemberId: currentMember.id,
          originalEntryDate: selectedDate,
          dedupeKey: `daily:${currentMember.id}:${selectedDate}`,
        }
      );
      const syncedPayload = syncResult?.lastResult?.status === "ok"
        ? syncResult.lastResult.payload
        : null;
      if (
        syncedPayload &&
        String(syncedPayload.memberId) === String(currentMember.id) &&
        syncedPayload.date === selectedDate
      ) {
        window.localStorage.setItem(
          dailyEntryKey(currentMember.id, selectedDate),
          JSON.stringify(syncedPayload)
        );
        onEntryChange(syncedPayload);
        return syncedPayload;
      }
    }
    return record;
  };

  const doSave = async () => {
    try {
      await persistEntry("draft");
      setValidationError("");
      setSaved(true);
      setTimeout(() => setSaved(false), 2200);
    } catch {
      setValidationError("草稿已保存在当前设备，并进入待同步队列。");
    }
  };

  const hasEditableContent =
    workItems.length > 0 ||
    discovery.trim() ||
    blocker !== "none" ||
    blockerDescription.trim() ||
    blockerAssigneeId ||
    tomorrowPlan.trim() ||
    Object.values(previousPlanChecks).some(Boolean) ||
    Object.keys(socialMetrics).length > 0;

  const hasSocialData = Object.keys(socialMetrics).length > 0;
  const clearSocialMetrics = () => {
    setSocialMetrics({});
    setConfirmSocialClear(false);
    setClearMessage("自媒体数据已清空，保存后同步云端");
    setTimeout(() => setClearMessage(""), 3000);
  };

  const clearEntryForm = async () => {
    const savedEntry = storedTodayEntry;
    suppressTemporarySaveOnce.current = true;
    setWorkItems([]);
    setDiscovery("");
    setBlocker("none");
    setBlockerDescription("");
    setBlockerAssigneeId("");
    setTomorrowPlan("");
    setPreviousPlanChecks(
      Object.fromEntries(pendingPreviousPlans.map((plan) => [planKey(plan), ""]))
    );
    setSocialMetrics({});
    setShowAddMenu(false);
    setShowLongTermPicker(false);
    setValidationError("");
    setSaved(false);
    setSubmitted(false);
    setConfirmClear(false);
    window.localStorage.removeItem(dailyEntryKey(currentMember.id, selectedDate));
    window.localStorage.removeItem(temporaryEntryKey(currentMember.id, selectedDate));
    setHasTemporaryDraft(false);
    onEntryChange(null);

    if (savedEntry && isSupabaseConfigured) {
      const syncResult = await enqueueOperation(
        "set_entity_deleted",
        {
          entityType: "daily_entry",
          entityKey: `${currentMember.id}:${selectedDate}`,
          actorMemberId: currentMember.id,
          expectedRevision: Number(savedEntry.revision || 0),
        },
        { dedupeKey: `delete:daily_entry:${currentMember.id}:${selectedDate}` }
      );
      setClearMessage(
        syncResult?.status === "synced"
          ? "这天的记录已移至回收站"
          : "页面已清空，删除操作正在同步"
      );
    } else {
      setClearMessage(savedEntry ? "这天的本地记录已清空" : "当前页面已清空");
    }
    setTimeout(() => setClearMessage(""), 3000);
  };

  const doSubmit = async () => {
    const hasWorkItem =
      workItems.some((item) => item.content.trim()) &&
      workItems.every((item) => item.content.trim());
    const blockerIsComplete = blocker === "none" || blockerDescription.trim();
    const helperIsComplete = blocker !== "team" || blockerAssigneeId;
    const previousPlansReviewed = pendingPreviousPlans.every(
      (plan) => ["done", "pending"].includes(previousPlanChecks[planKey(plan)])
    );
    if (!hasWorkItem || !discovery.trim() || !tomorrowPlan.trim() || !blockerIsComplete || !helperIsComplete || !previousPlansReviewed) {
      setValidationError(`请补全${dayLabel}推进、最大发现、卡点内容、协助成员、后续计划，并确认每一项此前待办是否推进。长期事项可以不选。`);
      return;
    }
    try {
      await persistEntry("submitted");
      setValidationError("");
      setSubmitted(true);
      setTimeout(() => {
        setPage("dashboard");
        setSubmitted(false);
      }, 1200);
    } catch {
      setValidationError("进度已保存在当前设备，并进入待同步队列。");
    }
  };
  return (
    <div className="page entry-page">
      {(saved || submitted || clearMessage) && (
        <div className="toast">
          <CheckCircle2 size={18} />
          {clearMessage
            ? clearMessage
            : submitted
              ? `${isToday ? "今日" : "所选日期"}进度已更新，正在返回首页`
              : "草稿已保存"}
        </div>
      )}
      <div className="page-heading entry-heading">
        <div>
          <div className="eyebrow"><span /> DAILY CHECK-IN</div>
          <h1>{isToday ? "今天实际发生了什么？" : `${selectedDateValue.getMonth() + 1}月${selectedDateValue.getDate()}日实际发生了什么？`}</h1>
        </div>
        <label className="entry-date-picker">
          <span><CalendarDays size={14} /> 填写日期</span>
          <input
            type="date"
            value={selectedDate}
            max={todayKey}
            onInput={(event) => onDateChange(event.currentTarget.value || todayKey)}
            onChange={(event) => onDateChange(event.currentTarget.value || todayKey)}
          />
          <small>{isToday ? "默认填写今天" : "正在补填历史记录"}</small>
        </label>
      </div>

      {!isToday && (
        <div className="historical-entry-note">
          <Clock3 size={15} />
          正在填写 {formatShortDate(selectedDate)} 的记录，保存和提交不会覆盖今天的数据。
        </div>
      )}

      <section className="yesterday-callout">
        <div className="yesterday-icon"><ArrowRight size={19} /></div>
        <div className="previous-plan-content">
          <span>此前计划继续做</span>
          {pendingPreviousPlans.length ? (
            <div className="previous-plan-list">
              {pendingPreviousPlans.map((plan) => {
                const key = planKey(plan);
                const status = previousPlanChecks[key] || "";
                return (
                  <article key={key}>
                    <div>
                      <small>写于 {formatShortDate(plan.sourceDate)}</small>
                      <strong>{plan.content}</strong>
                    </div>
                    <div className="previous-plan-actions" role="group" aria-label={`确认${plan.content}是否推进`}>
                      <button
                        type="button"
                        className={status === "done" ? "done active" : "done"}
                        onClick={() => setPreviousPlanChecks((current) => ({ ...current, [key]: "done" }))}
                      >
                        <Check size={13} /> 已推进
                      </button>
                      <button
                        type="button"
                        className={status === "pending" ? "pending active" : "pending"}
                        onClick={() => setPreviousPlanChecks((current) => ({ ...current, [key]: "pending" }))}
                      >
                        <X size={13} /> 未推进
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <strong>{isToday ? "昨天" : "前一天"}没有留下仍待推进的事项。</strong>
          )}
        </div>
      </section>

      {overdueBlockers.length > 0 && (
        <section className="overdue-blocker-callout" aria-label="三天以上未解决的卡点">
          <header>
            <div className="overdue-blocker-icon"><AlertCircle size={18} /></div>
            <div>
              <span>持续 3 天以上</span>
              <strong>这些卡点仍未解决</strong>
              <small>仅作为提醒，不影响保存或提交今天的进度。</small>
            </div>
            <b>{overdueBlockers.length} 个</b>
          </header>
          <div className="overdue-blocker-list">
            {overdueBlockers.map((entry) => {
              const isAssignedRequest = entry.blockerType === "team";
              const statusLabel = entry.blockerStatus === "in_progress" ? "处理中" : "待处理";
              return (
                <article key={`${entry.memberId}-${entry.date}`}>
                  <div className="overdue-blocker-copy">
                    <span>{isAssignedRequest ? `${entry.requester?.name || "团队成员"} 委托给你` : "自己的卡点"}</span>
                    <strong>{entry.blockerDescription || "未填写卡点内容"}</strong>
                    <small>写于 {formatShortDate(entry.date)} · 已持续 {entry.ageDays} 天</small>
                  </div>
                  <div className="overdue-blocker-actions">
                    <em className={entry.blockerStatus === "in_progress" ? "in-progress" : ""}>{statusLabel}</em>
                    {entry.blockerStatus !== "in_progress" && (
                      <button type="button" onClick={() => onBlockerAction(entry, "in_progress")}>开始处理</button>
                    )}
                    <button type="button" className="resolve" onClick={() => onBlockerAction(entry, "resolved")}>解决卡点</button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      <div className="entry-layout">
        <main className="form-card">
          <div className="form-title">
            <span className="step-mark">01</span>
            <div><h2>工作进展</h2><p>写清楚结果，比罗列动作更重要。</p></div>
          </div>

          <div className="field work-progress-field">
            <label>{dayLabel}做了什么 <em>必填</em></label>
            <small>先直接写{dayLabel}做的事；只有确实属于长期事项时，再主动关联。</small>

            <div className="work-items">
              {workItems.map((workItem, index) => {
                const linkedItem = workItem.type === "longTerm"
                  ? longTermItems.find((item) => String(item.id) === String(workItem.longTermItemId))
                  : null;
                const area = linkedItem
                  ? longTermAreas.find((item) => item.id === linkedItem.areaId)
                  : null;

                return (
                  <div className={`work-input-row ${linkedItem ? "linked" : ""}`} key={workItem.id}>
                    <div className="work-input-meta">
                      <span>{String(index + 1).padStart(2, "0")}</span>
                      {linkedItem ? (
                        <em><Target size={12} /> {area?.name} · {linkedItem.title}</em>
                      ) : (
                        <em>自由填写</em>
                      )}
                      <button
                        type="button"
                        onClick={() => removeWorkItem(workItem.id)}
                        aria-label={`删除第 ${index + 1} 条推进`}
                      >
                        <X size={14} />
                      </button>
                    </div>
                    <textarea
                      className="short"
                      value={workItem.content}
                      onChange={(event) => updateWorkItem(workItem.id, event.target.value)}
                      placeholder={linkedItem
                        ? `${dayLabel}在“${linkedItem.title}”上具体推进了什么？`
                        : `${dayLabel}具体推进或交付了什么？`}
                    />
                  </div>
                );
              })}
            </div>

            <div className="add-progress-wrap">
              <button
                type="button"
                className="add-row"
                onClick={() => {
                  setShowAddMenu((current) => !current);
                  setShowLongTermPicker(false);
                }}
              >
                <Plus size={14} /> 添加一条今日推进
              </button>
              {showAddMenu && (
                <div className="add-progress-menu">
                  <button type="button" onClick={addCustomWorkItem}>
                    <FileText size={16} />
                    <span><strong>自由填写</strong><small>不关联长期事项</small></span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowLongTermPicker(true);
                      setShowAddMenu(false);
                    }}
                  >
                    <Target size={16} />
                    <span><strong>关联长期事项</strong><small>计入项目的今日推进</small></span>
                  </button>
                </div>
              )}
            </div>

            {showLongTermPicker && (
              <div className="compact-project-picker">
                <div className="compact-picker-head">
                  <div><strong>选择一个长期事项</strong><span>选择后再填写{dayLabel}具体做了什么。</span></div>
                  <button type="button" onClick={() => setShowLongTermPicker(false)}><X size={14} /></button>
                </div>
                {selectableLongTermItems.length ? (
                  <div className="compact-project-groups">
                    {longTermAreas.map((area) => {
                      const areaItems = selectableLongTermItems.filter((item) => item.areaId === area.id);
                      if (!areaItems.length) return null;
                      return (
                        <section key={area.id}>
                          <span>{area.name}</span>
                          <div>
                            {areaItems.map((item) => (
                              <button type="button" key={item.id} onClick={() => addLongTermWorkItem(item.id)}>
                                {item.title}<Plus size={13} />
                              </button>
                            ))}
                          </div>
                        </section>
                      );
                    })}
                  </div>
                ) : (
                  <div className="compact-picker-empty">
                    <span>还没有可选择的长期事项。</span>
                    <button type="button" onClick={() => setPage("longTerm")}>前往建立</button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="field">
            <label>{dayLabel}最大的发现 <em>必填</em></label>
            <textarea
              value={discovery}
              onChange={(event) => setDiscovery(event.target.value)}
              placeholder={`${dayLabel}有什么新的判断、规律或认知？`}
            />
          </div>

          <div className="field">
            <label>{dayLabel}有没有遇到卡点？</label>
            <div className="choice-grid">
              {[
                ["none", "没有卡点", "可以继续推进"],
                ["self", "有，自己处理中", "暂时不需要协助"],
                ["team", "有，需要团队协助", "希望有人介入"],
              ].map(([id, title, desc]) => (
                <button
                  key={id}
                  className={blocker === id ? "selected" : ""}
                  onClick={() => {
                    setBlocker(id);
                    if (id === "none") setBlockerDescription("");
                    if (id !== "team") setBlockerAssigneeId("");
                  }}
                >
                  <i>{blocker === id && <Check size={12} />}</i><div><strong>{title}</strong><span>{desc}</span></div>
                </button>
              ))}
            </div>
          </div>

          {blocker !== "none" && (
            <div className="field blocker-detail-field">
              <label>具体卡在哪里？ <em>必填</em></label>
              <textarea
                className="short"
                value={blockerDescription}
                onChange={(event) => setBlockerDescription(event.target.value)}
                placeholder={
                  blocker === "team"
                    ? "写清楚具体问题，以及希望团队如何协助。"
                    : "写清楚具体问题，方便后续确认是否已经解决。"
                }
                autoFocus
              />
            </div>
          )}

          {blocker === "team" && (
            <div className="field blocker-helper-field">
              <label>希望谁一起处理？ <em>必填</em></label>
              <div className="helper-picker">
                {members.filter((member) => member.id !== currentMember.id).map((member) => {
                  const selected = String(blockerAssigneeId) === String(member.id);
                  return (
                    <button
                      key={member.id}
                      className={selected ? "selected" : ""}
                      aria-pressed={selected}
                      onClick={() => setBlockerAssigneeId(selected ? "" : member.id)}
                    >
                      <Avatar member={member} small />
                      <span>{member.name}</span>
                      {selected && <Check size={13} />}
                    </button>
                  );
                })}
              </div>
              <small>提交后，协助成员会显示在首页卡点旁边。</small>
            </div>
          )}

          <div className="field">
            <label>明天继续做什么 <em>必填</em></label>
            <textarea
              className="short"
              value={tomorrowPlan}
              onChange={(event) => setTomorrowPlan(event.target.value)}
              placeholder="这段内容会在明天填写时出现在页面顶部。"
            />
            <small>保存后，明天会自动带到页面顶部，用来确认是否继续推进。</small>
          </div>

          {validationError && <div className="form-error"><AlertCircle size={15} /> {validationError}</div>}
        </main>

        <aside className="social-form-card">
          <div className="form-title social-form-title">
            <span className="step-mark">02</span>
            <div><h2>自媒体数据</h2><p>只填{dayLabel}运营的平台。</p></div>
            <div className="social-clear-actions">
              {confirmSocialClear ? (
                <>
                  <span>确认清空？</span>
                  <button type="button" className="confirm" onClick={clearSocialMetrics}>确认</button>
                  <button type="button" onClick={() => setConfirmSocialClear(false)}>取消</button>
                </>
              ) : (
                <button
                  type="button"
                  className="trigger"
                  disabled={!hasSocialData}
                  onClick={() => setConfirmSocialClear(true)}
                >
                  <Trash2 size={13} /> 清空自媒体数据
                </button>
              )}
            </div>
          </div>
          <div className="platform-tabs">
            {socialData.map((item) => (
              <button key={item.key} className={platform === item.key ? "active" : ""} onClick={() => setPlatform(item.key)}>
                <span style={{ color: item.color }}>{item.short}</span>
                {item.name === "X / Twitter" ? "Twitter" : item.name}
                <small>{platformAccountCount(item.name)}</small>
              </button>
            ))}
          </div>
          <div className="account-picker-head">
            <div>
              <strong>选择{dayLabel}运营的账户</strong>
              <span>只显示由你负责的 {activePlatform.name} 账户，可多选。</span>
            </div>
            {selectedPlatformAccounts.length > 0 && <small>已选 {selectedPlatformAccounts.length} 个</small>}
          </div>

          {platformAccounts.length > 0 ? (
            <div className="account-picker">
              {platformAccounts.map((account) => {
                const selected = Boolean(socialMetrics[account.id]?.enabled);
                return (
                  <button
                    key={account.id}
                    className={selected ? "selected" : ""}
                    aria-pressed={selected}
                    aria-label={`${selected ? "取消选择" : "选择"}账户 ${account.name}`}
                    onClick={() => toggleSocialAccount(account.id)}
                  >
                    <i>{selected && <Check size={12} />}</i>
                    <span><strong>{account.name}</strong><small>{account.platform}</small></span>
                    <ChevronDown size={15} />
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="social-account-empty">
              <Link2 size={20} />
              <strong>你还没有负责这个平台的账户</strong>
              <span>先到账户台账中补充平台、账户名称和所属人。</span>
              <button className="secondary-button" onClick={() => setPage("socialAccounts")}>前往添加账户</button>
            </div>
          )}

          <div className="selected-account-forms">
            {selectedPlatformAccounts.map((account) => {
              const metric = socialMetrics[account.id] || {};
              return (
                <section className="social-account-entry" key={account.id}>
                  <div className="social-account-entry-head">
                    <div>
                      <span style={{ color: activePlatform.color }}>{activePlatform.short}</span>
                      <div><strong>{account.name}</strong><small>填写这个账户今天的数据</small></div>
                    </div>
                    <button onClick={() => toggleSocialAccount(account.id)} aria-label={`收起账户 ${account.name}`}><X size={15} /></button>
                  </div>
                  <div className="metric-fields">
                    {socialMetricFields.map((field) => (
                      <label key={field.key}>
                        <span>{field.label}</span>
                        <div>
                          <input
                            type="number"
                            min="0"
                            value={metric[field.key] ?? ""}
                            onChange={(event) => updateSocialMetric(account.id, field.key, event.target.value)}
                            aria-label={`${account.name} ${field.label}`}
                          />
                          <em>{field.unit}</em>
                        </div>
                      </label>
                    ))}
                  </div>
                  <div className="field social-note">
                    <label>补充说明</label>
                    <textarea
                      className="short"
                      value={metric.note || ""}
                      onChange={(event) => updateSocialMetric(account.id, "note", event.target.value)}
                      placeholder="这个账户今天有什么值得继续观察？"
                      aria-label={`${account.name} 补充说明`}
                    />
                  </div>
                </section>
              );
            })}
          </div>

          {selectedPlatformAccounts.length > 0 && (
            <div className="live-summary">
              <span><TrendingUp size={15} /> {activePlatform.name} 今日合计</span>
              <p>
                {selectedPlatformAccounts.length} 个账户发布 <strong>{summaryValue("posts")}</strong> 条内容，
                获得 <strong>{summaryValue("exposure").toLocaleString("zh-CN")}</strong> 次曝光，
                新增 <strong>{summaryValue("newFollowers")}</strong> 位粉丝。
              </p>
            </div>
          )}
        </aside>
      </div>

      <div className="action-bar">
        <div className="clear-entry-actions">
          {confirmClear ? (
            <>
              <span>{storedTodayEntry ? "清空并删除这天的已保存记录？可在回收站恢复。" : "清空当前页面？"}</span>
              <button type="button" className="clear-entry-confirm" onClick={clearEntryForm}>确认清空</button>
              <button type="button" className="clear-entry-cancel" onClick={() => setConfirmClear(false)}>取消</button>
            </>
          ) : (
            <button
              type="button"
              className="clear-entry-button"
              onClick={() => setConfirmClear(true)}
              disabled={!hasEditableContent}
            >
              <Trash2 size={15} /> 清空内容
            </button>
          )}
        </div>
        <div className="entry-save-actions">
          {hasTemporaryDraft && <small>已自动暂存，切换页面后可继续填写</small>}
          <div><button className="secondary-button" onClick={doSave}>保存草稿</button><button className="primary-button" onClick={doSubmit}><Send size={16} /> {isToday ? "更新今日进度" : "更新这天进度"}</button></div>
        </div>
      </div>
    </div>
  );
}

function AccessStatusScreen({ state, onRetry }) {
  const unavailable = state === "unavailable";
  return (
    <main className="access-status-page">
      <section className="access-status-card">
        <div className="access-status-mark">
          {unavailable ? <CloudOff size={24} /> : <LoaderCircle size={24} className="access-spinner" />}
        </div>
        <div>
          <strong>{unavailable ? "暂时无法确认这台设备" : "正在确认这台设备"}</strong>
          <span>
            {unavailable
              ? "检查网络后重新连接，不会影响已经保存的内容。"
              : "确认完成后会直接进入上次使用的成员页面。"}
          </span>
        </div>
        {unavailable && (
          <button type="button" className="secondary-button" onClick={onRetry}>
            <RotateCcw size={15} /> 重新连接
          </button>
        )}
      </section>
    </main>
  );
}

function MemberLogin({ onLogin, accessAuthorized, onAuthenticate, savedMemberId }) {
  const [name, setName] = useState(() => {
    const savedMember = loginProfiles.find(
      (member) => String(member.id) === String(savedMemberId || "")
    );
    return savedMember?.name || "";
  });
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const passwordInputRef = useRef(null);

  const chooseMember = (member) => {
    setName(member.name);
    setError("");
    if (!accessAuthorized) {
      window.setTimeout(() => passwordInputRef.current?.focus(), 0);
    }
  };

  const submitName = async (event) => {
    event.preventDefault();
    const normalizedName = name.trim();
    const matchedMember = loginProfiles.find((member) => member.name === normalizedName);
    if (!matchedMember) {
      setError("没有找到这个名字，请确认后重新输入。");
      return;
    }
    if (!accessAuthorized && !password) {
      setError("请输入团队访问密码。");
      passwordInputRef.current?.focus();
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      if (!accessAuthorized) await onAuthenticate(password);
      onLogin(matchedMember);
    } catch (submitError) {
      setError(submitError.message || "暂时无法验证，请稍后重试。");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="login-page">
      <section className="login-brand-panel">
        <div className="login-brand">
          <div className="brand-mark"><img className="brand-logo-image" src={teamLogo} alt="" /></div>
          <div><strong>跟进台</strong><span>有温度团队内部使用</span></div>
        </div>
        <div className="login-thesis">
          <span>每天只确认一件事</span>
          <h1>今天，事情向前走了吗？</h1>
          <p>记录真实推进、可见结果和需要的协作。这里不评价忙不忙，只帮助团队看见变化。</p>
        </div>
        <div className="login-continuity">
          <span>昨天计划</span><ArrowRight size={15} /><strong>今天结果</strong><ArrowRight size={15} /><span>明天动作</span>
        </div>
      </section>

      <section className="login-form-panel">
        <form className="login-form" onSubmit={submitName}>
          <div className="eyebrow"><span /> MEMBER ENTRY</div>
          <h2>{accessAuthorized ? "选择你的成员身份" : "先确认你是团队成员"}</h2>
          <p>
            {accessAuthorized
              ? "这台设备已经验证，可以直接选择成员进入。"
              : "首次在这台设备进入需要团队访问密码，验证后会长期记住。"}
          </p>
          <label htmlFor="member-name">你的名字</label>
          <div className={`name-input ${error ? "has-error" : ""}`}>
            <Users size={18} />
            <input
              id="member-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (error) setError("");
              }}
              placeholder="例如：火华"
              autoComplete="off"
              autoFocus
            />
          </div>
          {!accessAuthorized && (
            <>
              <label htmlFor="member-password" className="password-label">团队访问密码</label>
              <div className={`name-input password-input ${error ? "has-error" : ""}`}>
                <LockKeyhole size={18} />
                <input
                  ref={passwordInputRef}
                  id="member-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (error) setError("");
                  }}
                  placeholder="请输入团队统一密码"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="password-visibility"
                  onClick={() => setShowPassword((current) => !current)}
                  aria-label={showPassword ? "隐藏密码" : "显示密码"}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
              <div className="device-trust-note">
                <ShieldCheck size={15} />
                <span>验证只针对当前浏览器；换设备或清除浏览器数据后需要重新输入。</span>
              </div>
            </>
          )}
          {error && <span className="login-error"><AlertCircle size={14} /> {error}</span>}
          <button className="primary-button login-button" type="submit" disabled={submitting}>
            {submitting ? (
              <><LoaderCircle size={16} className="access-spinner" /> 正在验证</>
            ) : (
              <>{accessAuthorized ? "进入我的页面" : "验证并进入"} <ArrowRight size={16} /></>
            )}
          </button>
          <div className="member-hint">
            <div className="member-choice-head">
              <strong>直接选择成员</strong>
              <span>点击姓名后，再进入自己的填写页</span>
            </div>
            <div className="member-choice-grid">
              {members.map((member) => (
                <button
                  type="button"
                  key={member.id}
                  className={name === member.name ? "selected" : ""}
                  aria-pressed={name === member.name}
                  onClick={() => chooseMember(member)}
                >
                  <Avatar member={member} small />
                  <span className="member-choice-copy">
                    <strong>{member.name}</strong>
                    <small>填写每日进度</small>
                  </span>
                  {name === member.name && <Check size={13} />}
                </button>
              ))}
            </div>
            <button
              type="button"
              className={`observer-choice ${name === observerMember.name ? "selected" : ""}`}
              aria-pressed={name === observerMember.name}
              onClick={() => chooseMember(observerMember)}
            >
              <Avatar member={observerMember} small />
              <span className="member-choice-copy"><strong>思考中</strong><small>查看仪表盘与历史记录，不参与每日填写</small></span>
              {name === observerMember.name ? <Check size={14} /> : <Settings size={14} />}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}

function SocialAccountsPage({ accounts, setAccounts, currentMember }) {
  const emptyAccountForm = {
    platform: socialAccountPlatforms[0],
    name: "",
    owner: members[0].name,
    url: "",
  };
  const [query, setQuery] = useState("");
  const [platformFilter, setPlatformFilter] = useState("全部平台");
  const [ownerFilter, setOwnerFilter] = useState("全部成员");
  const [showForm, setShowForm] = useState(false);
  const [editingAccountId, setEditingAccountId] = useState(null);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState(emptyAccountForm);

  const filteredAccounts = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return accounts.filter((account) => {
      const matchesQuery =
        !normalizedQuery ||
        account.name.toLowerCase().includes(normalizedQuery) ||
        account.platform.toLowerCase().includes(normalizedQuery) ||
        account.owner.toLowerCase().includes(normalizedQuery);
      const matchesPlatform = platformFilter === "全部平台" || account.platform === platformFilter;
      const matchesOwner = ownerFilter === "全部成员" || account.owner === ownerFilter;
      return matchesQuery && matchesPlatform && matchesOwner;
    });
  }, [accounts, ownerFilter, platformFilter, query]);

  const platformCount = new Set(accounts.map((account) => account.platform)).size;
  const ownerCount = new Set(accounts.map((account) => account.owner)).size;

  const closeForm = () => {
    setShowForm(false);
    setEditingAccountId(null);
    setForm(emptyAccountForm);
    setFormError("");
  };

  const startAddingAccount = () => {
    setEditingAccountId(null);
    setForm(emptyAccountForm);
    setFormError("");
    setShowForm(true);
  };

  const startEditingAccount = (account) => {
    setEditingAccountId(account.id);
    setForm({
      platform: account.platform,
      name: account.name,
      owner: account.owner,
      url: account.url,
    });
    setFormError("");
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const saveAccount = async (event) => {
    event.preventDefault();
    const name = form.name.trim();
    const rawUrl = form.url.trim();
    if (!name || !rawUrl) {
      setFormError("请填写账户名称和账户链接。");
      return;
    }
    const normalizedUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    try {
      new URL(normalizedUrl);
    } catch {
      setFormError("账户链接格式不正确，请填写完整的网址。");
      return;
    }
    const timestamp = new Date().toISOString();
    const existingAccount = editingAccountId
      ? accounts.find((account) => account.id === editingAccountId)
      : null;
    const account = {
      ...(existingAccount || {}),
      id: existingAccount?.id || `account-${Date.now()}`,
      platform: form.platform,
      name,
      owner: form.owner,
      url: normalizedUrl,
      createdAt: existingAccount?.createdAt || timestamp,
      updatedAt: timestamp,
      revision: Number(existingAccount?.revision || 0),
    };
    setAccounts((current) =>
      existingAccount
        ? current.map((item) => item.id === account.id ? account : item)
        : [...current, account]
    );
    if (isSupabaseConfigured) {
      await enqueueOperation("save_social_account", account, {
        expectedRevision: Number(existingAccount?.revision || 0),
        actorMemberId: currentMember.id,
        dedupeKey: `social:${account.id}`,
      });
    }
    closeForm();
  };

  const removeAccount = async (account) => {
    if (window.confirm(`确认删除“${account.name}”吗？`)) {
      setAccounts((current) => current.filter((item) => item.id !== account.id));
      if (isSupabaseConfigured) {
        await enqueueOperation("set_entity_deleted", {
          entityType: "social_account",
          entityKey: String(account.id),
          actorMemberId: currentMember.id,
          expectedRevision: Number(account.revision || 0),
        }, { dedupeKey: `delete:social:${account.id}` });
      }
    }
  };

  return (
    <div className="page social-accounts-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow"><span /> SOCIAL ACCOUNTS</div>
          <h1>团队的自媒体账户</h1>
          <p>把平台、账户、负责人和入口放在同一处，找账号不再依赖临时询问。</p>
        </div>
        <button className="primary-button" onClick={showForm ? closeForm : startAddingAccount}>
          {showForm ? <X size={16} /> : <Plus size={16} />}
          {showForm ? (editingAccountId ? "取消编辑" : "取消添加") : "添加账户"}
        </button>
      </div>

      <section className="account-overview">
        <div><span>账户总数</span><strong>{accounts.length}</strong><small>个账户</small></div>
        <div><span>覆盖平台</span><strong>{platformCount}</strong><small>个平台</small></div>
        <div><span>账户负责人</span><strong>{ownerCount}</strong><small>位成员</small></div>
        <p><Link2 size={17} /> 账户入口统一维护后，成员可以从这里直接前往对应平台。</p>
      </section>

      {showForm && (
        <form className="account-form section-card" onSubmit={saveAccount}>
          <div className="account-form-head">
            <div>
              <strong>{editingAccountId ? "编辑自媒体账户" : "添加一个自媒体账户"}</strong>
              <span>{editingAccountId ? "保存后会更新原账户，并保留已有数据关联。" : "保存后会同步到团队共享数据库。"}</span>
            </div>
          </div>
          <div className="account-form-fields">
            <label>
              <span>平台</span>
              <select value={form.platform} onChange={(event) => setForm({ ...form, platform: event.target.value })}>
                {socialAccountPlatforms.map((platform) => <option key={platform}>{platform}</option>)}
              </select>
            </label>
            <label>
              <span>账户名称</span>
              <input
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                placeholder="填写平台上的账户名称"
              />
            </label>
            <label>
              <span>所属人</span>
              <select value={form.owner} onChange={(event) => setForm({ ...form, owner: event.target.value })}>
                {members.map((member) => <option key={member.id}>{member.name}</option>)}
              </select>
            </label>
            <label>
              <span>账户链接</span>
              <input
                value={form.url}
                onChange={(event) => setForm({ ...form, url: event.target.value })}
                placeholder="https://"
              />
            </label>
          </div>
          <div className="account-form-actions">
            {formError && <span className="account-form-error"><AlertCircle size={14} /> {formError}</span>}
            <button className="primary-button" type="submit">{editingAccountId ? "保存修改" : "保存账户"}</button>
          </div>
        </form>
      )}

      <section className="section-card account-directory">
        <div className="account-tools">
          <div className="search-box">
            <Search size={16} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索账户、平台或负责人" />
          </div>
          <label>
            <select value={platformFilter} onChange={(event) => setPlatformFilter(event.target.value)}>
              <option>全部平台</option>
              {socialAccountPlatforms.map((platform) => <option key={platform}>{platform}</option>)}
            </select>
            <ChevronDown size={14} />
          </label>
          <label>
            <select value={ownerFilter} onChange={(event) => setOwnerFilter(event.target.value)}>
              <option>全部成员</option>
              {members.map((member) => <option key={member.id}>{member.name}</option>)}
            </select>
            <ChevronDown size={14} />
          </label>
        </div>

        <div className="account-table">
          <div className="account-head">
            <span>平台</span><span>账户名称</span><span>所属人</span><span>账户链接</span><span>操作</span>
          </div>
          {filteredAccounts.length > 0 ? filteredAccounts.map((account) => {
            const owner = members.find((member) => member.name === account.owner) || members[0];
            return (
              <div className="account-row" key={account.id}>
                <span><i className={`account-platform platform-${account.platform.replace(/[^a-zA-Z]/g, "").toLowerCase() || "cn"}`}>{account.platform === "X / Twitter" ? "𝕏" : account.platform.slice(0, 1)}</i>{account.platform}</span>
                <strong className="account-name">{account.name}</strong>
                <span className="account-owner"><Avatar member={owner} small />{account.owner}</span>
                <a href={account.url} target="_blank" rel="noreferrer">
                  <span>{account.url.replace(/^https?:\/\//, "").replace(/\/$/, "")}</span>
                  <ExternalLink size={14} />
                </a>
                <div className="account-actions">
                  <button className="account-edit" onClick={() => startEditingAccount(account)} aria-label={`编辑${account.name}`}>
                    <PenLine size={14} />
                  </button>
                  <button className="account-delete" onClick={() => removeAccount(account)} aria-label={`删除${account.name}`}>
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            );
          }) : (
            <div className="account-empty">
              <Search size={22} />
              <strong>没有找到符合条件的账户</strong>
              <span>调整搜索词或筛选条件后再试。</span>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function LongTermDetail({ item, entries, currentMember, onClose }) {
  const [auditHistory, setAuditHistory] = useState([]);
  useEffect(() => {
    getAuditHistory({
      entityType: "long_term_item",
      entityKey: item.id,
      viewerMemberId: currentMember.id,
    }).then(setAuditHistory).catch(() => setAuditHistory([]));
  }, [item.id, currentMember.id]);
  const activity = entries
    .filter(isEntryConfirmed)
    .flatMap((entry) => getEntryProjectUpdates(entry)
      .filter((update) => update.longTermItemId === item.id)
      .map((update) => ({
        ...update,
        date: entry.date,
        member: members.find((member) => String(member.id) === String(entry.memberId)),
      })))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const contributors = [...new Map(activity.filter((record) => record.member).map((record) => [record.member.id, record.member])).values()];
  const area = longTermAreas.find((record) => record.id === item.areaId);
  return (
    <div className="modal-layer">
      <aside className="long-term-detail">
        <header>
          <div><span>{area?.name || "长期事项"}</span><h2>{item.title}</h2></div>
          <button onClick={onClose} aria-label="关闭事项详情"><X size={18} /></button>
        </header>
        <section className="long-term-detail-summary">
          <div><span>当前版本</span><strong>{item.currentVersion || "未标注"}</strong></div>
          <div><span>版本状态</span><strong>{item.versionStatus || "未标注"}</strong></div>
          <div><span>参与成员</span><strong>{contributors.length} 人</strong></div>
        </section>
        <section className="detail-focus"><span>当前重点</span><p>{item.currentFocus || "尚未填写当前重点。"}</p></section>
        <section className="project-timeline">
          <div className="detail-section-head"><strong>成员推进时间线</strong><span>{activity.length} 次推进</span></div>
          {activity.length ? activity.map((record, index) => (
            <article key={`${record.date}-${record.id}-${index}`}>
              <Avatar member={record.member || observerMember} small />
              <div><strong>{record.member?.name || "未知成员"} · {formatShortDate(record.date)}</strong><p>{record.content}</p></div>
            </article>
          )) : <p className="drawer-empty-text">还没有成员关联推进。</p>}
        </section>
        <section className="project-change-history">
          <div className="detail-section-head"><strong>版本变更</strong><span>{auditHistory.length} 条</span></div>
          {auditHistory.length ? auditHistory.map((event) => (
            <article key={event.id}>
              <strong>{loginProfiles.find((record) => String(record.id) === String(event.actor_member_id))?.name || "团队成员"}</strong>
              <span>{event.changed_fields?.join("、") || "保存事项"}</span>
              <small>{new Date(event.created_at).toLocaleString("zh-CN")}</small>
            </article>
          )) : <p className="drawer-empty-text">暂无变更记录。</p>}
        </section>
      </aside>
    </div>
  );
}

function LongTermPage({ items, setItems, currentMember, entries }) {
  const todayKey = formatDateKey(new Date());
  const makeEmptyForm = () => ({
    areaId: longTermAreas[0].id,
    title: "",
    startDate: todayKey,
    targetDate: "",
    currentVersion: "",
    versionStatus: "待开发",
    currentFocus: "",
  });
  const [showForm, setShowForm] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState(makeEmptyForm);
  const [selectedAreaId, setSelectedAreaId] = useState("all");
  const [selectedItem, setSelectedItem] = useState(null);
  const [versionDrafts, setVersionDrafts] = useState({});
  const visibleAreas =
    selectedAreaId === "all"
      ? longTermAreas
      : longTermAreas.filter((area) => area.id === selectedAreaId);

  const toggleAddForm = () => {
    if (showForm) {
      setShowForm(false);
      return;
    }
    setForm({
      ...makeEmptyForm(),
      areaId: selectedAreaId === "all" ? longTermAreas[0].id : selectedAreaId,
    });
    setShowForm(true);
  };

  const addItem = async (event) => {
    event.preventDefault();
    const title = form.title.trim();
    if (!title) {
      setFormError("请填写具体事项名称。");
      return;
    }
    const timestamp = new Date().toISOString();
    const item = {
      ...form,
      title,
      id: `long-term-${Date.now()}`,
      createdBy: currentMember.id,
      createdAt: timestamp,
      updatedAt: timestamp,
      revision: 0,
    };
    setItems((current) => [item, ...current]);
    if (isSupabaseConfigured) {
      await enqueueOperation("save_long_term_item", item, {
        expectedRevision: 0,
        actorMemberId: currentMember.id,
        dedupeKey: `long-term:${item.id}`,
      });
    }
    setForm(makeEmptyForm());
    setFormError("");
    setShowForm(false);
  };

  const saveVersion = (item) => {
    const draft = versionDrafts[item.id] || {
      currentVersion: item.currentVersion || "",
      versionStatus: item.versionStatus || "未标注",
      broadcast: false,
    };
    const hasChanges =
      draft.currentVersion.trim() !== (item.currentVersion || "").trim() ||
      draft.versionStatus !== (item.versionStatus || "未标注");
    if (!hasChanges) return;
    setItems((current) => {
      let updatedItem = null;
      let previousRevision = 0;
      const next = current.map((record) => {
        if (record.id !== item.id) return record;
        previousRevision = Number(record.revision || 0);
        updatedItem = {
          ...record,
          currentVersion: draft.currentVersion.trim(),
          versionStatus: draft.versionStatus,
          updatedAt: new Date().toISOString(),
        };
        return updatedItem;
      });
      if (updatedItem && isSupabaseConfigured) {
        enqueueOperation("save_long_term_item", updatedItem, {
          expectedRevision: previousRevision,
          actorMemberId: currentMember.id,
          broadcast: draft.broadcast,
          dedupeKey: `long-term:${updatedItem.id}`,
        });
      }
      return next;
    });
    setVersionDrafts((current) => ({
      ...current,
      [item.id]: {
        currentVersion: draft.currentVersion.trim(),
        versionStatus: draft.versionStatus,
        broadcast: false,
      },
    }));
  };

  const removeItem = async (item) => {
    if (window.confirm(`确认删除长期事项“${item.title}”吗？已有的每日推进记录仍会保留。`)) {
      setItems((current) => current.filter((record) => record.id !== item.id));
      if (isSupabaseConfigured) {
        await enqueueOperation("set_entity_deleted", {
          entityType: "long_term_item",
          entityKey: String(item.id),
          actorMemberId: currentMember.id,
          expectedRevision: Number(item.revision || 0),
        }, { dedupeKey: `delete:long-term:${item.id}` });
      }
    }
  };

  const getItemActivity = (itemId) =>
    entries
      .filter(isEntryConfirmed)
      .flatMap((entry) =>
        getEntryProjectUpdates(entry)
          .filter((update) => update.longTermItemId === itemId)
          .map((update) => ({
            ...update,
            member: members.find((member) => String(member.id) === String(entry.memberId)),
            date: entry.date,
            updatedAt: entry.updatedAt,
          }))
      )
      .sort((first, second) => String(second.updatedAt).localeCompare(String(first.updatedAt)));

  return (
    <div className="page long-term-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow"><span /> FOUR WORK DOMAINS</div>
          <h1>所有日常推进，都回到一件长期的事</h1>
          <p>四大板块固定，具体事项由团队补充；每个人的每日记录共同推动同一事项向前。</p>
        </div>
        <button className="primary-button" onClick={toggleAddForm}>
          {showForm ? <X size={16} /> : <Plus size={16} />}
          {showForm ? "取消添加" : "添加具体事项"}
        </button>
      </div>

      <section className={`work-domain-grid ${selectedAreaId !== "all" ? "has-domain-filter" : ""}`}>
        {longTermAreas.map((area) => {
          const areaItems = items.filter((item) => item.areaId === area.id);
          const developingCount = areaItems.filter((item) => item.versionStatus === "开发中").length;
          const isSelected = selectedAreaId === area.id;
          return (
            <button
              type="button"
              key={area.id}
              className={`work-domain-card domain-${area.id} ${isSelected ? "selected" : ""}`}
              aria-pressed={isSelected}
              aria-label={`${isSelected ? "取消筛选" : "只看"}${area.name}事项`}
              onClick={() => setSelectedAreaId((current) => current === area.id ? "all" : area.id)}
            >
              <i>{area.mark}</i>
              <div><span>{area.description}</span><h2>{area.name}</h2></div>
              <strong>{developingCount}<small> / {areaItems.length} 项开发中</small></strong>
              <em>{isSelected ? <><Check size={12} /> 正在查看</> : "查看事项"}</em>
            </button>
          );
        })}
      </section>

      {showForm && (
        <form className="long-term-form section-card" onSubmit={addItem}>
          <div className="long-term-form-head">
            <div><strong>在四大板块下添加具体事项</strong><span>例如掼蛋、冥想与心理、日常更新；事项建立后，所有成员都可以在日报中选择。</span></div>
          </div>
          <div className="long-term-form-grid">
            <label>
              <span>所属板块</span>
              <select value={form.areaId} onChange={(event) => setForm({ ...form, areaId: event.target.value })}>
                {longTermAreas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}
              </select>
            </label>
            <label className="wide">
              <span>具体事项名称</span>
              <input
                value={form.title}
                onChange={(event) => setForm({ ...form, title: event.target.value })}
                placeholder="例如：掼蛋、整体框架重构、冥想与心理"
              />
            </label>
            <label>
              <span>版本状态</span>
              <select value={form.versionStatus} onChange={(event) => setForm({ ...form, versionStatus: event.target.value })}>
                {longTermVersionStatuses.map((status) => <option key={status}>{status}</option>)}
              </select>
            </label>
            <label>
              <span>当前版本</span>
              <input
                value={form.currentVersion}
                onChange={(event) => setForm({ ...form, currentVersion: event.target.value })}
                placeholder="例如：尚未发布、v0.2"
              />
            </label>
            <label>
              <span>开始日期</span>
              <input type="date" value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} />
            </label>
            <label>
              <span>目标日期</span>
              <input type="date" value={form.targetDate} onChange={(event) => setForm({ ...form, targetDate: event.target.value })} />
            </label>
            <label className="wide">
              <span>当前重点</span>
              <input
                value={form.currentFocus}
                onChange={(event) => setForm({ ...form, currentFocus: event.target.value })}
                placeholder="这件事现在最需要推动什么"
              />
            </label>
          </div>
          <div className="long-term-form-actions">
            {formError && <span><AlertCircle size={14} /> {formError}</span>}
            <button className="primary-button" type="submit">保存具体事项</button>
          </div>
        </form>
      )}

      <div className="work-domain-sections">
        {visibleAreas.map((area) => {
          const areaItems = items.filter((item) => item.areaId === area.id);
          return (
            <section className="work-domain-section section-card" key={area.id}>
              <div className="work-domain-heading">
                <div><i>{area.mark}</i><span><strong>{area.name}</strong><small>{area.description}</small></span></div>
                <button
                  className="secondary-button"
                  onClick={() => {
                    setForm({ ...makeEmptyForm(), areaId: area.id });
                    setShowForm(true);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  <Plus size={14} /> 添加事项
                </button>
              </div>
              <div className="domain-item-list">
                {areaItems.length ? areaItems.map((item) => {
                  const activity = getItemActivity(item.id);
                  const contributors = [...new Map(activity.filter((record) => record.member).map((record) => [record.member.id, record.member])).values()];
                  const latest = activity[0];
                  const todayActivity = activity.filter((record) => record.date === todayKey);
                  const versionStatus = item.versionStatus || "未标注";
                  const versionDraft = versionDrafts[item.id] || {
                    itemId: item.id,
                    currentVersion: item.currentVersion || "",
                    versionStatus,
                    broadcast: false,
                  };
                  const versionChanged =
                    versionDraft.currentVersion.trim() !== (item.currentVersion || "").trim() ||
                    versionDraft.versionStatus !== versionStatus;
                  const isOverdue = item.targetDate && item.targetDate < todayKey && versionStatus !== "已上线";
                  return (
                    <article className="domain-item" key={item.id}>
                      <div className="domain-item-copy">
                        <div className="domain-item-kicker">
                          <span className={`status ${statusClass[versionStatus] || "gray"}`}>{versionStatus}</span>
                          <small>{item.currentVersion?.trim() || "版本未标注"}</small>
                        </div>
                        <button className="domain-item-title" onClick={() => setSelectedItem(item)}>
                          <h3>{item.title}</h3><ChevronRight size={15} />
                        </button>
                        <p>{latest ? `${latest.member?.name || "成员"}：${latest.content}` : item.currentFocus || "还没有成员提交推进记录。"}</p>
                        <div className="domain-item-meta">
                          <span className={isOverdue ? "overdue" : ""}><CalendarDays size={13} /> {item.targetDate ? `${formatShortDate(item.targetDate)} 目标` : "未设目标日期"}</span>
                          <span>{contributors.length} 位成员有推进记录</span>
                          <div>{contributors.slice(0, 4).map((member) => <Avatar key={member.id} member={member} small />)}</div>
                        </div>
                        <div className="today-item-progress">
                          <div><strong>今日推进</strong><span>{todayActivity.length} 条</span></div>
                          {todayActivity.length ? todayActivity.map((record, index) => (
                            <article key={`${record.member?.id || "member"}-${record.id}-${index}`}>
                              <Avatar member={record.member || observerMember} small />
                              <p><strong>{record.member?.name || "成员"}</strong>{record.content}</p>
                            </article>
                          )) : <p className="today-item-empty">今天还没有成员推进这个事项。</p>}
                        </div>
                      </div>
                      <div className="version-editor">
                        <div className="version-editor-heading">
                          <div><strong>版本更新</strong><span>仅在版本发生变化时保存</span></div>
                          <span className={`status ${statusClass[versionStatus] || "gray"}`}>{versionStatus}</span>
                        </div>
                        <div className="long-term-controls">
                          <label>
                            <span>当前版本</span>
                            <input
                              value={versionDraft.currentVersion}
                              onChange={(event) => setVersionDrafts((current) => ({
                                ...current,
                                [item.id]: { ...versionDraft, itemId: item.id, currentVersion: event.target.value },
                              }))}
                              placeholder="尚未发布 / v0.2"
                            />
                          </label>
                          <label>
                            <span>版本状态</span>
                            <select
                              value={versionDraft.versionStatus}
                              onChange={(event) => setVersionDrafts((current) => ({
                                ...current,
                                [item.id]: { ...versionDraft, itemId: item.id, versionStatus: event.target.value },
                              }))}
                            >
                              {longTermVersionStatuses.map((status) => <option key={status}>{status}</option>)}
                            </select>
                          </label>
                          <div className="version-editor-actions">
                            <label className="version-broadcast">
                              <input
                                type="checkbox"
                                checked={versionDraft.broadcast}
                                onChange={(event) => setVersionDrafts((current) => ({
                                  ...current,
                                  [item.id]: { ...versionDraft, itemId: item.id, broadcast: event.target.checked },
                                }))}
                              />
                              <span><Send size={12} /> 通知所有人</span>
                            </label>
                            <div>
                              <button
                                type="button"
                                className="save-version-button"
                                disabled={!versionChanged}
                                onClick={() => saveVersion(item)}
                              >
                                保存版本
                              </button>
                              <button className="account-delete" onClick={() => removeItem(item)} aria-label={`删除${item.title}`}>
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                }) : (
                  <div className="domain-empty"><span>这个板块还没有具体事项。</span><button onClick={() => { setForm({ ...makeEmptyForm(), areaId: area.id }); setShowForm(true); }}>添加第一项</button></div>
                )}
              </div>
            </section>
          );
        })}
      </div>
      {selectedItem && (
        <LongTermDetail
          item={items.find((item) => item.id === selectedItem.id) || selectedItem}
          entries={entries}
          currentMember={currentMember}
          onClose={() => setSelectedItem(null)}
        />
      )}
    </div>
  );
}

const formatAnalyticsNumber = (value) => Number(value || 0).toLocaleString("zh-CN");

const formatAnalyticsDuration = (seconds) => {
  const totalSeconds = Math.max(0, Math.round(Number(seconds || 0)));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const remainingSeconds = totalSeconds % 60;
  return hours > 0
    ? `${hours}时${String(minutes).padStart(2, "0")}分`
    : `${minutes}分${String(remainingSeconds).padStart(2, "0")}秒`;
};

function WebsiteAnalyticsPage() {
  const [metrics, setMetrics] = useState([]);
  const [rangeMode, setRangeMode] = useState("7");
  const [detailDays, setDetailDays] = useState(15);
  const [chartMode, setChartMode] = useState("traffic");
  const [loadState, setLoadState] = useState("loading");
  const [errorMessage, setErrorMessage] = useState("");

  const loadMetrics = async ({ quiet = false } = {}) => {
    if (!isSupabaseConfigured) {
      setLoadState("error");
      setErrorMessage("云端数据服务尚未配置。");
      return;
    }
    if (!quiet) setLoadState("loading");
    try {
      const rows = await fetchWebsiteMetrics({ days: 30 });
      setMetrics(rows);
      setLoadState("ready");
      setErrorMessage("");
    } catch (error) {
      setLoadState("error");
      setErrorMessage(error?.message || "网站数据读取失败，请稍后重试。");
    }
  };

  useEffect(() => {
    loadMetrics();
    const unsubscribe = subscribeToWebsiteMetrics(
      () => loadMetrics({ quiet: true }),
      (status) => {
        if (status === "CHANNEL_ERROR") setErrorMessage("实时数据连接暂时中断，页面会在重新打开时补拉。");
      }
    );
    const handleFocus = () => loadMetrics({ quiet: true });
    window.addEventListener("focus", handleFocus);
    return () => {
      unsubscribe();
      window.removeEventListener("focus", handleFocus);
    };
  }, []);

  const yesterdayKey = useMemo(() => {
    const date = new Date();
    date.setDate(date.getDate() - 1);
    return formatDateKey(date);
  }, []);
  const todayKey = useMemo(() => formatDateKey(new Date()), []);
  const visibleMetrics = useMemo(
    () => rangeMode === "today"
      ? metrics.filter((row) => row.date === todayKey)
      : rangeMode === "yesterday"
        ? metrics.filter((row) => row.date === yesterdayKey)
        : metrics.slice(-Number(rangeMode)),
    [metrics, rangeMode, todayKey, yesterdayKey]
  );
  const rangeLabel = rangeMode === "today" ? "今天" : rangeMode === "yesterday" ? "昨天" : `最近 ${rangeMode} 天`;
  const isSingleDayRange = rangeMode === "today" || rangeMode === "yesterday";
  const rangeSummary = useMemo(() => {
    const count = visibleMetrics.length;
    const sum = (key) => visibleMetrics.reduce((total, row) => total + Number(row[key] || 0), 0);
    const average = (key) => count
      ? visibleMetrics.reduce((total, row) => total + Number(row[key] || 0), 0) / count
      : 0;
    return {
      pv: sum("pv"),
      uv: isSingleDayRange ? sum("uv") : Math.round(average("uv")),
      ipCount: isSingleDayRange ? sum("ipCount") : Math.round(average("ipCount")),
      sessionCount: sum("sessionCount"),
      bounceRate: average("bounceRate"),
      avgDurationSeconds: average("avgDurationSeconds"),
      registrationCount: sum("registrationCount"),
      conversionCount: sum("conversionCount"),
    };
  }, [visibleMetrics, isSingleDayRange]);
  const detailMetrics = useMemo(() => metrics.slice(-detailDays), [metrics, detailDays]);
  const productRankings = useMemo(() => {
    const products = new Map();
    const readStepValue = (step) => Number(
      step?.uv ?? step?.users ?? step?.userCount ?? step?.count ?? step?.eventCount ?? step?.events ?? 0
    ) || 0;
    visibleMetrics.forEach((row) => {
      const funnels = Array.isArray(row.rawPayload?.funnels) ? row.rawPayload.funnels : [];
      funnels.forEach((funnel) => {
        const name = funnel.productName || funnel.name || funnel.productSlug || funnel.slug || "未命名产品";
        const key = String(funnel.productId || funnel.productSlug || name);
        const steps = Array.isArray(funnel.steps) ? funnel.steps : [];
        const entered = readStepValue(steps[0]) || Number(funnel.enteredUv || funnel.totalUv || 0);
        const completed = readStepValue(steps.at(-1)) || Number(funnel.completedUv || funnel.completionUv || 0);
        const current = products.get(key) || { key, name, entered: 0, completed: 0 };
        current.entered += entered;
        current.completed += completed;
        products.set(key, current);
      });
    });
    return [...products.values()]
      .map((item) => ({
        ...item,
        conversionRate: item.entered ? Math.min(100, (item.completed / item.entered) * 100) : 0,
      }))
      .sort((a, b) => b.completed - a.completed || b.entered - a.entered)
      .slice(0, 10);
  }, [visibleMetrics]);
  const productRankMax = Math.max(1, ...productRankings.map((item) => item.completed || item.entered));
  const chartData = useMemo(
    () => visibleMetrics.map((row) => ({
      ...row,
      label: `${Number(row.date.slice(5, 7))}/${Number(row.date.slice(8, 10))}`,
      bounceRatePercent: Number((row.bounceRate * 100).toFixed(1)),
      avgDurationMinutes: Number((row.avgDurationSeconds / 60).toFixed(1)),
    })),
    [visibleMetrics]
  );
  const latest = metrics.at(-1);
  const chartDefinitions = {
    traffic: [
      { key: "pv", label: "浏览量 PV", color: "#3f5547", axis: "left" },
      { key: "uv", label: "访客数 UV", color: "#d36c47", axis: "left" },
      { key: "ipCount", label: "IP 数", color: "#6b7f9f", axis: "left" },
    ],
    quality: [
      { key: "bounceRatePercent", label: "跳出率", color: "#d36c47", axis: "left", unit: "%" },
      { key: "avgDurationMinutes", label: "平均访问分钟", color: "#3f5547", axis: "right", unit: " 分" },
    ],
    conversion: [
      { key: "registrationCount", label: "注册人数", color: "#3f5547", axis: "left" },
      { key: "conversionCount", label: "转化次数", color: "#d36c47", axis: "left" },
    ],
  };
  const activeLines = chartDefinitions[chartMode];

  const renderContent = () => {
    if (loadState === "loading") {
      return (
        <div className="website-loading" aria-live="polite">
          <div className="website-loading-row" />
          <div className="website-loading-chart" />
        </div>
      );
    }
    if (loadState === "error" && !metrics.length) {
      return (
        <section className="website-state-card" role="alert">
          <AlertCircle size={22} />
          <div>
            <strong>暂时无法读取网站数据</strong>
            <p>{errorMessage}</p>
          </div>
          <button type="button" onClick={() => loadMetrics()}><RotateCcw size={16} />重新读取</button>
        </section>
      );
    }
    if (!metrics.length) {
      return (
        <section className="website-state-card">
          <BarChart3 size={22} />
          <div>
            <strong>还没有网站日指标</strong>
            <p>服务端完成第一次同步后，这里会自动出现趋势和每日明细。</p>
          </div>
        </section>
      );
    }

    return (
      <>
        <section className="website-primary-metrics" aria-label={`${rangeLabel}网站指标`}>
          {[
            { label: isSingleDayRange ? `${rangeLabel}浏览量 PV` : `${rangeLabel}累计 PV`, value: formatAnalyticsNumber(rangeSummary.pv), note: "页面被浏览的总次数" },
            { label: isSingleDayRange ? `${rangeLabel}访客数 UV` : `${rangeLabel}日均 UV`, value: formatAnalyticsNumber(rangeSummary.uv), note: isSingleDayRange ? "当天去重访问人数" : "按天观察访客规模" },
            { label: `${rangeLabel}注册人数`, value: formatAnalyticsNumber(rangeSummary.registrationCount), note: "所选范围完成注册的人数" },
            { label: `${rangeLabel}转化次数`, value: formatAnalyticsNumber(rangeSummary.conversionCount), note: "所选范围的兼容转化次数" },
          ].map((item) => (
            <article key={item.label}>
              <span>{item.label}</span>
              <strong>{item.value}</strong>
              <p>{item.note}</p>
            </article>
          ))}
        </section>

        <section className="website-secondary-metrics section-card">
          <div><span>{isSingleDayRange ? "IP 数" : "日均 IP"}</span><strong>{formatAnalyticsNumber(rangeSummary.ipCount)}</strong></div>
          <div><span>{isSingleDayRange ? "会话数" : "会话总数"}</span><strong>{formatAnalyticsNumber(rangeSummary.sessionCount)}</strong></div>
          <div><span>平均跳出率</span><strong>{(rangeSummary.bounceRate * 100).toFixed(1)}%</strong></div>
          <div><span>平均访问时长</span><strong>{formatAnalyticsDuration(rangeSummary.avgDurationSeconds)}</strong></div>
        </section>

        <section className="website-chart-card section-card">
          <div className="website-chart-heading">
            <div>
              <h2>指标趋势</h2>
              <p>按北京自然日汇总，可切换观察访问、质量和转化。</p>
            </div>
            <div className="website-chart-actions">
              <div className="segmented" aria-label="趋势指标">
                {[
                  ["traffic", "访问"],
                  ["quality", "质量"],
                  ["conversion", "转化"],
                ].map(([key, label]) => (
                  <button key={key} type="button" className={chartMode === key ? "active" : ""} onClick={() => setChartMode(key)}>{label}</button>
                ))}
              </div>
            </div>
          </div>
          <div className="website-chart" role="img" aria-label={`${rangeLabel}网站数据折线图`}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 14, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#e2e5df" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: "#727a73", fontSize: 12 }} tickLine={false} axisLine={false} />
                <YAxis yAxisId="left" tick={{ fill: "#727a73", fontSize: 12 }} tickLine={false} axisLine={false} width={48} />
                {activeLines.some((line) => line.axis === "right") && (
                  <YAxis yAxisId="right" orientation="right" tick={{ fill: "#727a73", fontSize: 12 }} tickLine={false} axisLine={false} width={48} />
                )}
                <Tooltip
                  contentStyle={{ border: "1px solid #d9ddd7", borderRadius: 10, boxShadow: "0 12px 30px rgba(47, 57, 50, .1)" }}
                  labelStyle={{ color: "#263129", fontWeight: 700, marginBottom: 6 }}
                  formatter={(value, name) => {
                    const suffix = name === "跳出率" ? "%" : name === "平均访问分钟" ? " 分" : "";
                    return [`${formatAnalyticsNumber(value)}${suffix}`, name];
                  }}
                />
                <Legend iconType="line" wrapperStyle={{ fontSize: 12, paddingTop: 10 }} />
                {activeLines.map((line) => (
                  <Line
                    key={line.key}
                    yAxisId={line.axis}
                    type="monotone"
                    dataKey={line.key}
                    name={line.label}
                    stroke={line.color}
                    strokeWidth={2.5}
                    dot={{ r: 2.5, fill: line.color, strokeWidth: 0 }}
                    activeDot={{ r: 5, strokeWidth: 2, stroke: "#fff" }}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        <div className="website-insights-grid">
          <section className="website-product-card section-card">
            <div className="section-heading compact">
              <div>
                <h2>产品数值排行</h2>
                <p>按{rangeLabel}产品漏斗完成量排序。</p>
              </div>
            </div>
            {productRankings.length ? (
              <div className="website-product-ranking">
                {productRankings.map((item, index) => (
                  <article key={item.key}>
                    <span className="product-rank-number">{String(index + 1).padStart(2, "0")}</span>
                    <div className="product-rank-copy">
                      <div><strong>{item.name}</strong><span>{item.conversionRate.toFixed(1)}%</span></div>
                      <div className="product-rank-track"><i style={{ width: `${Math.max(4, ((item.completed || item.entered) / productRankMax) * 100)}%` }} /></div>
                      <p>进入 {formatAnalyticsNumber(item.entered)} · 完成 {formatAnalyticsNumber(item.completed)}</p>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="website-product-empty">
                <Target size={22} />
                <strong>所选范围暂无产品漏斗数据</strong>
                <span>产品产生访问或完成记录后，会按真实数值出现在这里。</span>
              </div>
            )}
          </section>

          <section className="website-table-card section-card">
            <div className="section-heading compact website-detail-heading">
              <div>
                <h2>每日明细</h2>
                <p>默认最近 15 天，可单独切换查看范围。</p>
              </div>
              <div className="segmented" aria-label="每日明细范围">
                {[7, 15, 30].map((days) => (
                  <button key={days} type="button" className={detailDays === days ? "active" : ""} onClick={() => setDetailDays(days)}>{days} 天</button>
                ))}
              </div>
            </div>
            <div className="website-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>日期</th><th>访问</th><th>质量</th><th>增长</th>
                  </tr>
                </thead>
                <tbody>
                  {[...detailMetrics].reverse().map((row) => (
                    <tr key={row.date}>
                      <td>{formatShortDate(row.date)}</td>
                      <td><strong>PV {formatAnalyticsNumber(row.pv)}</strong><span>UV {formatAnalyticsNumber(row.uv)} · IP {formatAnalyticsNumber(row.ipCount)}</span></td>
                      <td><strong>{(row.bounceRate * 100).toFixed(1)}%</strong><span>{formatAnalyticsDuration(row.avgDurationSeconds)}</span></td>
                      <td><strong>注册 {formatAnalyticsNumber(row.registrationCount)}</strong><span>转化 {formatAnalyticsNumber(row.conversionCount)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </>
    );
  };

  return (
    <div className="page website-analytics-page">
      <div className="page-heading website-page-heading">
        <div>
          <div className="eyebrow"><span /> WEBSITE ANALYTICS</div>
          <h1>网站数据</h1>
          <p>查看访问、质量和转化的真实变化。</p>
        </div>
        {latest && (
          <div className="website-sync-meta">
            <Cloud size={16} />
            <div>
              <strong>数据日期 {formatShortDate(latest.date)}</strong>
              <span>最近同步 {new Date(latest.syncedAt).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })}</span>
            </div>
          </div>
        )}
      </div>
      <div className="website-range-toolbar" aria-label="网站数据查看范围">
        <span>查看范围</span>
        <div className="segmented">
          {[
            ["today", "今天"],
            ["yesterday", "昨天"],
            ["7", "最近 7 天"],
            ["30", "最近 30 天"],
          ].map(([key, label]) => (
            <button key={key} type="button" className={rangeMode === key ? "active" : ""} onClick={() => setRangeMode(key)}>{label}</button>
          ))}
        </div>
      </div>
      {rangeMode === "today" && !visibleMetrics.length && loadState === "ready" && (
        <div className="website-range-notice"><Clock3 size={15} /> 今天数据将在 21:00 同步，完成后页面会自动更新。</div>
      )}
      {errorMessage && metrics.length > 0 && <div className="website-inline-warning">{errorMessage}</div>}
      {renderContent()}
    </div>
  );
}

function HistoryPage({ openMember, entries, currentMember }) {
  const [query, setQuery] = useState("");
  const [dateRange, setDateRange] = useState("7");
  const [markdownExportOpen, setMarkdownExportOpen] = useState(false);
  const [memberFilter, setMemberFilter] = useState(() =>
    currentMember.isObserver ? "all" : String(currentMember.id)
  );
  const [platformFilter, setPlatformFilter] = useState("all");
  const [visibleCount, setVisibleCount] = useState(50);
  const accounts = readSocialAccounts();
  const longTermItems = readLongTermItems();

  const getEntryPlatforms = (entry) => {
    const platforms = new Set();
    Object.entries(entry.socialMetrics || {}).forEach(([accountId, metric]) => {
      if (!metric?.enabled) return;
      const account = accounts.find((item) => item.id === accountId);
      if (account) platforms.add(account.platform);
    });
    return [...platforms];
  };

  const getEntrySocialSummary = (entry) => {
    let posts = 0;
    let exposure = 0;
    let accountCount = 0;
    Object.entries(entry.socialMetrics || {}).forEach(([accountId, metric]) => {
      if (!metric?.enabled || !accounts.some((account) => account.id === accountId)) return;
      posts += numberValue(metric.posts);
      exposure += numberValue(metric.exposure);
      accountCount += 1;
    });
    return accountCount
      ? `${accountCount} 个账户 · 发布 ${posts} 条 · 曝光 ${exposure.toLocaleString("zh-CN")}`
      : "未填写自媒体数据";
  };

  const filteredEntries = entries.filter((entry) => {
    const member = members.find((item) => String(item.id) === String(entry.memberId));
    const normalizedQuery = query.trim().toLowerCase();
    const searchableText = [
      member?.name,
      ...getEntryDeliveryContents(entry),
      ...getEntryProjectUpdates(entry).map(
        (update) => longTermItems.find((item) => item.id === update.longTermItemId)?.title
      ),
      entry.discovery,
      entry.blockerDescription,
      entry.tomorrowPlan,
    ].filter(Boolean).join(" ").toLowerCase();
    const matchesQuery = !normalizedQuery || searchableText.includes(normalizedQuery);
    const matchesMember = memberFilter === "all" || String(entry.memberId) === memberFilter;
    const platforms = getEntryPlatforms(entry);
    const matchesPlatform = platformFilter === "all" || platforms.includes(platformFilter);
    const entryDate = new Date(`${entry.date}T00:00:00`);
    const cutoff = new Date();
    cutoff.setHours(0, 0, 0, 0);
    cutoff.setDate(cutoff.getDate() - Number(dateRange || 0) + 1);
    const matchesDate = dateRange === "all" || entryDate >= cutoff;
    return matchesQuery && matchesMember && matchesPlatform && matchesDate;
  });
  useEffect(() => {
    setVisibleCount(50);
  }, [query, dateRange, memberFilter, platformFilter]);
  const visibleEntries = filteredEntries.slice(0, visibleCount);
  const filteredSubmittedEntries = filteredEntries.filter(
    isEntryConfirmed
  );
  const filteredDeliveryCount = filteredSubmittedEntries.reduce(
    (sum, entry) => sum + getEntryDeliveryContents(entry).length,
    0
  );
  const filteredBlockerCount = filteredSubmittedEntries.filter(
    (entry) => entry.blockerType !== "none"
  ).length;

  const exportHistory = () => {
    const escapeCsv = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
    const rows = filteredEntries.map((entry) => {
      const member = members.find((item) => String(item.id) === String(entry.memberId));
      return [
        entry.date,
        member?.name || entry.memberName,
        entryStatusLabel(entry),
        getEntryDeliveryContents(entry).join("；"),
        entry.discovery,
        entry.blockerDescription,
        entry.tomorrowPlan,
        getEntrySocialSummary(entry),
      ].map(escapeCsv).join(",");
    });
    const csv = [
      ["日期", "成员", "状态", "交付", "最大发现", "卡点", "明日计划", "自媒体数据"].map(escapeCsv).join(","),
      ...rows,
    ].join("\n");
    downloadTextFile(
      `\uFEFF${csv}`,
      "text/csv;charset=utf-8",
      `跟进台历史记录-${formatDateKey(new Date())}.csv`
    );
  };

  const exportMarkdown = async (rangeDays) => {
    const rangeConfig = {
      1: {
        documentType: "genjintai_today_export",
        heading: "今天",
        fileLabel: "今天",
      },
      7: {
        documentType: "genjintai_7_day_export",
        heading: "近 7 天",
        fileLabel: "近7天",
      },
      30: {
        documentType: "genjintai_30_day_export",
        heading: "近 30 天",
        fileLabel: "近30天",
      },
    }[rangeDays] || {
      documentType: "genjintai_7_day_export",
      heading: "近 7 天",
      fileLabel: "近7天",
    };
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const rangeStart = new Date(today);
    rangeStart.setDate(rangeStart.getDate() - rangeDays + 1);
    const rangeStartKey = formatDateKey(rangeStart);
    const rangeEndKey = formatDateKey(today);
    let websiteMetrics = [];
    let websiteDataError = "";
    if (isSupabaseConfigured) {
      try {
        websiteMetrics = (await fetchWebsiteMetrics({ days: rangeDays }))
          .filter((row) => row.date >= rangeStartKey && row.date <= rangeEndKey)
          .sort((first, second) => String(first.date).localeCompare(String(second.date)));
      } catch (error) {
        websiteDataError = error instanceof Error ? error.message : "网站数据读取失败";
      }
    }
    const weeklyEntries = entries
      .filter((entry) => entry.date >= rangeStartKey && entry.date <= rangeEndKey)
      .sort((first, second) =>
        String(second.date).localeCompare(String(first.date)) ||
        Number(first.memberId) - Number(second.memberId)
      );
    const submittedCount = weeklyEntries.filter(
      isEntryConfirmed
    ).length;
    const weeklyWorkCount = weeklyEntries.reduce(
      (sum, entry) =>
        sum +
        normalizeEntryWorkItems(entry).filter((item) => String(item.content || "").trim()).length,
      0
    );
    const weeklyProjectUpdates = weeklyEntries.flatMap((entry) =>
      getEntryProjectUpdates(entry).map((update) => ({ ...update, entry }))
    );
    const weeklyBlockers = weeklyEntries.filter((entry) => entry.blockerType !== "none");
    const enabledSocialRecords = weeklyEntries.flatMap((entry) =>
      Object.entries(entry.socialMetrics || {})
        .filter(([, metric]) => metric?.enabled)
        .map(([accountId, metric]) => ({ entry, accountId, metric }))
    );
    const weeklyExposure = enabledSocialRecords.reduce(
      (sum, record) => sum + numberValue(record.metric.exposure),
      0
    );
    const cleanInline = (value, fallback = "无") => {
      const text = String(value ?? "").trim();
      return text ? text.replace(/\r?\n+/g, " / ") : fallback;
    };
    const recordStatus = entryStatusLabel;
    const formatExportTime = (value) => {
      if (!value) return "未记录";
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return cleanInline(value);
      return date.toLocaleString("zh-CN", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
    };
    const blockerLabel = (entry) => {
      if (entry.blockerType === "none") return "没有卡点";
      const typeLabel = entry.blockerType === "team" ? "需要团队协助" : "自己处理中";
      const helper = members.find(
        (member) => String(member.id) === String(entry.blockerAssigneeId)
      );
      const status = entry.blockerStatus || "open";
      const statusLabel = status === "resolved" ? "已解决" : status === "in_progress" ? "处理中" : "待处理";
      const resolver = members.find(
        (member) => String(member.id) === String(entry.blockerResolvedBy)
      );
      const resolution = status === "resolved"
        ? `；解决人：${resolver?.name || "未记录"}；解决时间：${formatExportTime(entry.blockerResolvedAt)}；解决说明：${cleanInline(entry.blockerResolutionNote, "未填写")}`
        : "";
      return `${typeLabel}：${cleanInline(entry.blockerDescription)}${
        helper ? `；协助人：${helper.name}` : ""
      }；状态：${statusLabel}${resolution}`;
    };
    const metricLabels = [
      ["posts", "发布"],
      ["exposure", "曝光/播放"],
      ["likes", "点赞"],
      ["comments", "评论"],
      ["saves", "收藏"],
      ["shares", "转发"],
      ["newFollowers", "新增粉丝"],
      ["totalFollowers", "粉丝总量"],
      ["inquiries", "私信/咨询"],
      ["conversions", "成交/转化"],
    ];
    const lines = [
      "---",
      `document_type: ${rangeConfig.documentType}`,
      `range_start: ${rangeStartKey}`,
      `range_end: ${rangeEndKey}`,
      `generated_at: ${new Date().toISOString()}`,
      "scope: all_members_all_records",
      `record_count: ${weeklyEntries.length}`,
      `submitted_count: ${submittedCount}`,
      `draft_count: ${weeklyEntries.length - submittedCount}`,
      "---",
      "",
      `# 跟进台｜${rangeConfig.heading}团队记录`,
      "",
      `> 时间范围：${rangeStartKey} 至 ${rangeEndKey}（含首尾日期）`,
      "> 说明：本文件同时保留“按成员”和“按长期事项”两种阅读路径；草稿不等同于正式提交。",
      "",
      "## 0. 周期概览",
      "",
      `- 团队成员：${members.length} 人`,
      `- 每日记录：${weeklyEntries.length} 条（已提交 ${submittedCount} 条，草稿 ${weeklyEntries.length - submittedCount} 条）`,
      `- 推进事项：${weeklyWorkCount} 条`,
      `- 长期事项推进：${weeklyProjectUpdates.length} 次`,
      `- 卡点记录：${weeklyBlockers.length} 条（未解决 ${weeklyBlockers.filter((entry) => (entry.blockerStatus || "open") !== "resolved").length} 条，已解决 ${weeklyBlockers.filter((entry) => entry.blockerStatus === "resolved").length} 条）`,
      `- 自媒体账户数据：${enabledSocialRecords.length} 条`,
      `- 自媒体总曝光/播放：${weeklyExposure.toLocaleString("zh-CN")}`,
      "",
      "## 1. 网站数据",
      "",
    ];

    if (websiteDataError) {
      lines.push(`- 网站数据读取失败：${cleanInline(websiteDataError)}`, "");
    } else if (!websiteMetrics.length) {
      lines.push("- 所选范围内没有已同步的网站数据。", "");
    } else {
      const total = (key) => websiteMetrics.reduce((sum, row) => sum + numberValue(row[key]), 0);
      const average = (key) => websiteMetrics.reduce((sum, row) => sum + numberValue(row[key]), 0) / websiteMetrics.length;
      lines.push(
        `- 已同步天数：${websiteMetrics.length} 天`,
        `- 浏览量 PV 合计：${total("pv").toLocaleString("zh-CN")}`,
        `- 访客数 UV：${websiteMetrics.length === 1 ? total("uv").toLocaleString("zh-CN") : `日均 ${Math.round(average("uv")).toLocaleString("zh-CN")}`}`,
        `- 注册人数合计：${total("registrationCount").toLocaleString("zh-CN")}`,
        `- 转化次数合计：${total("conversionCount").toLocaleString("zh-CN")}`,
        `- 平均跳出率：${(average("bounceRate") * 100).toFixed(1)}%`,
        `- 平均访问时长：${formatAnalyticsDuration(average("avgDurationSeconds"))}`,
        "",
        "| 日期 | PV | UV | IP | 跳出率 | 平均时长 | 注册 | 转化 |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |"
      );
      websiteMetrics.forEach((row) => {
        lines.push(
          `| ${row.date} | ${row.pv.toLocaleString("zh-CN")} | ${row.uv.toLocaleString("zh-CN")} | ${row.ipCount.toLocaleString("zh-CN")} | ${(row.bounceRate * 100).toFixed(1)}% | ${formatAnalyticsDuration(row.avgDurationSeconds)} | ${row.registrationCount.toLocaleString("zh-CN")} | ${row.conversionCount.toLocaleString("zh-CN")} |`
        );
      });
      lines.push("");
    }

    lines.push("## 2. 按成员记录", "");

    members.forEach((member) => {
      const memberEntries = weeklyEntries.filter(
        (entry) => String(entry.memberId) === String(member.id)
      );
      lines.push(`### ${member.name}`, "");
      if (!memberEntries.length) {
        lines.push("- 所选范围内没有记录。", "");
        return;
      }
      memberEntries.forEach((entry) => {
        const workItems = normalizeEntryWorkItems(entry).filter((item) =>
          String(item.content || "").trim()
        );
        const socialRecords = Object.entries(entry.socialMetrics || {})
          .filter(([, metric]) => metric?.enabled)
          .map(([accountId, metric]) => ({
            account: accounts.find((account) => account.id === accountId),
            accountId,
            metric,
          }));
        const previousPlanReview = Array.isArray(entry.previousPlanChecks) &&
            entry.previousPlanChecks.length
          ? entry.previousPlanChecks.map(
              (check) =>
                `${check.status === "done" ? "已推进" : check.status === "pending" ? "未推进" : "未确认"}：${cleanInline(check.content)}（写于 ${check.sourceDate}）`
            ).join("；")
          : entry.previousPlanAdvanced
            ? "已推进"
            : "未标记";
        lines.push(
          `#### ${entry.date}｜${recordStatus(entry)}`,
          "",
          `- 此前待办确认：${previousPlanReview}`,
          "- 当天推进："
        );
        if (workItems.length) {
          workItems.forEach((workItem) => {
            const linkedItem =
              workItem.type === "longTerm"
                ? longTermItems.find(
                    (item) => String(item.id) === String(workItem.longTermItemId)
                  )
                : null;
            const area = linkedItem
              ? longTermAreas.find((item) => item.id === linkedItem.areaId)
              : null;
            const prefix = linkedItem
              ? `长期事项｜${area?.name || "未分类"} / ${linkedItem.title}`
              : "自由事项";
            lines.push(`  - [${prefix}] ${cleanInline(workItem.content)}`);
          });
        } else {
          lines.push("  - 无");
        }
        lines.push(
          `- 最大的发现：${cleanInline(entry.discovery)}`,
          `- 卡点：${blockerLabel(entry)}`,
          `- 后续计划：${cleanInline(entry.tomorrowPlan)}`,
          "- 自媒体数据："
        );
        if (socialRecords.length) {
          socialRecords.forEach(({ account, accountId, metric }) => {
            const metrics = metricLabels
              .filter(([key]) => metric[key] !== undefined && metric[key] !== "")
              .map(([key, label]) => `${label} ${numberValue(metric[key]).toLocaleString("zh-CN")}`)
              .join("；");
            lines.push(
              `  - ${account?.platform || "未知平台"}｜${account?.name || accountId}：${metrics || "未填写数字"}${
                metric.note ? `；备注：${cleanInline(metric.note)}` : ""
              }`
            );
          });
        } else {
          lines.push("  - 无");
        }
        lines.push("");
      });
    });

    lines.push("## 3. 按长期事项跟进", "");
    const projectGroups = new Map();
    weeklyProjectUpdates.forEach(({ entry, ...update }) => {
      const item = longTermItems.find(
        (record) => String(record.id) === String(update.longTermItemId)
      );
      const groupKey = String(update.longTermItemId);
      if (!projectGroups.has(groupKey)) {
        projectGroups.set(groupKey, {
          item,
          updates: [],
        });
      }
      projectGroups.get(groupKey).updates.push({ ...update, entry });
    });
    if (!projectGroups.size) {
      lines.push("- 所选范围内没有关联长期事项的推进记录。", "");
    } else {
      longTermAreas.forEach((area) => {
        const areaGroups = [...projectGroups.values()].filter(
          (group) => (group.item?.areaId || longTermAreas[0].id) === area.id
        );
        if (!areaGroups.length) return;
        lines.push(`### ${area.name}`, "");
        areaGroups
          .sort((first, second) =>
            String(first.item?.title || "").localeCompare(String(second.item?.title || ""), "zh-CN")
          )
          .forEach((group) => {
            const item = group.item;
            lines.push(
              `#### ${item?.title || "已删除的长期事项"}`,
              "",
              `- 当前版本：${cleanInline(item?.currentVersion, "未标注")}`,
              `- 版本状态：${item?.versionStatus || "未标注"}`,
              `- 当前重点：${cleanInline(item?.currentFocus)}`,
              `- 目标日期：${cleanInline(item?.targetDate, "未设置")}`,
              `- 所选范围推进次数：${group.updates.length}`,
              "- 推进记录："
            );
            group.updates
              .sort((first, second) =>
                String(second.entry.date).localeCompare(String(first.entry.date))
              )
              .forEach((update) => {
                const member = members.find(
                  (record) => String(record.id) === String(update.entry.memberId)
                );
                lines.push(
                  `  - ${update.entry.date}｜${member?.name || update.entry.memberName || "未知成员"}｜${recordStatus(update.entry)}：${cleanInline(update.content)}`
                );
              });
            lines.push("");
          });
      });
    }

    lines.push(
      "## 4. AI 阅读提示",
      "",
      "- 分析成员时，请区分“已提交”和“草稿”。",
      "- 分析事项进展时，以“按长期事项跟进”为主，以“按成员记录”为上下文补充。",
      "- 分析卡点时，请区分未解决与已解决；已解决卡点以解决说明作为处理结果。",
      "- 多日 UV 为每日 UV 的日均值，不代表整个周期去重后的独立访客数。",
      "- 不要把没有记录解释为没有工作，只能判断系统内没有记录。",
      ""
    );
    const markdown = lines.join("\n");
    downloadTextFile(
      markdown,
      "text/markdown;charset=utf-8",
      `跟进台-${rangeConfig.fileLabel}-AI资料-${rangeStartKey}至${rangeEndKey}.md`
    );
    setMarkdownExportOpen(false);
  };

  return (
    <div className="page history-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow"><span /> HISTORY</div>
          <h1>回看真实发生过的变化</h1>
        </div>
        <div className="history-export-actions">
          <button className="secondary-button" onClick={exportHistory} disabled={!filteredEntries.length}>
            <FileText size={16} /> 导出当前结果 CSV
          </button>
          <div className="markdown-export-wrap">
            <button
              className={`weekly-export-button ${markdownExportOpen ? "active" : ""}`}
              onClick={() => setMarkdownExportOpen((open) => !open)}
              aria-expanded={markdownExportOpen}
              aria-haspopup="menu"
            >
              <Download size={16} />
              <span><strong>导出 MD 格式</strong><small>选择时间范围</small></span>
              <ChevronDown size={14} />
            </button>
            {markdownExportOpen && (
              <div className="markdown-export-menu" role="menu" aria-label="选择 Markdown 导出时间范围">
                <button type="button" role="menuitem" onClick={() => exportMarkdown(1)}>
                  <strong>今天</strong>
                  <small>全部成员 · 当天记录</small>
                </button>
                <button type="button" role="menuitem" onClick={() => exportMarkdown(7)}>
                  <strong>过去 7 天</strong>
                  <small>全部成员 · 按成员与事项</small>
                </button>
                <button type="button" role="menuitem" onClick={() => exportMarkdown(30)}>
                  <strong>过去 30 天</strong>
                  <small>全部成员 · 按成员与事项</small>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
      <section className="history-summary">
        <div><span>当前结果</span><strong>{filteredEntries.length}</strong><small>条</small></div>
        <div><span>正式提交</span><strong>{filteredSubmittedEntries.length}</strong><small>条</small></div>
        <div><span>推进事项</span><strong>{filteredDeliveryCount}</strong><small>项</small></div>
        <p>当前筛选的已提交记录中共有 <strong>{filteredBlockerCount} 个卡点</strong>。草稿会保留在列表中，但不会进入首页统计。</p>
      </section>
      <section className="section-card history-card">
        <div className="history-tools">
          <div className="search-box">
            <Search size={16} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索交付、发现、卡点或成员" />
          </div>
          <label>
            <select value={dateRange} onChange={(event) => setDateRange(event.target.value)}>
              <option value="1">今天</option>
              <option value="7">最近 7 天</option>
              <option value="30">最近 30 天</option>
              <option value="all">全部日期</option>
            </select>
            <ChevronDown size={14} />
          </label>
          <label>
            <select value={memberFilter} onChange={(event) => setMemberFilter(event.target.value)}>
              <option value="all">{currentMember.isObserver ? "全部成员（默认）" : "全部成员"}</option>
              {members.map((member) => (
                <option key={member.id} value={String(member.id)}>
                  {!currentMember.isObserver && member.id === currentMember.id
                    ? `我的记录（${member.name}）`
                    : member.name}
                </option>
              ))}
            </select>
            <ChevronDown size={14} />
          </label>
          <label>
            <select value={platformFilter} onChange={(event) => setPlatformFilter(event.target.value)}>
              <option value="all">全部平台</option>
              {socialData.map((platform) => <option key={platform.key} value={platform.name}>{platform.name}</option>)}
            </select>
            <ChevronDown size={14} />
          </label>
        </div>
        <div className="history-table">
          <div className="history-head"><span>日期</span><span>成员</span><span>当天记录</span><span>自媒体数据</span><span>状态</span><span /></div>
          {visibleEntries.map((entry, index) => {
            const member = members.find((item) => String(item.id) === String(entry.memberId)) || members[0];
            const detailMember = buildDashboardMembers([entry]).find((item) => item.id === member.id);
            const previousDate = new Date(`${entry.date}T12:00:00`);
            previousDate.setDate(previousDate.getDate() - 1);
            const previousEntry = entries.find(
              (record) =>
                String(record.memberId) === String(entry.memberId) &&
                record.date === formatDateKey(previousDate)
            );
            const showDateGroup = index === 0 || visibleEntries[index - 1]?.date !== entry.date;
            return (
              <React.Fragment key={`${entry.memberId}-${entry.date}`}>
                {showDateGroup && <div className="history-date-group"><CalendarDays size={13} /> {formatShortDate(entry.date)}</div>}
                <button className="history-row" onClick={() => openMember(detailMember)}>
                  <span>{formatShortDate(entry.date)}</span>
                  <span className="history-person">
                    <Avatar member={member} small />
                    <i><strong>{member.name}</strong><small>{formatEntryTime(entry.updatedAt)} 更新</small></i>
                  </span>
                  <span className="history-continuity">
                    <small>前一天计划：{previousEntry?.tomorrowPlan || "未记录"}</small>
                    <strong>当天推进：{getEntryDeliveryContents(entry)[0] || entry.discovery || "未填写"}</strong>
                  </span>
                  <span>{getEntrySocialSummary(entry)}</span>
                  <span><i className={`status ${statusClass[entryStatusLabel(entry)]}`}>{entryStatusLabel(entry)}</i></span>
                  <ChevronRight size={16} />
                </button>
              </React.Fragment>
            );
          })}
          {!filteredEntries.length && (
            <div className="history-empty">
              <History size={22} />
              <strong>没有符合条件的记录</strong>
              <span>{entries.length ? "调整搜索或筛选条件后再试。" : "保存草稿或提交今日进度后，记录会出现在这里。"}</span>
            </div>
          )}
          {visibleEntries.length < filteredEntries.length && (
            <button className="history-load-more" onClick={() => setVisibleCount((count) => count + 50)}>
              再加载 50 条 · 还有 {filteredEntries.length - visibleEntries.length} 条
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

function EntryTemplateModal({ member, onClose, currentMember, onOpenBlocker }) {
  if (!member) return null;
  const entry = member.entry;
  const longTermItems = readLongTermItems();
  const accounts = readSocialAccounts();
  const workItems = entry
    ? normalizeEntryWorkItems(entry).filter((item) => item.content.trim())
    : [];
  const helper = members.find(
    (item) => String(item.id) === String(entry?.blockerAssigneeId)
  );
  const socialRecords = Object.entries(entry?.socialMetrics || {})
    .filter(([, metric]) => metric?.enabled)
    .map(([accountId, metric]) => ({
      account: accounts.find((item) => item.id === accountId),
      metric,
    }))
    .filter((record) => record.account);
  const recordDate = entry?.date
    ? new Date(`${entry.date}T12:00:00`)
    : new Date();
  const blankText = "这部分还没有填写";

  return (
    <div className="entry-template-layer" role="presentation" onMouseDown={onClose}>
      <article
        className="entry-template-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`${member.name}的进度记录`}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="entry-template-head">
          <div className="entry-template-identity">
            <Avatar member={member} />
            <div>
              <span>DAILY PROGRESS · {formatShortDate(entry?.date || formatDateKey(new Date()))}</span>
              <h2>{member.name}的{entry ? "进度记录" : "今日进度"}</h2>
            </div>
          </div>
          <div className="entry-template-head-actions">
            <span className={`status ${statusClass[entryStatusLabel(entry)]}`}>
              {entryStatusLabel(entry)}
            </span>
            <button onClick={onClose} aria-label="关闭进度模板"><X size={19} /></button>
          </div>
        </header>

        <div className="entry-template-date">
          <CalendarDays size={14} />
          {formatDisplayDate(recordDate)}
          {entry?.updatedAt && <span>最后更新 {formatEntryTime(entry.updatedAt)}</span>}
        </div>

        <div className="entry-template-sheet">
          {Boolean(member.pendingPlans?.length) && (
            <section className="template-context-block template-pending-plans">
              <div className="template-context-title">
                <Clock3 size={15} />
                <strong>待办未完成</strong>
                <span>{member.pendingPlans.length} 项</span>
              </div>
              <div className="template-context-list">
                {member.pendingPlans.map((plan) => (
                  <article key={planKey(plan)}>
                    <small>写于 {formatShortDate(plan.sourceDate)}</small>
                    <p>{plan.content}</p>
                  </article>
                ))}
              </div>
            </section>
          )}

          {Boolean(member.openBlockers?.length) && (
            <section className="template-context-block template-open-blockers">
              <div className="template-context-title">
                <AlertCircle size={15} />
                <strong>未解决卡点</strong>
                <span>{member.openBlockers.length} 个</span>
              </div>
              <div className="template-context-list">
                {member.openBlockers.map((blockerEntry) => {
                  const assignee = members.find(
                    (item) => String(item.id) === String(blockerEntry.blockerAssigneeId)
                  );
                  const canManageBlocker =
                    currentMember?.isObserver ||
                    String(currentMember?.id) === String(blockerEntry.memberId) ||
                    String(currentMember?.id) === String(blockerEntry.blockerAssigneeId);
                  return (
                    <article
                      className="template-blocker-item"
                      key={`${blockerEntry.memberId}:${blockerEntry.date}`}
                    >
                      <div>
                        <small>
                          提出于 {formatShortDate(blockerEntry.date)}
                          {assignee ? ` · 需要 ${assignee.name} 协助` : " · 自己处理中"}
                        </small>
                        <p>{blockerEntry.blockerDescription || "未填写具体卡点"}</p>
                      </div>
                      {canManageBlocker && onOpenBlocker && (
                        <button type="button" onClick={() => onOpenBlocker(blockerEntry)}>
                          处理卡点
                          <ChevronRight size={14} />
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          <section className="template-field template-field-primary">
            <i>01</i>
            <div>
              <label>今天做了什么</label>
              {workItems.length ? (
                <div className="template-work-list">
                  {workItems.map((workItem) => {
                    const longTermItem = workItem.type === "longTerm"
                      ? longTermItems.find((item) => item.id === workItem.longTermItemId)
                      : null;
                    const area = longTermAreas.find((item) => item.id === longTermItem?.areaId);
                    return (
                      <article key={workItem.id}>
                        <span>{longTermItem ? `${area?.name || "长期事项"} · ${longTermItem.title}` : "自由推进"}</span>
                        <p><LinkifiedText>{workItem.content}</LinkifiedText></p>
                      </article>
                    );
                  })}
                </div>
              ) : <p className="template-empty">{blankText}</p>}
            </div>
          </section>

          <section className="template-field">
            <i>02</i>
            <div>
              <label>今天最大的发现</label>
              <p className={!entry?.discovery ? "template-empty" : ""}>{entry?.discovery || blankText}</p>
            </div>
          </section>

          <section className={`template-field ${entry?.blockerType !== "none" && entry ? "template-blocker" : ""}`}>
            <i>03</i>
            <div>
              <label>今天有没有遇到卡点</label>
              {entry ? (
                entry.blockerType === "none" ? (
                  <p>没有卡点</p>
                ) : (
                  <>
                    <p>{entry.blockerDescription || blankText}</p>
                    <small>
                      {entry.blockerType === "team"
                        ? helper ? `需要 ${helper.name} 协助` : "需要团队协助"
                        : "自己处理中"}
                      {" · "}
                      {entry.blockerStatus === "resolved" ? "已解决" : entry.blockerStatus === "in_progress" ? "处理中" : "待处理"}
                    </small>
                    {entry.blockerResolutionNote && <blockquote>{entry.blockerResolutionNote}</blockquote>}
                  </>
                )
              ) : <p className="template-empty">{blankText}</p>}
            </div>
          </section>

          <section className="template-field">
            <i>04</i>
            <div>
              <label>明天继续做什么</label>
              <p className={!entry?.tomorrowPlan ? "template-empty" : ""}>{entry?.tomorrowPlan || blankText}</p>
            </div>
          </section>

          <section className="template-field template-social-field">
            <i>05</i>
            <div>
              <label>自媒体数据</label>
              {socialRecords.length ? (
                <div className="template-social-list">
                  {socialRecords.map(({ account, metric }) => (
                    <article key={account.id}>
                      <span><strong>{account.name}</strong><small>{account.platform}</small></span>
                      <p>
                        发布 {numberValue(metric.posts)} ·
                        曝光 {numberValue(metric.exposure).toLocaleString("zh-CN")} ·
                        互动 {(numberValue(metric.likes) + numberValue(metric.comments) + numberValue(metric.saves)).toLocaleString("zh-CN")} ·
                        涨粉 {numberValue(metric.newFollowers)}
                      </p>
                    </article>
                  ))}
                </div>
              ) : <p className="template-empty">{entry ? "当天没有填写自媒体数据" : blankText}</p>}
            </div>
          </section>
        </div>
      </article>
    </div>
  );
}

function MemberDrawer({ member, onClose, currentMember, onEdit, onBlockerAction }) {
  const [auditHistory, setAuditHistory] = useState([]);
  useEffect(() => {
    const entry = member?.entry;
    if (!entry || !currentMember) {
      setAuditHistory([]);
      return;
    }
    const canView =
      currentMember.isObserver ||
      String(currentMember.id) === String(entry.memberId);
    if (!canView || !isSupabaseConfigured) {
      setAuditHistory([]);
      return;
    }
    getAuditHistory({
      entityType: "daily_entry",
      entityKey: `${entry.memberId}:${entry.date}`,
      viewerMemberId: currentMember.id,
    }).then(setAuditHistory).catch(() => setAuditHistory([]));
  }, [member, currentMember]);
  if (!member) return null;
  const entry = member.entry;
  const helper = members.find(
    (item) => String(item.id) === String(entry?.blockerAssigneeId)
  );
  const accounts = readSocialAccounts();
  const longTermItems = readLongTermItems();
  const workItems = normalizeEntryWorkItems(entry)
    .filter((item) => item.content.trim());
  const socialRecords = Object.entries(entry?.socialMetrics || {})
    .filter(([, metric]) => metric?.enabled)
    .map(([accountId, metric]) => ({
      account: accounts.find((item) => item.id === accountId),
      metric,
    }))
    .filter((record) => record.account);
  const entryDate = entry?.date
    ? new Date(`${entry.date}T00:00:00`)
    : null;

  return (
    <>
      <button className="drawer-scrim" onClick={onClose} aria-label="关闭详情" />
      <aside className="drawer">
        <div className="drawer-head">
          <span>进度记录详情</span>
          <button onClick={onClose}><X size={19} /></button>
        </div>
        <div className="drawer-person">
          <Avatar member={member} />
          <div><h2>{member.name}</h2><p>{entry ? "成员每日记录" : "当天暂无记录"}</p></div>
          <span className={`status ${statusClass[member.status]}`}>{member.status}</span>
        </div>
        {entry && currentMember?.isObserver && (
          <button className="drawer-edit-button" onClick={() => onEdit(entry)}>
            <PenLine size={15} /> 编辑这条记录
          </button>
        )}
        {entry ? (
          <>
            <div className="drawer-meta">
              <span><CalendarDays size={14} /> {formatDisplayDate(entryDate)}</span>
              <span><Clock3 size={14} /> {formatEntryTime(entry.updatedAt)} 更新</span>
            </div>
            <div className="drawer-section">
              <label>今天做了什么</label>
              {workItems.length ? (
                <div className="drawer-project-updates">
                  {workItems.map((workItem) => {
                    const item = workItem.type === "longTerm"
                      ? longTermItems.find((record) => record.id === workItem.longTermItemId)
                      : null;
                    const area = longTermAreas.find((record) => record.id === item?.areaId);
                    return (
                      <article key={workItem.id}>
                        <span>{item ? area?.name || "长期事项" : "自由推进"}</span>
                        {item && <strong>{item.title}</strong>}
                        {workItem.type === "longTerm" && !item && <strong>已删除的事项</strong>}
                        <p><LinkifiedText>{workItem.content}</LinkifiedText></p>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <p className="drawer-empty-text">这条记录没有填写当天推进。</p>
              )}
            </div>
            <div className="drawer-section result">
              <label><CheckCircle2 size={14} /> 今天最大的发现</label>
              <p>{entry.discovery || "未填写"}</p>
            </div>
            {entry.blockerType !== "none" && (
              <div className="drawer-section blocker">
                <label><AlertCircle size={14} /> 今天遇到的卡点</label>
                <p>{entry.blockerDescription || "未填写具体内容"}</p>
                <span>
                  {entry.blockerType === "team"
                    ? helper
                      ? `需要 ${helper.name} 协助处理`
                      : "需要团队协助，尚未指定成员"
                    : "由本人继续处理"}
                </span>
                <div className="blocker-state-actions">
                  <span className={`status ${entry.blockerStatus === "resolved" ? "green" : entry.blockerStatus === "in_progress" ? "blue" : "amber"}`}>
                    {entry.blockerStatus === "resolved" ? "已解决" : entry.blockerStatus === "in_progress" ? "处理中" : "待处理"}
                  </span>
                  {entry.blockerStatus !== "resolved" && onBlockerAction && (
                    <>
                      <button onClick={() => onBlockerAction(entry, "in_progress")}>标记处理中</button>
                      <button onClick={() => onBlockerAction(entry, "resolved")}>标记已解决</button>
                    </>
                  )}
                </div>
                {entry.blockerResolutionNote && (
                  <div className="resolution-note">
                    <strong>解决说明</strong>
                    <p>{entry.blockerResolutionNote}</p>
                    <small>
                      {entry.blockerResolvedBy
                        ? `${loginProfiles.find((record) => String(record.id) === String(entry.blockerResolvedBy))?.name || "团队成员"} 解决`
                        : ""}
                      {entry.blockerResolvedAt ? ` · ${new Date(entry.blockerResolvedAt).toLocaleString("zh-CN")}` : ""}
                    </small>
                  </div>
                )}
              </div>
            )}
            <div className="drawer-section tomorrow">
              <label><ArrowRight size={14} /> 明天继续做什么</label>
              <p>{entry.tomorrowPlan || "未填写"}</p>
            </div>
            <div className="drawer-section">
              <label>自媒体数据</label>
              {socialRecords.length ? (
                <div className="drawer-social-list">
                  {socialRecords.map(({ account, metric }) => (
                    <article key={account.id}>
                      <div>
                        <strong>{account.name}</strong>
                        <span>{account.platform}</span>
                      </div>
                      <p>
                        发布 {numberValue(metric.posts)} 条 ·
                        曝光 {numberValue(metric.exposure).toLocaleString("zh-CN")} 次 ·
                        新增粉丝 {numberValue(metric.newFollowers)} 人
                      </p>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="drawer-empty-text">这条记录没有填写自媒体数据。</p>
              )}
            </div>
            {(currentMember?.isObserver || String(currentMember?.id) === String(entry.memberId)) && (
              <div className="drawer-section audit-section">
                <label><History size={14} /> 修改历史</label>
                {auditHistory.length ? (
                  <div className="audit-list">
                    {auditHistory.map((event) => (
                      <article key={event.id}>
                        <strong>
                          {loginProfiles.find((record) => String(record.id) === String(event.actor_member_id))?.name || "团队成员"}
                          {" · "}
                          {event.action === "force_overwrite" ? "确认覆盖" : event.action === "move" ? "移动记录" : event.action === "delete" ? "删除" : event.action === "restore" ? "恢复" : "修改"}
                        </strong>
                        <span>{event.changed_fields?.length ? `变更：${event.changed_fields.join("、")}` : "保存记录"}</span>
                        <small>{new Date(event.created_at).toLocaleString("zh-CN")}</small>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className="drawer-empty-text">尚无可见的修改记录。</p>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="drawer-empty">
            <History size={24} />
            <strong>当天没有保存或提交记录</strong>
            <span>成员保存草稿或提交进度后，完整内容会显示在这里。</span>
          </div>
        )}
      </aside>
    </>
  );
}

function ObserverEntryEditor({ entry, onClose, onSaved, currentMember }) {
  const [form, setForm] = useState(() => ({ ...entry }));
  const [workText, setWorkText] = useState(() =>
    normalizeEntryWorkItems(entry).map((item) => item.content).join("\n")
  );
  const [socialJson, setSocialJson] = useState(() =>
    JSON.stringify(entry.socialMetrics || {}, null, 2)
  );
  const [error, setError] = useState("");
  const save = async (event) => {
    event.preventDefault();
    let socialMetrics;
    try {
      socialMetrics = JSON.parse(socialJson || "{}");
    } catch {
      setError("自媒体数据不是有效的 JSON，请检查后再保存。");
      return;
    }
    const sourceItems = normalizeEntryWorkItems(entry);
    const workItems = workText.split(/\n/).map((content, index) => ({
      ...(sourceItems[index] || createBlankWorkItem()),
      content: content.trim(),
    })).filter((item) => item.content);
    if (!form.memberId || !form.date) {
      setError("成员和日期不能为空。");
      return;
    }
    const member = members.find((item) => String(item.id) === String(form.memberId));
    const updated = {
      ...form,
      memberId: member.id,
      memberName: member.name,
      workItems,
      deliveries: workItems.map((item) => item.content),
      projectUpdates: workItems.filter((item) => item.type === "longTerm").map((item) => ({
        id: item.id,
        longTermItemId: item.longTermItemId,
        content: item.content,
      })),
      socialMetrics,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.removeItem(dailyEntryKey(entry.memberId, entry.date));
    window.localStorage.setItem(dailyEntryKey(updated.memberId, updated.date), JSON.stringify(updated));
    await enqueueOperation("save_daily_entry", updated, {
      expectedRevision: Number(entry.revision || 0),
      actorMemberId: currentMember.id,
      originalMemberId: entry.memberId,
      originalEntryDate: entry.date,
      dedupeKey: `daily:${entry.memberId}:${entry.date}`,
    });
    onSaved(updated, entry);
  };
  return (
    <div className="modal-layer">
      <form className="observer-editor" onSubmit={save}>
        <header>
          <div><span>查看与维护</span><strong>编辑成员日报</strong></div>
          <button type="button" onClick={onClose} aria-label="关闭编辑"><X size={18} /></button>
        </header>
        <div className="observer-editor-grid">
          <label><span>成员</span><select value={String(form.memberId)} onChange={(event) => setForm({ ...form, memberId: event.target.value })}>{members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
          <label><span>日期</span><input type="date" value={form.date} max={formatDateKey(new Date())} onChange={(event) => setForm({ ...form, date: event.target.value })} /></label>
          <label><span>提交状态</span><select value={form.submissionStatus || "draft"} onChange={(event) => setForm({ ...form, submissionStatus: event.target.value })}><option value="draft">草稿</option><option value="submitted">已提交</option></select></label>
          <label><span>卡点方式</span><select value={form.blockerType || "none"} onChange={(event) => setForm({ ...form, blockerType: event.target.value })}><option value="none">没有卡点</option><option value="self">自己处理中</option><option value="team">需要团队协助</option></select></label>
          <label className="wide"><span>今日推进（每行一条）</span><textarea value={workText} onChange={(event) => setWorkText(event.target.value)} /></label>
          <label className="wide"><span>今天最大的发现</span><textarea value={form.discovery || ""} onChange={(event) => setForm({ ...form, discovery: event.target.value })} /></label>
          {form.blockerType !== "none" && <label className="wide"><span>具体卡点</span><textarea value={form.blockerDescription || ""} onChange={(event) => setForm({ ...form, blockerDescription: event.target.value })} /></label>}
          {form.blockerType === "team" && <label><span>协助成员</span><select value={String(form.blockerAssigneeId || "")} onChange={(event) => setForm({ ...form, blockerAssigneeId: event.target.value })}><option value="">请选择</option>{members.filter((member) => String(member.id) !== String(form.memberId)).map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>}
          <label className="wide"><span>明天继续做什么</span><textarea value={form.tomorrowPlan || ""} onChange={(event) => setForm({ ...form, tomorrowPlan: event.target.value })} /></label>
          <label className="wide"><span>自媒体数据（JSON）</span><textarea className="code-field" value={socialJson} onChange={(event) => setSocialJson(event.target.value)} /></label>
        </div>
        <footer>
          {error && <span className="account-form-error"><AlertCircle size={14} /> {error}</span>}
          <button type="button" className="secondary-button" onClick={onClose}>取消</button>
          <button type="submit" className="primary-button">保存修改并留痕</button>
        </footer>
      </form>
    </div>
  );
}

function BlockerResolutionDialog({ entry, onClose, onConfirm }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  return (
    <div className="modal-layer">
      <form
        className="blocker-resolution-dialog"
        onSubmit={(event) => {
          event.preventDefault();
          if (!note.trim()) {
            setError("标记已解决前，需要写下解决说明。");
            return;
          }
          onConfirm(note.trim());
        }}
      >
        <header>
          <div><span>卡点闭环</span><strong>这件事是怎么解决的？</strong></div>
          <button type="button" onClick={onClose} aria-label="关闭"><X size={17} /></button>
        </header>
        <blockquote>{entry.blockerDescription}</blockquote>
        <label>
          <span>解决说明</span>
          <textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="写清处理结果、关键决定或后续注意事项" autoFocus />
        </label>
        <footer>
          {error && <span className="account-form-error"><AlertCircle size={14} /> {error}</span>}
          <button type="button" className="secondary-button" onClick={onClose}>取消</button>
          <button type="submit" className="primary-button">标记已解决</button>
        </footer>
      </form>
    </div>
  );
}

function RecycleBinPage({ deletedEntities, currentMember, onRestored }) {
  const typeLabels = {
    daily_entry: "日报",
    long_term_item: "长期事项",
    social_account: "自媒体账户",
  };
  const restore = async (entity) => {
    await enqueueOperation("restore_entity", {
      entityType: entity.entityType,
      entityKey: entity.entityKey,
      actorMemberId: currentMember.id,
    }, { dedupeKey: `restore:${entity.entityType}:${entity.entityKey}` });
    onRestored(entity);
  };
  return (
    <div className="page recycle-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow"><span /> RECYCLE BIN</div>
          <h1>回收站</h1>
          <p>删除内容保留 30 天。团队任意成员都可以恢复，恢复动作会留下记录。</p>
        </div>
      </div>
      <section className="section-card recycle-card">
        {deletedEntities.length ? (
          <div className="recycle-list">
            {deletedEntities.map((entity) => (
              <article key={`${entity.entityType}:${entity.entityKey}`}>
                <span className="recycle-type">{typeLabels[entity.entityType]}</span>
                <div>
                  <strong>{entity.title}</strong>
                  <p>{entity.summary}</p>
                  <small>
                    {entity.deletedAt ? new Date(entity.deletedAt).toLocaleString("zh-CN") : "删除时间未知"}
                    {entity.deletedByMemberId
                      ? ` · 由 ${loginProfiles.find((member) => String(member.id) === String(entity.deletedByMemberId))?.name || "团队成员"} 删除`
                      : ""}
                  </small>
                </div>
                <button className="secondary-button" onClick={() => restore(entity)}>
                  <RotateCcw size={15} /> 恢复
                </button>
              </article>
            ))}
          </div>
        ) : (
          <div className="recycle-empty">
            <Trash2 size={24} />
            <strong>回收站是空的</strong>
            <span>被删除的日报、长期事项和自媒体账户会在这里保留 30 天。</span>
          </div>
        )}
      </section>
    </div>
  );
}

function SyncConflictDialog({ job, onResolve }) {
  if (!job) return null;
  const isDeleteConflict = job.type === "set_entity_deleted";
  const labels = {
    save_daily_entry: "日报",
    save_long_term_item: "长期事项",
    save_social_account: "自媒体账户",
    set_entity_deleted: "删除操作",
  };
  const localText = JSON.stringify(job.payload, null, 2);
  const cloudText = JSON.stringify(job.conflict?.cloudPayload || {}, null, 2);
  return (
    <div className="modal-layer">
      <div className="sync-conflict-dialog" role="dialog" aria-modal="true" aria-label="版本冲突">
        <div className="conflict-head">
          <AlertCircle size={20} />
          <div>
            <strong>{labels[job.type] || "记录"}已在其他设备更新</strong>
            <span>系统已停止自动重试，需要你确认保留哪一版。</span>
          </div>
        </div>
        <div className="conflict-columns">
          <section><span>你当前的版本</span><pre>{localText}</pre></section>
          <section><span>云端最新版本</span><pre>{cloudText}</pre></section>
        </div>
        <div className="conflict-actions">
          <button className="secondary-button" onClick={() => onResolve(job.id, "cloud")}>
            {isDeleteConflict ? "保留云端记录" : "加载云端版本"}
          </button>
          <button className="primary-button danger-confirm" onClick={() => onResolve(job.id, "overwrite")}>
            {isDeleteConflict ? "确认删除云端记录" : "确认覆盖并留痕"}
          </button>
        </div>
      </div>
    </div>
  );
}

function App() {
  const initialMember = useMemo(() => {
    const savedMemberId = window.localStorage.getItem(MEMBER_STORAGE_KEY);
    return loginProfiles.find((member) => String(member.id) === savedMemberId) || null;
  }, []);
  const [accessState, setAccessState] = useState("checking");
  const [currentMember, setCurrentMember] = useState(null);
  const [page, setPage] = useState("dashboard");
  const [drawerMember, setDrawerMember] = useState(null);
  const [templateMember, setTemplateMember] = useState(null);
  const [observerEditingEntry, setObserverEditingEntry] = useState(null);
  const [resolvingBlockerEntry, setResolvingBlockerEntry] = useState(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [entryRevision, setEntryRevision] = useState(0);
  const [longTermItems, setLongTermItems] = useState(readLongTermItems);
  const [socialAccounts, setSocialAccounts] = useState(readSocialAccounts);
  const [dashboardDate, setDashboardDate] = useState(
    () => defaultDashboardDateForMember(null)
  );
  const [deletedEntities, setDeletedEntities] = useState([]);
  const [teamNotifications, setTeamNotifications] = useState([]);
  const [syncState, setSyncState] = useState({
    status: isSupabaseConfigured ? "pending" : "synced",
    pendingCount: 0,
    failedCount: 0,
    conflictCount: 0,
  });
  const todayKey = formatDateKey(new Date());

  const verifySavedAccess = async () => {
    const token = window.localStorage.getItem(ACCESS_SESSION_STORAGE_KEY);
    if (!token) {
      setAccessState("unauthorized");
      return;
    }
    setAccessState("checking");
    try {
      const result = await validateSharedAccess(token);
      if (!result?.ok) throw new Error("invalid_session");
      setAccessState("authorized");
      if (initialMember) {
        setCurrentMember(initialMember);
        setDashboardDate(defaultDashboardDateForMember(initialMember));
        setPage(requestedPageForMember(initialMember) || (initialMember.isObserver ? "dashboard" : "entry"));
      }
    } catch (error) {
      if (error.status === 401 || error.message === "invalid_session") {
        window.localStorage.removeItem(ACCESS_SESSION_STORAGE_KEY);
        setAccessState("unauthorized");
      } else {
        setAccessState("unavailable");
      }
    }
  };

  useEffect(() => {
    verifySavedAccess();
  }, []);
  const allEntries = useMemo(
    () => readAllDailyEntries(),
    [entryRevision, currentMember?.id, todayKey, syncState.status, syncState.pendingCount]
  );
  const todayEntries = useMemo(
    () => allEntries.filter((entry) => entry.date === todayKey),
    [allEntries, todayKey]
  );
  const dashboardEntries = useMemo(
    () => allEntries.filter((entry) => entry.date === dashboardDate),
    [allEntries, dashboardDate]
  );
  const submittedCount = todayEntries.filter(
    isEntryConfirmed
  ).length;
  const currentEntry = currentMember
    ? todayEntries.find((entry) => String(entry.memberId) === String(currentMember.id))
    : null;
  const assistNotifications = useMemo(() => {
    if (!currentMember || currentMember.isObserver) return [];
    return allEntries
      .filter(
        (entry) =>
          isEntryConfirmed(entry) &&
          entry.blockerType === "team" &&
          String(entry.blockerAssigneeId) === String(currentMember.id)
      )
      .map((entry) => {
        const requester = members.find(
          (member) => String(member.id) === String(entry.memberId)
        );
        const detailMember = buildDashboardMembers([entry]).find(
          (member) => String(member.id) === String(entry.memberId)
        );
        return requester && detailMember
          ? { kind: "blocker", entry, requester, member: detailMember }
          : null;
      })
      .filter(Boolean);
  }, [allEntries, currentMember]);
  const notifications = useMemo(() => {
    if (!currentMember) return [];
    const versionNotifications = teamNotifications
      .filter((notification) => notification.kind === "version_update")
      .filter((notification) => String(notification.actor_member_id) !== String(currentMember.id))
      .map((notification) => ({
        kind: "version",
        id: notification.id,
        title: notification.title,
        message: notification.message,
        entityKey: notification.entity_key,
        createdAt: notification.created_at,
        read: (notification.read_by_member_ids || []).some(
          (memberId) => String(memberId) === String(currentMember.id)
        ),
        actor:
          loginProfiles.find(
            (member) => String(member.id) === String(notification.actor_member_id)
          ) || observerMember,
      }));
    const resolutionNotifications = teamNotifications
      .filter(
        (notification) =>
          notification.kind === "blocker_resolved" &&
          String(notification.metadata?.targetMemberId) === String(currentMember.id)
      )
      .map((notification) => {
        const entry = allEntries.find(
          (record) =>
            `${record.memberId}:${record.date}` === notification.entity_key
        );
        const detailMember = entry
          ? buildDashboardMembers([entry]).find(
              (member) => String(member.id) === String(entry.memberId)
            )
          : null;
        return {
          kind: "blockerResolved",
          id: notification.id,
          title: notification.title,
          message: notification.message,
          createdAt: notification.created_at,
          read: (notification.read_by_member_ids || []).some(
            (memberId) => String(memberId) === String(currentMember.id)
          ),
          actor:
            loginProfiles.find(
              (member) => String(member.id) === String(notification.actor_member_id)
            ) || observerMember,
          entry,
          member: detailMember,
        };
      });
    return [...resolutionNotifications, ...versionNotifications, ...assistNotifications];
  }, [teamNotifications, assistNotifications, currentMember, allEntries]);
  const conflictJob = getPendingOperations().find((job) => job.state === "conflict");

  useEffect(() => {
    window.localStorage.setItem(LONG_TERM_STORAGE_KEY, JSON.stringify(longTermItems));
  }, [longTermItems]);

  useEffect(() => {
    window.localStorage.setItem(SOCIAL_ACCOUNT_STORAGE_KEY, JSON.stringify(socialAccounts));
  }, [socialAccounts]);

  useEffect(() => {
    const unsubscribe = subscribeToSyncState(setSyncState);
    const retry = () => flushSyncQueue();
    const retryWhenVisible = () => {
      if (document.visibilityState === "visible") retry();
    };
    retry();
    window.addEventListener("online", retry);
    window.addEventListener("focus", retry);
    window.addEventListener("pageshow", retry);
    document.addEventListener("visibilitychange", retryWhenVisible);
    return () => {
      unsubscribe();
      window.removeEventListener("online", retry);
      window.removeEventListener("focus", retry);
      window.removeEventListener("pageshow", retry);
      document.removeEventListener("visibilitychange", retryWhenVisible);
    };
  }, []);

  useEffect(() => {
    if (
      syncState.status === "synced" ||
      syncState.status === "conflict" ||
      !syncState.pendingCount
    ) return undefined;
    const timer = window.setInterval(() => flushSyncQueue(), 15_000);
    return () => window.clearInterval(timer);
  }, [syncState.status, syncState.pendingCount]);

  useEffect(() => {
    if (!isSupabaseConfigured || accessState !== "authorized") return undefined;
    let active = true;
    let refreshTimer = null;
    let refreshPromise = null;
    let refreshAgain = false;

    const applySnapshot = (cloudSnapshot) => {
      const snapshot = overlayPendingOperations(cloudSnapshot);
      if (!active || !snapshot) return;
      const dailyEntries = snapshot.dailyEntries.filter((entry) => !entry.deletedAt && !isAuditData(entry));
      const sharedLongTermItems = snapshot.longTermItems.filter((item) => !item.deletedAt && !isAuditData(item));
      const sharedSocialAccounts = snapshot.socialAccounts.filter((account) => !account.deletedAt && !isAuditData(account));
      const deleted = [
        ...snapshot.dailyEntries.filter((entry) => entry.deletedAt).map((entry) => ({
          ...entry,
          entityType: "daily_entry",
          entityKey: `${entry.memberId}:${entry.date}`,
          title: `${entry.memberName || "成员"} · ${formatShortDate(entry.date)}`,
          summary: getEntryDeliveryContents(entry).join("；") || "未填写推进内容",
        })),
        ...snapshot.longTermItems.filter((item) => item.deletedAt).map((item) => ({
          ...item,
          entityType: "long_term_item",
          entityKey: item.id,
          title: item.title,
          summary: item.currentFocus || "未填写当前重点",
        })),
        ...snapshot.socialAccounts.filter((account) => account.deletedAt).map((account) => ({
          ...account,
          entityType: "social_account",
          entityKey: account.id,
          title: account.name,
          summary: `${account.platform} · ${account.owner}`,
        })),
      ].sort((a, b) => String(b.deletedAt).localeCompare(String(a.deletedAt)));
      const dailyKeys = [];
      for (let index = 0; index < window.localStorage.length; index += 1) {
        const key = window.localStorage.key(index);
        if (key?.startsWith("daily-entry:")) dailyKeys.push(key);
      }
      dailyKeys.forEach((key) => window.localStorage.removeItem(key));
      dailyEntries.forEach((entry) => {
        window.localStorage.setItem(
          dailyEntryKey(entry.memberId, entry.date),
          JSON.stringify(entry)
        );
      });
      window.localStorage.setItem(
        LONG_TERM_STORAGE_KEY,
        JSON.stringify(sharedLongTermItems)
      );
      window.localStorage.setItem(
        SOCIAL_ACCOUNT_STORAGE_KEY,
        JSON.stringify(sharedSocialAccounts)
      );
      setLongTermItems(sharedLongTermItems);
      setSocialAccounts(sharedSocialAccounts);
      setTeamNotifications(snapshot.teamNotifications || []);
      setDeletedEntities(deleted);
      setEntryRevision((current) => current + 1);
    };

    const refreshFromCloud = async () => {
      if (!active) return;
      if (refreshPromise) {
        refreshAgain = true;
        return refreshPromise;
      }

      refreshPromise = (async () => {
        try {
          const snapshot = await fetchCloudSnapshot();
          applySnapshot(snapshot);
        } catch (error) {
          console.error("团队数据同步失败", error);
        }
      })();

      try {
        await refreshPromise;
      } finally {
        refreshPromise = null;
        if (active && refreshAgain) {
          refreshAgain = false;
          window.clearTimeout(refreshTimer);
          refreshTimer = window.setTimeout(refreshFromCloud, 0);
        }
      }
    };

    const scheduleRefresh = (delay = 0) => {
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(refreshFromCloud, delay);
    };

    scheduleRefresh();
    const unsubscribe = subscribeToCloudChanges(
      () => scheduleRefresh(180),
      (status, error) => {
        if (status === "SUBSCRIBED") {
          scheduleRefresh();
        } else if (error) {
          console.error("团队数据实时连接异常", status, error);
        }
      }
    );
    const handleFocus = () => scheduleRefresh();
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") scheduleRefresh();
    };
    const handlePageShow = () => scheduleRefresh();
    const handleOnline = () => scheduleRefresh();
    const fallbackRefreshTimer = window.setInterval(() => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        scheduleRefresh();
      }
    }, 60_000);

    window.addEventListener("focus", handleFocus);
    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      active = false;
      window.clearTimeout(refreshTimer);
      window.clearInterval(fallbackRefreshTimer);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      unsubscribe();
    };
  }, [accessState]);

  const resolveCurrentConflict = async (jobId, resolution) => {
    await resolveConflict(jobId, resolution);
    try {
      const snapshot = await fetchCloudSnapshot();
      if (snapshot) {
        const merged = overlayPendingOperations(snapshot);
        const activeDaily = merged.dailyEntries.filter((entry) => !entry.deletedAt && !isAuditData(entry));
        const keys = [];
        for (let index = 0; index < window.localStorage.length; index += 1) {
          const key = window.localStorage.key(index);
          if (key?.startsWith("daily-entry:")) keys.push(key);
        }
        keys.forEach((key) => window.localStorage.removeItem(key));
        activeDaily.forEach((entry) => window.localStorage.setItem(
          dailyEntryKey(entry.memberId, entry.date),
          JSON.stringify(entry)
        ));
        setLongTermItems(merged.longTermItems.filter((item) => !item.deletedAt));
        setSocialAccounts(merged.socialAccounts.filter((item) => !item.deletedAt));
        setEntryRevision((current) => current + 1);
      }
    } catch {
      // The queue keeps the chosen resolution and retries when connectivity returns.
    }
  };

  const loginAsMember = (member) => {
    window.localStorage.setItem(MEMBER_STORAGE_KEY, String(member.id));
    setCurrentMember(member);
    setDashboardDate(defaultDashboardDateForMember(member));
    setPage(requestedPageForMember(member) || (member.isObserver ? "dashboard" : "entry"));
    window.scrollTo({ top: 0 });
  };

  const authenticateDevice = async (password) => {
    const result = await authenticateSharedAccess(password);
    if (!result?.ok || !result.token) throw new Error("密码验证失败");
    window.localStorage.setItem(ACCESS_SESSION_STORAGE_KEY, result.token);
    setAccessState("authorized");
  };

  const switchMember = () => {
    window.localStorage.removeItem(MEMBER_STORAGE_KEY);
    setDrawerMember(null);
    setMobileOpen(false);
    setPage("dashboard");
    setCurrentMember(null);
    window.scrollTo({ top: 0 });
  };

  const openNotification = async (notification) => {
    if (notification.kind === "blockerResolved") {
      if (notification.member) setDrawerMember(notification.member);
      if (!notification.read) {
        setTeamNotifications((current) =>
          current.map((record) =>
            record.id === notification.id
              ? {
                  ...record,
                  read_by_member_ids: [
                    ...(record.read_by_member_ids || []),
                    String(currentMember.id),
                  ],
                }
              : record
          )
        );
        await markTeamNotificationRead({
          notificationId: notification.id,
          memberId: currentMember.id,
        }).catch(() => {
          setTeamNotifications((current) =>
            current.map((record) =>
              record.id === notification.id
                ? {
                    ...record,
                    read_by_member_ids: (record.read_by_member_ids || []).filter(
                      (memberId) => String(memberId) !== String(currentMember.id)
                    ),
                  }
                : record
            )
          );
        });
      }
      return;
    }
    if (notification.kind === "version") {
      setPage("longTerm");
      if (!notification.read) {
        setTeamNotifications((current) =>
          current.map((record) =>
            record.id === notification.id
              ? {
                  ...record,
                  read_by_member_ids: [
                    ...(record.read_by_member_ids || []),
                    String(currentMember.id),
                  ],
                }
              : record
          )
        );
        await markTeamNotificationRead({
          notificationId: notification.id,
          memberId: currentMember.id,
        }).catch(() => {
          setTeamNotifications((current) =>
            current.map((record) =>
              record.id === notification.id
                ? {
                    ...record,
                    read_by_member_ids: (record.read_by_member_ids || []).filter(
                      (memberId) => String(memberId) !== String(currentMember.id)
                    ),
                  }
                : record
            )
          );
        });
      }
      return;
    }
    setDrawerMember(notification.member);
    const entry = notification.entry;
    if (!entry.blockerReadAt && entry.blockerStatus !== "resolved") {
      await enqueueOperation("update_blocker_state", {
        memberId: entry.memberId,
        entryDate: entry.date,
        status: entry.blockerStatus || "open",
        actorMemberId: currentMember.id,
        resolutionNote: "",
        markRead: true,
        expectedRevision: Number(entry.revision || 0),
      }, { dedupeKey: `blocker-read:${entry.memberId}:${entry.date}` });
    }
  };

  const changeBlockerState = async (entry, status) => {
    const canChange =
      currentMember.isObserver ||
      String(currentMember.id) === String(entry.memberId) ||
      String(currentMember.id) === String(entry.blockerAssigneeId);
    if (!canChange) return;
    if (status === "resolved") {
      setResolvingBlockerEntry(entry);
      return;
    }
    await enqueueOperation("update_blocker_state", {
      memberId: entry.memberId,
      entryDate: entry.date,
      status,
      actorMemberId: currentMember.id,
      resolutionNote: "",
      markRead: true,
      expectedRevision: Number(entry.revision || 0),
    }, { dedupeKey: `blocker-state:${entry.memberId}:${entry.date}` });
    setDrawerMember(null);
  };

  const resolveBlocker = async (resolutionNote) => {
    const entry = resolvingBlockerEntry;
    if (!entry) return;
    await enqueueOperation("update_blocker_state", {
      memberId: entry.memberId,
      entryDate: entry.date,
      status: "resolved",
      actorMemberId: currentMember.id,
      resolutionNote,
      markRead: true,
      expectedRevision: Number(entry.revision || 0),
    }, { dedupeKey: `blocker-state:${entry.memberId}:${entry.date}` });
    setResolvingBlockerEntry(null);
    setDrawerMember(null);
  };

  if (accessState === "checking" || accessState === "unavailable") {
    return <AccessStatusScreen state={accessState} onRetry={verifySavedAccess} />;
  }

  if (!currentMember) {
    return (
      <MemberLogin
        onLogin={loginAsMember}
        accessAuthorized={accessState === "authorized"}
        onAuthenticate={authenticateDevice}
        savedMemberId={window.localStorage.getItem(MEMBER_STORAGE_KEY)}
      />
    );
  }

  return (
    <div className="app-shell">
      <Sidebar
        page={page}
        setPage={setPage}
        mobileOpen={mobileOpen}
        setMobileOpen={setMobileOpen}
        currentMember={currentMember}
        onSwitchMember={switchMember}
        submittedCount={submittedCount}
      />
      <div className="main-shell">
        <Topbar
          page={page}
          setMobileOpen={setMobileOpen}
          currentMember={currentMember}
          currentEntry={currentEntry}
          notifications={notifications}
          onOpenNotification={openNotification}
          syncState={syncState}
        />
        {page === "dashboard" && (
          <Dashboard
            setPage={setPage}
            openMember={setTemplateMember}
            currentMember={currentMember}
            todayEntries={dashboardEntries}
            allEntries={allEntries}
            longTermItems={longTermItems}
            socialAccounts={socialAccounts}
            selectedDate={dashboardDate}
            onDateChange={setDashboardDate}
          />
        )}
        {page === "entry" && (
          <Entry
            setPage={setPage}
            currentMember={currentMember}
            allEntries={allEntries}
            longTermItems={longTermItems}
            socialAccounts={socialAccounts}
            onBlockerAction={changeBlockerState}
            onEntryChange={() => setEntryRevision((current) => current + 1)}
          />
        )}
        {page === "history" && (
          <HistoryPage
            openMember={setDrawerMember}
            entries={allEntries}
            currentMember={currentMember}
          />
        )}
        {page === "longTerm" && (
          <LongTermPage
            items={longTermItems}
            setItems={setLongTermItems}
            currentMember={currentMember}
            entries={allEntries}
          />
        )}
        {page === "socialAccounts" && (
          <SocialAccountsPage
            accounts={socialAccounts}
            setAccounts={setSocialAccounts}
            currentMember={currentMember}
          />
        )}
        {page === "websiteAnalytics" && <WebsiteAnalyticsPage />}
        {page === "recycle" && (
          <RecycleBinPage
            deletedEntities={deletedEntities}
            currentMember={currentMember}
            onRestored={(entity) => {
              setDeletedEntities((current) =>
                current.filter((item) => !(item.entityType === entity.entityType && item.entityKey === entity.entityKey))
              );
            }}
          />
        )}
      </div>
      <MobileNavigation page={page} setPage={setPage} currentMember={currentMember} />
      <MemberDrawer
        member={drawerMember}
        onClose={() => setDrawerMember(null)}
        currentMember={currentMember}
        onEdit={(entry) => {
          setObserverEditingEntry(entry);
          setDrawerMember(null);
        }}
        onBlockerAction={changeBlockerState}
      />
      <EntryTemplateModal
        member={templateMember}
        currentMember={currentMember}
        onClose={() => setTemplateMember(null)}
        onOpenBlocker={(entry) => {
          const detailMember = buildDashboardMembers([entry]).find(
            (member) => String(member.id) === String(entry.memberId)
          );
          setTemplateMember(null);
          if (detailMember) setDrawerMember(detailMember);
        }}
      />
      {observerEditingEntry && (
        <ObserverEntryEditor
          entry={observerEditingEntry}
          currentMember={currentMember}
          onClose={() => setObserverEditingEntry(null)}
          onSaved={() => {
            setObserverEditingEntry(null);
            setEntryRevision((current) => current + 1);
          }}
        />
      )}
      {resolvingBlockerEntry && (
        <BlockerResolutionDialog
          entry={resolvingBlockerEntry}
          onClose={() => setResolvingBlockerEntry(null)}
          onConfirm={resolveBlocker}
        />
      )}
      <SyncConflictDialog job={conflictJob} onResolve={resolveCurrentConflict} />
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
