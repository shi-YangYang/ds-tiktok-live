import React from 'react';

// Render the headings, tables, fences and inline code used by the bundled CLI reference.
// All field documentation stays text: no HTML insertion or external resource loading.
const inline=s=>s.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/g).map((part,i)=>
  part.startsWith('`')&&part.endsWith('`')&&part.length>2?<code key={i}>{part.slice(1,-1)}</code>:
  part.startsWith('**')&&part.endsWith('**')&&part.length>4?<strong key={i}>{part.slice(2,-2)}</strong>:part);
const cells=line=>line.trim().replace(/^\||\|$/g,'').split('|').map(v=>v.trim());
export function OfficialSchema({text}){
  const lines=(text||'请按官方命令文档填写完整请求对象。').split(/\r?\n/),blocks=[];
  for(let i=0;i<lines.length;){
    const key=i,line=lines[i++];if(!line.trim())continue;
    if(line.startsWith('```')){
      const code=[];while(i<lines.length&&!lines[i].startsWith('```'))code.push(lines[i++]);i++;
      blocks.push(<pre key={key}><code>{code.join('\n')}</code></pre>);continue;
    }
    if(line.startsWith('|')&&lines[i]?.startsWith('|')&&cells(lines[i]).every(c=>/^:?-{3,}:?$/.test(c))){
      i++;const rows=[];while(i<lines.length&&lines[i].startsWith('|'))rows.push(cells(lines[i++]));
      blocks.push(<div key={key} className="official-table-scroll"><table><thead><tr>{cells(line).map((v,j)=><th scope="col" key={j}>{inline(v)}</th>)}</tr></thead><tbody>{rows.map((r,n)=><tr key={n}>{r.map((v,j)=><td key={j}>{inline(v)}</td>)}</tr>)}</tbody></table></div>);continue;
    }
    const h=/^#{1,6}\s+(.+)/.exec(line);
    blocks.push(h?<h4 key={key}>{inline(h[1])}</h4>:<p key={key}>{inline(line)}</p>);
  }
  return <div className="official-schema">{blocks}</div>;
}
