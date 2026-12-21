export type SourceAction='saved'|'dismissed'|null;
export function sourceState(data:object,id:string):SourceAction;
export function setSourceState<T extends object>(data:T,id:string,state:SourceAction,now:string):T;
export function addSource<T extends object>(data:T,input:{id:string;url:string},now:string):{data:T;id:string;created:boolean};
