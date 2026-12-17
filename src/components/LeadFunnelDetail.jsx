import React from "react";
import { Badge } from "@/components/ui/badge";
import {
  getLeadMemberName,
  normalizeLeadFunnel,
  summarizeLeadFunnel,
} from "../lead-funnel";

export function LeadFunnelDetail({
  entry,
  members,
  compact = false,
  blankText = "这条记录没有填写咨询与成交数据。",
}) {
  const funnel = normalizeLeadFunnel(entry);
  const totals = summarizeLeadFunnel(funnel);
  const hasRecords = funnel.inquiries.length > 0 || funnel.conversions.length > 0;

  if (!entry) {
    return <p className="m-0 text-sm text-muted-foreground">{blankText}</p>;
  }

  if (funnel.noLeads && !hasRecords) {
    return (
      <p className="m-0 text-sm text-muted-foreground">
        已确认当天无咨询与成交。
      </p>
    );
  }

  if (!hasRecords) {
    return <p className="m-0 text-sm text-muted-foreground">{blankText}</p>;
  }

  return (
    <div className="grid gap-2">
      {funnel.inquiries.map((record) => (
        <article
          key={record.id}
          className={
            compact
              ? "rounded-xl border bg-muted/20 p-3"
              : "flex flex-col justify-between gap-1.5 rounded-xl border bg-muted/25 px-3.5 py-2.5 sm:flex-row sm:items-center"
          }
        >
          <div className="flex items-center gap-2">
            <Badge variant="outline" size="sm">收到咨询</Badge>
            <strong className="text-sm font-medium text-foreground">{record.platform}</strong>
            {record.note && !compact && (
              <small className="text-xs text-muted-foreground">{record.note}</small>
            )}
          </div>
          <p className="m-0 text-xs tabular-nums text-muted-foreground sm:text-right">
            咨询 <strong className="text-foreground">{Number(record.count || 0)}</strong> 人
          </p>
          {record.note && compact && (
            <p className="m-0 mt-1 text-xs text-muted-foreground">{record.note}</p>
          )}
        </article>
      ))}

      {funnel.conversions.map((record) => {
        const ownerName = getLeadMemberName(record.sourceMemberId, members);
        return (
          <article
            key={record.id}
            className={
              compact
                ? "rounded-xl border bg-muted/20 p-3"
                : "flex flex-col justify-between gap-1.5 rounded-xl border bg-muted/25 px-3.5 py-2.5 sm:flex-row sm:items-center"
            }
          >
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" size="sm">进微信/成交</Badge>
              <strong className="text-sm font-medium text-foreground">{record.platform}</strong>
              <span className="text-xs text-muted-foreground">
                {ownerName ? `来自 ${ownerName} 的咨询` : "未选咨询来源"}
              </span>
            </div>
            <p className="m-0 text-xs tabular-nums text-muted-foreground sm:text-right">
              进微信 <strong className="text-foreground">{Number(record.wechatAdded || 0)}</strong> 人 ·
              成交 <strong className="text-foreground">{Number(record.deals || 0)}</strong> 单
            </p>
            {record.note && (
              <p className="m-0 mt-1 text-xs text-muted-foreground">{record.note}</p>
            )}
          </article>
        );
      })}

      <p className="m-0 text-xs tabular-nums text-muted-foreground">
        合计：咨询 {totals.inquiries} 人 · 进微信 {totals.wechatAdded} 人 · 成交 {totals.deals} 单
      </p>
    </div>
  );
}
