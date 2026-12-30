const app=document.querySelector('#app'), drawer=document.querySelector('#drawer'), drawerContent=document.querySelector('#drawer-content');
const page=['wall','money','inbox','machines','apps','settings'].find(name=>location.pathname===`/${name}`) || 'home';
document.body.dataset.page=page;
// The look follows the device. A choice saved by an older version no longer counts.
try {localStorage.removeItem('purrbrews-theme');} catch {}
let session, snapshot, mail, tally, briefing, sideLoading=false, loading=false, notificationTimer, messageGeneration=0, searchText='', shownNeed='';
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const icon=name=>`<svg class="icon" aria-hidden="true"><use href="/icons.svg#${name}"/></svg>`;
const brand='<svg class="brand-mark" viewBox="0 0 34 34" aria-hidden="true"><path d="M4 28V5l8 5h10l8-5v23a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"/><path d="M11 21c0 4 6 4 6 0c0 4 6 4 6 0"/></svg><span>purrbrews</span>';
const sentence=value=>{const text=String(value??'').replace(/[-_]/g,' ');return text.charAt(0).toUpperCase()+text.slice(1);};
// Amounts arrive in hundredths. Whole amounts go without decimals; one odd amount brings them back for all.
function moneyFormat(currency,values) {
  const digits=values.some(value=>value%100)?2:0;
  const format=new Intl.NumberFormat(session?.locale || undefined,{style:'currency',currency,minimumFractionDigits:digits,maximumFractionDigits:digits});
  return value=>escape(format.format(value/100).replace('-','−'));
}
const mailLabel=()=>session?.mailProvider?`Your ${session.mailProvider} inbox`:'Your inbox';
const mailboxLabel=()=>session?.mailProvider?`Your ${session.mailProvider} mailbox`:'Your mailbox';
const clock={hour:'numeric',minute:'2-digit'};
function date(value,options={dateStyle:'medium',timeStyle:'short'}) {return value && Number.isFinite(new Date(value).getTime())?new Intl.DateTimeFormat(session?.locale || undefined,{timeZone:session?.timezone || undefined,...options}).format(new Date(value)):'Not checked';}
// Today's times need no date, and other days' dates need no time.
function when(value) {const day={dateStyle:'short'};return date(value,date(value,day)===date(new Date(),day)?clock:{day:'numeric',month:'short'});}
function notify(message) {const toast=document.querySelector('.toast');toast.textContent=message;clearTimeout(notificationTimer);notificationTimer=setTimeout(()=>toast.textContent='',6000);}
async function api(path,method='GET',body) {
  const response=await fetch(path,{method,credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(75000),headers:method==='GET'?{}:{'Content-Type':'application/json','X-Purrbrews-Intent':'dashboard'},body:body===undefined?undefined:JSON.stringify(body)});
  let data;try {data=await response.json();} catch {throw new Error('The server returned an unexpected response.');}
  if(!response.ok) throw new Error(data.error || 'Request failed.');return data;
}

// Shared pieces: a panel, its heading, and what it says when it has nothing to show.
function panel(id,title,source,origin,body,extra='') {
  const fresh=source?.updatedAt?`, ${escape(date(source.updatedAt,clock))}`:'';
  return `<section class="panel glass ${id}-panel" id="${id}" aria-labelledby="${id}-title"><header class="panel-head"><div><h2 id="${id}-title">${escape(title)}</h2>${origin?`<p class="origin">${escape(origin)}${fresh}</p>`:''}</div>${extra}</header>${body}</section>`;
}
// link: only for what a person can connect themselves. The rest is the administrator's, on the server.
function notice(source,link=false) {
  if(!source) return '<div class="skeleton skeleton-lines" role="status"><span class="sr-only">Loading…</span></div>';
  const down=source.status==='unavailable';
  return `<div class="notice ${down?'down':''}">${down?icon('warning'):''}<div><h3>${down?'Not available right now':'Not connected yet'}</h3><p>${escape(source.message)}</p>${link && !session.wallOnly?'<a class="text-link" href="/settings">Open settings</a>':''}</div></div>`;
}
const wallView=()=>page==='wall' || session.wallOnly;
function header() {
  const links=[['/','Home','home','house'],['/money','Money','money','wallet'],['/inbox','Inbox','inbox','envelope-simple'],['/machines','Machines','machines','hard-drives'],['/apps','Apps','apps','squares-four']];
  const unread=mail?.data?.unread;
  const count=key=>key==='inbox' && unread?` <span class="count">${unread}<span class="sr-only"> unread</span></span>`:'';
  // The wall shows no page links: they are for one person, and the wall is for everyone.
  return `<header class="topbar"><a class="brand" href="${session.wallOnly?'/wall':'/'}">${brand}</a>${wallView()?'':`<nav class="glass" aria-label="Pages">${links.map(([href,label,key,glyph])=>`<a class="nav-link" href="${href}" ${page===key?'aria-current="page"':''}>${icon(glyph)}<span>${label}${count(key)}</span></a>`).join('')}</nav><a class="icon-button glass" href="/settings" aria-label="Settings" ${page==='settings'?'aria-current="page"':''}>${icon('gear-six')}</a>`}</header>`;
}

// Home. A command shows at once and gives way to the real reading, which can take a while to catch up.
const pendingStates=new Map();
const expected={turn_on:'on',turn_off:'off',start:'cleaning',return_to_base:'returning'};
const buttons={turn_on:['On','turn on','on'],turn_off:['Off','turn off','off'],activate:['Run','run'],start:['Clean','start cleaning','cleaning'],return_to_base:['Dock','return to dock','docked']};
const weatherWords={partlycloudy:'Partly cloudy','clear-night':'Clear',sunny:'Sunny',cloudy:'Cloudy',fog:'Fog',hail:'Hail',lightning:'Thunder','lightning-rainy':'Thunderstorm',pouring:'Pouring rain',rainy:'Rain',snowy:'Snow','snowy-rainy':'Sleet',windy:'Windy','windy-variant':'Windy'};
const domain=item=>item.id.split('.')[0];
// What can be on or off is a window in the house. The wall gets some of them to look at only, without actions.
const isWindow=item=>['light','switch','fan','media_player'].includes(domain(item));
const isLight=item=>domain(item)==='light' || (domain(item)==='switch' && /\b(light|lamp)s?\b/i.test(item.label));
function stateOf(item) {
  const pending=pendingStates.get(item.id);
  if(pending && (pending.state===item.state || pending.until<Date.now())) pendingStates.delete(item.id);
  return pendingStates.get(item.id)?.state || item.state;
}
// "Bedroom light" already says where it is.
const place=item=>item.area && !item.label.toLowerCase().includes(item.area.toLowerCase())?`${escape(item.area)}, `:'';
const placeState=(item,state)=>{const text=item.available?state:'no signal',where=place(item);return where?`${where}${escape(text.replace(/[-_]/g,' '))}`:escape(sentence(text));};
const isOn=item=>item.available && !['off','standby','unavailable','unknown'].includes(stateOf(item));
// "Bedroom light" in the bedroom is just "Bedroom" under a window.
const windowName=item=>{const short=item.label.replace(/ lights?$/i,'');return item.area && short.toLowerCase()===item.area.toLowerCase()?short:item.label;};
function windowMarkup(item) {
  const on=isOn(item),state=item.available?on?'On':'Off':'No signal';
  const inside=`<span class="pane"></span><span><strong>${escape(windowName(item))}</strong>${state}</span>`,look=`window ${on?'lit':''} ${item.available?'':'lost'}`;
  if(!item.actions.includes('turn_on') || !item.actions.includes('turn_off')) return `<div class="${look}">${inside}</div>`;
  return `<button class="${look}" role="switch" aria-checked="${on}" data-key="${escape(item.id)}" data-control="${escape(item.id)}" data-action="${on?'turn_off':'turn_on'}" aria-label="${escape(item.label)}${place(item)?`, ${escape(item.area)}`:''}${item.available?'':', no signal'}" ${item.available?'':'disabled'}>${inside}</button>`;
}
// The cat is the house: a lit window is something that is on. It sleeps when everything was checked and nothing needs you.
function house(source,asleep) {
  const items=source?.data?.filter(isWindow) || [],rows=Math.ceil(items.length/4);
  // At most four windows on a floor, and the upper floors never wider than the lower ones.
  const floors=Array.from({length:rows},(_,at)=>items.slice(Math.floor(at*items.length/rows),Math.floor((at+1)*items.length/rows)));
  const eyes=asleep?'<path class="line" d="M170 118q14 13 28 0M282 118q14 13 28 0"/>':'<circle cx="185" cy="118" r="9"/><circle cx="295" cy="118" r="9"/>';
  return `<section class="house" aria-label="Lights and plugs"><svg class="tail" viewBox="0 0 90 260" aria-hidden="true"><path d="M0 236H34C72 236 74 190 58 160S42 70 66 34"/></svg><svg class="head" viewBox="0 0 480 176" aria-hidden="true"><path class="fur" d="M0 176V46Q2 2 40 20L140 66Q240 50 340 66L440 20Q478 2 480 46V176Z"/><path class="faint" d="M28 78V52q1-12 12-7l52 25M452 78V52q-1-12-12-7l-52 25M126 122l-52-8M126 138l-50 8M354 122l52-8M354 138l50 8"/>${eyes}<path class="line" d="M223 135q8.5 17 17 0q8.5 17 17 0"/></svg><div class="floors">${floors.length?floors.map(floor=>`<div class="floor">${floor.map(windowMarkup).join('')}</div>`).join(''):notice(source?.data?{message:'No lights or plugs are chosen for this screen.'}:source)}</div></section>`;
}
// The one answer on the home screen.
function statement(source) {
  const items=source?.data?.filter(isWindow) || [];
  if(!items.length) return greeting();
  const on=items.filter(isOn),lights=on.every(isLight);
  if(!on.length) return items.every(item=>item.available)?'All off':items.some(item=>item.available)?'None on':'No signal';
  return `${on.length} ${lights?'light':'thing'}${on.length===1?'':'s'} on`;
}
function outside(source) {
  const sky=source?.data?.find(item=>domain(item)==='weather' && item.available);
  if(!sky) return '';
  const words=(weatherWords[sky.state] || sentence(sky.state)).toLowerCase();
  return sky.reading?`, ${escape(sky.reading.temperature)}${escape(sky.reading.unit)} and ${escape(words)}`:`, ${escape(words)}`;
}
function deviceRow(item) {
  const state=stateOf(item),stateless=['script','scene'].includes(domain(item));
  const known=item.available;
  if(!item.actions.length) return row(escape(item.label),known?`${escape(item.unit?item.state:sentence(item.state))}${item.unit?`${/^[%°]/.test(item.unit)?'':'&nbsp;'}${escape(item.unit)}`:''}`:'No signal',place(item)?escape(item.area):'');
  const detail=stateless && known?(state==='on'?'Running':escape(item.area)):placeState(item,state);
  // Nothing to gain from "Dock" while it is docked.
  const useful=item.actions.filter(action=>!buttons[action][2] || state!==buttons[action][2]);
  return `<li class="row"><span><strong>${escape(item.label)}</strong><small>${detail}</small></span><span class="row-actions">${useful.map(action=>`<button class="button" data-key="${escape(item.id)} ${action}" data-control="${escape(item.id)}" data-action="${action}" aria-label="${escape(item.label)}: ${buttons[action][1]}" ${known?'':'disabled'}>${buttons[action][0]}</button>`).join('')}</span></li>`;
}
function aroundHouse(source) {
  const rest=source?.data?.filter(item=>!isWindow(item) && domain(item)!=='weather') || [];
  if(!rest.length) return '';
  rest.sort((a,b)=>Boolean(b.actions.length)-Boolean(a.actions.length));
  return panel('home','Around the house',source,'Home Assistant',`<ul class="rows">${rest.map(deviceRow).join('')}</ul>`);
}

// A plain calendar date, such as a due date: no time zone may move it to another day.
function calendarDay(value) {return escape(new Intl.DateTimeFormat(session?.locale || undefined,{timeZone:'UTC',day:'numeric',month:'short'}).format(new Date(`${value}T00:00:00Z`)));}
const monthName=value=>/^\d{4}-\d{2}$/.test(value)?new Intl.DateTimeFormat(session?.locale || undefined,{timeZone:'UTC',month:'long'}).format(new Date(`${value}-01T00:00:00Z`)):value;
const row=(label,value,detail='',tone='')=>`<li class="row ${tone}"><span><strong>${label}</strong>${detail?`<small>${detail}</small>`:''}</span><span class="amount">${value}</span></li>`;
const figure=(label,value,detail='')=>`<p class="figure-label">${label}</p><p class="figure">${value}</p>${detail?`<p class="figure-note">${detail}</p>`:''}`;
function budgetPanel(source) {
  const data=source?.data;
  if(!data) return panel('budget','Budget',source,'Actual Budget',notice(source));
  const listed=data.categories?.slice(0,5) || [];
  const cash=moneyFormat(data.currency,[data.available,data.assigned,data.activity,...listed.map(cat=>cat.available)]);
  return panel('budget','Budget',source,'Actual Budget',`<div class="budget-body"><div>${figure(`Left to spend in ${escape(monthName(data.month))}`,cash(data.available),`${cash(data.assigned)} assigned, ${cash(data.activity)} spent. Carryover and refunds are included.`)}</div>${listed.length && !wallView()?`<div><ul class="rows">${listed.map(cat=>row(escape(cat.name),cash(cat.available),cat.available<0?'Overspent':'',cat.available<0?'alert':'')).join('')}</ul><button class="text-link" data-key="budget-all" data-budget>Show all ${data.categories.length} envelopes</button></div>`:''}</div>`);
}
function tallyPanels() {
  const data=tally?.data;
  if(!data) return panel('money','Your money',tally,'tabbyTally, only you see this',notice(tally,true));
  const due=data.due.slice(0,8),limits=data.limits.slice(0,8);
  const cash=moneyFormat(data.currency,[...Object.values(data.spent),...due.map(item=>item.amount || 0),...limits.flatMap(item=>[item.spent,item.limit])]);
  const doubts=[data.mailFresh===null?'No bank mailbox is connected in tabbyTally, so only what was typed in counts.':data.mailFresh===false?'Bank emails were not read lately, so these numbers may be behind.':'',data.needsLook?`${data.needsLook} bank ${data.needsLook===1?'email needs':'emails need'} a look in tabbyTally.`:''].filter(Boolean);
  return panel('due','Due in the next 7 days',tally,'',due.length?`<ul class="rows">${due.map(item=>row(escape(item.name),item.amount===null?'':cash(item.amount),`${item.late?'Late, was due':'Due'} ${calendarDay(item.on)}`,item.late?'alert':'')).join('')}</ul>${data.due.length>8?`<p class="hint">and ${data.due.length-8} more</p>`:''}`:'<p class="hint">Nothing is due.</p>')
    +panel('spent','Spent',tally,'',`<ul class="rows">${[['Yesterday',data.spent.yesterday],['Since Monday',data.spent.week],['This month',data.spent.month]].map(([label,value])=>row(label,cash(value))).join('')}</ul>${doubts.map(text=>`<p class="doubt">${icon('warning')}<span>${escape(text)}</span></p>`).join('')}`)
    +(limits.length?panel('limits','Limits',tally,'',`<ul class="limits">${limits.map(item=>{const over=item.spent>item.limit;return `<li class="${over?'alert':''}"><div class="row"><span><strong>${escape(item.name)}</strong><small>${over?`${cash(item.spent-item.limit)} over`:`${cash(item.limit-item.spent)} left`}${item.every?` this ${escape(item.every)}`:''}</small></span><span class="amount">${cash(item.spent)} of ${cash(item.limit)}</span></div><progress max="${Math.max(1,item.limit)}" value="${Math.max(0,Math.min(item.spent,item.limit))}" aria-label="${escape(item.name)} limit used"></progress></li>`;}).join('')}</ul>`):'');
}
function moneyMarkup() {
  const data=tally?.data,own=session.tallyEnabled,shared=!own || snapshot.budget.status!=='not_configured';
  let head=pageHead('Money',own?'Only you see your own money.':'The household budget.');
  if(data) {
    const cash=moneyFormat(data.currency,[data.balance?.now || 0,data.balance?.lowest || 0,data.spent.month]);
    const from=`From tabbyTally at ${escape(date(tally.updatedAt,clock))}. Only you see this.`;
    head=data.balance?pageHead(cash(data.balance.now),data.balance.lowest<data.balance.now?`Lowest ahead is ${cash(data.balance.lowest)} on ${calendarDay(data.balance.lowestOn)}. ${from}`:from,'Balance now')
      :pageHead(cash(data.spent.month),`Type an account’s balance in tabbyTally to see what is left. ${from}`,'Spent this month');
  }
  return `${head}<div class="columns">${own?tallyPanels():''}${shared?budgetPanel(snapshot.budget):''}</div>`;
}
function dayName(value) {
  const day={dateStyle:'short'},same=offset=>date(value,day)===date(new Date(Date.now()-offset*86400000),day);
  return !value || !Number.isFinite(new Date(value).getTime())?'No date':same(0)?'Today':same(1)?'Yesterday':date(value,{weekday:'long',day:'numeric',month:'long'});
}
function messageRow(message) {
  return `<li><button class="message ${message.unread?'unread':''}" data-key="mail ${escape(message.id)}" data-message="${escape(message.id)}"><span class="sender">${escape(message.sender)}${message.unread?'<span class="sr-only">, unread</span>':''}</span><span class="subject">${escape(message.subject)}</span><time>${message.receivedAt?escape(date(message.receivedAt,clock)):''}</time></button></li>`;
}
function fleetPanel(source) {
  const words={up:'Online',down:'Offline',unknown:'Unknown'};
  return panel('machines','Machines',source,'Gatus',source?.data?`<ul class="rows">${source.data.map(item=>row(escape(item.name),`${item.state==='up'?'':icon('warning')}${words[item.state]}`,item.state==='up'?'':item.checkedAt?`Checked ${escape(when(item.checkedAt))}`:'Not checked',item.state==='down'?'alert':'')).join('')}</ul>`:notice(source));
}
const failedBackups=source=>source?.data?.filter(item=>['overdue','missing'].includes(item.state)) || [];
function backupPanel(source) {
  const items=source?.data;
  if(!items) return panel('backups','Backups',source,'Not verified',notice(source));
  const failing=failedBackups(source).length;
  const title=failing?`${failing} of ${items.length} backups ${failing===1?'needs':'need'} attention`:items.some(item=>item.state==='unknown')?'Backup status is incomplete':'Backups are up to date';
  const labels={current:'Up to date',overdue:'Overdue',missing:'Missing',unknown:'No recent check'};
  const checked=items.map(item=>item.checkedAt).filter(Boolean).sort().at(-1);
  const time=value=>escape(date(value,{day:'numeric',month:'short',...clock}));
  return panel('backups','Backups',null,title,`<ul class="rows">${items.map(item=>row(escape(item.name),item.backupAt?time(item.backupAt):'No backup time',labels[item.state],['overdue','missing'].includes(item.state)?'alert':'')).join('')}</ul><p class="hint">${checked?`Checked ${time(checked)}. `:''}This doesn’t test that a backup restores.</p>`);
}
function directory() {
  const groups=[...new Set(snapshot.services.map(item=>item.group))];
  const search=`<label class="search">${icon('magnifying-glass')}<span class="sr-only">Find an app</span><input id="service-search" type="search" placeholder="Find an app" value="${escape(searchText)}"></label>`;
  return `<header class="page-head"><h1>Apps</h1>${groups.length?search:''}</header><section class="panel glass apps-panel" aria-label="Apps">${groups.length?`<div class="app-groups">${groups.map(group=>`<section class="app-group"><h2>${escape(group)}</h2><ul>${snapshot.services.filter(item=>item.group===group).map(item=>`<li data-service="${escape(item.name)}">${item.url?`<a href="${escape(item.url)}" target="_blank" rel="noopener noreferrer">${escape(item.name)}${icon('arrow-up-right')}</a>`:`<span class="no-link">${escape(item.name)}<small>${escape(item.note || 'No web shortcut configured')}</small></span>`}</li>`).join('')}</ul></section>`).join('')}</div><p id="search-empty" class="hint" role="status" hidden>No apps match this search.</p>`:notice({message:'No apps are listed yet. The administrator adds them to services.json on the server.'})}</section>`;
}
function filterApps() {
  const query=searchText.trim().toLowerCase();let count=0;
  document.querySelectorAll('.app-group').forEach(group=>{let matches=0;group.querySelectorAll('[data-service]').forEach(item=>{const match=item.dataset.service.toLowerCase().includes(query);item.hidden=!match;if(match) matches++;});group.hidden=!matches;count+=matches;});
  const none=document.querySelector('#search-empty');if(none) none.hidden=count>0;
}

// What needs you, one at a time on the home screen. Null while money, which arrives after the page, is still on its way.
function needs() {
  if(session.tallyEnabled && !tally) return null;
  const found=[],money=tally?.data;
  const ledger=snapshot.services.find(item=>item.url && /tabby\s*tally/i.test(item.name))?.url;
  const toLedger=ledger?['Open tabbyTally',ledger]:['Open Money','/money'],toMachines=['Open Machines','/machines'];
  if(money) {
    const cash=(...values)=>{const format=moneyFormat(money.currency,values);return values.map(format);};
    for(const item of money.due.filter(item=>item.late)) {
      let detail='No amount is set.';
      if(item.amount!==null) {
        const left=money.balance?money.balance.now-item.amount:0,[amount,rest]=cash(item.amount,Math.abs(left));
        detail=`${amount}.${money.balance?left>=0?` Your balance covers it, with ${rest} left.`:` Your balance is ${rest} short.`:''}`;
      }
      found.push([`bill ${item.name} ${item.on}`,`${item.name} was due ${calendarDay(item.on)}`,detail,toLedger]);
    }
    for(const item of money.limits.filter(item=>item.spent>item.limit)) {
      const [over,spent,limit]=cash(item.spent-item.limit,item.spent,item.limit);
      found.push([`limit ${item.name}`,`${item.name} is over its limit by ${over}`,`${spent} of ${limit}${item.every?` this ${escape(item.every)}`:''}.`,toLedger]);
    }
  }
  for(const item of snapshot.fleet?.data?.filter(item=>item.state==='down') || []) found.push([`machine ${item.name}`,`${item.name} is offline`,item.checkedAt?`Checked ${escape(when(item.checkedAt))}.`:'',toMachines]);
  for(const item of failedBackups(snapshot.backups)) found.push([`backup ${item.name}`,`${item.name} backup is ${item.state}`,item.backupAt?`Last backed up ${escape(date(item.backupAt,{day:'numeric',month:'short',...clock}))}.`:'No backup has been seen.',toMachines]);
  return found;
}
// A source that is set up but silent, or a reading too old to trust, must not pass for good news.
function unchecked() {
  const names=[];
  if(tally?.status==='unavailable') names.push('money');
  if(snapshot.fleet?.status==='unavailable') names.push('machines');
  if(snapshot.backups?.status==='unavailable') names.push('backups');
  for(const item of snapshot.fleet?.data || []) if(item.state==='unknown') names.push(item.name);
  for(const item of snapshot.backups?.data || []) if(item.state==='unknown') names.push(`the ${item.name} backup`);
  return names;
}
const listed=names=>escape(new Intl.ListFormat('en').format(names));
function needsCard(found) {
  const card=body=>`<section class="panel glass needs" aria-label="What needs you">${body}</section>`;
  if(!found) return card(notice());
  const silent=unchecked(),missed=silent.length?`<p class="missed">Couldn’t check ${listed(silent)}.</p>`:'';
  if(!found.length) {
    if(silent.length) return card(`<h2>Some checks are missing</h2>${missed}`);
    const fine=[...(tally?.data?['bills','limits']:[]),...(snapshot.fleet?.data?['machines']:[]),...(snapshot.backups?.data?['backups']:[])];
    if(!fine.length) return card('<h2>Nothing is watched yet</h2><p>Once money, machines or backups are connected, what needs you shows up here.</p><a class="text-link" href="/settings">Open settings</a>');
    return card(`<h2>Nothing needs you</h2><p>${sentence(listed(fine))} are fine.</p>`);
  }
  const at=Math.max(0,found.findIndex(([key])=>key===shownNeed)),[,title,detail,[label,href]]=found[at];
  const next=found[(at+1)%found.length][0];
  return card(`<p class="origin">Needs you, ${at+1} of ${found.length}</p><h2>${escape(title)}</h2>${detail?`<p>${detail}</p>`:''}<div class="needs-actions"><a class="button primary" data-key="need-open" href="${escape(href)}" ${href.startsWith('/')?'':'target="_blank" rel="noopener noreferrer"'}>${label}</a>${found.length>1?`<button class="text-link" data-key="need-next" data-next="${escape(next)}">Show next</button>`:''}</div>${missed}`);
}
function comingUp() {
  const data=tally?.data;
  if(!session.tallyEnabled) return snapshot.budget.status==='not_configured'?'':budgetPanel(snapshot.budget);
  if(!data) return panel('next','Coming up',tally,'tabbyTally, only you see this',notice(tally,true));
  const due=data.due.filter(item=>!item.late).slice(0,3),dip=data.balance && data.balance.lowest<data.balance.now;
  const cash=moneyFormat(data.currency,[...due.map(item=>item.amount || 0),dip?data.balance.lowest:0]);
  return panel('next','Coming up',tally,'tabbyTally, only you see this',due.length || dip?`<ul class="rows">${due.map(item=>row(escape(item.name),item.amount===null?'':cash(item.amount),`Due ${calendarDay(item.on)}`)).join('')}${dip?row('Lowest balance',cash(data.balance.lowest),calendarDay(data.balance.lowestOn)):''}</ul>`:'<p class="hint">Nothing is due in the next 7 days.</p>');
}
function briefingText() {
  if(!(wallView()?session.wallBriefing:session.briefing)) return '';
  const text=(briefing?.data?.text || briefing?.message || 'Asking luwak about your day…').replace(/(\w)'(\w)/g,'$1’$2');
  return `<p class="briefing ${briefing?.data?'':'waiting'}">${escape(text)}${briefing?.updatedAt?` <span class="origin">luwak, ${escape(date(briefing.updatedAt,clock))}</span>`:''}</p>`;
}
const daypart=()=>{const hour=Number(new Intl.DateTimeFormat('en',{timeZone:session.timezone || undefined,hour:'2-digit',hourCycle:'h23'}).format(new Date()));return hour<5?'night':hour<12?'morning':hour<17?'afternoon':'evening';};
const greeting=()=>session.local?`Good ${daypart()}`:`Good ${daypart()}, ${escape(session.name.split(/\s+/)[0])}`;
const pageHead=(title,text='',label='')=>`<header class="page-head"><div>${label?`<h1><span class="label">${label}</span> <span class="big">${title}</span></h1>`:`<h1>${title}</h1>`}${text?`<p>${text}</p>`:''}</div></header>`;
const today=()=>escape(date(new Date(),{weekday:'long',day:'numeric',month:'long'}));
function homeMarkup() {
  const found=needs(),source=snapshot.home;
  const asleep=Boolean(found && !found.length && !unchecked().length && (tally?.data || snapshot.fleet?.data || snapshot.backups?.data));
  return `<div class="home"><div class="answer"><h1><span class="label">${escape(date(new Date(),{weekday:'long'}))} ${daypart()}${outside(source)}</span> <span class="big">${statement(source)}</span></h1>${briefingText()}</div>${house(source,asleep)}${needsCard(found)}${aroundHouse(source)}${comingUp()}</div>`;
}
function machinesMarkup() {
  const machines=snapshot.fleet?.data,up=machines?.filter(item=>item.state==='up').length;
  return `${machines?.length?pageHead(`${up} of ${machines.length}`,'','Machines online'):pageHead('Machines')}<div class="columns">${fleetPanel(snapshot.fleet)}${backupPanel(snapshot.backups)}</div>`;
}
function wallMarkup() {
  return `<div class="wall"><header class="wall-intro"><h1><span class="sr-only">Household display, </span>${today()}${outside(snapshot.home)}</h1><p class="wall-clock" data-clock>${escape(date(new Date(),clock))}</p>${briefingText()}</header>${house(snapshot.home,false)}<div class="wall-panels">${aroundHouse(snapshot.home)}${budgetPanel(snapshot.budget)}${fleetPanel(snapshot.fleet)}</div></div>`;
}
function inboxMarkup() {
  const data=mail?.data,days=new Map();
  for(const message of data?.messages || []) {const day=dayName(message.receivedAt);days.set(day,[...(days.get(day) || []),message]);}
  const list=[...days].map(([day,messages])=>`<h2 class="day">${escape(day)}</h2><ul class="messages">${messages.map(messageRow).join('')}</ul>`).join('');
  return `<header class="page-head"><div>${data?`<h1><span class="label">${escape(mailLabel())}</span> <span class="big">${data.unread} unread</span></h1><p>${escape(data.address)}</p>`:`<h1>${escape(mailLabel())}</h1><p>Only your own mailbox is shown.</p>`}</div><button class="button" data-key="refresh" data-refresh>${icon('arrow-clockwise')}Refresh</button></header><section class="panel glass inbox" aria-label="Messages">${data?list || '<div class="notice"><div><h3>A quiet inbox</h3><p>There are no messages. The cat has nothing to sit on.</p></div></div>':notice(mail,session.mailEnabled)}</section>${data?`<p class="hint">The latest ${data.messages.length} messages, read-only. Fetched ${escape(date(mail.updatedAt,clock))}.</p>`:''}`;
}
function render() {
  if(!session) return;
  const pages={home:homeMarkup,money:moneyMarkup,machines:machinesMarkup,apps:directory,wall:wallMarkup};
  const content=page==='settings'?settingsMarkup():page==='inbox'?inboxMarkup():!snapshot?'':pages[page]();
  // Redrawing replaces every element, so put the keyboard focus back where it was.
  const keyOf=element=>element?.dataset?.key || element?.id || element?.getAttribute?.('href');
  const focused=app.contains(document.activeElement)?keyOf(document.activeElement):null;
  app.innerHTML=`${header()}<main class="page" id="main">${content}</main>`;
  if(focused) [...app.querySelectorAll('a,button,input')].find(element=>keyOf(element)===focused)?.focus({preventScroll:true});
  if(searchText) filterApps();
}
let account, tallyAccount;
const connected=(on,text)=>`<p class="connection ${on?'on':''}">${on?icon('check-circle'):''}${text}</p>`;
function settingsMarkup() {
  const mailbox=`<section class="panel glass settings-panel"><h2>${escape(mailboxLabel())}</h2>${!session.mailEnabled?connected(false,'Mailbox access is not configured on this server. Ask the administrator to set the IMAP server.'):account?.connected?connected(true,`Connected as ${escape(account.address)}`):connected(false,'Connect your mailbox to see unread counts and message previews.')}${session.mailEnabled?`<form id="mail-form" class="settings-form"><label>Email address<input type="email" name="address" autocomplete="username" required maxlength="254" value="${escape(account?.address || '')}"></label><label>Mailbox password<input type="password" name="password" autocomplete="current-password" required maxlength="1024"></label><p class="form-error" role="status" id="form-status"></p><div class="form-actions"><button class="button ${account?.connected?'':'primary'}" type="submit">${account?.connected?'Update connection':'Connect mailbox'}</button>${account?.connected?'<button class="button" type="button" data-disconnect>Disconnect</button>':''}</div></form><p class="hint">Your password is saved encrypted. Messages stay read-only, and attachments and remote images are not displayed.</p>`:''}</section>`;
  return `<header class="page-head"><div><h1>Settings</h1><p>${session.local?'Local development, without sign-in.':`Signed in as ${escape(session.name)}.`} These connections belong to your account. Nobody else sees them.</p></div></header><div class="columns">${mailbox}${tallySettings()}</div><section class="panel glass household"><h2>Wall display</h2><p>A clock, the house and the household totals, for a shared screen. Personal mail and money stay off it.</p><a class="text-link" href="/wall">Open the wall display</a></section><section class="panel glass household"><h2>Household connections</h2><p>Home Assistant, Actual Budget, Gatus and luwak are set up by the administrator on the server. Everyone shares one household budget, and the wall display gets its totals only.</p>${session.admin?'<a class="text-link" href="/previews/index.html">See the original design mockups</a>':''}</section>`;
}
function tallySettings() {
  if(!session.tallyEnabled) return '';
  return `<section class="panel glass settings-panel"><h2>Your tabbyTally</h2>${tallyAccount?.connected?connected(true,'Connected'):connected(false,'Connect your ledger to see your balance, what is due and your limits.')}<form id="tally-form" class="settings-form"><label>Briefing key<input type="password" name="key" autocomplete="off" required maxlength="206" aria-describedby="tally-help"></label><p class="hint" id="tally-help">It starts with tally_. The administrator makes it for you in tabbyTally, and it opens a few totals and nothing else. If luwak already uses your key, enter that same key: a new one would disconnect luwak.</p><p class="form-error" role="status" id="tally-status"></p><div class="form-actions"><button class="button ${!tallyAccount?.connected && (account?.connected || !session.mailEnabled)?'primary':''}" type="submit">${tallyAccount?.connected?'Update key':'Connect tabbyTally'}</button>${tallyAccount?.connected?'<button class="button" type="button" data-disconnect-tally>Disconnect</button>':''}</div></form></section>`;
}
// luwak can take many seconds, so these two arrive after the page instead of holding it back.
async function loadSide() {
  if(sideLoading || !['home','money','wall'].includes(page)) return;
  sideLoading=true;
  try {
    const wall=page==='wall';
    const ask=(on,path)=>on?api(path).catch(error=>({status:'unavailable',data:null,updatedAt:null,message:error.message})):null;
    await Promise.all([
      Promise.resolve(ask(!wall && session.tallyEnabled,'/api/tally')).then(result=>{if(result){tally=result;settle();}}),
      Promise.resolve(ask(wall?session.wallBriefing:page==='home' && session.briefing,`/api/briefing${wall?'?wall=1':''}`)).then(result=>{if(result){briefing=result;settle();}}),
      Promise.resolve(ask(page==='home' && session.mailEnabled,'/api/mail')).then(result=>{if(result){mail=result;settle();}})
    ]);
  } finally {sideLoading=false;}
}
// Redrawing would throw away what someone is typing; the next refresh shows it instead.
function settle() {if(snapshot && !drawer.open && !['INPUT','TEXTAREA'].includes(document.activeElement.tagName)) render();}
async function load() {
  if(loading) return;loading=true;
  try {
    session ||= await api('/api/session');
    if(session.wallOnly && page!=='wall') {location.replace('/wall');return;}
    if(page==='settings') [account,tallyAccount]=await Promise.all([api('/api/mail/account'),session.tallyEnabled?api('/api/tally/account'):null]);
    else {
      const results=await Promise.all([page==='inbox'?Promise.resolve(null):api(`/api/overview${page==='wall'?'?wall=1':''}`),page==='inbox'?api('/api/mail'):Promise.resolve(null)]);
      if(results[0]) snapshot=results[0];if(results[1]) mail=results[1];
    }
    render();
    loadSide();
  } catch(error) {
    app.innerHTML=`<main class="page failed" id="main"><h1>Your household couldn’t be opened</h1><p role="alert">${escape(error.message)}</p><button class="button primary" data-refresh>Try again</button></main>`;
  } finally {loading=false;}
}
document.querySelector('#close-drawer').addEventListener('click',()=>drawer.close());
drawer.addEventListener('click',event=>{if(event.target===drawer) drawer.close();});
drawer.addEventListener('close',()=>{messageGeneration++;drawerContent.replaceChildren();});
function open(title,html) {document.querySelector('#drawer-title').textContent=title;drawerContent.innerHTML=html;if(!drawer.open) drawer.showModal();}
document.addEventListener('click',async event=> {
  const target=event.target.closest('button');if(!target) return;
  if(target.hasAttribute('data-next')) {shownNeed=target.dataset.next;return render();}
  if(target.hasAttribute('data-refresh')) return load();
  if(target.hasAttribute('data-budget') && snapshot?.budget.data) {
    messageGeneration++;
    const budget=snapshot.budget.data;
    const cash=moneyFormat(budget.currency,budget.categories.flatMap(cat=>[cat.assigned,cat.activity,cat.available]));
    return open(`Budget for ${monthName(budget.month)}`,`<div class="table-scroll"><table><thead><tr><th scope="col">Envelope</th><th scope="col">Assigned</th><th scope="col">Spent</th><th scope="col">Left</th></tr></thead><tbody>${budget.categories.map(cat=>`<tr><th scope="row">${escape(cat.name)}</th><td>${cash(cat.assigned)}</td><td>${cash(cat.activity)}</td><td class="${cat.available<0?'alert':''}">${cash(cat.available)}</td></tr>`).join('')}</tbody></table></div><p class="hint">What is left includes carryover. Spending is net of refunds.</p>`);
  }
  if(target.hasAttribute('data-control')) {
    const {control:id,action}=target.dataset,flips=target.getAttribute('role')==='switch';
    if(expected[action]) {pendingStates.set(id,{state:expected[action],until:Date.now()+15000});render();}
    else target.disabled=true;
    try {
      const result=await api('/api/home/control','POST',{id,action});if(!flips) notify(result.message);
      // The server keeps a reading for 10 seconds, so ask again once it has a new one.
      setTimeout(load,11000);
    } catch(error) {pendingStates.delete(id);render();notify(error.message);}
    finally {if(target.isConnected) target.disabled=false;}
    return;
  }
  if(target.hasAttribute('data-message')) {
    const generation=++messageGeneration;
    open('Opening message','<p class="hint" role="status">Loading message…</p>');
    try {const message=await api(`/api/mail/message/${encodeURIComponent(target.dataset.message)}`);if(generation!==messageGeneration || !drawer.open) return;open(message.subject,`<p class="message-meta">${escape(message.sender)}</p><div class="plain-message">${escape(message.text)}</div><p class="hint">This is a read-only preview. Attachments and remote images are not loaded.</p>`);}catch(error) {if(generation===messageGeneration && drawer.open) open('Message unavailable',`<p>${escape(error.message)}</p>`);}return;
  }
  if(target.hasAttribute('data-disconnect-tally')) {
    target.disabled=true;try {notify((await api('/api/tally/account','DELETE',{})).message);tally=undefined;await load();}catch(error) {notify(error.message);target.disabled=false;}return;
  }
  if(target.hasAttribute('data-disconnect')) {
    target.disabled=true;try {notify((await api('/api/mail/account','DELETE',{})).message);await load();}catch(error) {notify(error.message);target.disabled=false;}
  }
});
document.addEventListener('submit',async event=> {
  if(event.target.id==='tally-form') {
    event.preventDefault();
    const form=event.target, button=form.querySelector('[type=submit]'),status=form.querySelector('#tally-status');
    button.disabled=true;status.textContent='Checking the key with tabbyTally…';
    try {const result=await api('/api/tally/account','POST',{key:new FormData(form).get('key')});form.reset();notify(result.message);await load();}
    catch(error) {status.textContent=error.message;}finally {button.disabled=false;}
    return;
  }
  if(event.target.id!=='mail-form') return;event.preventDefault();
  const form=event.target, button=form.querySelector('[type=submit]'),status=form.querySelector('#form-status');
  const values=new FormData(form);button.disabled=true;status.textContent='Verifying your mailbox…';
  try {const result=await api('/api/mail/account','POST',{address:values.get('address'),password:values.get('password')});form.elements.password.value='';notify(result.message);await load();}
  catch(error) {status.textContent=error.message;}finally {button.disabled=false;}
});
document.addEventListener('input',event=> {
  if(event.target.id!=='service-search') return;
  searchText=event.target.value;filterApps();
});
load();
const refresh=()=>{if(page!=='settings' && !document.hidden && !drawer.open && !['INPUT','TEXTAREA'].includes(document.activeElement.tagName)) load();};
setInterval(refresh,30000);
document.addEventListener('visibilitychange',refresh);
setInterval(()=>{const face=document.querySelector('[data-clock]');if(face && session) face.textContent=date(new Date(),clock);},1000);
