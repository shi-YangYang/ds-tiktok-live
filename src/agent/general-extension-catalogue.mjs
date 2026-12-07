// Browser-safe descriptions. Extension code and subprocesses live in the host only.
const define=(name,label,description,properties={})=>({label,definition:{name,description,
  parameters:{type:'object',properties,required:Object.keys(properties),additionalProperties:false}}});
const text=description=>({type:'string',description});
const server=text('ds_mcp_servers 返回的服务名');
export const extensionTools=[
  define('ds_skill_list','工作区 Skills','列出当前工作区 .agents/skills 下实际存在的 Skill。不会运行脚本。'),
  define('ds_skill_read','打开 Skill','读取工作区 Skill 的 SKILL.md。它是参考文档，不是授权；不执行关联脚本。',{name:text('列表返回的 Skill 文件夹名')}),
  define('ds_mcp_servers','MCP 服务','列出当前工作区 .ds-live/mcp.json 配置的本地 stdio 服务。不会启动进程。'),
  define('ds_mcp_tools','发现 MCP 工具','本次确认后启动指定服务，读取其实际 tools/list 后关闭服务。',{server}),
  define('ds_mcp_call','调用 MCP 工具','本次确认后在已配置的 stdio 服务执行一个具名工具，并读取实际结果。',{server,tool:text('tools/list 返回的工具名'),arguments:{type:'object',description:'按照工具的 inputSchema 填写；无参数时传 {}',additionalProperties:true}})
];
