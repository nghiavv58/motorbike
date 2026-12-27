import { data, expect, questionsOf, test } from './support/app';

test('học: chọn đúng thì được đếm, tải lại trang vẫn còn', async ({ app }) => {
  await app.study(3);
  await expect(app.score).toHaveText('3/250');
  await app.page.reload();
  await expect(app.score).toHaveText('3/250');
});

test('học: chọn sai thì hiện đáp án đúng và vào mục câu hay sai', async ({ app }) => {
  const { a } = data.questions[0];
  await app.page.locator('#go-all').click();
  await app.pick(Number(a === 0));
  await expect(app.page.locator('.opt.wrong')).toHaveCount(1);
  await expect(app.page.locator('.opt.right')).toHaveAttribute('data-oi', String(a));
  await app.page.locator('#back').click();
  await expect(app.page.locator('#go-wrong')).toContainText('1 câu cần ôn lại');
});

test('học: chọn xong mới hiện giải thích, câu nào cũng có', async ({ app }) => {
  expect(data.questions.filter((q) => !q.e?.trim()).map((q) => q.id)).toEqual([]);
  await app.page.locator('#go-all').click();
  await expect(app.page.locator('.exp')).toHaveCount(0);
  await app.pick(data.questions[0].a);
  await expect(app.page.locator('.exp')).toContainText('Giải thích:');
});

const normal = questionsOf(0).filter((q) => !q.liet);
const liet = questionsOf(0).filter((q) => q.liet);
const exams = [
  { name: 'vừa đủ 21 điểm', wrong: normal.slice(0, 4), score: '21/25', verdict: 'Đạt', mark: /right/ },
  { name: 'thiếu một điểm', wrong: normal.slice(0, 5), score: '20/25', verdict: 'Chưa đạt', mark: /wrong/ },
  { name: 'đủ điểm nhưng sai câu điểm liệt', wrong: liet.slice(0, 1), score: '24/25', verdict: 'Chưa đạt', mark: /wrong/ },
];
for (const { name, wrong, score, verdict, mark } of exams) {
  test(`thi thử: ${name} là ${verdict.toLowerCase()}`, async ({ app }) => {
    await app.exam(0, wrong);
    await expect(app.page.locator('.result')).toContainText(score);
    await expect(app.page.locator('.verdict')).toHaveText(verdict);
    await app.page.locator('#home').click();
    await expect(app.page.locator('[data-test="0"]')).toHaveClass(mark);
  });
}

test('mọi hình của câu hỏi đều tải được', async ({ request }) => {
  const images = data.questions.flatMap((q) => q.img ?? []);
  expect(images.length).toBeGreaterThan(0);
  for (const image of images) expect((await request.get(`/images/${image}`)).status(), image).toBe(200);
});

test('màn hình nhỏ nhất không bị tràn ngang', async ({ app }) => {
  await app.page.setViewportSize({ width: 320, height: 640 });
  const overflow = () => app.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await app.page.locator('[data-test="0"]').click();
  expect(await overflow()).toBeLessThanOrEqual(0);
});
