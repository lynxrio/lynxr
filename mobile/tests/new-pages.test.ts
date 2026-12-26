import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
// The bar's own logic, with just enough of react-native under it. Animations never land here, the way they don't when signing out takes the screen away under them.
class Value{now:number;constructor(v:number){this.now=v;}setValue(v:number){this.now=v;}stopAnimation(){}interpolate(){return this;}}
const native={Animated:{Value,timing:()=>({start(){}})},Dimensions:{get:()=>({width:400,height:800})},AccessibilityInfo:{isScreenReaderEnabled:async()=>false,addEventListener(){}}};
const loader=Module as unknown as {_load:(name:string,...rest:unknown[])=>unknown},load=loader._load;
loader._load=(name,...rest)=>name==='react-native'?native:name.endsWith('/motion')?{settle:(n:number)=>n}:load(name,...rest);
const at=(v:unknown)=>(v as Value).now;
test('home opens with the bar up and lynxr in the middle, wherever the last person signed out',async()=>{
 const {across,setPage,startPages}=await import('../src/redesign/pages'),{isTucked,scrollStart,scrolled,tuck}=await import('../src/redesign/tuck');
 // At the bottom of profile, with the bar tucked away.
 setPage('profile');across.setValue(1600);scrollStart();scrolled(500,900);
 assert.equal(at(tuck),1);assert.equal(isTucked(),true);
 // Signed out: the bar's way back up is cut off, and nothing moves the pages.
 setPage('home');
 assert.equal(at(tuck),1);assert.equal(at(across),1600);
 startPages(400);
 assert.equal(at(across),0);assert.equal(at(tuck),0);assert.equal(isTucked(),false);
 // The next person's first scroll starts from the top.
 scrollStart();scrolled(65,900);assert.equal(at(tuck),0.5);
});
test('pages made for another address start on that page',async()=>{
 const {across,setPage,startPages}=await import('../src/redesign/pages');
 setPage('library');startPages(400);assert.equal(at(across),400);setPage('home');
});
test('the way back from the editor is the page they were on, however they got there',async()=>{
 const {jumpTo,openPage,setPage,slideTo,beforeEditor}=await import('../src/redesign/pages'),was=beforeEditor;
 setPage('profile');jumpTo('editor');assert.equal(was(),'profile');
 setPage('editor');assert.equal(was(),'profile');
 slideTo('teleprompter');slideTo('editor');assert.equal(was(),'teleprompter');
 setPage('library');openPage({dismissTo(){}} as never,'editor');assert.equal(was(),'library');
 openPage({dismissTo(){}} as never,'editor');assert.equal(was(),'library');setPage('home');
});
