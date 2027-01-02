import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import worker from './worker.mjs';

const origin='https://house-lab-ais.example.workers.dev';
const read=(env={},path='/',method='GET')=>worker.fetch(new Request(origin+path,{method}),env);

test('bootstrap shows the exact HTTPS callback and does not request secrets',async()=>{
 const page=await read();
 assert.equal(page.status,200);
 assert.equal(page.headers.get('Cache-Control'),'no-store');
 const html=await page.text();
 assert.ok(html.includes(origin+'/callback'));
 assert.doesNotMatch(html,/<form|fetch\(|XMLHttpRequest|localStorage|sessionStorage/);
 const [,nonce,code]=html.match(/<script nonce="([^"]+)">([\s\S]+?)<\/script>/);
 assert.ok(page.headers.get('Content-Security-Policy').includes("script-src 'nonce-"+nonce+"'"));
 const button={id:'generate'},values=[];
 runInNewContext(code,{crypto,document:{querySelectorAll:()=>[button],querySelector:()=>({})},navigator:{clipboard:{writeText:s=>values.push(s)}}});
 await button.onclick();
 await button.onclick();
 assert.match(values[0],/^[a-f0-9]{64}$/);
 assert.equal(values[0],values[1]);
});
test('no public activation endpoint, no banking before provision, no bootstrap after activation',async()=>{
 for(const env of [{DATA_KEY:'secret'},{PRIVATE_KEY:'secret'},{ORIGIN:origin,PRIVATE_KEY:'secret',DATA_KEY:'secret',PAIR_HASH:'hash',APP_ID:'id',MODE:'PERSONAL_FREE_AIS'}]){
  const res=await read(env);
  assert.ok(res.status>=400);
  assert.ok(!(await res.text()).includes('secret'));
 }
 assert.equal((await read({},'/','POST')).status,404);
 assert.equal((await read({},'/v1','POST')).status,404);
 assert.equal((await read({},'/callback')).status,404);
 assert.equal((await worker.fetch(new Request('https://example.org/'),{})).status,404);
});
