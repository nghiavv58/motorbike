import { API } from './config.js';
import { finishLogin, login, logout, session } from './auth.js';
import { sendFeedback } from './feedback.js';
import { store } from './store.js';
import * as sync from './sync.js';

const DATA = await (await fetch('data.json')).json();
const Q = Object.fromEntries(DATA.questions.map(q => [q.id, q]));
const ALL = DATA.questions;
const LIET = ALL.filter(q => q.liet);
const EXAM = DATA.exam;

// ---------- lưu tiến độ ----------
let stats, results;
function loadProgress() { stats = store.get('stats', {}); results = store.get('results', {}); }
loadProgress();
let settings;
function loadSettings() { settings = store.get('settings', { shuffle: false }); }
loadSettings();
function record(id, ok) {
  const s = { r: ok, w: (stats[id]?.w ?? 0) + (ok ? 0 : 1), at: Date.now() };
  stats[id] = s; sync.save('stats', id, s);
}
const isWrong = q => stats[q.id] && !stats[q.id].r;
const isRight = q => stats[q.id] && stats[q.id].r;

// ---------- tiện ích ----------
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LS = String.fromCharCode(0x2028);
const md = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').split(LS).join(' ').split(String.fromCharCode(10)).join('<br>');
function shuffleArr(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const sample = (a, n) => shuffleArr([...a]).slice(0, n);
const POSITIONAL = /(^|\s)(cả|tất cả|ý trên|các ý|ý \d|đáp án \d|\d và \d|đều đúng|đều sai)/i;
// mỗi câu trong phiên: {q, order:[chỉ số lựa chọn gốc], pick: chỉ số gốc hoặc null}
function item(q, shuffle) {
  const order = q.o.map((_, i) => i);
  if (shuffle && !q.o.some(o => POSITIONAL.test(o))) shuffleArr(order);
  return { q, order, pick: null };
}
let timerId = null;
function stopTimer() { clearInterval(timerId); timerId = null; $('#timer').hidden = true; }

function setHeader(title, backTo) {
  $('#title').textContent = title;
  const b = $('#back'); b.hidden = !backTo; b.onclick = backTo || null;
  window.scrollTo(0, 0);
}
function setNav(html) { const n = $('#nav'); n.hidden = !html; n.innerHTML = html || ''; }

// ---------- trang chủ ----------
function home() {
  stopTimer(); setNav('');
  setHeader('Ôn thi A1 – 250 câu');
  const right = ALL.filter(isRight).length, wrong = ALL.filter(isWrong).length;
  const lietRight = LIET.filter(isRight).length;
  const topicRows = DATA.topics.map((t, i) => {
    const qs = ALL.filter(q => q.t === i), r = qs.filter(isRight).length;
    return `<button class="row" data-topic="${i}"><span class="grow"><b>${esc(t)}</b>
      <div class="muted">${r}/${qs.length} câu đã đúng</div><div class="bar"><i style="width:${100 * r / qs.length}%"></i></div></span>›</button>`;
  }).join('');
  const testRows = DATA.tests.map((_, i) => {
    const res = results['t' + i];
    return `<button class="dot" data-test="${i}" title="Đề ${i + 1}">${i + 1}${res ? (res.passed ? ' ✓' : ' ✗') : ''}</button>`;
  }).join('');
  $('#view').innerHTML = `
    <div class="card account" id="account" hidden></div>
    <div class="card"><div class="grid2">
      <div><div class="stat">${right}<span class="muted">/${ALL.length}</span></div><div class="muted">câu đã trả lời đúng</div></div>
      <div><div class="stat" style="color:var(--bad)">${lietRight}<span class="muted">/${LIET.length}</span></div><div class="muted">câu điểm liệt đã đúng</div></div>
    </div><div class="bar"><i style="width:${100 * right / ALL.length}%"></i></div></div>

    <div class="grid2">
      <button class="tile" id="go-random"><b>🎲 Đề ngẫu nhiên</b><span class="muted">${EXAM.n} câu · ${EXAM.minutes} phút</span></button>
      <button class="tile" id="go-liet"><b>⚠️ 20 câu điểm liệt</b><span class="muted">Sai 1 câu là trượt</span></button>
      <button class="tile" id="go-wrong"><b>✗ Câu hay sai</b><span class="muted">${wrong} câu</span></button>
      <button class="tile" id="go-all"><b>📚 Học tất cả</b><span class="muted">${ALL.length} câu</span></button>
    </div>

    <h2>Học theo chủ đề</h2>${topicRows}

    <h2>25 đề thi thử</h2>
    <div class="card"><div class="dots">${testRows}</div>
      <p class="muted" style="margin:10px 0 0">${EXAM.n} câu · ${EXAM.minutes} phút · đúng từ ${EXAM.pass} câu là đạt · sai câu điểm liệt là trượt.</p></div>

    <h2>Cài đặt</h2>
    <div class="card">
      <label class="switch"><input type="checkbox" id="opt-shuffle" ${settings.shuffle ? 'checked' : ''}>
        <span>Trộn thứ tự đáp án <span class="muted">(học theo nội dung, không theo số thứ tự)</span></span></label>
      <p><button class="btn danger" id="reset">Xoá tiến độ học</button></p>
      <p class="muted">Bộ 250 câu hạng A1 (Công văn 2262/CSGT-P5). Số câu theo bộ 600. ${session() ? 'Tiến độ lưu theo tài khoản của bạn.' : 'Tiến độ lưu trên trình duyệt của máy này.'}</p>
    </div>

    ${API ? `<h2>Góp ý</h2>
    <form class="card" id="feedback">
      <textarea id="feedback-text" rows="3" maxlength="4900" required placeholder="Câu nào sai, cần thêm gì…" aria-label="Nội dung góp ý"></textarea>
      <p class="muted" id="feedback-note" role="status">Không cần đăng nhập.</p>
      <button class="btn primary">Gửi góp ý</button>
    </form>` : ''}`;
  if (API) $('#feedback').onsubmit = submitFeedback;
  $('#view').querySelectorAll('[data-topic]').forEach(b => b.onclick = () => {
    const i = +b.dataset.topic; study(DATA.topics[i], ALL.filter(q => q.t === i));
  });
  $('#view').querySelectorAll('[data-test]').forEach(b => b.onclick = () => {
    const i = +b.dataset.test; exam(`Đề thi thử ${i + 1}`, DATA.tests[i].map(id => Q[id]), 't' + i);
  });
  $('#go-random').onclick = () => exam('Đề ngẫu nhiên', randomTest(), null);
  $('#go-liet').onclick = () => study('20 câu điểm liệt', LIET);
  $('#go-all').onclick = () => study('Tất cả 250 câu', ALL);
  $('#go-wrong').onclick = () => {
    const qs = ALL.filter(isWrong).sort((a, b) => stats[b.id].w - stats[a.id].w);
    qs.length ? study('Câu hay sai', qs) : alert('Chưa có câu sai nào. Hãy học hoặc làm đề trước.');
  };
  $('#opt-shuffle').onchange = e => { settings.shuffle = e.target.checked; sync.saveSettings(settings); };
  $('#reset').onclick = () => {
    if (!confirm('Xoá toàn bộ tiến độ học và kết quả thi?')) return;
    sync.reset().then(() => { loadProgress(); home(); }, e => alert(`Chưa xoá được: ${e.message}`));
  };
  drawAccount();
}

function randomTest() {
  const picked = [];
  for (const [t, n] of DATA.structure) {
    const pool = t === -1 ? LIET : ALL.filter(q => q.t === t && !q.liet);
    picked.push(...sample(pool, n));
  }
  return picked;
}

// ---------- vẽ một câu ----------
function renderQuestion(it, label, mode) {
  // mode: 'study' (chọn xong hiện đáp án ngay) | 'exam' (chỉ đánh dấu chọn) | 'review'
  const q = it.q, reveal = mode === 'review' || (mode === 'study' && it.pick !== null);
  const opts = it.order.map((oi, k) => {
    let cls = '';
    if (reveal) { if (oi === q.a) cls = 'right'; else if (oi === it.pick) cls = 'wrong'; }
    else if (oi === it.pick) cls = 'sel';
    return `<button class="opt ${cls}" data-oi="${oi}" ${reveal ? 'disabled' : ''}><span class="n">${k + 1}</span><span>${md(q.o[oi])}</span></button>`;
  }).join('');
  let verdict = '';
  if (reveal) {
    verdict = it.pick === null ? '<span class="pill bad">Chưa trả lời</span>'
      : it.pick === q.a ? '<span class="pill ok">Đúng</span>' : '<span class="pill bad">Sai</span>';
  }
  return `<div class="card">
    <div class="qhead"><b>${label}</b><span class="muted">Câu ${q.id}/600 · ${esc(DATA.topics[q.t])}</span>
      ${q.liet ? '<span class="pill liet">ĐIỂM LIỆT</span>' : ''} ${verdict}</div>
    <p class="qtext">${md(q.q)}</p>
    ${q.img ? `<img class="qimg" src="images/${q.img}" alt="Hình câu ${q.id}">` : ''}
    ${opts}
    ${reveal && q.e ? `<div class="exp"><b>Giải thích:</b> ${md(q.e)}</div>` : ''}
  </div>`;
}

// ---------- học ----------
function study(title, qs) {
  stopTimer();
  const items = qs.map(q => item(q, settings.shuffle));
  let i = 0;
  const draw = () => {
    setHeader(`${title} (${i + 1}/${items.length})`, home);
    const it = items[i];
    const dots = items.map((x, k) => {
      const c = x.pick === null ? '' : x.pick === x.q.a ? 'right' : 'wrong';
      return `<button class="dot ${c} ${k === i ? 'cur' : ''}" data-k="${k}">${k + 1}</button>`;
    }).join('');
    $('#view').innerHTML = renderQuestion(it, `${i + 1}.`, 'study') +
      `<details class="card"><summary>Danh sách câu</summary><div class="dots" style="margin-top:10px">${dots}</div></details>`;
    $('#view').querySelectorAll('.opt').forEach(b => b.onclick = () => {
      it.pick = +b.dataset.oi; record(it.q.id, it.pick === it.q.a); draw();
    });
    $('#view').querySelectorAll('[data-k]').forEach(b => b.onclick = () => { i = +b.dataset.k; draw(); });
    setNav(`<button class="btn" id="prev" ${i === 0 ? 'disabled' : ''}>‹ Trước</button>
            <button class="btn primary" id="next">${i === items.length - 1 ? 'Xong' : 'Tiếp ›'}</button>`);
    $('#prev').onclick = () => { i--; draw(); };
    $('#next').onclick = () => { if (i === items.length - 1) home(); else { i++; draw(); } };
  };
  draw();
}

// ---------- thi ----------
function exam(title, qs, key) {
  stopTimer();
  const items = qs.map(q => item(q, settings.shuffle));
  let i = 0, left = EXAM.minutes * 60, done = false;
  const tick = () => {
    const t = $('#timer'); t.hidden = false;
    t.textContent = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
    t.classList.toggle('low', left <= 60);
    if (left-- <= 0) { alert('Hết giờ! Bài thi được nộp tự động.'); finish(); }
  };
  timerId = setInterval(tick, 1000); tick();

  const leave = () => { if (done || confirm('Thoát bài thi? Kết quả sẽ không được lưu.')) home(); };
  const draw = () => {
    setHeader(`${title} · ${i + 1}/${items.length}`, leave);
    const dots = items.map((x, k) => `<button class="dot ${x.pick !== null ? 'done' : ''} ${k === i ? 'cur' : ''}" data-k="${k}">${k + 1}</button>`).join('');
    $('#view').innerHTML = renderQuestion(items[i], `Câu ${i + 1}.`, 'exam') +
      `<div class="card"><div class="dots">${dots}</div></div>`;
    $('#view').querySelectorAll('.opt').forEach(b => b.onclick = () => {
      items[i].pick = +b.dataset.oi;
      if (i < items.length - 1) i++;
      draw();
    });
    $('#view').querySelectorAll('[data-k]').forEach(b => b.onclick = () => { i = +b.dataset.k; draw(); });
    setNav(`<button class="btn" id="prev" ${i === 0 ? 'disabled' : ''}>‹</button>
            <button class="btn primary" id="submit">Nộp bài</button>
            <button class="btn" id="next" ${i === items.length - 1 ? 'disabled' : ''}>›</button>`);
    $('#prev').onclick = () => { i--; draw(); };
    $('#next').onclick = () => { i++; draw(); };
    $('#submit').onclick = () => {
      const blank = items.filter(x => x.pick === null).length;
      if (confirm(blank ? `Còn ${blank} câu chưa trả lời. Vẫn nộp bài?` : 'Nộp bài?')) finish();
    };
  };
  const finish = () => {
    if (done) return; done = true; stopTimer();
    items.forEach(x => { if (x.pick !== null) record(x.q.id, x.pick === x.q.a); else record(x.q.id, false); });
    const score = items.filter(x => x.pick === x.q.a).length;
    const lietFail = items.some(x => x.q.liet && x.pick !== x.q.a);
    const passed = score >= EXAM.pass && !lietFail;
    if (key) { results[key] = { score, passed, at: Date.now() }; sync.save('results', key, results[key]); }
    review(title, items, score, passed, lietFail);
  };
  draw();
}

function review(title, items, score, passed, lietFail) {
  setHeader(`Kết quả – ${title}`, home);
  const reason = passed ? 'Chúc mừng! Bạn đã đạt.'
    : lietFail ? 'Trượt vì sai câu điểm liệt.' : `Trượt: cần đúng ít nhất ${EXAM.pass}/${EXAM.n} câu.`;
  const dots = items.map((x, k) => `<button class="dot ${x.pick === x.q.a ? 'right' : 'wrong'}" data-k="${k}">${k + 1}</button>`).join('');
  let filterWrong = false;
  const draw = () => {
    const list = items.map((x, k) => [x, k]).filter(([x]) => !filterWrong || x.pick !== x.q.a);
    $('#view').innerHTML = `
      <div class="card result"><div class="big ${passed ? 'pass' : 'fail'}">${score}/${items.length}</div>
        <div class="${passed ? 'pass' : 'fail'}"><b>${passed ? 'ĐẠT' : 'KHÔNG ĐẠT'}</b></div><p class="muted">${reason}</p>
        <div class="dots">${dots}</div></div>
      <label class="switch card"><input type="checkbox" id="only-wrong" ${filterWrong ? 'checked' : ''}> Chỉ xem câu sai</label>
      ${list.map(([x, k]) => `<div id="r${k}">${renderQuestion(x, `Câu ${k + 1}.`, 'review')}</div>`).join('') || '<div class="empty">Không có câu sai 🎉</div>'}`;
    $('#only-wrong').onchange = e => { filterWrong = e.target.checked; draw(); };
    $('#view').querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
      const el = document.getElementById('r' + b.dataset.k); if (el) el.scrollIntoView({ behavior: 'smooth' });
    });
  };
  setNav(`<button class="btn" id="home">Trang chủ</button><button class="btn primary" id="again">Làm đề ngẫu nhiên</button>`);
  $('#home').onclick = home;
  $('#again').onclick = () => exam('Đề ngẫu nhiên', randomTest(), null);
  draw();
}

// ---------- góp ý ----------
async function submitFeedback(e) {
  e.preventDefault();
  const form = e.target, button = form.querySelector('button'), note = form.querySelector('#feedback-note');
  const text = form.querySelector('textarea'), content = text.value.trim();
  if (!content) return;
  button.disabled = true;
  note.textContent = 'Đang gửi, có thể mất tới một phút…';
  try {
    await sendFeedback(content);
    text.value = '';
    note.textContent = 'Đã gửi, cảm ơn bạn!';
  } catch (err) {
    note.textContent = `Chưa gửi được: ${err.message}`;
  }
  button.disabled = false;
}

// ---------- tài khoản ----------
let notice = '';
function drawAccount() {
  const box = $('#account');
  if (!box) return;
  box.hidden = !API;
  const user = session();
  box.innerHTML = user
    ? `<span class="grow"><b>${esc(user.name)}</b><div class="muted">${esc(notice || 'Đã lưu theo tài khoản')}</div></span><button class="btn" id="logout">Đăng xuất</button>`
    : `<span class="grow"><b>Lưu tiến độ theo tài khoản</b><div class="muted">${esc(notice || 'Học tiếp được trên máy khác')}</div></span><button class="btn primary" id="login">Đăng nhập Google</button>`;
  if (user) $('#logout').onclick = signOut; else $('#login').onclick = signIn;
}
function setNotice(text) { notice = text; drawAccount(); }
sync.onStatus(setNotice);

function signIn(e) {
  e.target.disabled = true;
  setNotice('Đang mở Google, có thể mất tới một phút…');
  login();
}
async function signOut() {
  try {
    await sync.leave();
  } catch (e) {
    if (!confirm(`Chưa gửi được phần tiến độ mới nhất (${e.message}). Vẫn đăng xuất?`)) return;
  }
  await logout();
  notice = ''; loadProgress(); loadSettings(); home();
}
async function start() {
  home();
  if (!API) return;
  try {
    if (new URLSearchParams(location.search).has('code')) setNotice('Đang đăng nhập…');
    await finishLogin();
    if (!session()) { drawAccount(); return; }
    setNotice('Đang tải tiến độ…');
    await sync.pull();
    notice = '';
    loadProgress();
    loadSettings();
    // Đang làm bài thì không vẽ lại trang chủ, về trang chủ sẽ thấy tiến độ mới
    if ($('#account')) home();
  } catch (e) {
    setNotice(e.message);
  }
}
start();
