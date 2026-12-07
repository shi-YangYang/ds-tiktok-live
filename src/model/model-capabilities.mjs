import {providerFor,goCatalogue,documentedEfforts,standardLevels} from './model-providers.mjs';
const router={baseUrl:'https://openrouter.ai/api/v1',apiKey:''};
const result=(options,source,exact=true)=>({options,source,exact});
function reported(row,source,exact=true){
  if(!row)return null;
  const r=row.reasoning,g=row.capabilities?.reasoning;
  const efforts=r?.supported_efforts??g?.effort??row.supported_reasoning_efforts;
  if(Array.isArray(efforts)){
    const options=standardLevels(r?.mandatory===true?efforts.filter(x=>x!=='none'&&x!=='off'):efforts);
    return result(options,source,exact);
  }
  if(g?.supported===false||(Array.isArray(row.supported_parameters)&&!row.supported_parameters.some(x=>['reasoning','reasoning_effort','include_reasoning'].includes(x))))return result(['default'],source,exact);
  return null;
}
export async function catalog(config,request){
  const p=providerFor(config.baseUrl);
  const endpoint=p?.id==='go'?{baseUrl:goCatalogue,apiKey:''}:p?.id==='openrouter'?router:config;
  const data=await request(endpoint,'models',null,12000);
  if(!Array.isArray(data?.data))throw Error('服务未返回模型目录，可以手动填写模型 ID。');
  return p?.id==='go'?data.data.filter(m=>!m?.type||m.type==='chat'):data.data;
}
export async function discoverEfforts(c,request){
  const p=providerFor(c.baseUrl),known=documentedEfforts(c.baseUrl,c.model);
  if(known)return known;
  let rows;
  try{rows=await catalog(c,request);}catch(e){
    // Do not mask bad credentials or a failing configured service as a verified capability.
    if(!/404|405|模型目录/.test(e.message))throw e;
    rows=[];
  }
  const row=rows.find(r=>r?.id===c.model);
  const own=reported(row,p?.label??'当前服务');if(own)return own;
  if(p?.id!=='openrouter'){
    // Fixed public catalogue; no user key, URL, private model ID or prompt is sent.
    const list=await catalog(router,request);
    const id=row?.canonical_id??c.model;
    const matches=list.filter(m=>m?.id===id||(!id.includes('/')&&m?.id?.split('/').at(-1)===id));
    if(matches.length===1){
      const other=reported(matches[0],'OpenRouter 参考（非当前服务声明）',false);if(other)return other;
    }
  }
  return result(['default'],'未取得该模型的具体档位，可选模型默认或手动设置。',false);
}
