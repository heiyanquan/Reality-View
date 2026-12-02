# Reality View Monorepo

Reality View 3D 驾驶演示及其后端服务，使用 pnpm workspace 管理。

| 应用 | 技术栈 | 线上地址 |
| --- | --- | --- |
| `apps/web` | React 19 + Vite 8 + Three.js + React Router 7 | https://reality-view.heiyanquan.workers.dev |
| `apps/api` | TypeScript + Hono 4 + D1 + JWT | https://cloudflare-backend.heiyanquan.workers.dev |

## 已实现功能

- 3D 驾驶演示：Reality View（FSD 风格）与 GTA6 风格海滨城市
- 注册 / 登录 / 退出，Token 持久化，`/notes` 受保护路由
- 笔记的新建、编辑、删除与分页
- 顶栏 API 在线状态指示（轮询 `/api/health`，可点击重试）

## 目录结构

```
.
├── apps/
│   ├── web/                # 前端（React + Vite，Cloudflare Workers 静态资源）
│   └── api/                # 后端（Hono + D1，Cloudflare Workers）
├── packages/
│   └── shared/             # 共享类型、API 路径常量
├── .github/workflows/      # CI / 两个独立部署工作流
├── pnpm-workspace.yaml
└── package.json
```

## 快速开始

前置：Node.js 20+、pnpm 12。

```bash
pnpm install

# 首次：初始化本地 D1
pnpm db:migrate:local

# 同时启动前端（5173）和后端（8787）
pnpm dev
```

也可以分别启动：

```bash
pnpm dev:web     # http://localhost:5173
pnpm dev:api     # http://localhost:8787
```

后端本地密钥在 `apps/api/.dev.vars`（已被忽略，不会提交）。

## 常用命令

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 并行启动前后端 |
| `pnpm build` | 构建所有应用（目前为 web） |
| `pnpm typecheck` | 所有应用类型检查 |
| `pnpm test` | 所有应用测试（目前为 api） |
| `pnpm deploy:web` | 构建并部署前端 Worker |
| `pnpm deploy:api` | 部署后端 Worker |
| `pnpm db:migrate:local` | 应用本地 D1 迁移 |
| `pnpm db:migrate:remote` | 应用远程 D1 迁移 |

## 前后端联调

- 共享契约：`packages/shared/src/index.ts`（`User`、`Note`、`API_ROUTES`、错误结构等）。
- 前端 API 客户端：`apps/web/src/lib/api.js`，自动携带 Bearer Token 并统一抛出 `ApiError`。
- 认证状态：`apps/web/src/auth/AuthContext.jsx`；受保护路由：`apps/web/src/components/ProtectedRoute.jsx`。
- 页面：`/login`、`/register`、`/notes`（登录后可访问）。
- 环境变量：
  - 开发：`apps/web/.env.development` → `http://localhost:8787`
  - 生产：`apps/web/.env.production` → `https://cloudflare-backend.heiyanquan.workers.dev`
- 后端 CORS 白名单在 `apps/api/wrangler.jsonc` 的 `CORS_ORIGIN`，已包含线上前端地址和本地 5173/8123 端口。

> Token 当前存放在 `localStorage`，实现简单但不防 XSS；更高安全要求可改为 HttpOnly Cookie + CSRF，或短期 Access Token + Refresh Token。

## 部署

两个应用独立部署，互不影响：

- 前端：`.github/workflows/deploy-web.yml` → Worker `reality-view`
- 后端：`.github/workflows/deploy-api.yml` → Worker `cloudflare-backend`

CI（`.github/workflows/ci.yml`）在 PR 上执行 API 类型检查、测试和前端构建。

需要手动部署时：

```bash
pnpm deploy:web
pnpm deploy:api
```

D1 表结构变更不随部署自动执行，需手动运行 `pnpm db:migrate:remote`。

## 子项目文档

- 交接文档：`HANDOFF.md`（当前进度、验证方式、已知限制、下一步）
- 前端：`apps/web/README.md`
- 后端 API：`apps/api/README.md`
