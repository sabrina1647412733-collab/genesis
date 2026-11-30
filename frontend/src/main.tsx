import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import type { LabState } from './Workbench';
import { createRoot } from 'react-dom/client';
import './styles/base.css';
import './styles/workspace.css';
import './styles/editorial.css';
import Core from './Core';
import {
  archiveHash,
  pages,
  parseResearchHash,
  type ArchiveTab,
  type ResearchMode,
} from './navigation';
import { useTheme } from './theme';
// 重页面按需加载：首屏只带首页所需的代码
const Workbench = lazy(() => import('./Workbench'));
const Archive = lazy(() => import('./Archive'));
const ResearchArchive = lazy(() => import('./ResearchArchive'));
const StatsLab = lazy(() => import('./StatsLab'));
const pageFallback = (
  <div className="page-loading" role="status">
    正在载入页面…
  </div>
);
import { ResearchProvider, ResearchContextBar, useResearch } from './ResearchContext';
import Login from './Login';
import {
  authStatus,
  UNAUTHORIZED_EVENT,
  changePassword,
  logout,
  type AuthStatus,
  type AuthUser,
} from './auth';

const titles: Record<string, string> = {
  总览: 'GENESIS · 基因组总览',
  恐龙档案馆: '恐龙档案馆 · GENESIS',
  分子实验: '分子实验 · GENESIS',
  统计分析: '统计分析 · GENESIS',
  研究档案: '研究档案 · GENESIS',
};

type BoundaryProps = { children: ReactNode };
type BoundaryState = { message: string };
class ErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  constructor(props: BoundaryProps) {
    super(props);
    this.state = { message: '' };
  }
  static getDerivedStateFromError(error: unknown) {
    return { message: error instanceof Error ? error.message : '未知错误' };
  }
  componentDidCatch(error: unknown) {
    console.error('GENESIS 页面渲染失败', error);
  }
  render() {
    if (!this.state.message) return this.props.children;
    return (
      <div className="app-shell core-page">
        <section className="observatory" aria-label="页面出错">
          <div className="observatory-stage">
            <section className="observatory-intro">
              <span className="observatory-status">
                <i /> 界面异常
              </span>
              <h1>页面未能渲染</h1>
              <p className="observatory-description">
                已保存的研究数据不受影响，刷新页面即可重新打开。若问题持续，请查看浏览器控制台并反馈错误信息。
              </p>
              <p className="observatory-error">
                <code>{this.state.message}</code>
              </p>
              <button className="observatory-launch" onClick={() => location.reload()}>
                重新加载 <span>↗</span>
              </button>
            </section>
          </div>
        </section>
      </div>
    );
  }
}

function App({
  user,
  allowSignup,
  onLogin,
  onLogout,
}: {
  user: AuthUser | null;
  allowSignup: boolean;
  onLogin: () => void;
  onLogout: () => void;
}) {
  const { project, loading: projectLoading } = useResearch();
  const { theme, toggle: toggleTheme } = useTheme();
  const initial = parseResearchHash(location.hash);
  const [page, setPage] = useState(initial.page);
  const [jobId, setJobId] = useState(initial.jobId);
  const [mode, setMode] = useState<ResearchMode | null>(initial.mode);
  const [archiveTab, setArchiveTab] = useState<ArchiveTab | null>(initial.archiveTab);
  const [state, setState] = useState<LabState>({
    fasta: '',
    project: '',
    confirmed: false,
    manifest: null,
    result: null,
  });
  useEffect(() => {
    setState((s) => ({ ...s, project: project?.id || '', result: null }));
  }, [project?.id]);
  const navigateHash = (hash: string) => {
    const normalized = hash.startsWith('#') ? hash : '#' + hash;
    const route = parseResearchHash(normalized);
    setPage(route.page);
    setJobId(route.jobId);
    setMode(route.mode);
    setArchiveTab(route.archiveTab);
    location.hash = normalized.slice(1);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };
  const navigate = (value: string) => navigateHash(value);
  useEffect(() => {
    document.title = titles[page] || titles[pages[0]];
  }, [page]);
  useEffect(() => {
    const sync = () => {
      const route = parseResearchHash(location.hash);
      setPage(route.page);
      setJobId(route.jobId);
      setMode(route.mode);
      setArchiveTab(route.archiveTab);
    };
    window.addEventListener('hashchange', sync);
    sync();
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  return (
    <div
      className={
        page === pages[0]
          ? 'app-shell core-page genesis-interface'
          : 'app-shell open-research genesis-interface'
      }
    >
      <header>
        <a className="brand" href="#" onClick={() => navigate(pages[0])}>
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
          GENESIS
        </a>
        <span>史前基因组研究平台</span>
        <div className="header-controls">
          <button
            type="button"
            className="theme-toggle"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? '切换至白昼图录模式' : '切换至暗夜仪器模式'}
            title={theme === 'dark' ? '切换至白昼图录模式' : '切换至暗夜仪器模式'}
          >
            {theme === 'dark' ? (
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                aria-hidden="true"
              >
                <circle cx="8" cy="8" r="3" />
                <path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1" />
              </svg>
            ) : (
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                aria-hidden="true"
              >
                <path d="M13.2 9.8A5.5 5.5 0 0 1 6.2 2.8a5.5 5.5 0 1 0 7 7Z" />
              </svg>
            )}
            <span>{theme === 'dark' ? '图录' : '暗夜'}</span>
          </button>
          <div className="header-account">
            {user ? (
              <UserMenu user={user} onLogout={onLogout} />
            ) : (
              <button className="header-login" onClick={onLogin}>
                {allowSignup ? '登录 / 注册' : '登录'}
              </button>
            )}
          </div>
        </div>
      </header>
      <nav aria-label="主要导航">
        {pages.map((x) => (
          <button
            aria-current={page === x ? 'page' : undefined}
            className={page === x ? 'active' : ''}
            onClick={() => navigate(x)}
            key={x}
          >
            {x}
          </button>
        ))}
      </nav>
      <main>
        <Suspense fallback={pageFallback}>
          {page === '总览' ? (
            <Core navigateHash={navigateHash} />
          ) : (
            <>
              <ResearchContextBar open={() => navigateHash(archiveHash('projects'))} />
              <fieldset className="research-route-fields" disabled={projectLoading}>
                {page === '恐龙档案馆' ? (
                  <Archive openResearch={() => navigateHash(archiveHash('projects'))} />
                ) : page === '分子实验' ? (
                  <Workbench initialMode={mode || 'genome'} state={state} setState={setState} />
                ) : page === '统计分析' ? (
                  <StatsLab />
                ) : (
                  <ResearchArchive
                    initialJobId={jobId}
                    initialTab={archiveTab}
                    navigateHash={navigateHash}
                  />
                )}
              </fieldset>
            </>
          )}
        </Suspense>
      </main>
      <footer>
        GENESIS / 史前生命基因与演化研究中心 <span>可复现 · 可追溯 · 尊重证据</span>
      </footer>
    </div>
  );
}

function UserMenu({ user, onLogout }: { user: AuthUser; onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [showChange, setShowChange] = useState(false);
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  async function doChange(e: React.FormEvent) {
    e.preventDefault();
    setMsg('');
    if (next.length < 8) {
      setMsg('新密码至少 8 位');
      return;
    }
    setBusy(true);
    try {
      await changePassword(cur, next);
      setMsg('密码已更新');
      setCur('');
      setNext('');
      setShowChange(false);
    } catch (err) {
      setMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="user-menu" ref={box}>
      <button
        className="user-menu-toggle"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="user-avatar" aria-hidden="true">
          {(user.display_name || user.username).slice(0, 1).toUpperCase()}
        </span>
        <span className="user-name">
          {user.display_name}
          {user.is_admin ? ' · 管理员' : ''}
        </span>
      </button>
      {open && (
        <div className="user-menu-panel" role="menu">
          <div className="user-menu-head">
            <strong>{user.display_name}</strong>
            <small>@{user.username}</small>
          </div>
          {!showChange ? (
            <>
              <button
                role="menuitem"
                onClick={() => {
                  setShowChange(true);
                  setMsg('');
                }}
              >
                修改密码
              </button>
              <button
                role="menuitem"
                className="danger"
                onClick={() => {
                  void logout();
                }}
              >
                退出登录
              </button>
            </>
          ) : (
            <form className="user-menu-form" onSubmit={doChange}>
              <label>
                当前密码
                <input
                  type="password"
                  value={cur}
                  onChange={(e) => setCur(e.target.value)}
                  autoComplete="current-password"
                  disabled={busy}
                />
              </label>
              <label>
                新密码（至少 8 位）
                <input
                  type="password"
                  value={next}
                  onChange={(e) => setNext(e.target.value)}
                  autoComplete="new-password"
                  disabled={busy}
                />
              </label>
              {msg && (
                <p className="user-menu-msg" role="status">
                  {msg}
                </p>
              )}
              <div className="user-menu-actions">
                <button
                  type="button"
                  onClick={() => {
                    setShowChange(false);
                    setMsg('');
                  }}
                >
                  取消
                </button>
                <button type="submit" className="primary" disabled={busy || !cur || !next}>
                  {busy ? '保存中…' : '保存'}
                </button>
              </div>
            </form>
          )}
          {msg && !showChange && (
            <p className="user-menu-msg" role="status">
              {msg}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function AuthGate() {
  const [checking, setChecking] = useState(true);
  const [auth, setAuth] = useState<AuthStatus>({
    mode: 'open',
    enabled: false,
    authenticated: true,
    user: null,
    allow_signup: false,
  });
  const [showLogin, setShowLogin] = useState(false);
  const refresh = () =>
    authStatus()
      .then((s) => {
        setAuth(s);
        setChecking(false);
      })
      .catch(() => setChecking(false));
  useEffect(() => {
    void refresh();
  }, []);
  // 写操作返回 401 时弹出登录，不打断浏览
  useEffect(() => {
    const onUnauthorized = () => setShowLogin(true);
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);
  if (checking) return <div className="auth-splash">正在载入…</div>;
  const needLogin = auth.enabled && !auth.authenticated;
  return (
    <>
      <ResearchProvider>
        <App
          user={auth.user}
          allowSignup={auth.mode === 'accounts'}
          onLogin={() => setShowLogin(true)}
          onLogout={refresh}
        />
      </ResearchProvider>
      {showLogin && (
        <Login
          status={auth}
          onClose={() => setShowLogin(false)}
          onSuccess={() => {
            setShowLogin(false);
            location.reload();
          }}
        />
      )}
      {!showLogin && needLogin && false}
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <AuthGate />
  </ErrorBoundary>,
);
