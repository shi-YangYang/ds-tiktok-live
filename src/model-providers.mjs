// These are connection presets, never a key store. A custom URL stays custom.
export const providers=[
  {id:'deepseek',label:'DeepSeek API',url:'https://api.deepseek.com'},
  {id:'openrouter',label:'OpenRouter',url:'https://openrouter.ai/api/v1'},
  {id:'aliyun',label:'阿里百炼 · 按量 API',url:'https://dashscope.aliyuncs.com/compatible-mode/v1'},
  {id:'ali-token',label:'阿里百炼 · Token Plan',url:'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1',interactive:true},
  {id:'ali-coding',label:'阿里百炼 · Coding Plan',url:'https://coding.dashscope.aliyuncs.com/v1',interactive:true},
  {id:'go',label:'OpenCode Go',url:'https://opencode.ai/inference/go/openai/v1'}
];
export const goCatalogue='https://opencode.ai/inference/go/v1';
export function providerFor(url){
  const endpoint=String(url??'').trim().replace(/\/+$/,'');
  if(endpoint==='https://api.deepseek.com/v1')return providers[0];
  if(['https://opencode.ai/zen/go/v1',goCatalogue].includes(endpoint))return providers.find(p=>p.id==='go');
  return providers.find(p=>p.url===endpoint);
}
export const effortLabels={default:'模型默认',off:'关闭思考',minimal:'极低',low:'低',medium:'中',high:'高',xhigh:'极高',max:'最高'};
export const levels=Object.keys(effortLabels);
export function standardLevels(values){
  const set=new Set(values.map(v=>v==='none'?'off':v));
  return levels.filter(v=>v==='default'||set.has(v));
}
export function documentedEfforts(baseUrl,model){
  const id=providerFor(baseUrl)?.id;
  if(id==='deepseek'&&/^(?:deepseek-flash|deepseek-v4(?:\.1)?-(?:flash|pro))(?:-\d{4})?$/.test(model))
    return {options:['default','off','low','high','max'],source:'DeepSeek 官方档位',exact:true};
  if(['aliyun','ali-token','ali-coding'].includes(id)&&/^qwen4-max(?:-\d{4}-\d\d-\d\d)?$/.test(model))
    return {options:['default','off','low','high','xhigh'],source:'百炼官方档位',exact:true};
  return null;
}
export function validateEffort(v){
  if(!levels.includes(v))throw Error('无效的思考强度。');
  return v;
}
export function writeEffort(p,value='default',baseUrl){
  // SDK adapters may add defaults. The selected policy is the sole owner.
  for(const k of ['reasoning','thinking','reasoning_effort','thinking_budget','enable_thinking'])delete p[k];
  if(validateEffort(value)==='default')return;
  const id=providerFor(baseUrl)?.id,wire=value==='off'?'none':value;
  if(id==='openrouter'){p.reasoning={effort:wire};return;}
  if((id==='deepseek'||!id)&&/(?:^|\/)deepseek-(?:flash|v4)/i.test(p.model)){
    p.thinking={type:value==='off'?'disabled':'enabled'};
    if(value!=='off')p.reasoning_effort=value;
  }else p.reasoning_effort=wire;
}
