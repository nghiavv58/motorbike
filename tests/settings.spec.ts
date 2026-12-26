import { expect, test } from './support/app';

test('giao diện: đổi ngay, tải lại vẫn giữ', async ({ app }) => {
  await app.page.emulateMedia({ colorScheme: 'light' });
  expect(await app.theme()).toBe('light');
  await app.page.getByRole('radio', { name: 'Tối' }).check({ force: true });
  expect(await app.theme()).toBe('dark');
  await app.page.reload();
  expect(await app.theme()).toBe('dark');
  await expect(app.page.getByRole('radio', { name: 'Tối' })).toBeChecked();
});

test('giao diện: để "Theo máy" thì đổi theo máy', async ({ app }) => {
  await app.page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => app.theme()).toBe('dark');
  await app.page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(() => app.theme()).toBe('light');
});

test('cài đặt theo tài khoản sang máy khác, đăng xuất thì trở về mặc định', async ({ app, server, openDevice }) => {
  await app.login();
  await app.page.getByRole('radio', { name: 'Tối' }).check({ force: true });
  await app.page.locator('#opt-shuffle').check();
  await expect.poll(() => server.account('A').settings).toEqual({ theme: 'dark', shuffle: true });

  const other = await openDevice();
  await other.login();
  await expect(other.page.locator('#opt-shuffle')).toBeChecked();
  expect(await other.theme()).toBe('dark');

  await other.page.getByRole('button', { name: 'Đăng xuất' }).click();
  await expect(other.page.locator('#opt-shuffle')).not.toBeChecked();
  await expect(other.page.getByRole('radio', { name: 'Theo máy' })).toBeChecked();
});
