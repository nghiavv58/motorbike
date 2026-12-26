import { expect, test } from './support/app';

const email = 'an@example.com';
const password = 'mat-khau-dai';

test('email: đăng ký, bấm link trong thư là đăng nhập luôn, giữ tiến độ', async ({ app, server }) => {
  await app.study(2);
  await app.submitEmail('Đăng ký', email, password);
  await expect(app.page.locator('#email-note')).toContainText(`Đã gửi thư tới ${email}`);

  await app.page.goto(server.confirmEmail(email));
  await app.synced();
  expect(app.page.url()).not.toContain('code');
  expect(server.account(email).answers.size).toBe(2);
});

test('email: mở thư trên máy khác thì mời đăng nhập bằng mật khẩu', async ({ app, server, openDevice }) => {
  await app.submitEmail('Đăng ký', email, password);
  const other = await openDevice();
  await other.open(server.confirmEmail(email));
  await expect(other.account).toContainText('Đã xác nhận email');
  await other.submitEmail('Đăng nhập', email, password);
  await other.synced();
});

test('email: đăng nhập, học tiếp trên máy khác, đăng xuất', async ({ app, server, openDevice }) => {
  server.emails.set(email, { password, confirmed: true });
  await app.submitEmail('Đăng nhập', email, password);
  await app.synced();
  await expect(app.page.getByRole('dialog')).toBeHidden();
  await app.study(3);
  await expect.poll(() => server.account(email).answers.size).toBe(3);

  const other = await openDevice();
  await other.submitEmail('Đăng nhập', email, password);
  await expect(other.score).toHaveText('3/250');
  await other.page.getByRole('button', { name: 'Đăng xuất' }).click();
  await expect(other.score).toHaveText('0/250');
});

test('email: báo rõ khi sai mật khẩu, chưa xác nhận, mất mạng', async ({ app, server }) => {
  const note = app.page.locator('#email-note');
  server.emails.set(email, { password, confirmed: false });
  await app.submitEmail('Đăng nhập', email, 'sai');
  await expect(note).toHaveText('Email hoặc mật khẩu không đúng');
  await app.submitEmail('Đăng nhập', email, password);
  await expect(note).toContainText('Email chưa được xác nhận');
  server.offline = true;
  await app.submitEmail('Đăng nhập', email, password);
  await expect(note).toHaveText('Không kết nối được máy chủ, hãy thử lại');
  await expect(app.page.locator('#email-submit')).toBeEnabled();
});

test('email: đăng ký cần mật khẩu từ 8 ký tự, đóng khung thì xoá mật khẩu', async ({ app, server }) => {
  await app.submitEmail('Đăng ký', email, 'ngan');
  expect(await app.page.locator('#password').evaluate((input: HTMLInputElement) => input.validity.tooShort)).toBe(true);
  expect(server.emails.size).toBe(0);
  await app.page.getByRole('button', { name: 'Đóng' }).click();
  await expect(app.page.locator('#password')).toHaveValue('');
});

test('email: máy chủ không gửi được thư thì báo và giữ lại những gì đã nhập', async ({ app, server }) => {
  server.mailBroken = true;
  await app.submitEmail('Đăng ký', email, password);
  await expect(app.page.locator('#email-note')).toContainText('chưa gửi được thư xác nhận');
  await expect(app.page.locator('#email')).toHaveValue(email);
});
