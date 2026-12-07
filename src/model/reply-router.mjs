// The preview function is injected only by the source desktop entry; it is
// not a model choice and never handles messages from a live reader.
export function makeReplyRouter(cloud, preview){
  const canPreview=phase=>typeof preview==='function' && phase==='local' && !cloud.state.configured;
  return {
    state(phase){
      return canPreview(phase)
        ? {...cloud.state,provider:'development-preview',phase:'ready',label:'开发试播回复'}
        : cloud.state;
    },
    answer(comment,phase,context,options){
      return comment.source==='trial' && canPreview(phase)
        ? preview(comment,context) : cloud.answer(context,options);
    }
  };
}
