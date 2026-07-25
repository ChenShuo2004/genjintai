import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  AlertCircle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Clock3,
  ExternalLink,
  FileText,
  HelpCircle,
  History,
  Home,
  Instagram,
  LayoutDashboard,
  Link2,
  LockKeyhole,
  Menu,
  MessageCircle,
  MoreHorizontal,
  PenLine,
  Plus,
  Search,
  Send,
  Settings,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  Users,
  X,
  Zap,
} from "lucide-react";
import "./styles.css";

const members = [
  {
    id: 1,
    name: "火华",
    initials: "火",
    color: "#d36c47",
    projects: ["自媒体", "团队系统"],
    work: "确认跟进台首页结构，整理第一版填写字段",
    result: "完成产品框架判断，进入可点击原型阶段",
    tomorrow: "测试填写流程，删掉没有价值的字段",
    status: "进行中",
    progress: 72,
    time: "18:42",
  },
  {
    id: 2,
    name: "麦橙",
    initials: "麦",
    color: "#627c69",
    projects: ["冥想知识地图"],
    work: "整理呼吸练习相关资料，校对知识节点",
    result: "确认 12 个节点关系，补充 4 个来源",
    tomorrow: "完成第二层分类并交叉检查",
    status: "已完成",
    progress: 100,
    time: "18:16",
  },
  {
    id: 3,
    name: "佳昌",
    initials: "佳",
    color: "#6b7f9f",
    projects: ["小红书"],
    work: "复盘近 7 天封面表现，调整选题表达",
    result: "产出 3 版封面方向，发布 1 篇图文",
    tomorrow: "观察发布后 24 小时数据",
    status: "等待反馈",
    progress: 64,
    time: "17:55",
    blocker: "需要确认下一批内容是否统一使用人物封面",
    help: "需要团队确认",
    owner: "火华",
  },
  {
    id: 4,
    name: "大昌",
    initials: "大",
    color: "#a26e55",
    projects: ["车机", "产品开发"],
    work: "测试语音入口与驾驶场景下的操作路径",
    result: "记录 6 个高频误触点，提交交互修改建议",
    tomorrow: "和开发确认修改优先级",
    status: "进行中",
    progress: 58,
    time: "17:21",
  },
  {
    id: 5,
    name: "小昌",
    initials: "小",
    color: "#7a6e91",
    projects: ["产品开发"],
    work: "联调内容录入和历史记录接口",
    result: "录入流程已通，历史筛选仍有异常",
    tomorrow: "修复日期筛选并补充空状态",
    status: "进行中",
    progress: 81,
    time: "16:48",
    blocker: "测试环境偶发丢失草稿，暂时无法稳定复现",
    help: "自己处理中",
    owner: "小昌",
  },
  {
    id: 6,
    name: "阿宝",
    initials: "宝",
    color: "#ad8450",
    projects: ["店铺"],
    work: "更新商品详情并检查咨询话术",
    result: "完成 8 个商品页面更新，新增 2 条问答",
    tomorrow: "整理本周咨询中的重复问题",
    status: "已完成",
    progress: 100,
    time: "16:32",
  },
  {
    id: 7,
    name: "陈硕",
    initials: "陈",
    color: "#69858a",
    projects: ["知识库"],
    work: "草稿已保存，尚未提交完整进展",
    result: "—",
    tomorrow: "—",
    status: "草稿",
    progress: 35,
    time: "15:06",
  },
  {
    id: 8,
    name: "清源",
    initials: "清",
    color: "#989b97",
    projects: [],
    work: "今天还没有提交进度",
    result: "—",
    tomorrow: "—",
    status: "未填写",
    progress: 0,
    time: "—",
  },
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

const formatDateKey = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const formatTime = (date) =>
  date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });

const formatDisplayDate = (date) => {
  const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 · ${weekdays[date.getDay()]}`;
};

const dailyEntryKey = (memberId, dateKey) => `daily-entry:${memberId}:${dateKey}`;

const readDailyEntry = (memberId, dateKey) => {
  try {
    const stored = window.localStorage.getItem(dailyEntryKey(memberId, dateKey));
    return stored ? JSON.parse(stored) : null;
  } catch {
    return null;
  }
};

const socialData = [
  {
    key: "x",
    name: "X / Twitter",
    short: "𝕏",
    color: "#252825",
    posts: 3,
    exposure: "48,260",
    engagement: "1,842",
    followers: 38,
    delta: 12.4,
    owners: ["火", "麦"],
  },
  {
    key: "red",
    name: "小红书",
    short: "RED",
    color: "#d4564f",
    posts: 2,
    exposure: "63,890",
    engagement: "3,206",
    followers: 76,
    delta: 24.8,
    owners: ["佳", "火", "宝"],
  },
  {
    key: "douyin",
    name: "抖音",
    short: "抖",
    color: "#536f73",
    posts: 2,
    exposure: "12,410",
    engagement: "982",
    followers: 17,
    delta: -6.2,
    owners: ["大", "小"],
  },
];

const historyRows = [
  { date: "07月25日", member: "火华", project: "团队系统", result: "确认首页结构并进入原型阶段", social: "发布 1 条 · 曝光 18,420", state: "已提交" },
  { date: "07月25日", member: "佳昌", project: "小红书", result: "产出 3 版封面方向", social: "发布 1 篇 · 曝光 31,250", state: "已提交" },
  { date: "07月24日", member: "麦橙", project: "冥想知识地图", result: "补齐呼吸练习资料来源", social: "未填写平台数据", state: "已提交" },
  { date: "07月24日", member: "大昌", project: "车机", result: "完成第一轮车内语音测试", social: "发布 1 条 · 播放 8,980", state: "已提交" },
  { date: "07月23日", member: "火华", project: "自媒体", result: "确认本周内容主题", social: "发布 2 条 · 曝光 42,700", state: "已提交" },
];

const SOCIAL_ACCOUNT_STORAGE_KEY = "genjintai-social-accounts";
const socialAccountPlatforms = ["X / Twitter", "小红书", "抖音", "视频号", "B站", "公众号"];
const initialSocialAccounts = [
  { id: "account-x-1", platform: "X / Twitter", name: "团队主账号", owner: "火华", url: "https://x.com/", isExample: true },
  { id: "account-red-1", platform: "小红书", name: "内容实验账号", owner: "佳昌", url: "https://www.xiaohongshu.com/", isExample: true },
  { id: "account-douyin-1", platform: "抖音", name: "产品观察账号", owner: "大昌", url: "https://www.douyin.com/", isExample: true },
];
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
    if (!stored) return initialSocialAccounts;
    const exampleIds = new Set(initialSocialAccounts.map((account) => account.id));
    return JSON.parse(stored).map((account) =>
      exampleIds.has(account.id) ? { ...account, isExample: true } : account
    );
  } catch {
    return initialSocialAccounts;
  }
};

const numberValue = (value) => Number(value || 0);

const formatEntryTime = (timestamp) => {
  if (!timestamp) return "—";
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? "—" : formatTime(date);
};

const buildDashboardMembers = (entries) =>
  members.map((member) => {
    const entry = entries.find((record) => String(record.memberId) === String(member.id));
    if (!entry) {
      return {
        ...member,
        work: "今天还没有提交进度",
        result: "—",
        tomorrow: "—",
        status: "未填写",
        progress: 0,
        time: "—",
        blocker: undefined,
      };
    }
    const isSubmitted = entry.submissionStatus === "submitted";
    const helper = members.find((item) => String(item.id) === String(entry.blockerAssigneeId));
    return {
      ...member,
      work: isSubmitted
        ? entry.deliveries?.filter(Boolean).join("；") || "今天没有填写交付"
        : "草稿已保存，尚未提交今日进度",
      result: isSubmitted ? entry.discovery || "—" : "—",
      tomorrow: isSubmitted ? entry.tomorrowPlan || "—" : "—",
      status: isSubmitted ? "已提交" : "草稿",
      progress: isSubmitted ? 100 : 35,
      time: formatEntryTime(entry.updatedAt),
      blocker:
        isSubmitted && entry.blockerType !== "none"
          ? entry.blockerDescription
          : undefined,
      help:
        entry.blockerType === "team" ? "需要团队协助" : "自己处理中",
      owner: helper?.name || member.name,
      helper,
      entry,
    };
  });

const buildSocialSummary = (entries) => {
  const accounts = readSocialAccounts();
  return socialData.map((platform) => {
    let posts = 0;
    let exposure = 0;
    let engagement = 0;
    let followers = 0;
    const owners = new Set();
    const accountIds = new Set();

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
    };
  });
};

const statusClass = {
  进行中: "blue",
  已完成: "green",
  已提交: "green",
  等待反馈: "amber",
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
    { id: "history", label: "历史记录", icon: History },
    { id: "socialAccounts", label: "自媒体账户", icon: Link2 },
  ].filter((item) => !(currentMember.isObserver && item.id === "entry"));
  const future = [
    { label: "项目跟进", icon: Target },
    { label: "信息跟进", icon: Sparkles },
    { label: "用户反馈", icon: MessageCircle },
    { label: "周期复盘", icon: BarChart3 },
  ];
  return (
    <>
      {mobileOpen && <button className="mobile-scrim" onClick={() => setMobileOpen(false)} aria-label="关闭导航" />}
      <aside className={`sidebar ${mobileOpen ? "open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">
            <CircleDot size={18} strokeWidth={2.4} />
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
                {item.id === "entry" && <i className="nav-dot" />}
              </button>
            );
          })}
        </nav>

        <div className="side-label future-title">后续能力</div>
        <nav className="nav-list future-nav">
          {future.map((item) => {
            const Icon = item.icon;
            return (
              <button key={item.label} disabled>
                <Icon size={17} />
                <span>{item.label}</span>
                <LockKeyhole size={13} className="lock" />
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
            {currentMember.isObserver && <span>查看与维护</span>}
            <button onClick={onSwitchMember}>切换成员</button>
          </div>
          <MoreHorizontal size={17} />
        </div>
      </aside>
    </>
  );
}

function Topbar({ page, setMobileOpen, currentMember, currentEntry }) {
  const [currentDate, setCurrentDate] = useState(new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setCurrentDate(new Date()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const titles = {
    dashboard: "今日总览",
    entry: "填写进度",
    history: "历史记录",
    socialAccounts: "自媒体账户",
  };
  const entryState =
    currentMember.isObserver
      ? "查看与维护"
      : currentEntry?.submissionStatus === "submitted"
        ? "今日已提交"
        : "今日未提交";
  const isSubmitted = currentEntry?.submissionStatus === "submitted";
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
        <span className="date-pill"><CalendarDays size={15} /> {formatDisplayDate(currentDate)}</span>
        <span className={`save-state ${!isSubmitted ? "not-started" : ""} ${currentMember.isObserver ? "observer-state" : ""}`}>
          {currentMember.isObserver ? <Settings size={15} /> : isSubmitted ? <CheckCircle2 size={15} /> : <Clock3 size={15} />} {entryState}
        </span>
        <button className="icon-button" aria-label="通知"><Bell size={18} /><i /></button>
        <Avatar member={currentMember} small />
      </div>
    </header>
  );
}

function StatCard({ label, value, suffix, note, icon: Icon, accent, trend }) {
  return (
    <article className={`stat-card ${accent ? "stat-accent" : ""}`}>
      <div className="stat-head">
        <span>{label}</span>
        <span className="stat-icon"><Icon size={17} /></span>
      </div>
      <div className="stat-value">{value}<small>{suffix}</small></div>
      <div className="stat-note">
        {trend === "up" && <ArrowUpRight size={14} />}
        {trend === "down" && <ArrowDownRight size={14} />}
        {note}
      </div>
    </article>
  );
}

function MemberRow({ member, onOpen }) {
  return (
    <button className={`member-row ${member.status === "未填写" ? "unsubmitted" : ""}`} onClick={() => onOpen(member)}>
      <div className="member-person">
        <Avatar member={member} />
        <div>
          <strong>{member.name}</strong>
          <span>{member.projects.length ? member.projects.join(" · ") : "尚未选择项目"}</span>
        </div>
      </div>
      <div className="member-main">
        <p>{member.work}</p>
        <span><Check size={14} /> {member.result}</span>
      </div>
      <div className="member-tomorrow">
        <span>明日动作</span>
        <p>{member.tomorrow}</p>
      </div>
      <div className="member-state">
        <span className={`status ${statusClass[member.status]}`}>{member.status}</span>
        <div className="progress-line"><i style={{ width: `${member.progress}%` }} /></div>
        <small>{member.time}</small>
      </div>
      <ChevronRight size={17} className="row-chevron" />
    </button>
  );
}

function SocialCard({ item }) {
  return (
    <article className="social-card">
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
        <span>{item.owners.length ? `${item.owners.length} 位成员已提交` : "今天还没有提交数据"}</span>
        <ChevronRight size={15} />
      </div>
    </article>
  );
}

function BlockerItem({ member }) {
  return (
    <article className="blocker-item">
      <div className="blocker-top">
        <Avatar member={member} small />
        <div><strong>{member.name} 提出了一个卡点</strong><span>{member.help}</span></div>
        {member.helper ? (
          <span className="blocker-helper" title={`需要 ${member.helper.name} 协助`}>
            <Avatar member={member.helper} small />
            <i>{member.helper.name}</i>
          </span>
        ) : (
          <span className="help">自己处理</span>
        )}
      </div>
      <p>{member.blocker}</p>
      <div className="blocker-foot">
        <span><Clock3 size={13} /> 今日提交</span>
        <span>{member.helper ? `需要 ${member.helper.name} 一起处理` : "由本人继续处理"}</span>
      </div>
    </article>
  );
}

function Dashboard({ setPage, openMember, currentMember, todayEntries }) {
  const [filter, setFilter] = useState("全部");
  const submittedEntries = useMemo(
    () => todayEntries.filter((entry) => entry.submissionStatus === "submitted"),
    [todayEntries]
  );
  const dashboardMembers = useMemo(
    () => buildDashboardMembers(todayEntries),
    [todayEntries]
  );
  const blockerMembers = dashboardMembers.filter((member) => member.blocker);
  const teamBlockerCount = blockerMembers.filter((member) => member.helper).length;
  const socialSummary = useMemo(
    () => buildSocialSummary(submittedEntries),
    [submittedEntries]
  );
  const totalExposure = socialSummary.reduce((sum, item) => sum + item.exposureValue, 0);
  const submittedPercentage = Math.round((submittedEntries.length / members.length) * 100);
  const filledSocialAccounts = socialSummary.reduce((sum, item) => sum + item.accountCount, 0);
  const filtered = useMemo(() => {
    if (filter === "全部") return dashboardMembers;
    if (filter === "有卡点") return dashboardMembers.filter((member) => member.blocker);
    if (filter === "未提交") return dashboardMembers.filter((member) => member.status !== "已提交");
    return dashboardMembers;
  }, [dashboardMembers, filter]);
  return (
    <div className="page dashboard-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow"><span /> SATURDAY · 07 / 25</div>
          <h1>今天，团队推进到了这里</h1>
          <p>先看结果和卡点，再决定下一步需要谁介入。</p>
        </div>
        {currentMember.isObserver ? (
          <span className="observer-badge"><Settings size={16} /> 查看与维护视角</span>
        ) : (
          <button className="primary-button" onClick={() => setPage("entry")}><PenLine size={17} /> 填写今日进度</button>
        )}
      </div>

      <section className="stats-grid stats-grid-three">
        <StatCard
          label="已提交成员"
          value={submittedEntries.length}
          suffix={`/ ${members.length}`}
          note={`${submittedPercentage}% 已完成填写`}
          icon={Users}
        />
        <StatCard
          label="需要处理的卡点"
          value={blockerMembers.length}
          suffix="个"
          note={teamBlockerCount ? `其中 ${teamBlockerCount} 个已指定协助人` : "暂无需要成员协助的卡点"}
          icon={AlertCircle}
          accent
        />
        <StatCard
          label="今日总曝光"
          value={totalExposure.toLocaleString("zh-CN")}
          suffix="次"
          note={`${filledSocialAccounts} 个账户已提交数据`}
          icon={TrendingUp}
        />
      </section>

      <section className="section-card progress-section">
        <div className="section-heading">
          <div><h2>团队今日进度</h2><p>结果在前，过程在后。点击成员查看完整记录。</p></div>
          <div className="segmented">
            {["全部", "有卡点", "未提交"].map((name) => (
              <button key={name} className={filter === name ? "active" : ""} onClick={() => setFilter(name)}>{name}</button>
            ))}
          </div>
        </div>
        <div className="member-labels">
          <span>成员 / 项目</span><span>今天推进与结果</span><span>明日动作</span><span>状态</span>
        </div>
        <div className="member-list">
          {filtered.map((member) => <MemberRow key={member.id} member={member} onOpen={openMember} />)}
        </div>
      </section>

      <div className="bottom-grid">
        <section className="section-card">
          <div className="section-heading compact">
            <div><h2>今日自媒体数据</h2><p>只展示今天发生的变化</p></div>
            <button className="text-button">查看明细 <ArrowRight size={15} /></button>
          </div>
          <div className="social-list">
            {socialSummary.map((item) => <SocialCard key={item.key} item={item} />)}
          </div>
        </section>
        <section className="section-card blockers-section">
          <div className="section-heading compact">
            <div><h2>需要处理的卡点</h2><p>卡点不会埋在日报里</p></div>
            <span className="blocker-count">{blockerMembers.length}</span>
          </div>
          {blockerMembers.length ? (
            <>
              <div className="blocker-list">
                {blockerMembers.map((member) => <BlockerItem key={member.id} member={member} />)}
              </div>
              <button className="all-blockers">查看全部卡点 <ArrowRight size={15} /></button>
            </>
          ) : (
            <div className="blocker-empty"><CheckCircle2 size={20} /><strong>今天还没有提交卡点</strong></div>
          )}
        </section>
      </div>
    </div>
  );
}

function Entry({ setPage, currentMember, onEntryChange }) {
  const now = new Date();
  const todayKey = formatDateKey(now);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = formatDateKey(yesterday);
  const storedTodayEntry = readDailyEntry(currentMember.id, todayKey);
  const storedYesterdayEntry = readDailyEntry(currentMember.id, yesterdayKey);
  const fallbackDeliveries =
    currentMember.status === "未填写" ? [""] : [currentMember.work];
  const fallbackTomorrow =
    currentMember.tomorrow === "—" ? "" : currentMember.tomorrow;
  const yesterdayPlan =
    storedYesterdayEntry?.tomorrowPlan?.trim() ||
    (fallbackTomorrow
      ? fallbackTomorrow
      : "昨天没有留下需要继续推进的事项。");

  const [availableSocialAccounts] = useState(readSocialAccounts);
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
  const [validationError, setValidationError] = useState("");
  const [items, setItems] = useState(
    storedTodayEntry?.deliveries?.length ? storedTodayEntry.deliveries : fallbackDeliveries
  );
  const [discovery, setDiscovery] = useState(storedTodayEntry?.discovery || "");
  const [blocker, setBlocker] = useState(storedTodayEntry?.blockerType || "none");
  const [blockerDescription, setBlockerDescription] = useState(
    storedTodayEntry?.blockerDescription || ""
  );
  const [blockerAssigneeId, setBlockerAssigneeId] = useState(
    storedTodayEntry?.blockerAssigneeId || ""
  );
  const [tomorrowPlan, setTomorrowPlan] = useState(
    storedTodayEntry?.tomorrowPlan ?? fallbackTomorrow
  );
  const [previousPlanAdvanced, setPreviousPlanAdvanced] = useState(
    storedTodayEntry?.previousPlanAdvanced || false
  );
  const [socialMetrics, setSocialMetrics] = useState(
    storedTodayEntry?.socialMetrics || {}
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

  const createEntryRecord = (submissionStatus = "draft") => ({
    version: 3,
    memberId: currentMember.id,
    memberName: currentMember.name,
    date: todayKey,
    deliveries: items,
    discovery,
    blockerType: blocker,
    blockerDescription: blocker === "none" ? "" : blockerDescription,
    blockerAssigneeId: blocker === "team" ? blockerAssigneeId : "",
    tomorrowPlan,
    previousPlanAdvanced,
    socialMetrics,
    submissionStatus,
    updatedAt: new Date().toISOString(),
  });

  const persistEntry = (submissionStatus = "draft") => {
    const record = createEntryRecord(submissionStatus);
    window.localStorage.setItem(
      dailyEntryKey(currentMember.id, todayKey),
      JSON.stringify(record)
    );
    onEntryChange(record);
    return record;
  };

  const doSave = () => {
    persistEntry("draft");
    setValidationError("");
    setSaved(true);
    setTimeout(() => setSaved(false), 2200);
  };

  const doSubmit = () => {
    const hasDelivery = items.some((item) => item.trim());
    const blockerIsComplete = blocker === "none" || blockerDescription.trim();
    const helperIsComplete = blocker !== "team" || blockerAssigneeId;
    if (!hasDelivery || !discovery.trim() || !tomorrowPlan.trim() || !blockerIsComplete || !helperIsComplete) {
      setValidationError("请先补全今天的交付、最大发现、卡点内容、协助成员和明日计划。");
      return;
    }
    persistEntry("submitted");
    setValidationError("");
    setSubmitted(true);
    setTimeout(() => {
      setPage("dashboard");
      setSubmitted(false);
    }, 1200);
  };
  return (
    <div className="page entry-page">
      {(saved || submitted) && (
        <div className="toast"><CheckCircle2 size={18} /> {submitted ? "今日进度已更新，正在返回首页" : "草稿已保存"}</div>
      )}
      <div className="page-heading entry-heading">
        <div>
          <div className="eyebrow"><span /> DAILY CHECK-IN</div>
          <h1>今天实际发生了什么？</h1>
        </div>
      </div>

      <section className="yesterday-callout">
        <div className="yesterday-icon"><ArrowRight size={19} /></div>
        <div>
          <span>昨天计划继续做</span>
          <strong>{yesterdayPlan}</strong>
        </div>
        <label className={`previous-plan-check ${previousPlanAdvanced ? "checked" : ""}`}>
          <input
            type="checkbox"
            checked={previousPlanAdvanced}
            onChange={(event) => setPreviousPlanAdvanced(event.target.checked)}
          />
          <i>{previousPlanAdvanced && <Check size={13} />}</i>
          <span>{previousPlanAdvanced ? "今天已推进" : "今天是否推进？"}</span>
        </label>
      </section>

      <div className="entry-layout">
        <main className="form-card">
          <div className="form-title">
            <span className="step-mark">01</span>
            <div><h2>工作进展</h2><p>写清楚结果，比罗列动作更重要。</p></div>
          </div>

          <div className="field">
            <label>今天交付了什么 <em>必填</em></label>
            <div className="work-items">
              {items.map((item, index) => (
                <div className="work-input" key={`${item}-${index}`}>
                  <span>{index + 1}</span>
                  <input value={item} onChange={(e) => setItems(items.map((v, i) => i === index ? e.target.value : v))} />
                  <button onClick={() => setItems(items.filter((_, i) => i !== index))}><X size={15} /></button>
                </div>
              ))}
            </div>
            <button className="add-row" onClick={() => setItems([...items, ""])}><Plus size={15} /> 添加一条交付</button>
          </div>

          <div className="field">
            <label>今天最大的发现 <em>必填</em></label>
            <textarea
              value={discovery}
              onChange={(event) => setDiscovery(event.target.value)}
              placeholder="今天有什么新的判断、规律或认知？"
            />
          </div>

          <div className="field">
            <label>今天有没有遇到卡点？</label>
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
          <div className="form-title">
            <span className="step-mark">02</span>
            <div><h2>自媒体数据</h2><p>只填今天运营的平台。</p></div>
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
              <strong>选择今天运营的账户</strong>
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
                    <span><strong>{account.name}</strong><small>{account.platform}{account.isExample ? " · 示例数据" : ""}</small></span>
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
              <span><Sparkles size={15} /> {activePlatform.name} 今日合计</span>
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
        <div><button className="secondary-button" onClick={doSave}>保存草稿</button><button className="primary-button" onClick={doSubmit}><Send size={16} /> 更新今日进度</button></div>
      </div>
    </div>
  );
}

function MemberLogin({ onLogin }) {
  const [name, setName] = useState("");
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
    <main className="login-page">
      <section className="login-brand-panel">
        <div className="login-brand">
          <div className="brand-mark"><CircleDot size={18} strokeWidth={2.4} /></div>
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
          <h2>先告诉我你是谁</h2>
          <p>不需要账号和密码，填写团队里使用的名字即可进入。</p>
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
          {error && <span className="login-error"><AlertCircle size={14} /> {error}</span>}
          <button className="primary-button login-button" type="submit">
            进入我的填写页 <ArrowRight size={16} />
          </button>
          <div className="member-hint">
            <span>需要填写进度的成员</span>
            <div>
              {members.map((member) => (
                <button
                  type="button"
                  key={member.id}
                  className={name === member.name ? "selected" : ""}
                  aria-pressed={name === member.name}
                  onClick={() => {
                    setName(member.name);
                    setError("");
                  }}
                >
                  <Avatar member={member} small />
                  {member.name}
                  {name === member.name && <Check size={13} />}
                </button>
              ))}
            </div>
            <button
              type="button"
              className={`observer-choice ${name === observerMember.name ? "selected" : ""}`}
              aria-pressed={name === observerMember.name}
              onClick={() => {
                setName(observerMember.name);
                setError("");
              }}
            >
              <Avatar member={observerMember} small />
              <span><strong>思考中</strong><small>查看仪表盘并维护记录，不参与每日填写</small></span>
              {name === observerMember.name ? <Check size={14} /> : <Settings size={14} />}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}

function SocialAccountsPage() {
  const [accounts, setAccounts] = useState(readSocialAccounts);
  const [query, setQuery] = useState("");
  const [platformFilter, setPlatformFilter] = useState("全部平台");
  const [ownerFilter, setOwnerFilter] = useState("全部成员");
  const [showForm, setShowForm] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState({
    platform: socialAccountPlatforms[0],
    name: "",
    owner: members[0].name,
    url: "",
  });

  useEffect(() => {
    window.localStorage.setItem(SOCIAL_ACCOUNT_STORAGE_KEY, JSON.stringify(accounts));
  }, [accounts]);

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

  const addAccount = (event) => {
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
    setAccounts((current) => [
      ...current,
      {
        id: `account-${Date.now()}`,
        platform: form.platform,
        name,
        owner: form.owner,
        url: normalizedUrl,
      },
    ]);
    setForm({ platform: socialAccountPlatforms[0], name: "", owner: members[0].name, url: "" });
    setFormError("");
    setShowForm(false);
  };

  const removeAccount = (account) => {
    if (window.confirm(`确认删除“${account.name}”吗？`)) {
      setAccounts((current) => current.filter((item) => item.id !== account.id));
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
        <button className="primary-button" onClick={() => setShowForm((current) => !current)}>
          {showForm ? <X size={16} /> : <Plus size={16} />}
          {showForm ? "取消添加" : "添加账户"}
        </button>
      </div>

      <section className="account-overview">
        <div><span>账户总数</span><strong>{accounts.length}</strong><small>个账户</small></div>
        <div><span>覆盖平台</span><strong>{platformCount}</strong><small>个平台</small></div>
        <div><span>账户负责人</span><strong>{ownerCount}</strong><small>位成员</small></div>
        <p><Link2 size={17} /> 账户入口统一维护后，成员可以从这里直接前往对应平台。</p>
      </section>

      {showForm && (
        <form className="account-form section-card" onSubmit={addAccount}>
          <div className="account-form-head">
            <div><strong>添加一个自媒体账户</strong><span>四项信息会保存在当前浏览器中。</span></div>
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
            <button className="primary-button" type="submit">保存账户</button>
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
            <span>平台</span><span>账户名称</span><span>所属人</span><span>账户链接</span><span />
          </div>
          {filteredAccounts.length > 0 ? filteredAccounts.map((account) => {
            const owner = members.find((member) => member.name === account.owner) || members[0];
            return (
              <div className="account-row" key={account.id}>
                <span><i className={`account-platform platform-${account.platform.replace(/[^a-zA-Z]/g, "").toLowerCase() || "cn"}`}>{account.platform === "X / Twitter" ? "𝕏" : account.platform.slice(0, 1)}</i>{account.platform}</span>
                <strong className="account-name">{account.name}{account.isExample && <small>示例数据</small>}</strong>
                <span className="account-owner"><Avatar member={owner} small />{account.owner}</span>
                <a href={account.url} target="_blank" rel="noreferrer">
                  <span>{account.url.replace(/^https?:\/\//, "").replace(/\/$/, "")}</span>
                  <ExternalLink size={14} />
                </a>
                <button className="account-delete" onClick={() => removeAccount(account)} aria-label={`删除${account.name}`}>
                  <Trash2 size={15} />
                </button>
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

function HistoryPage({ openMember }) {
  return (
    <div className="page history-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow"><span /> HISTORY</div>
          <h1>回看真实发生过的变化</h1>
          <p>不是归档日报，而是找到项目如何一步步走到今天。</p>
        </div>
        <button className="secondary-button"><FileText size={16} /> 导出记录</button>
      </div>
      <section className="history-summary">
        <div><span>本周记录</span><strong>31</strong><small>条</small></div>
        <div><span>产生结果</span><strong>76</strong><small>项</small></div>
        <div><span>已解决卡点</span><strong>9</strong><small>/ 12</small></div>
        <p>过去 7 天，团队最明显的变化是：<strong>从记录“做了什么”，逐渐转向记录“产生了什么结果”。</strong></p>
      </section>
      <section className="section-card history-card">
        <div className="history-tools">
          <div className="search-box"><Search size={16} /><input placeholder="搜索结果、项目或成员" /></div>
          <button>最近 7 天 <ChevronDown size={15} /></button>
          <button>全部成员 <ChevronDown size={15} /></button>
          <button>全部项目 <ChevronDown size={15} /></button>
        </div>
        <div className="history-table">
          <div className="history-head"><span>日期</span><span>成员 / 项目</span><span>当天产生的结果</span><span>自媒体数据</span><span>状态</span><span /></div>
          {historyRows.map((row, index) => {
            const member = members.find((m) => m.name === row.member) || members[0];
            return (
              <button className="history-row" key={`${row.date}-${index}`} onClick={() => openMember(member)}>
                <span>{row.date}</span>
                <span className="history-person"><Avatar member={member} small /><i><strong>{row.member}</strong><small>{row.project}</small></i></span>
                <span>{row.result}</span>
                <span>{row.social}</span>
                <span><i className="status green">{row.state}</i></span>
                <ChevronRight size={16} />
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function MemberDrawer({ member, onClose, currentMember }) {
  if (!member) return null;
  return (
    <>
      <button className="drawer-scrim" onClick={onClose} aria-label="关闭详情" />
      <aside className="drawer">
        <div className="drawer-head">
          <span>今日进度详情</span>
          <button onClick={onClose}><X size={19} /></button>
        </div>
        <div className="drawer-person">
          <Avatar member={member} />
          <div><h2>{member.name}</h2><p>{member.projects.join(" · ") || "未选择项目"}</p></div>
          <span className={`status ${statusClass[member.status]}`}>{member.status}</span>
        </div>
        <div className="drawer-meta">
          <span><CalendarDays size={14} /> 2026年7月25日</span>
          <span><Clock3 size={14} /> {member.time} 更新</span>
        </div>
        <div className="drawer-section">
          <label>今天主要推进</label>
          <p>{member.work}</p>
        </div>
        <div className="drawer-section result">
          <label><CheckCircle2 size={14} /> 今天产生的结果</label>
          <p>{member.result}</p>
        </div>
        <div className="drawer-section">
          <label>当前进度</label>
          <div className="drawer-progress"><i><span style={{ width: `${member.progress}%` }} /></i><strong>{member.progress}%</strong></div>
        </div>
        {member.blocker && (
          <div className="drawer-section blocker">
            <label><AlertCircle size={14} /> 当前卡点</label>
            <p>{member.blocker}</p>
            <span>{member.help} · 跟进人：{member.owner}</span>
          </div>
        )}
        <div className="drawer-section tomorrow">
          <label><ArrowRight size={14} /> 明日动作</label>
          <p>{member.tomorrow}</p>
        </div>
        {currentMember.isObserver ? (
          <>
            <button className="primary-button drawer-action" disabled>编辑记录（待数据接通） <Settings size={16} /></button>
            <p className="observer-edit-note">你拥有记录维护权限。正式编辑将在数据保存功能接通后启用。</p>
          </>
        ) : (
          <button className="primary-button drawer-action">进入完整记录 <ArrowRight size={16} /></button>
        )}
      </aside>
    </>
  );
}

function App() {
  const [currentMember, setCurrentMember] = useState(() => {
    const savedMemberId = window.localStorage.getItem(MEMBER_STORAGE_KEY);
    return loginProfiles.find((member) => String(member.id) === savedMemberId) || null;
  });
  const [page, setPage] = useState("dashboard");
  const [drawerMember, setDrawerMember] = useState(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [entryRevision, setEntryRevision] = useState(0);
  const todayKey = formatDateKey(new Date());
  const todayEntries = useMemo(
    () => members.map((member) => readDailyEntry(member.id, todayKey)).filter(Boolean),
    [entryRevision, currentMember?.id, todayKey]
  );
  const submittedCount = todayEntries.filter(
    (entry) => entry.submissionStatus === "submitted"
  ).length;
  const currentEntry = currentMember
    ? todayEntries.find((entry) => String(entry.memberId) === String(currentMember.id))
    : null;

  const loginAsMember = (member) => {
    window.localStorage.setItem(MEMBER_STORAGE_KEY, String(member.id));
    setCurrentMember(member);
    setPage(member.isObserver ? "dashboard" : "entry");
  };

  const switchMember = () => {
    window.localStorage.removeItem(MEMBER_STORAGE_KEY);
    setDrawerMember(null);
    setMobileOpen(false);
    setPage("dashboard");
    setCurrentMember(null);
  };

  if (!currentMember) {
    return <MemberLogin onLogin={loginAsMember} />;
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
        <Topbar page={page} setMobileOpen={setMobileOpen} currentMember={currentMember} currentEntry={currentEntry} />
        {page === "dashboard" && (
          <Dashboard
            setPage={setPage}
            openMember={setDrawerMember}
            currentMember={currentMember}
            todayEntries={todayEntries}
          />
        )}
        {page === "entry" && (
          <Entry
            setPage={setPage}
            currentMember={currentMember}
            onEntryChange={() => setEntryRevision((current) => current + 1)}
          />
        )}
        {page === "history" && <HistoryPage openMember={setDrawerMember} />}
        {page === "socialAccounts" && <SocialAccountsPage />}
      </div>
      <MemberDrawer member={drawerMember} onClose={() => setDrawerMember(null)} currentMember={currentMember} />
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
