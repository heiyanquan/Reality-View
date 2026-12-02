import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../types";
import {
  deleteNote,
  findNote,
  insertNote,
  listNotes,
  toPublicNote,
  updateNote,
} from "../db/notes";
import { HttpError } from "../lib/errors";
import { validateJson, validateParam, validateQuery } from "../lib/validate";
import { requireAuth } from "../middleware/auth";

const noteIdParam = z.object({ id: z.string().min(1, "id 不能为空") });

const listQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
});

const createSchema = z.object({
  title: z.string().trim().min(1, "标题不能为空").max(200, "标题最多 200 字"),
  content: z.string().max(50_000, "内容最多 50000 字").default(""),
});

const updateSchema = z
  .object({
    title: z.string().trim().min(1, "标题不能为空").max(200, "标题最多 200 字").optional(),
    content: z.string().max(50_000, "内容最多 50000 字").optional(),
  })
  .refine((value) => value.title !== undefined || value.content !== undefined, {
    message: "至少需要提供 title 或 content",
  });

export const noteRoutes = new Hono<AppEnv>();

// 所有笔记接口都需要登录
noteRoutes.use("*", requireAuth);

noteRoutes.get("/", validateQuery(listQuery), async (c) => {
  const { limit, offset } = c.req.valid("query");
  const { rows, total } = await listNotes(c.env.DB, c.get("userId"), limit, offset);
  return c.json({
    items: rows.map(toPublicNote),
    pagination: { limit, offset, total },
  });
});

noteRoutes.post("/", validateJson(createSchema), async (c) => {
  const { title, content } = c.req.valid("json");
  const now = Date.now();
  const id = crypto.randomUUID();

  await insertNote(c.env.DB, {
    id,
    userId: c.get("userId"),
    title,
    content,
    now,
  });

  return c.json(
    {
      note: {
        id,
        title,
        content,
        createdAt: now,
        updatedAt: now,
      },
    },
    201,
  );
});

noteRoutes.get("/:id", validateParam(noteIdParam), async (c) => {
  const { id } = c.req.valid("param");
  const row = await findNote(c.env.DB, c.get("userId"), id);
  if (!row) throw new HttpError(404, "NOTE_NOT_FOUND", "笔记不存在");
  return c.json({ note: toPublicNote(row) });
});

noteRoutes.patch(
  "/:id",
  validateParam(noteIdParam),
  validateJson(updateSchema),
  async (c) => {
    const { id } = c.req.valid("param");
    const patch = c.req.valid("json");

    const row = await updateNote(c.env.DB, c.get("userId"), id, patch, Date.now());
    if (!row) throw new HttpError(404, "NOTE_NOT_FOUND", "笔记不存在");
    return c.json({ note: toPublicNote(row) });
  },
);

noteRoutes.delete("/:id", validateParam(noteIdParam), async (c) => {
  const { id } = c.req.valid("param");
  const deleted = await deleteNote(c.env.DB, c.get("userId"), id);
  if (!deleted) throw new HttpError(404, "NOTE_NOT_FOUND", "笔记不存在");
  return c.body(null, 204);
});
