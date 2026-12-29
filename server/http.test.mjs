import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp,writeFile,rm,readFile,readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import http from 'node:http';
async function unusedPort() {const server=http.createServer();server.listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;await new Promise(resolve=>server.close(resolve));return port;}
async function launch(trusted,homeFile,dir,haUrl,extra={}) {
  const port=await unusedPort();
  const child=spawn(process.execPath,['server/index.mjs'],{env:{...process.env,NODE_ENV:'production',HOST:'127.0.0.1',PORT:String(port),PUBLIC_ORIGIN:'https://dashboard.example',APP_ENCRYPTION_KEY:'ab'.repeat(32),AUTH_TRUSTED_PROXY_CIDRS:trusted,HA_ENTITIES_FILE:homeFile,DATA_DIR:dir,HA_URL:haUrl,HA_TOKEN:'fixture-token',ACTUAL_SERVER_URL:'',ACTUAL_SYNC_ID:'',ACTUAL_PASSWORD:'',ACTUAL_SESSION_TOKEN:'',GATUS_URL:'',DOMAIN:'',MAIL_IMAP_HOST:'',BUDGET_CURRENCY:'',SERVICES_FILE:join(dir,'missing-services.json'),TALLY_URL:'',LUWAK_URL:'',LUWAK_SPEAK_KEY:'',LUWAK_WALL:'',...extra},stdio:['ignore','pipe','pipe']});
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Server startup timed out')),10000);child.stdout.once('data',()=>{clearTimeout(timer);resolve();});child.once('exit',()=>{clearTimeout(timer);reject(new Error('Server exited during startup'));});});
  return {child,url:`http://127.0.0.1:${port}`};
}
test('HTTP routes enforce proxy trust, wall privacy, CSRF and real control allowlists',async()=> {
  const dir=await mkdtemp(join(tmpdir(),'purrbrews-http-')),homeFile=join(dir,'home.json');
  let commands=0;
  const upstream=http.createServer((request,response)=>{response.setHeader('Content-Type','application/json');if(request.url==='/api/states') response.end(JSON.stringify([{entity_id:'light.room',state:'on',attributes:{secret:'not-exposed'},last_updated:new Date().toISOString()}]));else {commands++;response.end('[]');}});
  upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
  await writeFile(homeFile,JSON.stringify([{id:'light.room',label:'Room',actions:['turn_on','turn_off'],wall:true,wallControl:false}]));
  let live,untrusted;
  const household={'Remote-User':'alice','Remote-Groups':'purrbrews_household'};
  const wall={'Remote-User':'display','Remote-Groups':'purrbrews_wall_display'};
  try {
    const haUrl=`http://127.0.0.1:${upstream.address().port}`;
    live=await launch('127.0.0.1/32',homeFile,dir,haUrl);
    assert.equal((await fetch(`${live.url}/api/session`)).status,401);
    const overview=await (await fetch(`${live.url}/api/overview`,{headers:household})).json();
    assert.equal(overview.home.data[0].state,'on');assert.equal(overview.home.data[0].attributes,undefined);
    const display=await (await fetch(`${live.url}/api/overview`,{headers:wall})).json();assert.deepEqual(display.services,[]);assert.deepEqual(display.home.data[0].actions,[]);
    for(const path of ['/money','/inbox','/machines','/apps','/settings','/api/mail','/api/mail/account']) assert.equal((await fetch(`${live.url}${path}`,{headers:wall})).status,403);
    const commandHeaders={...household,Origin:'https://dashboard.example','Content-Type':'application/json','X-Purrbrews-Intent':'dashboard'};
    assert.equal((await fetch(`${live.url}/api/home/control`,{method:'POST',headers:{...commandHeaders,Origin:'https://other.example'},body:JSON.stringify({id:'light.room',action:'turn_off'})})).status,403);
    assert.equal((await fetch(`${live.url}/api/home/control`,{method:'POST',headers:commandHeaders,body:JSON.stringify({id:'light.other',action:'turn_off'})})).status,403);
    assert.equal((await fetch(`${live.url}/api/home/control`,{method:'POST',headers:commandHeaders,body:JSON.stringify({id:'light.room',action:'turn_off'})})).status,200);assert.equal(commands,1);
    assert.equal((await fetch(`${live.url}/.env`,{headers:household})).status,404);
    // Everything the page asks for must be on the list of files the server gives out.
    const files=['/','/money','/inbox','/machines','/apps','/settings','/wall','/app.js','/app.css'],seen=new Set();
    for(const path of files) {
      if(seen.has(path)) continue;seen.add(path);
      const response=await fetch(`${live.url}${path}`,{headers:household});assert.equal(response.status,200,path);
      const text=Buffer.from(await response.arrayBuffer()).toString('utf8');
      if(path.endsWith('.woff2')) assert.equal(response.headers.get('content-type'),'font/woff2');
      else if(!path.endsWith('.svg')) files.push(...[...text.matchAll(/\/(?:fonts\/)?[\w-]+\.(?:css|js|svg|woff2)\b/g)].map(match=>match[0]));
    }
    for(const path of ['/icons.svg','/fonts/figtree-latin.woff2','/fonts/figtree-latin-ext.woff2']) assert.ok(seen.has(path),path);
    const icons=await (await fetch(`${live.url}/icons.svg`,{headers:household})).text();
    for(const [,name] of (await readFile('app/index.html','utf8')).matchAll(/icons\.svg#([\w-]+)/g)) assert.ok(icons.includes(`id="${name}"`),name);
    assert.equal((await (await fetch(`${live.url}/api/mail`,{headers:household})).json()).status,'not_configured');
    assert.deepEqual(overview.services,[]);
    untrusted=await launch('192.0.2.1/32',homeFile,dir,haUrl);
    assert.equal((await fetch(`${untrusted.url}/api/session`,{headers:household})).status,401);assert.equal((await fetch(`${untrusted.url}/healthz`)).status,200);
  } finally {
    const children=[live?.child,untrusted?.child].filter(Boolean);const exits=children.map(child=>once(child,'exit'));children.forEach(child=>child.kill());await Promise.all(exits);await new Promise(resolve=>upstream.close(resolve));await rm(dir,{recursive:true,force:true});
  }
});
test('money stays with its person, the briefing with admins, and the wall gets it only when switched on',async()=> {
  const dir=await mkdtemp(join(tmpdir(),'purrbrews-apps-')),key=`tally_${'k'.repeat(43)}`;
  const upstream=http.createServer((request,response)=> {
    response.setHeader('Content-Type','application/json');
    if(request.url==='/v1/briefing/spoken') return response.end('{"speech":"No tasks are due."}');
    if(request.headers.authorization!==`Bearer ${key}`) {response.statusCode=401;return response.end('{}');}
    response.end(JSON.stringify({as_of:'2026-12-24',mail_fresh:true,balance:{now:null},spent:{yesterday:1,week:2,month:3},due:[],limits:[],needs_look:0}));
  });
  upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
  const url=`http://127.0.0.1:${upstream.address().port}`,settings={TALLY_URL:url,LUWAK_URL:url,LUWAK_SPEAK_KEY:'speak'};
  const as=(user,group)=>({'Remote-User':user,'Remote-Groups':group,Origin:'https://dashboard.example','Content-Type':'application/json','X-Purrbrews-Intent':'dashboard'});
  const alice=as('alice','purrbrews_household'),bob=as('bob','purrbrews_household'),admin=as('root','purrbrews_admins'),wall=as('display','purrbrews_wall_display');
  const children=[];
  try {
    const quiet=await launch('127.0.0.1/32',join(dir,'none.json'),dir,'',settings);children.push(quiet.child);
    const get=async(server,path,headers)=>{const response=await fetch(`${server.url}${path}`,{headers});return {code:response.status,body:await response.json()};};
    const connect=value=>fetch(`${quiet.url}/api/tally/account`,{method:'POST',headers:alice,body:JSON.stringify({key:value})});
    assert.equal((await connect('hello')).status,400);assert.equal((await connect(`tally_${'x'.repeat(43)}`)).status,422);
    assert.equal((await get(quiet,'/api/tally/account',alice)).body.connected,false);
    assert.equal((await connect(key)).status,200);
    const [file]=await readdir(join(dir,'tally'));assert.ok(!(await readFile(join(dir,'tally',file),'utf8')).includes(key));
    assert.equal((await get(quiet,'/api/tally',alice)).body.data.spent.month,3);
    assert.equal((await get(quiet,'/api/tally',bob)).body.status,'not_configured');
    for(const path of ['/api/tally','/api/tally/account','/api/briefing']) assert.equal((await get(quiet,path,wall)).code,403);
    assert.equal((await fetch(`${quiet.url}/api/tally/account`,{method:'POST',headers:wall,body:JSON.stringify({key})})).status,403);
    assert.equal((await get(quiet,'/api/briefing',alice)).code,403);assert.equal((await get(quiet,'/api/briefing',admin)).body.data.text,'No tasks are due.');
    assert.equal((await get(quiet,'/api/briefing?wall=1',admin)).code,403);
    assert.equal((await fetch(`${quiet.url}/api/tally/account`,{method:'DELETE',headers:alice,body:'{}'})).status,200);
    assert.equal((await get(quiet,'/api/tally',alice)).body.status,'not_configured');
    const shown=await launch('127.0.0.1/32',join(dir,'none.json'),dir,'',{...settings,LUWAK_WALL:'true'});children.push(shown.child);
    assert.equal((await get(shown,'/api/briefing',wall)).body.data.text,'No tasks are due.');assert.equal((await get(shown,'/api/session',wall)).body.wallBriefing,true);
  } finally {
    const exits=children.map(child=>once(child,'exit'));children.forEach(child=>child.kill());await Promise.all(exits);
    await new Promise(resolve=>{upstream.close(resolve);upstream.closeAllConnections();});await rm(dir,{recursive:true,force:true});
  }
});
