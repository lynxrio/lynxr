/** Convert a saved reading-pace estimate using the actual laid-out text height.
 * Padding and viewport height are deliberately excluded; changing text size or
 * wrapping must change pixels/sec without changing the estimated words/minute.
 */
export function prompterPixelsPerSecond(wpm:number,words:number,textHeight:number):number{
 if(!Number.isFinite(wpm)||wpm<60||wpm>240||!Number.isSafeInteger(words)||words<=0||!Number.isFinite(textHeight)||textHeight<=0)return 0;
 return textHeight/words*wpm/60;
}
