import React from 'react';
import {Button,Dropdown} from 'antd';
import {Check,ChevronDown,Brain} from 'lucide-react';
import {effortChoices,effortFor} from '../../../src/studio-reasoning.mjs';
const labels={default:'模型默认',off:'关闭思考',low:'低',medium:'中',high:'高',max:'最高'};
export function HarnessReasoning({model,setting,locked,onChoose}){
  const value=effortFor(model,setting),title='推理强度：'+labels[value];
  return <Dropdown trigger={['click']} disabled={locked||!model} menu={{selectable:true,selectedKeys:[value],items:effortChoices(model).map(key=>({key,label:labels[key],extra:key===value?<Check size={13}/>:null})),onClick:({key})=>{if(key!==value)void onChoose(model,key);}}}>
    <Button type="text" size="small" className="hc-effort" aria-label={title} title={title} disabled={locked||!model} icon={<Brain size={14}/>}>
      <span>{value==='default'?'推理强度':labels[value]}</span><ChevronDown size={11}/>
    </Button>
  </Dropdown>;
}
