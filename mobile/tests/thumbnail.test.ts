import test from 'node:test';
import assert from 'node:assert/strict';
import {instagramPicture,pictures,tiktokPicture} from '../src/thumbnail';
const cover='https://p16-common-sign.tiktokcdn-us.com/a~origin.image?x-expires=1&x-signature=b%3D',link='https://www.tiktok.com/@someone/video/7000000000000000001';
const page=(scope:string,video:unknown)=>`<html><script id="other">{}</script><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify({__DEFAULT_SCOPE__:{[scope]:{itemInfo:{itemStruct:{video}}}}}).replace(/\//g,'\\u002F')}</script></html>`;
test('an instagram link names its own picture',()=>{
 assert.equal(instagramPicture('https://www.instagram.com/reel/SAMPLE-_1/'),'https://www.instagram.com/p/SAMPLE-_1/media/?size=l');
 assert.equal(instagramPicture(link),null);assert.equal(instagramPicture('https://www.instagram.com.evil.test/reel/a/'),null);
});
test('a tiktok page names it, on a phone and on a computer, and nothing else is taken for one',()=>{
 for(const scope of ['webapp.video-detail','webapp.reflow.video.detail'])assert.equal(tiktokPicture(page(scope,{cover})),cover);
 assert.equal(tiktokPicture(page('webapp.video-detail',{cover:'',originCover:cover})),cover);
 for(const bad of ['','<html>',page('webapp.video-detail',{}),page('webapp.video-detail',undefined),page('webapp.video-detail',{cover:'https://tiktokcdn-us.com.evil.test/a'}),'<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">{no</script>'])assert.equal(tiktokPicture(bad),null);
});
test('a video is looked up once, a failed look is tried again, and only tiktok is asked',async()=>{
 let asked=0,works=false;const p=pictures(async()=>{asked++;if(!works)throw new Error('no wifi');return new Response(page('webapp.video-detail',{cover}));});
 assert.equal(await p.find(link),null);assert.equal(p.now(link),null);works=true;
 assert.deepEqual(await Promise.all([p.find(link),p.find(link)]),[cover,cover]);assert.equal(asked,2);
 assert.equal(await p.find(link),cover);assert.equal(p.now(link),cover);assert.equal(asked,2);
 p.forget(link);assert.equal(p.now(link),null);assert.equal(await p.find(link),cover);assert.equal(asked,3);
 assert.equal(await p.find('https://example.test/a'),null);assert.equal(asked,3);
 assert.match((await p.find('https://www.instagram.com/reel/SAMPLE1/'))!,/media/);assert.equal(asked,3);
});
