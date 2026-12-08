// Only the local service owns credentials, the message queue and platform sessions.
async function json(route, data) {
  let response;
  try {
    response = await fetch('/api/' + route, data === undefined ? {cache: 'no-store'} : {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data)
    });
  } catch {
    throw new Error('本机服务未响应，请稍后重试。');
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const error = new Error(result?.error || '请求未完成，请重试。');
    error.status = response.status;
    throw error;
  }
  return result;
}
export const api = {
  commentReplies: data => json('comment-replies', data),
  autonomy: data => json('autonomy', data),
  connect: (url, mode) => json('connect', {url, mode}),
  checkBackgroundLogin: url => json('background-login/check', {url}),
  disconnect: () => json('disconnect', {}),
  roomMemory: url => json('desktop-room', url === undefined ? undefined : {url}),
  trial: (user, text) => json('trial', {user, text}),
  gift: gift => json('trial-gift', {id: crypto.randomUUID(), user: '试播观众', gift, count: 1}),
  model: () => json('model-settings'),
  saveModel: data => json('model-settings', data),
  listModels: data => json('model-settings/models', data),
  modelEfforts: data => json('model-settings/reasoning', data),
  testModel: data => json('model-settings/test', data),
  resources: () => json('desktop-status'),
  checkDevice: () => json('resources/check-device', {}),
  voiceDevice: device => json('resources/voice-device', {device}),
  nvidia: () => json('resources/nvidia', {}),
  cancelNvidia: () => json('resources/nvidia/cancel', {}),
  installVoice: () => json('resources/install-voice', {}),
  cancelVoice: () => json('resources/install-voice/cancel', {}),
  retryLoad: () => json('desktop-resources/retry-load', {})
};
