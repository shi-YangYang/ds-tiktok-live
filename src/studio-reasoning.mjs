// The chat uses the single configured cloud model. A conversation may request
// an effort, not a different provider/model; default leaves the wire untouched.
const deepseekV4=id=>/(?:^|\/)deepseek-(?:v4(?:[.-]|$)|flash(?:-|$))/i.test(id);
export function effortChoices(model){
  if(!model)return ['default'];
  return deepseekV4(model)?['default','off','low','high','max']:['default','low','medium','high'];
}
export function effortSetting(model,value){
  if(!effortChoices(model).includes(value))throw Error('当前模型没有这个推理强度。');
  return value==='default'?null:{model,value};
}
export function effortFor(model,setting){
  return model&&setting?.model===model&&effortChoices(model).includes(setting.value)?setting.value:'default';
}
export function applyEffort(payload,setting){
  const value=effortFor(payload.model,setting);
  if(value==='default')return;
  if(deepseekV4(payload.model))payload.thinking={type:value==='off'?'disabled':'enabled'};
  if(value==='off')delete payload.reasoning_effort;else payload.reasoning_effort=value;
}
