import type { User } from "@reality-view/shared";

/** Worker 运行时绑定（与 wrangler.jsonc 对应） */
export type Bindings = {
  DB: D1Database;
  JWT_SECRET: string;
  CORS_ORIGIN?: string;
  PBKDF2_ITERATIONS?: string;
  ENVIRONMENT?: string;
};

/** 对外返回的用户结构，与 shared 包保持同一定义 */
export type PublicUser = User;

export type Variables = {
  requestId: string;
  userId: string;
  user: PublicUser;
};

export type AppEnv = {
  Bindings: Bindings;
  Variables: Variables;
};
