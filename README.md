> **English:** A public frontend snapshot of a small-team workspace for daily progress, creator metrics, long-running tasks, and collaboration blockers.

# 跟进台

一个面向小团队的每日进度、自媒体数据、长期事项和协作卡点工作台。

## 公开版本说明

这是不包含内部业务数据的前端源码快照：

- 不包含 Supabase 数据库中的日报、账号、事项、通知或审计记录。
- 不包含生产环境变量、密钥、Webhook、项目标识或部署配置。
- 不包含内部迭代文档和带业务内容的界面截图。
- 默认成员使用通用示例名称。
- Supabase 数据库迁移和 Edge Functions 因包含内部基础设施配置，未纳入本仓库。

未配置 Supabase 时，可以使用浏览器本地存储体验主要页面和填写流程。

## 主要功能

- 今日总览与成员提交状态
- 每日进度填写、草稿与历史记录
- 长期事项关联与推进
- 卡点、协助请求和状态跟进
- 自媒体账户与每日数据
- 网站数据趋势页面
- Markdown / CSV 导出
- 桌面端与手机端适配

## 本地运行

```bash
npm install
npm run dev
```

默认地址：<http://localhost:5333>

## 可选的 Supabase 配置

复制 `.env.example` 为 `.env.local`：

```bash
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key
```

只应在前端使用 Supabase publishable key。不要把 secret key、service-role key、数据库密码或第三方 Webhook 提交到仓库。

## 构建

```bash
npm run build
```

构建产物位于 `dist/`，该目录不会提交到 Git。
