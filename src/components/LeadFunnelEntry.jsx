import React, { useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  MessageSquare,
  Plus,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@/components/ui/frame";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  LEAD_SOURCE_PLATFORMS,
  calcRate,
  createEmptyLeadFunnel,
  hasLeadFunnelContent,
  summarizeLeadFunnel,
} from "../lead-funnel";

export function LeadFunnelEntry({
  value,
  onChange,
  members,
  currentMember,
  isToday = true,
  onCleared,
}) {
  const [confirmClear, setConfirmClear] = useState(false);
  const funnel = value || createEmptyLeadFunnel();
  const totals = summarizeLeadFunnel(funnel);
  const hasContent = hasLeadFunnelContent(funnel);

  const patchFunnel = (updater) => {
    onChange((current) => {
      const base = current || createEmptyLeadFunnel();
      return typeof updater === "function" ? updater(base) : { ...base, ...updater };
    });
  };

  const toggleNoLeads = () => {
    if (funnel.noLeads) {
      patchFunnel({ noLeads: false });
      return;
    }
    patchFunnel({
      noLeads: true,
      inquiries: [],
      conversions: [],
    });
  };

  const addInquiryPlatform = (platformName) => {
    patchFunnel((current) => {
      if (
        platformName !== "其他" &&
        current.inquiries.some((item) => item.platform === platformName)
      ) {
        return current;
      }
      return {
        ...current,
        noLeads: false,
        inquiries: [
          ...current.inquiries,
          {
            id: `inq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            platform: platformName,
            count: "",
            note: "",
          },
        ],
      };
    });
  };

  const updateInquiry = (id, field, nextValue) => {
    patchFunnel((current) => ({
      ...current,
      noLeads: false,
      inquiries: current.inquiries.map((item) =>
        item.id === id ? { ...item, [field]: nextValue } : item
      ),
    }));
  };

  const removeInquiry = (id) => {
    patchFunnel((current) => ({
      ...current,
      inquiries: current.inquiries.filter((item) => item.id !== id),
    }));
  };

  const addConversionRow = (platformName = LEAD_SOURCE_PLATFORMS[0], sourceMemberId = "") => {
    patchFunnel((current) => ({
      ...current,
      noLeads: false,
      conversions: [
        ...current.conversions,
        {
          id: `conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          platform: platformName,
          sourceMemberId: sourceMemberId ? String(sourceMemberId) : "",
          wechatAdded: "",
          deals: "",
          note: "",
        },
      ],
    }));
  };

  const updateConversion = (id, field, nextValue) => {
    patchFunnel((current) => ({
      ...current,
      noLeads: false,
      conversions: current.conversions.map((item) =>
        item.id === id ? { ...item, [field]: nextValue } : item
      ),
    }));
  };

  const removeConversion = (id) => {
    patchFunnel((current) => ({
      ...current,
      conversions: current.conversions.filter((item) => item.id !== id),
    }));
  };

  const handleClear = () => {
    onChange(createEmptyLeadFunnel());
    setConfirmClear(false);
    onCleared?.();
  };

  const missingOwnerCount = funnel.conversions.filter(
    (item) =>
      (Number(item.wechatAdded || 0) > 0 || Number(item.deals || 0) > 0) &&
      !item.sourceMemberId
  ).length;
  const wechatRate = calcRate(totals.wechatAdded, totals.inquiries);

  return (
    <Frame>
      <FrameHeader className="flex flex-col gap-2.5 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <FrameTitle>{isToday ? "今日" : "当天"}咨询与成交</FrameTitle>
          <FrameDescription>
            左侧记录各平台收到的咨询，右侧记录进入微信与成交并选择「是谁的咨询」
          </FrameDescription>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            type="button"
            size="xs"
            variant={funnel.noLeads ? "secondary" : "outline"}
            onClick={toggleNoLeads}
            className={cn(funnel.noLeads && "border-success/40 bg-success/10 text-success-foreground")}
          >
            {funnel.noLeads ? <Check size={12} /> : <CheckCircle2 size={12} />}
            {isToday ? "今日" : "当天"}无咨询
          </Button>
          {confirmClear ? (
            <>
              <Button type="button" size="xs" variant="destructive" onClick={handleClear}>
                确认清空
              </Button>
              <Button type="button" size="xs" variant="outline" onClick={() => setConfirmClear(false)}>
                取消
              </Button>
            </>
          ) : (
            <Button
              type="button"
              size="xs"
              variant="ghost"
              className="text-muted-foreground"
              disabled={!hasContent}
              onClick={() => setConfirmClear(true)}
            >
              <Trash2 /> 清空
            </Button>
          )}
        </div>
      </FrameHeader>

      <FramePanel className="space-y-4">
        {funnel.noLeads ? (
          <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-success/30 bg-success/6 px-4 py-3.5 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2.5 text-sm text-foreground">
              <CheckCircle2 size={16} className="shrink-0 text-success" />
              <span>已标记{isToday ? "今日" : "当天"}无咨询与成交，提交后看板将显示为「无咨询」而非未填写。</span>
            </div>
            <Button type="button" size="xs" variant="outline" onClick={() => patchFunnel({ noLeads: false })}>
              改回填写
            </Button>
          </div>
        ) : (
          <>
            <div className="grid items-stretch gap-4 lg:grid-cols-2">
              {/* 左栏 01：收到咨询（按来源平台） */}
              <section className="flex flex-col space-y-3 rounded-xl border border-border/75 bg-muted/15 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Badge variant="secondary" size="sm" className="shrink-0 font-mono">01</Badge>
                    <strong className="truncate text-sm font-semibold text-foreground">
                      收到咨询（按来源平台）
                    </strong>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    小计 <strong className="text-foreground">{totals.inquiries}</strong> 人
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {LEAD_SOURCE_PLATFORMS.map((platformName) => {
                    const alreadyAdded =
                      platformName !== "其他" &&
                      funnel.inquiries.some((item) => item.platform === platformName);
                    return (
                      <Button
                        key={platformName}
                        type="button"
                        size="xs"
                        variant={alreadyAdded ? "secondary" : "outline"}
                        disabled={alreadyAdded}
                        onClick={() => addInquiryPlatform(platformName)}
                      >
                        {alreadyAdded ? <Check size={12} /> : <Plus size={12} />}
                        {platformName}
                      </Button>
                    );
                  })}
                </div>

                {funnel.inquiries.length > 0 ? (
                  <div className="grid gap-2.5">
                    {funnel.inquiries.map((record) => (
                      <Card key={record.id} className="space-y-2.5 p-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="relative min-w-[116px] flex-1 sm:flex-initial">
                            <select
                              className="coss-select h-8 py-1 text-sm font-medium"
                              aria-label="咨询来源平台"
                              value={record.platform}
                              onChange={(event) => updateInquiry(record.id, "platform", event.target.value)}
                            >
                              {LEAD_SOURCE_PLATFORMS.map((platformName) => (
                                <option key={platformName} value={platformName}>
                                  {platformName}
                                </option>
                              ))}
                            </select>
                            <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground" />
                          </div>

                          <div className="relative flex w-28 shrink-0 items-center">
                            <Input
                              type="number"
                              min="0"
                              value={record.count}
                              onChange={(event) => updateInquiry(record.id, "count", event.target.value)}
                              aria-label={`${record.platform} 咨询人数`}
                              placeholder="0"
                              className="h-8 pr-7 tabular-nums"
                            />
                            <span className="pointer-events-none absolute right-2.5 text-xs text-muted-foreground">
                              人
                            </span>
                          </div>

                          <div className="ml-auto flex items-center gap-1">
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              onClick={() => addConversionRow(record.platform, currentMember?.id)}
                              title="带入右侧记录进微信/成交"
                            >
                              <ArrowRight size={12} /> 记转化
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              onClick={() => removeInquiry(record.id)}
                              aria-label={`移除 ${record.platform} 咨询`}
                            >
                              <X />
                            </Button>
                          </div>
                        </div>

                        <Input
                          value={record.note}
                          onChange={(event) => updateInquiry(record.id, "note", event.target.value)}
                          placeholder="备注（选填，如爆款笔记/直播场次）"
                          aria-label={`${record.platform} 咨询备注`}
                          className="h-8 text-xs"
                        />
                      </Card>
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-1 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed bg-background/60 px-4 py-7 text-center text-xs text-muted-foreground">
                    <MessageSquare size={15} className="opacity-55" />
                    <span>点击上方平台标签，记录你今天收到的咨询人数</span>
                    <span className="text-[11px] opacity-75">若只负责微信承接与成交，可直接填写右侧</span>
                  </div>
                )}
              </section>

              {/* 右栏 02：进入微信 & 成交（选择是谁的咨询） */}
              <section className="flex flex-col space-y-3 rounded-xl border border-border/75 bg-muted/15 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Badge variant="secondary" size="sm" className="shrink-0 font-mono">02</Badge>
                    <strong className="truncate text-sm font-semibold text-foreground">
                      进入微信 &amp; {isToday ? "今日" : "当天"}成交
                    </strong>
                  </div>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    className="shrink-0"
                    onClick={() => addConversionRow(funnel.inquiries[0]?.platform || LEAD_SOURCE_PLATFORMS[0], "")}
                  >
                    <Plus size={12} /> 添加记录
                  </Button>
                </div>

                {funnel.conversions.length > 0 ? (
                  <div className="grid gap-2.5">
                    {funnel.conversions.map((record) => {
                      const needsOwner =
                        (Number(record.wechatAdded || 0) > 0 || Number(record.deals || 0) > 0) &&
                        !record.sourceMemberId;
                      return (
                        <Card key={record.id} className="overflow-hidden">
                          <div className="flex flex-wrap items-center gap-2 border-b bg-muted/35 px-3 py-2">
                            <div className="relative w-[116px] shrink-0">
                              <select
                                className="coss-select h-8 py-1 text-xs font-medium"
                                aria-label="进微信与成交来源平台"
                                value={record.platform}
                                onChange={(event) => updateConversion(record.id, "platform", event.target.value)}
                              >
                                {LEAD_SOURCE_PLATFORMS.map((platformName) => (
                                  <option key={platformName} value={platformName}>
                                    {platformName}
                                  </option>
                                ))}
                              </select>
                              <ChevronDown size={13} className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground" />
                            </div>

                            <div className="relative min-w-[140px] flex-1">
                              <select
                                className={cn(
                                  "coss-select h-8 py-1 text-xs font-medium",
                                  needsOwner && "border-warning text-warning-foreground"
                                )}
                                aria-label="是谁的咨询进来的"
                                value={record.sourceMemberId || ""}
                                onChange={(event) => updateConversion(record.id, "sourceMemberId", event.target.value)}
                              >
                                <option value="">选择是谁的咨询…</option>
                                {members.map((member) => (
                                  <option key={member.id} value={String(member.id)}>
                                    来自 {member.name}{String(member.id) === String(currentMember?.id) ? "（本人）" : ""}
                                  </option>
                                ))}
                              </select>
                              <ChevronDown size={13} className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground" />
                            </div>

                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              className="shrink-0"
                              onClick={() => removeConversion(record.id)}
                              aria-label="移除这条进微信/成交记录"
                            >
                              <X />
                            </Button>
                          </div>

                          <div className="space-y-2.5 p-3">
                            {needsOwner && (
                              <div className="flex items-center gap-1.5 text-[11px] font-medium text-warning-foreground">
                                <AlertCircle size={12} /> 请在上方选择这条进微信/成交是「谁的咨询」
                              </div>
                            )}

                            <div className="grid grid-cols-2 gap-2.5">
                              <label className="grid gap-1">
                                <span className="text-xs text-muted-foreground">进入微信</span>
                                <div className="relative flex items-center">
                                  <Input
                                    type="number"
                                    min="0"
                                    value={record.wechatAdded}
                                    onChange={(event) => updateConversion(record.id, "wechatAdded", event.target.value)}
                                    aria-label={`${record.platform} 进入微信人数`}
                                    placeholder="0"
                                    className="h-8 pr-7 tabular-nums"
                                  />
                                  <span className="pointer-events-none absolute right-2.5 text-xs text-muted-foreground">
                                    人
                                  </span>
                                </div>
                              </label>

                              <label className="grid gap-1">
                                <span className="text-xs text-muted-foreground">{isToday ? "今日" : "当天"}成交</span>
                                <div className="relative flex items-center">
                                  <Input
                                    type="number"
                                    min="0"
                                    value={record.deals}
                                    onChange={(event) => updateConversion(record.id, "deals", event.target.value)}
                                    aria-label={`${record.platform} 成交单数`}
                                    placeholder="0"
                                    className="h-8 pr-7 tabular-nums"
                                  />
                                  <span className="pointer-events-none absolute right-2.5 text-xs text-muted-foreground">
                                    单
                                  </span>
                                </div>
                              </label>
                            </div>

                            <Input
                              value={record.note}
                              onChange={(event) => updateConversion(record.id, "note", event.target.value)}
                              placeholder="备注（选填，如客单价或老客转化说明）"
                              aria-label={`${record.platform} 转化备注`}
                              className="h-8 text-xs"
                            />
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed bg-background/60 px-4 py-7 text-center text-xs text-muted-foreground">
                    <UserCheck size={15} className="opacity-55" />
                    <span>按「来源平台 + 是谁的咨询」记录进入微信和成交单数</span>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => addConversionRow(funnel.inquiries[0]?.platform || LEAD_SOURCE_PLATFORMS[0], "")}
                    >
                      <Plus size={12} /> 添加第一条进微信 / 成交
                    </Button>
                  </div>
                )}
              </section>
            </div>

            {(funnel.inquiries.length > 0 || funnel.conversions.length > 0) && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground">
                <span className="tabular-nums">
                  合计：收到咨询 <strong className="text-foreground">{totals.inquiries}</strong> 人 →
                  进入微信 <strong className="text-foreground">{totals.wechatAdded}</strong> 人
                  {wechatRate !== null ? ` (${wechatRate}%)` : ""} →
                  成交 <strong className="text-foreground">{totals.deals}</strong> 单
                </span>
                {missingOwnerCount > 0 && (
                  <span className="inline-flex items-center gap-1 font-medium text-warning-foreground">
                    <AlertCircle size={12} /> 还有 {missingOwnerCount} 条未选「是谁的咨询」
                  </span>
                )}
              </div>
            )}
          </>
        )}
      </FramePanel>
    </Frame>
  );
}
