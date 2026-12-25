// A library tab with nothing in it yet says so here, so the lynxr in the corner can look around for it.
let title:string|null=null,told:string|null=null;
const listeners=new Set<(empty:boolean)=>void>();
/** For as long as an empty tab is on the page. Coming back from a refresh is not a new one. */
export function emptyTab(name:string){
 title=name;
 if(told!==name){told=name;listeners.forEach(f=>f(true));}
 // The next tab may be empty too, so this waits to see.
 return()=>{if(title===name)title=null;setTimeout(()=>{if(title===null)listeners.forEach(f=>f(false));},0);};
}
export const isEmpty=()=>title!==null;
export function onEmpty(f:(empty:boolean)=>void){listeners.add(f);return()=>{listeners.delete(f);};}
