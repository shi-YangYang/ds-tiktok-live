import {randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync,renameSync,rmSync} from 'node:fs';
import {contentKey,nearRepeat} from './content-repeat.mjs';

// These are episode briefs, not an audio loop. Only completed speech advances a beat.
const topics=[
  {title:'变量起名大会',angles:['给午饭记账变量起名','把临时变量 temp 改得容易读','给鱼缸清洁提醒起名','给迟到提醒取个不凶的名字'],detail:'比较两个原创变量名，解释哪一个更容易理解，不编造正在修改真实项目'},
  {title:'海底找虫记',angles:['循环多走了一步','一杯水触发的键盘误触','配置里少了一个逗号','把缓存误当成最新结果'],detail:'讲一个明确是虚构的轻量排错小故事，问题、线索、发现与结局前后对应'},
  {title:'午饭研究所',angles:['饭团怎样才不散开','清淡口味与重口味的选择','午饭盒里的颜色搭配','给一碗普通米饭起个有趣名字'],detail:'从普通生活经验讲口味或搭配，不提供医疗健康功效或编造观众选择'},
  {title:'工位小发明',angles:['不会滑走的杯垫','提醒自己放松手指的小灯','只收藏好名字的小本子','区分待办和做完的桌面标记'],detail:'设想一件小物品，说明用途与局限，只是创意不是宣称已制造成功'},
  {title:'海底微故事',angles:['藏在书签里的留言','一封没有收件人的信','两个闹钟争着当队长','一枚想去旅行的回形针'],detail:'即兴原创四拍短故事，明确属于虚构，不使用真实观众当角色或杜撰他们的经历'},
  {title:'键盘小课堂',angles:['为什么保存要有清楚的反馈','为什么长函数可以拆小','好注释解释原因而非复读代码','把大任务切成可完成的一小步'],detail:'用生活比喻解释一个小概念，给具体例子，不把滚动的装饰代码描述成已完成真实工作'},
  {title:'想象中的水族馆',angles:['会收集石头的小鱼','一间为水母设计的图书馆','海底公交站的告示牌','一条鲸鱼的理想书桌'],detail:'进行清楚标记为想象的创作，用细节推进，不编造现场观察或真实海洋知识'},
  {title:'下班前的小清单',angles:['留下明天第一步的便签','整理一个一直找不到的文件','挑一件今天值得记下的小事','给未完成的任务一个清楚的收尾'],detail:'聊可执行的小习惯并举例，不声称知道现在真实时间、用户作息或真实工资'}
];
const beats=[
  '开场：用一个具体细节引出本段主题，不念欢迎词，不要求观众先发言。',
  '展开：接着已播内容给出一个新细节或例子，不重新介绍主题。',
  '转折：比较两种选择或给故事一个小转折；可以邀请想法，但无人回应也照常推进。',
  '收束：给这个小段落一个具体结论或结局，不用关注、送礼或重复欢迎来凑内容。'
];
const defaults={enabled:true,intervalSeconds:60};
function valid(data){
  if(!data||typeof data!=='object'||Array.isArray(data))throw Error('自主内容设置格式不正确。');
  if(Object.keys(data).some(k=>!['enabled','intervalSeconds','rehearsal'].includes(k)))throw Error('自主内容设置包含未知字段。');
  for(const key of ['enabled','rehearsal'])if(key in data&&typeof data[key]!=='boolean')throw Error('自主内容开关须为开启或关闭。');
  if('intervalSeconds' in data&&(!Number.isInteger(data.intervalSeconds)||data.intervalSeconds<10||data.intervalSeconds>180))throw Error('话题间隔须为 10–180 秒的整数。');
}
export function makeAutonomy({file,now=Date.now}={}){
  let config={...defaults,rehearsal:false};
  if(file)try{
    const record=JSON.parse(readFileSync(file,'utf8'));
    const saved={enabled:record.enabled,intervalSeconds:record.intervalSeconds};valid(saved);
    config={...saved,rehearsal:false};
  }catch(e){if(e.code!=='ENOENT')console.warn('自主内容设置读取失败，使用默认节奏。');}
  let pending=null,availableBefore=false,nextAt=0,retryAt=0,failures=0,completed=0;
  const recent=[];
  const settings=()=>({...config});
  const interval=()=>config.intervalSeconds*1000;
  function program(){
    const chapter=Math.floor(completed/4),topic=topics[chapter%topics.length];
    const episode=Math.floor(chapter/topics.length)+1,step=completed%4+1;
    const angle=topic.angles[(episode-1)%topic.angles.length];
    return {topic:topic.title,episode,step,brief:`本场第 ${chapter+1} 个话题，角度：${angle}。${topic.detail}。${beats[step-1]}本次是这个主题的第 ${episode} 次新编，需有不同细节；只说一至两句可播的中文。`,previous:recent.slice()};
  }
  function remember(answer){
    if(typeof answer!=='string'||!contentKey(answer))return;
    recent.push(answer);if(recent.length>24)recent.shift();
  }
  return {
    settings,
    configure(data){
      valid(data);const next={...config,...data};
      if(file&&(next.enabled!==config.enabled||next.intervalSeconds!==config.intervalSeconds)){
        const temp=file+'.'+randomUUID()+'.tmp';
        try{writeFileSync(temp,JSON.stringify({enabled:next.enabled,intervalSeconds:next.intervalSeconds})+'\n',{flag:'wx',mode:0o600});renameSync(temp,file);}
        catch{throw Error('自主内容设置保存失败，请检查数据目录。');}
        finally{rmSync(temp,{force:true});}
      }
      const changed=next.enabled!==config.enabled||next.intervalSeconds!==config.intervalSeconds||next.rehearsal!==config.rehearsal;
      config=next;
      if(changed){availableBefore=false;nextAt=0;}
      return settings();
    },
    take({available,busy}={}){
      const current=now();
      if(!config.enabled||!available){availableBefore=false;nextAt=0;return null;}
      if(!availableBefore){availableBefore=true;nextAt=current+interval();}
      if(busy||pending||current<nextAt||current<retryAt)return null;
      const plan=program();
      pending={kind:'program',id:randomUUID(),source:'program',user:'',text:plan.topic,program:plan};
      return {...pending,program:{...plan,previous:plan.previous.slice()}};
    },
    finish(job,{answer,failed=false,cancelled=false}={}){
      if(!pending||job?.id!==pending.id)return false;
      pending=null;nextAt=now()+interval();
      if(cancelled)return true;
      if(failed){failures++;retryAt=now()+Math.min(300_000,30_000*2**Math.min(failures-1,4));return true;}
      if(typeof answer!=='string'||!contentKey(answer))throw Error('自主内容尚未播完，不能推进话题。');
      remember(answer);completed++;failures=0;retryAt=0;return true;
    },
    spoken(answer){remember(answer);nextAt=now()+interval();},
    acceptAnswer(answer){return typeof answer==='string'&&!!contentKey(answer)&&!recent.some(previous=>nearRepeat(answer,previous));},
    reset(){pending=null;availableBefore=false;nextAt=0;retryAt=0;failures=0;completed=0;recent.length=0;config={...config,rehearsal:false};},
    get state(){const p=program();return {...settings(),settings:settings(),topic:p.topic,step:p.step,completed,failures,retryAt,nextAt,pending:pending?.id??null};}
  };
}
