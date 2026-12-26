// Đăng nhập Google qua Supabase Auth (đi qua Kong), không dùng MFA.
// Kiểu PKCE: Google trả về một mã dùng một lần, token không nằm trên thanh địa chỉ.
import { API } from './config.js';
import { store } from './store.js';

const base64url = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

function readClaims(token) {
  const part = token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/');
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part), c => c.codePointAt(0))));
}

async function requestToken(grant, body) {
  const res = await fetch(`${API}/auth/token?grant_type=${grant}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!res.ok) throw Object.assign(new Error(`Đăng nhập lỗi (HTTP ${res.status})`), { status: res.status });
  const data = await res.json();
  const claims = readClaims(data.access_token);
  const session = {
    access: data.access_token, refresh: data.refresh_token, expires: Date.now() + data.expires_in * 1000,
    id: claims.sub, name: claims.user_metadata?.full_name || claims.email || 'Đã đăng nhập',
  };
  store.set('session', session);
  return session;
}

export const session = () => store.get('session', null);

export async function login() {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(48)));
  store.set('verifier', verifier);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  location.href = `${API}/auth/authorize?` + new URLSearchParams({
    provider: 'google', redirect_to: `${location.origin}/`,
    code_challenge: base64url(new Uint8Array(digest)), code_challenge_method: 's256',
  });
}

/** Google vừa chuyển về: đổi mã lấy token. Không phải thì bỏ qua. */
export async function finishLogin() {
  const params = new URLSearchParams(location.search);
  const code = params.get('code'), error = params.get('error_description') || params.get('error');
  if (!code && !error) return;
  history.replaceState(null, '', location.pathname);
  const verifier = store.get('verifier', null);
  store.remove('verifier');
  if (error) throw new Error(`Đăng nhập lỗi: ${error}`);
  if (verifier) await requestToken('pkce', { auth_code: code, code_verifier: verifier });
}

/** Token còn hạn, tự gia hạn khi gần hết. Trả về null nếu phiên đã hết, phải đăng nhập lại. */
export async function accessToken() {
  const fresh = () => { const s = session(); return s && s.expires - Date.now() > 60_000 ? s.access : null; };
  if (fresh() || !session()) return fresh();
  // Mã gia hạn chỉ dùng được một lần, nên nhiều tab phải lần lượt
  return navigator.locks.request('a1.refresh', async () => {
    if (fresh() || !session()) return fresh();
    try {
      return (await requestToken('refresh_token', { refresh_token: session().refresh })).access;
    } catch (e) {
      if (![400, 401, 403].includes(e.status)) throw e;
      store.remove('session');
      return null;
    }
  });
}

/** Token của khách, để gửi góp ý khi chưa đăng nhập. Giữ trong bộ nhớ, tải lại trang là hết. */
let guest = null;
export async function guestToken() {
  if (guest && guest.expires - Date.now() > 60_000) return guest.token;
  const res = await fetch(`${API}/auth/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  if (!res.ok) throw new Error(res.status === 429 ? 'nhiều người đang gửi, thử lại sau' : `máy chủ báo lỗi HTTP ${res.status}`);
  const data = await res.json();
  guest = { token: data.access_token, expires: Date.now() + data.expires_in * 1000 };
  return guest.token;
}

export async function logout() {
  const token = session()?.access;
  store.remove('session');
  if (token) await fetch(`${API}/auth/logout?scope=local`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
}
