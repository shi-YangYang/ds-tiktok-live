// Source-only rehearsal, not a fallback AI for production or live rooms.
const short=(s,n)=>Array.from(s).slice(0,n).join('');
export function developmentReply({user,text},{history=[]}={}){
  const mine=history.filter(e=>e.username===user);
  if(/送.{0,6}(什么|啥)|送过|谁.{0,5}送|谁的礼物/.test(text)){
    const all=/谁|大家/.test(text);
    const g=(all?history:mine).findLast(e=>e.type==='gift');
    if(!g)return '这场我还没看到那份礼物，可别赖我记性差。';
    return (all?short(g.username,12):'你')+'送的'+short(g.gift,15)+'，'+g.count+'个。我又没忘。';
  }
  if(/刚才|刚刚|上一句|上句话|上条|上一条|还记得/.test(text)){
    const askFish=/你.{0,3}(说|回|答)|你(刚才|刚刚|上一句)/.test(text);
    const previous=askFish?history.findLast(e=>e.type==='reply'&&e.to===user):mine.findLast(e=>e.type==='chat');
    if(!previous)return '这场还没听到前面那句，再说一遍？';
    return (askFish?'我说的是':'你说的是')+'「'+short(previous.content,27)+'」。这点事我记得。';
  }
  if(/辛苦|累|打气|鼓励/.test(text))return '键盘先松开，手都酸了。那颗海盐糖给你，别硬撑。';
  if(/在忙|忙什么|忙啥|在做|写代码|摸鱼/.test(text))return '在改代码。旁边那条小鱼游过去，我就看了一眼。';
  if(/胖鱼|蓝色大肥鱼|肥了/.test(text))return '鲸鳍一张就叫胖？你把显示器转正再看。';
  if(/可爱|好看|漂亮|夸/.test(text))return '眼光还行。刚才那句，说小声点也听得到。';
  if(/你好|打招呼|早安|早上好|晚上好/.test(text))return short(user,12)+'，给你留了个靠鱼缸的位置。坐不坐？';
  const topic=short(text.replace(/[。！？!?]+$/u,''),14);
  return '「'+topic+'」？说来听听，我这行代码不急。';
}
