# Reality View 示例

一个 React + Vite + Three.js 3D 演示：模拟 Tesla FSD v15 "Reality View" 风格驾驶画面，自车 + 程序化车辆 + 循环世界（道路、车道、海面、棕榈树、帆船），自车位置固定在世界原点附近，世界整体后退以产生前进感。

> 本目录是 monorepo 的 `apps/web`，前后端由仓库根目录的 pnpm workspace 统一管理。

## 功能

- **3D 追击视角**：相机跟随自车，支持**鼠标拖拽 360° 环绕**、**滚轮缩放**（距离 3.6–32m）、**双击复位**到默认视角
- **俯视模式**：按 `T` 切换车顶俯视；按 `Space` 暂停/继续模拟
- **车辆系统**：程序化生成 sedan / SUV / pickup / van / trailer（BoxGeometry 车身、玻璃舱、车轮、灯光、保险杠），对向车道车辆相对自车运动，含简单跟车逻辑
- **世界**：程序化地形（柏油路、中央虚线、白实线、车道、路缘、土质路肩）、海面（程序化纹理 + 帆船）、棕榈树（循环）、抛石岸线
- **光照**：HemisphereLight + DirectionalLight（shadow 2048 + radius）+ fill + PMREM IBL + FogExp2
- **HUD**：React 组件渲染——顶部状态栏（PRN / 续航 / 车速 / 档位）、左上导航提示、中间模式标签、右下行程卡、底部媒体条、底栏图标；车速、电量、行程里程随模拟实时更新（约 10Hz）
- **账号与笔记**：注册 / 登录 / 退出、Token 持久化、受保护路由，以及笔记的新建、编辑、删除和分页

## 代码结构

```
index.html            Vite 入口
src/
  main.jsx            React 挂载点
  App.jsx             路由壳（react-router-dom + AuthProvider）
  auth/
    AuthContext.jsx   登录状态、Token 持久化、login/register/logout
  components/
    TopNav.jsx        全局顶部导航（登录状态 + API 状态）
    ProtectedRoute.jsx 未登录时重定向到 /login
    ApiStatus.jsx     /api/health 在线状态指示
  lib/
    api.js            后端 API 客户端（自动 Bearer Token、ApiError）
    token.js          localStorage Token 读写
  pages/
    RealityViewPage.jsx  驾驶演示页（HUD 组件 + 场景生命周期）
    Gta6Page.jsx        GTA6 风格驾驶演示页
    LoginPage.jsx       登录 / 注册页
    NotesPage.jsx       笔记列表、新建、编辑、删除、分页
    AboutPage.jsx        About 页（路由示例）
  styles.css          全部样式
  three/
    RealityView.js    Three.js 场景类（世界构建、相机、交通、动画循环、dispose）
    textures.js       程序化 Canvas 贴图（天空/沥青/水面/混凝土）
    vehicles.js       程序化车辆生成（5 种车型）
.devin/
  skills/             项目级 agent skills（frontend-design、vercel-react-best-practices）
  mcp_config.json     MCP servers（context7 文档查询）
```

## 路由

- `/` — Reality View 驾驶演示
- `/gta6` — 海滨城市驾驶演示：沿 Ocean Drive 接近十字路口，红灯前停稳 3 秒，随后凭左转绿箭头进入 Palm Avenue。可暂停、切换俯视或重播路线。
- `/login` — 登录
- `/register` — 注册（成功后直接登录）
- `/notes` — 我的笔记（受保护路由，未登录会跳转到 `/login`，登录后回到原页面）
- `/about` — About 页
- 未知路径重定向到 `/`；部署端 `wrangler.jsonc` 已配置 `not_found_handling: single-page-application`，支持客户端路由直达/刷新
- 新增页面：在 `src/pages/` 建组件，在 `src/App.jsx` 的 `<Routes>` 里加 `<Route>`，需要时在 `TopNav` 加链接

## 运行

需要 Node.js 18+ 和 pnpm 12。

- 首次在仓库根执行 `pnpm install`
- Windows：双击 `apps/web/start.cmd`（自动安装并启动 dev server）
- 手动（仓库根）：
  ```
  pnpm dev:web        # http://localhost:5173
  ```

## 构建与部署

```
pnpm --filter @reality-view/web build    # 输出到 apps/web/dist
pnpm --filter @reality-view/web preview  # 本地预览构建产物
```

Cloudflare Workers 静态部署（`wrangler.jsonc` 已指向 `dist/`）：

```
pnpm deploy:web       # 仓库根执行，构建后部署
```

线上地址：https://reality-view.heiyanquan.workers.dev

### GitHub Actions 自动部署

push 到 `main` 且改动 `apps/web/**` 或 `packages/shared/**` 时，会自动触发 `.github/workflows/deploy-web.yml`：安装依赖 → 构建 → `wrangler deploy`。也可在仓库 Actions 页面手动 **Run workflow**。

前置条件（已配置）：仓库 Secret `CLOUDFLARE_API_TOKEN`（Workers 编辑权限的 API Token）。

## 调用后端 API

前端通过 `apps/web/src/lib/api.js` 访问 `VITE_API_BASE_URL`：

- 开发环境：`http://localhost:8787`（`apps/web/.env.development`）
- 生产环境：`https://cloudflare-backend.heiyanquan.workers.dev`（`apps/web/.env.production`）

共享的 API 路径、`User` / `Note` 类型在 `packages/shared` 中维护。

认证与笔记功能：

- `AuthContext` 启动时读取 `localStorage` 中的 Token，并调用 `/api/auth/me` 恢复会话；Token 失效（401/403）时自动清除。
- `ProtectedRoute` 保护 `/notes`，未登录访问会带上 `from` 跳转 `/login`，登录成功后返回。
- 笔记页调用 `/api/notes` 的列表、创建、更新、删除接口，默认每页 10 条；标题和内容都做了客户端长度限制。
- 顶栏的 API 状态会请求 `/api/health`，显示在线 / 离线，点击可重试。

> Token 存在 `localStorage`，实现简单但无法防御 XSS。生产环境若有更高安全要求，建议改为 HttpOnly Cookie + CSRF 防护，或改用短期 Access Token + Refresh Token。

---

## 常见问题

**`pnpm install` 报 `ERR_PNPM_IGNORED_BUILDS`（esbuild/workerd）**

pnpm 12 默认禁止依赖的 postinstall 脚本。已在 `pnpm-workspace.yaml` 中通过 `allowBuilds` 放行 `esbuild` 和 `workerd`（wrangler 的本地运行时需要）。若以后新增依赖遇到同样报错，把包名加进该文件即可：

```yaml
allowBuilds:
  esbuild: true
  workerd: true
  <新包名>: true
```

**不要用 `pnpm dlx wrangler`**

`dlx` 在独立缓存目录执行，不读取项目的 `pnpm-workspace.yaml`，会再次触发 `ERR_PNPM_IGNORED_BUILDS`。wrangler 已作为 devDependency 安装，请用 `pnpm exec wrangler <cmd>`。

**`pnpm add` 提示 `minimumReleaseAge`**

pnpm 有供应链防护，默认只安装发布满一定时间的版本。`vite@8.4.0` 因发布时间较新被记录在 `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` 中；其他包被拦时可同样按需豁免，但建议优先等几天或降级版本。

**React StrictMode 下场景被创建两次**

`main.jsx` 开启了 `StrictMode`，开发模式下 `useEffect` 会挂载→卸载→再挂载。`RealityView.dispose()` 已完整清理 RAF、事件监听、几何体/材质/贴图和 renderer，无需特殊处理；但新增副作用时注意必须可重复执行。

## 依赖

- react 19 / react-dom 19 / react-router-dom 7
- three 0.166.1（npm 包，含 `three/addons/`）
- vite 8 + @vitejs/plugin-react
- wrangler 4（devDependency，仅部署用）
- 程序化生成所有几何体与贴图，**不需要外部模型文件**

## 许可证

- three.js：MIT
