import React,{useEffect,useRef,useState} from 'react';
import {App,Alert,Button,Checkbox,Collapse,Form,Input,Modal,Progress,Select,Space,Switch,Table,Tag,Typography,Upload} from 'antd';
import {Download,ExternalLink,LogOut,QrCode,RefreshCw,Upload as UploadIcon,X} from 'lucide-react';
import {Panel} from './shared';
import {officialHeaders,officialRequest,uploadOfficial,officialLink,openOfficialLink} from '../services/official';

const GUIDE='https://lf-aihub.douyinpic.com/obj/developer/douyin-open-cli/douyin-open-cli-installation-guide.md';
const TERMS='https://lf3-cdn-tos.draftstatic.com/obj/ies-hotsoon-draft/microapp/86028a46-aa98-44d8-96eb-7b6add11cbe9.html';
const accountLabels={unknown:'未检查',local:'已保存登录态',verified:'账号有效',unverified:'账号待核验',expired:'登录已过期','signed-out':'未登录'};
const accept={video:'.mp4,.mov,.webm',image:'.jpg,.jpeg,.png,.webp',audio:'.m4a,.mp3,.wav',zip:'.zip',text:'.txt'};
const MiB=1024*1024,limits={video:300*MiB,image:300*MiB,audio:8*MiB,zip:20*MiB,text:MiB};
const mb=n=>(n/MiB).toFixed(1)+' MB';
const ignore=promise=>promise?.catch(()=>{});
export function OfficialCliResource({official,go}){
  const r=official.state?.resource,downloading=r?.phase==='downloading',ready=r?.phase==='ready';
  return <section className="resource-section" aria-labelledby="official-resource-title">
    <div className="resource-heading"><h3 id="official-resource-title">抖音官方组件</h3><Tag color={ready?'success':downloading?'processing':'default'}>{ready?'已安装 '+r.version:downloading?'下载中':'未就绪'}</Tag></div>
    <p className="resource-hint">作品、评论与 AI 分身使用；与直播监控独立。</p>
    {downloading&&<div className="resource-progress"><Progress percent={r.total?Math.min(99,Math.round(r.received/r.total*100)):undefined} status="active" showInfo={!!r.total}/><span>{mb(r.received)}{r.total?' / '+mb(r.total):' · 正在接收'}</span></div>}
    {r?.error&&<p className="resource-error" role="alert">{r.error}</p>}
    <div className="actions resource-actions">
      <Button icon={<Download/>} disabled={!!official.busy||r?.supported===false||downloading} onClick={()=>ignore(official.run('install'))}>{ready?'重新安装':'下载官方组件'}</Button>
      {downloading&&<Button onClick={()=>ignore(officialRequest('cancel',{}).then(official.refresh))}>取消下载</Button>}
      {ready&&<Button type="link" onClick={()=>go('official')}>打开抖音工具</Button>}
      <Button type="link" icon={<ExternalLink/>} onClick={()=>openOfficialLink(GUIDE)}>官方说明</Button>
    </div>
    {r?.supported===false&&<p className="resource-error">此平台暂未提供已核验组件，支持 Apple 芯片 Mac 与 Windows x64 / ARM64。</p>}
    <Collapse ghost size="small" items={[{key:'privacy',label:'组件与账号存储',children:<p className="resource-hint">从抖音官方 CDN 下载并校验。CLI 使用独立私有目录保存未加密票据，不读取浏览器登录。官方组件可能联网更新及采集设备信息；更新导致校验不一致时需重新安装本应用支持的版本。</p>}]}/>
  </section>;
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
    try{const r=await official.run('login/check');if(r?.success){stop();message.success('登录已完成。');}else if(r?.pending)poll.current=setTimeout(check,Math.max(2000,r.retryAt-Date.now()));else{stop();message.warning(r?.result?.error?.message||'尚未完成登录，请查看官方授权页面。');}}
    catch{stop();}
  }
  async function begin(){try{const r=await official.run('login/begin',{force:!!a?.openId});if(r?.success)message.success('已使用保存的登录态。');else if(r?.result)message.error(r.result.error?.message||'登录未完成。');}catch{}}
  return <section className="official-account">
    <div className="official-account-row"><div><strong>官方账号</strong><Tag color={a?.verified?'success':'default'}>{accountLabels[a?.phase]||'未检查'}</Tag>{a?.nickname&&<span>{a.nickname}</span>}</div>
      <Space wrap>
        <Button icon={<QrCode/>} disabled={!ready||!!official.busy||!!login} loading={official.busy==='login/begin'} onClick={begin}>{a?.phase==='signed-out'||a?.phase==='unknown'?'扫码登录':'重新授权'}</Button>
        <Button icon={<RefreshCw/>} disabled={!ready||!!official.busy||!!login} loading={official.busy==='account/check'} onClick={()=>ignore(official.run('account/check',{verify:true}).then(r=>{if(!r?.account?.verified)message.warning(r?.account?.error||'未取得有效账号资料。');}))}>检查账号</Button>
        {a?.openId&&<Button icon={<LogOut/>} disabled={!!official.busy} onClick={()=>modal.confirm({title:'退出官方账号？',content:'不影响直播间的浏览器登录。',okText:'退出',cancelText:'取消',onOk:()=>official.run('logout')})}>退出</Button>}
      </Space>
    </div>
    <p className="resource-hint">这里管理作品与分身，不是直播弹幕。浏览器登录不会自动带入。</p>
    {a?.needsAuthorization&&a?.openId&&<Alert type="warning" showIcon title="部分权限需要重新授权" description={a.missingScopes?.join('、')||'请扫码补充官方权限。'}/>}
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
    <Button icon={<UploadIcon/>}>选择{field.fileType==='text'?'文字文件':'文件'}</Button>
  </Upload>;
}
function Results({result}){
  if(!result)return null;
  const links=[],lists=[];
  function walk(v,key='',depth=0){if(depth>8||links.length>25)return;if(Array.isArray(v)){if(v.length&&v.every(x=>x&&typeof x==='object'))lists.push(v);v.slice(0,30).forEach(x=>walk(x,key,depth+1));}else if(v&&typeof v==='object')Object.entries(v).forEach(([k,x])=>walk(x,k,depth+1));else if(typeof v==='string'&&officialLink(v)&&!links.some(l=>l.url===v))links.push({key,url:v});}
  walk(result.data);if(result.error)walk(result.error);
  const list=lists[0],keys=list?[...new Set(list.slice(0,20).flatMap(x=>Object.keys(x).filter(k=>typeof x[k]!=='object')))].slice(0,7):[];
  return <section className="official-result" aria-live="polite"><div className="resource-heading"><h3>操作结果</h3><Tag color={result.ok?'success':'error'}>{result.ok?'官方接口已返回':'操作未完成'}</Tag></div>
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
  const commands=official.catalog?.commands||[],selected=commands.find(c=>c.id===id),groups=[...new Set(commands.map(c=>c.group))],ready=official.state?.resource?.phase==='ready';
  useEffect(()=>{
    const defaults=Object.fromEntries((selected?.fields||[]).filter(f=>f.default!==undefined).map(f=>[f.name,f.default]));setFields(defaults);setRawMode(false);setRaw('{}');setConfirmation(null);setResult(null);
  },[selected?.id]);
  useEffect(()=>{if(active&&ready&&official.state?.account?.phase==='unknown')ignore(official.run('account/check'));},[active,ready]);
  const change=(name,value)=>{setFields(v=>({...v,[name]:value}));setConfirmation(null);};
  async function execute(){
    try{const r=await official.run('prepare',rawMode?{command:id,raw}:{command:id,fields});if(r?.confirmation)setConfirmation(r.confirmation);else if(r)setResult(r);}catch{}
  }
  async function confirm(){const c=confirmation;setConfirmation(null);try{const r=await official.run('confirm',{id:c.id});if(r)setResult(r);}catch{}}
  return <Panel title="抖音工具" action={<Tag>官方 CLI {official.catalog?.version||'1.0.8'}</Tag>}>
    {!ready&&<Alert type="info" showIcon title="先安装抖音官方组件" action={<Button size="small" onClick={()=>go('resources')}>资源中心</Button>}/>}
    <Account official={official}/>
    <div className="official-selectors"><div><label htmlFor="official-group">功能分类</label><Select id="official-group" value={group} options={groups.map(value=>({value,label:value}))} onChange={g=>{setGroup(g);setId(commands.find(c=>c.group===g).id);}}/></div><div><label htmlFor="official-command">操作</label><Select id="official-command" value={id} options={commands.filter(c=>c.group===group).map(c=>({value:c.id,label:c.label}))} onChange={setId}/></div></div>
    {selected&&<>
      {group==='AI 分身'&&<p className="resource-hint">管理抖音端的分身，不会修改直播舞台的大肥鱼人设或温柔声线。</p>}
      {id==='history live'&&<p className="resource-hint">这是直播观看历史，不是实时弹幕。</p>}
      <Form layout="vertical" className="official-form" disabled={!ready||!!official.busy} requiredMark={false}>
        {selected.raw&&<Checkbox checked={rawMode} onChange={e=>{setRawMode(e.target.checked);setConfirmation(null);}}>使用完整 JSON 参数</Checkbox>}
        {rawMode?<Form.Item className="official-wide-field" label="请求 JSON"><Input.TextArea aria-label="请求 JSON" value={raw} onChange={e=>{setRaw(e.target.value);setConfirmation(null);}} rows={8}/></Form.Item>:
          selected.fields.map(f=><Form.Item key={f.name} className={f.multiline||f.type==='json'||f.type==='file'?'official-wide-field':undefined} label={f.label+(f.required?' *':'')}>
            {f.type==='file'?<FileField key={id+f.name} field={f} value={fields[f.name]} onChange={v=>change(f.name,v)} onUploading={setUploading}/>:
            f.name==='agreed'?<Checkbox checked={fields[f.name]===true} onChange={e=>change(f.name,e.target.checked)}>已阅读并同意创建分身时返回的法律协议</Checkbox>:
            f.type==='boolean'?<Switch aria-label={f.label} checked={fields[f.name]===true} onChange={v=>change(f.name,v)}/>:
            f.options?<Select aria-label={f.label} value={fields[f.name]} allowClear={!f.required} options={f.options.map(value=>({value,label:({comment:'作品评论',format:'AI 聊天',im_doppe_single_chat:'抖音私聊'})[value]||value}))} onChange={v=>change(f.name,v)}/>:
            f.multiline||f.type==='json'?<Input.TextArea aria-label={f.label} value={fields[f.name]||''} onChange={e=>change(f.name,e.target.value)} rows={f.type==='json'?3:2} maxLength={65536}/>:
            <Input aria-label={f.label} value={fields[f.name]??''} inputMode={f.type==='integer'?'numeric':'text'} onChange={e=>change(f.name,e.target.value)} maxLength={65536}/>}
          </Form.Item>)}
      </Form>
      {rawMode&&<Collapse ghost size="small" items={[{key:'schema',label:'官方公开请求字段',children:<pre className="official-json">{selected.schema||'请按官方命令文档填写完整请求对象。'}</pre>}]}/>}
      <div className="actions"><Button type="primary" disabled={!ready||!!official.busy||uploading||!!official.state?.login} loading={['prepare','confirm'].includes(official.busy)} onClick={execute}>{selected.write?'预览并确认':'查询'}</Button>
        {official.busy&&<Button icon={<X/>} onClick={()=>ignore(officialRequest('cancel',{}).then(official.refresh))}>取消操作</Button>}
        <span className="resource-hint">{selected.write?'不会自动重试写入':'查询不会发表内容'}</span>
      </div>
    </>}
    <Results result={result}/>
    <Modal title={'确认'+(confirmation?.label||'操作')} open={!!confirmation} onCancel={()=>setConfirmation(null)} onOk={confirm} okText="确认执行一次" cancelText="返回修改" width={640}>
      <p>账号：{confirmation?.account}</p><pre className="official-json">{JSON.stringify(confirmation?.preview,null,2)}</pre>
      <Alert type="warning" showIcon title="这会调用真实账号" description="核对目标、内容与文件。遇到超时或未知结果，请先检查平台，不要重复提交。"/>
    </Modal>
  </Panel>;
}
