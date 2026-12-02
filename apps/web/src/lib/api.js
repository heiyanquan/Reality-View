import { API_ROUTES } from "@reality-view/shared";

const BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8787").replace(
  /\/$/,
  "",
);

export class ApiError extends Error {
  /**
   * @param {number} status
   * @param {unknown} body
   */
  constructor(status, body) {
    super(
      body && typeof body === "object" && "error" in body && body.error?.message
        ? body.error.message
        : `请求失败（HTTP ${status}）`,
    );
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

/**
 * @param {string} path
 * @param {{ method?: string, body?: unknown, token?: string, signal?: AbortSignal }} [options]
 */
async function request(path, options = {}) {
  const { method = "GET", body, token, signal } = options;

  /** @type {Record<string, string>} */
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });

  if (response.status === 204) return null;

  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, data);
  return data;
}

export const api = {
  baseUrl: BASE_URL,

  health: () => request(API_ROUTES.health),

  /**
   * @param {{ email: string, password: string, name?: string }} input
   */
  register: (input) => request(API_ROUTES.register, { method: "POST", body: input }),

  /**
   * @param {{ email: string, password: string }} input
   */
  login: (input) => request(API_ROUTES.login, { method: "POST", body: input }),

  /**
   * @param {string} token
   */
  me: (token) => request(API_ROUTES.me, { token }),

  /**
   * @param {string} token
   * @param {{ limit?: number, offset?: number }} [params]
   */
  listNotes: (token, params = {}) => {
    const query = new URLSearchParams();
    if (params.limit !== undefined) query.set("limit", String(params.limit));
    if (params.offset !== undefined) query.set("offset", String(params.offset));
    const suffix = query.size > 0 ? `?${query.toString()}` : "";
    return request(`${API_ROUTES.notes}${suffix}`, { token });
  },

  /**
   * @param {string} token
   * @param {{ title: string, content?: string }} input
   */
  createNote: (token, input) =>
    request(API_ROUTES.notes, { method: "POST", body: input, token }),

  /**
   * @param {string} token
   * @param {string} id
   */
  getNote: (token, id) => request(API_ROUTES.note(id), { token }),

  /**
   * @param {string} token
   * @param {string} id
   * @param {{ title?: string, content?: string }} patch
   */
  updateNote: (token, id, patch) =>
    request(API_ROUTES.note(id), { method: "PATCH", body: patch, token }),

  /**
   * @param {string} token
   * @param {string} id
   */
  deleteNote: (token, id) =>
    request(API_ROUTES.note(id), { method: "DELETE", token }),
};

export default api;
