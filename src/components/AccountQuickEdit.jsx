import React, { useState } from "react";
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogPopup, DialogPanel, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TEAM_BOARD_AREAS, matchesAccountArea, normalizeSocialAccount, SOCIAL_ACCOUNT_STATUSES } from "../team-board";
import { persistSocialAccount } from "../persistAccount";

export default function AccountQuickEdit({ areaId, accounts, setAccounts, members, currentMember, close, manage }) {
  const area = TEAM_BOARD_AREAS.find(a => a.id === areaId);
  const options = accounts.filter(a => !a.deletedAt).map(normalizeSocialAccount)
    .filter(a => !area || matchesAccountArea(a, area));
  const [original, setOriginal] = useState(() => options[0]);
  const [draft, setDraft] = useState(original);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const latest = options.find(a => a.id === original?.id);
  const stale = original && (!latest || latest.revision !== original.revision || latest.updatedAt !== original.updatedAt);
  const dirty = original && ["name", "owner", "status", "positioning", "currentFollowers"]
    .some(key => String(draft[key]) !== String(original[key]));
  const field = key => ({
    value: draft[key],
    onChange: event => setDraft({ ...draft, [key]: event.target.value }),
  });
  function reset(account) {
    setOriginal(account);
    setDraft(account);
    setError("");
  }
  async function save(event) {
    event.preventDefault();
    if (!dirty || stale || saving) return;
    const currentFollowers = Number(draft.currentFollowers);
    if (!draft.name.trim()) return setError("请填写账号名称");
    if (!Number.isSafeInteger(currentFollowers) || currentFollowers < 0 || draft.currentFollowers === "")
      return setError("粉丝数须为非负整数");
    const now = new Date().toISOString();
    setSaving(true);
    try {
      await persistSocialAccount(setAccounts, currentMember, {
        ...latest, name: draft.name.trim(), positioning: draft.positioning.trim(),
        status: draft.status, owner: draft.owner, currentFollowers, updatedAt: now,
        metricsUpdatedAt: currentFollowers === latest.currentFollowers ? latest.metricsUpdatedAt : now,
      }, original.revision);
      close();
    } catch {
      setError("同步失败，请检查账号管理中的记录。");
      setSaving(false);
    }
  }
  return <Dialog open onOpenChange={open => !open && !saving && close()}>
    <DialogPopup className="max-w-lg max-h-[90dvh]">
      <DialogHeader>
        <DialogTitle>{area?.name || "自有流量中心"} · 快捷编辑</DialogTitle>
        <DialogDescription>修改账号后自动汇总粉丝和运营账号。推进和成交由原始记录统计。</DialogDescription>
      </DialogHeader>
      {!original ? <DialogPanel className="grid gap-4">
        <p>尚未登记账号</p><Button onClick={manage}>去账号管理登记</Button>
      </DialogPanel> : <form className="flex min-h-0 flex-col" onSubmit={save}>
        <DialogPanel className="grid gap-4 text-sm">
          <label className="grid gap-1">选择账号
            <select className="coss-select" disabled={dirty || saving} value={original.id}
              onChange={e => reset(options.find(a => String(a.id) === e.target.value))}>
              {options.map(a => <option key={a.id} value={a.id}>{a.platform} · {a.name} · {a.owner || "待分配"}</option>)}
            </select>
          </label>
          <label className="grid gap-1">账号名称<Input required {...field("name")} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1">当前粉丝<Input required type="number" min="0" step="1" {...field("currentFollowers")} /></label>
            <label className="grid gap-1">账号状态<select className="coss-select" {...field("status")}>
              {SOCIAL_ACCOUNT_STATUSES.map(s => <option key={s.value}>{s.value}</option>)}
            </select></label>
          </div>
          <label className="grid gap-1">负责人<select className="coss-select" {...field("owner")}>
            <option value="">待分配</option>
            {[...new Set([...members.map(m => m.name), original.owner])].filter(Boolean).map(name => <option key={name}>{name}</option>)}
          </select></label>
          <label className="grid gap-1">账号定位<Input {...field("positioning")} /></label>
          {(stale || error) && <p role="alert" className="text-red-500">{stale ? "账号已变更，请关闭后重新打开。" : error}</p>}
        </DialogPanel>
        <DialogFooter className="shrink-0 flex-row justify-end px-3">
          <Button type="button" variant="outline" onClick={close}>取消</Button>
          <Button type="button" variant="outline" disabled={!dirty || saving} onClick={()=>reset(original)}>重置</Button>
          <Button type="submit" disabled={!dirty || stale || saving}>保存修改</Button>
        </DialogFooter>
      </form>}
    </DialogPopup>
  </Dialog>;
}
