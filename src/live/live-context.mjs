// Only this run owns these files. JSONL holds the transcript; SQLite indexes
// byte ranges (not a second copy of the conversation) and short lookbacks.
import { DatabaseSync } from 'node:sqlite';
import { closeSync, existsSync, ftruncateSync, lstatSync, mkdirSync, mkdtempSync, openSync, readdirSync, readSync, rmdirSync, rmSync, writeSync } from 'node:fs';
import { join } from 'node:path';

const logName='events.jsonl', indexName='index.sqlite', openRuns=new Set();
function discard(dir){
  // Don't clean any other application files, even in an old scratch directory.
  for(const name of [logName,indexName+'-journal',indexName+'-shm',indexName+'-wal',indexName])
    rmSync(join(dir,name),{force:true});
  try{rmdirSync(dir);}catch(e){if(!['ENOENT','ENOTEMPTY','EEXIST'].includes(e.code))throw e;}
}
function alive(pid){
  try{process.kill(pid,0);return true;}catch(e){return e.code!=='ESRCH';}
}
function reap(root){
  for(const entry of readdirSync(root,{withFileTypes:true})){
    const m=/^run-([1-9]\d{0,9})-[A-Za-z0-9]{6}$/.exec(entry.name),dir=join(root,entry.name);
    if(!m||!entry.isDirectory()||openRuns.has(dir))continue;
    try{
      // A dead owner (including a killed/corrupt SQLite writer) needs no recovery.
      if(!alive(Number(m[1]))){discard(dir);continue;}
      // PIDs can be reused. The JSONL file is published only AFTER the new
      // owner's exclusive SQLite lock. A probe never reads old conversation data.
      const file=join(dir,indexName);
      if(!existsSync(join(dir,logName))||!lstatSync(file).isFile())continue;
      const probe=new DatabaseSync(file);
      try{probe.exec('PRAGMA busy_timeout=0; BEGIN EXCLUSIVE');}
      catch(e){if([5,6].includes(e.errcode&255))continue;throw e;}
      finally{probe.close();}
      discard(dir);
    }catch(e){if(e.code!=='ENOENT')throw e;}
  }
}
const roomLimit=6, viewerLimit=3;
export function makeLiveContext(runtime){
  const root=join(runtime,'live-context');
  mkdirSync(root,{recursive:true,mode:0o700});
  if(!lstatSync(root).isDirectory())throw Error('直播上下文目录无效');
  reap(root);
  // Closing an old room and opening a new one never reuses its files or SQLite rowids in-flight.
  let run=open();
  function open(){
    const dir=mkdtempSync(join(root,'run-'+process.pid+'-'));
    let db,fd;
    try{
      const file=join(dir,indexName);
      closeSync(openSync(file,'wx',0o600));
      db=new DatabaseSync(file);
      db.exec(`PRAGMA locking_mode=EXCLUSIVE; PRAGMA journal_mode=MEMORY; PRAGMA synchronous=OFF; PRAGMA temp_store=MEMORY;
        CREATE TABLE inputs (
          seq INTEGER PRIMARY KEY, kind TEXT NOT NULL, event_key TEXT NOT NULL, viewer TEXT NOT NULL,
          pos INTEGER NOT NULL, bytes INTEGER NOT NULL, reply_seq INTEGER, reply_pos INTEGER, reply_bytes INTEGER,
          UNIQUE(kind,event_key)
        );
        CREATE INDEX viewer_turns ON inputs(viewer,seq);
        CREATE INDEX spoken_room ON inputs(seq) WHERE reply_seq IS NOT NULL;
        CREATE INDEX spoken_viewer ON inputs(viewer,seq) WHERE reply_seq IS NOT NULL;`);
      const stmt=s=>db.prepare(s);
      // Separate indexed ranges so a backlog does not require a transcript scan.
      const recent=(by,limit)=>stmt('SELECT * FROM inputs WHERE '+by+'seq<? UNION ALL SELECT * FROM inputs WHERE '+
        by+'seq>? AND reply_seq IS NOT NULL ORDER BY seq DESC LIMIT '+limit);
      const q={
        seen:stmt('SELECT 1 FROM inputs WHERE kind=? AND event_key=?'),
        add:stmt('INSERT INTO inputs(seq,kind,event_key,viewer,pos,bytes) VALUES(?,?,?,?,?,?)'),
        one:stmt('SELECT * FROM inputs WHERE seq=?'),
        finish:stmt('UPDATE inputs SET reply_seq=?, reply_pos=?, reply_bytes=? WHERE seq=?'),
        room:recent('',roomLimit), viewer:recent('viewer=? AND ',viewerLimit),
        completed:stmt('SELECT * FROM inputs WHERE reply_seq IS NOT NULL ORDER BY reply_seq DESC LIMIT '+roomLimit)
      };
      fd=openSync(join(dir,logName),'wx+',0o600);
      openRuns.add(dir);
      return {dir,db,fd,q,end:0,seq:0};
    }catch(e){try{if(fd!==undefined)closeSync(fd);}finally{db?.close();discard(dir);}throw e;}
  }
  function close(){
    if(!run)return;
    const {dir,db,fd}=run;run=null;
    try{closeSync(fd);}finally{try{db.close();}finally{openRuns.delete(dir);discard(dir);}}
  }
  function append(fields,index){
    const {fd,end}=run,seq=run.seq+1;
    const bytes=Buffer.from(JSON.stringify({id:seq,timestamp:Date.now(),...fields})+'\n');
    try{
      let n=0;while(n<bytes.length){
        const wrote=writeSync(fd,bytes,n,bytes.length-n,end+n);
        if(!wrote)throw Error('写入直播上下文失败');n+=wrote;
      }
      index(seq,end,bytes.length);
    }catch(e){ftruncateSync(fd,end);throw e;}
    run.end+=bytes.length;run.seq=seq;return seq;
  }
  function read(pos,length){
    const bytes=Buffer.allocUnsafe(length);
    let n=0;
    while(n<length){
      const got=readSync(run.fd,bytes,n,length-n,pos+n);
      if(!got)throw Error('本场直播上下文不完整');n+=got;
    }
    return JSON.parse(bytes.toString('utf8'));
  }
  function incoming({type,id,username,content,gift,count}){
    const {q}=run;
    if(q.seen.get(type,id))return null;
    return append({type,username,content,...(type==='gift'?{gift,count}:{})},
      (seq,pos,len)=>q.add.run(seq,type,id,username,pos,len));
  }
  function spoken(inputId,content){
    const row=run.q.one.get(inputId);
    if(!row||row.reply_seq!==null)return;
    append({type:'reply',username:'大肥鱼',content,replyTo:inputId,to:row.viewer},
      (seq,pos,len)=>run.q.finish.run(seq,pos,len,inputId));
  }
  function forReply(inputId){
    const {q}=run,here=q.one.get(inputId);
    if(!here)throw Error('当前消息不属于本场直播');
    // A queued question can be overtaken by a gift. Include that completed
    // pair, never newer waiting questions; do not confuse arrival with playback.
    const rows=new Map();
    for(const row of [...q.room.all(inputId,inputId),...q.viewer.all(here.viewer,inputId,here.viewer,inputId)])rows.set(row.seq,row);
    const history=[];
    for(const r of rows.values()){
      history.push(read(r.pos,r.bytes));
      if(r.reply_seq!==null)history.push(read(r.reply_pos,r.reply_bytes));
    }
    return {history:history.sort((a,b)=>a.id-b.id),current:read(here.pos,here.bytes)};
  }
  function forProgram(job,recent=[]){
    const history=[];
    for(const row of run.q.completed.all()){
      history.push(read(row.pos,row.bytes),read(row.reply_pos,row.reply_bytes));
    }
    return {history:history.sort((a,b)=>a.id-b.id),recent,
      current:{type:'program',username:'大肥鱼',content:job.text,program:job.program}};
  }
  function programSpoken(job,content){
    const id=incoming({type:'program',id:job.id,username:'大肥鱼',content:job.text});
    if(id!==null)spoken(id,content);
  }
  return {incoming,spoken,forReply,forProgram,programSpoken,reset(){close();run=open();},close};
}
