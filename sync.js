// Đồng bộ tiến độ với máy chủ khi đã đăng nhập. Luôn ghi trên máy trước, nên mất mạng vẫn học được.
//   stats   {mã câu: {r: lần gần nhất đúng?, w: số lần sai, at: lúc trả lời}}
//   results {mã đề: {score, passed, at}}
//   dirty   những mục chưa gửi lên máy chủ
import { API } from './config.js';
import { accessToken, session } from './auth.js';
import { store } from './store.js';

const KINDS = {
  stats: {
    path: 'motorbike/answers',
    key: row => row.question_id,
    toLocal: row => ({ r: row.correct, w: row.wrong_count, at: Date.parse(row.answered_at) }),
    toServer: (id, v) => ({ question_id: +id, correct: v.r, wrong_count: v.w, answered_at: new Date(v.at || 0).toISOString() }),
    merge: (a, b) => ({ ...a, w: Math.max(a.w, b.w) }),
  },
  results: {
    path: 'motorbike/exams',
    key: row => row.exam_key,
    toLocal: row => ({ score: row.score, passed: row.passed, at: Date.parse(row.finished_at) }),
    toServer: (id, v) => ({ exam_key: id, score: v.score, passed: v.passed, finished_at: new Date(v.at || 0).toISOString() }),
    merge: a => a,
  },
};
const local = kind => store.get(kind, {});
const dirty = kind => store.get(`dirty.${kind}`, {});

async function api(method, path, body, keepalive = false) {
  const token = await accessToken();
  if (!token) throw Object.assign(new Error('Phiên đăng nhập đã hết, hãy đăng nhập lại'), { expired: true });
  const res = await fetch(`${API}/${path}`, {
    method, keepalive, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Máy chủ báo lỗi HTTP ${res.status}`);
  return method === 'GET' ? res.json() : undefined;
}

let timer = null;
let report = () => {};
export const onStatus = fn => { report = fn; };

/** Ghi trên máy, rồi hẹn gửi lên máy chủ. */
export function save(kind, id, value) {
  store.set(kind, { ...local(kind), [id]: value });
  store.set(`dirty.${kind}`, { ...dirty(kind), [id]: true });
  if (!session()) return;
  clearTimeout(timer);
  timer = setTimeout(() => push().catch(e => report(e.message)), 2000);
}

const SETTINGS_KEY = 'motorbike';

/** Lưu cài đặt trên máy, đã đăng nhập thì lưu cả theo tài khoản. */
export function saveSettings(value) {
  store.set('settings', value);
  store.set('dirty.settings', true);
  if (session()) push().catch(e => report(e.message));
}

async function pushSettings(keepalive) {
  if (!store.get('dirty.settings', false)) return;
  store.set('dirty.settings', false);
  try {
    await api('POST', 'user-settings', { key: SETTINGS_KEY, value: store.get('settings', {}) }, keepalive);
  } catch (e) {
    store.set('dirty.settings', true);
    throw e;
  }
}

async function push(keepalive = false) {
  clearTimeout(timer);
  await pushSettings(keepalive);
  for (const [kind, k] of Object.entries(KINDS)) {
    const sent = local(kind), ids = Object.keys(dirty(kind)).filter(id => sent[id]);
    if (!ids.length) continue;
    await api('POST', k.path, ids.map(id => k.toServer(id, sent[id])), keepalive);
    // Mục vừa đổi trong lúc gửi thì giữ lại cho lần sau
    const now = local(kind), left = dirty(kind);
    for (const id of ids) if (now[id]?.at === sent[id].at) delete left[id];
    store.set(`dirty.${kind}`, left);
  }
}

function clearProgress() {
  for (const kind of Object.keys(KINDS)) { store.remove(kind); store.remove(`dirty.${kind}`); }
}
function clearLocal() {
  clearProgress();
  store.remove('settings');
  store.remove('dirty.settings');
}

/** Lấy tiến độ từ máy chủ về và gửi phần còn thiếu lên. */
export async function pull() {
  const owner = store.get('owner', null), me = session().id;
  // Tiến độ trên máy là của tài khoản khác: không trộn vào tài khoản này
  if (owner && owner !== me) clearLocal();
  // Tiến độ làm trước khi đăng nhập: đưa hết lên tài khoản
  if (!owner) for (const kind of Object.keys(KINDS)) {
    store.set(`dirty.${kind}`, Object.fromEntries(Object.keys(local(kind)).map(id => [id, true])));
  }
  store.set('owner', me);

  const [saved, ...rows] = await Promise.all([
    api('GET', `user-settings?key=eq.${SETTINGS_KEY}&select=value`), ...Object.values(KINDS).map(k => api('GET', k.path)),
  ]);
  // Cài đặt vừa đổi trên máy này thì giữ, còn lại theo tài khoản
  if (saved[0] && !store.get('dirty.settings', false)) store.set('settings', saved[0].value);
  Object.entries(KINDS).forEach(([kind, k], i) => {
    const server = Object.fromEntries(rows[i].map(row => [k.key(row), k.toLocal(row)]));
    const mine = local(kind), left = dirty(kind);
    for (const id of Object.keys(left)) {
      if (!mine[id]) continue;
      if (!server[id] || (mine[id].at || 0) > server[id].at) server[id] = server[id] ? k.merge(mine[id], server[id]) : mine[id];
      else delete left[id];
    }
    store.set(kind, server);
    store.set(`dirty.${kind}`, left);
  });
  await push();
}

/** Xoá tiến độ, đã đăng nhập thì xoá cả trên máy chủ. */
export async function reset() {
  clearTimeout(timer);
  if (session()) for (const k of Object.values(KINDS)) await api('DELETE', k.path);
  clearProgress();
}

/** Trước khi đăng xuất: gửi nốt lên máy chủ rồi xoá khỏi máy, để người dùng sau không thấy. */
export async function leave() {
  await push();
  clearLocal();
  store.remove('owner');
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && session()) push(true).catch(() => {});
});
