import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { api } from '../lib/api.js';

function describeError(error) {
  const details = error?.body?.error?.details;
  if (Array.isArray(details) && details.length > 0) {
    return details.map((detail) => detail.message).filter(Boolean).join('；');
  }
  return error?.message || '请求失败，请稍后重试';
}

export default function LoginPage({ mode = 'login' }) {
  const isRegister = mode === 'register';
  const { isAuthenticated, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const from = location.state?.from;
  const redirectTo = from ? `${from.pathname ?? '/notes'}${from.search ?? ''}` : '/notes';

  if (isAuthenticated) {
    return <Navigate to={redirectTo} replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;

    setError('');

    if (!email.trim()) {
      setError('请输入邮箱');
      return;
    }
    if (isRegister && password.length < 8) {
      setError('密码至少 8 位');
      return;
    }
    if (!password) {
      setError('请输入密码');
      return;
    }

    setSubmitting(true);
    try {
      if (isRegister) {
        await register({
          email: email.trim(),
          password,
          ...(name.trim() ? { name: name.trim() } : {}),
        });
      } else {
        await login(email.trim(), password);
      }
      navigate(redirectTo, { replace: true });
    } catch (submitError) {
      setError(describeError(submitError));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <h1>{isRegister ? '创建账号' : '登录'}</h1>
        <p className="auth-sub">
          {isRegister
            ? '注册后即可保存和管理你的笔记。'
            : '登录后可以创建、编辑和删除自己的笔记。'}
        </p>

        <form onSubmit={handleSubmit} noValidate>
          <div className="field">
            <label htmlFor="auth-email">邮箱</label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              required
            />
          </div>

          {isRegister && (
            <div className="field">
              <label htmlFor="auth-name">昵称（可选）</label>
              <input
                id="auth-name"
                type="text"
                autoComplete="nickname"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="最多 50 个字符"
                maxLength={50}
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="auth-password">密码</label>
            <input
              id="auth-password"
              type="password"
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={isRegister ? '至少 8 位' : '请输入密码'}
              required
            />
          </div>

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          <button type="submit" className="auth-submit" disabled={submitting}>
            {submitting ? '请稍候…' : isRegister ? '注册并登录' : '登录'}
          </button>
        </form>

        <p className="auth-switch">
          {isRegister ? (
            <>
              已有账号？<Link to="/login" state={location.state}>去登录</Link>
            </>
          ) : (
            <>
              还没有账号？<Link to="/register" state={location.state}>立即注册</Link>
            </>
          )}
        </p>

        <p className="auth-note">
          API：<code>{api.baseUrl}</code>
        </p>
      </section>
    </main>
  );
}
