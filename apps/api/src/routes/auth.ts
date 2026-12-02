import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv, PublicUser } from "../types";
import { findUserByEmail, insertUser, toPublicUser } from "../db/users";
import { HttpError, isUniqueConstraintError } from "../lib/errors";
import { getJwtSecret, issueAccessToken, TOKEN_TTL_SECONDS } from "../lib/jwt";
import {
  DUMMY_PASSWORD_HASH,
  hashPassword,
  resolveIterations,
  verifyPassword,
} from "../lib/password";
import { validateJson } from "../lib/validate";
import { requireAuth } from "../middleware/auth";

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "邮箱长度不合法")
  .max(254, "邮箱长度不合法")
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "邮箱格式不正确");

const registerSchema = z.object({
  email: emailSchema,
  password: z.string().min(8, "密码至少 8 位").max(128, "密码最多 128 位"),
  name: z.string().trim().min(1, "昵称不能为空").max(50, "昵称最多 50 字").optional(),
});

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "请输入密码").max(128, "密码最多 128 位"),
});

export const authRoutes = new Hono<AppEnv>();

authRoutes.post("/register", validateJson(registerSchema), async (c) => {
  const { email, password, name } = c.req.valid("json");
  const db = c.env.DB;

  // 先查一次给出友好的 409；并发下仍可能撞唯一索引，下面兜底
  if (await findUserByEmail(db, email)) {
    throw new HttpError(409, "EMAIL_TAKEN", "该邮箱已被注册");
  }

  const passwordHash = await hashPassword(
    password,
    resolveIterations(c.env.PBKDF2_ITERATIONS),
  );
  const now = Date.now();

  const user: PublicUser = {
    id: crypto.randomUUID(),
    email,
    name: name ?? null,
    createdAt: now,
  };

  try {
    await insertUser(db, {
      id: user.id,
      email: user.email,
      name: user.name,
      passwordHash,
      now,
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new HttpError(409, "EMAIL_TAKEN", "该邮箱已被注册");
    }
    throw error;
  }

  const token = await issueAccessToken(user, getJwtSecret(c.env));
  return c.json({ user, token, expiresIn: TOKEN_TTL_SECONDS }, 201);
});

authRoutes.post("/login", validateJson(loginSchema), async (c) => {
  const { email, password } = c.req.valid("json");
  const row = await findUserByEmail(c.env.DB, email);

  // 用户不存在时也跑一次哈希，避免通过响应时间枚举邮箱
  const valid = await verifyPassword(password, row?.password_hash ?? DUMMY_PASSWORD_HASH);
  if (!row || !valid) {
    throw new HttpError(401, "INVALID_CREDENTIALS", "邮箱或密码错误");
  }

  const user = toPublicUser(row);
  const token = await issueAccessToken(user, getJwtSecret(c.env));
  return c.json({ user, token, expiresIn: TOKEN_TTL_SECONDS });
});

authRoutes.get("/me", requireAuth, (c) => c.json({ user: c.get("user") }));
