import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../types";
import { findUserById, toPublicUser } from "../db/users";
import { HttpError } from "../lib/errors";
import { getJwtSecret, verifyAccessToken } from "../lib/jwt";

/** 校验 Bearer Token，并把当前用户挂到 context */
export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const header = c.req.header("Authorization");
  if (!header?.startsWith("Bearer ")) {
    throw new HttpError(401, "UNAUTHORIZED", "缺少 Authorization: Bearer <token> 请求头");
  }

  const token = header.slice("Bearer ".length).trim();
  if (!token) throw new HttpError(401, "UNAUTHORIZED", "Token 为空");

  let payload;
  try {
    payload = await verifyAccessToken(token, getJwtSecret(c.env));
  } catch {
    throw new HttpError(401, "INVALID_TOKEN", "Token 无效或已过期");
  }

  const row = await findUserById(c.env.DB, payload.sub);
  if (!row) throw new HttpError(401, "INVALID_TOKEN", "Token 对应的用户不存在");

  const user = toPublicUser(row);
  c.set("userId", user.id);
  c.set("user", user);
  await next();
};
