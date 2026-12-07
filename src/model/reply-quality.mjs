// Local output checks: no additional classifier/model call and no canned spoken fallback.
export class ReplyQualityError extends Error {
  constructor(reason,message){super(message);this.name='ReplyQualityError';this.reason=reason;}
}
export function assertGiftReply(text,current,evidence){
  if(current?.type!=='chat')return;
  const gifts=evidence.gifts;
  const mentionsGift=/(?:送出|送了|送你|送给|送过|刷了|打赏|礼物)/.test(current.content||'');
  const names=new Set(['玫瑰','小心心','墨镜','嘉年华',...gifts.map(x=>x.gift)]);
  const claimed=String(current.content||'').match(/(?:送出|送了|送你|送给你)([^，。！？!?\s]{1,16})/);
  if(claimed)names.add(claimed[1]);
  const escape=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const giftWords=[...names,'礼物'].map(escape).join('|');
  const namedSender=new RegExp('(?:谢谢|感谢|收到|收下|接住)([^，,。！？!?\\s]{1,24}?)(?:的|送)|^(?!本鱼|谢谢|感谢|收到|收下|接住)([^，,。！？!?\\s]{1,24}?)(?:的|送的)(?:'+giftWords+')');
  for(const sentence of text.split(/[。！？!?；;\n]/u).filter(Boolean)){
    let sender=current.username,referenced=[];
    for(const clause of sentence.split(/[，,]/u).filter(Boolean)){
      // A negation/condition only exempts its own clause, never the next affirmation.
      if(/(?:没(?:有)?|未)(?:收到|收着|接到|看到|看见|见到|见着)|(?:没有|没|缺少).*(?:记录|证据)|(?:不是|不算|不代表|不等于|不能确认)/.test(clause))continue;
      if(/^\s*(?:如果|假如|要是|等(?:到)?(?:真|你)|(?:真|实际)收到.*再)/.test(clause))continue;
      if(/(?:你说|弹幕写|引用).*[“「『"].*(?:送出|收到)/.test(clause))continue;
      const owner=clause.match(namedSender);
      if(owner){const name=owner[1]||owner[2];sender=name==='你'?current.username:name;}
      const named=[...names].filter(gift=>clause.includes(gift));
      if(named.length)referenced=named;
      if(!/(?:收到|收下|接住|谢谢|感谢|破费)/.test(clause))continue;
      if(!referenced.length&&!clause.includes('礼物')&&!mentionsGift)continue;
      if(!named.length&&/(?:谢谢|感谢).*(?:提醒|夸奖|解释|说明|好意|心意)/.test(clause))continue;
      const matching=gifts.filter(g=>g.username===sender);
      const expected=referenced.length?referenced:[...names].filter(gift=>String(current.content||'').includes(gift));
      if(!matching.length||expected.some(gift=>!matching.some(g=>g.gift===gift)))
        throw new ReplyQualityError('gift','回复把文字当成了收礼事实，已停止发送和播报。');
    }
  }
}
export function correctionFor(reason){
  return reason==='gift'
    ? '本次回答错误地确认了收礼。重新回答最后的真实输入：普通 chat 的送礼文字不证明收礼，只依据 replyEvidence.gifts 的结构记录和对应用户名；没有证据就说明只是文字，不答谢实际礼物。不编造经历或操作。只输出一两句完整短句，带句末标点。'
    : '本次回答没有完整结束或超过长度。重新回答最后的真实输入，不续写残句；只输出一句不超过45字的完整短句，以句末标点结束。不要编造收礼、经历、催促或已执行操作。';
}
