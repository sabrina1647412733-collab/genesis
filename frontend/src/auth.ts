export type AuthUser = { id?: string; username: string; display_name: string; is_admin?: boolean };
export type AuthStatus = {
  mode: 'accounts' | 'password' | 'open';
  enabled: boolean;
  authenticated: boolean;
  user: AuthUser | null;
  allow_signup: boolean;
};

export const UNAUTHORIZED_EVENT = 'genesis:unauthorized';

const DEFAULT: AuthStatus = { mode: 'open', enabled: false, authenticated: true, user: null, allow_signup: false };

async function request(url: string, body?: unknown, method = 'POST'): Promise<any> {
  const init: RequestInit = { method, credentials: 'same-origin' };
  if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(body);
  }
  const response = await fetch(url, init);
  let data: any = null;
  try { data = await response.json(); } catch { /* 非 JSON 响应 */ }
  if (!response.ok) throw new Error(typeof data?.detail === 'string' ? data.detail : '请求失败');
  return data;
}

export async function authStatus(): Promise<AuthStatus> {
  try {
    const response = await fetch('/api/auth/status', { credentials: 'same-origin' });
    if (!response.ok) return DEFAULT;
    return (await response.json()) as AuthStatus;
  } catch {
    return DEFAULT;
  }
}

export const login = (username: string, password: string) =>
  request('/api/auth/login', { username, password });

export const register = (username: string, password: string, display_name = '') =>
  request('/api/auth/register', { username, password, display_name });

export const passwordLogin = (password: string) =>
  request('/api/auth/password-login', { current_password: password, new_password: password });

export const changePassword = (current_password: string, new_password: string) =>
  request('/api/auth/change-password', { current_password, new_password });

export async function logout(): Promise<void> {
  try { await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }); }
  finally { window.location.reload(); }
}
