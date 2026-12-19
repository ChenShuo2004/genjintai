import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import teamLogo from "./assets/team-logo.png";
import ReviewCalendar from "./components/ReviewCalendar";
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
  FileText,
  History,
  LayoutDashboard,
  Link2,
  Menu,
  Moon,
  PenLine,
  Plus,
  Search,
  Send,
  Settings,
  RotateCcw,
  Sun,
  Target,
  Trash2,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Frame,
  FrameDescription,
  FrameFooter,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@/components/ui/frame";
import { Input } from "@/components/ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "@/components/ui/popover";
import { Progress, ProgressIndicator, ProgressTrack } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetDescription,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTab } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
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
  fetchCloudSnapshot,
  fetchWebsiteMetrics,
  getAuditHistory,
  isSupabaseConfigured,
  markTeamNotificationRead,
  restoreEntity,
  subscribeToCloudChanges,
  subscribeToWebsiteMetrics,
  updateBlockerState,
} from "./supabase";
import {
  enqueueOperation,
  flushSyncQueue,
  getPendingOperations,
  overlayPendingOperations,
  resolveConflict,
  subscribeToSyncState,
} from "./syncQueue";
import {
  LEAD_SOURCE_PLATFORMS,
  buildLeadFunnelSummary,
  createEmptyLeadFunnel,
  formatLeadCsvFields,
  formatLeadMarkdownLines,
  formatLeadSummaryCompact,
  getLeadPlatformsFromEntry,
  getLeadSearchableText,
  hasLeadFunnelContent,
  normalizeLeadFunnel,
  sanitizeLeadFunnelForSave,
  summarizeLeadFunnel,
} from "./lead-funnel";
import { LeadFunnelEntry } from "./components/LeadFunnelEntry";
import { LeadFunnelDashboard } from "./components/LeadFunnelDashboard";
import { LeadFunnelDetail } from "./components/LeadFunnelDetail";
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

const TEAM_ORDER_REPORTER_NAMES = new Set(["清源", "小昌"]);
const ORDER_REPORTER_NAMES = new Set([...TEAM_ORDER_REPORTER_NAMES, "陈硕"]);
const ORDER_DELIVERY_CYCLES = ["1天", "2天", "3-7天", "7天以上"];
const ORDER_AMOUNT_MODE_TOTAL = "total";
const canReportOrders = (memberName) => ORDER_REPORTER_NAMES.has(String(memberName || ""));
const isTeamOrderReporter = (memberName) => TEAM_ORDER_REPORTER_NAMES.has(String(memberName || ""));
const createBlankOrderItem = (sellerName = "", amountMode = ORDER_AMOUNT_MODE_TOTAL) => ({
  id: `order-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  sellerName,
  quantity: "1",
  orderType: "",
  amount: "",
  amountMode,
  deliveryCycle: "",
});
const normalizeOrderItemsForForm = (entry, reporterName) => {
  if (Array.isArray(entry?.orderItems) && entry.orderItems.length) {
    return entry.orderItems.map((item, index) => {
      const quantity = Math.max(1, Math.trunc(numberValue(item.quantity) || 1));
      const storedAmount = Math.max(0, numberValue(item.amount));
      const normalizedAmount = isTeamOrderReporter(reporterName)
        ? item.amountMode === ORDER_AMOUNT_MODE_TOTAL
          ? storedAmount
          : storedAmount * quantity
        : item.amountMode === ORDER_AMOUNT_MODE_TOTAL
        ? storedAmount / quantity
        : storedAmount;
      return {
        id: item.id || `saved-order-${index}`,
        sellerName: reporterName === "陈硕" ? "陈硕" : String(item.sellerName || ""),
        quantity: String(quantity),
        orderType: String(item.orderType || ""),
        amount: item.amount === 0 || item.amount ? String(normalizedAmount) : "",
        amountMode: isTeamOrderReporter(reporterName) ? ORDER_AMOUNT_MODE_TOTAL : "unit",
        deliveryCycle: String(item.deliveryCycle || ""),
      };
    });
  }
  if (entry?.orderStatus !== "yes") return [];
  const legacyCount = Math.max(1, Math.trunc(numberValue(entry?.orderCount)));
  return [{
    ...createBlankOrderItem(
      reporterName === "陈硕" ? "陈硕" : "",
      isTeamOrderReporter(reporterName) ? ORDER_AMOUNT_MODE_TOTAL : "unit",
    ),
    quantity: String(legacyCount),
    orderType: String(entry?.orderSummary || ""),
  }];
};
const extractEntryOrders = (entry) => {
  const reporterName = String(
    entry?.memberName
      || members.find((member) => String(member.id) === String(entry?.memberId))?.name
      || ""
  );
  if (!canReportOrders(reporterName) || entry?.orderStatus !== "yes") return [];
  if (Array.isArray(entry.orderItems) && entry.orderItems.length) {
    return entry.orderItems
      .map((item, index) => ({
        id: item.id || `${entry.memberId || reporterName}-order-${index}`,
        reporterName,
        sellerName: reporterName === "陈硕" ? "陈硕" : String(item.sellerName || ""),
        quantity: Math.max(1, Math.trunc(numberValue(item.quantity) || 1)),
        orderType: String(item.orderType || "").trim(),
        amount: numberValue(item.amount),
        amountMode: item.amountMode === ORDER_AMOUNT_MODE_TOTAL ? ORDER_AMOUNT_MODE_TOTAL : "unit",
        deliveryCycle: String(item.deliveryCycle || "").trim(),
      }))
      .filter((item) => item.sellerName && item.orderType);
  }
  const legacyCount = Math.max(0, Math.trunc(numberValue(entry?.orderCount)));
  const legacySummary = String(entry?.orderSummary || "").trim();
  return legacySummary && legacyCount > 0 ? [{
    id: `${entry.memberId || reporterName}-legacy-order`,
    reporterName,
    sellerName: reporterName,
    quantity: legacyCount,
    orderType: legacySummary,
    amount: 0,
    amountMode: "unit",
    deliveryCycle: "",
    legacy: true,
  }] : [];
};

const getOrderTotalAmount = (order) =>
  Math.max(0, order.amount) * (order.amountMode === ORDER_AMOUNT_MODE_TOTAL ? 1 : order.quantity);

const observerMember = {
  id: "observer-thinking",
  name: "思考中",
  initials: "思",
  color: "#3f5547",
  isObserver: true,
};

const loginProfiles = [...members, observerMember];
const MEMBER_STORAGE_KEY = "genjintai-current-member";
const requestedPageForMember = (member) => {
  const requestedPage = new URLSearchParams(window.location.search).get("page");
  if (requestedPage === "entry" && !member?.isObserver) return "entry";
  if (requestedPage === "dashboard") return "dashboard";
  if (requestedPage === "reviews") return "reviews";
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

const statusBadgeVariant = {
  进行中: "info",
  开发中: "info",
  待开发: "warning",
  已上线: "success",
  暂停维护: "secondary",
  未标注: "outline",
  已完成: "success",
  已提交: "success",
  待同步: "warning",
  同步失败: "warning",
  版本冲突: "warning",
  已填写: "success",
  无咨询: "secondary",
  等待反馈: "warning",
  暂停: "secondary",
  草稿: "secondary",
  未填写: "outline",
};

const statusClass = statusBadgeVariant;

function StatusBadge({ status, size = "default", className }) {
  return (
    <Badge variant={statusBadgeVariant[status] || "secondary"} size={size} className={className}>
      {status}
    </Badge>
  );
}

function Avatar({ member, small = false, className = "" }) {
  return (
    <span
      className={cn(
        "inline-grid shrink-0 place-items-center font-semibold text-white shadow-xs ring-1 ring-inset ring-white/20 select-none",
        small ? "size-7 rounded-lg text-xs" : "size-9 rounded-xl text-sm",
        className,
      )}
      style={{ background: member.color || "#52525b" }}
      aria-label={member.name}
    >
      {member.initials || member.name.slice(0, 1)}
    </span>
  );
}

function Sidebar({ page, setPage, mobileOpen, setMobileOpen, currentMember, onSwitchMember, submittedCount }) {
  const nav = [
    { id: "dashboard", label: "今日总览", icon: LayoutDashboard },
    ...(currentMember.isObserver ? [{ id: "reviews", label: "四天复盘", icon: CalendarDays }] : []),
    { id: "entry", label: "填写进度", icon: PenLine },
    ...(!currentMember.isObserver ? [{ id: "reviews", label: "四天复盘", icon: CalendarDays }] : []),
    { id: "longTerm", label: "长期事项", icon: Target },
    { id: "socialAccounts", label: "自媒体账户", icon: Link2 },
    { id: "websiteAnalytics", label: "网站数据", icon: BarChart3 },
    { id: "history", label: "历史记录", icon: History },
    { id: "recycle", label: "回收站", icon: Trash2 },
  ].filter((item) => !(currentMember.isObserver && item.id === "entry"));
  const progressPercent = Math.round((submittedCount / members.length) * 100);

  return (
    <>
      {mobileOpen && (
        <button
          type="button"
          className="fixed inset-0 z-40 bg-black/32 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-label="关闭导航"
        />
      )}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-sidebar-border bg-sidebar px-3.5 py-4 transition-transform duration-200 ease-out lg:z-30 lg:translate-x-0",
          mobileOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full",
        )}
      >
        <div className="flex items-center gap-2.5 px-1.5 pb-4">
          <div className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-lg border bg-background p-1 shadow-xs/5">
            <img className="size-full object-contain" src={teamLogo} alt="" />
          </div>
          <strong className="truncate font-heading text-sm font-semibold tracking-tight text-foreground">跟进台</strong>
          <Button
            variant="ghost"
            size="icon-sm"
            className="ml-auto lg:hidden"
            onClick={() => setMobileOpen(false)}
            aria-label="关闭侧边栏"
          >
            <X />
          </Button>
        </div>

        <nav className="grid gap-0.5" aria-label="主导航">
          {nav.map((item) => {
            const Icon = item.icon;
            const active = page === item.id;
            return (
              <button
                type="button"
                key={item.id}
                onClick={() => {
                  setPage(item.id);
                  setMobileOpen(false);
                }}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left text-sm font-medium transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "border-border bg-background text-foreground shadow-xs/5"
                    : "border-transparent text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                )}
              >
                <Icon
                  size={16}
                  className={cn(
                    "shrink-0 transition-colors",
                    active ? "text-foreground" : "text-muted-foreground",
                  )}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-auto space-y-3 pt-4">
          <div className="space-y-2 rounded-xl border bg-background px-3 py-2.5 shadow-xs/5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">今日已提交</span>
              <span className="font-semibold tabular-nums text-foreground">
                {submittedCount} / {members.length}
              </span>
            </div>
            <Progress value={progressPercent}>
              <ProgressTrack>
                <ProgressIndicator />
              </ProgressTrack>
            </Progress>
          </div>

          <div className="flex items-center gap-2.5 px-1 pt-1">
            <Avatar member={currentMember} small />
            <div className="grid min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <strong className="truncate text-sm font-medium text-foreground">
                  {currentMember.name}
                </strong>
                {currentMember.isObserver && (
                  <Badge variant="info" size="sm">观察</Badge>
                )}
              </div>
              <button
                type="button"
                onClick={onSwitchMember}
                className="w-max cursor-pointer text-left text-xs text-muted-foreground transition-colors hover:text-foreground"
              >
                切换成员
              </button>
            </div>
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
        { id: "reviews", label: "复盘", icon: CalendarDays },
        { id: "longTerm", label: "事项", icon: Target },
        { id: "socialAccounts", label: "账户", icon: Link2 },
        { id: "websiteAnalytics", label: "网站", icon: BarChart3 },
        { id: "history", label: "记录", icon: History },
        { id: "recycle", label: "回收站", icon: Trash2 },
      ]
    : [
        { id: "dashboard", label: "总览", icon: LayoutDashboard },
        { id: "entry", label: "填写", icon: PenLine },
        { id: "reviews", label: "复盘", icon: CalendarDays },
        { id: "longTerm", label: "事项", icon: Target },
        { id: "socialAccounts", label: "账户", icon: Link2 },
        { id: "websiteAnalytics", label: "网站", icon: BarChart3 },
        { id: "history", label: "记录", icon: History },
      ];
  return (
    <nav
      className="fixed inset-x-2.5 bottom-2 z-40 flex gap-0.5 overflow-x-auto rounded-2xl border bg-popover/95 p-1.5 shadow-lg/10 backdrop-blur-md lg:hidden"
      style={{ bottom: "max(8px, env(safe-area-inset-bottom))" }}
      aria-label="手机端主导航"
    >
      {navigation.map((item) => {
        const Icon = item.icon;
        const active = page === item.id;
        return (
          <button
            key={item.id}
            type="button"
            className={cn(
              "flex min-h-12 min-w-14 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10px] font-medium transition-colors",
              active
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
            aria-current={active ? "page" : undefined}
            onClick={() => {
              setPage(item.id);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <Icon size={17} />
            <span className="truncate">{item.label}</span>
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
  darkMode,
  onToggleTheme,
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
    reviews: "四天复盘",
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
  const syncVariant =
    syncState.status === "synced"
      ? "success"
      : syncState.status === "failed" || syncState.status === "conflict"
        ? "error"
        : "warning";

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b bg-background/85 px-4 backdrop-blur-md sm:px-7">
      <div className="flex items-center gap-2.5">
        <Button
          variant="ghost"
          size="icon-sm"
          className="lg:hidden"
          onClick={() => setMobileOpen(true)}
          aria-label="打开导航菜单"
        >
          <Menu />
        </Button>
        <strong className="font-heading text-sm font-semibold tracking-tight text-foreground sm:text-base">
          {titles[page]}
        </strong>
      </div>

      <div className="flex items-center gap-2">
        {syncState.status !== "synced" && (
          <button
            type="button"
            onClick={() => flushSyncQueue()}
            title="点击重新同步"
            className="cursor-pointer"
          >
            <Badge variant={syncVariant} size="lg" className="gap-1.5 rounded-full px-2.5">
              <CloudOff size={13} />
              <span className="hidden sm:inline">
                {syncState.status === "syncing"
                  ? "同步中"
                  : syncState.status === "failed"
                    ? `同步失败 · ${syncState.failedCount}`
                    : syncState.status === "conflict"
                      ? `版本冲突 · ${syncState.conflictCount}`
                      : `待同步 · ${syncState.pendingCount}`}
              </span>
            </Badge>
          </button>
        )}

        <span className="hidden text-xs tabular-nums text-muted-foreground md:inline">
          {formatDisplayDate(currentDate)}
        </span>

        {!currentMember.isObserver && (
          <Badge
            variant={isSubmitted ? "success" : "outline"}
            className="hidden sm:inline-flex"
          >
            {entryState}
          </Badge>
        )}

        <Button
          variant="ghost"
          size="icon"
          onClick={onToggleTheme}
          aria-label={darkMode ? "切换浅色主题" : "切换深色主题"}
          title={darkMode ? "切换浅色主题" : "切换深色主题"}
        >
          {darkMode ? <Sun /> : <Moon />}
        </Button>

        <Popover open={notificationsOpen} onOpenChange={setNotificationsOpen}>
          <PopoverTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                className="relative"
                aria-label={`团队通知，${unreadNotificationCount} 条未读`}
              />
            }
          >
            <Bell />
            {unreadNotificationCount > 0 && (
              <span className="absolute top-0.5 right-0.5 grid min-w-4 h-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white ring-2 ring-background tabular-nums">
                {unreadNotificationCount}
              </span>
            )}
          </PopoverTrigger>
          <PopoverPopup align="end" sideOffset={8} className="w-[min(370px,calc(100vw-24px))] [&_[data-slot=popover-viewport]]:p-0">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <div className="grid gap-0.5">
                <strong className="text-sm font-semibold text-foreground">团队通知</strong>
                <span className="text-xs text-muted-foreground">
                  {unreadNotificationCount} 条未读 · {unresolvedNotifications.length} 条卡点未解决
                </span>
              </div>
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={() => setNotificationsOpen(false)}
                aria-label="关闭通知"
              >
                <X />
              </Button>
            </div>
            {notifications.length ? (
              <div className="max-h-96 overflow-y-auto divide-y">
                {versionNotifications.length > 0 && (
                  <div className="bg-muted/60 px-4 py-1.5 text-[11px] font-medium text-muted-foreground">
                    版本更新
                  </div>
                )}
                {versionNotifications.map((notification) => (
                  <button
                    type="button"
                    key={notification.id}
                    onClick={() => {
                      setNotificationsOpen(false);
                      onOpenNotification(notification);
                    }}
                    className={cn(
                      "flex w-full cursor-pointer items-start gap-2.5 px-4 py-3 text-left transition-colors hover:bg-accent",
                      notification.read && "opacity-65",
                    )}
                  >
                    <Avatar member={notification.actor} small />
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <strong className="truncate text-xs font-semibold text-foreground">{notification.title}</strong>
                      <p className="m-0 truncate text-xs text-muted-foreground">{notification.actor.name}：{notification.message}</p>
                      <small className="text-[11px] text-muted-foreground/80">{new Date(notification.createdAt).toLocaleString("zh-CN")}</small>
                    </span>
                    <ChevronRight size={14} className="mt-1 shrink-0 text-muted-foreground" />
                  </button>
                ))}
                {resolutionNotifications.length > 0 && (
                  <div className="bg-muted/60 px-4 py-1.5 text-[11px] font-medium text-muted-foreground">
                    协助结果
                  </div>
                )}
                {resolutionNotifications.map((notification) => (
                  <button
                    type="button"
                    key={notification.id}
                    onClick={() => {
                      setNotificationsOpen(false);
                      onOpenNotification(notification);
                    }}
                    className={cn(
                      "flex w-full cursor-pointer items-start gap-2.5 px-4 py-3 text-left transition-colors hover:bg-accent",
                      notification.read && "opacity-65",
                    )}
                  >
                    <Avatar member={notification.actor} small />
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <strong className="truncate text-xs font-semibold text-foreground">{notification.title}</strong>
                      <p className="m-0 truncate text-xs text-muted-foreground">{notification.message}</p>
                      <small className="text-[11px] text-muted-foreground/80">{new Date(notification.createdAt).toLocaleString("zh-CN")}</small>
                    </span>
                    <ChevronRight size={14} className="mt-1 shrink-0 text-muted-foreground" />
                  </button>
                ))}
                {unresolvedNotifications.length > 0 && (
                  <div className="bg-muted/60 px-4 py-1.5 text-[11px] font-medium text-muted-foreground">
                    协助请求
                  </div>
                )}
                {unresolvedNotifications.map((notification) => (
                  <button
                    type="button"
                    key={`${notification.entry.memberId}-${notification.entry.date}`}
                    onClick={() => {
                      setNotificationsOpen(false);
                      onOpenNotification(notification);
                    }}
                    className="flex w-full cursor-pointer items-start gap-2.5 px-4 py-3 text-left transition-colors hover:bg-accent"
                  >
                    <Avatar member={notification.requester} small />
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <strong className="truncate text-xs font-semibold text-foreground">
                        {notification.requester.name} 需要你协助 · {notification.entry.blockerStatus === "in_progress" ? "处理中" : "待处理"}
                      </strong>
                      <p className="m-0 truncate text-xs text-muted-foreground">{notification.entry.blockerDescription}</p>
                      <small className="text-[11px] text-muted-foreground/80">
                        {formatShortDate(notification.entry.date)} · {formatEntryTime(notification.entry.updatedAt)} 提交
                      </small>
                    </span>
                    <ChevronRight size={14} className="mt-1 shrink-0 text-muted-foreground" />
                  </button>
                ))}
                {resolvedNotifications.length > 0 && (
                  <div className="bg-muted/60 px-4 py-1.5 text-[11px] font-medium text-muted-foreground">
                    已解决历史
                  </div>
                )}
                {resolvedNotifications.map((notification) => (
                  <button
                    type="button"
                    key={`resolved-${notification.entry.memberId}-${notification.entry.date}`}
                    onClick={() => {
                      setNotificationsOpen(false);
                      onOpenNotification(notification);
                    }}
                    className="flex w-full cursor-pointer items-start gap-2.5 px-4 py-3 text-left opacity-65 transition-colors hover:bg-accent"
                  >
                    <Avatar member={notification.requester} small />
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <strong className="truncate text-xs font-semibold text-foreground">{notification.requester.name} 的请求已解决</strong>
                      <p className="m-0 truncate text-xs text-muted-foreground">
                        {notification.entry.blockerResolutionNote || notification.entry.blockerDescription}
                      </p>
                      <small className="text-[11px] text-muted-foreground/80">{formatShortDate(notification.entry.date)}</small>
                    </span>
                    <ChevronRight size={14} className="mt-1 shrink-0 text-muted-foreground" />
                  </button>
                ))}
              </div>
            ) : (
              <Empty className="py-10 md:py-10">
                <EmptyHeader>
                  <EmptyMedia variant="icon" className="mb-3">
                    <CheckCircle2 />
                  </EmptyMedia>
                  <EmptyTitle className="text-sm font-semibold">目前没有团队通知</EmptyTitle>
                  <EmptyDescription className="text-xs">
                    版本更新、协助请求或解决回执会出现在这里。
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            )}
          </PopoverPopup>
        </Popover>
      </div>
    </header>
  );
}

function StatCard({ label, value, suffix, note, accent, onClick }) {
  return (
    <Card
      render={onClick ? <button type="button" onClick={onClick} /> : <article />}
      className={cn(
        "gap-1.5 p-4 text-left transition-all",
        onClick && "cursor-pointer hover:border-foreground/20 hover:shadow-sm",
        accent && "border-destructive/32 bg-destructive/[0.03]",
      )}
    >
      <span className="truncate text-xs font-medium text-muted-foreground">{label}</span>
      <div className="flex items-baseline gap-1 font-heading text-2xl font-bold tracking-tight text-foreground tabular-nums">
        {value}
        {suffix && <span className="text-xs font-medium text-muted-foreground">{suffix}</span>}
      </div>
      <span className="truncate text-xs text-muted-foreground">{note}</span>
    </Card>
  );
}

function MemberRow({ member, onOpen, mode = "全部" }) {
  const pendingMode = mode === "待办未完成" && member.pendingPlans?.length;
  const blockerMode = mode === "有卡点" && member.openBlockers?.length;
  const firstPendingPlan = member.pendingPlans?.[0];
  const firstOpenBlocker = member.openBlockers?.[0];
  return (
    <button
      type="button"
      onClick={() => onOpen(member)}
      className={cn(
        "group grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto_16px] items-center gap-x-3 gap-y-2 border-b px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-accent/60 md:grid-cols-[minmax(148px,1fr)_minmax(240px,2.3fr)_minmax(150px,1.2fr)_110px_16px]",
        member.status === "未填写" && "opacity-65",
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <Avatar member={member} small />
        <div className="grid min-w-0">
          <strong className="truncate text-sm font-medium text-foreground">{member.name}</strong>
          {member.projectNames?.length > 0 && (
            <span className="truncate text-xs text-muted-foreground">
              {member.projectNames.join(" · ")}
            </span>
          )}
        </div>
      </div>

      <div className="col-span-full row-start-2 min-w-0 pl-9.5 md:col-span-1 md:row-start-auto md:pl-0">
        <p className="m-0 truncate text-sm text-foreground">
          {pendingMode
            ? `${member.pendingPlans.length} 项待办尚未推进`
            : blockerMode
              ? `${member.openBlockers.length} 个卡点尚未解决`
              : member.work}
        </p>
        {(pendingMode || blockerMode || (member.result && member.result !== "—")) && (
          <span
            className={cn(
              "mt-0.5 flex items-center gap-1.5 truncate text-xs",
              blockerMode
                ? "text-destructive-foreground"
                : pendingMode
                  ? "text-warning-foreground"
                  : "text-muted-foreground",
            )}
          >
            {pendingMode ? (
              <Clock3 size={12} className="shrink-0" />
            ) : blockerMode ? (
              <AlertCircle size={12} className="shrink-0" />
            ) : (
              <Check size={12} className="shrink-0 text-success" />
            )}
            <span className="truncate">
              {pendingMode
                ? firstPendingPlan.content
                : blockerMode
                  ? firstOpenBlocker.blockerDescription || "未填写具体卡点"
                  : member.result}
            </span>
          </span>
        )}
      </div>

      <div className="hidden min-w-0 md:block">
        <p className="m-0 truncate text-xs text-muted-foreground">
          {pendingMode
            ? `写于 ${formatShortDate(firstPendingPlan.sourceDate)}`
            : blockerMode
              ? `提出于 ${formatShortDate(firstOpenBlocker.date)}`
              : member.tomorrow}
        </p>
      </div>

      <div className="flex items-center justify-end gap-2 whitespace-nowrap md:justify-start">
        <StatusBadge status={member.status} />
        {member.time !== "—" && (
          <small className="text-xs text-muted-foreground tabular-nums">{member.time}</small>
        )}
      </div>

      <ChevronRight
        size={15}
        className="text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
      />
    </button>
  );
}

function SocialCard({ item, dayLabel = "今天", onOpen }) {
  return (
    <Card
      render={
        <article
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
        />
      }
      className="cursor-pointer p-4 transition-all hover:border-foreground/20 hover:shadow-sm"
    >
      <div className="flex items-center gap-2.5">
        <span
          className="grid size-7 shrink-0 place-items-center rounded-lg border bg-muted/70 text-xs font-bold"
          style={{ color: item.color }}
        >
          {item.short}
        </span>
        <strong className="truncate text-sm font-semibold text-foreground">{item.name}</strong>
        <span className="ml-auto text-xs text-muted-foreground tabular-nums">
          {item.posts} 条 · {item.accountCount} 账户
        </span>
      </div>

      <div className="my-3.5 grid grid-cols-3 gap-2">
        <div className="grid gap-0.5">
          <span className="text-xs text-muted-foreground">曝光</span>
          <strong className="font-heading text-base font-bold tabular-nums text-foreground">{item.exposure}</strong>
        </div>
        <div className="grid gap-0.5">
          <span className="text-xs text-muted-foreground">互动</span>
          <strong className="font-heading text-base font-bold tabular-nums text-foreground">{item.engagement}</strong>
        </div>
        <div className="grid gap-0.5">
          <span className="text-xs text-muted-foreground">涨粉</span>
          <strong className="font-heading text-base font-bold tabular-nums text-foreground">+{item.followers}</strong>
        </div>
      </div>

      <div className="flex items-center gap-2 border-t pt-2.5 text-xs text-muted-foreground">
        {item.owners.length > 0 && (
          <div className="flex -space-x-1.5">
            {item.owners.map((owner, index) => (
              <i
                key={owner}
                style={{ zIndex: 4 - index }}
                className="grid size-5 place-items-center rounded-full bg-primary text-[10px] font-semibold not-italic text-primary-foreground ring-2 ring-card"
              >
                {owner}
              </i>
            ))}
          </div>
        )}
        <span className="truncate">
          {item.owners.length ? `${item.owners.length} 人提交` : `${dayLabel}暂无数据`}
        </span>
        <ChevronRight size={13} className="ml-auto shrink-0 text-muted-foreground/60" />
      </div>
    </Card>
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
  const gridValues = [0, 0.25, 0.5, 0.75, 1].map(
    (ratio) => Math.round((minValue + valueRange * ratio) * 100) / 100
  );
  const xAt = (index) =>
    padding.left + (trend.dateKeys.length === 1 ? plotWidth / 2 : (plotWidth * index) / (trend.dateKeys.length - 1));
  const yAt = (value) => padding.top + plotHeight - ((value - minValue) / valueRange) * plotHeight;

  return (
    <div className="overflow-x-auto">
      <svg
        className="block h-auto w-full min-w-[580px]"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="最近 7 天成员数据折线图"
      >
        {gridValues.map((value, index) => {
          const y = yAt(value);
          return (
            <g key={`${value}-${index}`}>
              <line x1={padding.left} y1={y} x2={width - padding.right} y2={y} stroke="var(--border)" strokeWidth="1" />
              <text x={padding.left - 10} y={y + 3} textAnchor="end" fill="var(--muted-foreground)" fontSize="11">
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
            fill="var(--muted-foreground)"
            fontSize="11"
            fontWeight="500"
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
              <polyline points={points} fill="none" stroke={record.member.color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              {record[metric].map((value, index) => (
                <circle
                  key={`${record.member.id}-${trend.dateKeys[index]}`}
                  cx={xAt(index)}
                  cy={yAt(value)}
                  r="4"
                  fill={record.member.color}
                  stroke="var(--background)"
                  strokeWidth="2"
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
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogPopup className="max-w-4xl">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <span
              className="grid size-10 shrink-0 place-items-center rounded-xl border bg-muted/70 text-sm font-bold"
              style={{ color: platform.color }}
            >
              {platform.short}
            </span>
            <div>
              <DialogTitle>{platform.name} · 成员趋势</DialogTitle>
              <DialogDescription className="mt-1">
                {dateRange}，仅统计正式提交的日报。
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <DialogPanel>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <Tabs value={metric} onValueChange={setMetric}>
              <TabsList>
                {socialTrendMetrics.map((item) => (
                  <TabsTab key={item.key} value={item.key}>
                    {item.label}
                  </TabsTab>
                ))}
              </TabsList>
            </Tabs>
            <Badge variant="secondary">{trend.series.length} 位成员有数据</Badge>
          </div>

          {trend.series.length ? (
            <div className="grid gap-5">
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {trend.series.map((record) => (
                  <span key={record.member.id} className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <i className="size-2.5 rounded-full" style={{ background: record.member.color }} />
                    {record.member.name}
                  </span>
                ))}
              </div>
              <SocialTrendChart trend={trend} metric={metric} />
              <Frame>
                <FramePanel className="p-0 overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>成员</TableHead>
                        <TableHead>账户</TableHead>
                        <TableHead>发布</TableHead>
                        <TableHead>曝光 / 播放</TableHead>
                        <TableHead>互动</TableHead>
                        <TableHead>新增粉丝</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {trend.series
                        .slice()
                        .sort((first, second) => second.totals[metric] - first.totals[metric])
                        .map((record) => (
                          <TableRow key={record.member.id}>
                            <TableCell>
                              <div className="flex items-center gap-2">
                                <Avatar member={record.member} small />
                                <strong className="font-medium text-foreground">{record.member.name}</strong>
                              </div>
                            </TableCell>
                            <TableCell className="tabular-nums">{record.accountCount}</TableCell>
                            <TableCell className="tabular-nums">{record.totals.posts.toLocaleString("zh-CN")}</TableCell>
                            <TableCell className="tabular-nums">{record.totals.exposure.toLocaleString("zh-CN")}</TableCell>
                            <TableCell className="tabular-nums">{record.totals.engagement.toLocaleString("zh-CN")}</TableCell>
                            <TableCell className={cn("font-semibold tabular-nums", record.totals.followers >= 0 ? "text-success-foreground" : "text-destructive-foreground")}>
                              {record.totals.followers >= 0 ? "+" : ""}{record.totals.followers.toLocaleString("zh-CN")}
                            </TableCell>
                          </TableRow>
                        ))}
                    </TableBody>
                  </Table>
                </FramePanel>
              </Frame>
            </div>
          ) : (
            <Empty className="py-12">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <TrendingUp />
                </EmptyMedia>
                <EmptyTitle className="text-base">最近 7 天还没有可比较的数据</EmptyTitle>
                <EmptyDescription>
                  成员提交这个平台的账户数据后，会在这里形成折线和对比表。
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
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
  const todayOrders = useMemo(
    () => submittedEntries.flatMap(extractEntryOrders),
    [submittedEntries]
  );
  const totalOrderCount = todayOrders.reduce((sum, order) => sum + order.quantity, 0);
  const totalOrderAmount = todayOrders.reduce(
    (sum, order) => sum + getOrderTotalAmount(order),
    0
  );
  const leadSummary = useMemo(
    () => buildLeadFunnelSummary({ todayEntries, members, formatEntryTime }),
    [todayEntries]
  );
  const submittedPercentage = Math.round((submittedEntries.length / members.length) * 100);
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
  const jumpToLeadFunnel = () => {
    document.getElementById("today-lead-funnel")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return (
    <div className="mx-auto max-w-[1380px] space-y-5 px-4 py-6 pb-24 sm:px-7 lg:pb-14">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="m-0 font-heading text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
          {isToday ? "今日团队进度" : `${currentMonth}月${currentDay}日 · 团队进度`}
        </h1>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative inline-flex items-center">
            <CalendarDays size={14} className="pointer-events-none absolute left-2.5 text-muted-foreground" />
            <input
              type="date"
              className="coss-date-input pl-8"
              value={selectedDate}
              max={formatDateKey(new Date())}
              onInput={(event) => onDateChange(event.currentTarget.value)}
              onChange={(event) => onDateChange(event.target.value)}
            />
          </div>
          {!currentMember.isObserver && (
            <Button onClick={() => setPage("entry")}>
              <PenLine /> 填写进度
            </Button>
          )}
        </div>
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label="已提交"
          value={submittedEntries.length}
          suffix={`/ ${members.length}`}
          note={`完成率 ${submittedPercentage}%`}
        />
        <StatCard
          label="未解决卡点"
          value={unresolvedBlockers.length}
          suffix="个"
          note={teamBlockerCount ? `${teamBlockerCount} 个待协助` : "暂无卡点"}
          accent={unresolvedBlockers.length > 0}
          onClick={() => jumpToTeamProgress("有卡点")}
        />
        <StatCard
          label={`${isToday ? "今日" : "当天"}咨询`}
          value={leadSummary.totals.inquiries.toLocaleString("zh-CN")}
          suffix={`· ${leadSummary.totals.deals}单`}
          note={`进微信 ${leadSummary.totals.wechatAdded} · ${leadSummary.filledCount}/${members.length} 已填`}
          onClick={jumpToLeadFunnel}
        />
        <StatCard
          label={`${isToday ? "今日" : "当天"}出单情况`}
          value={totalOrderCount}
          suffix="单"
          note={totalOrderCount
            ? `总价 ¥${totalOrderAmount.toLocaleString("zh-CN", { maximumFractionDigits: 2 })}`
            : `${isToday ? "今日" : "当天"}无出单`}
        />
        <StatCard
          label="事项推进"
          value={todayProjectUpdateCount}
          suffix="次"
          note={todayProjectGroups.length ? `${todayProjectGroups.length} 个事项` : "暂无更新"}
          onClick={() => setPage("longTerm")}
        />
        <Card
          render={
            <button
              type="button"
              onClick={() => setPage("websiteAnalytics")}
              aria-label={`${selectedWebsiteMetric ? `${formatShortDate(selectedWebsiteMetric.date)}网站访问` : "网站访问"}：PV ${selectedWebsiteMetric?.pv || 0}，UV ${selectedWebsiteMetric?.uv || 0}。查看网站趋势`}
            />
          }
          className="col-span-2 cursor-pointer gap-1.5 p-4 text-left transition-all hover:border-foreground/20 hover:shadow-sm lg:col-span-1"
        >
          <span className="truncate text-xs font-medium text-muted-foreground">
            {websiteMetricUsesEarlierDate
              ? `网站访问 · ${formatShortDate(selectedWebsiteMetric.date)}`
              : "网站访问"}
          </span>
          <div className="flex items-center gap-3">
            <span className="flex items-baseline gap-1">
              <strong className="font-heading text-2xl font-bold tabular-nums text-foreground">
                {formatAnalyticsNumber(selectedWebsiteMetric?.pv)}
              </strong>
              <small className="text-[11px] font-medium text-muted-foreground">PV</small>
            </span>
            <Separator orientation="vertical" className="h-4" />
            <span className="flex items-baseline gap-1">
              <strong className="font-heading text-2xl font-bold tabular-nums text-foreground">
                {formatAnalyticsNumber(selectedWebsiteMetric?.uv)}
              </strong>
              <small className="text-[11px] font-medium text-muted-foreground">UV</small>
            </span>
          </div>
          <span className="truncate text-xs text-muted-foreground">
            {selectedWebsiteMetric ? "每日 21:00 更新" : "暂无同步数据"}
          </span>
        </Card>
      </section>

      <Frame id="team-progress" className="scroll-mt-20">
        <FrameHeader className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
          <FrameTitle>成员进度</FrameTitle>
          <Tabs value={filter} onValueChange={setFilter}>
            <TabsList className="max-w-full overflow-x-auto">
              {[
                { name: "未提交", count: dashboardMembers.filter((m) => m.status !== "已提交").length },
                { name: "全部", count: dashboardMembers.length },
                { name: "有卡点", count: dashboardMembers.filter((m) => m.openBlockers.length).length },
                { name: "待办未完成", count: dashboardMembers.filter((m) => m.pendingPlans.length).length },
              ].map(({ name, count }) => (
                <TabsTab key={name} value={name} className="gap-1.5">
                  <span>{name}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
                </TabsTab>
              ))}
            </TabsList>
          </Tabs>
        </FrameHeader>
        <FramePanel className="p-0 overflow-hidden">
          <div className="hidden border-b bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground md:grid md:grid-cols-[minmax(148px,1fr)_minmax(240px,2.3fr)_minmax(150px,1.2fr)_110px_16px] md:gap-x-3">
            <span>成员</span>
            <span>今日推进</span>
            <span>明日动作</span>
            <span>状态</span>
            <span />
          </div>
          <div>
            {filtered.length ? (
              filtered.map((member) => (
                <MemberRow key={member.id} member={member} onOpen={openMember} mode={filter} />
              ))
            ) : (
              <Empty className="py-10 md:py-12">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <CheckCircle2 />
                  </EmptyMedia>
                  <EmptyTitle className="text-base">
                    {filter === "有卡点"
                      ? "没有未解决卡点"
                      : filter === "待办未完成"
                        ? "没有未完成待办"
                        : "当前筛选下没有成员"}
                  </EmptyTitle>
                </EmptyHeader>
              </Empty>
            )}
          </div>
        </FramePanel>
      </Frame>

      <LeadFunnelDashboard
        leadSummary={leadSummary}
        members={members}
        dashboardMembers={dashboardMembers}
        allEntries={allEntries}
        selectedDate={selectedDate}
        isToday={isToday}
        openMember={openMember}
        AvatarComponent={Avatar}
        StatusBadgeComponent={StatusBadge}
        getRecentDateKeys={getRecentDateKeys}
        formatShortDate={formatShortDate}
      />

      <Frame id="today-social-data" className="scroll-mt-20">
        <FrameHeader className="py-3">
          <FrameTitle>{isToday ? "今日" : "当天"}自媒体数据</FrameTitle>
        </FrameHeader>
        <FramePanel className="p-3">
          <div className="grid gap-3 md:grid-cols-3">
            {socialSummary.map((item) => (
              <SocialCard
                key={item.key}
                item={item}
                dayLabel={isToday ? "今天" : "当天"}
                onOpen={setSelectedSocialPlatform}
              />
            ))}
          </div>
        </FramePanel>
      </Frame>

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
  const isOrderReporter = canReportOrders(currentMember.name);
  const [orderStatus, setOrderStatus] = useState(
    isOrderReporter ? initialEntry?.orderStatus || "" : ""
  );
  const [orderItems, setOrderItems] = useState(() =>
    isOrderReporter ? normalizeOrderItemsForForm(initialEntry, currentMember.name) : []
  );
  const [leadFunnel, setLeadFunnel] = useState(() =>
    normalizeLeadFunnel(initialEntry)
  );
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
  const addOrderItem = () => {
    setOrderItems((current) => [
      ...current,
      createBlankOrderItem(
        currentMember.name === "陈硕" ? "陈硕" : "",
        isTeamOrderReporter(currentMember.name) ? ORDER_AMOUNT_MODE_TOTAL : "unit",
      ),
    ]);
  };
  const updateOrderItem = (itemId, field, value) => {
    setOrderItems((current) =>
      current.map((item) => item.id === itemId ? { ...item, [field]: value } : item)
    );
  };
  const removeOrderItem = (itemId) => {
    setOrderItems((current) => current.filter((item) => item.id !== itemId));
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
      version: 9,
      memberId: currentMember.id,
      memberName: currentMember.name,
      date: selectedDate,
      orderStatus: isOrderReporter ? orderStatus : "",
      orderItems:
        isOrderReporter && orderStatus === "yes"
          ? orderItems.map((item) => ({
              id: item.id,
              sellerName: currentMember.name === "陈硕" ? "陈硕" : item.sellerName,
              quantity: Math.max(1, Math.trunc(Number(item.quantity) || 1)),
              orderType: item.orderType.trim(),
              amount: Number(item.amount || 0),
              amountMode: isTeamOrderReporter(currentMember.name) ? ORDER_AMOUNT_MODE_TOTAL : "unit",
              deliveryCycle: item.deliveryCycle,
            }))
          : [],
      orderCount:
        isOrderReporter && orderStatus === "yes"
          ? orderItems.reduce((sum, item) => sum + Math.max(1, Math.trunc(Number(item.quantity) || 1)), 0)
          : 0,
      orderSummary:
        isOrderReporter && orderStatus === "yes"
          ? orderItems.map((item) => item.orderType.trim()).filter(Boolean).join("；")
          : "",
      leadFunnel: sanitizeLeadFunnelForSave(leadFunnel),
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
    orderStatus,
    orderItems,
    leadFunnel,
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
    (isOrderReporter && Boolean(orderStatus)) ||
    (isOrderReporter && orderItems.length > 0) ||
    hasLeadFunnelContent(leadFunnel) ||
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
    setOrderStatus("");
    setOrderItems([]);
    setLeadFunnel(createEmptyLeadFunnel());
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
    const orderIsComplete =
      !isOrderReporter ||
      orderStatus === "no" ||
      (
        orderStatus === "yes" &&
        orderItems.length > 0 &&
        orderItems.every((item) =>
          (currentMember.name === "陈硕" || item.sellerName) &&
          Number.isInteger(Number(item.quantity)) &&
          Number(item.quantity) > 0 &&
          item.orderType.trim() &&
          Number(item.amount) > 0 &&
          item.deliveryCycle
        )
      );
    if (!orderIsComplete || !hasWorkItem || !discovery.trim() || !tomorrowPlan.trim() || !blockerIsComplete || !helperIsComplete || !previousPlansReviewed) {
      setValidationError(
        isOrderReporter
          ? `请先确认${dayLabel}是否出单；如有出单，请补全出单人、单量、订单类型、金额和交付周期。然后补全推进、最大发现、卡点内容、协助成员、后续计划，并确认每一项此前待办是否推进。长期事项可以不选。`
          : `请补全推进、最大发现、卡点内容、协助成员、后续计划，并确认每一项此前待办是否推进。长期事项可以不选。`
      );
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
    <div className="mx-auto max-w-[1380px] space-y-5 px-4 py-6 pb-36 sm:px-7 lg:pb-16">
      {(saved || submitted || clearMessage) && (
        <div className="fixed top-18 right-4 left-4 z-50 flex items-center justify-center gap-2 rounded-xl border bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow-lg sm:left-auto sm:right-7">
          <CheckCircle2 size={16} className="text-emerald-400" />
          {clearMessage
            ? clearMessage
            : submitted
              ? `${isToday ? "今日" : "所选日期"}进度已更新，正在返回首页`
              : "草稿已保存"}
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="m-0 font-heading text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
          {isToday ? "填写今日进度" : `补填 ${selectedDateValue.getMonth() + 1}月${selectedDateValue.getDate()}日进度`}
        </h1>
        <div className="relative inline-flex w-max items-center">
          <CalendarDays size={14} className="pointer-events-none absolute left-2.5 text-muted-foreground" />
          <input
            type="date"
            className="coss-date-input pl-8"
            value={selectedDate}
            max={todayKey}
            onInput={(event) => onDateChange(event.currentTarget.value || todayKey)}
            onChange={(event) => onDateChange(event.currentTarget.value || todayKey)}
          />
        </div>
      </div>

      {!isToday && (
        <Alert variant="warning">
          <Clock3 />
          <AlertDescription>正在补填 {formatShortDate(selectedDate)} 的记录，不会覆盖今天的数据。</AlertDescription>
        </Alert>
      )}

      {pendingPreviousPlans.length > 0 && (
        <Frame>
          <FrameHeader className="flex-row items-center justify-between gap-2 py-3">
            <FrameTitle>此前待办确认</FrameTitle>
            <Badge variant="info">{pendingPreviousPlans.length} 项</Badge>
          </FrameHeader>
          <FramePanel className="p-3">
            <div className="grid gap-2">
              {pendingPreviousPlans.map((plan) => {
                const key = planKey(plan);
                const status = previousPlanChecks[key] || "";
                return (
                  <article
                    key={key}
                    className="flex flex-col gap-3 rounded-xl border bg-muted/25 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="grid min-w-0 gap-0.5">
                      <small className="text-xs text-muted-foreground">{formatShortDate(plan.sourceDate)}</small>
                      <strong className="whitespace-pre-line text-sm font-medium text-foreground">{plan.content}</strong>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5" role="group" aria-label={`确认${plan.content}是否推进`}>
                      <Button
                        size="sm"
                        variant={status === "done" ? "default" : "outline"}
                        onClick={() => setPreviousPlanChecks((current) => ({ ...current, [key]: "done" }))}
                      >
                        <Check /> 已推进
                      </Button>
                      <Button
                        size="sm"
                        variant={status === "pending" ? "destructive-outline" : "outline"}
                        onClick={() => setPreviousPlanChecks((current) => ({ ...current, [key]: "pending" }))}
                      >
                        <X /> 未推进
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          </FramePanel>
        </Frame>
      )}

      {overdueBlockers.length > 0 && (
        <Frame aria-label="三天以上未解决的卡点" className="bg-destructive/6">
          <FrameHeader className="flex-row items-center justify-between gap-2 py-3">
            <FrameTitle className="text-destructive-foreground">超过 3 天未解决的卡点</FrameTitle>
            <Badge variant="error">{overdueBlockers.length} 个</Badge>
          </FrameHeader>
          <FramePanel className="p-3">
            <div className="grid gap-2">
              {overdueBlockers.map((entry) => {
                const isAssignedRequest = entry.blockerType === "team";
                const statusLabel = entry.blockerStatus === "in_progress" ? "处理中" : "待处理";
                return (
                  <article
                    key={`${entry.memberId}-${entry.date}`}
                    className="flex flex-col gap-2.5 rounded-xl border bg-muted/25 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="grid min-w-0 gap-0.5">
                      <strong className="whitespace-pre-line text-sm font-medium text-foreground">
                        {entry.blockerDescription || "未填写卡点内容"}
                      </strong>
                      <small className="text-xs text-muted-foreground">
                        {isAssignedRequest ? `${entry.requester?.name || "团队成员"}委托` : "自己"} · {formatShortDate(entry.date)} · 已持续 {entry.ageDays} 天
                      </small>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Badge variant={entry.blockerStatus === "in_progress" ? "info" : "warning"}>
                        {statusLabel}
                      </Badge>
                      {entry.blockerStatus !== "in_progress" && (
                        <Button size="sm" variant="outline" onClick={() => onBlockerAction(entry, "in_progress")}>
                          开始处理
                        </Button>
                      )}
                      <Button size="sm" variant="destructive-outline" onClick={() => onBlockerAction(entry, "resolved")}>
                        解决
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          </FramePanel>
        </Frame>
      )}

      {isOrderReporter && (
        <Frame>
          <FrameHeader className="flex-row items-start justify-between gap-3 py-3">
            <div className="space-y-1">
              <FrameTitle>
                {isTeamOrderReporter(currentMember.name) ? "团队订单登记" : "独立订单登记"}
              </FrameTitle>
              <FrameDescription>
                {isTeamOrderReporter(currentMember.name)
                  ? "统一登记团队订单；相同类型可合并成一行，金额填写这一行订单的总价，不需要再算单价。"
                  : "这里只登记陈硕自己渠道产生的订单，不计入清源的团队登记。"}
              </FrameDescription>
            </div>
            <Badge variant={orderStatus ? "success" : "warning"}>
              {orderStatus ? "已确认" : "必填"}
            </Badge>
          </FrameHeader>
          <FramePanel className="space-y-4 p-4">
            <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="今天是否出单">
              <Button
                variant={orderStatus === "yes" ? "default" : "outline"}
                onClick={() => {
                  setOrderStatus("yes");
                  if (!orderItems.length) {
                    setOrderItems([
                      createBlankOrderItem(
                        currentMember.name === "陈硕" ? "陈硕" : "",
                        isTeamOrderReporter(currentMember.name) ? ORDER_AMOUNT_MODE_TOTAL : "unit",
                      ),
                    ]);
                  }
                }}
              >
                <Check /> 有出单
              </Button>
              <Button
                variant={orderStatus === "no" ? "default" : "outline"}
                onClick={() => {
                  setOrderStatus("no");
                  setOrderItems([]);
                }}
              >
                <X /> 今日无出单
              </Button>
            </div>

            {orderStatus === "yes" && (
              <div className="space-y-3">
                {orderItems.map((item, index) => (
                  <article
                    key={item.id}
                    className="rounded-xl border bg-muted/15 p-3 shadow-[inset_3px_0_0_0_hsl(var(--primary))]"
                  >
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <span className="font-mono text-xs font-semibold tracking-wider text-muted-foreground">
                        订单 {String(index + 1).padStart(2, "0")}
                      </span>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`删除订单 ${index + 1}`}
                        onClick={() => removeOrderItem(item.id)}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(120px,0.8fr)_minmax(90px,0.55fr)_minmax(210px,1.6fr)_minmax(120px,0.8fr)_minmax(140px,1fr)]">
                      <div className="space-y-2">
                        <label className="block text-sm font-medium text-foreground">
                          出单人 <span className="text-destructive">*</span>
                        </label>
                        {isTeamOrderReporter(currentMember.name) ? (
                          <select
                            className="coss-date-input w-full"
                            value={item.sellerName}
                            onChange={(event) => updateOrderItem(item.id, "sellerName", event.target.value)}
                            aria-label={`订单 ${index + 1} 出单人`}
                          >
                            <option value="">请选择成员</option>
                            {members.map((member) => (
                              <option key={member.id} value={member.name}>{member.name}</option>
                            ))}
                          </select>
                        ) : (
                          <Input value="陈硕" readOnly aria-label={`订单 ${index + 1} 出单人`} />
                        )}
                      </div>
                      <div className="space-y-2">
                        <label className="block text-sm font-medium text-foreground">
                          单量 <span className="text-destructive">*</span>
                        </label>
                        <Input
                          type="number"
                          min="1"
                          step="1"
                          inputMode="numeric"
                          list={`order-quantity-options-${item.id}`}
                          value={item.quantity}
                          onChange={(event) => updateOrderItem(item.id, "quantity", event.target.value)}
                          aria-label={`订单 ${index + 1} 单量`}
                        />
                        <datalist id={`order-quantity-options-${item.id}`}>
                          {[1, 2, 3, 4, 5, 10].map((quantity) => (
                            <option key={quantity} value={quantity} />
                          ))}
                        </datalist>
                      </div>
                      <div className="space-y-2">
                        <label className="block text-sm font-medium text-foreground">
                          订单类型 <span className="text-destructive">*</span>
                        </label>
                        <Input
                          value={item.orderType}
                          onChange={(event) => updateOrderItem(item.id, "orderType", event.target.value)}
                          placeholder="例如：复活、AHC 定制或其他类型"
                          maxLength={120}
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="block text-sm font-medium text-foreground">
                          {isTeamOrderReporter(currentMember.name) ? "订单总价" : "单笔金额"} <span className="text-destructive">*</span>
                        </label>
                        <div className="relative">
                          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">¥</span>
                          <Input
                            className="pl-7"
                            type="number"
                            min="0.01"
                            step="0.01"
                            inputMode="decimal"
                            value={item.amount}
                            onChange={(event) => updateOrderItem(item.id, "amount", event.target.value)}
                            placeholder="0.00"
                            aria-label={`订单 ${index + 1} ${isTeamOrderReporter(currentMember.name) ? "总价" : "单笔金额"}`}
                          />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <label className="block text-sm font-medium text-foreground">
                          交付周期 <span className="text-destructive">*</span>
                        </label>
                        <select
                          className="coss-date-input w-full"
                          value={item.deliveryCycle}
                          onChange={(event) => updateOrderItem(item.id, "deliveryCycle", event.target.value)}
                          aria-label={`订单 ${index + 1} 交付周期`}
                        >
                          <option value="">请选择周期</option>
                          {ORDER_DELIVERY_CYCLES.map((cycle) => (
                            <option key={cycle} value={cycle}>{cycle}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </article>
                ))}

                <Button variant="outline" className="w-full sm:w-auto" onClick={addOrderItem}>
                  <Plus /> 增加一单
                </Button>
              </div>
            )}
          </FramePanel>
        </Frame>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(360px,0.95fr)]">
        <Frame>
          <FrameHeader className="py-3">
            <FrameTitle>工作进展</FrameTitle>
          </FrameHeader>
          <FramePanel className="space-y-5">
            <div className="space-y-2.5">
              <label className="block text-sm font-medium text-foreground">
                {dayLabel}做了什么 <span className="text-destructive">*</span>
              </label>

              <div className="grid gap-2.5">
                {workItems.map((workItem, index) => {
                  const linkedItem = workItem.type === "longTerm"
                    ? longTermItems.find((item) => String(item.id) === String(workItem.longTermItemId))
                    : null;
                  const area = linkedItem
                    ? longTermAreas.find((item) => item.id === linkedItem.areaId)
                    : null;

                  return (
                    <div
                      key={workItem.id}
                      className={cn(
                        "overflow-hidden rounded-xl border bg-background transition-shadow focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/24",
                        linkedItem && "border-info/35 bg-info/[0.02]",
                      )}
                    >
                      <div
                        className={cn(
                          "flex items-center gap-2 border-b px-3 py-1.5 text-xs",
                          linkedItem ? "bg-info/6 text-info-foreground" : "bg-muted/40 text-muted-foreground",
                        )}
                      >
                        <span className="font-mono">{String(index + 1).padStart(2, "0")}</span>
                        {linkedItem ? (
                          <span className="inline-flex min-w-0 items-center gap-1 font-medium">
                            <Target size={12} className="shrink-0" />
                            <span className="truncate">{area?.name} · {linkedItem.title}</span>
                          </span>
                        ) : (
                          <span>自由填写</span>
                        )}
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          className="ml-auto"
                          onClick={() => removeWorkItem(workItem.id)}
                          aria-label={`删除第 ${index + 1} 条推进`}
                        >
                          <X />
                        </Button>
                      </div>
                      <Textarea
                        unstyled
                        className="block w-full"
                        value={workItem.content}
                        onChange={(event) => updateWorkItem(workItem.id, event.target.value)}
                        placeholder={
                          linkedItem
                            ? `${dayLabel}在“${linkedItem.title}”上推进了什么？`
                            : `${dayLabel}推进或交付了什么？`
                        }
                      />
                    </div>
                  );
                })}
              </div>

              <div className="relative w-max">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setShowAddMenu((current) => !current);
                    setShowLongTermPicker(false);
                  }}
                >
                  <Plus /> 添加一条推进
                </Button>
                {showAddMenu && (
                  <div className="absolute top-[calc(100%+6px)] left-0 z-20 w-56 rounded-xl border bg-popover p-1.5 shadow-lg/10">
                    <button
                      type="button"
                      onClick={addCustomWorkItem}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg p-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent"
                    >
                      <FileText size={15} className="shrink-0 text-muted-foreground" />
                      自由填写
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowLongTermPicker(true);
                        setShowAddMenu(false);
                      }}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg p-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent"
                    >
                      <Target size={15} className="shrink-0 text-info" />
                      关联长期事项
                    </button>
                  </div>
                )}
              </div>

              {showLongTermPicker && (
                <Card className="bg-muted/30 p-3.5">
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <strong className="text-sm font-medium text-foreground">选择长期事项</strong>
                    <Button variant="ghost" size="icon-xs" onClick={() => setShowLongTermPicker(false)}>
                      <X />
                    </Button>
                  </div>
                  {selectableLongTermItems.length ? (
                    <div className="grid gap-2.5">
                      {longTermAreas.map((area) => {
                        const areaItems = selectableLongTermItems.filter((item) => item.areaId === area.id);
                        if (!areaItems.length) return null;
                        return (
                          <section key={area.id} className="grid gap-1.5 sm:grid-cols-[84px_1fr] sm:items-start">
                            <span className="pt-1 text-xs text-muted-foreground">{area.name}</span>
                            <div className="flex flex-wrap gap-1.5">
                              {areaItems.map((item) => (
                                <Button
                                  key={item.id}
                                  size="xs"
                                  variant="outline"
                                  onClick={() => addLongTermWorkItem(item.id)}
                                >
                                  {item.title} <Plus />
                                </Button>
                              ))}
                            </div>
                          </section>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="text-muted-foreground">暂无可选长期事项</span>
                      <Button size="xs" variant="outline" onClick={() => setPage("longTerm")}>前往建立</Button>
                    </div>
                  )}
                </Card>
              )}
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-medium text-foreground">
                {dayLabel}最大的发现 <span className="text-destructive">*</span>
              </label>
              <Textarea
                value={discovery}
                onChange={(event) => setDiscovery(event.target.value)}
                placeholder={`${dayLabel}有什么新的判断、规律或认知？`}
              />
            </div>

            <div className="space-y-2.5">
              <label className="block text-sm font-medium text-foreground">是否遇到卡点</label>
              <div className="grid gap-2 sm:grid-cols-3">
                {[
                  ["none", "没有卡点"],
                  ["self", "自己处理中"],
                  ["team", "需要团队协助"],
                ].map(([id, title]) => {
                  const selected = blocker === id;
                  return (
                    <button
                      type="button"
                      key={id}
                      onClick={() => {
                        setBlocker(id);
                        if (id === "none") setBlockerDescription("");
                        if (id !== "team") setBlockerAssigneeId("");
                      }}
                      className={cn(
                        "flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm font-medium transition-all",
                        selected
                          ? "border-primary bg-primary/[0.04] text-foreground ring-1 ring-primary"
                          : "bg-background text-muted-foreground hover:bg-accent/50 hover:text-foreground",
                      )}
                    >
                      <span
                        className={cn(
                          "grid size-4 shrink-0 place-items-center rounded-full border",
                          selected
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-input",
                        )}
                      >
                        {selected && <Check size={10} />}
                      </span>
                      <span>{title}</span>
                    </button>
                  );
                })}
              </div>

              {blocker !== "none" && (
                <div className="space-y-2 rounded-xl border border-destructive/24 bg-destructive/[0.03] p-3.5">
                  <label className="block text-sm font-medium text-foreground">
                    具体卡在哪里 <span className="text-destructive">*</span>
                  </label>
                  <Textarea
                    value={blockerDescription}
                    onChange={(event) => setBlockerDescription(event.target.value)}
                    placeholder={
                      blocker === "team"
                        ? "写清楚具体问题，以及需要团队如何协助"
                        : "写清楚具体问题，方便后续确认是否解决"
                    }
                    autoFocus
                  />
                </div>
              )}

              {blocker === "team" && (
                <div className="space-y-2 rounded-xl border bg-muted/30 p-3.5">
                  <label className="block text-sm font-medium text-foreground">
                    协助成员 <span className="text-destructive">*</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {members.filter((member) => member.id !== currentMember.id).map((member) => {
                      const selected = String(blockerAssigneeId) === String(member.id);
                      return (
                        <button
                          type="button"
                          key={member.id}
                          aria-pressed={selected}
                          onClick={() => setBlockerAssigneeId(selected ? "" : member.id)}
                          className={cn(
                            "flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-all",
                            selected
                              ? "border-primary bg-background font-medium text-foreground ring-1 ring-primary"
                              : "bg-background/80 text-muted-foreground hover:bg-background hover:text-foreground",
                          )}
                        >
                          <Avatar member={member} small className="size-6 rounded-md text-[11px]" />
                          <span className="flex-1 truncate text-xs">{member.name}</span>
                          {selected && <Check size={13} className="shrink-0 text-primary" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-medium text-foreground">
                明天继续做什么 <span className="text-destructive">*</span>
              </label>
              <Textarea
                value={tomorrowPlan}
                onChange={(event) => setTomorrowPlan(event.target.value)}
                placeholder="明天填写时会自动带到顶部确认"
              />
            </div>

            {validationError && (
              <Alert variant="error">
                <AlertCircle />
                <AlertDescription>{validationError}</AlertDescription>
              </Alert>
            )}
          </FramePanel>
        </Frame>

        <Frame>
          <FrameHeader className="flex-row items-center justify-between gap-2 py-3">
            <FrameTitle>自媒体数据</FrameTitle>
            <div className="flex items-center gap-1.5">
              {confirmSocialClear ? (
                <>
                  <Button size="xs" variant="destructive" onClick={clearSocialMetrics}>确认清空</Button>
                  <Button size="xs" variant="outline" onClick={() => setConfirmSocialClear(false)}>取消</Button>
                </>
              ) : (
                <Button
                  size="xs"
                  variant="ghost"
                  className="text-muted-foreground"
                  disabled={!hasSocialData}
                  onClick={() => setConfirmSocialClear(true)}
                >
                  <Trash2 /> 清空
                </Button>
              )}
            </div>
          </FrameHeader>
          <FramePanel className="space-y-4">
            <Tabs value={platform} onValueChange={setPlatform}>
              <TabsList className="w-full">
                {socialData.map((item) => (
                  <TabsTab key={item.key} value={item.key} className="gap-1.5">
                    <span className="font-bold" style={{ color: item.color }}>{item.short}</span>
                    <span>{item.name === "X / Twitter" ? "Twitter" : item.name}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {platformAccountCount(item.name)}
                    </span>
                  </TabsTab>
                ))}
              </TabsList>
            </Tabs>

            {platformAccounts.length > 0 ? (
              <div className="grid gap-2">
                {platformAccounts.map((account) => {
                  const selected = Boolean(socialMetrics[account.id]?.enabled);
                  return (
                    <button
                      type="button"
                      key={account.id}
                      aria-pressed={selected}
                      aria-label={`${selected ? "取消选择" : "选择"}账户 ${account.name}`}
                      onClick={() => toggleSocialAccount(account.id)}
                      className={cn(
                        "flex w-full cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all",
                        selected
                          ? "border-primary bg-primary/[0.04] ring-1 ring-primary"
                          : "bg-muted/20 hover:bg-accent/60",
                      )}
                    >
                      <span
                        className={cn(
                          "grid size-4.5 shrink-0 place-items-center rounded-md border",
                          selected ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background",
                        )}
                      >
                        {selected && <Check size={11} />}
                      </span>
                      <strong className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{account.name}</strong>
                      <ChevronDown
                        size={15}
                        className={cn("text-muted-foreground transition-transform", selected && "rotate-180 text-foreground")}
                      />
                    </button>
                  );
                })}
              </div>
            ) : (
              <Empty className="rounded-xl border border-dashed py-8 md:py-8">
                <EmptyHeader>
                  <EmptyMedia variant="icon" className="mb-3">
                    <Link2 />
                  </EmptyMedia>
                  <EmptyTitle className="text-sm font-semibold">暂无 {activePlatform.name} 账户</EmptyTitle>
                </EmptyHeader>
                <EmptyContent>
                  <Button size="sm" variant="outline" onClick={() => setPage("socialAccounts")}>
                    添加账户
                  </Button>
                </EmptyContent>
              </Empty>
            )}

            <div className="grid gap-3">
              {selectedPlatformAccounts.map((account) => {
                const metric = socialMetrics[account.id] || {};
                return (
                  <Card key={account.id} className="overflow-hidden">
                    <div className="flex items-center justify-between border-b bg-muted/40 px-3.5 py-2">
                      <strong className="truncate text-sm font-medium text-foreground">{account.name}</strong>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => toggleSocialAccount(account.id)}
                        aria-label={`收起账户 ${account.name}`}
                      >
                        <X />
                      </Button>
                    </div>
                    <div className="grid grid-cols-2 gap-3 p-3.5">
                      {socialMetricFields.map((field) => (
                        <label key={field.key} className="grid gap-1">
                          <span className="text-xs text-muted-foreground">{field.label}</span>
                          <div className="relative flex items-center">
                            <Input
                              type="number"
                              min="0"
                              value={metric[field.key] ?? ""}
                              onChange={(event) => updateSocialMetric(account.id, field.key, event.target.value)}
                              aria-label={`${account.name} ${field.label}`}
                              className="pr-8 tabular-nums"
                            />
                            <span className="pointer-events-none absolute right-2.5 text-xs text-muted-foreground">
                              {field.unit}
                            </span>
                          </div>
                        </label>
                      ))}
                    </div>
                    <div className="px-3.5 pb-3.5">
                      <Textarea
                        size="sm"
                        value={metric.note || ""}
                        onChange={(event) => updateSocialMetric(account.id, "note", event.target.value)}
                        placeholder="补充说明（选填）"
                        aria-label={`${account.name} 补充说明`}
                      />
                    </div>
                  </Card>
                );
              })}
            </div>

            {selectedPlatformAccounts.length > 0 && (
              <div className="rounded-xl border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
                合计：发布 <strong className="text-foreground tabular-nums">{summaryValue("posts")}</strong> 条 ·
                曝光 <strong className="text-foreground tabular-nums">{summaryValue("exposure").toLocaleString("zh-CN")}</strong> ·
                涨粉 <strong className="text-foreground tabular-nums">+{summaryValue("newFollowers")}</strong>
              </div>
            )}
          </FramePanel>
        </Frame>
      </div>

      <LeadFunnelEntry
        value={leadFunnel}
        onChange={setLeadFunnel}
        members={members}
        currentMember={currentMember}
        isToday={isToday}
        onCleared={() => {
          setClearMessage("咨询与成交数据已清空，保存后同步云端");
          setTimeout(() => setClearMessage(""), 3000);
        }}
      />

      <div className="sticky bottom-18 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-popover/95 px-4 py-3 shadow-lg/10 backdrop-blur-md lg:bottom-4">
        <div className="flex items-center gap-2">
          {confirmClear ? (
            <>
              <span className="hidden text-xs font-medium text-destructive-foreground sm:inline">
                {storedTodayEntry ? "清空并删除这天的已保存记录？可在回收站恢复。" : "清空当前页面？"}
              </span>
              <Button size="sm" variant="destructive" onClick={clearEntryForm}>确认清空</Button>
              <Button size="sm" variant="outline" onClick={() => setConfirmClear(false)}>取消</Button>
            </>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              className="text-muted-foreground hover:text-destructive-foreground"
              onClick={() => setConfirmClear(true)}
              disabled={!hasEditableContent}
            >
              <Trash2 /> <span className="hidden sm:inline">清空内容</span>
            </Button>
          )}
        </div>
        <div className="flex flex-1 flex-wrap items-center justify-end gap-2 sm:flex-initial">
          {hasTemporaryDraft && (
            <small className="w-full text-right text-xs font-medium text-primary">
              已自动暂存，切换页面后可继续填写
            </small>
          )}
          <Button variant="outline" onClick={doSave} className="flex-1 sm:flex-initial">
            保存草稿
          </Button>
          <Button onClick={doSubmit} className="flex-1 sm:flex-initial">
            <Send /> {isToday ? "更新今日进度" : "更新这天进度"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function MemberLogin({ onLogin, savedMemberId }) {
  const [name, setName] = useState(() => {
    const savedMember = loginProfiles.find(
      (member) => String(member.id) === String(savedMemberId || "")
    );
    return savedMember?.name || "";
  });
  const [error, setError] = useState("");

  const submitName = (event) => {
    event.preventDefault();
    const normalizedName = name.trim();
    const matchedMember = loginProfiles.find((member) => member.name === normalizedName);
    if (!matchedMember) {
      setError("没有找到这个名字，请确认后重新输入。");
      return;
    }
    setError("");
    onLogin(matchedMember);
  };

  return (
    <main className="grid min-h-screen bg-sidebar lg:grid-cols-[minmax(360px,0.88fr)_minmax(460px,1.12fr)]">
      <section className="relative flex flex-col justify-between bg-neutral-950 px-7 py-9 text-neutral-100 sm:px-12 sm:py-11">
        <div className="flex items-center gap-3">
          <div className="grid size-9 place-items-center overflow-hidden rounded-xl bg-white p-1.5">
            <img className="size-full object-contain" src={teamLogo} alt="" />
          </div>
          <strong className="font-heading text-base font-semibold tracking-tight text-white">跟进台</strong>
        </div>

        <div className="my-10 max-w-md space-y-3 lg:my-auto">
          <h1 className="font-heading text-3xl font-bold tracking-tight text-white sm:text-4xl lg:leading-[1.2]">
            今天，事情向前走了吗？
          </h1>
          <p className="text-sm leading-relaxed text-neutral-400">
            记录真实推进、可见结果和需要的协作。
          </p>
        </div>

        <div className="hidden items-center gap-2 text-xs text-neutral-500 sm:flex">
          <span>昨天计划</span>
          <ArrowRight size={12} />
          <span className="text-neutral-200">今天结果</span>
          <ArrowRight size={12} />
          <span>明天动作</span>
        </div>
      </section>

      <section className="grid place-items-center px-5 py-8 sm:px-10 lg:py-12">
        <form className="w-full max-w-md space-y-5" onSubmit={submitName}>
          <div className="space-y-1">
            <h2 className="font-heading text-xl font-semibold tracking-tight text-foreground">选择你的身份</h2>
            <p className="text-sm text-muted-foreground">输入或点击成员姓名即可进入，无需密码。</p>
          </div>

          <div className="space-y-2.5">
            <div className="relative flex items-center">
              <Users size={15} className="pointer-events-none absolute left-3 z-10 text-muted-foreground" />
              <Input
                id="member-name"
                size="lg"
                value={name}
                aria-label="你的名字"
                aria-invalid={Boolean(error) || undefined}
                onChange={(event) => {
                  setName(event.target.value);
                  if (error) setError("");
                }}
                placeholder="输入成员姓名，例如：火华"
                autoComplete="off"
                autoFocus
                className="[&_input]:pl-9"
              />
            </div>
            {error && (
              <p className="flex items-center gap-1.5 text-xs font-medium text-destructive-foreground">
                <AlertCircle size={14} /> {error}
              </p>
            )}
            <Button size="lg" type="submit" className="w-full">
              进入 <ArrowRight />
            </Button>
          </div>

          <Frame>
            <FramePanel className="space-y-2 p-2.5">
              <div className="grid grid-cols-2 gap-1.5">
                {members.map((member) => {
                  const selected = name === member.name;
                  return (
                    <button
                      type="button"
                      key={member.id}
                      aria-pressed={selected}
                      onClick={() => {
                        setName(member.name);
                        setError("");
                      }}
                      className={cn(
                        "flex cursor-pointer items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-all",
                        selected
                          ? "border-primary bg-primary/[0.04] ring-1 ring-primary"
                          : "border-transparent bg-muted/30 hover:bg-accent/70",
                      )}
                    >
                      <Avatar member={member} small className="size-7 rounded-lg text-xs" />
                      <strong className="flex-1 truncate text-sm font-medium text-foreground">{member.name}</strong>
                      {selected && <Check size={14} className="shrink-0 text-primary" />}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                aria-pressed={name === observerMember.name}
                onClick={() => {
                  setName(observerMember.name);
                  setError("");
                }}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2.5 rounded-lg border border-dashed px-2.5 py-2 text-left transition-all",
                  name === observerMember.name
                    ? "border-solid border-primary bg-primary/[0.04] ring-1 ring-primary"
                    : "bg-muted/20 hover:bg-accent/60",
                )}
              >
                <Avatar member={observerMember} small className="size-7 rounded-lg text-xs" />
                <span className="flex min-w-0 flex-1 items-baseline gap-2">
                  <strong className="text-sm font-medium text-foreground">{observerMember.name}</strong>
                  <small className="truncate text-xs text-muted-foreground">只读查看</small>
                </span>
                {name === observerMember.name && <Check size={14} className="shrink-0 text-primary" />}
              </button>
            </FramePanel>
          </Frame>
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
    <div className="mx-auto max-w-[1380px] space-y-5 px-4 py-6 pb-24 sm:px-7 lg:pb-14">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="m-0 font-heading text-xl font-semibold tracking-tight text-foreground sm:text-2xl">自媒体账户</h1>
          <span className="text-xs text-muted-foreground tabular-nums">
            {accounts.length} 个账户 · {platformCount} 个平台 · {ownerCount} 位负责人
          </span>
        </div>
        <Button variant={showForm ? "outline" : "default"} onClick={showForm ? closeForm : startAddingAccount}>
          {showForm ? <X /> : <Plus />}
          {showForm ? (editingAccountId ? "取消编辑" : "取消") : "添加账户"}
        </Button>
      </div>

      {showForm && (
        <Frame>
          <FrameHeader className="py-3">
            <FrameTitle>{editingAccountId ? "编辑账户" : "添加账户"}</FrameTitle>
          </FrameHeader>
          <FramePanel>
            <form onSubmit={saveAccount} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[160px_1.2fr_160px_1.5fr]">
                <label className="grid gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">平台</span>
                  <div className="relative">
                    <select className="coss-select" value={form.platform} onChange={(event) => setForm({ ...form, platform: event.target.value })}>
                      {socialAccountPlatforms.map((platform) => <option key={platform}>{platform}</option>)}
                    </select>
                    <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground" />
                  </div>
                </label>
                <label className="grid gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">账户名称</span>
                  <Input
                    value={form.name}
                    onChange={(event) => setForm({ ...form, name: event.target.value })}
                    placeholder="填写平台上的账户名称"
                  />
                </label>
                <label className="grid gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">所属人</span>
                  <div className="relative">
                    <select className="coss-select" value={form.owner} onChange={(event) => setForm({ ...form, owner: event.target.value })}>
                      {members.map((member) => <option key={member.id}>{member.name}</option>)}
                    </select>
                    <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground" />
                  </div>
                </label>
                <label className="grid gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">账户链接</span>
                  <Input
                    value={form.url}
                    onChange={(event) => setForm({ ...form, url: event.target.value })}
                    placeholder="https://"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-3">
                {formError && (
                  <span className="mr-auto inline-flex items-center gap-1.5 text-xs font-medium text-destructive-foreground">
                    <AlertCircle size={14} /> {formError}
                  </span>
                )}
                <Button type="submit">{editingAccountId ? "保存修改" : "保存账户"}</Button>
              </div>
            </form>
          </FramePanel>
        </Frame>
      )}

      <Frame>
        <FrameHeader className="flex flex-col gap-2.5 py-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search size={15} className="pointer-events-none absolute top-1/2 left-3 z-10 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索账户、平台或负责人"
              className="[&_input]:pl-8.5"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <div className="relative sm:min-w-32">
              <select className="coss-select" value={platformFilter} onChange={(event) => setPlatformFilter(event.target.value)}>
                <option>全部平台</option>
                {socialAccountPlatforms.map((platform) => <option key={platform}>{platform}</option>)}
              </select>
              <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground" />
            </div>
            <div className="relative sm:min-w-32">
              <select className="coss-select" value={ownerFilter} onChange={(event) => setOwnerFilter(event.target.value)}>
                <option>全部成员</option>
                {members.map((member) => <option key={member.id}>{member.name}</option>)}
              </select>
              <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground" />
            </div>
          </div>
        </FrameHeader>
        <FramePanel className="p-0 overflow-hidden">
          {filteredAccounts.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">平台</TableHead>
                  <TableHead>账户名称</TableHead>
                  <TableHead>所属人</TableHead>
                  <TableHead>账户链接</TableHead>
                  <TableHead className="pr-4 text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredAccounts.map((account) => {
                  const owner = members.find((member) => member.name === account.owner) || members[0];
                  const isX = account.platform === "X / Twitter";
                  return (
                    <TableRow key={account.id}>
                      <TableCell className="pl-4">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={cn(
                              "grid size-7 shrink-0 place-items-center rounded-lg text-xs font-bold",
                              isX
                                ? "bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900"
                                : "bg-muted text-foreground",
                            )}
                          >
                            {isX ? "𝕏" : account.platform.slice(0, 1)}
                          </span>
                          <span className="font-medium text-foreground">{account.platform}</span>
                        </div>
                      </TableCell>
                      <TableCell className="font-semibold text-foreground">{account.name}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Avatar member={owner} small className="size-6 rounded-md text-[11px]" />
                          <span className="text-foreground/80">{account.owner}</span>
                        </div>
                      </TableCell>
                      <TableCell className="max-w-xs">
                        <a
                          href={account.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex max-w-full items-center gap-1.5 text-info-foreground hover:underline"
                        >
                          <span className="truncate">{account.url.replace(/^https?:\/\//, "").replace(/\/$/, "")}</span>
                          <ExternalLink size={13} className="shrink-0" />
                        </a>
                      </TableCell>
                      <TableCell className="pr-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => startEditingAccount(account)}
                            aria-label={`编辑${account.name}`}
                          >
                            <PenLine />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="text-muted-foreground hover:text-destructive-foreground"
                            onClick={() => removeAccount(account)}
                            aria-label={`删除${account.name}`}
                          >
                            <Trash2 />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          ) : (
            <Empty className="py-12 md:py-14">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Search />
                </EmptyMedia>
                <EmptyTitle className="text-base">没有找到符合条件的账户</EmptyTitle>
                <EmptyDescription>调整搜索词或筛选条件后再试，或点击右上角添加账户。</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </FramePanel>
      </Frame>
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
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogPopup className="max-w-2xl">
        <DialogHeader>
          <Badge variant="info" className="w-max">{area?.name || "长期事项"}</Badge>
          <DialogTitle className="mt-1">{item.title}</DialogTitle>
        </DialogHeader>
        <DialogPanel className="space-y-5">
          <Frame>
            <FramePanel className="grid grid-cols-3 divide-x p-0">
              <div className="grid gap-1 px-4 py-3">
                <span className="text-xs text-muted-foreground">当前版本</span>
                <strong className="text-sm font-semibold">{item.currentVersion || "未标注"}</strong>
              </div>
              <div className="grid gap-1 px-4 py-3">
                <span className="text-xs text-muted-foreground">版本状态</span>
                <div><StatusBadge status={item.versionStatus || "未标注"} /></div>
              </div>
              <div className="grid gap-1 px-4 py-3">
                <span className="text-xs text-muted-foreground">参与成员</span>
                <strong className="text-sm font-semibold tabular-nums">{contributors.length} 人</strong>
              </div>
            </FramePanel>
          </Frame>

          <div className="space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">当前重点</span>
            <p className="m-0 text-sm leading-relaxed text-foreground">
              {item.currentFocus || "尚未填写当前重点。"}
            </p>
          </div>

          <Separator />

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <strong className="text-sm font-semibold text-foreground">成员推进时间线</strong>
              <Badge variant="secondary">{activity.length} 次推进</Badge>
            </div>
            {activity.length ? (
              <div className="grid gap-3">
                {activity.map((record, index) => (
                  <article key={`${record.date}-${record.id}-${index}`} className="flex items-start gap-2.5 rounded-xl border bg-muted/20 p-3">
                    <Avatar member={record.member || observerMember} small />
                    <div className="grid gap-1">
                      <strong className="text-xs font-semibold text-foreground">
                        {record.member?.name || "未知成员"} · {formatShortDate(record.date)}
                      </strong>
                      <p className="m-0 text-sm leading-relaxed text-foreground/85">{record.content}</p>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">还没有成员关联推进。</p>
            )}
          </div>

          <Separator />

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <strong className="text-sm font-semibold text-foreground">版本变更</strong>
              <Badge variant="secondary">{auditHistory.length} 条</Badge>
            </div>
            {auditHistory.length ? (
              <div className="divide-y rounded-xl border">
                {auditHistory.map((event) => (
                  <article key={event.id} className="grid gap-1 px-3.5 py-2.5 text-xs sm:grid-cols-[96px_1fr_auto] sm:items-center">
                    <strong className="font-medium text-foreground">
                      {loginProfiles.find((record) => String(record.id) === String(event.actor_member_id))?.name || "团队成员"}
                    </strong>
                    <span className="text-muted-foreground">{event.changed_fields?.join("、") || "保存事项"}</span>
                    <small className="text-muted-foreground tabular-nums">{new Date(event.created_at).toLocaleString("zh-CN")}</small>
                  </article>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">暂无变更记录。</p>
            )}
          </div>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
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

  const areaAccentStyles = {
    "ai-tools": "bg-info/10 text-info-foreground",
    "reading-room": "bg-success/10 text-success-foreground",
    "knowledge-map": "bg-purple-500/10 text-purple-700 dark:text-purple-400",
    "daily-work": "bg-warning/10 text-warning-foreground",
  };

  return (
    <div className="mx-auto max-w-[1380px] space-y-5 px-4 py-6 pb-24 sm:px-7 lg:pb-14">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="m-0 font-heading text-xl font-semibold tracking-tight text-foreground sm:text-2xl">长期事项</h1>
        <Button variant={showForm ? "outline" : "default"} onClick={toggleAddForm}>
          {showForm ? <X /> : <Plus />}
          {showForm ? "取消" : "添加事项"}
        </Button>
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {longTermAreas.map((area) => {
          const areaItems = items.filter((item) => item.areaId === area.id);
          const developingCount = areaItems.filter((item) => item.versionStatus === "开发中").length;
          const isSelected = selectedAreaId === area.id;
          return (
            <Card
              key={area.id}
              render={
                <button
                  type="button"
                  aria-pressed={isSelected}
                  aria-label={`${isSelected ? "取消筛选" : "只看"}${area.name}事项`}
                  onClick={() => setSelectedAreaId((current) => (current === area.id ? "all" : area.id))}
                />
              }
              className={cn(
                "cursor-pointer justify-between gap-3 p-4 text-left transition-all hover:border-foreground/20 hover:shadow-sm",
                selectedAreaId !== "all" && !isSelected && "opacity-55",
                isSelected && "border-primary ring-1 ring-primary",
              )}
            >
              <div className="flex items-center gap-2.5">
                <i
                  className={cn(
                    "grid size-8 shrink-0 place-items-center rounded-lg text-xs font-bold not-italic",
                    areaAccentStyles[area.id] || "bg-muted text-foreground",
                  )}
                >
                  {area.mark}
                </i>
                <h2 className="m-0 truncate font-heading text-sm font-semibold text-foreground">{area.name}</h2>
              </div>
              <strong className="font-heading text-xl font-bold tabular-nums text-foreground">
                {developingCount}
                <small className="ml-1 text-xs font-normal text-muted-foreground">/ {areaItems.length} 开发中</small>
              </strong>
            </Card>
          );
        })}
      </section>

      {showForm && (
        <Frame>
          <FrameHeader className="py-3">
            <FrameTitle>添加长期事项</FrameTitle>
          </FrameHeader>
          <FramePanel>
            <form onSubmit={addItem} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="grid gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">所属板块</span>
                  <div className="relative">
                    <select className="coss-select" value={form.areaId} onChange={(event) => setForm({ ...form, areaId: event.target.value })}>
                      {longTermAreas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}
                    </select>
                    <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground" />
                  </div>
                </label>
                <label className="grid gap-1.5 sm:col-span-2">
                  <span className="text-xs font-medium text-muted-foreground">具体事项名称</span>
                  <Input
                    value={form.title}
                    onChange={(event) => setForm({ ...form, title: event.target.value })}
                    placeholder="例如：掼蛋、整体框架重构、冥想与心理"
                  />
                </label>
                <label className="grid gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">版本状态</span>
                  <div className="relative">
                    <select className="coss-select" value={form.versionStatus} onChange={(event) => setForm({ ...form, versionStatus: event.target.value })}>
                      {longTermVersionStatuses.map((status) => <option key={status}>{status}</option>)}
                    </select>
                    <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground" />
                  </div>
                </label>
                <label className="grid gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">当前版本</span>
                  <Input
                    value={form.currentVersion}
                    onChange={(event) => setForm({ ...form, currentVersion: event.target.value })}
                    placeholder="例如：尚未发布、v0.2"
                  />
                </label>
                <label className="grid gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">开始日期</span>
                  <input type="date" className="coss-date-input w-full" value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} />
                </label>
                <label className="grid gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">目标日期</span>
                  <input type="date" className="coss-date-input w-full" value={form.targetDate} onChange={(event) => setForm({ ...form, targetDate: event.target.value })} />
                </label>
                <label className="grid gap-1.5 sm:col-span-2 lg:col-span-4">
                  <span className="text-xs font-medium text-muted-foreground">当前重点</span>
                  <Input
                    value={form.currentFocus}
                    onChange={(event) => setForm({ ...form, currentFocus: event.target.value })}
                    placeholder="这件事现在最需要推动什么"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-3">
                {formError && (
                  <span className="mr-auto inline-flex items-center gap-1.5 text-xs font-medium text-destructive-foreground">
                    <AlertCircle size={14} /> {formError}
                  </span>
                )}
                <Button type="submit">保存具体事项</Button>
              </div>
            </form>
          </FramePanel>
        </Frame>
      )}

      <div className="grid gap-5">
        {visibleAreas.map((area) => {
          const areaItems = items.filter((item) => item.areaId === area.id);
          return (
            <Frame key={area.id}>
              <FrameHeader className="flex-row items-center justify-between gap-3 py-3">
                <div className="flex items-center gap-2.5">
                  <i
                    className={cn(
                      "grid size-7 shrink-0 place-items-center rounded-lg text-xs font-bold not-italic",
                      areaAccentStyles[area.id] || "bg-muted text-foreground",
                    )}
                  >
                    {area.mark}
                  </i>
                  <FrameTitle>{area.name}</FrameTitle>
                </div>
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => {
                    setForm({ ...makeEmptyForm(), areaId: area.id });
                    setShowForm(true);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  <Plus /> 添加
                </Button>
              </FrameHeader>
              <FramePanel className="divide-y p-0">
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
                    <article key={item.id} className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(290px,0.85fr)]">
                      <div className="min-w-0 space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={versionStatus} />
                          <Badge variant="outline" className="font-mono text-xs">
                            {item.currentVersion?.trim() || "版本未标注"}
                          </Badge>
                        </div>

                        <button
                          type="button"
                          onClick={() => setSelectedItem(item)}
                          className="group inline-flex cursor-pointer items-center gap-1.5 text-left"
                        >
                          <h3 className="m-0 font-heading text-base font-semibold text-foreground transition-colors group-hover:text-info-foreground">
                            {item.title}
                          </h3>
                          <ChevronRight size={15} className="text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                        </button>

                        <p className="m-0 truncate text-sm text-muted-foreground">
                          {latest ? `${latest.member?.name || "成员"}：${latest.content}` : item.currentFocus || "还没有成员提交推进记录。"}
                        </p>

                        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                          <span className={cn("inline-flex items-center gap-1", isOverdue && "font-medium text-destructive-foreground")}>
                            <CalendarDays size={13} /> {item.targetDate ? `${formatShortDate(item.targetDate)} 目标` : "未设目标日期"}
                          </span>
                          <span>{contributors.length} 位成员有推进记录</span>
                          {contributors.length > 0 && (
                            <div className="flex -space-x-1.5">
                              {contributors.slice(0, 4).map((member) => (
                                <Avatar key={member.id} member={member} small className="size-5.5 rounded-full text-[10px] ring-2 ring-background" />
                              ))}
                            </div>
                          )}
                        </div>

                        {todayActivity.length > 0 && (
                          <div className="rounded-xl border bg-muted/30 p-3">
                            <div className="mb-1.5 flex items-center justify-between text-xs">
                              <strong className="font-medium text-foreground">今日推进</strong>
                              <span className="text-muted-foreground tabular-nums">{todayActivity.length} 条</span>
                            </div>
                            <div className="divide-y">
                              {todayActivity.map((record, index) => (
                                <article key={`${record.member?.id || "member"}-${record.id}-${index}`} className="flex items-start gap-2 py-2 first:pt-1 last:pb-0">
                                  <Avatar member={record.member || observerMember} small className="size-5.5 rounded-md text-[10px]" />
                                  <p className="m-0 grid gap-0.5 text-xs leading-relaxed text-foreground/85">
                                    <strong className="font-semibold text-foreground">{record.member?.name || "成员"}</strong>
                                    {record.content}
                                  </p>
                                </article>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      <Card className="h-max bg-muted/25 p-3.5 shadow-none">
                        <div className="grid grid-cols-2 gap-2.5">
                          <label className="grid gap-1.5">
                            <span className="text-xs font-medium text-muted-foreground">当前版本</span>
                            <Input
                              size="sm"
                              value={versionDraft.currentVersion}
                              onChange={(event) => setVersionDrafts((current) => ({
                                ...current,
                                [item.id]: { ...versionDraft, itemId: item.id, currentVersion: event.target.value },
                              }))}
                              placeholder="尚未发布 / v0.2"
                            />
                          </label>
                          <label className="grid gap-1.5">
                            <span className="text-xs font-medium text-muted-foreground">版本状态</span>
                            <div className="relative">
                              <select
                                className="coss-select h-7.5 sm:h-7 text-xs"
                                value={versionDraft.versionStatus}
                                onChange={(event) => setVersionDrafts((current) => ({
                                  ...current,
                                  [item.id]: { ...versionDraft, itemId: item.id, versionStatus: event.target.value },
                                }))}
                              >
                                {longTermVersionStatuses.map((status) => <option key={status}>{status}</option>)}
                              </select>
                              <ChevronDown size={13} className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground" />
                            </div>
                          </label>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                            <input
                              type="checkbox"
                              className="size-3.5 rounded accent-primary"
                              checked={versionDraft.broadcast}
                              onChange={(event) => setVersionDrafts((current) => ({
                                ...current,
                                [item.id]: { ...versionDraft, itemId: item.id, broadcast: event.target.checked },
                              }))}
                            />
                            <span className="inline-flex items-center gap-1"><Send size={11} /> 通知所有人</span>
                          </label>
                          <div className="flex items-center gap-1.5">
                            <Button
                              size="sm"
                              disabled={!versionChanged}
                              onClick={() => saveVersion(item)}
                            >
                              保存版本
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              className="text-muted-foreground hover:text-destructive-foreground"
                              onClick={() => removeItem(item)}
                              aria-label={`删除${item.title}`}
                            >
                              <Trash2 />
                            </Button>
                          </div>
                        </div>
                      </Card>
                    </article>
                  );
                }) : (
                  <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                    <span>这个板块还没有具体事项。</span>
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => {
                        setForm({ ...makeEmptyForm(), areaId: area.id });
                        setShowForm(true);
                      }}
                    >
                      添加第一项
                    </Button>
                  </div>
                )}
              </FramePanel>
            </Frame>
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
      { key: "pv", label: "浏览量 PV", color: "#2563eb", axis: "left" },
      { key: "uv", label: "访客数 UV", color: "#10b981", axis: "left" },
      { key: "ipCount", label: "IP 数", color: "#f59e0b", axis: "left" },
    ],
    quality: [
      { key: "bounceRatePercent", label: "跳出率", color: "#ea580c", axis: "left", unit: "%" },
      { key: "avgDurationMinutes", label: "平均访问分钟", color: "#2563eb", axis: "right", unit: " 分" },
    ],
    conversion: [
      { key: "registrationCount", label: "注册人数", color: "#2563eb", axis: "left" },
      { key: "conversionCount", label: "转化次数", color: "#10b981", axis: "left" },
    ],
  };
  const activeLines = chartDefinitions[chartMode];

  const renderContent = () => {
    if (loadState === "loading") {
      return (
        <div className="grid gap-4" aria-live="polite">
          <div className="h-32 animate-pulse rounded-2xl border bg-muted/60" />
          <div className="h-96 animate-pulse rounded-2xl border bg-muted/60" />
        </div>
      );
    }
    if (loadState === "error" && !metrics.length) {
      return (
        <Frame>
          <FramePanel>
            <Empty className="py-12 md:py-14" role="alert">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <AlertCircle className="text-destructive" />
                </EmptyMedia>
                <EmptyTitle className="text-base">暂时无法读取网站数据</EmptyTitle>
                <EmptyDescription>{errorMessage}</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button variant="outline" onClick={() => loadMetrics()}>
                  <RotateCcw /> 重新读取
                </Button>
              </EmptyContent>
            </Empty>
          </FramePanel>
        </Frame>
      );
    }
    if (!metrics.length) {
      return (
        <Frame>
          <FramePanel>
            <Empty className="py-12 md:py-14">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <BarChart3 />
                </EmptyMedia>
                <EmptyTitle className="text-base">还没有网站日指标</EmptyTitle>
                <EmptyDescription>服务端完成第一次同步后，这里会自动出现趋势和每日明细。</EmptyDescription>
              </EmptyHeader>
            </Empty>
          </FramePanel>
        </Frame>
      );
    }

    return (
      <>
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label={`${rangeLabel}网站指标`}>
          {[
            { label: isSingleDayRange ? `${rangeLabel} PV` : `${rangeLabel}累计 PV`, value: formatAnalyticsNumber(rangeSummary.pv) },
            { label: isSingleDayRange ? `${rangeLabel} UV` : `${rangeLabel}日均 UV`, value: formatAnalyticsNumber(rangeSummary.uv) },
            { label: `${rangeLabel}注册`, value: formatAnalyticsNumber(rangeSummary.registrationCount) },
            { label: `${rangeLabel}转化`, value: formatAnalyticsNumber(rangeSummary.conversionCount) },
          ].map((item) => (
            <Card key={item.label} className="gap-1.5 p-4">
              <span className="text-xs font-medium text-muted-foreground">{item.label}</span>
              <strong className="font-heading text-2xl font-bold tracking-tight tabular-nums text-foreground sm:text-3xl">{item.value}</strong>
            </Card>
          ))}
        </section>

        <Frame>
          <FramePanel className="grid grid-cols-2 divide-y p-0 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="grid gap-1 px-5 py-4 border-r sm:border-r-0">
              <span className="text-xs text-muted-foreground">{isSingleDayRange ? "IP 数" : "日均 IP"}</span>
              <strong className="font-heading text-lg font-bold tabular-nums text-foreground">{formatAnalyticsNumber(rangeSummary.ipCount)}</strong>
            </div>
            <div className="grid gap-1 px-5 py-4">
              <span className="text-xs text-muted-foreground">{isSingleDayRange ? "会话数" : "会话总数"}</span>
              <strong className="font-heading text-lg font-bold tabular-nums text-foreground">{formatAnalyticsNumber(rangeSummary.sessionCount)}</strong>
            </div>
            <div className="grid gap-1 px-5 py-4 border-r sm:border-r-0">
              <span className="text-xs text-muted-foreground">平均跳出率</span>
              <strong className="font-heading text-lg font-bold tabular-nums text-foreground">{(rangeSummary.bounceRate * 100).toFixed(1)}%</strong>
            </div>
            <div className="grid gap-1 px-5 py-4">
              <span className="text-xs text-muted-foreground">平均访问时长</span>
              <strong className="font-heading text-lg font-bold tabular-nums text-foreground">{formatAnalyticsDuration(rangeSummary.avgDurationSeconds)}</strong>
            </div>
          </FramePanel>
        </Frame>

        <Frame>
          <FrameHeader className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
            <FrameTitle>指标趋势</FrameTitle>
            <Tabs value={chartMode} onValueChange={setChartMode}>
              <TabsList aria-label="趋势指标">
                {[
                  ["traffic", "访问"],
                  ["quality", "质量"],
                  ["conversion", "转化"],
                ].map(([key, label]) => (
                  <TabsTab key={key} value={key}>{label}</TabsTab>
                ))}
              </TabsList>
            </Tabs>
          </FrameHeader>
          <FramePanel>
            <div className="h-80 w-full sm:h-88" role="img" aria-label={`${rangeLabel}网站数据折线图`}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 14, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} tickLine={false} axisLine={false} />
                  <YAxis yAxisId="left" tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} tickLine={false} axisLine={false} width={48} />
                  {activeLines.some((line) => line.axis === "right") && (
                    <YAxis yAxisId="right" orientation="right" tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} tickLine={false} axisLine={false} width={48} />
                  )}
                  <Tooltip
                    contentStyle={{
                      background: "var(--popover)",
                      color: "var(--popover-foreground)",
                      border: "1px solid var(--border)",
                      borderRadius: 12,
                      boxShadow: "0 12px 32px rgba(0,0,0,0.12)",
                    }}
                    labelStyle={{ color: "var(--foreground)", fontWeight: 600, marginBottom: 6 }}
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
                      activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--background)" }}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </FramePanel>
        </Frame>

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(300px,0.82fr)_minmax(480px,1.35fr)]">
          <Frame>
            <FrameHeader className="py-3">
              <FrameTitle>产品排行</FrameTitle>
            </FrameHeader>
            <FramePanel className="p-4">
              {productRankings.length ? (
                <div className="divide-y">
                  {productRankings.map((item, index) => {
                    const ratio = Math.max(4, ((item.completed || item.entered) / productRankMax) * 100);
                    return (
                      <article key={item.key} className="grid grid-cols-[26px_1fr] gap-2.5 py-3 first:pt-0 last:pb-0">
                        <span className="pt-0.5 font-mono text-xs font-semibold text-muted-foreground">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <div className="grid min-w-0 gap-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <strong className="truncate text-sm font-medium text-foreground">{item.name}</strong>
                            <Badge variant="info" size="sm" className="tabular-nums">{item.conversionRate.toFixed(1)}%</Badge>
                          </div>
                          <Progress value={ratio}>
                            <ProgressTrack>
                              <ProgressIndicator />
                            </ProgressTrack>
                          </Progress>
                          <p className="m-0 text-xs text-muted-foreground tabular-nums">
                            进入 {formatAnalyticsNumber(item.entered)} · 完成 {formatAnalyticsNumber(item.completed)}
                          </p>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <Empty className="py-10 md:py-10">
                  <EmptyHeader>
                    <EmptyMedia variant="icon" className="mb-3">
                      <Target />
                    </EmptyMedia>
                    <EmptyTitle className="text-sm font-semibold">所选范围暂无产品漏斗数据</EmptyTitle>
                    <EmptyDescription className="text-xs">
                      产品产生访问或完成记录后，会按真实数值出现在这里。
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )}
            </FramePanel>
          </Frame>

          <Frame>
            <FrameHeader className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
              <FrameTitle>每日明细</FrameTitle>
              <Tabs value={String(detailDays)} onValueChange={(v) => setDetailDays(Number(v))}>
                <TabsList aria-label="每日明细范围">
                  {[7, 15, 30].map((days) => (
                    <TabsTab key={days} value={String(days)}>{days} 天</TabsTab>
                  ))}
                </TabsList>
              </Tabs>
            </FrameHeader>
            <FramePanel className="p-0 overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-4">日期</TableHead>
                    <TableHead className="text-right">访问</TableHead>
                    <TableHead className="text-right">质量</TableHead>
                    <TableHead className="pr-4 text-right">增长</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[...detailMetrics].reverse().map((row) => (
                    <TableRow key={row.date}>
                      <TableCell className="pl-4 font-medium tabular-nums">{formatShortDate(row.date)}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        <div className="font-semibold text-foreground">PV {formatAnalyticsNumber(row.pv)}</div>
                        <div className="mt-0.5 text-xs text-muted-foreground">UV {formatAnalyticsNumber(row.uv)} · IP {formatAnalyticsNumber(row.ipCount)}</div>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <div className="font-semibold text-foreground">{(row.bounceRate * 100).toFixed(1)}%</div>
                        <div className="mt-0.5 text-xs text-muted-foreground">{formatAnalyticsDuration(row.avgDurationSeconds)}</div>
                      </TableCell>
                      <TableCell className="pr-4 text-right tabular-nums">
                        <div className="font-semibold text-foreground">注册 {formatAnalyticsNumber(row.registrationCount)}</div>
                        <div className="mt-0.5 text-xs text-muted-foreground">转化 {formatAnalyticsNumber(row.conversionCount)}</div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </FramePanel>
          </Frame>
        </div>
      </>
    );
  };

  return (
    <div className="mx-auto max-w-[1380px] space-y-5 px-4 py-6 pb-24 sm:px-7 lg:pb-14">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="m-0 font-heading text-xl font-semibold tracking-tight text-foreground sm:text-2xl">网站数据</h1>
          {latest && (
            <span className="text-xs text-muted-foreground tabular-nums">
              更新至 {formatShortDate(latest.date)}
            </span>
          )}
        </div>
        <Tabs value={rangeMode} onValueChange={setRangeMode}>
          <TabsList aria-label="网站数据查看范围">
            {[
              ["today", "今天"],
              ["yesterday", "昨天"],
              ["7", "7 天"],
              ["30", "30 天"],
            ].map(([key, label]) => (
              <TabsTab key={key} value={key}>{label}</TabsTab>
            ))}
          </TabsList>
        </Tabs>
      </div>

      {rangeMode === "today" && !visibleMetrics.length && loadState === "ready" && (
        <Alert variant="info">
          <Clock3 />
          <AlertDescription>今天数据将在 21:00 同步，完成后页面会自动更新。</AlertDescription>
        </Alert>
      )}
      {errorMessage && metrics.length > 0 && (
        <Alert variant="warning">
          <AlertCircle />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}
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
    getLeadPlatformsFromEntry(entry).forEach((platform) => platforms.add(platform));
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
      getLeadSearchableText(entry, members),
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
      const leadCsv = formatLeadCsvFields(entry, members);
      return [
        entry.date,
        member?.name || entry.memberName,
        entryStatusLabel(entry),
        getEntryDeliveryContents(entry).join("；"),
        entry.discovery,
        entry.blockerDescription,
        entry.tomorrowPlan,
        getEntrySocialSummary(entry),
        leadCsv.inquiries,
        leadCsv.wechatAdded,
        leadCsv.deals,
        leadCsv.detail,
      ].map(escapeCsv).join(",");
    });
    const csv = [
      ["日期", "成员", "状态", "交付", "最大发现", "卡点", "明日计划", "自媒体数据", "今日咨询", "进入微信", "今日成交", "咨询与成交明细"].map(escapeCsv).join(","),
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
    const weeklyLeadTotals = weeklyEntries.reduce(
      (totals, entry) => {
        const summary = summarizeLeadFunnel(normalizeLeadFunnel(entry));
        totals.inquiries += summary.inquiries;
        totals.wechatAdded += summary.wechatAdded;
        totals.deals += summary.deals;
        return totals;
      },
      { inquiries: 0, wechatAdded: 0, deals: 0 }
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
      `- 咨询与成交：咨询 ${weeklyLeadTotals.inquiries} 人 · 进入微信 ${weeklyLeadTotals.wechatAdded} 人 · 成交 ${weeklyLeadTotals.deals} 单`,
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
        lines.push("- 咨询与成交：", ...formatLeadMarkdownLines(entry, members, cleanInline));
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
    <div className="mx-auto max-w-[1380px] space-y-5 px-4 py-6 pb-24 sm:px-7 lg:pb-14">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="m-0 font-heading text-xl font-semibold tracking-tight text-foreground sm:text-2xl">历史记录</h1>
          <span className="text-xs text-muted-foreground tabular-nums">
            {filteredEntries.length} 条记录 · {filteredSubmittedEntries.length} 条已提交 · {filteredDeliveryCount} 项推进
            {filteredBlockerCount > 0 ? ` · ${filteredBlockerCount} 个卡点` : ""}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={exportHistory} disabled={!filteredEntries.length}>
            <FileText /> 导出 CSV
          </Button>
          <Popover open={markdownExportOpen} onOpenChange={setMarkdownExportOpen}>
            <PopoverTrigger
              render={<Button />}
            >
              <Download /> 导出 MD <ChevronDown />
            </PopoverTrigger>
            <PopoverPopup align="end" sideOffset={6} className="w-52 [&_[data-slot=popover-viewport]]:p-1.5">
              <div className="grid gap-0.5" role="menu" aria-label="选择 Markdown 导出时间范围">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => exportMarkdown(1)}
                  className="w-full cursor-pointer rounded-lg px-3 py-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent"
                >
                  今天
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => exportMarkdown(7)}
                  className="w-full cursor-pointer rounded-lg px-3 py-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent"
                >
                  过去 7 天
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => exportMarkdown(30)}
                  className="w-full cursor-pointer rounded-lg px-3 py-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent"
                >
                  过去 30 天
                </button>
              </div>
            </PopoverPopup>
          </Popover>
        </div>
      </div>

      <Frame>
        <FrameHeader className="flex flex-col gap-2.5 py-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search size={15} className="pointer-events-none absolute top-1/2 left-3 z-10 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索交付、发现、卡点或成员"
              className="[&_input]:pl-8.5"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:flex">
            <div className="relative lg:min-w-32">
              <select className="coss-select" value={dateRange} onChange={(event) => setDateRange(event.target.value)}>
                <option value="1">今天</option>
                <option value="7">最近 7 天</option>
                <option value="30">最近 30 天</option>
                <option value="all">全部日期</option>
              </select>
              <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground" />
            </div>
            <div className="relative lg:min-w-36">
              <select className="coss-select" value={memberFilter} onChange={(event) => setMemberFilter(event.target.value)}>
                <option value="all">{currentMember.isObserver ? "全部成员（默认）" : "全部成员"}</option>
                {members.map((member) => (
                  <option key={member.id} value={String(member.id)}>
                    {!currentMember.isObserver && member.id === currentMember.id
                      ? `我的记录（${member.name}）`
                      : member.name}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground" />
            </div>
            <div className="relative col-span-2 sm:col-span-1 lg:min-w-32">
              <select className="coss-select" value={platformFilter} onChange={(event) => setPlatformFilter(event.target.value)}>
                <option value="all">全部平台</option>
                {[...new Set([...socialData.map((platform) => platform.name), ...LEAD_SOURCE_PLATFORMS])]
                  .map((platform) => <option key={platform} value={platform}>{platform}</option>)}
              </select>
              <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground" />
            </div>
          </div>
        </FrameHeader>
        <FramePanel className="p-0 overflow-hidden">
          <div className="hidden border-b bg-muted/40 px-4 py-2.5 text-xs font-medium text-muted-foreground md:grid md:grid-cols-[96px_156px_minmax(220px,1.6fr)_minmax(160px,1fr)_84px_18px] md:gap-3">
            <span>日期</span>
            <span>成员</span>
            <span>当天记录</span>
            <span>自媒体数据</span>
            <span>状态</span>
            <span />
          </div>
          <div>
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
                  {showDateGroup && (
                    <div className="flex items-center gap-1.5 border-y bg-muted/40 px-4 py-2 text-xs font-semibold text-foreground first:border-t-0">
                      <CalendarDays size={13} className="text-muted-foreground" />
                      {formatShortDate(entry.date)}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => openMember(detailMember)}
                    className="group grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-b px-4 py-3.5 text-left transition-colors last:border-b-0 hover:bg-accent/60 md:grid-cols-[96px_156px_minmax(220px,1.6fr)_minmax(160px,1fr)_84px_18px]"
                  >
                    <span className="hidden text-xs text-muted-foreground tabular-nums md:block">
                      {formatShortDate(entry.date)}
                    </span>
                    <span className="flex items-center gap-2.5">
                      <Avatar member={member} small />
                      <span className="grid min-w-0">
                        <strong className="truncate text-sm font-medium text-foreground">{member.name}</strong>
                        <small className="text-xs text-muted-foreground tabular-nums">{formatEntryTime(entry.updatedAt)} 更新</small>
                      </span>
                    </span>
                    <span className="col-span-full grid min-w-0 gap-0.5 rounded-lg bg-muted/35 p-2.5 md:col-span-1 md:rounded-none md:bg-transparent md:p-0">
                      <small className="truncate text-xs text-muted-foreground">
                        前一天计划：{previousEntry?.tomorrowPlan || "未记录"}
                      </small>
                      <strong className="truncate text-sm font-medium text-foreground">
                        当天推进：{getEntryDeliveryContents(entry)[0] || entry.discovery || "未填写"}
                      </strong>
                    </span>
                    <span className="col-span-full grid min-w-0 gap-0.5 text-xs text-muted-foreground md:col-span-1">
                      <span className="truncate">{getEntrySocialSummary(entry)}</span>
                      <span className="truncate">{formatLeadSummaryCompact(entry)}</span>
                    </span>
                    <span className="col-start-2 row-start-1 justify-self-end md:col-start-auto md:row-start-auto md:justify-self-start">
                      <StatusBadge status={entry.submissionStatus === "submitted" ? "已提交" : "草稿"} />
                    </span>
                    <ChevronRight
                      size={15}
                      className="hidden text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground md:block"
                    />
                  </button>
                </React.Fragment>
              );
            })}
            {!filteredEntries.length && (
              <Empty className="py-12 md:py-14">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <History />
                  </EmptyMedia>
                  <EmptyTitle className="text-base">没有符合条件的记录</EmptyTitle>
                  <EmptyDescription>
                    {entries.length ? "调整搜索或筛选条件后再试。" : "保存草稿或提交今日进度后，记录会出现在这里。"}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            )}
            {visibleEntries.length < filteredEntries.length && (
              <div className="border-t p-3 text-center">
                <Button variant="outline" size="sm" onClick={() => setVisibleCount((count) => count + 50)}>
                  再加载 50 条 · 还有 {filteredEntries.length - visibleEntries.length} 条
                </Button>
              </div>
            )}
          </div>
        </FramePanel>
      </Frame>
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
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogPopup className="max-w-3xl">
        <DialogHeader className="border-b pb-4">
          <div className="flex items-center justify-between gap-3 pr-8">
            <div className="flex items-center gap-3">
              <Avatar member={member} small />
              <div className="grid gap-0.5">
                <DialogTitle className="text-lg">{member.name}</DialogTitle>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {formatDisplayDate(recordDate)}
                  {entry?.updatedAt ? ` · ${formatEntryTime(entry.updatedAt)} 更新` : ""}
                </span>
              </div>
            </div>
            <StatusBadge status={entry?.submissionStatus === "submitted" ? "已提交" : entry ? "草稿" : "未填写"} />
          </div>
        </DialogHeader>

        <DialogPanel className="space-y-5 pt-4">
          {Boolean(member.pendingPlans?.length) && (
            <Frame>
              <FrameHeader className="flex-row items-center justify-between py-2.5">
                <div className="flex items-center gap-1.5 text-info-foreground">
                  <Clock3 size={14} />
                  <FrameTitle>待办未完成</FrameTitle>
                </div>
                <Badge variant="info" size="sm">{member.pendingPlans.length} 项</Badge>
              </FrameHeader>
              <FramePanel className="grid gap-2 p-3">
                {member.pendingPlans.map((plan) => (
                  <article key={planKey(plan)} className="rounded-lg border bg-muted/20 px-3 py-2">
                    <small className="block text-xs text-muted-foreground">写于 {formatShortDate(plan.sourceDate)}</small>
                    <p className="m-0 mt-0.5 whitespace-pre-wrap text-sm text-foreground">{plan.content}</p>
                  </article>
                ))}
              </FramePanel>
            </Frame>
          )}

          {Boolean(member.openBlockers?.length) && (
            <Frame className="bg-destructive/6">
              <FrameHeader className="flex-row items-center justify-between py-2.5">
                <div className="flex items-center gap-1.5 text-destructive-foreground">
                  <AlertCircle size={14} />
                  <FrameTitle>未解决卡点</FrameTitle>
                </div>
                <Badge variant="error" size="sm">{member.openBlockers.length} 个</Badge>
              </FrameHeader>
              <FramePanel className="grid gap-2 p-3">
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
                      key={`${blockerEntry.memberId}:${blockerEntry.date}`}
                      className="flex flex-col gap-2.5 rounded-lg border bg-muted/20 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 flex-1">
                        <small className="block text-xs text-muted-foreground">
                          提出于 {formatShortDate(blockerEntry.date)}
                          {assignee ? ` · 需要 ${assignee.name} 协助` : " · 自己处理中"}
                        </small>
                        <p className="m-0 mt-0.5 whitespace-pre-wrap text-sm text-foreground">
                          {blockerEntry.blockerDescription || "未填写具体卡点"}
                        </p>
                      </div>
                      {canManageBlocker && onOpenBlocker && (
                        <Button size="sm" variant="destructive-outline" onClick={() => onOpenBlocker(blockerEntry)}>
                          处理卡点 <ChevronRight />
                        </Button>
                      )}
                    </article>
                  );
                })}
              </FramePanel>
            </Frame>
          )}

          <div className="divide-y">
            <section className="grid grid-cols-[34px_1fr] gap-3 py-4 first:pt-1">
              <Badge variant="secondary" className="mt-0.5 font-mono">01</Badge>
              <div className="min-w-0 space-y-2">
                <label className="block text-xs font-semibold text-muted-foreground">今天做了什么</label>
                {workItems.length ? (
                  <div className="grid gap-2">
                    {workItems.map((workItem) => {
                      const longTermItem = workItem.type === "longTerm"
                        ? longTermItems.find((item) => item.id === workItem.longTermItemId)
                        : null;
                      const area = longTermAreas.find((item) => item.id === longTermItem?.areaId);
                      return (
                        <article key={workItem.id} className="rounded-xl border bg-muted/25 px-3.5 py-2.5">
                          <span className="block text-xs font-medium text-info-foreground">
                            {longTermItem ? `${area?.name || "长期事项"} · ${longTermItem.title}` : "自由推进"}
                          </span>
                          <p className="m-0 mt-1 whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                            <LinkifiedText>{workItem.content}</LinkifiedText>
                          </p>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <p className="m-0 text-sm text-muted-foreground">{blankText}</p>
                )}
              </div>
            </section>

            <section className="grid grid-cols-[34px_1fr] gap-3 py-4">
              <Badge variant="secondary" className="mt-0.5 font-mono">02</Badge>
              <div className="min-w-0 space-y-1.5">
                <label className="block text-xs font-semibold text-muted-foreground">今天最大的发现</label>
                <p className={cn("m-0 whitespace-pre-wrap text-sm leading-relaxed", entry?.discovery ? "text-foreground" : "text-muted-foreground")}>
                  {entry?.discovery || blankText}
                </p>
              </div>
            </section>

            <section
              className={cn(
                "grid grid-cols-[34px_1fr] gap-3 py-4",
                entry?.blockerType !== "none" && entry && "rounded-xl bg-destructive/[0.04] px-3 -mx-3",
              )}
            >
              <Badge variant={entry?.blockerType !== "none" && entry ? "error" : "secondary"} className="mt-0.5 font-mono">03</Badge>
              <div className="min-w-0 space-y-1.5">
                <label className="block text-xs font-semibold text-muted-foreground">今天有没有遇到卡点</label>
                {entry ? (
                  entry.blockerType === "none" ? (
                    <p className="m-0 text-sm text-foreground">没有卡点</p>
                  ) : (
                    <>
                      <p className="m-0 whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                        {entry.blockerDescription || blankText}
                      </p>
                      <small className="block text-xs font-medium text-destructive-foreground">
                        {entry.blockerType === "team"
                          ? helper ? `需要 ${helper.name} 协助` : "需要团队协助"
                          : "自己处理中"}
                        {" · "}
                        {entry.blockerStatus === "resolved" ? "已解决" : entry.blockerStatus === "in_progress" ? "处理中" : "待处理"}
                      </small>
                      {entry.blockerResolutionNote && (
                        <blockquote className="m-0 mt-2 rounded-lg border-l-2 border-success bg-success/6 px-3 py-2 text-xs leading-relaxed text-foreground">
                          {entry.blockerResolutionNote}
                        </blockquote>
                      )}
                    </>
                  )
                ) : (
                  <p className="m-0 text-sm text-muted-foreground">{blankText}</p>
                )}
              </div>
            </section>

            <section className="grid grid-cols-[34px_1fr] gap-3 py-4">
              <Badge variant="secondary" className="mt-0.5 font-mono">04</Badge>
              <div className="min-w-0 space-y-1.5">
                <label className="block text-xs font-semibold text-muted-foreground">明天继续做什么</label>
                <p className={cn("m-0 whitespace-pre-wrap text-sm leading-relaxed", entry?.tomorrowPlan ? "text-foreground" : "text-muted-foreground")}>
                  {entry?.tomorrowPlan || blankText}
                </p>
              </div>
            </section>

            <section className="grid grid-cols-[34px_1fr] gap-3 py-4 pb-1">
              <Badge variant="secondary" className="mt-0.5 font-mono">05</Badge>
              <div className="min-w-0 space-y-2">
                <label className="block text-xs font-semibold text-muted-foreground">自媒体数据</label>
                {socialRecords.length ? (
                  <div className="grid gap-2">
                    {socialRecords.map(({ account, metric }) => (
                      <article key={account.id} className="flex flex-col justify-between gap-1.5 rounded-xl border bg-muted/25 px-3.5 py-2.5 sm:flex-row sm:items-center">
                        <span className="grid">
                          <strong className="text-sm font-medium text-foreground">{account.name}</strong>
                          <small className="text-xs text-muted-foreground">{account.platform}</small>
                        </span>
                        <p className="m-0 text-xs tabular-nums text-muted-foreground sm:text-right">
                          发布 {numberValue(metric.posts)} ·
                          曝光 {numberValue(metric.exposure).toLocaleString("zh-CN")} ·
                          互动 {(numberValue(metric.likes) + numberValue(metric.comments) + numberValue(metric.saves)).toLocaleString("zh-CN")} ·
                          涨粉 {numberValue(metric.newFollowers)}
                        </p>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className="m-0 text-sm text-muted-foreground">
                    {entry ? "当天没有填写自媒体数据" : blankText}
                  </p>
                )}
              </div>
            </section>

            <section className="grid grid-cols-[34px_1fr] gap-3 py-4 pb-1">
              <Badge variant="secondary" className="mt-0.5 font-mono">06</Badge>
              <div className="min-w-0 space-y-2">
                <label className="block text-xs font-semibold text-muted-foreground">咨询与成交</label>
                <LeadFunnelDetail
                  entry={entry}
                  members={members}
                  compact
                  blankText={entry ? "当天没有填写咨询与成交数据" : blankText}
                />
              </div>
            </section>
          </div>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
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
    <Sheet open onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetPopup side="right" variant="inset" className="max-w-md">
        <SheetHeader className="border-b pb-4">
          <div className="flex items-center gap-3 pr-8">
            <Avatar member={member} small />
            <SheetTitle className="truncate text-lg">{member.name}</SheetTitle>
            <StatusBadge status={member.status} className="ml-auto" />
          </div>
          {entry && currentMember?.isObserver && (
            <Button variant="outline" size="sm" className="mt-2 w-full" onClick={() => onEdit(entry)}>
              <PenLine /> 编辑这条记录
            </Button>
          )}
        </SheetHeader>

        <SheetPanel className="space-y-4 pt-4">
          {entry ? (
            <>
              <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays size={13} /> {formatDisplayDate(entryDate)}
                </span>
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Clock3 size={13} /> {formatEntryTime(entry.updatedAt)} 更新
                </span>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-muted-foreground">今天做了什么</label>
                {workItems.length ? (
                  <div className="grid gap-2">
                    {workItems.map((workItem) => {
                      const item = workItem.type === "longTerm"
                        ? longTermItems.find((record) => record.id === workItem.longTermItemId)
                        : null;
                      const area = longTermAreas.find((record) => record.id === item?.areaId);
                      return (
                        <article key={workItem.id} className="rounded-xl border bg-muted/25 p-3">
                          <span className="block text-xs font-medium text-info-foreground">
                            {item ? area?.name || "长期事项" : "自由推进"}
                          </span>
                          {item && <strong className="mt-0.5 block text-sm font-semibold text-foreground">{item.title}</strong>}
                          {workItem.type === "longTerm" && !item && <strong className="mt-0.5 block text-sm font-semibold text-muted-foreground">已删除的事项</strong>}
                          <p className="m-0 mt-1 text-sm leading-relaxed text-foreground/85">
                            <LinkifiedText>{workItem.content}</LinkifiedText>
                          </p>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <p className="m-0 text-sm text-muted-foreground">这条记录没有填写当天推进。</p>
                )}
              </div>

              <div className="space-y-1 rounded-xl border bg-info/[0.04] p-3.5">
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-info-foreground">
                  <CheckCircle2 size={13} /> 今天最大的发现
                </label>
                <p className="m-0 text-sm leading-relaxed text-foreground">{entry.discovery || "未填写"}</p>
              </div>

              {entry.blockerType !== "none" && (
                <div className="space-y-2 rounded-xl border border-destructive/28 bg-destructive/[0.04] p-3.5">
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-destructive-foreground">
                    <AlertCircle size={13} /> 今天遇到的卡点
                  </label>
                  <p className="m-0 text-sm leading-relaxed text-foreground">{entry.blockerDescription || "未填写具体内容"}</p>
                  <span className="block text-xs font-medium text-destructive-foreground">
                    {entry.blockerType === "team"
                      ? helper
                        ? `需要 ${helper.name} 协助处理`
                        : "需要团队协助，尚未指定成员"
                      : "由本人继续处理"}
                  </span>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Badge variant={entry.blockerStatus === "resolved" ? "success" : entry.blockerStatus === "in_progress" ? "info" : "warning"}>
                      {entry.blockerStatus === "resolved" ? "已解决" : entry.blockerStatus === "in_progress" ? "处理中" : "待处理"}
                    </Badge>
                    {entry.blockerStatus !== "resolved" && onBlockerAction && (
                      <>
                        <Button size="xs" variant="outline" onClick={() => onBlockerAction(entry, "in_progress")}>
                          标记处理中
                        </Button>
                        <Button size="xs" variant="destructive-outline" onClick={() => onBlockerAction(entry, "resolved")}>
                          标记已解决
                        </Button>
                      </>
                    )}
                  </div>
                  {entry.blockerResolutionNote && (
                    <div className="rounded-lg border border-success/25 bg-background p-3">
                      <strong className="text-xs font-semibold text-success-foreground">解决说明</strong>
                      <p className="m-0 my-1 text-sm text-foreground">{entry.blockerResolutionNote}</p>
                      <small className="text-xs text-muted-foreground">
                        {entry.blockerResolvedBy
                          ? `${loginProfiles.find((record) => String(record.id) === String(entry.blockerResolvedBy))?.name || "团队成员"} 解决`
                          : ""}
                        {entry.blockerResolvedAt ? ` · ${new Date(entry.blockerResolvedAt).toLocaleString("zh-CN")}` : ""}
                      </small>
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-1 rounded-xl border bg-muted/30 p-3.5">
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <ArrowRight size={13} /> 明天继续做什么
                </label>
                <p className="m-0 text-sm leading-relaxed text-foreground">{entry.tomorrowPlan || "未填写"}</p>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-muted-foreground">咨询与成交</label>
                <LeadFunnelDetail entry={entry} members={members} compact />
              </div>

              <Separator />

              <div className="space-y-2">
                <label className="text-xs font-semibold text-muted-foreground">自媒体数据</label>
                {socialRecords.length ? (
                  <div className="grid gap-2">
                    {socialRecords.map(({ account, metric }) => (
                      <article key={account.id} className="rounded-xl border bg-muted/20 p-3">
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <strong className="text-sm font-medium text-foreground">{account.name}</strong>
                          <Badge variant="secondary" size="sm">{account.platform}</Badge>
                        </div>
                        <p className="m-0 text-xs tabular-nums text-muted-foreground">
                          发布 {numberValue(metric.posts)} 条 ·
                          曝光 {numberValue(metric.exposure).toLocaleString("zh-CN")} 次 ·
                          新增粉丝 {numberValue(metric.newFollowers)} 人
                        </p>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className="m-0 text-sm text-muted-foreground">这条记录没有填写自媒体数据。</p>
                )}
              </div>

              {(currentMember?.isObserver || String(currentMember?.id) === String(entry.memberId)) && (
                <>
                  <Separator />
                  <div className="space-y-2">
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                      <History size={13} /> 修改历史
                    </label>
                    {auditHistory.length ? (
                      <div className="grid gap-2.5">
                        {auditHistory.map((event) => (
                          <article key={event.id} className="grid gap-0.5 border-l-2 pl-3">
                            <strong className="text-xs font-semibold text-foreground">
                              {loginProfiles.find((record) => String(record.id) === String(event.actor_member_id))?.name || "团队成员"}
                              {" · "}
                              {event.action === "force_overwrite" ? "确认覆盖" : event.action === "move" ? "移动记录" : event.action === "delete" ? "删除" : event.action === "restore" ? "恢复" : "修改"}
                            </strong>
                            <span className="text-xs text-muted-foreground">
                              {event.changed_fields?.length ? `变更：${event.changed_fields.join("、")}` : "保存记录"}
                            </span>
                            <small className="text-[11px] text-muted-foreground/80 tabular-nums">
                              {new Date(event.created_at).toLocaleString("zh-CN")}
                            </small>
                          </article>
                        ))}
                      </div>
                    ) : (
                      <p className="m-0 text-sm text-muted-foreground">尚无可见的修改记录。</p>
                    )}
                  </div>
                </>
              )}
            </>
          ) : (
            <Empty className="py-12">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <History />
                </EmptyMedia>
                <EmptyTitle className="text-base">当天没有保存或提交记录</EmptyTitle>
                <EmptyDescription>成员保存草稿或提交进度后，完整内容会显示在这里。</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </SheetPanel>
      </SheetPopup>
    </Sheet>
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
  const [leadFunnelJson, setLeadFunnelJson] = useState(() =>
    JSON.stringify(normalizeLeadFunnel(entry), null, 2)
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
    let parsedLeadFunnel;
    try {
      parsedLeadFunnel = sanitizeLeadFunnelForSave(JSON.parse(leadFunnelJson || "{}"));
    } catch {
      setError("咨询与成交数据不是有效的 JSON，请检查后再保存。");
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
      leadFunnel: parsedLeadFunnel,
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
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogPopup className="max-w-3xl">
        <form onSubmit={save} className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <Badge variant="info" className="w-max">查看与维护</Badge>
            <DialogTitle className="mt-1">编辑成员日报</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <label className="grid gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">成员</span>
                <div className="relative">
                  <select className="coss-select" value={String(form.memberId)} onChange={(event) => setForm({ ...form, memberId: event.target.value })}>
                    {members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
                  </select>
                  <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground" />
                </div>
              </label>
              <label className="grid gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">日期</span>
                <input type="date" className="coss-date-input w-full" value={form.date} max={formatDateKey(new Date())} onChange={(event) => setForm({ ...form, date: event.target.value })} />
              </label>
              <label className="grid gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">提交状态</span>
                <div className="relative">
                  <select className="coss-select" value={form.submissionStatus || "draft"} onChange={(event) => setForm({ ...form, submissionStatus: event.target.value })}>
                    <option value="draft">草稿</option>
                    <option value="submitted">已提交</option>
                  </select>
                  <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground" />
                </div>
              </label>
              <label className="grid gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">卡点方式</span>
                <div className="relative">
                  <select className="coss-select" value={form.blockerType || "none"} onChange={(event) => setForm({ ...form, blockerType: event.target.value })}>
                    <option value="none">没有卡点</option>
                    <option value="self">自己处理中</option>
                    <option value="team">需要团队协助</option>
                  </select>
                  <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground" />
                </div>
              </label>
              <label className="grid gap-1.5 sm:col-span-2">
                <span className="text-xs font-medium text-muted-foreground">今日推进（每行一条）</span>
                <Textarea value={workText} onChange={(event) => setWorkText(event.target.value)} />
              </label>
              <label className="grid gap-1.5 sm:col-span-2">
                <span className="text-xs font-medium text-muted-foreground">今天最大的发现</span>
                <Textarea value={form.discovery || ""} onChange={(event) => setForm({ ...form, discovery: event.target.value })} />
              </label>
              {form.blockerType !== "none" && (
                <label className="grid gap-1.5 sm:col-span-2">
                  <span className="text-xs font-medium text-muted-foreground">具体卡点</span>
                  <Textarea value={form.blockerDescription || ""} onChange={(event) => setForm({ ...form, blockerDescription: event.target.value })} />
                </label>
              )}
              {form.blockerType === "team" && (
                <label className="grid gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">协助成员</span>
                  <div className="relative">
                    <select className="coss-select" value={String(form.blockerAssigneeId || "")} onChange={(event) => setForm({ ...form, blockerAssigneeId: event.target.value })}>
                      <option value="">请选择</option>
                      {members.filter((member) => String(member.id) !== String(form.memberId)).map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
                    </select>
                    <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground" />
                  </div>
                </label>
              )}
              <label className="grid gap-1.5 sm:col-span-2">
                <span className="text-xs font-medium text-muted-foreground">明天继续做什么</span>
                <Textarea value={form.tomorrowPlan || ""} onChange={(event) => setForm({ ...form, tomorrowPlan: event.target.value })} />
              </label>
              <label className="grid gap-1.5 sm:col-span-2">
                <span className="text-xs font-medium text-muted-foreground">自媒体数据（JSON）</span>
                <Textarea className="font-mono text-xs" value={socialJson} onChange={(event) => setSocialJson(event.target.value)} />
              </label>
              <label className="grid gap-1.5 sm:col-span-2">
                <span className="text-xs font-medium text-muted-foreground">咨询与成交数据（JSON）</span>
                <Textarea className="font-mono text-xs" value={leadFunnelJson} onChange={(event) => setLeadFunnelJson(event.target.value)} />
              </label>
            </div>
          </DialogPanel>
          <DialogFooter className="items-center">
            {error && (
              <span className="mr-auto inline-flex items-center gap-1.5 text-xs font-medium text-destructive-foreground">
                <AlertCircle size={14} /> {error}
              </span>
            )}
            <Button variant="outline" onClick={onClose}>取消</Button>
            <Button type="submit">保存修改并留痕</Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}

function BlockerResolutionDialog({ entry, onClose, onConfirm }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogPopup className="max-w-lg">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!note.trim()) {
              setError("标记已解决前，需要写下解决说明。");
              return;
            }
            onConfirm(note.trim());
          }}
        >
          <DialogHeader>
            <Badge variant="error" className="w-max">卡点闭环</Badge>
            <DialogTitle className="mt-1">这件事是怎么解决的？</DialogTitle>
          </DialogHeader>
          <DialogPanel className="space-y-4">
            <blockquote className="m-0 rounded-xl border-l-2 border-destructive bg-destructive/[0.04] px-3.5 py-2.5 text-sm leading-relaxed text-foreground">
              {entry.blockerDescription}
            </blockquote>
            <label className="grid gap-1.5">
              <span className="text-xs font-semibold text-muted-foreground">解决说明</span>
              <Textarea
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="写清处理结果、关键决定或后续注意事项"
                autoFocus
              />
            </label>
          </DialogPanel>
          <DialogFooter className="items-center">
            {error && (
              <span className="mr-auto inline-flex items-center gap-1.5 text-xs font-medium text-destructive-foreground">
                <AlertCircle size={14} /> {error}
              </span>
            )}
            <Button variant="outline" onClick={onClose}>取消</Button>
            <Button type="submit">标记已解决</Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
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
    <div className="mx-auto max-w-[1380px] space-y-5 px-4 py-6 pb-24 sm:px-7 lg:pb-14">
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className="m-0 font-heading text-xl font-semibold tracking-tight text-foreground sm:text-2xl">回收站</h1>
        <span className="text-xs text-muted-foreground">删除记录保留 30 天</span>
      </div>

      <Frame>
        <FramePanel className={cn(deletedEntities.length ? "divide-y p-0" : "p-6")}>
          {deletedEntities.length ? (
            deletedEntities.map((entity) => (
              <article
                key={`${entity.entityType}:${entity.entityKey}`}
                className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <Badge variant="info" className="mt-0.5 shrink-0">{typeLabels[entity.entityType]}</Badge>
                  <div className="grid min-w-0 gap-0.5">
                    <strong className="truncate text-sm font-semibold text-foreground">{entity.title}</strong>
                    <p className="m-0 text-sm text-muted-foreground">{entity.summary}</p>
                    <small className="text-xs text-muted-foreground/80">
                      {entity.deletedAt ? new Date(entity.deletedAt).toLocaleString("zh-CN") : "删除时间未知"}
                      {entity.deletedByMemberId
                        ? ` · 由 ${loginProfiles.find((member) => String(member.id) === String(entity.deletedByMemberId))?.name || "团队成员"} 删除`
                        : ""}
                    </small>
                  </div>
                </div>
                <Button variant="outline" size="sm" onClick={() => restore(entity)} className="w-max shrink-0">
                  <RotateCcw /> 恢复
                </Button>
              </article>
            ))
          ) : (
            <Empty className="py-12 md:py-16">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Trash2 />
                </EmptyMedia>
                <EmptyTitle className="text-base">回收站是空的</EmptyTitle>
                <EmptyDescription>被删除的日报、长期事项和自媒体账户会在这里保留 30 天。</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </FramePanel>
      </Frame>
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
    <Dialog open>
      <DialogPopup showCloseButton={false} className="max-w-4xl">
        <DialogHeader>
          <div className="flex items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-destructive/10 text-destructive-foreground">
              <AlertCircle size={18} />
            </span>
            <div>
              <DialogTitle>{labels[job.type] || "记录"}已在其他设备更新</DialogTitle>
              <DialogDescription className="mt-1">
                系统已停止自动重试，需要你确认保留哪一版。
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>
        <DialogPanel>
          <div className="grid gap-4 sm:grid-cols-2">
            <section className="min-w-0 space-y-1.5">
              <span className="block text-xs font-semibold text-muted-foreground">你当前的版本</span>
              <pre className="m-0 max-h-80 overflow-auto rounded-xl border bg-muted/40 p-3.5 text-xs leading-relaxed whitespace-pre-wrap break-all">
                {localText}
              </pre>
            </section>
            <section className="min-w-0 space-y-1.5">
              <span className="block text-xs font-semibold text-muted-foreground">云端最新版本</span>
              <pre className="m-0 max-h-80 overflow-auto rounded-xl border bg-muted/40 p-3.5 text-xs leading-relaxed whitespace-pre-wrap break-all">
                {cloudText}
              </pre>
            </section>
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button variant="outline" onClick={() => onResolve(job.id, "cloud")}>
            {isDeleteConflict ? "保留云端记录" : "加载云端版本"}
          </Button>
          <Button variant="destructive" onClick={() => onResolve(job.id, "overwrite")}>
            {isDeleteConflict ? "确认删除云端记录" : "确认覆盖并留痕"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function App() {
  const initialMember = useMemo(() => {
    const savedMemberId = window.localStorage.getItem(MEMBER_STORAGE_KEY);
    return loginProfiles.find((member) => String(member.id) === savedMemberId) || null;
  }, []);
  const [currentMember, setCurrentMember] = useState(initialMember);
  const [page, setPage] = useState(
    () => requestedPageForMember(initialMember) || (initialMember?.isObserver ? "dashboard" : initialMember ? "entry" : "dashboard")
  );
  const [drawerMember, setDrawerMember] = useState(null);
  const [templateMember, setTemplateMember] = useState(null);
  const [observerEditingEntry, setObserverEditingEntry] = useState(null);
  const [resolvingBlockerEntry, setResolvingBlockerEntry] = useState(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(() => document.documentElement.classList.contains("dark"));
  const toggleTheme = () => {
    setDarkMode((current) => {
      const next = !current;
      document.documentElement.classList.toggle("dark", next);
      try {
        window.localStorage.setItem("genjintai-theme", next ? "dark" : "light");
      } catch {
        // ignore storage failures
      }
      return next;
    });
  };
  const [entryRevision, setEntryRevision] = useState(0);
  const [longTermItems, setLongTermItems] = useState(readLongTermItems);
  const [socialAccounts, setSocialAccounts] = useState(readSocialAccounts);
  const [dashboardDate, setDashboardDate] = useState(
    () => defaultDashboardDateForMember(initialMember)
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
    if (!isSupabaseConfigured) return undefined;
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
  }, []);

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

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key !== "Escape") return;
      if (resolvingBlockerEntry) {
        setResolvingBlockerEntry(null);
      } else if (observerEditingEntry) {
        setObserverEditingEntry(null);
      } else if (templateMember) {
        setTemplateMember(null);
      } else if (drawerMember) {
        setDrawerMember(null);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [resolvingBlockerEntry, observerEditingEntry, templateMember, drawerMember]);

  if (!currentMember) {
    return (
      <MemberLogin
        onLogin={loginAsMember}
        savedMemberId={window.localStorage.getItem(MEMBER_STORAGE_KEY)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-sidebar text-foreground">
      <Sidebar
        page={page}
        setPage={setPage}
        mobileOpen={mobileOpen}
        setMobileOpen={setMobileOpen}
        currentMember={currentMember}
        onSwitchMember={switchMember}
        submittedCount={submittedCount}
      />
      <div className="min-w-0 lg:pl-64">
        <Topbar
          page={page}
          setMobileOpen={setMobileOpen}
          currentMember={currentMember}
          currentEntry={currentEntry}
          notifications={notifications}
          onOpenNotification={openNotification}
          syncState={syncState}
          darkMode={darkMode}
          onToggleTheme={toggleTheme}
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
        {page === "reviews" && <ReviewCalendar currentMember={currentMember} members={members} />}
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
