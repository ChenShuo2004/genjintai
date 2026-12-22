import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Clock3,
  ExternalLink,
  FileText,
  GitBranch,
  History,
  PenLine,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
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
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Frame, FrameHeader, FramePanel, FrameTitle } from "@/components/ui/frame";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { isSupabaseConfigured } from "../supabase";
import { enqueueOperation } from "../syncQueue";
import {
  KNOWLEDGE_CATEGORIES,
  formatDateTimeShort,
  suggestNextVersion,
} from "../team-board";

export default function TeamKnowledgePanel({
  docs,
  setDocs,
  currentMember,
  members,
  showCreateExternal,
  onClearCreateExternal,
}) {
  const [selectedCategory, setSelectedCategory] = useState("全部分类");
  const [query, setQuery] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState(null);
  const [viewingDocId, setViewingDocId] = useState(null);
  const [selectedVersionIndex, setSelectedVersionIndex] = useState(0);
  const [formError, setFormError] = useState("");

  const emptyForm = {
    title: "",
    category: KNOWLEDGE_CATEGORIES[0],
    version: "V1.0",
    changeSummary: "建立初版沉淀",
    content: "",
    referenceUrl: "",
    tags: "",
  };
  const [form, setForm] = useState(emptyForm);

  React.useEffect(() => {
    if (showCreateExternal) {
      openCreateModal();
      onClearCreateExternal?.();
    }
  }, [showCreateExternal]);

  const activeDocs = useMemo(
    () =>
      [...docs]
        .filter((doc) => !doc.deletedAt)
        .sort((a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime()),
    [docs],
  );

  const filteredDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activeDocs.filter((doc) => {
      const matchCategory = selectedCategory === "全部分类" || doc.category === selectedCategory;
      const matchQuery =
        !q ||
        (doc.title || "").toLowerCase().includes(q) ||
        (doc.category || "").toLowerCase().includes(q) ||
        (doc.content || "").toLowerCase().includes(q) ||
        (doc.tags || []).some((t) => t.toLowerCase().includes(q));
      return matchCategory && matchQuery;
    });
  }, [activeDocs, selectedCategory, query]);

  const categoryCounts = useMemo(() => {
    const counts = new Map();
    activeDocs.forEach((doc) => {
      counts.set(doc.category, (counts.get(doc.category) || 0) + 1);
    });
    return counts;
  }, [activeDocs]);

  const viewingDoc = useMemo(
    () => activeDocs.find((doc) => doc.id === viewingDocId) || null,
    [activeDocs, viewingDocId],
  );

  const openCreateModal = (presetCategory) => {
    setEditingDoc(null);
    setForm({
      ...emptyForm,
      category:
        presetCategory && presetCategory !== "全部分类"
          ? presetCategory
          : selectedCategory !== "全部分类"
          ? selectedCategory
          : KNOWLEDGE_CATEGORIES[0],
    });
    setFormError("");
    setEditorOpen(true);
  };

  const openEditModal = (doc) => {
    setEditingDoc(doc);
    setForm({
      title: doc.title || "",
      category: doc.category || KNOWLEDGE_CATEGORIES[0],
      version: suggestNextVersion(doc.currentVersion || "V1.0"),
      changeSummary: "",
      content: doc.content || "",
      referenceUrl: doc.referenceUrl || "",
      tags: Array.isArray(doc.tags) ? doc.tags.join("，") : "",
    });
    setFormError("");
    setEditorOpen(true);
  };

  const handleSaveDoc = async (event) => {
    event.preventDefault();
    const title = form.title.trim();
    const content = form.content.trim();
    const versionLabel = form.version.trim() || "V1.0";
    const changeSummary = form.changeSummary.trim() || (editingDoc ? "更新文档内容" : "建立初版沉淀");

    if (!title || !content) {
      setFormError("请填写知识标题和具体内容。");
      return;
    }

    let normalizedUrl = form.referenceUrl.trim();
    if (normalizedUrl && !/^https?:\/\//i.test(normalizedUrl)) {
      normalizedUrl = `https://${normalizedUrl}`;
    }

    const now = new Date().toISOString();
    const tags = form.tags
      .split(/[,，、\s]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    const newVersionEntry = {
      id: `ver-${Date.now()}`,
      version: versionLabel,
      summary: changeSummary,
      content,
      referenceUrl: normalizedUrl,
      authorId: String(currentMember.id),
      authorName: currentMember.name,
      createdAt: now,
    };

    const nextDoc = editingDoc
      ? {
          ...editingDoc,
          title,
          category: form.category,
          currentVersion: versionLabel,
          content,
          referenceUrl: normalizedUrl,
          tags,
          updatedBy: currentMember.name,
          updatedByMemberId: String(currentMember.id),
          updatedAt: now,
          versions: [newVersionEntry, ...(Array.isArray(editingDoc.versions) ? editingDoc.versions : [])],
        }
      : {
          id: `kb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title,
          category: form.category,
          currentVersion: versionLabel,
          content,
          referenceUrl: normalizedUrl,
          tags,
          createdBy: currentMember.name,
          createdByMemberId: String(currentMember.id),
          updatedBy: currentMember.name,
          updatedByMemberId: String(currentMember.id),
          createdAt: now,
          updatedAt: now,
          revision: 0,
          versions: [newVersionEntry],
        };

    setDocs((current) => {
      if (editingDoc) {
        return current.map((item) => (item.id === nextDoc.id ? nextDoc : item));
      }
      return [nextDoc, ...current];
    });

    if (isSupabaseConfigured) {
      await enqueueOperation("save_knowledge_doc", nextDoc, {
        expectedRevision: Number(editingDoc?.revision || 0),
        actorMemberId: currentMember.id,
        dedupeKey: `knowledge-doc:${nextDoc.id}`,
      });
    }

    setEditorOpen(false);
    setEditingDoc(null);
    setViewingDocId(nextDoc.id);
    setSelectedVersionIndex(0);
  };

  const handleDeleteDoc = async (doc) => {
    if (!window.confirm(`确定要移除知识文档「${doc.title}」吗？`)) return;
    setDocs((current) => current.filter((item) => item.id !== doc.id));
    if (viewingDocId === doc.id) setViewingDocId(null);
    if (isSupabaseConfigured) {
      await enqueueOperation(
        "save_knowledge_doc",
        { ...doc, deletedAt: new Date().toISOString(), deletedByMemberId: String(currentMember.id) },
        {
          expectedRevision: Number(doc.revision || 0),
          actorMemberId: currentMember.id,
          dedupeKey: `knowledge-doc:${doc.id}`,
        },
      );
    }
  };

  const getAuthorColor = (name) =>
    members.find((m) => m.name === name)?.color || "#6366f1";

  const viewedVersions = Array.isArray(viewingDoc?.versions) && viewingDoc.versions.length
    ? viewingDoc.versions
    : viewingDoc
    ? [
        {
          id: "current",
          version: viewingDoc.currentVersion || "V1.0",
          summary: "当前版本",
          content: viewingDoc.content || "",
          referenceUrl: viewingDoc.referenceUrl || "",
          authorName: viewingDoc.updatedBy || viewingDoc.createdBy || "团队成员",
          createdAt: viewingDoc.updatedAt || viewingDoc.createdAt,
        },
      ]
    : [];

  const activeVersionSnapshot = viewedVersions[selectedVersionIndex] || viewedVersions[0] || null;

  return (
    <div className="space-y-4">
      {/* 分类胶囊筛选 */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setSelectedCategory("全部分类")}
          className={cn(
            "cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-all",
            selectedCategory === "全部分类"
              ? "border-foreground bg-foreground text-background shadow-xs"
              : "border-border bg-background text-muted-foreground hover:border-foreground/30 hover:text-foreground",
          )}
        >
          全部分类 ({activeDocs.length})
        </button>
        {KNOWLEDGE_CATEGORIES.filter(category => categoryCounts.has(category)).map((category) => {
          const count = categoryCounts.get(category) || 0;
          const active = selectedCategory === category;
          return (
            <button
              key={category}
              type="button"
              onClick={() => setSelectedCategory(category)}
              className={cn(
                "cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-all",
                active
                  ? "border-foreground bg-foreground text-background shadow-xs"
                  : "border-border bg-background text-muted-foreground hover:border-foreground/30 hover:text-foreground",
              )}
            >
              {category}
              {count > 0 && <span className="ml-1 opacity-75">{count}</span>}
            </button>
          );
        })}
      </div>

      {/* 搜索与新建栏 */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search size={15} className="pointer-events-none absolute top-1/2 left-3 z-10 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索 SOP、关键词卡位、爆款拆解、客服话术、工作流或标签..."
            className="[&_input]:pl-8.5"
          />
        </div>
        <Button onClick={() => openCreateModal()}>
          <Plus size={15} />
          沉淀新知识文档
        </Button>
      </div>

      {/* 文档卡片列表 */}
      {filteredDocs.length > 0 ? (
        <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-2">
          {filteredDocs.map((doc) => {
            const versionCount = Array.isArray(doc.versions) ? doc.versions.length : 1;
            const latestSummary = doc.versions?.[0]?.summary || "持续迭代中";
            return (
              <div
                key={doc.id}
                onClick={() => {
                  setViewingDocId(doc.id);
                  setSelectedVersionIndex(0);
                }}
                className="group relative flex cursor-pointer flex-col rounded-2xl border bg-background p-4 shadow-xs/5 transition-all hover:-translate-y-0.5 hover:border-foreground/25 hover:shadow-md/10"
              >
                <div className="flex items-start justify-between gap-2">
                  <Badge variant="outline" size="sm" className="max-w-[70%] truncate">
                    {doc.category}
                  </Badge>
                  <span className="inline-flex items-center gap-1 rounded-md bg-primary/8 px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground">
                    <GitBranch size={11} />
                    {doc.currentVersion || "V1.0"}
                  </span>
                </div>

                <h3 className="mt-2.5 mb-1 font-heading text-base font-semibold tracking-tight text-foreground group-hover:text-primary">
                  {doc.title}
                </h3>

                <p className="mb-3 line-clamp-3 flex-1 text-xs leading-relaxed text-muted-foreground">
                  {doc.content}
                </p>

                <div className="rounded-lg bg-muted/50 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                  <span className="font-medium text-foreground/80">最新迭代：</span>
                  {latestSummary}
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 border-t pt-2.5 text-[11px] text-muted-foreground">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="grid size-4.5 place-items-center rounded text-[10px] font-bold text-white"
                      style={{ backgroundColor: getAuthorColor(doc.updatedBy || doc.createdBy) }}
                    >
                      {(doc.updatedBy || doc.createdBy || "?").slice(0, 1)}
                    </span>
                    <span>{doc.updatedBy || doc.createdBy}</span>
                    <span>·</span>
                    <span>{formatDateTimeShort(doc.updatedAt)}</span>
                  </div>
                  <div className="inline-flex items-center gap-1 font-medium text-foreground/75">
                    <History size={12} />
                    {versionCount} 版
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Frame>
          <FramePanel>
            <Empty className="py-12">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <BookOpen />
                </EmptyMedia>
                <EmptyTitle className="text-base">
                  {activeDocs.length === 0 ? "团队知识库已就绪，开始沉淀第一篇 SOP" : "当前筛选下暂无知识文档"}
                </EmptyTitle>
                <EmptyDescription>
                  支持沉淀各平台运营方法、关键词卡位、客服接待 SOP、销售话术、AI 视频工作流与 GitHub 开源项目，每次编辑自动保留完整版本历史（V1.0 → V1.1 → V2.0）。
                </EmptyDescription>
              </EmptyHeader>
              <Button onClick={() => openCreateModal()}>
                <Plus size={15} />
                新建第一篇知识文档
              </Button>
            </Empty>
          </FramePanel>
        </Frame>
      )}

      {/* 文档详情 + 版本时间轴弹窗 */}
      <Dialog open={Boolean(viewingDoc)} onOpenChange={(open) => !open && setViewingDocId(null)}>
        <DialogPopup className="max-w-4xl">
          {viewingDoc && activeVersionSnapshot && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{viewingDoc.category}</Badge>
                  <Badge variant="info" className="font-mono">
                    {activeVersionSnapshot.version}
                  </Badge>
                  {selectedVersionIndex === 0 ? (
                    <Badge variant="success">最新版本</Badge>
                  ) : (
                    <Badge variant="warning">历史快照</Badge>
                  )}
                </div>
                <DialogTitle className="mt-1.5 text-lg">{viewingDoc.title}</DialogTitle>
                <DialogDescription>
                  由 {activeVersionSnapshot.authorName} 更新于 {formatDateTimeShort(activeVersionSnapshot.createdAt)} · 迭代说明：{activeVersionSnapshot.summary}
                </DialogDescription>
              </DialogHeader>

              <DialogPanel className="grid gap-5 lg:grid-cols-[1fr_270px]">
                {/* 左侧正文 */}
                <div className="space-y-3">
                  <div className="rounded-xl border bg-muted/25 p-4 text-sm leading-7 whitespace-pre-wrap text-foreground">
                    {activeVersionSnapshot.content}
                  </div>
                  {activeVersionSnapshot.referenceUrl && (
                    <a
                      href={activeVersionSnapshot.referenceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border bg-background px-3 py-1.5 text-xs font-medium text-info-foreground hover:underline"
                    >
                      <ExternalLink size={13} />
                      参考链接：{activeVersionSnapshot.referenceUrl}
                    </a>
                  )}
                  {Array.isArray(viewingDoc.tags) && viewingDoc.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {viewingDoc.tags.map((tag) => (
                        <span key={tag} className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* 右侧版本时间轴 */}
                <div className="space-y-2.5 rounded-xl border bg-sidebar/70 p-3.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <History size={13} />
                      历史版本记录 ({viewedVersions.length})
                    </span>
                  </div>
                  <div className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
                    {viewedVersions.map((ver, index) => {
                      const isSelected = index === selectedVersionIndex;
                      return (
                        <button
                          key={ver.id || `${ver.version}-${index}`}
                          type="button"
                          onClick={() => setSelectedVersionIndex(index)}
                          className={cn(
                            "w-full cursor-pointer rounded-lg border p-2.5 text-left transition-all",
                            isSelected
                              ? "border-foreground bg-background shadow-xs"
                              : "border-transparent bg-background/60 hover:border-border hover:bg-background",
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-semibold text-foreground">
                              {ver.version}
                            </span>
                            <span className="text-[10px] text-muted-foreground">
                              {formatDateTimeShort(ver.createdAt)}
                            </span>
                          </div>
                          <p className="mt-1 mb-1 line-clamp-2 text-xs text-foreground/85">
                            {ver.summary || "更新文档"}
                          </p>
                          <div className="text-[11px] text-muted-foreground">
                            修改人：{ver.authorName}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </DialogPanel>

              <DialogFooter className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  variant="ghost"
                  className="text-destructive-foreground hover:bg-destructive/10"
                  onClick={() => handleDeleteDoc(viewingDoc)}
                >
                  <Trash2 size={14} />
                  移除文档
                </Button>
                <div className="flex items-center gap-2">
                  <Button variant="outline" onClick={() => setViewingDocId(null)}>
                    关闭
                  </Button>
                  <Button
                    onClick={() => {
                      const target = viewingDoc;
                      setViewingDocId(null);
                      openEditModal(target);
                    }}
                  >
                    <PenLine size={14} />
                    基于此文档迭代新版本
                  </Button>
                </div>
              </DialogFooter>
            </>
          )}
        </DialogPopup>
      </Dialog>

      {/* 新建 / 迭代版本弹窗 */}
      <Dialog open={editorOpen} onOpenChange={(open) => !open && setEditorOpen(false)}>
        <DialogPopup className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editingDoc ? `迭代版本 · ${editingDoc.title}` : "沉淀新知识文档"}</DialogTitle>
            <DialogDescription>
              {editingDoc
                ? `当前最新为 ${editingDoc.currentVersion || "V1.0"}，保存后将自动生成新的历史版本快照，旧版本完整保留。`
                : "团队成员均可共同补充与迭代，每次修改自动保留修改人、时间与版本历史。"}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveDoc}>
            <DialogPanel className="space-y-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1.5 sm:col-span-2">
                  <span className="text-xs font-medium text-muted-foreground">文档标题 *</span>
                  <Input
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="例如：客服接待 SOP / 小红书高意向关键词卡位打法"
                  />
                </label>

                <label className="grid gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">所属分类</span>
                  <select
                    className="coss-select"
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                  >
                    {KNOWLEDGE_CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="grid gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">版本号</span>
                  <Input
                    value={form.version}
                    onChange={(e) => setForm({ ...form, version: e.target.value })}
                    placeholder="例如：V1.0 / V1.1 / V2.0"
                  />
                </label>

                <label className="grid gap-1.5 sm:col-span-2">
                  <span className="text-xs font-medium text-muted-foreground">本次版本更新说明</span>
                  <Input
                    value={form.changeSummary}
                    onChange={(e) => setForm({ ...form, changeSummary: e.target.value })}
                    placeholder="例如：增加客户价格异议处理与成交跟进话术"
                  />
                </label>

                <label className="grid gap-1.5 sm:col-span-2">
                  <span className="text-xs font-medium text-muted-foreground">正文内容（支持分点/SOP 流程/提示词模板）*</span>
                  <Textarea
                    rows={8}
                    value={form.content}
                    onChange={(e) => setForm({ ...form, content: e.target.value })}
                    placeholder="写下可直接复用的操作步骤、话术、案例拆解或工作流..."
                  />
                </label>

                <label className="grid gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">关联文件 / GitHub / 飞书链接（可选）</span>
                  <Input
                    value={form.referenceUrl}
                    onChange={(e) => setForm({ ...form, referenceUrl: e.target.value })}
                    placeholder="https://"
                  />
                </label>

                <label className="grid gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">标签（逗号分隔，可选）</span>
                  <Input
                    value={form.tags}
                    onChange={(e) => setForm({ ...form, tags: e.target.value })}
                    placeholder="例如：小红书，转化，SOP"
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
              <Button type="button" variant="outline" onClick={() => setEditorOpen(false)}>
                取消
              </Button>
              <Button type="submit">
                <Sparkles size={14} />
                {editingDoc ? `发布 ${form.version || "新版本"}` : "保存文档"}
              </Button>
            </DialogFooter>
          </form>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
