# AGENTS.md

本仓库是 Reality View monorepo（`apps/web` + `apps/api` + `packages/shared`）。

**开始工作前请先读 `HANDOFF.md`**，里面有当前进度、线上地址、验证方式、已知限制和下一步计划。

## 工作目录

所有命令默认在仓库根执行：

```bash
pnpm install
pnpm db:migrate:local
pnpm dev
```

## 常用检查

```bash
pnpm typecheck
pnpm test
pnpm build
```

改动涉及部署配置时，再运行对应的 `wrangler deploy --dry-run`。

## 约定

- 包管理器固定 pnpm 12，使用根目录单一 `pnpm-lock.yaml`。
- 包名：`@reality-view/web`、`@reality-view/api`、`@reality-view/shared`。
- `packages/shared` 只放类型和常量，不放服务端逻辑或密钥。
- 前端是 JSX，共享类型通过 JSDoc 使用，不要为了类型强行迁移到 TS。
- 后端是 TypeScript，路由在 `apps/api/src/routes/`，校验用 Zod。
- 样式集中在 `apps/web/src/styles.css`，保持现有深色 + 绿色强调风格。
- 不要提交 `.dev.vars`、Token 或任何密钥。
- 不要用 `pnpm deploy`（会命中 pnpm 内置命令），用 `pnpm run deploy`。
- 不要改 Worker 名称：`reality-view`、`cloudflare-backend`。

## 部署

- push 到 `main` 会按路径触发 `Deploy Web` 或 `Deploy API`。
- D1 迁移不自动执行，结构变更需手动 `pnpm db:migrate:remote`。
- 本机无法直接访问 `*.workers.dev`，线上验证依赖 GitHub Actions 的冒烟测试或用户浏览器。
