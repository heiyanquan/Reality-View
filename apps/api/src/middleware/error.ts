import type { ErrorHandler, MiddlewareHandler, NotFoundHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import type { AppEnv } from "../types";
import { HttpError } from "../lib/errors";

/** 为每个请求生成/透传 requestId，便于日志排查 */
export const requestId: MiddlewareHandler<AppEnv> = async (c, next) => {
  const id = c.req.header("cf-ray") ?? crypto.randomUUID();
  c.set("requestId", id);
  c.header("X-Request-Id", id);
  await next();
};

export const errorHandler: ErrorHandler<AppEnv> = (err, c) => {
  const requestId = c.get("requestId") ?? "";

  if (err instanceof HttpError) {
    return c.json(
      {
        error: {
          code: err.code,
          message: err.message,
          ...(err.details === undefined ? {} : { details: err.details }),
        },
        requestId,
      },
      err.status,
    );
  }

  if (err instanceof SyntaxError) {
    return c.json(
      { error: { code: "INVALID_JSON", message: "请求体不是合法的 JSON" }, requestId },
      400,
    );
  }

  // Hono 内置校验器（如 JSON body 解析失败）抛出的 HTTPException
  if (err instanceof HTTPException) {
    const malformedJson = /json/i.test(err.message);
    return c.json(
      {
        error: {
          code: malformedJson ? "INVALID_JSON" : "HTTP_ERROR",
          message: malformedJson ? "请求体不是合法的 JSON" : err.message,
        },
        requestId,
      },
      err.status,
    );
  }

  console.error("Unhandled error", { requestId, path: c.req.path, err });
  return c.json(
    { error: { code: "INTERNAL_ERROR", message: "服务器内部错误" }, requestId },
    500,
  );
};

export const notFoundHandler: NotFoundHandler<AppEnv> = (c) =>
  c.json(
    {
      error: {
        code: "NOT_FOUND",
        message: `接口不存在: ${c.req.method} ${c.req.path}`,
      },
    },
    404,
  );
