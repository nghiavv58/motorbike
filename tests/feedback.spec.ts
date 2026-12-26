import { expect, test, type App } from './support/app';

const send = async (app: App, text: string) => {
  await app.page.getByLabel('Nội dung góp ý').fill(text);
  await app.page.getByRole('button', { name: 'Gửi góp ý' }).click();
};

test('góp ý: khách và người đã đăng nhập đều gửi được', async ({ app, server }) => {
  await send(app, 'Câu 5 sai');
  await expect(app.page.locator('#feedback-note')).toContainText('Đã gửi');
  await app.login();
  await send(app, 'Trang đẹp');
  await expect(app.page.locator('#feedback-note')).toContainText('Đã gửi');
  expect(server.feedback).toEqual([
    { user: 'khach', content: '[motorbike] Câu 5 sai' },
    { user: 'A', content: '[motorbike] Trang đẹp' },
  ]);
});

test('góp ý: gửi lỗi thì báo và giữ lại nội dung', async ({ app, server }) => {
  server.offline = true;
  await send(app, 'Đừng mất');
  await expect(app.page.locator('#feedback-note')).toContainText('Chưa gửi được');
  await expect(app.page.getByLabel('Nội dung góp ý')).toHaveValue('Đừng mất');
});

test('chưa cấu hình API: ẩn đăng nhập và góp ý, vẫn học được', async ({ page }) => {
  await page.route('**/config.js', (route) => route.fulfill({ contentType: 'text/javascript', body: "export const API = '';" }));
  await page.goto('/');
  await expect(page.locator('#go-all')).toBeVisible();
  await expect(page.locator('#account')).toBeHidden();
  await expect(page.locator('#feedback')).toHaveCount(0);
});
