import { expect, test, type App } from './support/app';
import type { FakeServer } from './support/server';

async function expireSession(app: App, server: FakeServer) {
  server.sessionRevoked = true;
  await app.page.evaluate(() => {
    const session = JSON.parse(localStorage['a1.session']);
    localStorage['a1.session'] = JSON.stringify({ ...session, expires: 0 });
  });
  await app.page.reload();
  await expect(app.account).toContainText('Phiên đăng nhập đã hết');
}

test('đăng nhập: hiện tên, đưa tiến độ có sẵn lên tài khoản', async ({ app, server }) => {
  await app.study(3);
  await app.login();
  await expect(app.account).toContainText('Người A');
  expect(server.account('A').answers.size).toBe(3);
  expect(app.page.url()).not.toContain('code');
});

test('học tiếp trên máy khác', async ({ app, server, openDevice }) => {
  await app.login();
  await app.study(2);
  await app.exam(1);
  await expect.poll(() => server.account('A').exams.has('t1')).toBe(true);

  const other = await openDevice();
  await other.login();
  await expect(other.score).toHaveText(await app.page.evaluate(() => {
    const stats = Object.values(JSON.parse(localStorage['a1.stats'])) as { r: boolean }[];
    return `${stats.filter((s) => s.r).length}/250`;
  }));
  await expect(other.page.locator('[data-test="1"]')).toHaveClass(/right/);
});

test('mất mạng: vẫn học được, có mạng lại thì gửi bù', async ({ app, server }) => {
  await app.login();
  server.offline = true;
  await app.study(1, false);
  await expect(app.account).not.toContainText('Đã lưu theo tài khoản');
  expect(server.account('A').answers.size).toBe(0);

  server.offline = false;
  await app.page.reload();
  await app.synced();
  expect([...server.account('A').answers.values()]).toEqual([expect.objectContaining({ correct: false, wrong_count: 1 })]);
});

test('đăng xuất: xoá khỏi máy, người đăng nhập sau không thấy', async ({ app, server }) => {
  await app.login();
  await app.study(2);
  await app.page.getByRole('button', { name: 'Đăng xuất' }).click();
  await expect(app.score).toHaveText('0/250');
  expect(server.account('A').answers.size).toBe(2);

  server.googleUser = 'B';
  await app.login();
  await expect(app.account).toContainText('Người B');
  await expect(app.score).toHaveText('0/250');
  expect(server.account('B').answers.size).toBe(0);
});

test('xoá tiến độ: xoá cả trên máy chủ', async ({ app, server }) => {
  await app.study(2);
  await app.login();
  await app.page.getByRole('button', { name: 'Xoá tiến độ học' }).click();
  await expect(app.score).toHaveText('0/250');
  expect(server.account('A').answers.size).toBe(0);
});

test('phiên hết hạn: mời đăng nhập lại, không mất tiến độ', async ({ app, server }) => {
  await app.study(2);
  await app.login();
  await expireSession(app, server);
  await expect(app.page.getByRole('button', { name: 'Đăng nhập Google' })).toBeVisible();
  await expect(app.score).toHaveText('2/250');
});

test('phiên hết hạn rồi người khác đăng nhập: không trộn tiến độ', async ({ app, server }) => {
  await app.study(2);
  await app.login();
  await expireSession(app, server);
  await app.study(3); // chưa gửi lên được tài khoản A
  server.googleUser = 'B';
  await app.login();
  await expect(app.score).toHaveText('0/250');
  expect(server.account('B').answers.size).toBe(0);
});

test('Google từ chối: báo lý do', async ({ app, server }) => {
  server.googleError = 'Bạn đã huỷ';
  await app.page.getByRole('button', { name: 'Đăng nhập Google' }).click();
  await expect(app.account).toContainText('Bạn đã huỷ');
});
