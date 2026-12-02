// Source-only rehearsal: exercise captions and the real gentle voice before
// choosing a cloud API. This file is not distributed in the desktop package.
export function developmentReply({user,text}){
  if(/辛苦|累|打气|鼓励/.test(text))return '给你递一颗海盐糖，歇一小会儿再出发吧！';
  if(/在忙|忙什么|忙啥|在做|写代码|摸鱼/.test(text))return '我刚写完一行代码，正偷偷看小鱼游过屏幕呢。';
  if(/你好|打招呼|早安|早上好|晚上好/.test(text))return `${[...user].slice(0,12).join('')}，你好呀！欢迎来到我的海底工位。`;
  const topic=[...text.replace(/[。！？!?]+$/u,'')].slice(0,16).join('');
  return `你提到的「${topic}」，我在海底工位听到了呀！`;
}
