export const settingsNavigation = [
  {key:'live',label:'直播设置',children:[
    {key:'room',label:'直播间'},
    {key:'autonomy',label:'自主内容'},
    {key:'trial',label:'本机试播'}
  ]},
  {key:'douyin',label:'抖音连接',children:[
    {key:'official',label:'抖音cli'},
    {key:'video',label:'ai视频'}
  ]},
  {key:'agent',label:'Agent 聊天'},
  {key:'settings',label:'设置',children:[
    {key:'model',label:'回复模型'},
    {key:'resources',label:'资源中心'}
  ]}
];
export const pageGroup = key => settingsNavigation.find(item=>item.children?.some(page=>page.key===key))?.key;
