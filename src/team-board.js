export const KNOWLEDGE_DOCS_STORAGE_KEY = "genjintai-knowledge-docs-v1";
export const TRAFFIC_SYNC_CONFIG_KEY = "genjintai-traffic-sync-config-v1";

export const TEAM_BOARD_AREAS = [
  {
    id: "xiaohongshu",
    name: "小红书",
    mark: "红",
    accent: "#ef4444",
    badgeClass: "bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25",
    description: "搜索关键词卡位、爆款笔记与高意向获客",
  },
  {
    id: "channels",
    name: "视频号",
    mark: "视",
    accent: "#f59e0b",
    badgeClass: "bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25",
    description: "私域裂变、年会定制案例与熟人信任背书",
  },
  {
    id: "douyin",
    name: "抖音",
    mark: "抖",
    accent: "#111827",
    badgeClass: "bg-neutral-500/12 text-neutral-700 dark:text-neutral-200 border-neutral-500/25",
    description: "短视频公域放量、爆款结构与评论区承接",
  },
  {
    id: "xiangsu",
    name: "像素",
    mark: "像",
    accent: "#6366f1",
    badgeClass: "bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/25",
    description: "垂类创作者阵地与视觉内容卡位",
  },
  {
    id: "jianying",
    name: "剪映",
    mark: "剪",
    accent: "#0ea5e9",
    badgeClass: "bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25",
    description: "模板流量、教程生态与创作工具导流",
  },
  {
    id: "overseas",
    name: "海外自媒体",
    mark: "海",
    accent: "#10b981",
    badgeClass: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
    description: "X / YouTube / TikTok 等海外曝光与技术品牌",
  },
  {
    id: "ecommerce",
    name: "货架电商平台",
    mark: "商",
    accent: "#ea580c",
    badgeClass: "bg-orange-500/12 text-orange-700 dark:text-orange-300 border-orange-500/25",
    description: "淘宝、闲鱼的商品上架、搜索优化与咨询转化",
  },
  {
    id: "aigc",
    name: "AIGC 制作平台",
    mark: "创",
    accent: "#db2777",
    badgeClass: "bg-pink-500/12 text-pink-700 dark:text-pink-300 border-pink-500/25",
    description: "即梦、可灵、海螺等平台的作品发布、模板分享与获客",
  },
  {
    id: "ops-system",
    name: "运营与交付体系",
    mark: "系",
    accent: "#8b5cf6",
    badgeClass: "bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/25",
    description: "客服接待、交付画布、开源共创及其他流量渠道",
  },
];

export const socialPlatformGroups = [
  { label: "国内平台", platforms: ["抖音", "小红书", "视频号", "快手", "哔哩哔哩", "微博", "知乎", "微信公众号", "豆瓣", "今日头条", "百家号"] },
  { areaId: "overseas", label: "国际平台", platforms: ["X / Twitter（推特）", "TikTok", "Instagram", "YouTube", "Facebook", "Threads", "LinkedIn", "Pinterest", "Reddit", "Snapchat", "Twitch", "Telegram", "Discord", "WhatsApp"] },
  { areaId: "ecommerce", label: "货架电商平台", platforms: ["淘宝", "闲鱼"] },
  { areaId: "aigc", label: "AIGC 制作平台", platforms: ["即梦", "可灵", "海螺"] },
  { label: "创作工具", platforms: ["像素", "剪映"] },
  { label: "其他", platforms: ["其他"] },
];
export const matchesAccountArea = (account, area) =>
  account.platform === area.name || socialPlatformGroups.some(
    group => group.areaId === area.id && group.platforms.includes(account.platform)
  );

export const SOCIAL_ACCOUNT_PLATFORMS = socialPlatformGroups.flatMap((group) => group.platforms);
export const SOCIAL_ACCOUNT_STATUSES = [
  { value: "运营中", variant: "success" },
  { value: "待启动", variant: "info" },
  { value: "暂停", variant: "warning" },
  { value: "废弃", variant: "outline" },
];

export const SOCIAL_BUSINESS_CATEGORIES = [
  "年会定制",
  "人物传记",
  "数字人",
  "品牌宣传片",
  "AI 教程与工具",
  "团队 IP / 获客",
  "综合类目",
];

export const KNOWLEDGE_CATEGORIES = [
  "各平台运营方法",
  "搜索关键词卡位",
  "爆款内容拆解",
  "客服接待 SOP",
  "销售转化话术",
  "客户成交案例",
  "AI 视频制作流程",
  "提示词及工作流",
  "项目交付经验",
  "工具及资源整理",
  "GitHub 开源项目",
];

export const DEFAULT_SYNC_CONFIG = {
  provider: "monid",
  providerLabel: "Monid（小红书 / 第三方采集接口）",
  enabled: false,
  frequencyDays: 7,
  lastDryRunAt: "",
  lastSyncedAt: "",
  notes: "待确认 Monid 单次计费与字段返回后启用，当前通过日报 + 账号快照双轨同步。",
};

export const normalizeSocialAccount = (account = {}) => ({
  ...account,
  platform: account.platform || SOCIAL_ACCOUNT_PLATFORMS[0],
  name: String(account.name || ""),
  url: String(account.url || ""),
  owner: String(account.owner || ""),
  positioning: String(account.positioning || ""),
  businessCategory: String(account.businessCategory || ""),
  currentFollowers: Math.max(0, Number(account.currentFollowers || 0)),
  status: SOCIAL_ACCOUNT_STATUSES.some((s) => s.value === account.status)
    ? account.status
    : "运营中",
  metricsUpdatedAt: account.metricsUpdatedAt || account.updatedAt || "",
  notes: String(account.notes || ""),
});

export const readKnowledgeDocs = () => {
  try {
    const raw = window.localStorage.getItem(KNOWLEDGE_DOCS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const writeKnowledgeDocs = (docs) => {
  try {
    window.localStorage.setItem(KNOWLEDGE_DOCS_STORAGE_KEY, JSON.stringify(docs));
  } catch {
    // ignore storage quota errors
  }
};

export const readTrafficSyncConfig = () => {
  try {
    const raw = window.localStorage.getItem(TRAFFIC_SYNC_CONFIG_KEY);
    if (!raw) return DEFAULT_SYNC_CONFIG;
    return { ...DEFAULT_SYNC_CONFIG, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SYNC_CONFIG;
  }
};

export const writeTrafficSyncConfig = (config) => {
  try {
    window.localStorage.setItem(TRAFFIC_SYNC_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // ignore
  }
};

export const suggestNextVersion = (currentVersion = "") => {
  const match = String(currentVersion || "").trim().match(/^v?(\d+)\.(\d+)$/i);
  if (!match) return "V1.0";
  const major = Number(match[1]);
  const minor = Number(match[2]);
  return `V${major}.${minor + 1}`;
};

export const getAreaMeta = (areaId) =>
  TEAM_BOARD_AREAS.find((area) => area.id === areaId) || TEAM_BOARD_AREAS[TEAM_BOARD_AREAS.length - 1];

export const formatCompactNumber = (value) => {
  const num = Number(value || 0);
  if (!Number.isFinite(num)) return "0";
  if (Math.abs(num) >= 10000) {
    return `${(num / 10000).toFixed(1).replace(/\.0$/, "")}w`;
  }
  return num.toLocaleString("zh-CN");
};

export const formatDateTimeShort = (iso) => {
  if (!iso) return "尚未更新";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${month}月${day}日 ${hours}:${minutes}`;
};
