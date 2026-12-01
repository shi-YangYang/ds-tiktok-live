const $=s=>document.querySelector(s);
async function post(path,data){const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}),j=await r.json();if(!r.ok)throw Error(j.error);return j;}
const events=new EventSource('/events');events.onmessage=e=>{const s=JSON.parse(e.data);
  $('#state').textContent=s.room.detail+(s.room.received?' · 已读 '+s.room.received+' 条':'');$('#brain').textContent=s.brain.label;$('#voice').textContent=(s.voice?.label||'播音')+' · '+({ready:'就绪',loading:'加载中',error:'未就绪'}[s.voice?.phase]||'等待');$('#counts').textContent='已播 '+s.counts.answered+' · 待播 '+s.pending;
  $('#off').hidden=s.room.phase==='local';$('#trial button').disabled=s.room.phase!=='local';$('#room button').disabled=s.room.phase==='opening';if(s.problem||s.voice?.problem)$('#feedback').textContent=s.problem||s.voice.problem;
};events.onerror=()=>{$('#state').textContent='与本机电台断开，正在重连';};
$('#room').onsubmit=async e=>{e.preventDefault();try{await post('/api/connect',{url:$('#url').value});$('#feedback').textContent='已打开专用弹幕窗口。';}catch(e){$('#feedback').textContent=e.message;}};
$('#off').onclick=async()=>{try{await post('/api/disconnect',{});$('#feedback').textContent='已回到本地试播。';}catch(e){$('#feedback').textContent=e.message;}};
$('#trial').onsubmit=async e=>{e.preventDefault();try{await post('/api/trial',{user:$('#name').value,text:$('#msg').value});$('#msg').value='';$('#feedback').textContent='弹幕已送到大肥鱼，无需挑选。';}catch(e){$('#feedback').textContent=e.message;}};
