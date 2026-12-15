import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronRight,
  LineChart as LineChartIcon,
  MessageSquare,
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@/components/ui/frame";
import { Tabs, TabsList, TabsTab } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import {
  buildLeadTrendData,
  calcRate,
  getLeadMemberName,
} from "../lead-funnel";

function LeadTrendModal({
  entries,
  members,
  selectedDate,
  getRecentDateKeys,
  formatShortDate,
  onClose,
}) {
  const [breakdownTab, setBreakdownTab] = useState("owner");
  const dateKeys = useMemo(() => getRecentDateKeys(selectedDate, 7), [getRecentDateKeys, selectedDate]);
  const trend = useMemo(
    () => buildLeadTrendData({ entries, members, dateKeys }),
    [entries, members, dateKeys]
  );
  const hasAnyData =
    trend.totals.inquiries > 0 || trend.totals.wechatAdded > 0 || trend.totals.deals > 0;
  const dateRange = `${formatShortDate(dateKeys[0])} — ${formatShortDate(dateKeys.at(-1))}`;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogPopup className="max-w-4xl">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl border bg-muted/70 text-brand">
              <LineChartIcon size={18} />
            </span>
            <div>
              <DialogTitle>咨询与成交 · 近 7 天趋势</DialogTitle>
              <DialogDescription className="mt-1">
                {dateRange}，仅统计正式提交的日报。
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <DialogPanel className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border bg-muted/35 p-3">
              <span className="block text-xs text-muted-foreground">7 天总咨询</span>
              <strong className="mt-1 block font-heading text-xl font-bold tabular-nums text-foreground">
                {trend.totals.inquiries.toLocaleString("zh-CN")}
              </strong>
            </div>
            <div className="rounded-xl border bg-muted/35 p-3">
              <span className="block text-xs text-muted-foreground">7 天进入微信</span>
              <strong className="mt-1 block font-heading text-xl font-bold tabular-nums text-foreground">
                {trend.totals.wechatAdded.toLocaleString("zh-CN")}
              </strong>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {trend.totals.wechatRate !== null ? `进微信率 ${trend.totals.wechatRate}%` : "暂无比例"}
              </span>
            </div>
            <div className="rounded-xl border bg-muted/35 p-3">
              <span className="block text-xs text-muted-foreground">7 天总成交</span>
              <strong className="mt-1 block font-heading text-xl font-bold tabular-nums text-foreground">
                {trend.totals.deals.toLocaleString("zh-CN")}
              </strong>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {trend.totals.dealRate !== null ? `转化率 ${trend.totals.dealRate}%` : "暂无比例"}
              </span>
            </div>
          </div>

          {hasAnyData ? (
            <>
              <div className="h-[240px] w-full rounded-xl border bg-card p-3">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trend.daily} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--popover)",
                        borderColor: "var(--border)",
                        borderRadius: "10px",
                        fontSize: "12px",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: "12px" }} />
                    <Line
                      type="monotone"
                      dataKey="inquiries"
                      name="咨询"
                      stroke="#3b6ee8"
                      strokeWidth={2.5}
                      dot={{ r: 3.5 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="wechatAdded"
                      name="进入微信"
                      stroke="#1f8a70"
                      strokeWidth={2.5}
                      dot={{ r: 3.5 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="deals"
                      name="成交"
                      stroke="#e05a47"
                      strokeWidth={2.5}
                      dot={{ r: 3.5 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-2.5">
                <Tabs value={breakdownTab} onValueChange={setBreakdownTab}>
                  <TabsList>
                    <TabsTab value="owner">按咨询归属人（7 天）</TabsTab>
                    <TabsTab value="platform">按来源平台（7 天）</TabsTab>
                  </TabsList>
                </Tabs>

                <div className="overflow-hidden rounded-xl border">
                  <div className="grid grid-cols-[minmax(120px,1.5fr)_72px_72px_72px_88px] gap-2 border-b bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground">
                    <span>{breakdownTab === "owner" ? "咨询来源人" : "来源平台"}</span>
                    <span className="text-right">咨询</span>
                    <span className="text-right">进微信</span>
                    <span className="text-right">成交</span>
                    <span className="text-right">成交率</span>
                  </div>
                  {(breakdownTab === "owner" ? trend.byOwner : trend.byPlatform).map((row) => {
                    const rate = calcRate(row.deals, row.wechatAdded || row.inquiries);
                    return (
                      <div
                        key={row.key || row.platform}
                        className="grid grid-cols-[minmax(120px,1.5fr)_72px_72px_72px_88px] items-center gap-2 border-b px-4 py-2.5 text-sm last:border-b-0"
                      >
                        <strong className={cn("truncate font-medium", row.isUnassigned ? "text-warning-foreground" : "text-foreground")}>
                          {row.name || row.platform}
                        </strong>
                        <span className="text-right tabular-nums text-foreground">{row.inquiries}</span>
                        <span className="text-right tabular-nums text-foreground">{row.wechatAdded}</span>
                        <span className="text-right font-semibold tabular-nums text-foreground">{row.deals}</span>
                        <span className="text-right text-xs tabular-nums text-muted-foreground">
                          {rate !== null ? `${rate}%` : "—"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <Empty className="py-10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <MessageSquare />
                </EmptyMedia>
                <EmptyTitle className="text-base">近 7 天暂无咨询与成交记录</EmptyTitle>
                <EmptyDescription>
                  成员提交包含「咨询与成交」的日报后，这里会自动生成 7 天漏斗折线与渠道/归属对比表。
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

export function LeadFunnelDashboard({
  leadSummary,
  members,
  dashboardMembers,
  allEntries,
  selectedDate,
  isToday,
  openMember,
  AvatarComponent,
  StatusBadgeComponent,
  getRecentDateKeys,
  formatShortDate,
}) {
  const [viewMode, setViewMode] = useState("recorder");
  const [recorderFilter, setRecorderFilter] = useState("全部");
  const [trendOpen, setTrendOpen] = useState(false);

  const filteredRecorderRows = useMemo(() => {
    const rows =
      recorderFilter === "已填写"
        ? leadSummary.memberRows.filter((row) => row.status === "已填写" || row.status === "无咨询")
        : recorderFilter === "未填写"
          ? leadSummary.memberRows.filter((row) => row.status !== "已填写" && row.status !== "无咨询")
          : leadSummary.memberRows;

    const statusRank = { 已填写: 0, 无咨询: 1, 草稿: 2, 未填写: 3 };
    return [...rows].sort(
      (a, b) =>
        (statusRank[a.status] ?? 9) - (statusRank[b.status] ?? 9) ||
        b.inquiries + b.wechatAdded + b.deals - (a.inquiries + a.wechatAdded + a.deals)
    );
  }, [leadSummary.memberRows, recorderFilter]);

  return (
    <>
      <Frame id="today-lead-funnel" className="scroll-mt-20">
        <FrameHeader className="flex flex-col gap-3 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <FrameTitle>{isToday ? "今日" : "当天"}咨询与成交</FrameTitle>
            <FrameDescription>
              {leadSummary.filledCount} / {members.length} 人已填
              {leadSummary.noLeadsCount > 0 ? `（含 ${leadSummary.noLeadsCount} 人确认无咨询）` : ""}
              {leadSummary.draftCount > 0 ? ` · ${leadSummary.draftCount} 人草稿` : ""}
              {" · "}可切换查看「谁填写的」「谁的咨询」「来源平台」
            </FrameDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Tabs value={viewMode} onValueChange={setViewMode}>
              <TabsList className="max-w-full overflow-x-auto">
                <TabsTab value="recorder" className="gap-1.5">
                  <span>谁填写的</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {leadSummary.filledCount}/{members.length}
                  </span>
                </TabsTab>
                <TabsTab value="owner" className="gap-1.5">
                  <span>谁的咨询</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {leadSummary.ownerRows.length}
                  </span>
                </TabsTab>
                <TabsTab value="platform" className="gap-1.5">
                  <span>来源平台</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {leadSummary.byPlatform.length}
                  </span>
                </TabsTab>
              </TabsList>
            </Tabs>

            <Button size="sm" variant="outline" onClick={() => setTrendOpen(true)}>
              <LineChartIcon size={14} /> 近 7 天趋势
            </Button>
          </div>
        </FrameHeader>

        <FramePanel className="space-y-4 p-4">
          {/* 4 核心 KPI 卡 */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-border/60 bg-muted/35 p-3">
              <span className="block text-xs text-muted-foreground">{isToday ? "今日" : "当天"}咨询</span>
              <strong className="mt-1 block font-heading text-2xl font-bold tabular-nums text-foreground">
                {leadSummary.totals.inquiries.toLocaleString("zh-CN")}
              </strong>
              <span className="text-[11px] text-muted-foreground">
                {leadSummary.byPlatform.length > 0 ? `来自 ${leadSummary.byPlatform.length} 个平台` : "暂无咨询"}
              </span>
            </div>

            <div className="rounded-xl border border-border/60 bg-muted/35 p-3">
              <span className="block text-xs text-muted-foreground">进入微信</span>
              <strong className="mt-1 block font-heading text-2xl font-bold tabular-nums text-foreground">
                {leadSummary.totals.wechatAdded.toLocaleString("zh-CN")}
              </strong>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {leadSummary.totals.wechatRate !== null
                  ? `进微信率 ${leadSummary.totals.wechatRate}%`
                  : "暂无进微信"}
              </span>
            </div>

            <div className="rounded-xl border border-border/60 bg-muted/35 p-3">
              <span className="block text-xs text-muted-foreground">{isToday ? "今日" : "当天"}成交</span>
              <strong className="mt-1 block font-heading text-2xl font-bold tabular-nums text-foreground">
                {leadSummary.totals.deals.toLocaleString("zh-CN")}
              </strong>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {leadSummary.totals.dealRateFromWechat !== null
                  ? `微信成交率 ${leadSummary.totals.dealRateFromWechat}%`
                  : leadSummary.totals.dealRateFromInquiry !== null
                    ? `咨询成交率 ${leadSummary.totals.dealRateFromInquiry}%`
                    : "暂无成交"}
              </span>
            </div>

            <div className="rounded-xl border border-border/60 bg-muted/35 p-3">
              <span className="block text-xs text-muted-foreground">晚间填写进度</span>
              <strong className="mt-1 block font-heading text-2xl font-bold tabular-nums text-foreground">
                {leadSummary.filledCount}
                <small className="ml-1 text-sm font-normal text-muted-foreground">/ {members.length}</small>
              </strong>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {leadSummary.unfilledCount > 0 ? `还有 ${leadSummary.unfilledCount} 人未填` : "全员已确认"}
              </span>
            </div>
          </div>

          {/* 视角 1：谁填写的 */}
          {viewMode === "recorder" && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {[
                    { name: "全部", count: members.length },
                    { name: "已填写", count: leadSummary.filledCount },
                    { name: "未填写", count: members.length - leadSummary.filledCount },
                  ].map(({ name, count }) => (
                    <Button
                      key={name}
                      type="button"
                      size="xs"
                      variant={recorderFilter === name ? "secondary" : "ghost"}
                      onClick={() => setRecorderFilter(name)}
                      className="gap-1"
                    >
                      <span>{name}</span>
                      <span className="text-[11px] text-muted-foreground tabular-nums">{count}</span>
                    </Button>
                  ))}
                </div>
                <span className="text-[11px] text-muted-foreground">点击成员行可查看完整日报</span>
              </div>

              <div className="overflow-hidden rounded-xl border border-border/75">
                <div className="hidden border-b bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground md:grid md:grid-cols-[minmax(124px,1fr)_minmax(220px,2.2fr)_64px_64px_64px_124px_16px] md:gap-x-3">
                  <span>填写成员</span>
                  <span>填写明细（平台 / 咨询归属）</span>
                  <span className="text-right">咨询</span>
                  <span className="text-right">进微信</span>
                  <span className="text-right">成交</span>
                  <span className="pl-3">状态</span>
                  <span />
                </div>

                <div>
                  {filteredRecorderRows.length ? (
                    filteredRecorderRows.map((row) => {
                      const detailMember = dashboardMembers.find(
                        (m) => String(m.id) === String(row.member.id)
                      );
                      return (
                        <button
                          key={row.member.id}
                          type="button"
                          onClick={() => detailMember && openMember(detailMember)}
                          className="group grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto_16px] items-center gap-x-3 gap-y-2 border-b border-border/75 px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-muted/45 md:grid-cols-[minmax(124px,1fr)_minmax(220px,2.2fr)_64px_64px_64px_124px_16px]"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <AvatarComponent
                              member={row.member}
                              small
                              className={cn(row.status === "未填写" && "opacity-80")}
                            />
                            <strong className="truncate text-sm font-medium text-foreground">
                              {row.member.name}
                            </strong>
                          </div>

                          <div className="col-span-full row-start-2 space-y-1.5 pl-9 md:col-span-1 md:row-start-auto md:pl-0">
                            {row.hasRecords ? (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {row.funnel.inquiries.map((item) => (
                                  <Badge
                                    key={item.id}
                                    variant="outline"
                                    size="sm"
                                    className="tabular-nums font-normal"
                                  >
                                    {item.platform} 咨询 {Number(item.count || 0)}
                                  </Badge>
                                ))}
                                {row.funnel.conversions.map((item) => {
                                  const ownerName = getLeadMemberName(item.sourceMemberId, members);
                                  return (
                                    <Badge
                                      key={item.id}
                                      variant="secondary"
                                      size="sm"
                                      className="tabular-nums font-normal"
                                    >
                                      {item.platform}
                                      {ownerName ? `·来自${ownerName}` : "·未选来源"}{" "}
                                      微信{Number(item.wechatAdded || 0)}/成交{Number(item.deals || 0)}
                                    </Badge>
                                  );
                                })}
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground/80">
                                {row.status === "无咨询"
                                  ? "已确认当天无咨询与成交"
                                  : row.entry?.submissionStatus === "submitted"
                                    ? "已交日报，未填咨询与成交"
                                    : "尚未填写"}
                              </span>
                            )}

                            {/* 移动端汇总数字条 */}
                            {row.hasRecords && (
                              <div className="flex items-center gap-3 text-[11px] text-muted-foreground tabular-nums md:hidden">
                                <span>咨询 <strong className="text-foreground">{row.inquiries}</strong></span>
                                <span>进微信 <strong className="text-foreground">{row.wechatAdded}</strong></span>
                                <span>成交 <strong className="text-foreground">{row.deals}</strong></span>
                              </div>
                            )}
                          </div>

                          <span className="hidden text-right text-sm font-semibold tabular-nums text-foreground md:block">
                            {row.hasRecords ? row.inquiries : "—"}
                          </span>
                          <span className="hidden text-right text-sm font-semibold tabular-nums text-foreground md:block">
                            {row.hasRecords ? row.wechatAdded : "—"}
                          </span>
                          <span className="hidden text-right text-sm font-semibold tabular-nums text-foreground md:block">
                            {row.hasRecords ? row.deals : "—"}
                          </span>

                          <div className="flex items-center justify-end gap-2 whitespace-nowrap md:justify-start md:pl-3">
                            <StatusBadgeComponent status={row.status} />
                            {row.time !== "—" && (
                              <small className="text-xs text-muted-foreground tabular-nums">{row.time}</small>
                            )}
                          </div>

                          <ChevronRight
                            size={15}
                            className="text-muted-foreground/45 transition-all group-hover:translate-x-0.5 group-hover:text-foreground"
                          />
                        </button>
                      );
                    })
                  ) : (
                    <Empty className="py-8">
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <CheckCircle2 />
                        </EmptyMedia>
                        <EmptyTitle className="text-base">当前筛选下没有成员</EmptyTitle>
                      </EmptyHeader>
                    </Empty>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 视角 2：谁的咨询（业绩归属） */}
          {viewMode === "owner" && (
            <div className="overflow-hidden rounded-xl border border-border/75">
              {leadSummary.ownerRows.length > 0 ? (
                <>
                  <div className="hidden border-b bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground md:grid md:grid-cols-[minmax(130px,1fr)_minmax(200px,2fr)_72px_72px_72px_96px] md:gap-x-3">
                    <span>咨询来源成员</span>
                    <span>涉及平台与录入明细</span>
                    <span className="text-right">收到咨询</span>
                    <span className="text-right">进入微信</span>
                    <span className="text-right">成交单数</span>
                    <span className="text-right">转化参考</span>
                  </div>
                  <div>
                    {leadSummary.ownerRows.map((row) => (
                      <div
                        key={row.key}
                        className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-b border-border/75 px-4 py-3 last:border-b-0 md:grid-cols-[minmax(130px,1fr)_minmax(200px,2fr)_72px_72px_72px_96px]"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          {row.member ? (
                            <AvatarComponent member={row.member} small />
                          ) : (
                            <span className="grid size-7 shrink-0 place-items-center rounded-full border border-dashed text-xs text-warning-foreground">
                              ?
                            </span>
                          )}
                          <strong
                            className={cn(
                              "truncate text-sm font-medium",
                              row.isUnassigned ? "text-warning-foreground" : "text-foreground"
                            )}
                          >
                            {row.name}
                          </strong>
                        </div>

                        <div className="col-span-full row-start-2 flex flex-wrap items-center gap-1.5 pl-9 md:col-span-1 md:row-start-auto md:pl-0">
                          {row.platforms.map((platformName) => (
                            <Badge key={platformName} variant="outline" size="sm" className="font-normal">
                              {platformName}
                            </Badge>
                          ))}
                          {row.details.map((d, idx) => (
                            <span key={`${d.platform}-${idx}`} className="text-xs text-muted-foreground tabular-nums">
                              {d.recorderName}记({d.platform} 微信{d.wechatAdded}/成交{d.deals})
                            </span>
                          ))}
                        </div>

                        <span className="hidden text-right text-sm font-semibold tabular-nums text-foreground md:block">
                          {row.inquiries}
                        </span>
                        <span className="hidden text-right text-sm font-semibold tabular-nums text-foreground md:block">
                          {row.wechatAdded}
                        </span>
                        <span className="hidden text-right text-sm font-semibold tabular-nums text-foreground md:block">
                          {row.deals}
                        </span>
                        <span className="text-right text-xs tabular-nums text-muted-foreground">
                          <span className="md:hidden font-semibold text-foreground mr-2">
                            {row.inquiries}→{row.wechatAdded}→{row.deals}
                          </span>
                          {row.dealRate !== null ? `成交 ${row.dealRate}%` : row.wechatRate !== null ? `进微 ${row.wechatRate}%` : "—"}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <Empty className="py-10">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <MessageSquare />
                    </EmptyMedia>
                    <EmptyTitle className="text-base">{isToday ? "今日" : "当天"}暂无咨询归属数据</EmptyTitle>
                    <EmptyDescription>
                      成员在「填写进度」提交咨询或选择「是谁的咨询进来的」后，这里会自动按咨询来源成员汇总业绩。
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )}
            </div>
          )}

          {/* 视角 3：来源平台 */}
          {viewMode === "platform" && (
            <div>
              {leadSummary.byPlatform.length > 0 ? (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {leadSummary.byPlatform.map((item) => (
                    <div
                      key={item.platform}
                      className="space-y-2.5 rounded-xl border border-border/75 bg-card p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <strong className="truncate text-sm font-semibold text-foreground">
                          {item.platform}
                        </strong>
                        {item.dealRate !== null && (
                          <Badge variant="secondary" size="sm" className="tabular-nums">
                            成交率 {item.dealRate}%
                          </Badge>
                        )}
                      </div>

                      <div className="grid grid-cols-3 gap-2 rounded-lg border bg-muted/35 p-2 text-center">
                        <div>
                          <span className="block text-[11px] text-muted-foreground">咨询</span>
                          <strong className="font-heading text-base font-bold tabular-nums text-foreground">
                            {item.inquiries}
                          </strong>
                        </div>
                        <div className="border-l">
                          <span className="block text-[11px] text-muted-foreground">进微信</span>
                          <strong className="font-heading text-base font-bold tabular-nums text-foreground">
                            {item.wechatAdded}
                          </strong>
                        </div>
                        <div className="border-l">
                          <span className="block text-[11px] text-muted-foreground">成交</span>
                          <strong className="font-heading text-base font-bold tabular-nums text-foreground">
                            {item.deals}
                          </strong>
                        </div>
                      </div>

                      <div className="space-y-1 text-[11px] text-muted-foreground">
                        {item.inquiryContributors.length > 0 && (
                          <p className="m-0 truncate">
                            咨询：{item.inquiryContributors.map((c) => `${c.memberName} ${c.count}`).join(" · ")}
                          </p>
                        )}
                        {item.conversionContributors.length > 0 && (
                          <p className="m-0 truncate">
                            转化：
                            {item.conversionContributors
                              .map((c) => `${c.sourceName}(${c.recorderName}记) 微信${c.wechatAdded}/成交${c.deals}`)
                              .join(" · ")}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty className="rounded-xl border border-dashed py-10">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <MessageSquare />
                    </EmptyMedia>
                    <EmptyTitle className="text-base">{isToday ? "今日" : "当天"}暂无平台咨询数据</EmptyTitle>
                    <EmptyDescription>
                      成员提交咨询与成交记录后，这里会按小红书、抖音、闲鱼、淘宝等来源平台汇总漏斗表现。
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )}
            </div>
          )}
        </FramePanel>
      </Frame>

      {trendOpen && (
        <LeadTrendModal
          entries={allEntries}
          members={members}
          selectedDate={selectedDate}
          getRecentDateKeys={getRecentDateKeys}
          formatShortDate={formatShortDate}
          onClose={() => setTrendOpen(false)}
        />
      )}
    </>
  );
}
