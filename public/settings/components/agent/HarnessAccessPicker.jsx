import React,{forwardRef,useEffect,useImperativeHandle,useRef,useState} from 'react';
import {App,Button,Checkbox,Dropdown,Modal} from 'antd';
import {Check,ChevronDown,Eye,ShieldAlert,ShieldCheck} from 'lucide-react';

// Display names follow DSH's permission-presets client. Only entries from the host catalog are selectable.
const names={'workspace-write':'工作区内修改','read-only':'仅可查看','danger-full-access':'完全权限'};
const glyphs={'workspace-write':ShieldCheck,'read-only':Eye,'danger-full-access':ShieldAlert};
const risks={
  'workspace-write':'当前会话可以修改工作区中的文件；原生工具请求超出工作区的权限时，仍需你确认。',
  'danger-full-access':'当前会话的原生工具将不再受工作区沙箱限制，可直接修改工作区外的文件、执行系统命令。ds-live 工具原有的确认仍然保留。'
};
const permissionCommand=/^\/permission(?:\s+([\s\S]*))?$/i;
export const isPermissionCommand=text=>permissionCommand.test(text.trim());

export const HarnessAccessPicker=forwardRef(function HarnessAccessPicker({value,options,locked,onChange},ref){
  const {message}=App.useApp(),[open,setOpen]=useState(false),[confirm,setConfirm]=useState(''),[ack,setAck]=useState(false);
  const anchor=useRef(null),pending=useRef(false),dialogScope=()=>anchor.current?.closest('.harness-shell')||document.body;
  const currentLabel=names[value]||value||'读取权限中',Icon=glyphs[value]||ShieldCheck;
  const enabled=!locked&&options.length>0;
  useEffect(()=>{if(!enabled){setOpen(false);setConfirm('');setAck(false);}},[enabled]);
  async function apply(next,confirmed=false){
    if(!enabled||pending.current)return;
    pending.current=true;
    try{await onChange(next,confirmed);}finally{pending.current=false;}
  }
  function choose(next){
    setOpen(false);
    if(!enabled||pending.current||!options.includes(next)||next===value)return;
    const upgrade=next==='danger-full-access'||(next==='workspace-write'&&value==='read-only');
    if(upgrade){setAck(false);setConfirm(next);}else void apply(next);
  }
  useImperativeHandle(ref,()=>({
    command(text){
      const match=permissionCommand.exec(text.trim());if(!match)return false;
      if(!enabled){message.warning('当前无法切换访问模式。');return false;}
      const arg=match[1]?.trim();
      if(!arg){setOpen(true);return true;}
      const next=options.find(v=>v===arg||names[v]===arg);
      if(!next){message.warning('未知访问模式。请从权限菜单中选择。');setOpen(true);return false;}
      choose(next);return true;
    }
  }));
  return <>
    <Dropdown disabled={!enabled} open={open&&enabled} onOpenChange={setOpen} trigger={['click']}
      placement="topLeft" getPopupContainer={dialogScope}
      menu={{selectable:true,selectedKeys:value?[value]:[],items:options.map(id=>{
        const Glyph=glyphs[id]||ShieldCheck;
        return {key:id,icon:<Glyph size={15}/>,label:names[id]||id,extra:id===value?<Check size={14} aria-label="已选择"/>:undefined};
      }),onClick:({key})=>choose(key)}}>
      <Button ref={anchor} size="small" type="text" className="hc-access" disabled={!enabled}
        aria-haspopup="menu" aria-expanded={open&&enabled} aria-label={'访问模式，当前：'+currentLabel}
        title={'访问模式：'+currentLabel} icon={<Icon size={15}/>}>
        <span className="hc-access-label">{currentLabel}</span><ChevronDown size={12}/>
      </Button>
    </Dropdown>
    <Modal open={!!confirm} title={'确认启用'+(names[confirm]||'')+'？'} okText={'启用'+(names[confirm]||'')}
      okButtonProps={{danger:true,disabled:!ack||!enabled}} cancelText="取消" getContainer={dialogScope}
      onCancel={()=>{setConfirm('');setAck(false);}} onOk={()=>{
        if(!ack||!enabled||!confirm)return;
        const next=confirm;setConfirm('');setAck(false);void apply(next,true);
      }}>
      <p>{risks[confirm]}</p><Checkbox checked={ack} onChange={e=>setAck(e.target.checked)}>我已了解风险，并愿意继续</Checkbox>
    </Modal>
  </>;
});
