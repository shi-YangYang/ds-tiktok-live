// Gift events are distinct from chat messages. Match and snapshot a rule at
// receipt so edits to the studio never change a thank-you already in line.
export function makeGiftQueue(){
  const pending=[],seen=new Set();
  return {
    add({id,user,gift,count,source,room},rule){
      if(!rule)return {accepted:false,reason:'unmapped',id};
      const key=JSON.stringify([source,room,id]);
      if(seen.has(key))return {accepted:false,reason:'duplicate',id};
      if(pending.length>=128)return {accepted:false,reason:'full',id};
      seen.add(key);if(seen.size>1800)seen.delete(seen.values().next().value);
      pending.push({id,kind:'gift',user,gift,count,source,action:rule.action,line:rule.line,text:'送出「'+gift+'」'+(count>1?' ×'+count:'')});
      return {accepted:true,id};
    },
    take:()=>pending.shift(),
    waiting:()=>pending.map(({id,user,gift,count,text,action})=>({id,user,gift,count,text,action})),
    clear(){pending.length=0;seen.clear();}
  };
}
