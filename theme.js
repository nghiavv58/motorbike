// Giao diện sáng / tối. Chạy trong <head>, trước khi vẽ trang, để không bị nháy màu.
(() => {
  const media = matchMedia('(prefers-color-scheme: dark)');
  const saved = () => { try { return JSON.parse(localStorage.getItem('a1.settings'))?.theme; } catch { return null; } };
  const apply = () => {
    const theme = saved();
    document.documentElement.dataset.theme = ['light', 'dark'].includes(theme) ? theme : media.matches ? 'dark' : 'light';
  };
  apply();
  media.addEventListener('change', apply);
  addEventListener('storage', apply);
  globalThis.applyTheme = apply;
})();
