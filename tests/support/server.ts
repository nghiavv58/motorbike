import { createHash, randomUUID } from 'node:crypto';
import type { BrowserContext, Request } from '@playwright/test';

export const API = 'https://kong.test/dev';

type Row = Record<string, unknown>;
interface Account {
  answers: Map<unknown, Row>;
  exams: Map<unknown, Row>;
  settings?: Row;
}

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const makeToken = (user: string) =>
  `${encode({})}.${encode({ sub: user, email: `${user}@example.com`, user_metadata: { full_name: `Người ${user}` } })}.x`;
const readUser = (header: string) => JSON.parse(Buffer.from(header.split('.')[1], 'base64url').toString()).sub as string;

/** Giả lập Kong, Supabase Auth và Neon. Nhiều "máy" (context) cùng dùng một server. */
export class FakeServer {
  /** Người sẽ đăng nhập ở lần bấm nút Google tiếp theo. */
  googleUser = 'A';
  googleError = '';
  offline = false;
  mailBroken = false;
  sessionRevoked = false;
  /** Tài khoản email: mật khẩu và đã bấm link trong thư chưa. */
  readonly emails = new Map<string, { password: string; confirmed: boolean }>();
  /** Link trong thư xác nhận gần nhất. */
  mailLink = '';
  readonly feedback: { user: string; content: string }[] = [];
  private readonly accounts = new Map<string, Account>();
  private readonly codes = new Map<string, { challenge: string | null; user: string }>();

  /** Bấm link trong thư: xác nhận email, trả về địa chỉ trang sẽ mở. */
  confirmEmail(email: string): string {
    this.emails.get(email)!.confirmed = true;
    return this.mailLink;
  }

  account(user: string): Account {
    let found = this.accounts.get(user);
    if (!found) {
      found = { answers: new Map(), exams: new Map() };
      this.accounts.set(user, found);
    }
    return found;
  }

  async attach(context: BrowserContext, origin: string) {
    await context.route('**/config.js', (route) =>
      route.fulfill({ contentType: 'text/javascript', body: `export const API = '${API}';` }),
    );
    await context.route(`${API}/**`, async (route) => {
      if (this.offline) return route.abort();
      const { status, body, redirect } = this.answer(route.request());
      if (redirect) {
        // WebKit không cho giả lập trả lời 302, nên chuyển hướng bằng một trang nhỏ
        const script = `<script>location.replace(${JSON.stringify(redirect)})</script>`;
        return route.fulfill({ contentType: 'text/html', body: script });
      }
      return route.fulfill({
        status,
        contentType: 'application/json',
        headers: {
          'access-control-allow-origin': origin,
          'access-control-allow-headers': 'authorization,content-type',
          'access-control-allow-methods': 'GET,POST,DELETE',
        },
        body: body === undefined ? '' : JSON.stringify(body),
      });
    });
  }

  private answer(request: Request): { status: number; body?: unknown; redirect?: string } {
    const url = new URL(request.url());
    const path = url.href.slice(API.length + 1).split('?')[0];
    const method = request.method();
    if (method === 'OPTIONS') return { status: 200 };
    if (path.startsWith('auth/')) return this.auth(path.slice(5), url, request);

    const header = request.headers().authorization;
    if (!header) return { status: 401, body: {} };
    const user = readUser(header);
    if (path === 'feedback') {
      this.feedback.push({ user, content: request.postDataJSON().content });
      return { status: 201 };
    }
    const account = this.account(user);
    if (path === 'user-settings') {
      if (method === 'GET') return { status: 200, body: account.settings ? [{ value: account.settings }] : [] };
      account.settings = request.postDataJSON().value;
      return { status: 201 };
    }
    const [table, key] = path === 'motorbike/answers' ? [account.answers, 'question_id'] : [account.exams, 'exam_key'];
    if (method === 'GET') return { status: 200, body: [...table.values()] };
    if (method === 'DELETE') {
      table.clear();
      return { status: 204 };
    }
    for (const row of request.postDataJSON() as Row[]) table.set(row[key], row);
    return { status: 201 };
  }

  private auth(path: string, url: URL, request: Request) {
    const query = url.searchParams;
    if (path === 'authorize') {
      const back = new URL(query.get('redirect_to') ?? '');
      if (this.googleError) {
        back.searchParams.set('error', 'access_denied');
        back.searchParams.set('error_description', this.googleError);
      } else {
        const code = randomUUID();
        this.codes.set(code, { challenge: query.get('code_challenge'), user: this.googleUser });
        back.searchParams.set('code', code);
      }
      return { status: 302, redirect: back.href };
    }
    if (path === 'signup' && request.postDataJSON().email) {
      if (this.mailBroken) return { status: 500, body: { error_code: 'unexpected_failure' } };
      const { email, password, code_challenge } = request.postDataJSON();
      if (!this.emails.get(email)?.confirmed) {
        this.emails.set(email, { password, confirmed: false });
        const code = randomUUID();
        this.codes.set(code, { challenge: code_challenge, user: email });
        this.mailLink = `${query.get('redirect_to')}?code=${code}`;
      }
      return { status: 200, body: { email } }; // email đã có tài khoản cũng trả lời y hệt
    }
    if (path === 'signup') return { status: 200, body: { access_token: makeToken('khach'), expires_in: 3600 } };
    if (path === 'logout') return { status: 204 };

    const session = (user: string) => ({
      status: 200,
      body: { access_token: makeToken(user), refresh_token: user, expires_in: 3600 },
    });
    const body = request.postDataJSON();
    if (query.get('grant_type') === 'refresh_token') {
      return this.sessionRevoked ? { status: 400, body: {} } : session(body.refresh_token);
    }
    if (query.get('grant_type') === 'password') {
      const found = this.emails.get(body.email);
      if (found?.password !== body.password) return { status: 400, body: { error_code: 'invalid_credentials' } };
      return found?.confirmed ? session(body.email) : { status: 400, body: { error_code: 'email_not_confirmed' } };
    }
    // Mã đăng nhập chỉ dùng một lần và phải đúng máy đã xin
    const code = this.codes.get(body.auth_code);
    this.codes.delete(body.auth_code);
    const challenge = createHash('sha256').update(body.code_verifier).digest('base64url');
    return code?.challenge === challenge ? session(code.user) : { status: 400, body: {} };
  }
}
