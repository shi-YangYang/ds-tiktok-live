import {documentedEfforts,levels,writeEffort} from '../model/model-providers.mjs';
const deepseekV4=id=>/(?:^|\/)deepseek-(?:v4(?:[.-]|$)|flash(?:-|$))/i.test(id);
export function effortChoices(model,config){
  if(!model)return ['default'];
  const found=config?.model===model?config.reasoningCaps:null;
  if(found?.options?.length&&(found.exact||found.options.length>1))return found.options;
  return documentedEfforts(config?.baseUrl,model)?.options??(deepseekV4(model)?['default','off','low','high','max']:['default','low','medium','high']);
}
export function effortSetting(model,value,config){
  if(!effortChoices(model,config).includes(value))throw Error('当前模型没有这个推理强度。');
  return value==='default'?null:{model,value};
}
export function effortFor(model,setting){
  return model&&setting?.model===model&&levels.includes(setting.value)?setting.value:'default';
}
export function applyEffort(payload,setting,baseUrl){
  writeEffort(payload,effortFor(payload.model,setting),baseUrl);
}
