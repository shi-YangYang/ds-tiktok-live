// Negative evidence only. Never infer authentication from the page layout.
export function showsPlatformGate() {
  if (!['https://www.douyin.com','https://live.douyin.com'].includes(location.origin)) return false;
  const visible=e=>e.getClientRects().length && (!e.checkVisibility||e.checkVisibility({visibilityProperty:true,opacityProperty:true}));
  const marked='#captcha_container,[data-e2e="captcha"],[data-e2e="verify-dialog"]';
  return [...document.querySelectorAll(marked+',h1,h2,[role="alert"],[role="dialog"] [role="heading"]')].some(e=>
    visible(e) && !e.closest('#chatroom,article,[data-e2e*="comment"]') &&
    (e.matches(marked)||/^(?:访问被拒绝|安全验证|访问受限|请完成安全验证)$/.test(e.innerText.trim())));
}
