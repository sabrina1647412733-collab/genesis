import { useEffect, useRef, useState } from 'react';
import { login, register, passwordLogin, type AuthStatus } from './auth';
import './styles/login.css';

type Mode = 'login' | 'register';

export default function Login({
  status,
  onSuccess,
  onClose,
}: {
  status: AuthStatus;
  onSuccess: () => void;
  onClose?: () => void;
}) {
  const passwordMode = status.mode === 'password';
  const [mode, setMode] = useState<Mode>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const userRef = useRef<HTMLInputElement>(null);
  const passRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    (passwordMode ? passRef : userRef).current?.focus();
  }, [mode, passwordMode]);
  useEffect(() => {
    if (!onClose) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (passwordMode) {
      if (!password) return;
      setBusy(true);
      try {
        await passwordLogin(password);
        onSuccess();
      } catch (e) {
        setError((e as Error).message);
        setPassword('');
      } finally {
        setBusy(false);
      }
      return;
    }
    if (mode === 'register') {
      if (!/^[a-z0-9_]{3,40}$/.test(username)) {
        setError('用户名只能用小写字母、数字和下划线，3–40 位');
        return;
      }
      if (password.length < 8) {
        setError('密码至少 8 位');
        return;
      }
      if (password !== confirm) {
        setError('两次输入的密码不一致');
        return;
      }
    }
    setBusy(true);
    try {
      if (mode === 'register') await register(username, password, displayName);
      else await login(username, password);
      onSuccess();
    } catch (e) {
      setError((e as Error).message);
      setPassword('');
      setConfirm('');
    } finally {
      setBusy(false);
    }
  }

  const registering = !passwordMode && mode === 'register';
  return (
    <div
      className="login-screen"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <form className="login-card" onSubmit={submit}>
        {onClose && (
          <button type="button" className="login-close" onClick={onClose} aria-label="关闭登录">
            关闭 ×
          </button>
        )}
        <div className="login-brand">
          <svg
            viewBox="0 0 24 30"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.2"
            aria-hidden="true"
          >
            <path d="M3 1c0 7 18 7 18 14S3 22 3 29M21 1c0 7-18 7-18 14s18 7 18 14" />
            <path d="M6 5h12M4 14h16M6 25h12M8 9h8M8 21h8" opacity=".5" />
          </svg>
          <span>GENESIS</span>
        </div>

        <h1>{passwordMode ? '访问验证' : registering ? '创建账号' : '登录'}</h1>
        <p className="login-note">
          {passwordMode
            ? '本平台已设置访问密码，请输入后进入。'
            : registering
              ? '创建账号后自动登录；第一个注册的账号成为管理员。'
              : '使用账号登录，继续你的研究工作台与实验记录。'}
        </p>

        {!passwordMode && (
          <>
            <label className="login-field">
              <span>用户名</span>
              <input
                ref={userRef}
                value={username}
                autoComplete="username"
                spellCheck={false}
                onChange={(e) => {
                  setUsername(e.target.value.trim().toLowerCase());
                  setError('');
                }}
                disabled={busy}
                placeholder="小写字母、数字或下划线"
                aria-invalid={!!error}
              />
            </label>
            {registering && (
              <label className="login-field">
                <span>显示名称（可选）</span>
                <input
                  value={displayName}
                  autoComplete="nickname"
                  maxLength={80}
                  onChange={(e) => setDisplayName(e.target.value)}
                  disabled={busy}
                  placeholder="别人看到的名字"
                />
              </label>
            )}
          </>
        )}

        <label className="login-field">
          <span>密码</span>
          <input
            ref={passRef}
            type="password"
            value={password}
            autoComplete={registering ? 'new-password' : 'current-password'}
            onChange={(e) => {
              setPassword(e.target.value);
              setError('');
            }}
            disabled={busy}
            placeholder={registering ? '至少 8 位' : '输入密码'}
            aria-invalid={!!error}
          />
        </label>
        {registering && (
          <label className="login-field">
            <span>确认密码</span>
            <input
              type="password"
              value={confirm}
              autoComplete="new-password"
              onChange={(e) => {
                setConfirm(e.target.value);
                setError('');
              }}
              disabled={busy}
              placeholder="再输入一次"
              aria-invalid={!!error}
            />
          </label>
        )}

        {error && (
          <p className="login-error" role="alert">
            {error}
          </p>
        )}
        <button
          className="primary login-submit"
          type="submit"
          disabled={busy || (passwordMode ? !password : !username || !password)}
        >
          {busy ? '正在验证…' : passwordMode ? '进入平台' : registering ? '创建并进入' : '登录'}
        </button>

        {!passwordMode && status.allow_signup && (
          <p className="login-switch">
            {registering ? '已有账号？' : '还没有账号？'}
            <button
              type="button"
              onClick={() => {
                setMode(registering ? 'login' : 'register');
                setError('');
              }}
            >
              {registering ? '去登录' : '注册一个'}
            </button>
          </p>
        )}
        <p className="login-foot">GENESIS · 史前生命基因与演化研究中心</p>
      </form>
    </div>
  );
}
