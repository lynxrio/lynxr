import {routeAuthLink} from '../src/auth-link';
// Keep one-use Auth codes out of router history, screen parameters and analytics.
export function redirectSystemPath({path}:{path:string;initial:boolean}){return routeAuthLink(path);}
