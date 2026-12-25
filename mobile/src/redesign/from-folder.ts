import {useNavigation} from 'expo-router';
/** Whether this page was opened from a folder. Going back then returns to that folder. */
export function useFromFolder(){const nav=useNavigation();return()=>{const s=nav.getState();return !!s&&s.index>0&&s.routes[s.index-1]?.name==='folder';};}
