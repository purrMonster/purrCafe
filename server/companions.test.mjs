import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { companions, normalizeTally, tallyKey } from './companions.mjs';

// The shape of tabbyTally's GET /api/briefing (its ledger/src/tabby_ledger/briefing.py).
const tallyFixture={as_of:'2026-12-24',mail_fresh:true,balance:{now:5000000,lowest:1200000,lowest_on:'2026-12-31'},spent:{yesterday:0,week:45050,month:900000},
  due:[{name:'Rent',paise:2000000,on:'2026-12-23'},{name:'Renew licence',paise:null,on:'2026-12-24'}],limits:[{name:'Eating out',paise:300000,spent:310000,every:'month'}],needs_look:2};

test('tabbyTally numbers pass through unchanged, and late items are marked',()=> {
  const got=normalizeTally(tallyFixture);
  assert.deepEqual(got.balance,{now:5000000,lowest:1200000,lowestOn:'2026-12-31'});assert.deepEqual(got.spent,tallyFixture.spent);
  assert.deepEqual(got.due.map(item=>[item.amount,item.late]),[[2000000,true],[null,false]]);
  assert.deepEqual(got.limits[0],{name:'Eating out',limit:300000,spent:310000,every:'month'});assert.equal(got.currency,'INR');
});
test('an unknown balance and an unread mailbox stay unknown; a changed shape is refused',()=> {
  const got=normalizeTally({...tallyFixture,mail_fresh:null,balance:{now:null,lowest:null,lowest_on:null}});
  assert.equal(got.balance,null);assert.equal(got.mailFresh,null);
  assert.throws(()=>normalizeTally({...tallyFixture,spent:{yesterday:0,week:1.5,month:0}}));
  assert.throws(()=>normalizeTally({...tallyFixture,balance:{now:'5',lowest:0,lowest_on:'2026-12-31'}}));
  assert.throws(()=>normalizeTally({...tallyFixture,as_of:'yesterday'}));
});
test('only something that looks like a briefing key is accepted',()=> {
  assert.equal(tallyKey(` tally_${'a'.repeat(43)}\n`),`tally_${'a'.repeat(43)}`);
  for(const value of ['tally_short','other_'+'a'.repeat(43),`tally_${'a'.repeat(30)} x`,null,{}]) assert.equal(tallyKey(value),null);
});
test('each person’s money is cached apart, a refused key is named, and the briefing is asked once',async()=> {
  let briefings=0;
  const upstream=http.createServer((request,response)=> {
    const auth=request.headers.authorization;response.setHeader('Content-Type','application/json');
    if(request.url==='/v1/briefing/spoken' && auth==='Bearer speak') {briefings++;return response.end('{"speech":"It\'s Thursday. No tasks are due."}');}
    const month={'Bearer a':1,'Bearer b':2}[auth];
    if(request.url!=='/api/briefing' || !month) {response.statusCode=401;return response.end('{}');}
    response.end(JSON.stringify({...tallyFixture,spent:{yesterday:0,week:0,month}}));
  });
  upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
  const url=`http://127.0.0.1:${upstream.address().port}`;
  try {
    const apps=companions({tally:{url},luwak:{url,key:'speak'}});
    assert.equal((await apps.tally('alice','a')).data.spent.month,1);assert.equal((await apps.tally('bob','b')).data.spent.month,2);assert.equal((await apps.tally('alice','a')).data.spent.month,1);
    // A new key for the same person must not get the old key's answer.
    const refused=await apps.tally('alice','gone');assert.equal(refused.status,'unavailable');assert.match(refused.message,/no longer accepts/);
    assert.equal((await apps.briefing()).data.text,"It's Thursday. No tasks are due.");await apps.briefing();assert.equal(briefings,1);
    assert.equal((await companions({tally:{url},luwak:{url,key:'wrong'}}).briefing()).status,'unavailable');
    assert.equal((await companions({tally:{},luwak:{}}).briefing()).status,'not_configured');
  } finally {await new Promise(resolve=>{upstream.close(resolve);upstream.closeAllConnections();});}
});
