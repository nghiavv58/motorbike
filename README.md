# Ôn thi A1

Trang ôn 250 câu hỏi sát hạch lái xe hạng A1 và 25 đề thi thử. HTML, CSS, JavaScript thuần, không cần build; Vercel deploy nhánh `main`.

| File | Nội dung |
|---|---|
| `app.js` | Màn hình học, thi, kết quả |
| `auth.js` | Đăng nhập Google hoặc email + mật khẩu (Supabase Auth, kiểu PKCE) |
| `sync.js` | Đồng bộ tiến độ và cài đặt theo tài khoản |
| `feedback.js` | Gửi góp ý, không cần đăng nhập |
| `theme.js` | Giao diện sáng / tối / theo máy |
| `config.js` | Địa chỉ API. Để trống thì ẩn đăng nhập và góp ý |
| `data.json`, `images/` | Câu hỏi và hình |

Không đăng nhập vẫn dùng được, tiến độ lưu trên trình duyệt. Đăng nhập thì tiến độ có trên trình duyệt được đưa lên tài khoản.

Chạy thử: `python3 -m http.server 3000 --bind 127.0.0.1` rồi mở `http://localhost:3000`.

## Kiểm thử

Playwright mở trang trên Android, iPhone, Chrome và Safari máy tính, với máy chủ giả lập nên không đụng dữ liệu thật.

```bash
cd tests
npm ci
npx playwright install --with-deps chromium webkit
npm test
```

Ảnh và video của từng ca nằm ở `tests/test-results/`.
