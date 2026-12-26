/** Whether they pressed sign out themselves. When the session ends any other way, the sign-in page says so. */
let mine=false,ended=false;
export const leaving=(on:boolean)=>{mine=on;};
export const sessionEnded=()=>{if(!mine)ended=true;mine=false;};
export function whySignedOut(){const was=ended;ended=false;return was?'You were signed out. Sign in again. Your videos are still on this phone.':null;}
