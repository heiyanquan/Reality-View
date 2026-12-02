import type { Note } from "@reality-view/shared";

export type NoteRow = {
  id: string;
  user_id: string;
  title: string;
  content: string;
  created_at: number;
  updated_at: number;
};

export function toPublicNote(row: NoteRow): Note {
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listNotes(
  db: D1Database,
  userId: string,
  limit: number,
  offset: number,
): Promise<{ rows: NoteRow[]; total: number }> {
  const [list, count] = await db.batch<NoteRow>([
    db
      .prepare(
        `SELECT * FROM notes WHERE user_id = ?1
         ORDER BY created_at DESC, id DESC
         LIMIT ?2 OFFSET ?3`,
      )
      .bind(userId, limit, offset),
    db.prepare("SELECT COUNT(*) AS total FROM notes WHERE user_id = ?1").bind(userId),
  ]);

  const totalRow = count?.results?.[0] as { total?: number } | undefined;
  return { rows: list?.results ?? [], total: totalRow?.total ?? 0 };
}

export async function findNote(
  db: D1Database,
  userId: string,
  noteId: string,
): Promise<NoteRow | null> {
  return db
    .prepare("SELECT * FROM notes WHERE id = ?1 AND user_id = ?2")
    .bind(noteId, userId)
    .first<NoteRow>();
}

export async function insertNote(
  db: D1Database,
  note: { id: string; userId: string; title: string; content: string; now: number },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO notes (id, user_id, title, content, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?5)`,
    )
    .bind(note.id, note.userId, note.title, note.content, note.now)
    .run();
}

export async function updateNote(
  db: D1Database,
  userId: string,
  noteId: string,
  patch: { title?: string; content?: string },
  now: number,
): Promise<NoteRow | null> {
  const sets: string[] = [];
  const values: unknown[] = [];

  if (patch.title !== undefined) {
    sets.push(`title = ?${values.length + 1}`);
    values.push(patch.title);
  }
  if (patch.content !== undefined) {
    sets.push(`content = ?${values.length + 1}`);
    values.push(patch.content);
  }

  sets.push(`updated_at = ?${values.length + 1}`);
  values.push(now);

  const idIndex = values.length + 1;
  const userIndex = values.length + 2;
  values.push(noteId, userId);

  await db
    .prepare(`UPDATE notes SET ${sets.join(", ")} WHERE id = ?${idIndex} AND user_id = ?${userIndex}`)
    .bind(...values)
    .run();

  return findNote(db, userId, noteId);
}

export async function deleteNote(
  db: D1Database,
  userId: string,
  noteId: string,
): Promise<boolean> {
  const result = await db
    .prepare("DELETE FROM notes WHERE id = ?1 AND user_id = ?2")
    .bind(noteId, userId)
    .run();
  return (result.meta.changes ?? 0) > 0;
}
