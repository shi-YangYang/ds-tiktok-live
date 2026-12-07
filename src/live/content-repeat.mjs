// Formatting differences do not turn a repeated message into a new question.
export function contentKey(value){
  const normalized=String(value??'').normalize('NFKC').toLocaleLowerCase('en-US');
  const words=normalized.replace(/[\s\p{P}\p{Cf}]/gu,'');
  // Keep punctuation-only reactions distinct ("?" must not equal "!").
  return words || normalized.replace(/[\s\p{Cf}]/gu,'');
}
function pairs(s){
  const chars=Array.from(s),set=new Set();
  for(let i=1;i<chars.length;i++)set.add(chars[i-1]+chars[i]);
  return set;
}
export function nearRepeat(answer,previous){
  const a=contentKey(answer),b=contentKey(previous);
  if(!a||!b)return false;
  if(a===b)return true;
  const lengths=[Array.from(a).length,Array.from(b).length];
  if(Math.min(...lengths)<14 || Math.min(...lengths)/Math.max(...lengths)<.85)return false;
  const left=pairs(a),right=pairs(b);let common=0;
  for(const pair of left)if(right.has(pair))common++;
  return (2*common)/(left.size+right.size)>=.9;
}
