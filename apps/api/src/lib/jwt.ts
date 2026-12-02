import { sign, verify } from "hono/jwt";
import type { Bindings, PublicUser } from "../types";
import { HttpError } from "./errors";

/** Access Token 有效期：7 天。若需要「立即失效 / 主动登出」，应改为短时效 + Refresh Token 存储。 */
export const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7;
const MIN_SECRET_LENGTH = 32;

export type AccessTokenPayload = {
  sub: string;
  email: string;
  iat: number;
  exp: number;
};

export function getJwtSecret(env: Bindings): string {
  const secret = env.JWT_SECRET?.trim() ?? "";
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new HttpError(
      500,
      "SERVER_MISCONFIGURED",
      `服务端 JWT_SECRET 未配置或长度不足 ${MIN_SECRET_LENGTH} 位，请使用 wrangler secret 配置`,
    );
  }
  return secret;
}

export async function issueAccessToken(user: PublicUser, secret: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload: AccessTokenPayload = {
    sub: user.id,
    email: user.email,
    iat: now,
    exp: now + TOKEN_TTL_SECONDS,
  };
  return sign(payload, secret, "HS256");
}

export async function verifyAccessToken(
  token: string,
  secret: string,
): Promise<AccessTokenPayload> {
  const payload = await verify(token, secret, "HS256");
  if (typeof payload.sub !== "string" || typeof payload.exp !== "number") {
    throw new Error("Token payload is malformed");
  }
  return payload as AccessTokenPayload;
}
