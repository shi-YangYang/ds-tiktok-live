// Apply compatibility only AFTER the original official-account check succeeds,
// immediately before opening the public room. Account checks keep native UA/CH.
// The browser stays truly headless; use its own engine version, not a fixed UA.
// CDP also uses its default UA-hint handling. Do not mask webdriver or change
// focus, visibility, session data, platform requests or verification behavior.
export async function prepareBackgroundPage(page){
  const session=await page.context().newCDPSession(page);
  page.once('close',()=>{void session.detach().catch(()=>{});});
  try{
    const {userAgent}=await session.send('Browser.getVersion');
    if(typeof userAgent!=='string'||!userAgent)throw Error('未能读取浏览器版本。');
    await session.send('Network.setUserAgentOverride',{userAgent:userAgent.replace(/HeadlessChrome\//g,'Chrome/')});
  }catch(error){await session.detach().catch(()=>{});throw error;}
}
