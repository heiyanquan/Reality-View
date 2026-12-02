import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';

const INITIAL = { status: 'checking', environment: '', error: '' };

export default function ApiStatus() {
  const [state, setState] = useState(INITIAL);

  const check = useCallback(async () => {
    setState({ status: 'checking', environment: '', error: '' });
    try {
      const data = await api.health();
      setState({ status: 'online', environment: data.environment, error: '' });
    } catch (error) {
      setState({
        status: 'offline',
        environment: '',
        error: error?.message || '无法连接到 API',
      });
    }
  }, []);

  useEffect(() => {
    check();
  }, [check]);

  const label =
    state.status === 'online' ? 'API 在线' : state.status === 'offline' ? 'API 离线' : '检测中';

  const title =
    state.status === 'online'
      ? `${api.baseUrl}（${state.environment || 'unknown'}）`
      : state.status === 'offline'
        ? `${api.baseUrl}\n${state.error}\n点击重试`
        : `正在检测 ${api.baseUrl}`;

  return (
    <button
      type="button"
      className={`api-status ${state.status}`}
      onClick={check}
      title={title}
      aria-label={`${label}，点击重新检测`}
    >
      <span className="api-dot" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
