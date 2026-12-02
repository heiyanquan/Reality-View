import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { secureHeaders } from "hono/secure-headers";
import type { AppEnv } from "./types";
import { authRoutes } from "./routes/auth";
import { noteRoutes } from "./routes/notes";
import { errorHandler, notFoundHandler, requestId } from "./middleware/error";

const app = new Hono<AppEnv>();

app.use("*", requestId);
app.use("*", logger());
app.use("*", secureHeaders());

app.use("/api/*", (c, next) =>
  cors({
    origin: (origin) => {
      const configured = (c.env.CORS_ORIGIN ?? "*")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean);

      if (configured.includes("*")) return "*";
      if (!origin) return configured[0] ?? undefined;
      return configured.includes(origin) ? origin : undefined;
    },
    allowMethods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
    exposeHeaders: ["X-Request-Id"],
    maxAge: 86400,
  })(c, next),
);

app.get("/", (c) =>
  c.json({
    name: "cloudflare-backend",
    status: "ok",
    docs: "/api/health",
  }),
);

app.get("/api/health", (c) =>
  c.json({
    status: "ok",
    environment: c.env.ENVIRONMENT ?? "unknown",
    time: new Date().toISOString(),
  }),
);

app.route("/api/auth", authRoutes);
app.route("/api/notes", noteRoutes);

app.notFound(notFoundHandler);
app.onError(errorHandler);

export default app;
