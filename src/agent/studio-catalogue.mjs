// Shared by the SDK registry and the embedded tool browser; no host capabilities here.
const string=(description,extra={})=>({type:'string',description,...extra});
const define=(name,label,description,properties={},required=Object.keys(properties))=>({
  label,definition:{name,description,parameters:{type:'object',properties,required,additionalProperties:false}}
});
const title=string('工程名称',{minLength:1,maxLength:120}),path=string('当前会话内 .md、.txt 或 .json 相对路径');
export const catalogue=[
  define('ds_live_get_status','直播状态','读取当前房间监控状态、队列数量、舞台连接、声线及回复模型就绪状态。没有观众原文。'),
  define('ds_live_get_resources','资源状态','检查角色、声库、浏览器及 DSH 资源是否就绪；不会触发下载。'),
  define('ds_live_get_autonomy','自主内容设置','读取自主内容的开启状态、当前间隔秒数和本机试播开关。'),
  define('ds_live_set_autonomy','调整自主内容','只修改明确给出的自主内容开关或间隔。设置页确认后保存并返回实际值。不用于开启本机试播。',{
    enabled:{type:'boolean',description:'是否启用自主内容'},intervalSeconds:{type:'integer',minimum:10,maximum:180,description:'空闲间隔（秒）'}
  },[]),
  define('ds_live_trial_comment','发送本机试播弹幕','仅在未连接直播间时，确认后把一条测试弹幕交给本机试播队列，不在抖音发送。回执表示入队，而非已经播完。',{
    text:string('试播弹幕原文',{minLength:1,maxLength:140}),user:string('显示昵称',{minLength:1,maxLength:32})
  },['text']),
  define('ds_live_list_projects','视频工程列表','列出视频工程的 ID、名称和成片数，不读取工程对话。'),
  define('ds_live_create_project','新建视频工程','按用户明确给出的名称新建空视频工程，不启动制作模型。',{title}),
  define('ds_live_rename_project','重命名视频工程','按确切工程 ID 改名，名称有歧义先询问；不会删除或制作视频。',{id:string('列表返回的完整工程 ID'),title}),
  define('ds_workspace_files','会话文件','列出本次对话自己保存的文字文档。'),
  define('ds_workspace_read','读取会话文档','读取本次对话的一个文字文档。',{path}),
  define('ds_workspace_save','保存会话文档','在本次对话保存或更新一份文字文档。不能读写其他目录。',{path,content:{type:'string',description:'完整正文'}})
];
