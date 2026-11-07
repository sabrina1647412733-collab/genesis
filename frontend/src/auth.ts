export type AuthStatus = { enabled: boolean; authenticated: boolean };

export const UNAUTHORIZED_EVENT = 'genesis:unauthorized';

export async function authStatus(): Promise<AuthStatus> {
  try {
    const response = await fetch('/api/auth/status', { credentials: 'same-origin' });
    if (!response.ok) return { enabled: false, authenticated: true };
    return (await response.json()) as AuthStatus;
  } catch {
    // 服务不可达时不要把人锁在登录页外面：交给页面自己的错误提示处理。
    return { enabled: false, authenticated: true };
  }
}

export async function login(password: string): Promise<void> {
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  let data: any = null;
  try { data = await response.json(); } catch { /* 下面统一报错 */ }
  if (!response.ok) {
    const detail = typeof data?.detail === 'string' ? data.detail : '登录失败，请重试';
    throw new Error(detail);
  }
}

export async function logout(): Promise<void> {
  try {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
  } finally {
    window.location.reload();
  }
}
