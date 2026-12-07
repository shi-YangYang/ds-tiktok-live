import React,{useEffect,useRef,useState} from 'react';
import {App,Alert,Button,Checkbox,Collapse,Input,Modal,Progress,Select,Space,Switch,Table,Tag,Typography,Upload} from 'antd';
import {Download,ExternalLink,LogOut,QrCode,RefreshCw,Upload as UploadIcon,X} from 'lucide-react';
import {Panel,Field,HelpLabel,SettingsForm} from '../shared/shared';
import {CommentWatch} from './CommentWatch';
import {OfficialSchema} from './OfficialSchema';
import {ResourceSection} from '../shared/ResourceSection';
import {officialHeaders,officialRequest,uploadOfficial,officialLink,openOfficialLink} from '../../services/official';

const TERMS='https://lf3-cdn-tos.draftstatic.com/obj/ies-hotsoon-draft/microapp/86028a46-aa98-44d8-96eb-7b6add11cbe9.html';
const accountLabels={unknown:'未检查',local:'已保存登录态',verified:'账号有效',unverified:'账号待核验',expired:'登录已过期','signed-out':'未登录'};
const accept={video:'.mp4,.mov,.webm',image:'.jpg,.jpeg,.png,.webp',audio:'.m4a,.mp3,.wav',zip:'.zip',text:'.txt'};
const MiB=1024*1024,limits={video:300*MiB,image:300*MiB,audio:8*MiB,zip:20*MiB,text:MiB};
const mb=n=>(n/MiB).toFixed(1)+' MB';
const ignore=promise=>promise?.catch(()=>{});
export function OfficialCliResource({official}){
  const r=official.state?.resource,downloading=r?.phase==='downloading',ready=r?.phase==='ready';
  return <ResourceSection id="official-resource-title" title="抖音cli"
    status={<Tag className="resource-status" color={ready?'success':downloading?'processing':'default'}>{ready?'已安装 '+r.version:downloading?'下载中':'未安装'}</Tag>}
    actions={<>
      <Button icon={<Download/>} disabled={!!official.busy||r?.supported===false||downloading} onClick={()=>ignore(official.run('install'))}>{ready?'安装最新版':'下载最新版'}</Button>
      {downloading&&<Button onClick={()=>ignore(officialRequest('cancel',{}).then(official.refresh))}>取消下载</Button>}
    </>}>
    {downloading&&<div className="resource-progress"><Progress percent={r.total?Math.min(99,Math.round(r.received/r.total*100)):undefined} status="active" showInfo={!!r.total}/><span>{mb(r.received)}{r.total?' / '+mb(r.total):' · 正在接收'}</span></div>}
    {r?.error&&<p className="resource-error" role="alert">{r.error}</p>}
    {r?.supported===false&&<p className="resource-error">此平台暂未提供已核验组件，支持 Apple 芯片 Mac 与 Windows x64 / ARM64。</p>}
  </ResourceSection>;
}

function Account({official}){
  const {modal,message}=App.useApp(),[qr,setQr]=useState(''),[checking,setChecking]=useState(false),[remaining,setRemaining]=useState(0);
  const state=official.state,a=state?.account,ready=state?.resource?.phase==='ready',login=state?.login;
  const objectURL=useRef(''),poll=useRef(null),stop=()=>{clearTimeout(poll.current);poll.current=null;setChecking(false);};
  useEffect(()=>()=>{clearTimeout(poll.current);if(objectURL.current)URL.revokeObjectURL(objectURL.current);},[]);
  useEffect(()=>{
    if(!login){stop();setQr('');if(objectURL.current)URL.revokeObjectURL(objectURL.current);objectURL.current='';return;}
    let alive=true;
    fetch('/api/official-cli/qr',{headers:officialHeaders,cache:'no-store'}).then(async r=>{if(!r.ok)throw Error('二维码已失效。');return r.blob();}).then(blob=>{if(!alive)return;if(objectURL.current)URL.revokeObjectURL(objectURL.current);objectURL.current=URL.createObjectURL(blob);setQr(objectURL.current);}).catch(()=>{});
    const tick=()=>{const left=Math.max(0,Math.ceil((login.expiresAt-Date.now())/1000));setRemaining(left);if(!left){stop();ignore(official.refresh());}};tick();const t=setInterval(tick,1000);
    return ()=>{alive=false;clearInterval(t);};
  },[login?.expiresAt]);
  async function check(){
    setChecking(true);
    try{const r=await official.run('login/check');if(r?.success){stop();message.success('CLI 授权已完成。');}else if(r?.pending)poll.current=setTimeout(check,Math.max(2000,r.retryAt-Date.now()));else{stop();message.warning(r?.result?.error?.message||'尚未完成登录，请查看官方授权页面。');}}
    catch{stop();}
  }
  async function begin(){try{const r=await official.run('login/begin',{force:!!a?.openId});if(r?.success)message.success('已使用保存的 CLI 授权。');else if(r?.result)message.error(r.result.error?.message||'登录未完成。');}catch{}}
  return <section className="official-account">
    <div className="official-account-row"><div><strong>CLI 授权</strong><Tag color={a?.verified?'success':'default'}>{accountLabels[a?.phase]||'未检查'}</Tag>{a?.nickname&&<span>{a.nickname}</span>}</div>
      <Space wrap>
        <Button icon={<QrCode/>} disabled={!ready||!!official.busy||!!login} loading={official.busy==='login/begin'} onClick={begin}>{a?.phase==='signed-out'||a?.phase==='unknown'?'扫码授权':'重新授权'}</Button>
        <Button icon={<RefreshCw/>} disabled={!ready||!!official.busy||!!login} loading={official.busy==='account/check'} onClick={()=>ignore(official.run('account/check',{verify:true}).then(r=>{if(!r?.account?.verified)message.warning(r?.account?.error||'未取得有效账号资料。');}))}>检查账号</Button>
        {a?.openId&&<Button icon={<LogOut/>} disabled={!!official.busy} onClick={()=>modal.confirm({title:'退出 CLI 账号？',content:'不影响直播间的浏览器登录。',okText:'退出 CLI 账号',cancelText:'取消',onOk:()=>official.run('logout')})}>退出 CLI 账号</Button>}
      </Space>
    </div>
    {login&&<div className="official-login">
      {qr&&<img src={qr} alt="抖音官方登录二维码" width="190" height="190"/>}
      <div><h3>用抖音扫一扫</h3><p>请阅读 <Button type="link" onClick={()=>openOfficialLink(TERMS)}>CLI 使用说明</Button> 后扫码授权。</p><p>{remaining>0?`${remaining} 秒后过期`:'二维码已过期'}</p>
        <Space wrap><Button type="primary" loading={checking} disabled={!remaining||!!official.busy} onClick={check}>已扫码，检查登录</Button><Button onClick={()=>{stop();ignore(officialRequest('login/cancel',{}).then(official.refresh));}}>取消</Button></Space>
      </div>
    </div>}
  </section>;
}

function FileField({field,value,onChange,onUploading}){
  const {message}=App.useApp(),[list,setList]=useState([]);
  const held=useRef(value),request=useRef(null),alive=useRef(true);
  useEffect(()=>{held.current=value;},[value]);
  useEffect(()=>()=>{alive.current=false;request.current?.abort();onUploading(false);if(held.current)ignore(officialRequest('files/remove',{id:held.current}));},[]);
  return <Upload maxCount={1} fileList={list} accept={accept[field.fileType]}
    beforeUpload={file=>{if(!file.size||file.size>limits[field.fileType]){message.warning('请选择 '+mb(limits[field.fileType])+' 以内的非空文件。');return Upload.LIST_IGNORE;}return true;}}
    customRequest={options=>{onUploading(true);request.current=uploadOfficial(options.file,field.fileType,{...options,onSuccess:r=>{if(!alive.current){ignore(officialRequest('files/remove',{id:r.id}));return;}onUploading(false);if(held.current)ignore(officialRequest('files/remove',{id:held.current}));held.current=r.id;onChange(r.id);options.onSuccess(r);},onError:e=>{if(!alive.current)return;onUploading(false);message.error(e.message);options.onError(e);}});return request.current;}}
    onChange={({fileList})=>setList(fileList)} onRemove={()=>{request.current?.abort();onUploading(false);if(held.current)ignore(officialRequest('files/remove',{id:held.current}));held.current=undefined;onChange(undefined);}}>
    <Button id={'official-param-'+field.name} icon={<UploadIcon/>}>选择{field.fileType==='text'?'文字文件':'文件'}</Button>
  </Upload>;
}
function CreatorAccount({official}){
  const {modal,message}=App.useApp();
  const s=official.state?.creator, account=s?.account;
  function openManual(){
    if(s?.uploadOpen&&s?.browserMode==='headless'){
      modal.confirm({title:'结束后台编辑页并打开窗口？',content:'切换到可见窗口需要重启会话，未保存的上传编辑页会关闭。原文件和登录资料保留，不会自动发布或重新上传。若后台监控正在使用浏览器，请先断开。',okText:'结束并打开',cancelText:'保留后台编辑页',onOk:async()=>{
        const closed=await official.run('creator/close');
        if(closed?.phase==='closed')await official.run('creator/login');
      }});
    }else ignore(official.run('creator/login'));
  }
  const labels={closed:'未连接',login:'等待扫码',login_required:'未登录',verified:'账号已核验',verification_required:'需要安全验证',error:'待检查'};
  return <section className="official-account">
    <div className="official-account-row"><div className="official-account-label"><strong><HelpLabel help="上传、作品和评论默认在后台执行。需要扫码或安全验证时会自动打开窗口；完成后点击「检查登录／验证」。">抖音网页会话</HelpLabel></strong>
      {s?.phase!=='verified'&&<Tag>{labels[s?.phase]||'未连接'}</Tag>}</div>
      <Space wrap><Button onClick={openManual} disabled={!!official.busy}>打开登录／验证窗口</Button>
      <Button onClick={()=>ignore(official.run('creator/check').then(r=>{if(r?.phase==='verified')message.success('网页登录与验证已完成。');}))} loading={official.busy==='creator/check'} disabled={!!official.busy}>检查登录／验证</Button>
      <Button onClick={()=>ignore(official.run('creator/close'))} disabled={!!official.busy||s?.phase==='closed'}>结束网页会话</Button></Space>
    </div>
    {s?.phase==='verified'&&<div className="official-web-identity"><Tag color="success">账号已核验</Tag>{account?.nickname}</div>}
    {s?.uploadOpen&&<Alert type="warning" title="上传编辑页已保留，请先核对发布结果；不要重复上传。结束会话会关闭未保存的编辑页。"/>}
    {s?.detail&&<p role="status">{s.detail}</p>}
  </section>;
}
function Results({result}){
  if(!result)return null;
  const links=[],lists=[];
  function walk(v,key='',depth=0){if(depth>8||links.length>25)return;if(Array.isArray(v)){if(v.length&&v.every(x=>x&&typeof x==='object'))lists.push(v);v.slice(0,30).forEach(x=>walk(x,key,depth+1));}else if(v&&typeof v==='object')Object.entries(v).forEach(([k,x])=>walk(x,k,depth+1));else if(typeof v==='string'&&officialLink(v)&&!links.some(l=>l.url===v))links.push({key,url:v});}
  walk(result.data);if(result.error)walk(result.error);
  const list=lists[0],keys=list?[...new Set(list.slice(0,20).flatMap(x=>Object.keys(x).filter(k=>typeof x[k]!=='object')))].slice(0,7):[];
  return <section className="official-result" aria-live="polite"><div className="resource-heading"><h3>操作结果</h3><Tag color={result.ok?'success':'error'}>{result.ok?'已取得回执':'操作未完成'}</Tag></div>
    {result.source&&<p className="resource-hint">本次通道：{result.source==='creator-web'?'创作者网页（CLI 明确失败后启用）':'官方 CLI'}</p>}
    {result.fallbackBlocked&&<Alert type="warning" title={result.fallbackBlocked}/>}
    {result.data?.uploaded&&result.data?.published===false&&<Alert type="info" title="已上传，未发布" description={result.data.note}/>}
    {result.data?.published&&result.data?.visibility==='public'&&<Alert type="success" title="已提交公开发布" description={result.data.note}/>}
    {!result.ok&&<Alert type="error" showIcon title={result.error?.message||result.message||'官方接口未确认成功，请查看返回详情。'}/>}
    {result.command?.includes('publish start')&&result.ok&&<p className="resource-hint">已受理不代表部署完成，请使用「部署进度」查询。</p>}
    {['comment create','comment reply','avatar comment create','video publish'].includes(result.command)&&result.ok&&<p className="resource-hint">提交成功不代表已通过审核或公开可见。</p>}
    {links.map(({key,url})=><div className="official-output-link" key={url}><Button type="link" icon={<ExternalLink/>} onClick={()=>openOfficialLink(url)}>{/audio/i.test(key)?'试听音频':/template/i.test(key)?'下载代码模板':/artifact/i.test(key)?'下载代码包':/agreement|url/i.test(key)?key:'查看官方链接'}</Button><Typography.Text copyable={{text:url,tooltips:['复制链接','已复制']}}/>{/audio_url/i.test(key)&&<audio src={url} controls preload="none" crossOrigin="anonymous"/>}</div>)}
    {!!keys.length&&<Table size="small" pagination={{pageSize:10,showSizeChanger:false}} scroll={{x:'max-content'}} dataSource={list.slice(0,100).map((row,i)=>({...row,__key:i}))} rowKey="__key" columns={keys.map(k=>({title:k,dataIndex:k,render:v=><span className="official-cell">{String(v??'')}</span>}))}/>}
    <Collapse size="small" ghost defaultActiveKey={!list?['json']:[]} items={[{key:'json',label:'完整返回结果',children:<><Typography.Text copyable={{text:JSON.stringify(result,null,2)}}>复制结果</Typography.Text><pre className="official-json">{JSON.stringify(result,null,2)}</pre></>}]}/>
  </section>;
}
export function OfficialCli({official,go,active}){
  const {message}=App.useApp(),[group,setGroup]=useState('作品'),[id,setId]=useState('video list'),[fields,setFields]=useState({}),[rawMode,setRawMode]=useState(false),[raw,setRaw]=useState('{}'),[confirmation,setConfirmation]=useState(null),[result,setResult]=useState(null),[uploading,setUploading]=useState(false);
  const submitLock=useRef(false);
  const commands=official.catalog?.commands||[],selected=commands.find(c=>c.id===id),groups=[...new Set(commands.map(c=>c.group))],ready=official.state?.resource?.phase==='ready';
  useEffect(()=>{
    const defaults=Object.fromEntries((selected?.fields||[]).filter(f=>f.default!==undefined).map(f=>[f.name,f.default]));setFields(defaults);setRawMode(false);setRaw('{}');setConfirmation(null);setResult(null);
  },[selected?.id]);
  useEffect(()=>{if(active&&ready&&official.state?.account?.phase==='unknown')ignore(official.run('account/check'));},[active,ready]);
  const change=(name,value)=>{setFields(v=>({...v,[name]:value}));setConfirmation(null);};
  async function execute(){
    if(submitLock.current)return;submitLock.current=true;
    try{
      let r=await official.run('prepare',rawMode?{command:id,raw}:{command:id,fields});
      if(id==='video upload'&&r?.confirmation)r=await official.run('confirm',{id:r.confirmation.id});
      if(r?.confirmation)setConfirmation(r.confirmation);else if(r)setResult(r);
    }catch{}finally{submitLock.current=false;}
  }
  async function confirm(){const c=confirmation;setConfirmation(null);try{const r=await official.run('confirm',{id:c.id});if(r)setResult(r);}catch{}}
  const alternative=f=>(['comment create','comment reply'].includes(id)&&['text','text-file'].includes(f.name))||(id==='video publish'&&['file','video-id'].includes(f.name));
  const shown=(selected?.fields||[]).filter(f=>!(selected.raw&&f.name==='extra'));
  const main=f=>f.required||alternative(f)||['count','page-size','title','audio-format'].includes(f.name)||(selected.write&&f.default!==undefined);
  const common=shown.filter(main),optional=shown.filter(f=>!main(f));
  const renderField=f=><Field key={f.name} id={'official-param-'+f.name} label={<>{(f.required||alternative(f))&&<span className="official-required" aria-label={alternative(f)?'二选一必填':'必填'}>* </span>}{f.label}{alternative(f)?'（二选一）':''}</>}>
            {f.type==='file'?<FileField key={id+f.name} field={f} value={fields[f.name]} onChange={v=>change(f.name,v)} onUploading={setUploading}/>:
            f.name==='agreed'?<Checkbox id={'official-param-'+f.name} checked={fields[f.name]===true} onChange={e=>change(f.name,e.target.checked)}>已阅读并同意创建分身时返回的法律协议</Checkbox>:
            f.type==='boolean'?<Switch id={'official-param-'+f.name} aria-label={f.label} checked={fields[f.name]===true} onChange={v=>change(f.name,v)}/>:
            f.options?<Select id={'official-param-'+f.name} aria-label={f.label} value={fields[f.name]} allowClear={!f.required} options={f.options.map(value=>({value,label:({comment:'作品评论',format:'AI 聊天',im_doppe_single_chat:'抖音私聊'})[value]||value}))} onChange={v=>change(f.name,v)}/>:
            f.multiline||f.type==='json'?<Input.TextArea id={'official-param-'+f.name} aria-label={f.label} value={fields[f.name]||''} onChange={e=>change(f.name,e.target.value)} rows={f.type==='json'?3:2} maxLength={65536}/>:
            <Input id={'official-param-'+f.name} aria-label={f.label} value={fields[f.name]??''} inputMode={f.type==='integer'?'numeric':'text'} onChange={e=>change(f.name,e.target.value)} maxLength={65536}/>}
          </Field>;
  return <Panel title="自动化设置" action={<Tag>{ready?'官方 CLI '+official.state.resource.version:official.state?'CLI 未就绪':'检查组件中'}</Tag>}>
    {!ready&&<Alert type="info" showIcon title="先安装抖音cli组件" action={<Button size="small" onClick={()=>go('resources')}>资源中心</Button>}/>}
    <Account official={official}/>
    <CreatorAccount official={official}/>
    <CommentWatch official={official} active={active}/>
    <SettingsForm component="div" className="official-selectors">
      <Field label="功能分类" id="official-group"><Select id="official-group" value={group} options={groups.map(value=>({value,label:value}))}
        onChange={g=>{setGroup(g);setId(commands.find(c=>c.group===g).id);}}/></Field>
      <Field label="操作" id="official-command"><Select id="official-command" value={id} options={commands.filter(c=>c.group===group).map(c=>({value:c.id,label:c.label}))} onChange={setId}/></Field>
    </SettingsForm>
    {selected&&<>
      {group==='AI 分身'&&<p className="resource-hint">管理抖音端的分身，不会修改直播舞台的大肥鱼人设或温柔声线。</p>}
      {id==='history live'&&<p className="resource-hint">这是直播观看历史，不是实时弹幕。</p>}
      {id==='video upload'&&<p className="resource-hint">点击「上传并公开发布」后直接执行，不再弹出确认；标题不填则使用视频文件名。</p>}
      <SettingsForm className="official-form" disabled={!ready||!!official.busy} requiredMark={false}>
        {selected.raw&&<Field label="参数方式"><Checkbox checked={rawMode} onChange={e=>{setRawMode(e.target.checked);setConfirmation(null);}}>使用完整 JSON 参数</Checkbox></Field>}
        {rawMode?<Field label="请求 JSON" id="official-raw"><Input.TextArea id="official-raw" aria-label="请求 JSON" value={raw} onChange={e=>{setRaw(e.target.value);setConfirmation(null);}} rows={8}/></Field>:
          <>{common.map(renderField)}{optional.length>0&&<details key={id} className="official-optional"><summary>更多可选参数</summary>{optional.map(renderField)}</details>}</>}
      </SettingsForm>
      {rawMode&&<Collapse ghost size="small" items={[{key:'schema',label:'官方公开请求字段',children:<OfficialSchema text={selected.schema}/>}]}/>}
      <SettingsForm component="div"><Field label={<HelpLabel help={selected.write?'不会自动重试写入':'查询不会发表内容'}>执行操作</HelpLabel>}><div className="actions"><Button type="primary" disabled={!ready||!!official.busy||uploading||!!official.state?.login} loading={['prepare','confirm'].includes(official.busy)} onClick={execute}>{id==='video upload'?'上传并公开发布':selected.write?'预览并确认':'查询'}</Button>
        {official.busy&&<Button icon={<X/>} onClick={()=>ignore(officialRequest('cancel',{}).then(official.refresh))}>取消操作</Button>}
      </div></Field></SettingsForm>
    </>}
    <Results result={result}/>
    <Modal title={'确认'+(confirmation?.label||'操作')} open={!!confirmation} onCancel={()=>setConfirmation(null)} onOk={confirm} okText="确认执行一次" cancelText="返回修改" width={640}>
      <p>账号：{confirmation?.account}</p><pre className="official-json">{JSON.stringify(confirmation?.preview,null,2)}</pre>
      <Alert type="warning" showIcon title="这会调用真实账号" description="核对目标、内容与文件。遇到超时或未知结果，请先检查平台，不要重复提交。"/>
    </Modal>
  </Panel>;
}
