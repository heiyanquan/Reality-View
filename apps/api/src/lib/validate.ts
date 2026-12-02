import { zValidator } from "@hono/zod-validator";
import type { Context } from "hono";
import type { ZodType } from "zod";

export type ValidationIssue = {
  path: string;
  message: string;
};

/** zod 的 issues 结构，避免直接依赖具体的 ZodError 泛型 */
type IssuesLike = {
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>;
};

export function validationErrorBody(error: IssuesLike) {
  return {
    error: {
      code: "VALIDATION_ERROR",
      message: "请求参数不合法",
      details: error.issues.map<ValidationIssue>((issue) => ({
        path: issue.path.map((part) => String(part)).join("."),
        message: issue.message,
      })),
    },
  };
}

function invalid(error: IssuesLike, c: Context) {
  return c.json(validationErrorBody(error), 400);
}

/** 与 zValidator 一致，但把错误响应统一成项目的 error 结构 */
export function validateJson<T extends ZodType>(schema: T) {
  return zValidator("json", schema, (result, c) => {
    if (!result.success) return invalid(result.error, c);
  });
}

export function validateQuery<T extends ZodType>(schema: T) {
  return zValidator("query", schema, (result, c) => {
    if (!result.success) return invalid(result.error, c);
  });
}

export function validateParam<T extends ZodType>(schema: T) {
  return zValidator("param", schema, (result, c) => {
    if (!result.success) return invalid(result.error, c);
  });
}
