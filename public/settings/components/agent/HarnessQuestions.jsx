import React,{useState} from 'react';
import {Alert,Button,Checkbox,Input,Radio} from 'antd';

const unset={selected:[],custom:'',skipped:false};

export function HarnessQuestions({request,busy,submit,cancel}){
  const [entries,setEntries]=useState(new Map());
  const questions=Array.isArray(request.questions)?request.questions:[];
  const answers=()=>questions.map(q=>{
    const v=entries.get(q.id)||unset;
    return {id:q.id,selected:v.selected,...(v.custom.trim()?{custom:v.custom.trim()}:{})};
  });
  const change=(id,patch)=>setEntries(values=>new Map(values).set(id,{...(values.get(id)||unset),skipped:false,...patch}));
  const complete=questions.length&&questions.every(q=>{const a=entries.get(q.id);return a&&(a.skipped||a.selected.length||a.custom.trim());});
  const approval=questions.length===1&&questions[0].intent?.kind==='approval'?questions[0]:null;
  if(approval){
    const intent=approval.intent,offered=label=>approval.options?.some(o=>o.label===label);
    const choose=label=>submit([{id:approval.id,selected:[label]}]);
    return <Alert className="hc-confirm" type="warning" showIcon title={approval.question}
      description={<><pre className="hc-approval-detail">{approval.detail}</pre><div className="hc-btnrow">
        <Button size="small" disabled={busy} onClick={()=>offered(intent.reject)?choose(intent.reject):cancel()}>拒绝</Button>
        <Button size="small" type="primary" disabled={busy||!offered(intent.approve)||!approval.detail} onClick={()=>choose(intent.approve)}>允许本次</Button>
      </div></>}/>;
  }
  return <Alert className="hc-confirm" type="info" showIcon title="Agent 提问" description={<>
    {questions.map(q=>{
      const v=entries.get(q.id)||unset,choices=q.options||[],single=!q.multiSelect,Group=single?Radio.Group:Checkbox.Group,Choice=single?Radio:Checkbox;
      return <fieldset className="hc-question" key={q.id}><legend>{q.question}</legend>
        {q.detail&&<pre className="hc-approval-detail">{q.detail}</pre>}
        {!v.skipped&&<>
          {choices.length>0&&<Group className="hc-choices" aria-label={q.question} disabled={busy} value={single?v.selected[0]:v.selected}
            onChange={e=>change(q.id,single?{selected:[e.target.value],custom:''}:{selected:e})}>
            {choices.map(opt=><Choice key={opt.label} value={opt.label}><span>{opt.label}</span>{opt.description&&<small>{opt.description}</small>}</Choice>)}
          </Group>}
          <Input.TextArea size="small" aria-label={q.question+'：文字回答'} disabled={busy} value={v.custom} autoSize={{minRows:1,maxRows:5}}
            placeholder={choices.length?'其他回答…':'输入回答…'} onChange={e=>change(q.id,{custom:e.target.value,...(single?{selected:[]}:{})})}/>
        </>}
        {!q.intent&&<Button type="link" size="small" disabled={busy} onClick={()=>change(q.id,{...unset,skipped:!v.skipped})}>{v.skipped?'已跳过 · 重新回答':'跳过这题'}</Button>}
      </fieldset>;
    })}
    <div className="hc-btnrow"><Button size="small" disabled={busy} onClick={cancel}>取消回答</Button><Button type="primary" size="small" disabled={!complete||busy} onClick={()=>submit(answers())}>提交回答</Button></div>
  </>}/>;
}
