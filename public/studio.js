const byId = id => document.getElementById(id);
const roomForm = byId('room'), trialForm = byId('trial');
const url = byId('url'), nickname = byId('name'), message = byId('msg');
const connect = byId('connect'), disconnect = byId('off'), send = byId('send');
const trialGift = byId('trial-gift'), giftChoice = byId('gift-choice'), giftState = byId('gift-state');
const ruleForm = byId('gift-rules'), ruleList = byId('rule-list'), rulesStatus = byId('rules-status');
const addRule = byId('add-rule'), saveRules = byId('save-rules'), retryRules = byId('retry-rules');
const phase = byId('phase'), status = byId('state'), feedback = byId('feedback');
const desktopSettings = location.pathname === '/settings';
const nativeSettings = desktopSettings && window.__FISH_NATIVE_SETTINGS__ === true;
let resourcesBusy = false;
let desktopResources = null;
async function readResources() {
  if (resourcesBusy) return;
  resourcesBusy = true;
  const hint = byId('resource-status'), setup = byId('setup-action');
  byId('resources-refresh').disabled = true;
  try {
    const r = await fetch('/api/desktop-status', {cache: 'no-store'});
    if (!r.ok) throw Error();
    const data = await r.json();
    const names = ['actor', 'model', 'voiceInstalled', 'browser'];
    if (!names.every(key => typeof data[key] === 'boolean')) throw Error();
    desktopResources = data;
    byId('capture-sizes').hidden = !nativeSettings || window.__FISH_STAGE_VISIBLE__ !== true;
    for (const key of names) {
      const badge = document.querySelector('[data-res="' + key + '"]');
      const external = key === 'model' && data.modelMode === 'api';
      badge.textContent = external ? '使用模型 API' : data[key] ? '已找到' : '未找到';
      badge.dataset.tone = data[key] || external ? 'ready' : 'wait';
    }
    byId('data-dir').textContent = data.runtime || '—';
    hint.textContent = '';
    const tips = [];
    if (!data.actor) tips.push('缺少角色素材，请修复安装。');
    if (!data.browser) tips.push('请安装 Edge 或 Chrome 后连接直播间。');
    byId('setup-hint').textContent = tips.join(' ');
    setup.hidden = !data.desktop || ((data.model || data.modelMode === 'api') && data.voiceInstalled);
  } catch {
    hint.textContent = '检查失败，请重试。';
    byId('capture-sizes').hidden = true;
    for (const badge of document.querySelectorAll('[data-res]')) { badge.textContent = '未知'; delete badge.dataset.tone; }
    desktopResources = null;
    byId('setup-hint').textContent = ''; byId('data-dir').textContent = '—'; setup.hidden = true;
  } finally { resourcesBusy = false; byId('resources-refresh').disabled = false; drawControls(); drawFeedback(); }
}
if (desktopSettings) {
  document.body.classList.add('desktop-settings');
  document.title = '大肥鱼 · 直播设置';
  document.querySelector('h1').textContent = '直播设置';
  if (nativeSettings) {
    const toggle = byId('stage-toggle');
    const label = toggle.querySelector('span'), icon = toggle.querySelector('use');
    byId('browser-stage').hidden = true;
    toggle.hidden = false;
    function syncStage(visible) {
      if (typeof visible !== 'boolean') return;
      toggle.dataset.visible = String(visible);
      label.textContent = visible ? '【关闭大肥鱼】' : '显示大肥鱼';
      icon.setAttribute('href', visible ? '#i-stop' : '#i-monitor');
      toggle.disabled = false;
      byId('capture-sizes').hidden = !visible;
    }
    window.addEventListener('fish-stage-visibility', event => syncStage(event.detail));
    syncStage(window.__FISH_STAGE_VISIBLE__);
    // The native owner reports actual window creation/destruction, including OS close.
    // Repeated clicks request the same action until it has been acknowledged.
    toggle.addEventListener('click', () => location.assign(toggle.dataset.visible === 'true'
      ? '/desktop-ui/close-stage' : '/desktop-ui/show-stage'));
  }
  document.querySelector('.preview').hidden = true; // Do not create another renderer, audio player or stage subscription.
  byId('setting-tabs').hidden = false;
  const remember = byId('remember-room'), forget = byId('forget-room'), roomNote = byId('remember-note');
  async function roomPreference(value) {
    const reading = value === undefined;
    remember.disabled = forget.disabled = true;
    try {
      const res = await fetch('/api/desktop-room', reading ? {cache:'no-store'} : {
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({url:value})
      });
      if (reading && res.status === 404) return; // Not running as a desktop app.
      byId('remember-row').hidden = false;
      const data = await res.json();
      if (!res.ok) throw Error(data.error || '房间保存失败。');
      if (reading && !url.value && data.url) url.value = data.url;
      forget.hidden = !data.url;
      roomNote.textContent = data.url ? '已记住 ' + data.url.split('/').pop() : '';
    } catch (e) { roomNote.textContent = e.message || '房间设置未保存。'; }
    finally { remember.disabled = forget.disabled = false; }
  }
  remember.addEventListener('click', () => { if (url.reportValidity()) void roomPreference(url.value.trim()); });
  forget.addEventListener('click', () => void roomPreference(''));
  void roomPreference();
  const tabs = Array.from(byId('setting-tabs').querySelectorAll('[role=tab]'));
  const narrow = matchMedia('(max-width: 600px)');
  function tabOrientation() { byId('setting-tabs').setAttribute('aria-orientation', narrow.matches ? 'horizontal' : 'vertical'); }
  tabOrientation(); narrow.addEventListener('change', tabOrientation);
  function select(tab) {
    document.body.dataset.section = tab.id.slice(4);
    tabs.forEach(t => {
      const active = t === tab, panel = byId(t.getAttribute('aria-controls'));
      t.setAttribute('aria-selected', String(active)); t.tabIndex = active ? 0 : -1;
      panel.setAttribute('role','tabpanel'); panel.setAttribute('aria-labelledby',t.id); panel.hidden = !active;
    });
  }
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => select(t));
    t.addEventListener('keydown', e => {
      const n = tabs.length, j = ({ArrowLeft:(i+n-1)%n, ArrowRight:(i+1)%n, ArrowUp:(i+n-1)%n, ArrowDown:(i+1)%n, Home:0, End:n-1})[e.key];
      if (j !== undefined) { e.preventDefault(); tabs[j].focus(); select(tabs[j]); }
    });
  });
  select(tabs[0]);
  byId('resources-refresh').addEventListener('click', readResources);
  void readResources();
} else {
  const preview = document.querySelector('.screen-frame iframe');
  preview.src = preview.dataset.src;
}
const phaseInfo = {
  local: ['未连接', 'idle'], opening: ['连接中', 'wait'],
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
  const issues = [snapshot?.problem, snapshot?.voice?.problem, snapshot?.brain?.error];
  // Missing files already have a status and an install action. Keep actual
  // load, synthesis, connection and submission failures visible.
  const issue = issues.find(text => text &&
    !(desktopResources?.model === false && text.startsWith('缺少本地对话模型')) &&
    !(desktopResources?.voiceInstalled === false && (text.startsWith('请在「直播设置」点「准备直播资源」') || text.startsWith('尚未安装温柔 C3'))));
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
  const trialBlocked = !online || !!busy || !local;
  const noVoice = desktopResources?.voiceInstalled === false;
  const noModel = desktopResources?.model === false && (snapshot?.brain?.mode ?? desktopResources.modelMode) !== 'api';
  send.disabled = trialBlocked || noModel || noVoice;
  giftChoice.disabled = trialGift.disabled = trialBlocked || noVoice || loadingRules || !savedRules?.length;
  byId('rule-fields').disabled = !online || loadingRules || !savedRules || busy === 'rules';
  saveRules.disabled = !dirtyRules || !!busy;
  addRule.disabled = ruleList.childElementCount >= 32;
  retryRules.disabled = !online;
  nickname.disabled = message.disabled = !online || !local;
  byId('trial-note').textContent = online && !local
    ? '断开直播间后可调试互动。'
    : noVoice ? '先准备温柔声库，再调试播音。'
    : noModel ? '先安装本机模型或配置模型 API；礼物仍可调试。' : '调试弹幕不会发到抖音。';
  const gift = snapshot?.gift, active = gift?.active;
  const giftLabel = !online ? '' : [
    active ? (active.phase === 'playing' ? '正在回应：' : '准备回应：') + active.gift : '',
    gift?.waiting?.length ? gift.waiting.length + ' 份礼物待回应' : ''
  ].filter(Boolean).join(' · ');
  if (giftState.textContent !== giftLabel) giftState.textContent = giftLabel;
}
function roomDetail(room) {
  if (room.phase === 'local') return desktopSettings ? '' : '尚未接入抖音。';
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
    : s.brain?.mode === 'api' ? [s.brain.label === 'API 已连接' ? '已连接' : '已配置', s.brain.label === 'API 已连接' ? 'ready' : 'wait']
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
  void action('disconnect', '/api/disconnect', {}, () => noticeOf('直播间已断开。'));
});
trialForm.addEventListener('submit', event => {
  event.preventDefault();
  if (send.disabled) return;
  const submitted = message.value;
  void action('trial', '/api/trial', {user: nickname.value.trim(), text: submitted.trim()}, () => {
    if (message.value === submitted) message.value = '';
    noticeOf('调试弹幕已送达。');
  });
});
trialGift.addEventListener('click', () => {
  if (trialGift.disabled) return;
  const gift = giftChoice.value;
  void action('gift', '/api/trial-gift', {
    id: crypto.randomUUID(), user: '调试观众', gift, count: 1
  }, result => noticeOf(result.accepted ? '已模拟收到「' + gift + '」，大肥鱼会按规则回应。' : '这份礼物没有加入回应队列。'));
});

function setupModelForm() {
  const form = byId('model-form'), fields = byId('model-fields'), radios = [...form.elements['model-mode']];
  const base = byId('model-base'), key = byId('model-key'), id = byId('model-id');
  const options = byId('model-options'), picker = byId('model-options-wrap'), clear = byId('clear-model-key');
  const test = byId('test-model'), discover = byId('fetch-models'), save = byId('save-model');
  const status = byId('model-status'), retry = byId('reload-model');
  let saved, pending = false, removeKey = false;
  const endpoint = s => s.trim().replace(/\/+$/, '');
  const mode = () => radios.find(r => r.checked).value;
  const same = () => saved && endpoint(base.value) === endpoint(saved.baseUrl);
  function message(text, tone = '') { status.textContent = text; status.dataset.tone = tone; }
  function resetList() { options.replaceChildren(); picker.hidden = true; }
  function sync() {
    const remote = mode() === 'api';
    byId('api-model-fields').hidden = !remote;
    byId('local-model-note').hidden = remote;
    test.hidden = !remote;
    clear.hidden = !same() || !saved?.hasKey;
    clear.textContent = removeKey ? '保留已存密钥' : '清除已存密钥';
    key.placeholder = clear.hidden ? '按服务要求填写' : removeKey ? '保存后清除密钥' : '已保存，留空保留';
    base.required = id.required = remote;
    discover.disabled = !base.value.trim();
    test.disabled = !base.value.trim() || !id.value.trim();
    fields.disabled = pending || !saved;
    save.disabled = !saved || (remote && test.disabled);
  }
  function reflect(data) {
    saved = data;
    for (const radio of radios) radio.checked = radio.value === data.mode;
    base.value = data.baseUrl || ''; id.value = data.model || '';
    key.value = ''; removeKey = false; resetList(); sync();
  }
  async function request(suffix, payload) {
    const res = await fetch('/api/model-settings' + suffix, payload ? {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload)
    } : {cache:'no-store'});
    const data = await res.json();
    if (!res.ok) throw Error(data.error || '请求失败，请重试。');
    return data;
  }
  async function read() {
    pending = true; retry.hidden = true; sync(); message('正在读取模型设置…');
    try { reflect(await request('')); message(''); }
    catch { message('未能读取模型设置。', 'error'); retry.hidden = false; }
    finally { pending = false; sync(); }
  }
  function changed() { message('有未保存的修改。'); sync(); }
  radios.forEach(r => r.addEventListener('change', changed));
  base.addEventListener('input', () => {
    // A typed or remembered credential must never move to another provider.
    key.value = ''; removeKey = false; resetList(); changed();
  });
  key.addEventListener('input', () => { removeKey = false; resetList(); changed(); });
  clear.addEventListener('click', () => { removeKey = !removeKey; key.value = ''; resetList(); changed(); });
  id.addEventListener('input', () => { options.value = id.value; changed(); });
  options.addEventListener('change', () => { if (options.value) { id.value = options.value; changed(); } });
  retry.addEventListener('click', read);
  async function operate(kind) {
    if (pending || !saved) return;
    const remote = mode() === 'api';
    if (remote && (!base.reportValidity() || (kind !== 'models' && !id.reportValidity()))) return;
    const data = {mode:mode()};
    if (remote) {
      data.baseUrl = base.value.trim(); data.model = id.value.trim();
      if (key.value) data.apiKey = key.value.trim();
      else if (removeKey || !same()) data.apiKey = '';
    }
    pending = true; sync();
    const starting = {models:'正在获取模型列表…',test:'正在请求模型回复…',save:'正在保存…'};
    message(starting[kind]);
    try {
      const result = await request(kind === 'save' ? '' : '/' + kind, data);
      if (kind === 'models') {
        const ids = result.models;
        if (!Array.isArray(ids) || !ids.every(x => typeof x === 'string')) throw Error('接口未返回模型 ID 列表。');
        resetList();
        if (!ids.length) { message('接口没有列出模型，可手动填写模型 ID。'); return; }
        if (!id.value.trim()) id.value = ids[0];
        options.replaceChildren(new Option('选择模型…',''), ...ids.map(x => new Option(x,x)));
        options.value = ids.includes(id.value) ? id.value : '';
        picker.hidden = false;
        message('已获取 ' + ids.length + ' 个模型。','ready');
      } else if (kind === 'test') {
        if (result.ok !== true) throw Error('模型未返回有效回复。');
        message('连接成功 · ' + result.model + ' 已返回回复。', 'ready');
      } else {
        reflect(result); message('设置已保存，将用于后续弹幕回复。', 'ready');
        if (desktopSettings) void readResources();
      }
    } catch (e) {
      if (kind === 'models') resetList();
      message(e instanceof TypeError ? '本机服务未响应，请重试。' : e.message, 'error');
    } finally { pending = false; sync(); }
  }
  discover.addEventListener('click', () => operate('models'));
  test.addEventListener('click', () => operate('test'));
  form.addEventListener('submit', e => { e.preventDefault(); void operate('save'); });
  void read();
}
setupModelForm();
