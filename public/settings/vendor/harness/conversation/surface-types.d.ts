import type {ComponentType,ReactNode} from 'react';
export type Translate<K extends string=string>=(key:K, fields?:Record<string, unknown>)=>string;
export type InputZone={session:unknown,input:unknown};
export type ChatNode={location:{kind:string,turn:any},data:any};
export type ChatNodeViewProps<T extends string>={node:ChatNode,turnProcess:{open:boolean,hasContent:boolean,foldable:boolean,setOpen:(open:boolean)=>void},t:Translate};
export type ConversationViewsProps={renderSlot:(slot:string,props:any,fallback?:any)=>ReactNode};
export type ConversationContentProps=ConversationViewsProps & {sessionId?:string,headline?:string,phase:string,variant:string,hero:boolean,t:Translate,moveDraft:()=>void,onWorkspaceSelected:(id:string,moveDraft:()=>void)=>Promise<void>,useFactorySlot:(name:string,fallback:any)=>ComponentType<any>,renderSlotChain:(slot:string,props:any,options:any)=>ReactNode,useSession:Selector,useSessions:Selector,useWorkspaces:Selector,useInput:Selector,useComposerBlock:Selector,useSessionStatus:Selector};
type Selector=<T>(select:(state:any)=>T)=>T;
