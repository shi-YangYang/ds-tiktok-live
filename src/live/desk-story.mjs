import {readFileSync,writeFileSync,renameSync} from 'node:fs';

// One service-owned clock. These are fictional desk-program props, not viewer code.
const STEP_MS=45000, CELEBRATE_MS=8000;
const PATROL_MS={warning:4000,cover:5000,inspection:4000,result:6000};
const phases=['warning','cover','inspection','result'];
const dayOf=time=>{const d=new Date(time);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const tasks=[
  {
    id:'meal',title:'修好海底点餐机',file:'reef-menu.js',
    steps:[
      {title:'定位空白菜单',status:'发现问题',output:'菜单为空，点餐按钮没有回应。',lines:[
        '// 海底点餐机 · 工位演示','const menu = [];','const dish = menu[0];','render(dish.name);','','// 菜单为空，读取失败'
      ]},
      {title:'补齐菜单与检查',status:'修改中',output:'补上白米饭和热汤，再检查空菜单。',lines:[
        '// 海底点餐机 · 工位演示',"const menu = ['白米饭', '海带汤'];",'const dish = menu[0];','if (dish) {','  render(dish);','} else {',"  render('厨房准备中');",'}'
      ]},
      {title:'验证点餐与出餐',status:'自测中',output:'正在检查菜单和出餐按钮。',lines:[
        '// 海底点餐机 · 工位演示',"const menu = ['白米饭', '海带汤'];",'check(menu.length > 0);',"check(menu.includes('白米饭'));",'const order = menu.join(" + ");','serve(order);'
      ]}
    ],success:'出餐成功：白米饭 + 海带汤。'
  },
  {
    id:'nap',title:'修好午休闹钟',file:'nap-clock.js',
    steps:[
      {title:'定位提前响铃',status:'发现问题',output:'三分钟午休，闹钟却马上响了。',lines:[
        '// 午休闹钟 · 工位演示','const minutes = 3;','const delayMs = minutes;','setTimeout(ring, delayMs);','','// 把分钟误当成了毫秒'
      ]},
      {title:'换算分钟与毫秒',status:'修改中',output:'把分钟换成毫秒，再接上小铃铛。',lines:[
        '// 午休闹钟 · 工位演示','const minutes = 3;','const delayMs = minutes * 60_000;','const bell = "叮铃";','setTimeout(() => ring(bell), delayMs);'
      ]},
      {title:'验证午休计时',status:'自测中',output:'检查三分钟计时，不会立即响铃。',lines:[
        '// 午休闹钟 · 工位演示','const minutes = 3;','const delayMs = minutes * 60_000;','check(delayMs === 180_000);','check(delayMs > 0);','preview("03:00", "叮铃");'
      ]}
    ],success:'测试通过：午休 03:00，小铃铛已就位。'
  },
  {
    id:'parcel',title:'修好珊瑚快递屏',file:'coral-parcel.js',
    steps:[
      {title:'定位错位取件码',status:'发现问题',output:'取件码串行，小鱼找不到自己的包裹。',lines:[
        '// 珊瑚快递屏 · 工位演示',"const parcels = ['海星', '小虾'];","const codes = ['A01', 'B02'];",'show(parcels[0], codes[1]);','','// 收件人与取件码错位'
      ]},
      {title:'绑定收件人与号码',status:'修改中',output:'把每份包裹的名字和取件码放在一起。',lines:[
        '// 珊瑚快递屏 · 工位演示','const parcels = [',"  {name: '海星', code: 'A01'},","  {name: '小虾', code: 'B02'},",'];','for (const p of parcels) {','  show(p.name, p.code);','}'
      ]},
      {title:'验证取件列表',status:'自测中',output:'核对两份包裹，没有串号或重复。',lines:[
        '// 珊瑚快递屏 · 工位演示',"const codes = ['A01', 'B02'];",'check(new Set(codes).size === 2);',"check(find('海星').code === 'A01');","check(find('小虾').code === 'B02');",'renderPickupList();'
      ]}
    ],success:'取件屏上线：海星 A01，小虾 B02。'
  }
];
const fresh=day=>({
  version:1,day,taskIndex:0,taskPhase:'work',step:0,stepMs:0,celebrationMs:0,
  patrolId:0,patrolPhase:'idle',patrolMs:0,patrolOutcome:'',idleMs:0,waitMs:25000
});
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
function valid(r,day){
  if(!r||r.version!==1||r.day!==day||!integer(r.taskIndex,0,tasks.length-1)||
    !integer(r.step,0,2)||!integer(r.stepMs,0,STEP_MS)||!integer(r.celebrationMs,0,CELEBRATE_MS)||
    !integer(r.patrolId,0,1_000_000_000)||!integer(r.patrolMs,0,6000)||
    !integer(r.waitMs,25000,100000)||!integer(r.idleMs,0,r.waitMs))return false;
  if(r.taskPhase==='work'){
    if(r.stepMs>=STEP_MS||r.celebrationMs!==0)return false;
  }else if(r.taskPhase==='celebrate'){
    if(r.step!==2||r.stepMs!==STEP_MS||r.celebrationMs>=CELEBRATE_MS)return false;
  }else if(r.taskPhase==='done'){
    if(r.taskIndex!==tasks.length-1||r.step!==2||r.stepMs!==STEP_MS||r.celebrationMs!==CELEBRATE_MS)return false;
  }else return false;
  if(r.patrolId===0&&r.waitMs!==25000)return false;
  if(r.patrolPhase==='idle')return r.patrolMs===0&&r.patrolOutcome==='';
  return phases.includes(r.patrolPhase)&&r.patrolId>0&&r.patrolMs<PATROL_MS[r.patrolPhase]&&
    ['safe','caught'].includes(r.patrolOutcome)&&r.taskPhase!=='celebrate';
}

export function makeDeskStory(file,clock=Date.now,random=Math.random){
  let last=clock(),record=fresh(dayOf(last)),wasRunning=false,previousMode='focus',dirty=false,lastSave=last;
  try{
    const saved=JSON.parse(readFileSync(file,'utf8'));
    if(valid(saved,record.day))record=saved;
  }catch(e){if(e.code!=='ENOENT')console.warn('工位剧情存档无法读取，本次从今日任务开始。');}
  const roll=()=>{const n=random();return Number.isFinite(n)?Math.max(0,Math.min(1,n)):.5;};
  function save(){
    if(!dirty)return;
    try{writeFileSync(file+'.tmp',JSON.stringify(record)+'\n',{mode:0o600});renameSync(file+'.tmp',file);dirty=false;}
    catch{console.warn('工位剧情进度暂未保存。');}
    lastSave=last;
  }
  function startPatrol(){
    record.patrolId++;record.patrolPhase='warning';record.patrolMs=0;
    record.patrolOutcome=roll()<.65?'safe':'caught';dirty=true;
  }
  function endPatrolPhase(){
    const next=phases[phases.indexOf(record.patrolPhase)+1];
    record.patrolMs=0;record.patrolPhase=next||'idle';
    if(!next){record.patrolOutcome='';record.idleMs=0;record.waitMs=60000+Math.floor(roll()*40000);}
  }
  function finishStep(){
    if(record.step<2){record.step++;record.stepMs=0;}
    else{record.taskPhase='celebrate';record.celebrationMs=0;}
  }
  function endCelebration(){
    if(record.taskIndex+1<tasks.length){
      record.taskIndex++;record.step=0;record.stepMs=0;record.celebrationMs=0;record.taskPhase='work';
    }else record.taskPhase='done';
  }
  function advance(ms,mode){
    while(ms>0){
      if(record.patrolPhase!=='idle'){
        const part=Math.min(ms,PATROL_MS[record.patrolPhase]-record.patrolMs);
        record.patrolMs+=part;ms-=part;
        if(record.patrolMs===PATROL_MS[record.patrolPhase])endPatrolPhase();
      }else if(record.taskPhase==='celebrate'){
        const part=Math.min(ms,CELEBRATE_MS-record.celebrationMs);
        record.celebrationMs+=part;record.idleMs=Math.min(record.waitMs,record.idleMs+part);ms-=part;
        if(record.celebrationMs===CELEBRATE_MS)endCelebration();
      }else if(mode==='break'&&record.idleMs>=record.waitMs){
        startPatrol();
      }else{
        const taskWorking=record.taskPhase==='work'&&mode==='focus';
        const part=Math.min(ms,mode==='break'?record.waitMs-record.idleMs:Infinity,
          taskWorking?STEP_MS-record.stepMs:Infinity);
        record.idleMs=Math.min(record.waitMs,record.idleMs+part);
        if(taskWorking){record.stepMs+=part;if(record.stepMs===STEP_MS)finishStep();}
        ms-=part;
      }
    }
  }
  function snapshot(running){
    const entry=tasks[record.taskIndex],step=entry.steps[record.step],completed=record.taskIndex+Number(record.taskPhase!=='work');
    const complete=record.taskPhase!=='work';
    const task={
      id:entry.id,title:entry.title,phase:record.taskPhase,step:record.step,
      stepTitle:record.taskPhase==='done'?'今日任务全部完成':complete?'任务完成':step.title,
      progress:complete?1:(record.step*STEP_MS+record.stepMs)/(3*STEP_MS),
      completed,total:tasks.length,
      remainingSeconds:record.taskPhase==='work'?Math.ceil((STEP_MS-record.stepMs)/1000):
        record.taskPhase==='celebrate'?Math.ceil((CELEBRATE_MS-record.celebrationMs)/1000):0,
      monitor:{file:entry.file,lines:[...(complete?entry.steps[2]:step).lines],
        status:complete?'演示验证通过':step.status,output:complete?entry.success:step.output}
    };
    const phase=record.patrolPhase,outcome=phase==='result'?record.patrolOutcome:'';
    const variant=record.patrolId%3;
    const captions={
      idle:['老板暂时不在','先把手头的小任务往前推。'],
      warning:['脚步声靠近',['嘘，门外好像有动静。','工位雷达亮了，先别贪玩。','老板往这边来了，眼睛看屏幕。'][variant]],
      cover:['紧急装忙',['先把小游戏藏起来。','代码页，快切代码页！','手放键盘上，表情要认真。'][variant]],
      inspection:['老板检查中',['老板正在看显示器。','别乱瞄，先稳住。','巡岗还没结束，继续敲两下。'][variant]],
      result:outcome==='safe'?['蒙混过关',['呼，老板走过去了。','这回演得像认真鱼。','代码页保住了本鱼的清白。'][variant]]:
        ['被抓包了',['小游戏的痕迹没藏好。','老板发现了摸鱼的小动作。','装忙慢了半拍，回去补任务。'][variant]]
    };
    const [title,detail]=captions[phase];
    return {date:record.day,paused:!running,task,patrol:{
      id:record.patrolId,phase,outcome,title,detail,
      remainingSeconds:phase==='idle'?Math.ceil((record.waitMs-record.idleMs)/1000):
        Math.ceil((PATROL_MS[phase]-record.patrolMs)/1000),
      progress:phase==='idle'?0:record.patrolMs/PATROL_MS[phase]
    }};
  }
  function update({running=false,shift}={}){
    const now=clock(),day=dayOf(now),mode=shift?.mode;
    let elapsed=now-last;
    if(!Number.isFinite(elapsed)||elapsed<0||elapsed>10000)elapsed=0;
    if(record.day!==day){
      record=fresh(day);dirty=true;
      const d=new Date(now);elapsed=Math.min(elapsed,now-new Date(d.getFullYear(),d.getMonth(),d.getDate()).getTime());
    }
    last=now;
    if(wasRunning&&elapsed>0){advance(elapsed,previousMode);dirty=true;}
    const active=!!running&&shift?.paused!==true&&['focus','break'].includes(mode);
    // Enter warning at the actual break boundary, not a later client's render tick.
    if(active&&mode==='break'&&record.patrolPhase==='idle'&&record.taskPhase!=='celebrate'&&record.idleMs>=record.waitMs)startPatrol();
    wasRunning=active;if(['focus','break'].includes(mode))previousMode=mode;
    if(now-lastSave>=30000||now<lastSave)save();
    return snapshot(active);
  }
  return {update,save};
}
