import React,{useState} from 'react';
import {TrajectoryCell} from '../../vendor/harness/trajectory/TrajectoryCell';
import {TrajectoryGroupHeader} from '../../vendor/harness/trajectory/TrajectoryGroupHeader';
import layout from '../../vendor/harness/trajectory/TrajectoryTurn.module.css';
import './harness-trace.css';

const words={'kind.system':'系统','kind.message':'模型','kind.tool':'工具','kind.sub':'子代理'};
const t=(key,p)=>key==='unit.milliseconds'?p.value+' ms':words[key]||'';
const kinds={'turn/start':'开始轮次','turn/end':'结束轮次','step/start':'开始步骤','step/end':'结束步骤','assistant/message':'模型回复','assistant/attempt':'模型尝试','tool/call':'调用','tool/result':'工具结果','subagent.started':'创建子代理','subagent.finished':'子代理结束'};
const states={ok:'成功',completed:'完成',aborted:'中断',error:'失败','max-tokens':'达到输出上限',refusal:'未执行',unknown:'未知'};
const actor=id=>id?'子代理 '+id:'主代理';
const clock=at=>Number.isFinite(at)?new Date(at).toLocaleTimeString('zh-CN',{hour12:false}):'—';
const span=ms=>Number.isFinite(ms)?ms.toLocaleString('zh-CN')+' ms':'—';
const num=n=>Number.isSafeInteger(n)?n.toLocaleString('zh-CN'):'—';
function eventText(e){return e.label||[kinds[e.kind]||e.kind,e.name,e.state&&states[e.state]].filter(Boolean).join(' · ');}
function category(e){
  if(e.kind?.startsWith('subagent.'))return 'subtool';
  if(e.kind?.startsWith('tool/')||e.label?.startsWith('调用 '))return 'tool';
  if(e.kind?.startsWith('assistant/')||e.label?.startsWith('模型请求'))return 'message';
  return 'system';
}
function inspector(e,i){
  const title=eventText(e),who=e.agent!=null?actor(e.agent):'本机';
  const fields=[['来源',who],['时间',clock(e.at)],['事件',e.kind||'本机记录'],
    ['SDK 轮次',e.turn],['步骤',e.step],['事件序号',e.seq],['调用编号',e.call],['工具',e.name],
    ['耗时',e.ms!=null?span(e.ms):null],['输入 tokens',e.tokens?.input],['输出 tokens',e.tokens?.output]];
  return <details className="ht-record" key={e.kind+':'+e.agent+':'+(e.seq??e.at)+':'+i}>
    <summary aria-label={who+'，'+title+'，查看详情'}><TrajectoryCell index={i+1} kind={category(e)} t={t}
      text={e.agent?who+' · '+title:title} timeSeconds={e.ms==null?null:e.ms/1000} title={title}/></summary>
    <dl>{fields.filter(([,v])=>v!=null).map(([k,v])=><React.Fragment key={k}><dt>{k}</dt><dd>{v}</dd></React.Fragment>)}</dl>
  </details>;
}
function roundsFor(messages,events){
  const rows=messages.filter(m=>m.role==='assistant');
  const rounds=rows.map((m,i)=>({id:m.id,n:i+1,at:m.at,data:m.trace,state:m.status,host:[]}));
  const early={n:0,id:'host',host:[]};let ix=-1;
  for(const e of events){
    while(ix+1<rounds.length&&rounds[ix+1].at<=e.at)ix++;
    (rounds[ix]||early).host.push(e);
  }
  return early.host.length?[early,...rounds]:rounds;
}
function AgentTree({items,events,parent=0,ended=true}){
  return <ul className="ht-tree">{items.filter(a=>a.parent===parent).map(a=>{
    const records=events.filter(e=>e.agent===a.id&&e.kind.startsWith('subagent.')===false);
    return <li key={a.id}><details><summary>{actor(a.id)} <small>{states[a.state]||(ended?'未收到结束通知':'未结束')}</small></summary>
      <p>上级：{actor(a.parent)} · 创建 {clock(a.startedAt)} · 结束 {clock(a.endedAt)}
        {a.endedAt!=null&&a.startedAt!=null?' · '+span(Math.max(0,a.endedAt-a.startedAt)):''}</p>
      {records.length?records.map(inspector):<p>没有保留该子代理的步骤记录。</p>}
    </details><AgentTree items={items} events={events} parent={a.id} ended={ended}/></li>;
  })}</ul>;
}
function Usage({data}){
  const u=data?.usage;
  if(!u)return <p className="ht-muted">这一轮没有用量记录。</p>;
  const partial=u.reported>0&&u.reported<u.requests,cache=u.cache;
  const hitRate=cache?.input>0?(cache.hit/cache.input).toLocaleString('zh-CN',{style:'percent',maximumFractionDigits:1}):'—';
  return <div className="ht-usage"><div>{u.requests} 次模型请求 · {u.reported} 次返回用量{partial?'（仅统计已报告部分）':''}</div>
    <dl>{[['输入',u.input],['输出',u.output],['合计',u.total]].map(([k,v])=><div key={k}><dt>{k} tokens</dt><dd>{u.reported?num(v):'—'}</dd></div>)}
      <div><dt>缓存命中 tokens</dt><dd>{num(cache?.hit)}</dd></div><div><dt>缓存命中率</dt><dd>{hitRate}</dd></div></dl>
    {cache&&<small>缓存统计覆盖 {cache.reported} / {u.requests} 次请求，共 {num(cache.input)} 个输入 tokens。</small>}
    {!u.reported&&<small>服务未返回可核实的 token 数。</small>}</div>;
}
export function HarnessTrace({events=[],messages=[]}){
  const [tab,setTab]=useState('events'),[query,setQuery]=useState('');const search=query.trim().toLocaleLowerCase();
  const rounds=roundsFor(messages,events),has=rounds.length>0;
  return <section className="ds-live-trajectory" aria-label="执行轨迹">
    <div className="ht-controls" role="group" aria-label="轨迹视图">{[['events','事件'],['agents','子代理'],['usage','用量']].map(([id,name])=>
      <button type="button" key={id} aria-pressed={tab===id} onClick={()=>setTab(id)}>{name}</button>)}</div>
    {tab==='events'&&has&&<input type="search" value={query} aria-label="筛选轨迹" placeholder="筛选事件、工具或子代理…" onChange={e=>setQuery(e.target.value)}/>}
    {tab==='usage'&&has&&<p className="ht-muted">按对话轮次统计本次运行的模型请求，包含子代理；缺失的用量不按零计算。</p>}
    {!has?<p>发送消息后，这里会显示执行记录。</p>:rounds.filter(r=>tab==='events'||r.n>0).map(r=>{
      const sdk=r.data?.events||[],all=[...r.host,...sdk].sort((a,b)=>a.at-b.at);
      const filtered=all.filter(e=>!search||[eventText(e),e.kind,e.agent!=null?actor(e.agent):'本机'].join(' ').toLocaleLowerCase().includes(search));
      const children=r.data?.agents||[];
      return <section className={layout.body} data-turn={r.n} key={r.id}>
        <TrajectoryGroupHeader title={r.n?'第 '+r.n+' 轮':'执行记录'} description={clock(r.at??all[0]?.at)}/>
        {tab==='events'&&<>{r.data?.dropped>0&&<p className="ht-muted">已省略较早的 {r.data.dropped} 条 SDK 事件。</p>}
          {filtered.length?filtered.map(inspector):<p className="ht-muted">{search?'没有匹配的记录。':'暂无事件。'}</p>}</>}
        {tab==='agents'&&(children.length?<AgentTree items={children} events={sdk} ended={r.state!=='running'}/>:<p className="ht-muted">{r.data?'未观察到子代理。':'这一轮没有子代理记录。'}</p>)}
        {tab==='usage'&&<Usage data={r.data}/>}
      </section>;
    })}
  </section>;
}
