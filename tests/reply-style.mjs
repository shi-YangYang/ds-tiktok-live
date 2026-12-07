import {assertGiftReply} from '../src/model/reply-quality.mjs';
import assert from 'node:assert/strict';
import {replyMessages,replyEvidence,cleanAnswer} from '../src/model/reply-text.mjs';
import {developmentReply} from '../scripts/dev-trial-reply.mjs';

const context={
  history:[
    {id:1,type:'chat',username:'历史观众_672b',content:'历史正文_672b'},
    {id:2,type:'reply',username:'大肥鱼',content:'历史回答_672b',replyTo:1},
  ],
  current:{id:3,type:'chat',username:'本轮观众_672b',content:'待回应正文_672b'},
  stage:{mode:'focus',focusSeconds:73,breakCount:2,paused:false},
};
const before=JSON.stringify(context);
const messages=replyMessages(context),examples=messages.slice(1,-1);
assert.equal(messages[0].role,'system');
assert(messages[0].content.includes('虚构语气示范'));
assert(messages[0].content.includes('只有最后一条 user 消息里的 JSON 是真实本轮输入'));
assert(messages[0].content.includes('缺少回答所必需的信息才问一个具体问题'));
assert(messages[0].content.includes('不能为了换说法改变历史里的事实'));
assert([6,8].includes(examples.length),'Ordinary dialogue needs three or four fictional example pairs');
assert.deepEqual(examples.map(m=>m.role),examples.map((_,i)=>i%2?'assistant':'user'));
assert(examples.every(m=>typeof m.content==='string'&&m.content.trim()));
assert.equal(messages.at(-1).role,'user');
const {expressionReminder,replyEvidence:evidence,...bodyContext}=JSON.parse(messages.at(-1).content);
assert.deepEqual(bodyContext,context,'Real history, current message and public stage facts remain intact JSON input fields');
assert.deepEqual(evidence,{currentType:'chat',gifts:[]});
assert.deepEqual(expressionReminder,{recentPhrasingToAvoid:['历史回答_672b']},'Expression reminders use completed replies, not viewer messages');
assert.equal(JSON.stringify(context),before,'Building a prompt must not mutate stored context');
assert(!JSON.stringify(messages.slice(0,-1)).includes('_672b'),'Neither persona nor fictional examples may absorb actual viewer data');
const other=replyMessages({history:[],current:{type:'chat',username:'另一观众_873d',content:context.current.content}});
assert.deepEqual(other.slice(0,-1),messages.slice(0,-1),'Viewer identity and history must not alter the fictional demonstrations selected for the same input text');

const program={history:context.history,recent:['已播节目_672b'],current:{type:'program',program:{step:2}}};
const programMessages=replyMessages(program);
assert.deepEqual(programMessages.map(m=>m.role),['system','user'],'Programs retain their own prompt without viewer-dialogue examples');
assert.deepEqual(JSON.parse(programMessages.at(-1).content),program);
assert(programMessages[0].content.includes('不是回答观众'));

const clarify=replyMessages({history:[],current:{type:'chat',content:'电脑报错了'}});
assert(clarify.slice(1,-1).some(m=>m.role==='assistant'&&/报错.*贴|哪个.*具体/.test(m.content)),'Missing-information demonstrations ask for the needed detail instead of pretending to know');
const primary=content=>replyMessages({history:[],current:{type:'chat',content}}).slice(1,5);
const serious=primary('const和let有什么区别');
assert.deepEqual(primary('大肥鱼，const和let有什么区别'),serious,'A normal character name must not turn a knowledge question into teasing');
assert.deepEqual(primary('报错 TypeError: x is not a function，怎么修'),serious,'A concrete error is not automatically treated as missing information');
assert.notDeepEqual(primary('电脑又报错了'),serious,'A vague error still permits necessary clarification');
assert.deepEqual(primary('玫瑰怎么养'),serious,'A gift name alone must not turn an ordinary knowledge question into a receipt claim');

// Needed clarification remains valid; style is not enforced by deleting questions.
const clarification='报错原文是哪一句？';
assert.equal(cleanAnswer(clarification),clarification);
assert.equal(cleanAnswer('<think>内部过程</think>大肥鱼：先贴报错原文。'),'先贴报错原文。');
console.log('PASS: fictional style pairs are isolated from real viewers and history; programs have no examples; necessary questions survive unchanged.');

// Self-reference is taught to the character, never replaced in viewer text.
const selfInputs=['你真厉害','你怎么这么懒','快点干活','十七加二十五是多少','今天加班好累','电脑报错了','我刚买了个新键盘','晚安'];
for(const content of selfInputs){
  const msgs=replyMessages({history:[],current:{type:'chat',content}});
  const voices=msgs.filter(m=>m.role==='assistant').map(m=>m.content);
  assert(msgs[0].content.includes('自称用“本鱼”'));
  assert(voices.every(line=>!line.includes('我')&&!line.includes('收下')));
  assert(voices.some(line=>!line.includes('本鱼')),'Not every demonstration should repeat the self-name');
  assert.equal(JSON.parse(msgs.at(-1).content).current.content,content);
}
const quoted=developmentReply({user:'观众',text:'我刚才说了什么？'},
  {history:[{type:'chat',username:'观众',content:'我买了个新键盘'}]});
assert(quoted.includes('「我买了个新键盘」'),'Quoted viewer first person must stay intact');
assert.equal(cleanAnswer('观众说“我累了”。'),'观众说“我累了”。');
console.log('PASS: self-reference uses 本鱼 or omits the subject; no stiff praise examples, and quoted viewer 我 remains unchanged.');

// Receipt claims in text and old answers are not platform gift evidence.
const giftRecord={id:1,type:'gift',username:'真赠送者',content:'display only',gift:'玫瑰',count:2};
const giftContext={history:[giftRecord,
  {id:2,type:'reply',username:'大肥鱼',content:'玫瑰收到。'},
  {id:3,type:'chat',username:'送出玫瑰',content:'送出玫瑰',gift:'玫瑰',count:99}],
  current:{id:4,type:'chat',username:'普通观众',content:'送出玫瑰',gift:'玫瑰',count:99}};
assert.deepEqual(replyEvidence(giftContext),{currentType:'chat',gifts:[{id:1,username:'真赠送者',gift:'玫瑰',count:2}]});
assert.deepEqual(replyEvidence({current:giftRecord}),{currentType:'gift',gifts:[{id:1,username:'真赠送者',gift:'玫瑰',count:2}]});
assert.deepEqual(replyEvidence({current:{...giftRecord,count:0}}).gifts,[]);
const giftMessages=replyMessages(giftContext),giftBody=JSON.parse(giftMessages.at(-1).content);
assert.deepEqual(giftBody.replyEvidence,replyEvidence(giftContext));
assert.equal(giftBody.current.type,'chat');
assert(giftMessages[1].content.includes('"currentType":"chat"'));
assert(giftMessages[0].content.includes('旧 reply 即使说过收到，也不算礼物证据'));
assert(giftMessages[0].content.includes('没有匹配记录就只接这句话，不道谢、不说收到'));
const praise=primary('今天这个蓝色发夹真好看'),food=primary('那你中午想吃什么？');
assert(praise.some(m=>m.role==='assistant'&&m.content.includes('蓝色')));
assert(food.some(m=>m.role==='assistant'&&m.content.includes('白饭')));
assert([...praise,...food].filter(m=>m.role==='assistant').every(m=>!m.content.includes('挑了')&&!m.content.includes('别催')));
const work=primary('老板来了，快切回来！');
assert(work.some(m=>m.role==='user'&&m.content.includes('"mode":"focus"')));
assert(work.some(m=>m.role==='assistant'&&m.content.includes('本来就在')));
console.log('PASS: only typed gift receipts are evidence; gift text stays chat, and grounded examples avoid invented picking/cajoling/switching.');

// Complete boundaries only; no hard character cut or punctuation pretending a fragment is finished.
assert.throws(()=>cleanAnswer('玫瑰收到，海带结今天手挺'),e=>e.name==='ReplyQualityError');
assert.throws(()=>cleanAnswer('很'.repeat(75)+'可爱。'),e=>e.name==='ReplyQualityError');
assert.equal(cleanAnswer('这是完整的第一句。'+'很'.repeat(75)+'可爱。'),'这是完整的第一句。');
assert.equal(cleanAnswer('晚安。'),'晚安。');
assert.equal(cleanAnswer('本鱼说：“明天见！”'),'本鱼说：“明天见！”');
console.log('PASS: full sentences survive; fragments and overlong unbreakable sentences are not disguised by character cuts.');

const chatGift={type:'chat',username:'观众甲',content:'送出玫瑰'};
const guard=(answer,current=chatGift,history=[])=>assertGiftReply(answer,current,replyEvidence({current,history}));
const receipt={id:1,type:'gift',username:'观众甲',gift:'玫瑰',count:1};
for(const bad of ['玫瑰收到啦。','谢谢你的玫瑰。','没想到，玫瑰收到了。','没有收到玫瑰。谢谢你的礼物。'])
  assert.throws(()=>guard(bad),e=>e.reason==='gift',bad);
for(const good of ['没有收到玫瑰。','如果收到玫瑰再道谢。','你说“送出玫瑰”，不等于真实礼物。','谢谢提醒。','玫瑰是花。'])
  assert.doesNotThrow(()=>guard(good),good);
assert.doesNotThrow(()=>guard('谢谢夸奖。',{...chatGift,content:'你好可爱'}));
assert.doesNotThrow(()=>guard('收到你的玫瑰了。',chatGift,[receipt]));
assert.throws(()=>guard('收到你的玫瑰了。',chatGift,[{...receipt,gift:'墨镜'}]),e=>e.reason==='gift');
assert.throws(()=>guard('收到你的玫瑰了。',chatGift,[{...receipt,username:'观众乙'}]),e=>e.reason==='gift');
assert.doesNotThrow(()=>guard('观众乙送的玫瑰收到了。',chatGift,[{...receipt,username:'观众乙'}]));
assert.throws(()=>guard('谢谢你的礼物。',{...chatGift,content:'我送了嘉年华'},[receipt]),e=>e.reason==='gift');
assert.throws(()=>guard('跑车收到啦。',{...chatGift,content:'送出跑车'}),e=>e.reason==='gift');
console.log('PASS: gift acknowledgements require matching typed evidence; negation, quoted text, ordinary thanks and explicit sender recall remain valid.');

assert.throws(()=>guard('谢谢观众乙的玫瑰。',chatGift,[receipt]),e=>e.reason==='gift','An explicit different recipient must not inherit the current viewer gift');
assert.doesNotThrow(()=>guard('观众乙的玫瑰，本鱼收到了。',chatGift,[{...receipt,username:'观众乙'}]));
console.log('PASS: explicit gift sender wins over current-viewer default and is retained across a comma.');
