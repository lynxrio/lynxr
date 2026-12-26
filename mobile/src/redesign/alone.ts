let stopLast:(()=>void)|null=null;
/** One sound at a time: starting one stops whichever was playing, also in another list on the same page. */
export function alone(stop:()=>void):()=>void{
 const before=stopLast;stopLast=stop;before?.();
 return()=>{if(stopLast===stop)stopLast=null;};
}
