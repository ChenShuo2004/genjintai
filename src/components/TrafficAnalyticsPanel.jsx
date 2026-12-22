import React, { useMemo, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  CloudCog,
  Flame,
  Heart,
  Link2,
  MessageSquare,
  PlugZap,
  RefreshCw,
  Send,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Frame, FrameHeader, FramePanel, FrameTitle } from "@/components/ui/frame";
import { cn } from "@/lib/utils";
import { buildLeadTrendData } from "../lead-funnel";
import { triggerSocialMetricsSync } from "../supabase";
import {
  formatCompactNumber,
  formatDateTimeShort,
  normalizeSocialAccount,
  readTrafficSyncConfig,
  writeTrafficSyncConfig,
} from "../team-board";

const getDateOffsetKey = (daysAgo) => {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

const formatShortDate = (dateKey) => {
  if (!dateKey || !dateKey.includes("-")) return dateKey;
  const [, month, day] = dateKey.split("-");
  return `${Number(month)}/${Number(day)}`;
};

export default function TrafficAnalyticsPanel({
  members,
  accounts,
  entries,
  onNavigateAccounts,
}) {
  const [rangeDays, setRangeDays] = useState(7);
  const [syncConfig, setSyncConfig] = useState(readTrafficSyncConfig);
  const [syncChecking, setSyncChecking] = useState(false);
  const [syncReport, setSyncReport] = useState(null);

  const normalizedAccounts = useMemo(
    () => accounts.map((acc) => normalizeSocialAccount(acc)),
    [accounts],
  );

  const activeAccounts = useMemo(
    () => normalizedAccounts.filter((acc) => acc.status === "运营中"),
    [normalizedAccounts],
  );

  const confirmedEntries = useMemo(
    () => entries.filter((entry) => entry?.submissionStatus !== "draft"),
    [entries],
  );

  const dateKeys = useMemo(() => {
    const list = [];
    for (let i = rangeDays - 1; i >= 0; i -= 1) {
      list.push(getDateOffsetKey(i));
    }
    return list;
  }, [rangeDays]);

  const dateKeySet = useMemo(() => new Set(dateKeys), [dateKeys]);

  // 汇总近 N 天自媒体日报数据
  const analytics = useMemo(() => {
    const dailyMap = new Map(
      dateKeys.map((date) => [
        date,
        {
          date,
          label: formatShortDate(date),
          newFollowers: 0,
          posts: 0,
          interactions: 0,
          exposure: 0,
        },
      ]),
    );

    const platformMap = new Map();
    const accountGainMap = new Map();

    // 先把已登记账号的粉丝放进平台汇总
    normalizedAccounts.forEach((acc) => {
      if (!platformMap.has(acc.platform)) {
        platformMap.set(acc.platform, {
          platform: acc.platform,
          accountCount: 0,
          activeCount: 0,
          followers: 0,
          newFollowers: 0,
          posts: 0,
          likes: 0,
          saves: 0,
          comments: 0,
          exposure: 0,
        });
      }
      const p = platformMap.get(acc.platform);
      p.accountCount += 1;
      if (acc.status === "运营中") p.activeCount += 1;
      p.followers += Number(acc.currentFollowers || 0);
    });

    let totalNewFollowers = 0;
    let totalPosts = 0;
    let totalLikes = 0;
    let totalSaves = 0;
    let totalComments = 0;
    let totalExposure = 0;

    confirmedEntries.forEach((entry) => {
      if (!dateKeySet.has(entry.date)) return;
      const metrics = entry.socialMetrics;
      if (!metrics || typeof metrics !== "object") return;

      const dayBucket = dailyMap.get(entry.date);

      Object.entries(metrics).forEach(([key, row]) => {
        if (!row || typeof row !== "object") return;
        const posts = Number(row.posts || 0);
        const exposure = Number(row.exposure || 0);
        const likes = Number(row.likes || 0);
        const comments = Number(row.comments || 0);
        const saves = Number(row.saves || 0);
        const newFollowers = Number(row.newFollowers || 0);
        if (!(posts || exposure || likes || comments || saves || newFollowers)) return;

        totalNewFollowers += newFollowers;
        totalPosts += posts;
        totalLikes += likes;
        totalSaves += saves;
        totalComments += comments;
        totalExposure += exposure;

        if (dayBucket) {
          dayBucket.newFollowers += newFollowers;
          dayBucket.posts += posts;
          dayBucket.interactions += likes + saves + comments;
          dayBucket.exposure += exposure;
        }

        const matchedAccount = normalizedAccounts.find((a) => a.id === key);
        const platformName = matchedAccount?.platform || row.platform || key;

        if (!platformMap.has(platformName)) {
          platformMap.set(platformName, {
            platform: platformName,
            accountCount: 0,
            activeCount: 0,
            followers: 0,
            newFollowers: 0,
            posts: 0,
            likes: 0,
            saves: 0,
            comments: 0,
            exposure: 0,
          });
        }
        const p = platformMap.get(platformName);
        p.newFollowers += newFollowers;
        p.posts += posts;
        p.likes += likes;
        p.saves += saves;
        p.comments += comments;
        p.exposure += exposure;

        if (matchedAccount) {
          const prev = accountGainMap.get(matchedAccount.id) || {
            newFollowers: 0,
            posts: 0,
            interactions: 0,
          };
          accountGainMap.set(matchedAccount.id, {
            newFollowers: prev.newFollowers + newFollowers,
            posts: prev.posts + posts,
            interactions: prev.interactions + likes + saves + comments,
          });
        }
      });
    });

    const totalFollowers = normalizedAccounts.reduce(
      (sum, acc) => sum + Number(acc.currentFollowers || 0),
      0,
    );

    const accountRanking = normalizedAccounts
      .map((acc) => {
        const gain = accountGainMap.get(acc.id) || { newFollowers: 0, posts: 0, interactions: 0 };
        return {
          ...acc,
          ...gain,
        };
      })
      .sort(
        (a, b) =>
          b.newFollowers - a.newFollowers ||
          b.currentFollowers - a.currentFollowers ||
          b.interactions - a.interactions,
      );

    const platformBreakdown = Array.from(platformMap.values()).sort(
      (a, b) =>
        b.followers - a.followers ||
        b.newFollowers - a.newFollowers ||
        b.posts - a.posts,
    );

    return {
      totalFollowers,
      totalNewFollowers,
      totalPosts,
      totalLikes,
      totalSaves,
      totalComments,
      totalInteractions: totalLikes + totalSaves + totalComments,
      totalExposure,
      trend: Array.from(dailyMap.values()),
      platformBreakdown,
      accountRanking,
    };
  }, [normalizedAccounts, confirmedEntries, dateKeys, dateKeySet]);

  // 联动现有客户咨询及成交漏斗
  const leadSummary = useMemo(() => {
    const windowEntries = confirmedEntries.filter((entry) => dateKeySet.has(entry.date));
    return buildLeadTrendData({ entries: windowEntries, members, dateKeys }).totals;
  }, [confirmedEntries, dateKeySet, members, dateKeys]);

  const handleTestSyncInterface = async () => {
    setSyncChecking(true);
    try {
      const result = await triggerSocialMetricsSync({ dryRun: true });
      const now = new Date().toISOString();
      const nextConfig = { ...syncConfig, lastDryRunAt: now };
      setSyncConfig(nextConfig);
      writeTrafficSyncConfig(nextConfig);
      setSyncReport(result);
    } finally {
      setSyncChecking(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* 顶部时间范围与快捷入口 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">统计周期：</span>
          {[7, 14, 30].map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => setRangeDays(days)}
              className={cn(
                "cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                rangeDays === days
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-background text-muted-foreground hover:text-foreground",
              )}
            >
              近 {days} 天
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={onNavigateAccounts}>
            <Link2 size={14} />
            去管理自媒体账号
          </Button>
          <Button variant="outline" size="sm" onClick={handleTestSyncInterface} disabled={syncChecking}>
            <RefreshCw size={14} className={cn(syncChecking && "animate-spin")} />
            {syncChecking ? "预检接口中..." : "预检同步接口（Monid）"}
          </Button>
        </div>
      </div>

      {/* 核心 6 格指标卡 */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <div className="rounded-xl border bg-background p-4 shadow-xs/5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>运营账号总数</span>
            <Users size={14} />
          </div>
          <div className="mt-2 font-heading text-2xl font-bold tabular-nums text-foreground">
            {activeAccounts.length}
            <span className="ml-1 text-xs font-normal text-muted-foreground">/ {normalizedAccounts.length}</span>
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">
            覆盖 {analytics.platformBreakdown.length} 个平台
          </div>
        </div>

        <div className="rounded-xl border bg-background p-4 shadow-xs/5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>全平台粉丝总量</span>
            <Flame size={14} className="text-amber-500" />
          </div>
          <div className="mt-2 font-heading text-2xl font-bold tabular-nums text-foreground">
            {formatCompactNumber(analytics.totalFollowers)}
          </div>
          <div className="mt-1 text-[11px] text-emerald-600 dark:text-emerald-400">
            近 {rangeDays} 天 +{formatCompactNumber(analytics.totalNewFollowers)}
          </div>
        </div>

        <div className="rounded-xl border bg-background p-4 shadow-xs/5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>近 {rangeDays} 天发布量</span>
            <Send size={14} className="text-sky-500" />
          </div>
          <div className="mt-2 font-heading text-2xl font-bold tabular-nums text-foreground">
            {formatCompactNumber(analytics.totalPosts)}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">
            曝光 {formatCompactNumber(analytics.totalExposure)}
          </div>
        </div>

        <div className="rounded-xl border bg-background p-4 shadow-xs/5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>近 {rangeDays} 天互动总计</span>
            <Heart size={14} className="text-rose-500" />
          </div>
          <div className="mt-2 font-heading text-2xl font-bold tabular-nums text-foreground">
            {formatCompactNumber(analytics.totalInteractions)}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">
            赞 {analytics.totalLikes} · 藏 {analytics.totalSaves} · 评 {analytics.totalComments}
          </div>
        </div>

        <div className="rounded-xl border bg-background p-4 shadow-xs/5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>近 {rangeDays} 天客户咨询</span>
            <MessageSquare size={14} className="text-indigo-500" />
          </div>
          <div className="mt-2 font-heading text-2xl font-bold tabular-nums text-foreground">
            {formatCompactNumber(leadSummary.inquiries || 0)}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">
            意向 / 加微 {formatCompactNumber(leadSummary.wechatAdded || 0)}
          </div>
        </div>

        <div className="rounded-xl border bg-background p-4 shadow-xs/5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>近 {rangeDays} 天成交转化</span>
            <TrendingUp size={14} className="text-emerald-500" />
          </div>
          <div className="mt-2 font-heading text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatCompactNumber(leadSummary.deals || 0)} 单
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">
            数据与客服工作台实时联动
          </div>
        </div>
      </div>

      {/* 趋势图与平台对比 */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Frame>
          <FrameHeader className="py-3">
            <FrameTitle className="inline-flex flex-wrap items-center gap-2 text-sm">
              <Activity size={15} />
              近 {rangeDays} 天涨粉与互动趋势
            </FrameTitle>
          </FrameHeader>
          <FramePanel className="h-[270px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={analytics.trend} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.18} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line
                  type="monotone"
                  dataKey="newFollowers"
                  name="新增粉丝"
                  stroke="#10b981"
                  strokeWidth={2.2}
                  dot={{ r: 3 }}
                />
                <Line
                  type="monotone"
                  dataKey="interactions"
                  name="互动（赞+藏+评）"
                  stroke="#6366f1"
                  strokeWidth={2.2}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </FramePanel>
        </Frame>

        <Frame>
          <FrameHeader className="py-3">
            <FrameTitle className="inline-flex flex-wrap items-center gap-2 text-sm">
              <BarChart3 size={15} />
              各平台粉丝体量与发布产出
            </FrameTitle>
          </FrameHeader>
          <FramePanel className="h-[270px]">
            {analytics.platformBreakdown.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={analytics.platformBreakdown.slice(0, 8)}
                  margin={{ top: 8, right: 16, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.18} />
                  <XAxis dataKey="platform" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="followers" name="总粉丝" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="posts" name={`近${rangeDays}天发布`} fill="#0ea5e9" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="grid h-full place-items-center text-xs text-muted-foreground">
                在「自媒体账户」登记账号后，这里将自动按平台聚合展示。
              </div>
            )}
          </FramePanel>
        </Frame>
      </div>

      {/* 账号增长排行榜 & 接口预留状态卡 */}
      <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
        <Frame>
          <FrameHeader className="flex items-center justify-between py-3">
            <FrameTitle className="text-sm">各账号增长排行榜</FrameTitle>
            <span className="text-xs text-muted-foreground">按近 {rangeDays} 天涨粉与粉丝总量排序</span>
          </FrameHeader>
          <FramePanel className="divide-y p-0">
            {analytics.accountRanking.length > 0 ? (
              analytics.accountRanking.slice(0, 8).map((acc, idx) => (
                <div key={acc.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={cn(
                        "grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold tabular-nums",
                        idx === 0
                          ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                          : idx === 1
                          ? "bg-slate-400/20 text-slate-700 dark:text-slate-300"
                          : idx === 2
                          ? "bg-orange-500/20 text-orange-700 dark:text-orange-300"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-foreground">{acc.name}</span>
                        <Badge variant="outline" size="sm">
                          {acc.platform}
                        </Badge>
                        {acc.businessCategory && (
                          <span className="hidden text-[11px] text-muted-foreground sm:inline">
                            · {acc.businessCategory}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        负责人：{acc.owner || "未分配"} · 近 {rangeDays} 天发布 {acc.posts} 条 · 互动 {acc.interactions}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-heading text-sm font-bold tabular-nums text-foreground">
                      {formatCompactNumber(acc.currentFollowers)} 粉
                    </div>
                    <div className="text-[11px] font-medium tabular-nums text-emerald-600 dark:text-emerald-400">
                      +{formatCompactNumber(acc.newFollowers)}
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="px-4 py-10 text-center text-xs text-muted-foreground">
                尚未登记自媒体账号。先去「自媒体账户」录入团队账号即可自动生成排行。
              </div>
            )}
          </FramePanel>
        </Frame>

        {/* 第三方数据采集接口预留卡（Monid） */}
        <Frame>
          <FrameHeader className="flex items-center justify-between py-3">
            <FrameTitle className="inline-flex items-center gap-1.5 text-sm">
              <PlugZap size={15} className="text-amber-500" />
              自动抓取接口预留（Monid）
            </FrameTitle>
            <Badge variant={syncConfig.enabled ? "success" : "warning"}>
              {syncConfig.enabled ? "自动同步已启用" : "待确认接入"}
            </Badge>
          </FrameHeader>
          <FramePanel className="space-y-3.5 text-xs">
            <p className="m-0 leading-relaxed text-muted-foreground">
              已按「每 7 天同步一次、只抓运营中账号」预留标准 Edge Function（
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">social-metrics-sync</code>
              ）与快照表（
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">social_account_metrics_snapshots</code>
              ）。第三方采集和定时任务暂未启用。
            </p>

            <div className="grid grid-cols-2 gap-2 rounded-xl border bg-muted/30 p-3">
              <div>
                <div className="text-muted-foreground">同步周期</div>
                <div className="mt-0.5 font-semibold text-foreground">每 {syncConfig.frequencyDays} 天一次</div>
              </div>
              <div>
                <div className="text-muted-foreground">待同步运营中账号</div>
                <div className="mt-0.5 font-semibold text-foreground">{activeAccounts.length} 个</div>
              </div>
              <div>
                <div className="text-muted-foreground">当前数据来源</div>
                <div className="mt-0.5 font-semibold text-foreground">日报 + 账号快照</div>
              </div>
              <div>
                <div className="text-muted-foreground">上次预检时间</div>
                <div className="mt-0.5 font-semibold text-foreground">
                  {syncConfig.lastDryRunAt ? formatDateTimeShort(syncConfig.lastDryRunAt) : "尚未预检"}
                </div>
              </div>
            </div>

            {syncReport && (
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/8 p-3 text-xs leading-relaxed text-foreground">
                <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 size={14} />
                  接口预检返回（模式：{syncReport.mode || "dry_run"}）
                </div>
                <p className="mt-1 mb-0 text-muted-foreground">{syncReport.message}</p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <a
                href="https://monid.ai"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-info-foreground hover:underline"
              >
                <CloudCog size={13} />
                查看 Monid API 文档
                <ArrowUpRight size={12} />
              </a>
              <Button size="sm" variant="outline" onClick={handleTestSyncInterface} disabled={syncChecking}>
                <RefreshCw size={13} className={cn(syncChecking && "animate-spin")} />
                测试接口连通性
              </Button>
            </div>
          </FramePanel>
        </Frame>
      </div>
    </div>
  );
}
