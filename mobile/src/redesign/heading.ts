import type {Page} from './pages';
/** Said the moment a page is chosen, while it is still sliding in, so whatever goes with that page can start right away. */
let hear:((to:Page)=>void)|null=null;
export const headTo=(to:Page)=>hear?.(to);
export function onHead(f:(to:Page)=>void){hear=f;return()=>{if(hear===f)hear=null;};}
