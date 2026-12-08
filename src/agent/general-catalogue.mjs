// Public SDK/UI definitions: importing this module never grants filesystem access.
const string=(description,maxLength,extra={})=>({type:'string',description,maxLength,...extra});
const path=string('已打开工作区内以 / 分隔的相对路径。',1200);
const define=(name,label,description,properties,required=Object.keys(properties))=>({label,definition:{name,description,parameters:{type:'object',properties,required,additionalProperties:false}}});
export const generalTools=[
  define('ds_general_list','浏览目录','列出当前目录的文件及子目录；不递归，不展示凭据或链接。',{path},[]),
  define('ds_general_read','读取工程文件','按 UTF-8 读取普通文本，可指定起始行。',{path,startLine:{type:'integer',minimum:1,maximum:1000000}},['path']),
  define('ds_general_search','搜索工程','在指定目录递归查找字面字符串，返回相对路径、行号和片段。',{query:string('查找的文字，不是正则表达式。',256,{minLength:1}),path},['query']),
  define('ds_general_write','写入工程文件','新建或完整替换一个文本文件；展示差异并等待本人单次批准。',{path,content:string('完整 UTF-8 正文。',131072)}),
  define('ds_general_edit','编辑工程文件','将文件内唯一匹配的原文替换为新内容，展示差异并等待本人单次批准。',{path,oldText:string('须唯一匹配的原文。',131072,{minLength:1}),newText:string('对应替换内容。',131072)}),
  define('ds_general_terminal','运行终端命令','在所选目录运行一条已由用户审阅并批准的命令。macOS 使用 sh，Windows 使用 cmd；这是真实本机终端，不是文件沙箱。',{command:string('待确认的完整单行命令。',4096,{minLength:1}),cwd:path},['command'])
];
