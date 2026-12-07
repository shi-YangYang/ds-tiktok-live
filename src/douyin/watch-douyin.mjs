// Normalize only recognized, scoped business results. Never treat an unknown schema as an empty page.
export const numericId=v=>typeof v==='string'&&/^[1-9]\d{7,23}$/.test(v);
export function issue(code,message){return Object.assign(Error(message),{code});}
export const rateLimited=r=>{const e=r?.error??r??{};return [e.http_status,e.status,r?.status].some(v=>Number(v)===429)||/\b429\b|请求过于频繁|访问频繁|rate[ _-]?limit/i.test(String(e.code)+' '+String(e.message));};
const schema=()=>issue('WATCH_SCHEMA','评论值守无法确认平台数据格式，已暂停。');
const str=v=>typeof v==='string'||Number.isSafeInteger(v)?String(v):'';
const ms=v=>{const n=Number(v);return Number.isSafeInteger(n)&&n>0?(n<1e11?n*1000:n):0;};
function payload(r){
 if(r?.ok!==true)throw Object.assign(issue(r?.error?.code||'WATCH_API',r?.error?.message||'未取得平台回执。'),{causeCode:r?.error?.causeCode});
 let d=r.data;
 for(let i=0;i<4&&d&&typeof d==='object';i++){
  for(const k of ['status_code','err_no','error_code','StatusCode'])if(d[k]!=null&&Number(d[k])!==0)throw issue('WATCH_API','平台没有确认请求成功。');
  if(!d.data&&!d.Data)break;d=d.data??d.Data;
 }
 if(!d||typeof d!=='object')throw schema();return d;
}
export function watchPage(r,kind){
 const d=payload(r),web=r.source==='creator-web',works=kind==='works';
 const rows=works?(d.items??d.ItemList??d.VideoList??d.AwemeList??d.item_list??d.video_list??d.List??d.list):(d.items??d.CommentList??d.comment_list??d.comments??d.List??d.list);
 if(!Array.isArray(rows))throw schema();
 const items=rows.map(v=>{
  if(!v||typeof v!=='object'||Array.isArray(v))throw schema();
  // CLI 1.0.12 AwemeList wraps each work in ItemInfo.BaseInfo; web rows stay flat.
  const info=works?v.ItemInfo?.BaseInfo:undefined;
  const id=str(v.id??(works?(info?.Id??v.ItemId??v.ItemID??v.item_id??v.aweme_id):(v.CommentId??v.CommentID??v.comment_id??v.cid)));
  if(!numericId(id))throw schema();
  if(works)return {id,title:String(info?(info.ItemTitle||info.Desc||info.Caption||''):(v.title??v.Title??v.desc??'')).slice(0,300),created:ms(info?.CreateTime??v.createdAt??v.CreateTime??v.create_time??v.PublishTime)};
  const user=str(web?v.userId:(v.OpenId??v.open_id??v.User?.OpenId??v.user?.open_id??v.user_open_id)),created=ms(v.createdAt??v.CreateTime??v.create_time);
  const count=v.replyCount??v.ReplyCount??v.reply_count??v.reply_comment_total;
  return {id,user,created,text:typeof (v.text??v.Content??v.content??v.Text)==='string'?(v.text??v.Content??v.content??v.Text):'',count:Number.isSafeInteger(Number(count))&&count!=null?Number(count):null};
 });
 const more=d.hasMore??d.HasMore??d.has_more;let cursor=str(d.cursor??d.Cursor??d.NextCursor??d.next_cursor??d.MaxTime??d.max_time);
 if(![true,false,0,1].includes(more))throw schema();
 if(more&&!cursor&&works&&!web&&items.length&&items.every(v=>v.created))cursor=String(Math.min(...items.map(v=>v.created)));
 if(more&&(!/^\d+$/.test(cursor)||cursor==='0'))throw schema();
 return {items,more:!!more,cursor:more?cursor:'0',source:r.source};
}
export function watchReceipt(r,work,comment,text){
 const d=payload(r);
 if(r.source==='creator-web'&&d.skipped==='own-reply')return 'skipped';
 if(r.source==='creator-web'&&d.verified&&d.submitted&&numericId(d.id)&&d.videoId===work&&d.commentId===comment&&d.text===text)return 'sent';
 const id=str(d.CommentId??d.comment_id??d.cid),parent=str(d.ReplyToCommentId??d.reply_id),item=str(d.ItemId??d.item_id??d.aweme_id);
 if(r.source==='cli'&&numericId(id)&&id!==comment&&parent===comment&&item===work&&(d.Text??d.text??d.Content)===text)return 'sent';
 throw issue('WRITE_OUTCOME_UNKNOWN','未取得与原评论匹配的发送回执，不会重发。');
}
