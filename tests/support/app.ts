import fs from 'node:fs';
import path from 'node:path';
import { expect, test as base, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { FakeServer } from './server';

interface Question {
  id: number;
  a: number;
  img: string | null;
  liet: boolean;
  /** Giải thích, hiện sau khi trả lời. */
  e: string;
}
export const data: { questions: Question[]; tests: number[][] } = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../data.json'), 'utf8'),
);
const byId = new Map(data.questions.map((q) => [q.id, q]));
export const questionsOf = (exam: number) => data.tests[exam].map((id) => byId.get(id)!);

/** Một máy đang mở trang. */
export class App {
  /** Số câu đã đúng ở trang chủ. */
  readonly score: Locator;
  readonly account: Locator;

  constructor(readonly page: Page) {
    this.score = page.locator('.stat');
    this.account = page.locator('#account');
  }

  async open(address = '/') {
    await this.page.goto(address);
    await expect(this.page.locator('#go-all')).toBeVisible();
  }

  async login() {
    await this.page.getByRole('button', { name: 'Đăng nhập Google' }).click();
    await this.synced();
  }

  async submitEmail(action: 'Đăng nhập' | 'Đăng ký', email: string, password: string) {
    const dialog = this.page.getByRole('dialog');
    if (!(await dialog.isVisible())) await this.page.getByRole('button', { name: 'Dùng email' }).click();
    if (!(await dialog.getByRole('heading', { name: action }).isVisible())) await this.page.locator('#email-switch').click();
    await dialog.getByLabel('Email').fill(email);
    await dialog.getByLabel('Mật khẩu', { exact: true }).fill(password);
    await this.page.locator('#email-submit').click();
  }

  async synced() {
    await expect(this.account).toContainText('Đã lưu theo tài khoản');
  }

  /** Trả lời n câu đầu của "Học tất cả" rồi về trang chủ. */
  async study(n: number, correct = true) {
    await this.page.locator('#go-all').click();
    for (const q of data.questions.slice(0, n)) {
      await this.pick(correct ? q.a : Number(q.a === 0));
      await this.page.locator('#next').click();
    }
    await this.page.locator('#back').click();
  }

  /** Làm đề thi thử, chỉ chọn sai những câu cho trước. */
  async exam(index: number, wrong: Question[] = []) {
    await this.page.locator(`[data-test="${index}"]`).click();
    for (const [i, q] of questionsOf(index).entries()) {
      await expect(this.page.locator('#title')).toContainText(`${i + 1}/`);
      await this.pick(wrong.includes(q) ? Number(q.a === 0) : q.a);
    }
    await this.page.getByRole('button', { name: 'Nộp bài' }).click();
  }

  async pick(option: number) {
    await this.page.locator(`.opt[data-oi="${option}"]`).click();
  }

  theme() {
    return this.page.evaluate(() => document.documentElement.dataset.theme);
  }
}

interface Fixtures {
  server: FakeServer;
  /** Mở trang trên một máy mới, dùng chung server với các máy khác. */
  openDevice: () => Promise<App>;
  app: App;
}

export const test = base.extend<Fixtures>({
  server: async ({}, use) => use(new FakeServer()),
  openDevice: async ({ browser, contextOptions, baseURL, server }, use) => {
    const contexts: BrowserContext[] = [];
    const errors: string[] = [];
    await use(async () => {
      const context = await browser.newContext(contextOptions);
      contexts.push(context);
      await server.attach(context, baseURL!);
      const page = await context.newPage();
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('dialog', (dialog) => dialog.accept());
      const app = new App(page);
      await app.open();
      return app;
    });
    await Promise.all(contexts.map((context) => context.close()));
    expect(errors, 'Lỗi JavaScript trên trang').toEqual([]);
  },
  app: async ({ openDevice }, use) => use(await openDevice()),
});
export { expect };
