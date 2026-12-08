// Gift events are distinct from chat messages; only mapped gifts get a turn.
export const giftDescription=(gift,count)=>'送出「'+gift+'」'+(count>1?' ×'+count:'');
export function makeGiftQueue(){
  const pending=[],seen=new Set();
  return {
    add({id,user,gift,count,source,room,contextId,userId,secUid,webcastUid,roomSession,platformRoomId},rule){
      if(!rule)return {accepted:false,reason:'unmapped',id};
      const key=JSON.stringify([source,room,id]);
      if(seen.has(key))return {accepted:false,reason:'duplicate',id};
      if(pending.length>=128)return {accepted:false,reason:'full',id};
      seen.add(key);if(seen.size>1800)seen.delete(seen.values().next().value);
      pending.push({id,kind:'gift',user,gift,count,source,room,contextId,...(userId?{userId}:{}),...(secUid?{secUid}:{}),...(webcastUid?{webcastUid}:{}),...(roomSession?{roomSession}:{}),...(platformRoomId?{platformRoomId}:{}),action:rule.action,line:rule.line,text:giftDescription(gift,count)});
      return {accepted:true,id};
    },
    take:()=>pending.shift(),
    waiting:()=>pending.map(({id,user,gift,count,text,action})=>({id,user,gift,count,text,action})),
    clear(){pending.length=0;seen.clear();}
  };
}
