import { NavLink } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import ApiStatus from './ApiStatus.jsx';

export default function TopNav() {
  const { user, loading, isAuthenticated, logout } = useAuth();

  return (
    <nav id="topnav">
      <NavLink to="/" end className={({ isActive }) => (isActive ? 'active' : '')}>
        Reality View
      </NavLink>
      <NavLink to="/gta6" className={({ isActive }) => (isActive ? 'active' : '')}>
        GTA6
      </NavLink>
      <NavLink to="/notes" className={({ isActive }) => (isActive ? 'active' : '')}>
        Notes
      </NavLink>
      <NavLink to="/about" className={({ isActive }) => (isActive ? 'active' : '')}>
        About
      </NavLink>

      <span className="nav-divider" aria-hidden="true" />
      <ApiStatus />

      {loading ? (
        <span className="nav-hint">…</span>
      ) : isAuthenticated ? (
        <span className="nav-user">
          <span className="nav-avatar" title={user.email}>
            {(user.name || user.email).slice(0, 1).toUpperCase()}
          </span>
          <button type="button" className="nav-logout" onClick={logout}>
            退出
          </button>
        </span>
      ) : (
        <NavLink to="/login" className={({ isActive }) => (isActive ? 'active' : '')}>
          登录
        </NavLink>
      )}
    </nav>
  );
}
