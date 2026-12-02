# Cloudflare Backend

基于 **Cloudflare Workers + TypeScript + Hono + D1** 的后端服务，内置用户注册/登录（JWT）、密码哈希、参数校验、统一错误处理、CORS、请求 ID、集成测试和一套按用户隔离的笔记 CRUD 示例。

部署后运行在 Cloudflare 全球边缘网络，无需自建服务器。

> 本目录是 monorepo 的 `apps/api`。命令可在仓库根用 `pnpm <script>` 执行，也可在本目录用 `pnpm run <script>`。

---

## 技术栈

| 能力 | 选型 |
| --- | --- |
| 运行时 | Cloudflare Workers |
| Web 框架 | Hono 4 |
| 数据库 | Cloudflare D1（SQLite） |
| 认证 | JWT（HS256，`hono/jwt`） |
| 密码哈希 | PBKDF2-HMAC-SHA256（WebCrypto，零依赖） |
| 参数校验 | Zod 4 + `@hono/zod-validator` |
| 测试 | Vitest 4 + `@cloudflare/vitest-plugin`（真实 workerd + 本地 D1） |
| 本地开发 | Wrangler 4 |

---

## 目录结构

```
.
├── migrations/
│   └── 0001_init.sql          # D1 表结构迁移
├── src/
│   ├── index.ts               # 应用入口、中间件、路由挂载
│   ├── types.ts               # Bindings / Context 类型
│   ├── db/                    # D1 查询层（users、notes）
│   ├── lib/                   # 密码、JWT、校验、错误、工具
│   ├── middleware/            # 认证、错误处理、requestId
│   └── routes/                # auth、notes 路由
├── test/                      # 集成测试
├── vitest.config.ts
├── wrangler.jsonc             # Workers / D1 配置
├── tsconfig.json
└── package.json
```

---

## 本地开发

```bash
pnpm install（在仓库根执行）

# 首次：把迁移应用到本地 D1（.wrangler/state）
pnpm db:migrate:local

# 启动本地 Workers（默认 http://localhost:8787）
pnpm dev:api
```

本地密钥放在 `.dev.vars`（已被 `.gitignore` 忽略），默认已提供开发用 `JWT_SECRET`。
生产环境请通过 `wrangler secret put JWT_SECRET` 配置，不要复用开发值。

其他命令：

```bash
pnpm --filter @reality-view/api typecheck        # 源码类型检查
pnpm --filter @reality-view/api typecheck:test   # 含测试的类型检查
pnpm --filter @reality-view/api test                 # 集成测试（真实 Workers 运行时 + 本地 D1）
pnpm --filter @reality-view/api cf-typegen       # 可选：根据 wrangler.jsonc 生成运行时类型
```

---

## API 一览

Base URL：本地 `http://localhost:8787`，生产 `https://<worker-name>.<your-subdomain>.workers.dev`。

| 方法 | 路径 | 认证 | 说明 |
| --- | --- | --- | --- |
| GET | `/` | - | 服务信息 |
| GET | `/api/health` | - | 健康检查 |
| POST | `/api/auth/register` | - | 注册并返回 Token |
| POST | `/api/auth/login` | - | 登录并返回 Token |
| GET | `/api/auth/me` | Bearer | 当前用户信息 |
| GET | `/api/notes` | Bearer | 当前用户笔记列表（`?limit=&offset=`） |
| POST | `/api/notes` | Bearer | 创建笔记 |
| GET | `/api/notes/:id` | Bearer | 笔记详情 |
| PATCH | `/api/notes/:id` | Bearer | 更新笔记 |
| DELETE | `/api/notes/:id` | Bearer | 删除笔记 |

受保护接口统一使用请求头：

```
Authorization: Bearer <token>
```

### 注册

```bash
curl -X POST http://localhost:8787/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"alice@example.com","password":"password123","name":"Alice"}'
```

```json
{
  "user": {
    "id": "9f1c...",
    "email": "alice@example.com",
    "name": "Alice",
    "createdAt": 1790000000000
  },
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "expiresIn": 604800
}
```

### 登录

```bash
curl -X POST http://localhost:8787/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"alice@example.com","password":"password123"}'
```

### 当前用户

```bash
curl http://localhost:8787/api/auth/me \
  -H "Authorization: Bearer <token>"
```

### 笔记 CRUD

```bash
# 创建
curl -X POST http://localhost:8787/api/notes \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"title":"第一篇笔记","content":"hello"}'

# 列表（分页）
curl "http://localhost:8787/api/notes?limit=20&offset=0" \
  -H "Authorization: Bearer <token>"

# 更新
curl -X PATCH http://localhost:8787/api/notes/<id> \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"content":"updated"}'

# 删除（204）
curl -X DELETE http://localhost:8787/api/notes/<id> \
  -H "Authorization: Bearer <token>"
```

### 错误响应格式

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

常见 `code`：`VALIDATION_ERROR`、`INVALID_JSON`、`UNAUTHORIZED`、`INVALID_TOKEN`、`INVALID_CREDENTIALS`、`EMAIL_TAKEN`、`NOTE_NOT_FOUND`、`NOT_FOUND`、`INTERNAL_ERROR`。

---

## 部署到 Cloudflare

> 前置：一个 Cloudflare 账号（免费套餐即可开始）。

### 1. 登录 Wrangler

```bash
pnpm --filter @reality-view/api exec wrangler login
```

浏览器会打开授权页。若服务器/远程环境无法打开浏览器，可使用
`CLOUDFLARE_API_TOKEN` 环境变量（在 Cloudflare Dashboard → My Profile → API Tokens 创建，权限选 `Workers Scripts:Edit`、`D1:Edit`）。

### 2. 创建 D1 数据库

```bash
pnpm --filter @reality-view/api exec wrangler d1 create cloudflare-backend-db
```

把输出中的 `database_id` 填入 `wrangler.jsonc`：

```jsonc
"d1_databases": [
  {
    "binding": "DB",
    "database_name": "cloudflare-backend-db",
    "database_id": "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
    "migrations_dir": "migrations"
  }
]
```

### 3. 配置生产密钥

生成一个强随机值：

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

写入 Worker Secret：

```bash
pnpm --filter @reality-view/api exec wrangler secret put JWT_SECRET
# 粘贴上一步生成的值，回车
```

### 4. 执行远程迁移

```bash
pnpm db:migrate:remote
```

### 5. 部署

```bash
pnpm deploy:api
```

部署成功后会输出访问地址，例如：

```
https://cloudflare-backend.<your-subdomain>.workers.dev
```

验证：

```bash
curl https://cloudflare-backend.<your-subdomain>.workers.dev/api/health
```

### 6. 绑定自定义域名（可选）

在 Cloudflare Dashboard → Workers & Pages → 你的 Worker → Settings → Domains & Routes 中添加自定义域名；或在 `wrangler.jsonc` 中配置 `routes`。

### 7. 收紧 CORS

上线后把 `wrangler.jsonc` 的 `CORS_ORIGIN` 改成你的前端域名（多个用逗号分隔），然后重新 `pnpm deploy:api`：

```jsonc
"vars": {
  "ENVIRONMENT": "production",
  "CORS_ORIGIN": "https://app.example.com"
}
```

### GitHub Actions 自动部署

monorepo 已配置 `.github/workflows/deploy-api.yml`：push 到 `main` 且改动 `apps/api/**` 或 `packages/shared/**` 时，自动执行类型检查、测试并部署。

仓库 Secret 需要 `CLOUDFLARE_API_TOKEN`。D1 迁移不随部署自动执行，结构变更请手动运行 `pnpm db:migrate:remote`。

---

## 环境变量

| 名称 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `DB` | D1 Binding | 是 | 由 `wrangler.jsonc` 注入 |
| `JWT_SECRET` | Secret | 是 | 至少 32 位；生产用 `wrangler secret put` |
| `CORS_ORIGIN` | Var | 否 | 允许来源，逗号分隔，已配置为线上前端与本地开发地址 |
| `PBKDF2_ITERATIONS` | Var | 否 | 密码哈希迭代次数，默认 `100000` |
| `ENVIRONMENT` | Var | 否 | 通过 `/api/health` 返回，便于区分环境 |

---

## 安全与运维说明

- **密码存储**：PBKDF2-HMAC-SHA256，随机盐 + 恒定时间比较；登录时对不存在的用户也执行一次哈希，降低邮箱枚举的时序差异。
- **JWT 为无状态令牌**：服务端不保存会话，因此无法单独吊销某个 Token。需要「立即登出 / 强制下线」时，建议改为「短时效 Access Token + 存 D1/KV 的 Refresh Token」，或维护 Token 黑名单。
- **CPU 限制**：免费计划单请求 CPU 时间约 10ms，PBKDF2 10 万次迭代可能超出；生产建议升级 Paid 计划（$5/月），或通过 `PBKDF2_ITERATIONS` 调低（不建议低于 2 万）。注册/登录是 CPU 密集接口，也可考虑改用 Workers 的异步队列或外部认证服务。
- **限流**：建议在 Cloudflare Dashboard → Security → WAF 中为 `/api/auth/*` 配置 Rate Limiting 规则，防止撞库和暴力破解。
- **日志**：已开启 `observability`，可用 `pnpm --filter @reality-view/api exec wrangler tail` 实时查看日志；每个响应带 `X-Request-Id`，错误响应也包含 `requestId`。
- **迁移管理**：新增表结构请在 `migrations/` 下新建 `0002_xxx.sql`，然后分别执行本地与远程迁移，不要直接改线上库。
- **D1 限制**：单库 10GB（付费），单次查询返回行数/大小有限制；列表接口已做分页，避免一次拉全量。

---

## 常见问题

**启动时报 `D1_ERROR: no such table: users`**
本地未执行迁移：`pnpm db:migrate:local`。

**线上报 500 且提示 `JWT_SECRET` 未配置**
执行 `pnpm --filter @reality-view/api exec wrangler secret put JWT_SECRET` 后重新部署。

**`wrangler dev` 端口被占用**
`pnpm --filter @reality-view/api exec wrangler dev --port 8788`。

**修改了 `wrangler.jsonc` 的 D1 配置但本地数据没变**
本地状态按 database_id 分目录，换 id 相当于换库；重新执行 `pnpm db:migrate:local`。

---

## 后续可扩展方向

- 文件上传：R2 + 预签名直传
- 异步任务：Queues / Workflows
- 实时能力：Durable Objects + WebSocket
- 定时任务：Cron Triggers
- 刷新令牌、邮箱验证、找回密码
- OpenAPI 文档：`@hono/zod-openapi`
- 结构化日志与告警：Workers Logs / Tail Workers
