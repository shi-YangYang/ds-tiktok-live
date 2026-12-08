import {DSH_VERSION} from '../video/video-resource.mjs';
import {providerFor} from './model-providers.mjs';

// Match the embedded Harness's native product/version (+repository) attribution.
// Callers own the lifetime of their session ID.
export function modelAttribution(baseUrl,sessionId){
  if(providerFor(baseUrl)?.id!=='go')return {};
  if(!sessionId)throw Error('当前 Go 请求缺少会话标识。');
  return {
    'User-Agent':'deepseek-harness/'+DSH_VERSION+' (+https://github.com/deepseek-ai/deepseek-harness)',
    'x-opencode-session':sessionId,
    'x-deepseek-harness-session-id':sessionId
  };
}
