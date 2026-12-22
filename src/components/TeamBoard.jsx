import { buildLeadTrendData } from "../lead-funnel";
import AccountQuickEdit from "./AccountQuickEdit";
import ProgressCity from "./ProgressCity";
import {Channels, Metrics, EmptyFeed} from "./BoardOverview";
import React, { useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Calendar,
  ExternalLink,
  Flame,
  Layers,
  Link2,
  PenLine,
  Plus,
  Radar,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { isSupabaseConfigured } from "../supabase";
import { enqueueOperation } from "../syncQueue";
import {
  TEAM_BOARD_AREAS,
  formatCompactNumber,
  formatDateTimeShort,
  getAreaMeta,
  normalizeSocialAccount,
} from "../team-board";
import TeamKnowledgePanel from "./TeamKnowledgePanel";
import TrafficAnalyticsPanel from "./TrafficAnalyticsPanel";

const normalizeLink = (raw) => {
  const value = String(raw || "").trim();
  if (!value) return "";
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
};

export default function TeamBoard({
  items,
  setItems,
  knowledgeReady,
  knowledgeDocs,
  setKnowledgeDocs,
  socialAccounts,
  setSocialAccounts,
  entries,
  members,
  currentMember,
  onNavigate,
}) {
  const [editArea, setEditArea] = useState(null);
  const [activeTab, setActiveTab] = useState("dynamics");
  const [selectedAreaId, setSelectedAreaId] = useState("all");
  const [feedQuery, setFeedQuery] = useState("");
  const [feedMemberFilter, setFeedMemberFilter] = useState("全部成员");
  const [createItemOpen, setCreateItemOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [selectedItemId, setSelectedItemId] = useState(null);
  const [selectedFeedRecord, setSelectedFeedRecord] = useState(null);
  const [quickLogContent, setQuickLogContent] = useState("");
  const [quickLogLink, setQuickLogLink] = useState("");
  const [formError, setFormError] = useState("");

  const emptyItemForm = {
    areaId: TEAM_BOARD_AREAS[0].id,
    title: "",
    owner: currentMember?.name || members[0]?.name || "",
    focus: "",
    keywords: "",
    referenceUrl: "",
  };
  const [itemForm, setItemForm] = useState(emptyItemForm);

  const activeItems = useMemo(
    () =>
      items
        .filter((item) => !item.deletedAt)
        .map((item) => ({
          ...item,
          areaId: TEAM_BOARD_AREAS.some((area) => area.id === item.areaId)
            ? item.areaId
            : "ops-system",
        })),
    [items],
  );

  // 只展示当前流量事项的日报更新和看板补录；已封存事项的旧日报保留在历史记录中。
  const allDynamics = useMemo(() => {
    const records = [];

    // 1. 日报关联产生的动态（一次填写，自动同步）
    entries
      .filter((entry) => entry && entry.submissionStatus !== "draft")
      .forEach((entry) => {
        const member = members.find((m) => String(m.id) === String(entry.memberId));
        const memberName = entry.memberName || member?.name || "团队成员";
        const memberColor = member?.color || "#6366f1";
        const updates = Array.isArray(entry.projectUpdates) && entry.projectUpdates.length
          ? entry.projectUpdates
          : (entry.workItems || []).filter((w) => w.type === "longTerm" && w.longTermItemId);

        updates.forEach((update, idx) => {
          const text = String(update?.content || "").trim();
          if (!text) return;
          const matchedItem = activeItems.find(
            (item) => String(item.id) === String(update.longTermItemId),
          );
          if (!matchedItem) return;
          const area = getAreaMeta(matchedItem.areaId);
          records.push({
            id: `daily-${entry.memberId}-${entry.date}-${update.id || idx}`,
            source: "daily",
            date: entry.date,
            timestamp: entry.updatedAt || `${entry.date}T18:00:00.000Z`,
            memberName,
            memberColor,
            areaId: area.id,
            areaName: area.name,
            itemId: matchedItem.id,
            itemTitle: matchedItem.title,
            summary: text.split("\n")[0].slice(0, 72),
            content: text,
            linkUrl: update.linkUrl || "",
          });
        });
      });

    // 2. 看板内直接补充的动态记录
    activeItems.forEach((item) => {
      const area = getAreaMeta(item.areaId);
      const logs = Array.isArray(item.activityLogs) ? item.activityLogs : [];
      logs.forEach((log) => {
        const member = members.find((m) => m.name === log.memberName || String(m.id) === String(log.memberId));
        records.push({
          id: log.id || `board-${item.id}-${log.createdAt}`,
          source: "board",
          date: log.date || String(log.createdAt || "").slice(0, 10),
          timestamp: log.createdAt || item.updatedAt,
          memberName: log.memberName || member?.name || "团队成员",
          memberColor: member?.color || "#6366f1",
          areaId: area.id,
          areaName: area.name,
          itemId: item.id,
          itemTitle: item.title,
          summary: String(log.content || "").split("\n")[0].slice(0, 72),
          content: String(log.content || ""),
          linkUrl: log.linkUrl || "",
        });
      });
    });

    return records.sort(
      (a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime(),
    );
  }, [entries, activeItems, members]);

  const filteredItems = useMemo(
    () =>
      selectedAreaId === "all"
        ? activeItems
        : activeItems.filter((item) => item.areaId === selectedAreaId),
    [activeItems, selectedAreaId],
  );

  const filteredDynamics = useMemo(() => {
    const q = feedQuery.trim().toLowerCase();
    return allDynamics.filter((rec) => {
      const matchArea = ["all","history"].includes(selectedAreaId) || rec.areaId === selectedAreaId;
      const matchMember = feedMemberFilter === "全部成员" || rec.memberName === feedMemberFilter;
      const matchQuery =
        !q ||
        rec.itemTitle.toLowerCase().includes(q) ||
        rec.areaName.toLowerCase().includes(q) ||
        rec.content.toLowerCase().includes(q) ||
        rec.memberName.toLowerCase().includes(q);
      return matchArea && matchMember && matchQuery;
    });
  }, [allDynamics, selectedAreaId, feedMemberFilter, feedQuery]);

  // Hero 顶部核心统计
  const heroStats = useMemo(() => {
    const submitted = entries.filter(entry => entry && entry.submissionStatus !== "draft" && entry.date);
    const dateKeys = [...new Set(submitted.map(entry => entry.date))].sort();
    const deals = dateKeys.length ? buildLeadTrendData({ entries: submitted, members, dateKeys }).totals.deals : 0;
    const accounts = socialAccounts.map((acc) => normalizeSocialAccount(acc));
    const activeAccounts = accounts.filter((acc) => acc.status === "运营中");
    const totalFollowers = accounts.reduce((sum, acc) => sum + Number(acc.currentFollowers || 0), 0);
    const platforms = new Set(accounts.map((acc) => acc.platform)).size;

    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const recentDynamicsCount = allDynamics.filter(
      (d) => new Date(d.timestamp || 0).getTime() >= sevenDaysAgo,
    ).length;

    const activeDocs = knowledgeDocs.filter((d) => !d.deletedAt);
    const totalVersions = activeDocs.reduce(
      (sum, doc) => sum + (Array.isArray(doc.versions) ? doc.versions.length : 1),
      0,
    );

    return {
      deals,
      activeAccountCount: activeAccounts.length,
      totalAccountCount: accounts.length,
      platformCount: platforms,
      totalFollowers,
      totalDynamics: allDynamics.length,
      recentDynamicsCount,
      docCount: activeDocs.length,
      totalVersions,
    };
  }, [socialAccounts, allDynamics, knowledgeDocs, entries, members]);

  const selectedItem = useMemo(
    () => activeItems.find((item) => item.id === selectedItemId) || null,
    [activeItems, selectedItemId],
  );

  const selectedItemHistory = useMemo(
    () =>
      selectedItem
        ? allDynamics.filter((rec) => String(rec.itemId) === String(selectedItem.id))
        : [],
    [allDynamics, selectedItem],
  );

  const openCreateItem = (presetAreaId) => {
    setEditingItem(null);
    setItemForm({
      ...emptyItemForm,
      areaId:
        presetAreaId && presetAreaId !== "all"
          ? presetAreaId
          : selectedAreaId !== "all"
          ? selectedAreaId
          : TEAM_BOARD_AREAS[0].id,
    });
    setFormError("");
    setCreateItemOpen(true);
  };

  const openEditItem = (item) => {
    setEditingItem(item);
    setItemForm({
      areaId: item.areaId || TEAM_BOARD_AREAS[0].id,
      title: item.title || "",
      owner: item.owner || currentMember.name,
      focus: item.currentFocus || item.focus || "",
      keywords: item.keywords || "",
      referenceUrl: item.referenceUrl || "",
    });
    setFormError("");
    setCreateItemOpen(true);
  };

  const persistItem = async (nextItem, expectedRevision = 0) => {
    setItems((current) => {
      const exists = current.some((record) => record.id === nextItem.id);
      if (exists) {
        return current.map((record) => (record.id === nextItem.id ? nextItem : record));
      }
      return [nextItem, ...current];
    });
    if (isSupabaseConfigured) {
      await enqueueOperation("save_long_term_item", nextItem, {
        expectedRevision: Number(expectedRevision || 0),
        actorMemberId: currentMember.id,
        dedupeKey: `long-term:${nextItem.id}`,
      });
    }
  };

  const handleSaveItem = async (event) => {
    event.preventDefault();
    const title = itemForm.title.trim();
    if (!title) {
      setFormError("请填写具体流量事项或卡位方向名称。");
      return;
    }
    const now = new Date().toISOString();
    const payload = editingItem
      ? {
          ...editingItem,
          areaId: itemForm.areaId,
          title,
          owner: itemForm.owner,
          currentFocus: itemForm.focus.trim(),
          keywords: itemForm.keywords.trim(),
          referenceUrl: normalizeLink(itemForm.referenceUrl),
          updatedAt: now,
        }
      : {
          id: `long-term-${Date.now()}`,
          areaId: itemForm.areaId,
          title,
          owner: itemForm.owner,
          currentFocus: itemForm.focus.trim(),
          keywords: itemForm.keywords.trim(),
          referenceUrl: normalizeLink(itemForm.referenceUrl),
          activityLogs: [],
          createdBy: currentMember.id,
          createdAt: now,
          updatedAt: now,
          revision: 0,
        };

    await persistItem(payload, editingItem?.revision || 0);
    setCreateItemOpen(false);
    setEditingItem(null);
  };

  const handleDeleteItem = async (item) => {
    if (!window.confirm(`确定要将事项「${item.title}」移入回收站吗？`)) return;
    setItems((current) => current.filter((record) => record.id !== item.id));
    if (selectedItemId === item.id) setSelectedItemId(null);
    if (isSupabaseConfigured) {
      await enqueueOperation(
        "set_entity_deleted",
        {
          entityType: "long_term_item",
          entityKey: item.id,
          actorMemberId: currentMember.id,
          expectedRevision: Number(item.revision || 0),
        },
        { dedupeKey: `delete:long_term_item:${item.id}` },
      );
    }
  };

  const handleAddQuickLog = async (event) => {
    event.preventDefault();
    if (!selectedItem) return;
    const text = quickLogContent.trim();
    if (!text) return;
    const now = new Date().toISOString();
    const dateKey = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}-${String(new Date().getDate()).padStart(2, "0")}`;
    const newLog = {
      id: `log-${Date.now()}`,
      date: dateKey,
      memberId: String(currentMember.id),
      memberName: currentMember.name,
      content: text,
      linkUrl: normalizeLink(quickLogLink),
      createdAt: now,
    };
    const updated = {
      ...selectedItem,
      activityLogs: [newLog, ...(Array.isArray(selectedItem.activityLogs) ? selectedItem.activityLogs : [])],
      updatedAt: now,
    };
    await persistItem(updated, selectedItem.revision || 0);
    setQuickLogContent("");
    setQuickLogLink("");
  };

  return (
    <div className="bo mx-auto max-w-[1380px] space-y-5 px-4 py-6 pb-24 sm:px-7 lg:pb-14">
      <div className="bo-head">
        <h1>流量运营</h1>
        <div>
          {!currentMember.isObserver && <button onClick={()=>onNavigate("entry")}><PenLine size={15}/>写日报</button>}
          <button onClick={()=>openCreateItem(activeTab==="dynamics" && selectedAreaId!=="history"?selectedAreaId:TEAM_BOARD_AREAS[0].id)}><Plus size={16}/>新建流量事项</button>
        </div>
      </div>
      <nav className="bo-tabs">
        {[[Layers,"平台动态","dynamics"],[BarChart3,"流量数据","traffic"],[BookOpen,"知识库","knowledge"]].map(([Icon,title,id])=>
          <button key={id} aria-pressed={activeTab===id} onClick={()=>setActiveTab(id)}><Icon size={16}/>{title}</button>
        )}
        <button onClick={()=>onNavigate("socialAccounts")}>账号管理 <ArrowUpRight size={14}/></button>
      </nav>
      {activeTab==="dynamics" && <>
        {editArea && <AccountQuickEdit areaId={editArea} accounts={socialAccounts}
          setAccounts={setSocialAccounts} members={members} currentMember={currentMember}
          close={()=>setEditArea(null)} manage={()=>onNavigate("socialAccounts")} />}
        <ProgressCity editAccounts={setEditArea} stats={heroStats} showTraffic={()=>setActiveTab("traffic")} items={activeItems} records={allDynamics} area={selectedAreaId}
          choose={setSelectedAreaId} create={openCreateItem} view={setSelectedFeedRecord} open={setSelectedItemId}/>
        <Metrics rows={[
          ["运营账号",heroStats.activeAccountCount,heroStats.platformCount+" 个平台",()=>onNavigate("socialAccounts")],
          ["全平台粉丝",formatCompactNumber(heroStats.totalFollowers),"查看趋势",()=>setActiveTab("traffic")],
          ["近 7 天动态",heroStats.recentDynamicsCount,"累计 "+heroStats.totalDynamics+" 条",()=>{setSelectedAreaId("all");requestAnimationFrame(()=>document.getElementById("bo-feed").scrollIntoView({block:"center"}))}],
          ["知识文档",heroStats.docCount,heroStats.totalVersions+" 个版本",()=>setActiveTab("knowledge")]
        ]}/>
        {selectedAreaId==="all" ? <div className="bo-grid">
          <Channels items={activeItems} accounts={socialAccounts} records={allDynamics} choose={id=>{setSelectedAreaId(id);document.querySelector(".city")?.scrollIntoView({block:"center",behavior:"smooth"})}} create={openCreateItem}/>
          <section className="bo-panel" id="bo-feed">
            <header><h2>最新动态</h2><button className="text-xs text-muted-foreground" onClick={()=>setSelectedAreaId("history")}>查看全部 ↗</button></header>
            {allDynamics.length ? allDynamics.slice(0,5).map(r=><button className="bo-feed" key={r.id} onClick={()=>setSelectedFeedRecord(r)}>
              <small>{r.memberName}　·　{r.areaName}　·　{r.date}</small><b>{r.itemTitle}</b><div className="line-clamp-2">{r.summary}</div>
            </button>):<EmptyFeed write={!currentMember.isObserver?()=>onNavigate("entry"):null}/>}
          </section>
        </div> : <div className="space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{selectedAreaId==="history"?"全部动态":getAreaMeta(selectedAreaId).name+" · "+filteredItems.length+" 项"}</h2>
            {selectedAreaId!=="all" && <Button size="sm" variant="outline" onClick={()=>setSelectedAreaId("all")}>全部平台</Button>}
          </div>
          {/* 平台卡位事项卡片（无进度条，以动态与成果驱动） */}
          {selectedAreaId==="history"?null:filteredItems.length > 0 ? (
            <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
              {filteredItems.map((item) => {
                const area = getAreaMeta(item.areaId);
                const itemDynamics = allDynamics.filter((rec) => String(rec.itemId) === String(item.id));
                const latest = itemDynamics[0];
                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedItemId(item.id)}
                    className="group flex cursor-pointer flex-col rounded-2xl border bg-background p-4 shadow-xs/5 transition-all hover:-translate-y-0.5 hover:border-foreground/25 hover:shadow-md/10"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                          area.badgeClass,
                        )}
                      >
                        <span className="size-1.5 rounded-full" style={{ backgroundColor: area.accent }} />
                        {area.name}
                      </span>
                      <span className="text-[11px] font-medium tabular-nums text-muted-foreground">
                        {itemDynamics.length} 条动态
                      </span>
                    </div>

                    <h3 className="mt-2.5 mb-1 font-heading text-base font-semibold tracking-tight text-foreground">
                      {item.title}
                    </h3>

                    {item.currentFocus && (
                      <p className="mb-2 line-clamp-2 text-xs text-muted-foreground">
                        {item.currentFocus}
                      </p>
                    )}

                    {item.keywords && (
                      <div className="mb-2.5 flex flex-wrap gap-1">
                        {item.keywords
                          .split(/[,，、\s]+/)
                          .filter(Boolean)
                          .slice(0, 4)
                          .map((kw) => (
                            <span
                              key={kw}
                              className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
                            >
                              #{kw}
                            </span>
                          ))}
                      </div>
                    )}

                    <div className="mt-auto rounded-xl bg-muted/45 p-2.5 text-xs">
                      {latest ? (
                        <>
                          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                            <span className="font-medium text-foreground/85">{latest.memberName}</span>
                            <span>{latest.date}</span>
                          </div>
                          <p className="mt-1 mb-0 line-clamp-2 text-foreground/85">{latest.content}</p>
                        </>
                      ) : (
                        <span className="text-muted-foreground">
                          暂无推进动态 · 在今日日报关联此事项或点开补录
                        </span>
                      )}
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t pt-2.5 text-[11px] text-muted-foreground">
                      <span>负责人：{item.owner || "团队共创"}</span>
                      <span className="inline-flex items-center gap-1 font-medium text-foreground/75 group-hover:text-foreground">
                        查看推进脉络
                        <ArrowUpRight size={12} />
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-dashed bg-muted/25 p-5">
              <Radar className="text-muted-foreground" size={24}/>
              <div className="min-w-48 flex-1">
                <h3 className="text-sm font-semibold">{selectedAreaId==="all"?"还没有流量事项":getAreaMeta(selectedAreaId).name+" 暂无事项"}</h3>
                <p className="mt-1 text-xs text-muted-foreground">创建事项后，成员在日报中关联它，推进记录就会出现在这里。</p>
              </div>
              <Button variant="outline" onClick={() => openCreateItem()}><Plus size={15}/>创建事项</Button>
            </div>
          )}

          <section className="bo-panel">
            <div className="flex flex-wrap items-center justify-between gap-2 py-4">
              <h2>团队工作动态</h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[200px] flex-1 sm:flex-initial">
                  <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 z-10 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={feedQuery}
                    onChange={(e) => setFeedQuery(e.target.value)}
                    placeholder="搜索动态内容或事项..."
                    className="[&_input]:h-8 [&_input]:pl-8 [&_input]:text-xs"
                  />
                </div>
                <select
                  className="coss-select h-8 w-auto min-w-24 text-xs"
                  value={feedMemberFilter}
                  onChange={(e) => setFeedMemberFilter(e.target.value)}
                >
                  <option>全部成员</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.name}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {filteredDynamics.length?filteredDynamics.map(r=><button className="bo-feed" key={r.id} onClick={()=>setSelectedFeedRecord(r)}>
              <small>{r.memberName}　·　{r.areaName}　·　{r.date}　·　{r.source==="daily"?"日报":"补录"}</small>
              <b>{r.itemTitle}</b>　{r.summary}
            </button>):<p className="py-8 text-center text-sm text-muted-foreground">暂无匹配动态</p>}
          </section>
        </div>}
      </>}

      {/* TAB 2: 团队知识库 */}
      {activeTab === "knowledge" && !knowledgeReady && <div className="rounded-xl border p-5 text-sm">团队知识库尚未连接，连接后即可查看和编辑文档。</div>}
      {activeTab === "knowledge" && knowledgeReady && (
        <TeamKnowledgePanel
          docs={knowledgeDocs}
          setDocs={setKnowledgeDocs}
          currentMember={currentMember}
          members={members}
        />
      )}

      {/* TAB 3: 流量数据可视化看板 */}
      {activeTab === "traffic" && (
        <TrafficAnalyticsPanel
          members={members}
          accounts={socialAccounts}
          entries={entries}
          onNavigateAccounts={() => onNavigate?.("socialAccounts")}
        />
      )}

      {/* 新建 / 编辑流量事项弹窗 */}
      <Dialog open={createItemOpen} onOpenChange={(open) => !open && setCreateItemOpen(false)}>
        <DialogPopup className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingItem ? "编辑流量事项" : "新建自有流量平台事项"}</DialogTitle>
            <DialogDescription>
              无需设置百分比进度条，用每日推进动态、关键词覆盖和成果链接持续记录演进过程。
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveItem}>
            <DialogPanel className="space-y-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">所属平台 / 阵地</span>
                  <select
                    className="coss-select"
                    value={itemForm.areaId}
                    onChange={(e) => setItemForm({ ...itemForm, areaId: e.target.value })}
                  >
                    {TEAM_BOARD_AREAS.map((area) => (
                      <option key={area.id} value={area.id}>
                        {area.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="grid gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">负责人</span>
                  <select
                    className="coss-select"
                    value={itemForm.owner}
                    onChange={(e) => setItemForm({ ...itemForm, owner: e.target.value })}
                  >
                    {members.map((m) => (
                      <option key={m.id} value={m.name}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="grid gap-1.5 sm:col-span-2">
                  <span className="text-xs font-medium text-muted-foreground">事项名称 *</span>
                  <Input
                    value={itemForm.title}
                    onChange={(e) => setItemForm({ ...itemForm, title: e.target.value })}
                    placeholder="例如：小红书年会定制关键词卡位 / 视频号案例矩阵"
                  />
                </label>

                <label className="grid gap-1.5 sm:col-span-2">
                  <span className="text-xs font-medium text-muted-foreground">当前运营重心 / 卡位策略</span>
                  <Textarea
                    rows={3}
                    value={itemForm.focus}
                    onChange={(e) => setItemForm({ ...itemForm, focus: e.target.value })}
                    placeholder="例如：每周发布 5 篇案例拆解笔记，覆盖 30 个高意向搜索长尾词"
                  />
                </label>

                <label className="grid gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">目标关键词（逗号分隔，可选）</span>
                  <Input
                    value={itemForm.keywords}
                    onChange={(e) => setItemForm({ ...itemForm, keywords: e.target.value })}
                    placeholder="年会视频，AI定制，人物传记"
                  />
                </label>

                <label className="grid gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">相关文档 / 链接（可选）</span>
                  <Input
                    value={itemForm.referenceUrl}
                    onChange={(e) => setItemForm({ ...itemForm, referenceUrl: e.target.value })}
                    placeholder="https://"
                  />
                </label>
              </div>
              {formError && (
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-destructive-foreground">
                  <AlertCircle size={14} /> {formError}
                </div>
              )}
            </DialogPanel>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateItemOpen(false)}>
                取消
              </Button>
              <Button type="submit">{editingItem ? "保存修改" : "创建事项"}</Button>
            </DialogFooter>
          </form>
        </DialogPopup>
      </Dialog>

      {/* 事项详情 + 完整推进历史抽屉弹窗 */}
      <Dialog open={Boolean(selectedItem)} onOpenChange={(open) => !open && setSelectedItemId(null)}>
        <DialogPopup className="max-w-2xl">
          {selectedItem && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{getAreaMeta(selectedItem.areaId).name}</Badge>
                  <Badge variant="info">负责人：{selectedItem.owner || "团队共创"}</Badge>
                </div>
                <DialogTitle className="mt-1 text-lg">{selectedItem.title}</DialogTitle>
                {selectedItem.currentFocus && (
                  <DialogDescription>{selectedItem.currentFocus}</DialogDescription>
                )}
              </DialogHeader>

              <DialogPanel className="space-y-4">
                {selectedItem.referenceUrl && (
                  <a
                    href={selectedItem.referenceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border bg-muted/40 px-3 py-1.5 text-xs font-medium text-info-foreground hover:underline"
                  >
                    <ExternalLink size={13} />
                    关联文档/链接：{selectedItem.referenceUrl}
                  </a>
                )}

                {/* 快捷补录一条动态 */}
                <form onSubmit={handleAddQuickLog} className="space-y-2 rounded-xl border bg-muted/25 p-3">
                  <div className="text-xs font-semibold text-foreground">快速记录一条新动态（实时上墙）</div>
                  <Textarea
                    rows={2}
                    value={quickLogContent}
                    onChange={(e) => setQuickLogContent(e.target.value)}
                    placeholder="记录今天在这个平台的新增关键词、发布内容、测试结果或优化点..."
                  />
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      value={quickLogLink}
                      onChange={(e) => setQuickLogLink(e.target.value)}
                      placeholder="可选：附带文件、笔记或画布链接 https://"
                      className="flex-1"
                    />
                    <Button type="submit" size="sm" disabled={!quickLogContent.trim()}>
                      <Plus size={14} />
                      提交动态
                    </Button>
                  </div>
                </form>

                {/* 历史推进脉络 */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-foreground">
                    <span>全部历史推进记录 ({selectedItemHistory.length})</span>
                    <span className="font-normal text-muted-foreground">含日报关联与看板补录</span>
                  </div>
                  <div className="bo-progress max-h-[300px] space-y-2 overflow-y-auto pr-1">
                    {selectedItemHistory.length > 0 ? (
                      selectedItemHistory.map((rec,index) => (
                        <div key={rec.id} className="rounded-xl border bg-background p-3 text-xs">
                          <div className="flex items-center justify-between gap-2 text-muted-foreground">
                            <span className="font-semibold text-foreground">第 {selectedItemHistory.length-index} 次推进 · {rec.memberName}</span>
                            <span className="inline-flex items-center gap-1.5">
                              <Calendar size={11} />
                              {rec.date}
                              <Badge variant={rec.source === "daily" ? "info" : "outline"} size="sm">
                                {rec.source === "daily" ? "日报" : "看板"}
                              </Badge>
                            </span>
                          </div>
                          <p className="mt-1.5 mb-0 leading-relaxed whitespace-pre-wrap text-foreground/90">
                            {rec.content}
                          </p>
                          {rec.linkUrl && (
                            <a
                              href={rec.linkUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-1.5 inline-flex items-center gap-1 text-info-foreground hover:underline"
                            >
                              <ExternalLink size={12} />
                              {rec.linkUrl}
                            </a>
                          )}
                        </div>
                      ))
                    ) : (
                      <div className="rounded-xl border border-dashed py-8 text-center text-xs text-muted-foreground">
                        暂无历史动态，可在上方直接补录或通过每日日报关联提交。
                      </div>
                    )}
                  </div>
                </div>
              </DialogPanel>

              <DialogFooter className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  variant="ghost"
                  className="text-destructive-foreground hover:bg-destructive/10"
                  onClick={() => handleDeleteItem(selectedItem)}
                >
                  <Trash2 size={14} />
                  移入回收站
                </Button>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    onClick={() => {
                      const target = selectedItem;
                      setSelectedItemId(null);
                      openEditItem(target);
                    }}
                  >
                    <PenLine size={14} />
                    编辑事项
                  </Button>
                  <Button onClick={() => setSelectedItemId(null)}>关闭</Button>
                </div>
              </DialogFooter>
            </>
          )}
        </DialogPopup>
      </Dialog>

      {/* 单条动态详情弹窗 */}
      <Dialog open={Boolean(selectedFeedRecord)} onOpenChange={(open) => !open && setSelectedFeedRecord(null)}>
        <DialogPopup className="max-w-lg">
          {selectedFeedRecord && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{selectedFeedRecord.areaName}</Badge>
                  <Badge variant={selectedFeedRecord.source === "daily" ? "info" : "outline"}>
                    {selectedFeedRecord.source === "daily" ? "日报同步" : "看板记录"}
                  </Badge>
                </div>
                <DialogTitle className="mt-1">{selectedFeedRecord.itemTitle}</DialogTitle>
                <DialogDescription>
                  {selectedFeedRecord.memberName} 更新于 {selectedFeedRecord.date}（{formatDateTimeShort(selectedFeedRecord.timestamp)}）
                </DialogDescription>
              </DialogHeader>
              <DialogPanel className="space-y-3">
                <div className="rounded-xl border bg-muted/30 p-3.5 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                  {selectedFeedRecord.content}
                </div>
                {selectedFeedRecord.linkUrl && (
                  <a
                    href={selectedFeedRecord.linkUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-info-foreground hover:underline"
                  >
                    <ExternalLink size={13} />
                    打开相关链接：{selectedFeedRecord.linkUrl}
                  </a>
                )}
              </DialogPanel>
              <DialogFooter>
                {activeItems.some((item) => String(item.id) === String(selectedFeedRecord.itemId)) && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      const id = selectedFeedRecord.itemId;
                      setSelectedFeedRecord(null);
                      setSelectedItemId(id);
                    }}
                  >
                    查看该事项全部历史
                  </Button>
                )}
                <Button onClick={() => setSelectedFeedRecord(null)}>关闭</Button>
              </DialogFooter>
            </>
          )}
        </DialogPopup>
      </Dialog>
    </div>
  );
}
