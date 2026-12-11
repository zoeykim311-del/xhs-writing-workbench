# XHS Writing Workbench

**A local-first writing workspace for people who still love to write.**

XHS Writing Workbench helps original creators collect ideas, continue unfinished drafts, and prepare a publishable version while keeping the original text intact. This public Showcase contains source code and fictional demo data only.

## 产品背景

这个项目来自作者真实的长期写作需求。作者喜欢亲自写作，也会在小红书发布原创内容。随着内容积累，灵感、阅读摘录、旧文章和未完成的草稿逐渐分散；查找、整理、排版和发布需要重复劳动。工作台把这些内容集中管理，让每个想法有地方保存，让未完成的文章能够继续写，也方便回顾长期积累。

**AI should assist human expression, not replace it.** 原稿与发布工作区分别保存。AI 可以辅助整理文字，最终标题、正文和发布状态仍由用户决定。这不是自动生成爆款文案的工具。

## 适合谁

有长期写作习惯、小红书原创创作、习惯在电脑上写长文，或希望集中管理灵感和草稿的人；也适合想用 AI 辅助整理、同时保留个人表达的创作者。

## 解决的问题与使用流程

1. 素材散落各处：在素材库记录灵感、来源和标签，通过搜索与话题筛选找回内容。
2. 草稿积压：在写作台继续编辑，利用临时自动保存和状态查看进度。
3. 发布前重复排版：在发布工作区另存标题和正文，复制到发布平台。
4. AI 改写可能覆盖原稿：手动复制提示词到 ChatGPT，再粘贴 JSON 到独立发布工作区；确认后才设为最终版。
5. 缺少长期回顾：从首页、素材库和草稿状态查看持续积累的内容。

流程：**收集灵感 → 写草稿 → 整理发布版 → 标记发布状态**。ChatGPT 协作是手动复制和粘贴；项目不会调用 ChatGPT API，也不会自动发布小红书。用户主动把内容复制到外部 AI 服务时，应自行判断隐私风险。本项目不会自动把本地内容上传云端。

## 技术栈与运行要求

React 19、Vite 6、Node.js 内置 `node:sqlite`。需要 Node.js 24 和 npm。它是需要本地 API 与浏览器的 Web 应用，**不是免安装桌面 App**。前端监听 `127.0.0.1:5183`，API 仅监听 `127.0.0.1:5184`。

## 安装与启动

在项目目录打开终端：

```bash
npm ci
npm run demo:init
npm run api
```

另开一个终端：

```bash
npm run dev
```

请先完成 `demo:init` 再启动 API，否则 API 可能先创建空数据库。打开 http://127.0.0.1:5183/ 。`demo:init` 只在数据库不存在时创建 `data/showcase.sqlite`，重复运行会拒绝覆盖。演示库、SQLite WAL/SHM、`dist/` 和 `node_modules/` 都不应提交。数据库仅位于本项目的 `data/` 下。请不要在公开仓库中加入自己的真实文章或导出文件。

## 项目结构

- `src/`：React 页面、编辑器、发布工作区及本地 API 客户端。
- `server/`：本地 HTTP API、SQLite schema 和记录安全校验。
- `scripts/init-demo.mjs`：从零生成虚构素材与草稿。
- `tests/`：草稿保护和 API 来源校验测试。
- `docs/screenshots/`：仅展示虚构数据的产品截图（审核完成后纳入）。
- `data/`：运行时演示数据库；被 Git 忽略，不属于公开源码。

## 测试与构建

```bash
npm test
npm run build
npm audit
```

## 截图

截图计划存放在 `docs/screenshots/`：首页、素材库、草稿编辑、发布工作区。只使用虚构数据，并在公开前检查姓名、账号、正文、路径和浏览器标签。若目录为空，表示尚未加入经过审核的截图。

## AI 辅助开发与已知限制

开发中使用 AI 辅助代码阅读、修改和验证；用户内容由用户决定。当前无账号系统、云同步、自动 AI 调用、自动发布或在线托管。需要同时运行前端和本地 API。Showcase 隔离了私人归档导入、旧数据迁移、恢复工具和个人资产规划。2026-12-11，作者在 Windows / Node.js v24.16.0 环境完成依赖安装、8 项自动化测试、生产构建及演示数据启动验证，`npm audit` 返回 0 个已知漏洞（当次依赖审计结果，不保证未来无漏洞）。开发服务仅限本机使用。

## 许可

尚未选择开源许可。发布前由项目所有者决定是否添加 `LICENSE`；目前保留全部权利。
