/**
 * 前后端共享的契约：只放类型、常量，不放服务端逻辑或密钥。
 * 后端（TS）可直接引用类型；前端（JS）可引用 API_ROUTES 常量并配合 JSDoc。
 */

export type User = {
  id: string;
  email: string;
  name: string | null;
  createdAt: number;
};

export type AuthResponse = {
  user: User;
  token: string;
  expiresIn: number;
};

export type Note = {
  id: string;
  title: string;
  content: string;
  createdAt: number;
  updatedAt: number;
};

export type Pagination = {
  limit: number;
  offset: number;
  total: number;
};

export type NoteListResponse = {
  items: Note[];
  pagination: Pagination;
};

export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  requestId?: string;
};

export type HealthResponse = {
  status: "ok";
  environment: string;
  time: string;
};

/** 后端 API 路径（不含 host），前后端共用，避免手写字符串漂移 */
export const API_ROUTES = {
  health: "/api/health",
  register: "/api/auth/register",
  login: "/api/auth/login",
  me: "/api/auth/me",
  notes: "/api/notes",
  note: (id: string) => `/api/notes/${encodeURIComponent(id)}`,
} as const;

export const TOKEN_STORAGE_KEY = "reality-view.token";
