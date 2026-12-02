# HANDOFF — Reality View Monorepo

> 交接时间：2026-12-02
> 基线：`main` @ `33a2707`
> 仓库：https://github.com/heiyanquan/Reality-View （public）
>
> 新会话请先读 `README.md` 和本文件，再执行 `git status` / `git log -5` 确认是否有新提交。

---

## 1. 项目概览

Reality View 是一个前后端同仓库的项目：

- **前端**：React + Three.js 的 3D 驾驶演示，外加登录注册、笔记 CRUD。
- **后端**：Cloudflare Workers + Hono + D1 的 REST API，JWT 认证。
- **仓库形态**：pnpm workspace monorepo，前后端独立构建、独立部署。

线上地址（Worker 名称固定，不要随意改）：

| 应用 | 地址 | Worker |
| --- | --- | --- |
| 前端 | https://reality-view.heiyanquan.workers.dev | `reality-view` |
| 后端 | https://cloudflare-backend.heiyanquan.workers.dev | `cloudflare-backend` |

Cloudflare：

- 账号 ID：`dc98c70dac1969eb4575ba68deef38a0`（已写进两个 deploy workflow）
- D1 数据库：`cloudflare-backend-db`
- D1 ID：`7a17cfda-5ea6-4728-8e8f-9ed0c745d272`
- 生产 `JWT_SECRET`：已通过 `wrangler secret put JWT_SECRET` 配置，**值不在仓库里**

---

## 2. 仓库结构

```
Reality-View/
├── apps/
│   ├── web/                       # React 19 + Vite 8 + Three.js
│   │   ├── src/
│   │   │   ├── auth/AuthContext.jsx
│   │   │   ├── components/{TopNav,ApiStatus,ProtectedRoute}.jsx
│   │   │   ├── lib/{api.js,token.js}
│   │   │   ├── pages/{RealityViewPage,Gta6Page,LoginPage,NotesPage,AboutPage}.jsx
│   │   │   ├── three/             # 程序化 3D 场景
│   │   │   ├── App.jsx
│   │   │   └── styles.css
│   │   ├── .env.development       # VITE_API_BASE_URL=http://localhost:8787
│   │   ├── .env.production        # 线上 API 地址
│   │   ├── wrangler.jsonc         # 静态资源 Worker
│   │   └── start.cmd              # Windows 一键启动（8123）
│   └── api/                       # Hono + D1 + JWT
│       ├── src/
│       │   ├── db/{users,notes}.ts
│       │   ├── lib/{jwt,password,validate,errors}.ts
│       │   ├── middleware/{auth,error}.ts
│       │   ├── routes/{auth,notes}.ts
│       │   ├── types.ts
│       │   └── index.ts
│       ├── migrations/0001_init.sql
│       ├── test/api.test.ts
│       ├── .dev.vars               # 本地 JWT_SECRET，已被 gitignore
│       └── wrangler.jsonc          # D1 / CORS / observability
├── packages/
│   └── shared/                     # 只放类型和常量
│       └── src/index.ts
├── .github/workflows/{ci,deploy-web,deploy-api}.yml
├── package.json                    # 根脚本
├── pnpm-workspace.yaml
└── pnpm-lock.yaml                  # 唯一锁文件
```

包名：

- `@reality-view/web`
- `@reality-view/api`
- `@reality-view/shared`

---

## 3. 技术栈与版本

- Node.js 20+；CI 使用 Node 24
- pnpm `12.4.2`（根 `packageManager` 字段固定）
- 前端：React 19、Vite 8、React Router 7、Three.js 0.166、wrangler 4
- 后端：Hono 4、Zod 4、`@hono/zod-validator`、Vitest 4、TypeScript 5.9
- 数据：Cloudflare D1（SQLite）
- 认证：HS256 JWT，有效期 7 天；密码 PBKDF2-HMAC-SHA256，10 万次迭代
- 部署：Cloudflare Workers + GitHub Actions

---

## 4. 本地开发

所有命令都在仓库根执行：

```bash
pnpm install
pnpm db:migrate:local     # 首次或迁移变更后
pnpm dev                  # 同时启动 web(5173) 和 api(8787)
```

也可以分别启动：

```bash
pnpm dev:web              # http://localhost:5173
pnpm dev:api              # http://localhost:8787
```

Windows 也可以双击 `apps/web/start.cmd`，它使用 8123 端口。

关键点：

- 前端 API 地址在 `apps/web/.env.development`，默认 `http://localhost:8787`。
- 后端本地密钥在 `apps/api/.dev.vars`，已被忽略；不要提交。
- 本地 D1 状态在 `apps/api/.wrangler/state`，删掉后需重新 `pnpm db:migrate:local`。
- 在 Windows 上 Vite 默认只监听 `localhost`（IPv6），请用 `http://localhost:5173`，不要用 `127.0.0.1:5173`。
- 后端 CORS 白名单在 `apps/api/wrangler.jsonc` 的 `CORS_ORIGIN`，当前包含：
  - 线上前端
  - `http://localhost:5173`
  - `http://localhost:8123`
  - `http://127.0.0.1:8123`
  - `http://localhost:4173`

---

## 5. 当前已完成功能

### 前端

- `/` Reality View 3D 驾驶演示
- `/gta6` GTA6 风格驾驶演示（红灯停车、左转等）
- `/about` 项目介绍
- `/login` 登录
- `/register` 注册（成功即登录）
- `/notes` 受保护路由：笔记列表、新建、编辑、删除、分页（每页 10 条）
- 顶栏：导航、API 在线状态（`/api/health`，可点击重试）、用户头像、退出
- Token 持久化到 `localStorage`，刷新后会调用 `/api/auth/me` 恢复会话
- 401/403 会自动清除 Token 并跳转登录
- 登录成功后回到进入登录页前的页面（`location.state.from`）

### 后端

- 健康检查、注册、登录、当前用户、笔记 CRUD
- Zod 参数校验，统一错误结构
- 请求 ID、结构化日志、安全响应头
- CORS 白名单
- 11 个集成测试（真实 Workers 运行时 + 本地 D1）

### 工程化

- 共享类型与 API 路径
- CI：PR 上跑 API 类型检查、测试、前端构建、Worker 打包检查
- 部署：按路径触发的前端 / 后端独立工作流
- 部署后自动冒烟测试

---

## 6. 前后端契约（`packages/shared`）

`packages/shared/src/index.ts` 只包含：

- 类型：`User`、`AuthResponse`、`Note`、`Pagination`、`NoteListResponse`、`ApiErrorBody`、`HealthResponse`
- 常量：`API_ROUTES`、`TOKEN_STORAGE_KEY = "reality-view.token"`

规则：**共享包只放类型和常量，不放服务端逻辑、不放密钥**。前端仍是 JSX，通过 JSDoc 使用类型。

### API 一览

| 方法 | 路径 | 认证 | 说明 |
| --- | --- | --- | --- |
| GET | `/` | - | 服务信息 |
| GET | `/api/health` | - | 健康检查 |
| POST | `/api/auth/register` | - | 注册并返回 Token（201） |
| POST | `/api/auth/login` | - | 登录并返回 Token |
| GET | `/api/auth/me` | Bearer | 当前用户 |
| GET | `/api/notes` | Bearer | 列表，`limit` 默认 20、最大 100；`offset` 默认 0 |
| POST | `/api/notes` | Bearer | 新建（201） |
| GET | `/api/notes/:id` | Bearer | 单条 |
| PATCH | `/api/notes/:id` | Bearer | 更新 |
| DELETE | `/api/notes/:id` | Bearer | 删除（204） |

错误统一为：

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "请求参数不合法",
    "details": [{ "path": "email", "message": "邮箱格式不正确" }]
  },
  "requestId": "..."
}
```

### 校验规则

- 邮箱：trim、转小写、长度 3–254、匹配 `^[^\s@]+@[^\s@]+\.[^\s@]+$`
- 密码：注册时 8–128 位；登录时非空
- 昵称：可选，trim 后 1–50 字
- 笔记标题：1–200 字
- 笔记内容：最多 50000 字
- 列表 `limit`：1–100；`offset`：0–10000

注意：邮箱只校验格式，不发验证邮件；也没有找回密码流程。

---

## 7. 前端关键实现

### 认证流程

`AuthContext.jsx`：

1. 初始化时读取 `localStorage` Token。
2. 有 Token 就调用 `api.me(token)` 恢复用户。
3. 401/403 清除 Token；网络错误保留 Token，避免误删。
4. 暴露 `user`、`token`、`loading`、`isAuthenticated`、`login`、`register`、`logout`。

`ProtectedRoute.jsx`：

- `loading` 时显示加载页。
- 未登录 `<Navigate to="/login" state={{ from: location }} />`。
- 登录页读取 `from`，成功后回跳。

### API 客户端

`apps/web/src/lib/api.js`：

- `BASE_URL` 来自 `VITE_API_BASE_URL`。
- 自动带 `Content-Type` 和 `Authorization: Bearer`。
- 非 2xx 抛 `ApiError`，保留 `status` 和 `body`。
- 204 返回 `null`。
- 方法：`health`、`register`、`login`、`me`、`listNotes`、`createNote`、`getNote`、`updateNote`、`deleteNote`。

### 笔记页

`NotesPage.jsx`：

- 每页 10 条，通过 `limit` / `offset` 分页。
- 新建后回到第一页并刷新。
- 编辑为行内表单，PATCH 后替换本地条目。
- 删除使用 `window.confirm`，删除当前页最后一条时自动回退一页。
- 请求返回 401 时直接 `logout()`，由 `ProtectedRoute` 接管跳转。
- 错误统一显示在表单/列表上方，并支持重试。

### 样式

全部样式集中在 `apps/web/src/styles.css`：

- 3D 页面使用固定 HUD。
- `/about`、`/login`、`/notes` 使用 `position: fixed; inset: 0; overflow-y: auto` 作为独立滚动容器。
- 主题色：深色背景 + `#10b981` / `#6ee7b7` 绿色强调。

---

## 8. 后端关键实现

`apps/api/src/index.ts`：

- 全局 `requestId`、`logger`、`secureHeaders`
- `/api/*` 启用 CORS，来源从 `CORS_ORIGIN` 逗号分隔读取，支持 `*`
- 路由挂载：`/api/auth`、`/api/notes`
- 统一 `notFoundHandler` / `errorHandler`

认证：

- JWT：HS256，7 天有效期，`sub` 为用户 ID。
- `JWT_SECRET` 长度必须 ≥32，否则 500 `SERVER_MISCONFIGURED`。
- 密码：PBKDF2-HMAC-SHA256，16 字节随机盐，256 位，10 万次迭代，恒定时间比较。
- 登录时用户不存在也执行一次哈希，降低邮箱枚举的时序差异。

D1 表：

- `users(id, email UNIQUE, name, password_hash, created_at, updated_at)`
- `notes(id, user_id, title, content, created_at, updated_at)`，外键 `ON DELETE CASCADE`
- 索引 `idx_notes_user_created(user_id, created_at DESC)`

测试：

- `apps/api/test/api.test.ts`
- 使用真实 Workers 运行时和独立本地 D1
- 当前 11 个测试全部通过

---

## 9. CI / CD

| 工作流 | 触发 | 内容 |
| --- | --- | --- |
| `ci.yml` | PR / 手动 | API 类型检查、测试类型检查、测试、Web 构建、API 打包检查 |
| `deploy-web.yml` | push `main` 且改动 `apps/web/**`、`packages/shared/**`、锁文件/workspace/自身 | 安装 → 构建并部署 → 冒烟 `/`、`/gta6`、`/notes` |
| `deploy-api.yml` | push `main` 且改动 `apps/api/**`、`packages/shared/**`、锁文件/workspace/自身 | 类型检查 → 测试 → 部署 → 冒烟健康检查 + CORS 预检 |

注意：

- 仓库 Secret 需要 `CLOUDFLARE_API_TOKEN`（Workers 编辑权限）。
- 账号 ID 目前硬编码在两个 workflow 里。
- **D1 迁移不会自动执行**，结构变更后手动运行 `pnpm db:migrate:remote`。
- 不要用 `pnpm deploy`：pnpm 会命中内置 `deploy` 命令并报 `ERR_PNPM_INVALID_DEPLOY_TARGET`。统一用 `pnpm run deploy`、`pnpm deploy:web`、`pnpm deploy:api`。
- 只改根目录文档不会触发部署。

---

## 10. 已知问题与限制

1. **本机访问不了 `*.workers.dev`**：存在 DNS 污染，直连真实 IP 后 TLS 也会被中断。线上验证依赖：
   - GitHub Actions 的部署后冒烟测试
   - 用户自己浏览器访问
   - 不要在本机浪费时间去 curl 线上地址

2. **Token 存在 `localStorage`**：实现简单，但无法防 XSS。更高要求可改 HttpOnly Cookie + CSRF，或短期 Access Token + Refresh Token。

3. **JWT 无状态**：服务端不保存会话，无法单独吊销某个 Token。需要强制下线时得引入黑名单或 Refresh Token。

4. **没有邮箱验证 / 找回密码**：邮箱只做格式校验，注册后不能重置密码。

5. **限流未在应用内实现**：建议在 Cloudflare WAF 给 `/api/auth/*` 配 Rate Limiting。

6. **免费套餐 CPU 限制**：PBKDF2 10 万次迭代可能接近免费计划单请求 CPU 上限；生产建议 Paid 计划或调低 `PBKDF2_ITERATIONS`（不低于 2 万）。

7. **前端没有自动化测试**：本轮 UI 用内置浏览器手工跑通；没有提交 Playwright/Vitest 前端测试。

8. **Three.js 打包体积警告**：`camera` chunk 超过 500KB，是警告不是错误；需要时再做动态加载或代码分割。

9. **原始后端备份**：`D:\work\cloud-flare-backend` 是非 Git 备份，已不再作为开发目录，确认无误后可删除。

10. **线上 D1 目前没有测试账号**：交接时 `users` 为 0，部署冒烟测试不会写业务数据。

---

## 11. 提交前验证清单

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm --filter @reality-view/api run deploy -- --dry-run --outdir dist
pnpm --filter @reality-view/web exec wrangler deploy --dry-run --outdir .dry-run
```

预期：

- `typecheck` 无输出错误
- `test`：11 passed
- `build`：生成 `apps/web/dist`
- 两个 dry-run 正常退出

涉及登录/笔记 UI 时，建议再本地起 `pnpm dev`，用浏览器走一遍：

1. 注册 → 自动进 `/notes`
2. 新建 → 编辑 → 删除
3. 刷新后仍在登录态
4. 退出 → 访问 `/notes` 被重定向
5. 登录后回到 `/notes`
6. 顶栏 API 状态为在线

---

## 12. 后续可做（按优先级）

1. 前端邮箱格式即时校验 + 密码强度提示（目前以后端报错为准）。
2. 笔记搜索、排序、Markdown 渲染。
3. 找回密码 / 邮箱验证（需要邮件服务）。
4. Token 改为 HttpOnly Cookie + CSRF，或 Access + Refresh Token。
5. 应用内限流 / 防撞库（也可先用 WAF）。
6. 前端自动化测试（Playwright 覆盖登录和笔记流程）。
7. 把 `CLOUDFLARE_ACCOUNT_ID` 移到仓库 Variable。
8. 拆分 `styles.css`（目前单文件，已接近 500 行）。
9. 把 3D 页面的 chunk 做按需加载。

---

## 13. 新会话启动步骤

```bash
cd D:\work\Reality-View
git pull
pnpm install
pnpm db:migrate:local
pnpm dev
```

然后打开：

- 前端：http://localhost:5173
- 后端健康检查：http://localhost:8787/api/health

如果继续做前端功能，先看：

- `apps/web/src/App.jsx`（路由）
- `apps/web/src/auth/AuthContext.jsx`（登录态）
- `apps/web/src/lib/api.js`（接口调用）
- `packages/shared/src/index.ts`（契约）

如果改后端，先看：

- `apps/api/src/index.ts`
- `apps/api/src/routes/*.ts`
- `apps/api/wrangler.jsonc`

---

## 14. 不要做的事

- 不要提交 `apps/api/.dev.vars`、任何真实 Token 或 `JWT_SECRET`。
- 不要把服务端逻辑、数据库访问、密钥放进 `packages/shared`。
- 不要在没确认的情况下执行 `pnpm db:migrate:remote`。
- 不要改 Worker 名称；会改变线上 URL，并影响 CORS 与文档。
- 不要用 `pnpm deploy`（pnpm 内置命令），用 `pnpm run deploy`。
- 不要假设本机能直接访问 `workers.dev`；线上验证交给 GitHub Actions 或用户浏览器。
- 不要删除 `pnpm-lock.yaml`；CI 使用 `--frozen-lockfile`。
