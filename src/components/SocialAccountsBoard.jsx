import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ExternalLink,
  PenLine,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Frame, FrameHeader, FramePanel, FrameTitle } from "@/components/ui/frame";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { isSupabaseConfigured } from "../supabase";
import { enqueueOperation } from "../syncQueue";
import {
  SOCIAL_ACCOUNT_PLATFORMS,
  SOCIAL_ACCOUNT_STATUSES,
  SOCIAL_BUSINESS_CATEGORIES,
  formatCompactNumber,
  formatDateTimeShort,
  normalizeSocialAccount,
} from "../team-board";

function MemberPill({ member }) {
  return (
    <span
      className="grid size-6 shrink-0 place-items-center rounded-md text-[11px] font-semibold text-white"
      style={{ backgroundColor: member?.color || "#64748b" }}
    >
      {member?.initials || member?.name?.slice(0, 1) || "?"}
    </span>
  );
}

const getStatusMeta = (status) =>
  SOCIAL_ACCOUNT_STATUSES.find((item) => item.value === status) || SOCIAL_ACCOUNT_STATUSES[0];

export default function SocialAccountsBoard({
  accounts,
  setAccounts,
  currentMember,
  members,
}) {
  const normalizedAccounts = useMemo(
    () => accounts.map((account) => normalizeSocialAccount(account)),
    [accounts],
  );

  const emptyAccountForm = {
    platform: SOCIAL_ACCOUNT_PLATFORMS[0],
    name: "",
    owner: currentMember?.name || members[0]?.name || "",
    url: "",
    positioning: "",
    businessCategory: SOCIAL_BUSINESS_CATEGORIES[0],
    currentFollowers: "",
    status: "运营中",
    notes: "",
  };

  const [query, setQuery] = useState("");
  const [platformFilter, setPlatformFilter] = useState("全部平台");
  const [statusFilter, setStatusFilter] = useState("全部状态");
  const [categoryFilter, setCategoryFilter] = useState("全部类目");
  const [ownerFilter, setOwnerFilter] = useState("全部成员");
  const [showForm, setShowForm] = useState(
    () => new URLSearchParams(window.location.search).get("new") === "1",
  );
  const [editingAccountId, setEditingAccountId] = useState(null);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState(emptyAccountForm);
  const [quickFollowerId, setQuickFollowerId] = useState(null);
  const [quickFollowerValue, setQuickFollowerValue] = useState("");

  const filteredAccounts = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return normalizedAccounts.filter((account) => {
      const matchesQuery =
        !normalizedQuery ||
        account.name.toLowerCase().includes(normalizedQuery) ||
        account.platform.toLowerCase().includes(normalizedQuery) ||
        account.owner.toLowerCase().includes(normalizedQuery) ||
        account.positioning.toLowerCase().includes(normalizedQuery) ||
        account.businessCategory.toLowerCase().includes(normalizedQuery);
      const matchesPlatform = platformFilter === "全部平台" || account.platform === platformFilter;
      const matchesStatus = statusFilter === "全部状态" || account.status === statusFilter;
      const matchesCategory =
        categoryFilter === "全部类目" ||
        (categoryFilter === "未标注" ? !account.businessCategory : account.businessCategory === categoryFilter);
      const matchesOwner = ownerFilter === "全部成员" || account.owner === ownerFilter;
      return matchesQuery && matchesPlatform && matchesStatus && matchesCategory && matchesOwner;
    });
  }, [normalizedAccounts, query, platformFilter, statusFilter, categoryFilter, ownerFilter]);

  const stats = useMemo(() => {
    const active = normalizedAccounts.filter((a) => a.status === "运营中").length;
    const pending = normalizedAccounts.filter((a) => a.status === "待启动").length;
    const inactive = normalizedAccounts.filter((a) => a.status === "暂停" || a.status === "废弃").length;
    const totalFollowers = normalizedAccounts.reduce((sum, a) => sum + Number(a.currentFollowers || 0), 0);
    const platforms = new Set(normalizedAccounts.map((a) => a.platform)).size;
    return { active, pending, inactive, totalFollowers, platforms };
  }, [normalizedAccounts]);

  const persistAccount = async (nextAccount, expectedRevision = 0) => {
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
      owner: account.owner || members[0]?.name || "",
      url: account.url,
      positioning: account.positioning || "",
      businessCategory: account.businessCategory || SOCIAL_BUSINESS_CATEGORIES[0],
      currentFollowers: account.currentFollowers ? String(account.currentFollowers) : "",
      status: account.status || "运营中",
      notes: account.notes || "",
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

    const now = new Date().toISOString();
    const existing = editingAccountId
      ? normalizedAccounts.find((item) => item.id === editingAccountId)
      : null;

    const followersNum = Math.max(0, Math.trunc(Number(form.currentFollowers || 0)));
    const followersChanged = !existing || Number(existing.currentFollowers || 0) !== followersNum;

    const payload = {
      ...(existing || {}),
      id: existing ? existing.id : `account-${Date.now()}`,
      platform: form.platform,
      name,
      owner: form.owner,
      url: normalizedUrl,
      positioning: form.positioning.trim(),
      businessCategory: form.businessCategory,
      currentFollowers: followersNum,
      status: form.status,
      notes: form.notes.trim(),
      metricsUpdatedAt: followersChanged ? now : existing?.metricsUpdatedAt || now,
      createdBy: existing?.createdBy || currentMember.id,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      revision: existing ? Number(existing.revision || 0) : 0,
    };

    await persistAccount(payload, existing?.revision || 0);
    closeForm();
  };

  const handleQuickStatusChange = async (account, nextStatus) => {
    if (account.status === nextStatus) return;
    const now = new Date().toISOString();
    await persistAccount(
      {
        ...account,
        status: nextStatus,
        updatedAt: now,
      },
      account.revision,
    );
  };

  const commitQuickFollowers = async (account) => {
    const followersNum = Math.max(0, Math.trunc(Number(quickFollowerValue || 0)));
    const now = new Date().toISOString();
    await persistAccount(
      {
        ...account,
        currentFollowers: followersNum,
        metricsUpdatedAt: now,
        updatedAt: now,
      },
      account.revision,
    );
    setQuickFollowerId(null);
    setQuickFollowerValue("");
  };

  const removeAccount = async (account) => {
    if (!window.confirm(`确定要将账号「${account.name}」移入回收站吗？`)) return;
    setAccounts((current) => current.filter((item) => item.id !== account.id));
    if (isSupabaseConfigured) {
      await enqueueOperation(
        "set_entity_deleted",
        {
          entityType: "social_account",
          entityKey: account.id,
          actorMemberId: currentMember.id,
          expectedRevision: Number(account.revision || 0),
        },
        { dedupeKey: `delete:social_account:${account.id}` },
      );
    }
  };

  return (
    <div className="mx-auto max-w-[1380px] space-y-5 px-4 py-6 pb-24 sm:px-7 lg:pb-14">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="m-0 font-heading text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            自媒体账号管理
          </h1>
          <p className="mt-1 mb-0 text-xs text-muted-foreground">
            统一盘点团队全平台账号、定位、业务类目与状态，便于清理闲置账号并联动流量数据看板。
          </p>
        </div>
        <Button variant={showForm ? "outline" : "default"} onClick={showForm ? closeForm : startAddingAccount}>
          {showForm ? <X /> : <Plus />}
          {showForm ? (editingAccountId ? "取消编辑" : "取消") : "登记账号"}
        </Button>
      </div>

      {/* 顶部盘点统计条 */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border bg-background p-4 shadow-xs/5">
          <div className="text-xs text-muted-foreground">账号总数 / 覆盖平台</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-heading text-2xl font-bold tabular-nums text-foreground">
              {normalizedAccounts.length}
            </span>
            <span className="text-xs text-muted-foreground">{stats.platforms} 个平台</span>
          </div>
        </div>
        <div className="rounded-xl border bg-background p-4 shadow-xs/5">
          <div className="text-xs text-muted-foreground">运营中账号</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-heading text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              {stats.active}
            </span>
            <span className="text-xs text-muted-foreground">将参与每 7 天数据同步</span>
          </div>
        </div>
        <div className="rounded-xl border bg-background p-4 shadow-xs/5">
          <div className="text-xs text-muted-foreground">待启动 / 暂停废弃</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-heading text-2xl font-bold tabular-nums text-foreground">
              {stats.pending}
            </span>
            <span className="text-xs text-muted-foreground">待启动 · {stats.inactive} 暂停/废弃</span>
          </div>
        </div>
        <div className="rounded-xl border bg-background p-4 shadow-xs/5">
          <div className="text-xs text-muted-foreground">登记总粉丝量</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-heading text-2xl font-bold tabular-nums text-foreground">
              {formatCompactNumber(stats.totalFollowers)}
            </span>
            <span className="text-xs text-muted-foreground">点击行内粉丝可快捷更新</span>
          </div>
        </div>
      </div>

      {/* 添加 / 编辑表单 */}
      {showForm && (
        <Frame>
          <FrameHeader className="py-3">
            <FrameTitle>{editingAccountId ? "编辑自媒体账号" : "登记新自媒体账号"}</FrameTitle>
          </FrameHeader>
          <FramePanel>
            <form onSubmit={saveAccount} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="grid gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">所属平台</span>
                  <div className="relative">
                    <select
                      className="coss-select"
                      value={form.platform}
                      onChange={(event) => setForm({ ...form, platform: event.target.value })}
                    >
                      {SOCIAL_ACCOUNT_PLATFORMS.map((platform) => (
                        <option key={platform} value={platform}>
                          {platform}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground" />
                  </div>
                </label>

                <label className="grid gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">账号名称 *</span>
                  <Input
                    value={form.name}
                    onChange={(event) => setForm({ ...form, name: event.target.value })}
                    placeholder="填写平台上的账号昵称"
                  />
                </label>

                <label className="grid gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">负责人</span>
                  <div className="relative">
                    <select
                      className="coss-select"
                      value={form.owner}
                      onChange={(event) => setForm({ ...form, owner: event.target.value })}
                    >
                      {members.map((member) => (
                        <option key={member.id} value={member.name}>
                          {member.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground" />
                  </div>
                </label>

                <label className="grid gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">账号状态</span>
                  <div className="relative">
                    <select
                      className="coss-select"
                      value={form.status}
                      onChange={(event) => setForm({ ...form, status: event.target.value })}
                    >
                      {SOCIAL_ACCOUNT_STATUSES.map((status) => (
                        <option key={status.value} value={status.value}>
                          {status.value}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground" />
                  </div>
                </label>

                <label className="grid gap-1.5 lg:col-span-2">
                  <span className="text-xs font-medium text-muted-foreground">账号主页链接 *</span>
                  <Input
                    value={form.url}
                    onChange={(event) => setForm({ ...form, url: event.target.value })}
                    placeholder="https://www.xiaohongshu.com/user/profile/..."
                  />
                </label>

                <label className="grid gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">业务类目</span>
                  <div className="relative">
                    <select
                      className="coss-select"
                      value={form.businessCategory}
                      onChange={(event) => setForm({ ...form, businessCategory: event.target.value })}
                    >
                      {SOCIAL_BUSINESS_CATEGORIES.map((category) => (
                        <option key={category} value={category}>
                          {category}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground" />
                  </div>
                </label>

                <label className="grid gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">当前粉丝数</span>
                  <Input
                    type="number"
                    min="0"
                    value={form.currentFollowers}
                    onChange={(event) => setForm({ ...form, currentFollowers: event.target.value })}
                    placeholder="例如：1280"
                  />
                </label>

                <label className="grid gap-1.5 sm:col-span-2">
                  <span className="text-xs font-medium text-muted-foreground">账号定位（主要内容方向）</span>
                  <Input
                    value={form.positioning}
                    onChange={(event) => setForm({ ...form, positioning: event.target.value })}
                    placeholder="例如：专注企业年会 AI 定制案例拆解 + 关键词搜索卡位"
                  />
                </label>

                <label className="grid gap-1.5 sm:col-span-2">
                  <span className="text-xs font-medium text-muted-foreground">清理/运营备注（可选）</span>
                  <Input
                    value={form.notes}
                    onChange={(event) => setForm({ ...form, notes: event.target.value })}
                    placeholder="例如：待重新定位 / 长期未用建议停用归档"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3">
                {formError && (
                  <span className="mr-auto inline-flex items-center gap-1.5 text-xs font-medium text-destructive-foreground">
                    <AlertCircle size={14} /> {formError}
                  </span>
                )}
                <Button type="button" variant="outline" onClick={closeForm}>
                  取消
                </Button>
                <Button type="submit">{editingAccountId ? "保存修改" : "保存账号"}</Button>
              </div>
            </form>
          </FramePanel>
        </Frame>
      )}

      {/* 筛选与表格 */}
      <Frame>
        <FrameHeader className="flex flex-col gap-2.5 py-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search size={15} className="pointer-events-none absolute top-1/2 left-3 z-10 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索账号名、定位、业务类目、平台或负责人"
              className="[&_input]:pl-8.5"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            <div className="relative sm:min-w-28">
              <select className="coss-select" value={platformFilter} onChange={(e) => setPlatformFilter(e.target.value)}>
                <option>全部平台</option>
                {SOCIAL_ACCOUNT_PLATFORMS.map((platform) => (
                  <option key={platform} value={platform}>
                    {platform}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground" />
            </div>

            <div className="relative sm:min-w-28">
              <select className="coss-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option>全部状态</option>
                {SOCIAL_ACCOUNT_STATUSES.map((status) => (
                  <option key={status.value} value={status.value}>
                    {status.value}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground" />
            </div>

            <div className="relative sm:min-w-28">
              <select className="coss-select" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
                <option>全部类目</option>
                {SOCIAL_BUSINESS_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
                <option value="未标注">未标注</option>
              </select>
              <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground" />
            </div>

            <div className="relative sm:min-w-28">
              <select className="coss-select" value={ownerFilter} onChange={(e) => setOwnerFilter(e.target.value)}>
                <option>全部成员</option>
                {members.map((member) => (
                  <option key={member.id} value={member.name}>
                    {member.name}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground" />
            </div>
          </div>
        </FrameHeader>

        <FramePanel className="overflow-x-auto p-0">
          {filteredAccounts.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">平台 / 账号名称</TableHead>
                  <TableHead>定位与业务类目</TableHead>
                  <TableHead>负责人</TableHead>
                  <TableHead>当前粉丝</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>数据更新</TableHead>
                  <TableHead className="pr-4 text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredAccounts.map((account) => {
                  const owner = members.find((member) => member.name === account.owner) || members[0];
                  const isX = account.platform === "X / Twitter";
                  const statusMeta = getStatusMeta(account.status);
                  const isEditingFollower = quickFollowerId === account.id;

                  return (
                    <TableRow key={account.id} className={cn(account.status === "废弃" && "opacity-60")}>
                      <TableCell className="pl-4">
                        <div className="flex items-start gap-2.5">
                          <span
                            className={cn(
                              "mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg text-xs font-bold",
                              isX
                                ? "bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900"
                                : "bg-muted text-foreground",
                            )}
                          >
                            {isX ? "𝕏" : account.platform.slice(0, 1)}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-foreground">{account.name}</span>
                              <span className="text-[11px] text-muted-foreground">{account.platform}</span>
                            </div>
                            <a
                              href={account.url}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-0.5 inline-flex max-w-[220px] items-center gap-1 text-xs text-info-foreground hover:underline"
                            >
                              <span className="truncate">
                                {account.url.replace(/^https?:\/\//, "").replace(/\/$/, "")}
                              </span>
                              <ExternalLink size={11} className="shrink-0" />
                            </a>
                          </div>
                        </div>
                      </TableCell>

                      <TableCell className="max-w-[260px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {account.businessCategory ? (
                            <Badge variant="outline" size="sm">
                              {account.businessCategory}
                            </Badge>
                          ) : (
                            <span className="text-xs text-muted-foreground">未填类目</span>
                          )}
                        </div>
                        <p className="mt-1 mb-0 truncate text-xs text-muted-foreground" title={account.positioning || account.notes}>
                          {account.positioning || account.notes || "尚未填写账号定位"}
                        </p>
                      </TableCell>

                      <TableCell>
                        <div className="flex items-center gap-2">
                          <MemberPill member={owner} />
                          <span className="text-sm text-foreground/85">{account.owner || "未分配"}</span>
                        </div>
                      </TableCell>

                      <TableCell>
                        {isEditingFollower ? (
                          <div className="flex items-center gap-1">
                            <Input
                              type="number"
                              min="0"
                              className="w-24"
                              value={quickFollowerValue}
                              onChange={(e) => setQuickFollowerValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") commitQuickFollowers(account);
                                if (e.key === "Escape") setQuickFollowerId(null);
                              }}
                            />
                            <Button size="icon-sm" variant="ghost" onClick={() => commitQuickFollowers(account)}>
                              <Check size={14} />
                            </Button>
                            <Button size="icon-sm" variant="ghost" onClick={() => setQuickFollowerId(null)}>
                              <X size={14} />
                            </Button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setQuickFollowerId(account.id);
                              setQuickFollowerValue(String(account.currentFollowers || 0));
                            }}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-0.5 text-sm font-semibold tabular-nums text-foreground transition-colors hover:bg-accent"
                            title="点击快捷更新粉丝数"
                          >
                            <Users size={13} className="text-muted-foreground" />
                            {formatCompactNumber(account.currentFollowers)}
                            <RefreshCw size={11} className="text-muted-foreground/70" />
                          </button>
                        )}
                      </TableCell>

                      <TableCell>
                        <div className="relative inline-block">
                          <select
                            aria-label={`切换${account.name}状态`}
                            value={account.status}
                            onChange={(e) => handleQuickStatusChange(account, e.target.value)}
                            className={cn(
                              "cursor-pointer appearance-none rounded-md border px-2 py-1 pr-6 text-xs font-medium outline-none transition-colors",
                              statusMeta.variant === "success" &&
                                "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
                              statusMeta.variant === "info" &&
                                "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
                              statusMeta.variant === "warning" &&
                                "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
                              statusMeta.variant === "outline" &&
                                "border-border bg-muted/60 text-muted-foreground",
                            )}
                          >
                            {SOCIAL_ACCOUNT_STATUSES.map((st) => (
                              <option key={st.value} value={st.value}>
                                {st.value}
                              </option>
                            ))}
                          </select>
                          <ChevronDown size={12} className="pointer-events-none absolute top-1/2 right-1.5 -translate-y-1/2 opacity-70" />
                        </div>
                      </TableCell>

                      <TableCell className="text-xs tabular-nums text-muted-foreground">
                        {formatDateTimeShort(account.metricsUpdatedAt)}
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
                <EmptyTitle className="text-base">没有找到符合条件的账号</EmptyTitle>
                <EmptyDescription>调整筛选条件，或点击右上角「登记账号」开始盘点团队自媒体矩阵。</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </FramePanel>
      </Frame>
    </div>
  );
}
