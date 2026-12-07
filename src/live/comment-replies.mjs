// A public reply is authorized when answer generation starts, then released as
// soon as the text is ready. Speech synthesis/playback never gates this queue.
const ROOM=/^https:\/\/live\.douyin\.com\/[0-9]{1,24}\/?$/;
const USER=/^[1-9][0-9]{0,24}$/;
const errors={
  LOGIN_REQUIRED:'请先登录抖音，再开启文字回复。',
  ACCESS_DENIED:'平台拒绝发送，文字回复已停止。',
  VERIFICATION_REQUIRED:'平台要求验证，文字回复已停止。',
  SESSION_CHANGED:'直播间连接已变化，文字回复已停止。',
  UNSUPPORTED_MENTION:'未确认原生艾特能力，文字回复已停止。',
  INVALID_TARGET:'未获取该观众的有效用户标识，文字回复已停止。',
  CONTEXT_NOT_READY:'直播间资料尚未就绪，请重新连接后开启文字回复。',
  SDK_NOT_READY:'网页发送组件尚未就绪，请稍后重新开启文字回复。',
  INVALID_TEXT:'回复文字过长或无效，文字回复已停止。',
  BUSY:'上一条文字回复尚未完成，自动发送已停止。'
};
export function makeCommentReplies({send,current,changed=()=>{},now=Date.now,
  schedule=setTimeout,cancel=clearTimeout,intervalMs=3000,maxPending=20,maxAgeMs=90000}={}){
  if(typeof send!=='function'||typeof current!=='function')throw Error('需要文字回复发送器和直播间状态');
  intervalMs=Math.max(3000,intervalMs);
  let enabled=false,phase='disabled',detail='',sent=0,failed=0,version=0,closed=false;
  let running=null,timer=null,lastAttempt=-Infinity,bound='',pending=[];
  const seen=new Set();let tickets=new WeakSet();
  const roomKey=c=>c?.connected&&ROOM.test(c.room||'')&&typeof c.roomSession==='string'&&c.roomSession?
    JSON.stringify([c.room,c.roomSession]):'';
  const state=()=>({enabled,phase,pending:pending.length,sent,failed,detail});
  const publish=()=>changed();
  function clear(){
    version++;running?.controller.abort();pending=[];tickets=new WeakSet();if(timer!==null)cancel(timer);timer=null;
  }
  function stop(next,message){clear();enabled=false;phase=next;detail=message;publish();}
  function live(ticket){
    const c=current();return !closed&&enabled&&ticket.version===version&&
      ticket.roomKey===roomKey(c)&&now()-ticket.at<=maxAgeMs;
  }
  function syncRoom(){
    const next=roomKey(current());
    if(next===bound)return;
    const had=bound;bound=next;
    if(enabled||pending.length){
      stop('disabled',had?'直播间已变化，请在当前房间重新开启。':'连接直播间后开启文字回复。');
    }
  }
  function wake(delay){
    if(timer!==null)cancel(timer);
    timer=schedule(()=>{timer=null;void drain();},Math.max(0,delay));timer?.unref?.();
  }
  async function drain(){
    if(running||closed||!enabled)return;
    syncRoom();if(!enabled)return;
    while(pending.length&&!live(pending[0]))pending.shift();
    if(!pending.length){if(phase==='waiting'){phase='idle';publish();}return;}
    const delay=lastAttempt+intervalMs-now();
    if(delay>0){phase='waiting';wake(delay);publish();return;}
    const task=pending.shift();
    if(!USER.test(task.q.userId||'')){failed++;stop('error',errors.INVALID_TARGET);return;}
    const token={version,controller:new AbortController()};running=token;lastAttempt=now();phase='sending';detail='';publish();
    try{
      // The room adapter must also recheck its connection immediately before
      // issuing HTTP. An already issued request cannot be recalled on disconnect.
      const receipt=await send(task.q,task.answer,{signal:token.controller.signal});
      if(closed||token.version!==version||!enabled)return;
      if(receipt?.phase!=='sent'||typeof receipt.messageId!=='string'||!receipt.messageId){
        failed++;stop('unknown','发送结果未确认，已停止自动发送；不会重复发送该条。');return;
      }
      sent++;phase=pending.length?'waiting':'sent';detail='';publish();
    }catch(e){
      if(closed||token.version!==version||!enabled)return;
      failed++;stop('error',errors[e?.code]||'文字回复发送失败，已停止自动发送。');
    }finally{
      if(running===token)running=null;
      if(enabled&&pending.length)wake(Math.max(0,lastAttempt+intervalMs-now()));
    }
  }
  return {
    configure(data){
      if(closed)throw Error('文字回复已关闭');
      if(!data||typeof data.enabled!=='boolean'||Object.keys(data).some(k=>k!=='enabled'))throw Error('请选择是否开启自动文字回复。');
      const c=current(),key=roomKey(c);
      if(data.enabled&&!key)throw Error('请先连接直播间，再开启文字回复。');
      clear();bound=key;enabled=data.enabled;phase=enabled?'idle':'disabled';detail='';publish();return state();
    },
    claim(q){
      syncRoom();if(!enabled||closed||q?.source!=='douyin'||q.kind==='program')return null;
      const c=current(),key=roomKey(c);
      if(!key||q.room!==c.room||q.roomSession!==c.roomSession||typeof q.id!=='string'||!q.id)return null;
      const id=JSON.stringify([key,q.kind||'chat',q.id]);if(seen.has(id))return null;
      seen.add(id);if(seen.size>4096)seen.delete(seen.values().next().value);
      const ticket={version,roomKey:key,at:now(),q:{source:q.source,room:q.room,roomSession:q.roomSession,
        id:q.id,user:q.user,userId:q.userId,secUid:q.secUid,webcastUid:q.webcastUid,platformRoomId:q.platformRoomId}};
      tickets.add(ticket);return ticket;
    },
    answerReady(ticket,answer){
      if(!ticket||!tickets.has(ticket)||!live(ticket)||typeof answer!=='string'||!answer.trim())return;
      tickets.delete(ticket);
      if(pending.length>=maxPending){failed++;stop('error','文字回复排队已满，自动发送已停止。');return;}
      pending.push({...ticket,answer});phase='waiting';detail='';publish();void drain();
    },
    syncRoom,
    reset(){clear();bound=roomKey(current());enabled=false;phase='disabled';detail='';publish();},
    close(){closed=true;clear();enabled=false;},
    get state(){return state();}
  };
}
