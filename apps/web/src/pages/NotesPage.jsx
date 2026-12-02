import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { api } from '../lib/api.js';

const PAGE_SIZE = 10;

function describeError(error) {
  const details = error?.body?.error?.details;
  if (Array.isArray(details) && details.length > 0) {
    return details.map((detail) => detail.message).filter(Boolean).join('；');
  }
  return error?.message || '请求失败，请稍后重试';
}

function formatTime(timestamp) {
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(timestamp));
  } catch {
    return '';
  }
}

export default function NotesPage() {
  const { user, token, logout } = useAuth();

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState('');

  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const handleUnauthorized = useCallback(() => {
    logout();
  }, [logout]);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const data = await api.listNotes(token, {
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      });
      setItems(Array.isArray(data?.items) ? data.items : []);
      setTotal(data?.pagination?.total ?? 0);
    } catch (loadError) {
      if (loadError?.status === 401) {
        handleUnauthorized();
        return;
      }
      setError(describeError(loadError));
    } finally {
      setLoading(false);
    }
  }, [token, page, handleUnauthorized]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleCreate(event) {
    event.preventDefault();
    if (creating) return;

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError('标题不能为空');
      return;
    }

    setCreating(true);
    setFormError('');
    try {
      await api.createNote(token, { title: trimmedTitle, content });
      setTitle('');
      setContent('');
      if (page === 0) {
        await load();
      } else {
        setPage(0);
      }
    } catch (createError) {
      if (createError?.status === 401) {
        handleUnauthorized();
        return;
      }
      setFormError(describeError(createError));
    } finally {
      setCreating(false);
    }
  }

  function startEdit(note) {
    setEditingId(note.id);
    setEditTitle(note.title);
    setEditContent(note.content ?? '');
    setError('');
  }

  function cancelEdit() {
    setEditingId(null);
    setEditTitle('');
    setEditContent('');
  }

  async function handleSaveEdit(id) {
    if (saving) return;
    const trimmedTitle = editTitle.trim();
    if (!trimmedTitle) {
      setError('标题不能为空');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const data = await api.updateNote(token, id, {
        title: trimmedTitle,
        content: editContent,
      });
      setItems((previous) =>
        previous.map((item) => (item.id === id ? data.note : item)),
      );
      cancelEdit();
    } catch (saveError) {
      if (saveError?.status === 401) {
        handleUnauthorized();
        return;
      }
      setError(describeError(saveError));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(note) {
    if (deletingId) return;
    if (!window.confirm(`确定删除「${note.title}」？`)) return;

    setDeletingId(note.id);
    setError('');
    try {
      await api.deleteNote(token, note.id);
      setItems((previous) => previous.filter((item) => item.id !== note.id));
      setTotal((previous) => Math.max(0, previous - 1));

      if (items.length === 1 && page > 0) {
        setPage(page - 1);
      }
    } catch (deleteError) {
      if (deleteError?.status === 401) {
        handleUnauthorized();
        return;
      }
      setError(describeError(deleteError));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <main className="notes-page">
      <div className="notes-inner">
        <header className="notes-header">
          <div>
            <h1>我的笔记</h1>
            <p className="notes-meta">
              {user?.name || user?.email} · 共 {total} 条
            </p>
          </div>
        </header>

        <form className="note-form" onSubmit={handleCreate}>
          <div className="field">
            <label htmlFor="note-title">新笔记</label>
            <input
              id="note-title"
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="标题（必填，最多 200 字）"
              maxLength={200}
            />
          </div>
          <div className="field">
            <label htmlFor="note-content">内容</label>
            <textarea
              id="note-content"
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder="写点什么…（可选，最多 50000 字）"
              rows={3}
              maxLength={50000}
            />
          </div>
          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}
          <div className="note-form-actions">
            <button type="submit" className="auth-submit" disabled={creating}>
              {creating ? '保存中…' : '添加笔记'}
            </button>
          </div>
        </form>

        {error && (
          <p className="form-error" role="alert">
            {error}{' '}
            <button type="button" className="text-btn" onClick={load}>
              重试
            </button>
          </p>
        )}

        {loading && items.length === 0 && <p className="notes-empty">正在加载笔记…</p>}

        {!loading && items.length === 0 && !error && (
          <p className="notes-empty">还没有笔记，先写一条吧。</p>
        )}

        <div className="note-list">
          {items.map((note) => (
            <article className="note-card" key={note.id}>
              {editingId === note.id ? (
                <div className="note-edit">
                  <div className="field">
                    <label htmlFor={`edit-title-${note.id}`}>标题</label>
                    <input
                      id={`edit-title-${note.id}`}
                      type="text"
                      value={editTitle}
                      onChange={(event) => setEditTitle(event.target.value)}
                      maxLength={200}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor={`edit-content-${note.id}`}>内容</label>
                    <textarea
                      id={`edit-content-${note.id}`}
                      value={editContent}
                      onChange={(event) => setEditContent(event.target.value)}
                      rows={4}
                      maxLength={50000}
                    />
                  </div>
                  <div className="note-actions">
                    <button
                      type="button"
                      className="auth-submit compact"
                      onClick={() => handleSaveEdit(note.id)}
                      disabled={saving}
                    >
                      {saving ? '保存中…' : '保存'}
                    </button>
                    <button type="button" className="text-btn" onClick={cancelEdit}>
                      取消
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="note-card-head">
                    <h2>{note.title}</h2>
                    <time dateTime={new Date(note.updatedAt).toISOString()}>
                      {formatTime(note.updatedAt)}
                    </time>
                  </div>
                  {note.content && <p className="note-content">{note.content}</p>}
                  <div className="note-actions">
                    <button type="button" className="text-btn" onClick={() => startEdit(note)}>
                      编辑
                    </button>
                    <button
                      type="button"
                      className="text-btn danger"
                      onClick={() => handleDelete(note)}
                      disabled={deletingId === note.id}
                    >
                      {deletingId === note.id ? '删除中…' : '删除'}
                    </button>
                  </div>
                </>
              )}
            </article>
          ))}
        </div>

        {totalPages > 1 && (
          <nav className="pager" aria-label="分页">
            <button
              type="button"
              className="text-btn"
              onClick={() => setPage((current) => Math.max(0, current - 1))}
              disabled={page === 0 || loading}
            >
              ← 上一页
            </button>
            <span>
              第 {page + 1} / {totalPages} 页
            </span>
            <button
              type="button"
              className="text-btn"
              onClick={() => setPage((current) => Math.min(totalPages - 1, current + 1))}
              disabled={page >= totalPages - 1 || loading}
            >
              下一页 →
            </button>
          </nav>
        )}
      </div>
    </main>
  );
}
