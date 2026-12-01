const byId = id => document.getElementById(id);
const roomForm = byId('room'), trialForm = byId('trial');
const url = byId('url'), nickname = byId('name'), message = byId('msg');
const connect = byId('connect'), disconnect = byId('off'), send = byId('send');
const trialGift = byId('trial-gift'), giftChoice = byId('gift-choice'), giftState = byId('gift-state');
const ruleForm = byId('gift-rules'), ruleList = byId('rule-list'), rulesStatus = byId('rules-status');
const addRule = byId('add-rule'), saveRules = byId('save-rules'), retryRules = byId('retry-rules');
const phase = byId('phase'), status = byId('state'), feedback = byId('feedback');
const phaseInfo = {
  local: ['本地试播', 'ready'], opening: ['连接中', 'wait'],
  waiting: ['等待弹幕区', 'wait'], watching: ['已接入', 'ready'],
  closed: ['窗口已关闭', 'error'], error: ['接入失败', 'error']
};
const voiceInfo = { ready: '就绪', loading: '加载中', error: '未就绪', idle: '等待中' };
let snapshot = null, online = false, busy = '', notice = null;
let savedRules = null, dirtyRules = false, loadingRules = false;

function ruleMessage(text, error = false) {
  rulesStatus.textContent = text;
  rulesStatus.dataset.tone = error ? 'error' : '';
}
function appendRule({gift = '', action = 'heart', line = ''} = {}) {
  const row = byId('rule-template').content.firstElementChild.cloneNode(true);
  for (const [key, value] of Object.entries({gift, action, line})) row.querySelector('[name=' + key + ']').value = value;
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', gift ? gift + '的回应' : '新礼物的回应');
  ruleList.append(row);
  return row;
}
function showRules(rules) {
  savedRules = rules;
  dirtyRules = false;
  ruleList.replaceChildren();
  for (const rule of rules) appendRule(rule);
  const selected = giftChoice.value;
  giftChoice.replaceChildren(...rules.map(({gift}) => new Option(gift, gift)));
  if (!rules.length) giftChoice.add(new Option('尚未配置礼物', ''));
  else if (rules.some(({gift}) => gift === selected)) giftChoice.value = selected;
}
async function loadRules() {
  if (loadingRules || dirtyRules) return;
  loadingRules = true;
  retryRules.hidden = true;
  ruleMessage('正在读取规则…');
  drawControls();
  try {
    const response = await fetch('/api/gift-rules', {cache: 'no-store'});
    if (!response.ok) throw Error();
    const {rules} = await response.json();
    showRules(rules);
    ruleMessage(rules.length ? '' : '还没有规则，可以添加第一份礼物。');
  } catch {
    savedRules = null;
    giftChoice.replaceChildren(new Option('未读取到礼物规则', ''));
    ruleMessage('礼物规则读取失败，请重试。', true);
    retryRules.hidden = false;
  } finally {
    loadingRules = false;
    drawControls();
  }
}
function markRulesDirty() {
  dirtyRules = true;
  ruleMessage('有未保存的修改。');
  drawControls();
}
ruleForm.addEventListener('input', markRulesDirty);
addRule.addEventListener('click', () => {
  const row = appendRule();
  markRulesDirty();
  row.querySelector('input').focus();
});
ruleList.addEventListener('click', event => {
  const remove = event.target.closest('.remove-rule');
  if (!remove) return;
  const row = remove.closest('.gift-rule'), next = row.nextElementSibling || row.previousElementSibling;
  row.remove();
  markRulesDirty();
  (next?.querySelector('[name=gift]') || addRule).focus();
});
retryRules.addEventListener('click', loadRules);
ruleForm.addEventListener('submit', event => {
  event.preventDefault();
  if (saveRules.disabled) return;
  const rules = Array.from(ruleList.children, row => ({
    gift: row.querySelector('[name=gift]').value.trim(),
    action: row.querySelector('[name=action]').value,
    line: row.querySelector('[name=line]').value.trim()
  }));
  ruleMessage('正在保存…');
  void action('rules', '/api/gift-rules', {rules}, result => {
    showRules(result.rules);
    ruleMessage(result.rules.length ? '礼物回应已保存。' : '规则已清空，礼物不再触发回应。');
  }, error => ruleMessage(error, true));
});

function noticeOf(text = '', tone = 'ready') {
  notice = text ? { text, tone } : null;
  drawFeedback();
}
function drawFeedback() {
  const issue = snapshot?.problem || snapshot?.voice?.problem || snapshot?.brain?.error;
  const item = notice?.tone === 'error' ? notice : issue ? { text: issue, tone: 'error' } : notice;
  const value = item?.text || '';
  if (feedback.textContent !== value) feedback.textContent = value;
  feedback.dataset.tone = item?.tone || '';
}
function drawControls() {
  const roomPhase = snapshot?.room.phase;
  const local = roomPhase === 'local';
  const occupied = online && ['opening', 'waiting', 'watching'].includes(roomPhase);
  connect.disabled = !online || !!busy || occupied;
  connect.textContent = busy === 'connect' || roomPhase === 'opening' ? '连接中…' : '连接';
  disconnect.hidden = !online || local;
  disconnect.disabled = !!busy;
  send.disabled = !online || !!busy || !local;
  giftChoice.disabled = trialGift.disabled = send.disabled || loadingRules || !savedRules?.length;
  byId('rule-fields').disabled = !online || loadingRules || !savedRules || busy === 'rules';
  saveRules.disabled = !dirtyRules || !!busy;
  addRule.disabled = ruleList.childElementCount >= 32;
  retryRules.disabled = !online;
  nickname.disabled = message.disabled = !online || !local;
  byId('trial-note').textContent = online && !local
    ? '断开直播间后，可以试发弹幕或模拟收到礼物。' : '仅在本机试播，不会发到抖音。';
  const gift = snapshot?.gift, active = gift?.active;
  const giftLabel = !online ? '' : [
    active ? (active.phase === 'playing' ? '正在回应：' : '准备回应：') + active.gift : '',
    gift?.waiting?.length ? gift.waiting.length + ' 份礼物待回应' : ''
  ].filter(Boolean).join(' · ');
  if (giftState.textContent !== giftLabel) giftState.textContent = giftLabel;
}
function roomDetail(room) {
  if (room.phase === 'local') return '尚未接入抖音。';
  if (room.phase === 'waiting') return '请保持弹幕窗口打开，等待直播间的弹幕区出现。';
  if (room.phase === 'watching') {
    const roomId = room.url?.split('/').filter(Boolean).at(-1);
    return (roomId ? '房间 ' + roomId + ' · ' : '') + '已读 ' + room.received + ' 条弹幕';
  }
  return room.detail;
}
function render(s) {
  const [label, tone] = phaseInfo[s.room.phase] || ['连接中', 'wait'];
  phase.textContent = label;
  phase.dataset.tone = tone;
  status.textContent = roomDetail(s.room);
  const brain = s.brain?.error ? ['未就绪', 'error']
    : ['未加载', '正在加载'].includes(s.brain?.label) ? ['加载中', 'wait'] : ['就绪', 'ready'];
  const vPhase = s.voice?.phase;
  byId('brain').textContent = '自动回复' + brain[0];
  byId('brain-led').dataset.tone = brain[1];
  byId('voice').textContent = '温柔声线' + (voiceInfo[vPhase] || '等待中');
  byId('voice-led').dataset.tone = vPhase === 'ready' ? 'ready' : vPhase === 'error' ? 'error' : 'wait';
  byId('activity').textContent = s.gift?.active ? (s.gift.active.phase === 'playing' ? '正在回应礼物' : '准备回应礼物') : s.working ? '正在读弹幕' : s.turn ? '正在播出回复' : s.shift?.mode === 'break' ? '偷偷摸鱼中' : s.shift ? '专心敲代码' : '等待舞台';
  byId('counts').textContent = '已播 ' + s.counts.answered + ' 条 · 待播 ' + s.pending + ' 条';
  drawControls();
  drawFeedback();
}

const events = new EventSource('/events');
events.onmessage = event => {
  const reconnected = !online;
  snapshot = JSON.parse(event.data);
  online = true;
  render(snapshot);
  if (reconnected && busy !== 'rules') void loadRules();
};
events.onerror = () => {
  online = false;
  phase.textContent = '重连中';
  phase.dataset.tone = 'error';
  status.textContent = '与本机服务断开，正在重新连接…';
  byId('activity').textContent = '播出状态未知';
  byId('counts').textContent = '已播 — 条 · 待播 — 条';
  byId('brain').textContent = '回复状态未知';
  byId('voice').textContent = '播音状态未知';
  byId('brain-led').dataset.tone = byId('voice-led').dataset.tone = 'wait';
  drawControls();
};

async function action(kind, path, data, done, failed = text => noticeOf(text, 'error')) {
  if (!online || busy) return;
  busy = kind;
  noticeOf();
  drawControls();
  try {
    const response = await fetch(path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data)});
    const result = await response.json();
    if (!response.ok) throw Error(result.error || '操作失败，请重试。');
    done(result);
  } catch (error) {
    failed(error instanceof TypeError ? '本机服务未响应，请稍后重试。' : error.message);
  } finally {
    busy = '';
    drawControls();
  }
}

roomForm.addEventListener('submit', event => {
  event.preventDefault();
  if (!connect.disabled) void action('connect', '/api/connect', {url: url.value.trim()}, () => noticeOf());
});
disconnect.addEventListener('click', () => {
  void action('disconnect', '/api/disconnect', {}, () => noticeOf('已回到本地试播。'));
});
trialForm.addEventListener('submit', event => {
  event.preventDefault();
  if (send.disabled) return;
  const submitted = message.value;
  void action('trial', '/api/trial', {user: nickname.value.trim(), text: submitted.trim()}, () => {
    if (message.value === submitted) message.value = '';
    noticeOf('试播弹幕已送达。');
  });
});
trialGift.addEventListener('click', () => {
  if (trialGift.disabled) return;
  const gift = giftChoice.value;
  void action('gift', '/api/trial-gift', {
    id: crypto.randomUUID(), user: '试播观众', gift, count: 1
  }, result => noticeOf(result.accepted ? '已模拟收到「' + gift + '」，大肥鱼会按规则回应。' : '这份礼物没有加入回应队列。'));
});
