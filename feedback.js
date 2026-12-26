// Gửi góp ý. Đã đăng nhập thì gửi bằng tài khoản, chưa thì gửi với tư cách khách.
import { API } from './config.js';
import { accessToken, guestToken } from './auth.js';

export async function sendFeedback(content) {
  const token = await accessToken() || await guestToken();
  const res = await fetch(`${API}/feedback`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: `[motorbike] ${content}`.slice(0, 5000) }),
  });
  if (!res.ok) throw new Error(`máy chủ báo lỗi HTTP ${res.status}`);
}
