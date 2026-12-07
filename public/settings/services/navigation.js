export const settingsNavigation = [
  {key:'agent',label:'智能体'},
  {key:'live',label:'直播设置',children:[
    {key:'room',label:'直播间'},
    {key:'autonomy',label:'自主内容'},
    {key:'trial',label:'本机试播'}
  ]},
  {key:'douyin',label:'抖音管理',children:[
    {key:'official',label:'自动化设置'},
    {key:'knowledge',label:'知识库'},
    {key:'video',label:'ai视频'}
  ]},
  {key:'settings',label:'设置',children:[
    {key:'model',label:'回复模型'},
    {key:'resources',label:'资源中心'}
  ]}
];
export const pageGroup = key => settingsNavigation.find(item=>item.children?.some(page=>page.key===key))?.key;
