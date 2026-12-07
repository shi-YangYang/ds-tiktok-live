// These are the preset IDs composed by the pinned DSH sdk/base profile.
export const studioPermission=Object.freeze({defaultPreset:'workspace-write',options:Object.freeze(['read-only','workspace-write','danger-full-access'])});

export function requirePreset(preset,confirmed,previous){
  if(!studioPermission.options.includes(preset))throw Error('不支持的会话权限。');
  if(preset==='danger-full-access'&&previous!==preset&&confirmed!==true)throw Error('需要手动确认完全权限。');
  return preset;
}

// Product tools execute in the ds-live host, not inside the native Harness sandbox.
// Unknown/new tools default to non-read-only. All tools remain in the catalogue.
const reads=new Set([
  'ds_live_get_status','ds_live_get_resources','ds_live_get_autonomy','ds_live_list_projects',
  'ds_workspace_files','ds_workspace_read','ds_general_list','ds_general_read','ds_general_search',
  'ds_skill_list','ds_skill_read','ds_mcp_servers','ds_project_list','ds_project_read',
  'ds_skill_search','ds_skill_inspect','ds_video_skill_read','ds_mcp_list'
]);
export const readonlyHostAllows=name=>reads.has(name);
