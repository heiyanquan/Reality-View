import { SELF, env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";

const BASE = "https://example.com";

type JsonBody = Record<string, any>;

async function readJson(res: Response): Promise<JsonBody> {
  return (await res.json()) as JsonBody;
}

async function register(overrides: { email?: string; password?: string; name?: string } = {}) {
  const email = overrides.email ?? `user-${crypto.randomUUID()}@example.com`;
  const password = overrides.password ?? "password123";
  const res = await SELF.fetch(`${BASE}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email,
      password,
      ...(overrides.name === undefined ? {} : { name: overrides.name }),
    }),
  });
  const body = await readJson(res);
  return { res, body, email, password, token: body.token as string | undefined };
}

function bearer(token: string) {
  return { Authorization: `Bearer ${token}` };
}

beforeEach(async () => {
  await env.DB.batch([env.DB.prepare("DELETE FROM notes"), env.DB.prepare("DELETE FROM users")]);
});

describe("health", () => {
  it("returns ok", async () => {
    const res = await SELF.fetch(`${BASE}/api/health`);
    expect(res.status).toBe(200);
    const body = await readJson(res);
    expect(body.status).toBe("ok");
  });

  it("returns 404 for unknown routes", async () => {
    const res = await SELF.fetch(`${BASE}/api/nope`);
    expect(res.status).toBe(404);
    expect((await readJson(res)).error.code).toBe("NOT_FOUND");
  });
});

describe("auth", () => {
  it("registers a user and returns a usable token", async () => {
    const { res, body, email } = await register({ name: "Alice", email: "Alice@Example.com" });
    expect(res.status).toBe(201);
    expect(body.token).toBeTypeOf("string");
    expect(body.user.email).toBe("alice@example.com");
    expect(body.user.name).toBe("Alice");
    expect(body.user).not.toHaveProperty("password_hash");

    const me = await SELF.fetch(`${BASE}/api/auth/me`, { headers: bearer(body.token) });
    expect(me.status).toBe(200);
    expect((await readJson(me)).user.email).toBe("alice@example.com");
  });

  it("rejects duplicate emails", async () => {
    const { email } = await register();
    const second = await register({ email });
    expect(second.res.status).toBe(409);
    expect(second.body.error.code).toBe("EMAIL_TAKEN");
  });

  it("validates the request body", async () => {
    const res = await SELF.fetch(`${BASE}/api/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "not-an-email", password: "short" }),
    });
    expect(res.status).toBe(400);
    const body = await readJson(res);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.details.length).toBeGreaterThan(0);
  });

  it("rejects malformed JSON", async () => {
    const res = await SELF.fetch(`${BASE}/api/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not json",
    });
    expect(res.status).toBe(400);
    expect((await readJson(res)).error.code).toBe("INVALID_JSON");
  });

  it("logs in with correct credentials only", async () => {
    const { email, password } = await register();

    const bad = await SELF.fetch(`${BASE}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password: "wrong-password" }),
    });
    expect(bad.status).toBe(401);
    expect((await readJson(bad)).error.code).toBe("INVALID_CREDENTIALS");

    const ok = await SELF.fetch(`${BASE}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    expect(ok.status).toBe(200);
    expect((await readJson(ok)).token).toBeTypeOf("string");
  });

  it("requires a token for protected routes", async () => {
    const res = await SELF.fetch(`${BASE}/api/auth/me`);
    expect(res.status).toBe(401);
    expect((await readJson(res)).error.code).toBe("UNAUTHORIZED");

    const badToken = await SELF.fetch(`${BASE}/api/auth/me`, { headers: bearer("not-a-jwt") });
    expect(badToken.status).toBe(401);
    expect((await readJson(badToken)).error.code).toBe("INVALID_TOKEN");
  });
});

describe("notes", () => {
  it("supports full CRUD for the owner", async () => {
    const { token } = await register();
    if (!token) throw new Error("registration failed");

    const created = await SELF.fetch(`${BASE}/api/notes`, {
      method: "POST",
      headers: { ...bearer(token), "content-type": "application/json" },
      body: JSON.stringify({ title: "第一篇笔记", content: "hello" }),
    });
    expect(created.status).toBe(201);
    const { note } = await readJson(created);
    expect(note.title).toBe("第一篇笔记");

    const list = await SELF.fetch(`${BASE}/api/notes?limit=10`, { headers: bearer(token) });
    expect(list.status).toBe(200);
    const listed = await readJson(list);
    expect(listed.items).toHaveLength(1);
    expect(listed.pagination.total).toBe(1);

    const patched = await SELF.fetch(`${BASE}/api/notes/${note.id}`, {
      method: "PATCH",
      headers: { ...bearer(token), "content-type": "application/json" },
      body: JSON.stringify({ content: "updated" }),
    });
    expect(patched.status).toBe(200);
    expect((await readJson(patched)).note.content).toBe("updated");

    const removed = await SELF.fetch(`${BASE}/api/notes/${note.id}`, {
      method: "DELETE",
      headers: bearer(token),
    });
    expect(removed.status).toBe(204);

    const missing = await SELF.fetch(`${BASE}/api/notes/${note.id}`, { headers: bearer(token) });
    expect(missing.status).toBe(404);
    expect((await readJson(missing)).error.code).toBe("NOTE_NOT_FOUND");
  });

  it("isolates data between users", async () => {
    const alice = await register();
    const bob = await register();
    if (!alice.token || !bob.token) throw new Error("registration failed");

    const created = await SELF.fetch(`${BASE}/api/notes`, {
      method: "POST",
      headers: { ...bearer(alice.token), "content-type": "application/json" },
      body: JSON.stringify({ title: "alice only" }),
    });
    const { note } = await readJson(created);

    const bobList = await SELF.fetch(`${BASE}/api/notes`, { headers: bearer(bob.token) });
    expect((await readJson(bobList)).items).toHaveLength(0);

    const bobRead = await SELF.fetch(`${BASE}/api/notes/${note.id}`, { headers: bearer(bob.token) });
    expect(bobRead.status).toBe(404);

    const bobDelete = await SELF.fetch(`${BASE}/api/notes/${note.id}`, {
      method: "DELETE",
      headers: bearer(bob.token),
    });
    expect(bobDelete.status).toBe(404);
  });

  it("rejects invalid pagination params", async () => {
    const { token } = await register();
    if (!token) throw new Error("registration failed");

    const res = await SELF.fetch(`${BASE}/api/notes?limit=999`, { headers: bearer(token) });
    expect(res.status).toBe(400);
    expect((await readJson(res)).error.code).toBe("VALIDATION_ERROR");
  });
});
