// Lưu trên trình duyệt của máy
export const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('a1.' + k)) ?? d; } catch { return d; } },
  set(k, v) { localStorage.setItem('a1.' + k, JSON.stringify(v)); },
  remove(k) { localStorage.removeItem('a1.' + k); },
};
