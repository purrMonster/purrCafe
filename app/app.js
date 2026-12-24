const app=document.querySelector('#app'), drawer=document.querySelector('#drawer'), drawerContent=document.querySelector('#drawer-content');
const page={'/wall':'wall','/inbox':'inbox','/settings':'settings'}[location.pathname] || 'overview';
document.body.dataset.page=page;
// Without a choice of their own, people get what their device uses.
const systemDark=matchMedia('(prefers-color-scheme: dark)');
try {const saved=localStorage.getItem('purrbrews-theme');if(['dark','light'].includes(saved)) document.documentElement.dataset.theme=saved;} catch {}
const narrow=matchMedia('(max-width: 760px)'); // The same width as in app.css.
const isDark=()=>(document.documentElement.dataset.theme || (systemDark.matches?'dark':'light'))==='dark';
let session, snapshot, mail, tally, briefing, sideLoading=false, loading=false, notificationTimer, messageGeneration=0, searchText='';
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const icon=name=>`<svg class="icon" aria-hidden="true"><use href="/icons.svg#${name}"/></svg>`;
const brand='<span class="brand-mark" aria-hidden="true"><span>ω</span></span><span>purrbrews</span>';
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
  return `<section class="panel ${id}-panel" id="${id}" aria-labelledby="${id}-title"><header class="panel-head"><div><h2 id="${id}-title">${escape(title)}</h2><p class="origin">${escape(origin)}${fresh}</p></div>${extra}</header>${body}</section>`;
}
// link: only for what a person can connect themselves. The rest is the administrator's, on the server.
function notice(source,link=false) {
  if(!source) return '<div class="skeleton skeleton-lines" role="status"><span class="sr-only">Loading…</span></div>';
  const down=source.status==='unavailable';
  return `<div class="notice ${down?'down':''}">${down?icon('warning'):''}<div><h3>${down?'Not available right now':'Not connected yet'}</h3><p>${escape(source.message)}</p>${link && !session.wallOnly?'<a class="text-link" href="/settings">Open settings</a>':''}</div></div>`;
}
const wallView=()=>page==='wall' || session.wallOnly;
function header() {
  const links=[['/','Overview','overview','house'],['/inbox','Your inbox','inbox','envelope-simple'],['/wall','Wall display','wall','monitor'],['/settings','Settings','settings','gear-six']];
  return `<header class="topbar"><a class="brand" href="${session.wallOnly?'/wall':'/'}">${brand}</a>${!session.wallOnly?`<nav aria-label="Dashboard screens">${links.map(([href,label,key,glyph])=>`<a class="nav-link" href="${href}" ${page===key?'aria-current="page"':''}>${icon(glyph)}<span>${label}</span></a>`).join('')}</nav>`:''}<div class="topbar-end"><span class="who">${session.local?'Local development':session.wallOnly?'Household display':escape(session.name)}</span><button class="icon-button" data-theme aria-label="Switch color theme">${icon(isDark()?'sun':'moon')}</button></div></header>`;
}

// Home. A command shows at once and gives way to the real reading, which can take a while to catch up.
const pendingStates=new Map();
const expected={turn_on:'on',turn_off:'off',start:'cleaning',return_to_base:'returning'};
const buttons={turn_on:['On','turn on','on'],turn_off:['Off','turn off','off'],activate:['Run','run'],start:['Clean','start cleaning','cleaning'],return_to_base:['Dock','return to dock','docked']};
const weatherWords={partlycloudy:['Partly cloudy','cloud-sun'],'clear-night':['Clear','moon-stars'],sunny:['Sunny','sun'],cloudy:['Cloudy','cloud'],fog:['Fog','cloud-fog'],hail:['Hail','cloud-snow'],lightning:['Thunder','cloud-lightning'],'lightning-rainy':['Thunderstorm','cloud-lightning'],pouring:['Pouring rain','cloud-rain'],rainy:['Rain','cloud-rain'],snowy:['Snow','cloud-snow'],'snowy-rainy':['Sleet','cloud-snow'],windy:['Windy','wind'],'windy-variant':['Windy','wind']};
const deviceIcons={light:'lightbulb',switch:'plug',fan:'fan',media_player:'speaker-hifi',vacuum:'robot',script:'play',scene:'play'};
const unitIcons={'%':'gauge','°C':'thermometer','°F':'thermometer'};
const domain=item=>item.id.split('.')[0];
const isSwitch=item=>item.actions.includes('turn_on') && item.actions.includes('turn_off');
function stateOf(item) {
  const pending=pendingStates.get(item.id);
  if(pending && (pending.state===item.state || pending.until<Date.now())) pendingStates.delete(item.id);
  return pendingStates.get(item.id)?.state || item.state;
}
// "Bedroom light" already says where it is.
const place=item=>item.area && !item.label.toLowerCase().includes(item.area.toLowerCase())?`${escape(item.area)}, `:'';
const placeState=(item,state)=>{const text=item.available?state:'unavailable',where=place(item);return where?`${where}${escape(text.replace(/[-_]/g,' '))}`:escape(sentence(text));};
function switchTile(item) {
  const state=stateOf(item),on=item.available && !['off','standby'].includes(state);
  return `<button class="tile" role="switch" aria-checked="${on}" data-key="${escape(item.id)}" data-control="${escape(item.id)}" data-action="${on?'turn_off':'turn_on'}" aria-label="${escape(item.label)}${place(item)?`, ${escape(item.area)}`:''}${item.available?'':', unavailable'}" ${item.available?'':'disabled'}>${icon(deviceIcons[domain(item)] || 'plug')}<span class="tile-text"><strong>${escape(item.label)}</strong><span>${placeState(item,state)}</span></span></button>`;
}
function actionTile(item) {
  const state=stateOf(item),stateless=['script','scene'].includes(domain(item));
  const detail=stateless && item.available?(state==='on'?'Running':escape(item.area)):placeState(item,state);
  return `<div class="tile action-tile">${icon(deviceIcons[domain(item)] || 'plug')}<span class="tile-text"><strong>${escape(item.label)}</strong><span>${detail}</span></span><span class="tile-actions">${item.actions.map(action=>`<button class="button" data-key="${escape(item.id)} ${action}" data-control="${escape(item.id)}" data-action="${action}" ${buttons[action][2]?`aria-pressed="${state===buttons[action][2]}"`:''} aria-label="${escape(item.label)}: ${buttons[action][1]}" ${item.available?'':'disabled'}>${buttons[action][0]}</button>`).join('')}</span></div>`;
}
function weather(item) {
  const [words,glyph]=weatherWords[item.state] || [sentence(item.state),'cloud'];
  if(!item.available) return '';
  return `<div class="weather">${icon(glyph)}<div>${item.reading?`<strong>${escape(item.reading.temperature)}${escape(item.reading.unit)}</strong>`:''}<span>${escape(words)}${item.reading?.humidity!=null?`, ${escape(item.reading.humidity)}% humidity`:''}</span></div></div>`;
}
function reading(item) {
  const known=item.available;
  return `<div class="reading">${icon(/batter/i.test(`${item.id} ${item.label}`)?'battery-high':/humid/i.test(`${item.id} ${item.label}`)?'drop':unitIcons[item.unit] || deviceIcons[domain(item)] || 'gauge')}<dt>${escape(item.label)}${place(item)?`<small>${escape(item.area)}</small>`:''}</dt><dd>${known?escape(item.unit?item.state:sentence(item.state)):'Unavailable'}${known && item.unit?`${/^[%°]/.test(item.unit)?'':'&nbsp;'}${escape(item.unit)}`:''}</dd></div>`;
}
function homePanel(source) {
  const items=source?.data;
  if(!items?.length) return panel('home','Home',source,'Home Assistant',notice(items?{message:'No devices are chosen for this screen.'}:source));
  const sky=items.filter(item=>domain(item)==='weather'),rest=items.filter(item=>domain(item)!=='weather');
  const switches=rest.filter(isSwitch),actions=rest.filter(item=>item.actions.length && !isSwitch(item)),readings=rest.filter(item=>!item.actions.length);
  return panel('home','Home',source,'Home Assistant',`${switches.length?`<div class="tiles">${switches.map(switchTile).join('')}</div>`:''}${actions.length?`<div class="tiles action-tiles">${actions.map(actionTile).join('')}</div>`:''}${readings.length?`<dl class="readings">${readings.map(reading).join('')}</dl>`:''}`,sky.map(weather).join(''));
}

// A plain calendar date, such as a due date: no time zone may move it to another day.
function calendarDay(value) {return escape(new Intl.DateTimeFormat(session?.locale || undefined,{timeZone:'UTC',day:'numeric',month:'short'}).format(new Date(`${value}T00:00:00Z`)));}
const monthName=value=>/^\d{4}-\d{2}$/.test(value)?new Intl.DateTimeFormat(session?.locale || undefined,{timeZone:'UTC',month:'long'}).format(new Date(`${value}-01T00:00:00Z`)):value;
const row=(label,value,detail='',tone='')=>`<li class="row ${tone}"><span>${label}${detail?`<small>${detail}</small>`:''}</span><span class="amount">${value}</span></li>`;
const figure=(label,value,detail='')=>`<p class="figure-label">${label}</p><p class="figure">${value}</p>${detail?`<p class="figure-note">${detail}</p>`:''}`;
function budgetPanel(source) {
  const data=source?.data;
  if(!data) return panel('budget','Budget',source,'Actual Budget',notice(source));
  const listed=data.categories?.slice(0,4) || [];
  const cash=moneyFormat(data.currency,[data.available,data.assigned,data.activity,...listed.map(cat=>cat.available)]);
  return panel('budget','Budget',source,'Actual Budget',`<div class="budget-body"><div>${figure(`Left to spend in ${escape(monthName(data.month))}`,cash(data.available),`${cash(data.assigned)} assigned, ${cash(data.activity)} spent. Carryover and refunds are included.`)}</div>${listed.length && !wallView()?`<div><ul class="rows">${listed.map(cat=>row(escape(cat.name),cash(cat.available),'',cat.available<0?'alert':'')).join('')}</ul><button class="text-link" data-key="budget-all" data-budget>Show all ${data.categories.length} envelopes</button></div>`:''}</div>`);
}
function tallyPanel() {
  const data=tally?.data;
  if(!data) return panel('money','Your money',tally,'tabbyTally, only you see this',notice(tally,true));
  const due=data.due.slice(0,6),limits=data.limits.slice(0,5);
  const cash=moneyFormat(data.currency,[data.balance?.now || 0,data.balance?.lowest || 0,...Object.values(data.spent),...due.map(item=>item.amount || 0),...limits.flatMap(item=>[item.spent,item.limit])]);
  const doubts=[data.mailFresh===null?'No bank mailbox is connected in tabbyTally, so only what was typed in counts.':data.mailFresh===false?'Bank emails were not read lately, so these numbers may be behind.':'',data.needsLook?`${data.needsLook} bank ${data.needsLook===1?'email needs':'emails need'} a look in tabbyTally.`:''].filter(Boolean);
  const balance=data.balance?figure('Balance now',cash(data.balance.now),data.balance.lowest<data.balance.now?`Lowest ahead: ${cash(data.balance.lowest)} on ${calendarDay(data.balance.lowestOn)}`:''):figure('Spent this month',cash(data.spent.month),'Type an account’s balance in tabbyTally to see what is left.');
  const spent=`<dl class="spent">${[['Yesterday',data.spent.yesterday],['Since Monday',data.spent.week],['This month',data.spent.month]].map(([label,value])=>`<div><dt>${label}</dt><dd>${cash(value)}</dd></div>`).join('')}</dl>`;
  return panel('money','Your money',tally,'tabbyTally, only you see this',`${balance}<h3>Due in the next 7 days</h3>${due.length?`<ul class="rows">${due.map(item=>row(escape(item.name),item.amount===null?'':cash(item.amount),`${item.late?'Late, was due':'Due'} ${calendarDay(item.on)}`,item.late?'alert':'')).join('')}</ul>${data.due.length>6?`<p class="hint">and ${data.due.length-6} more</p>`:''}`:'<p class="hint">Nothing is due.</p>'}<h3>Spent</h3>${spent}${limits.length?`<h3>Limits</h3><ul class="rows limits">${limits.map(item=>{const over=item.spent>item.limit;return `<li class="${over?'alert':''}"><div class="row"><span>${escape(item.name)}${over?`<small>${cash(item.spent-item.limit)} over</small>`:''}</span><span class="amount">${cash(item.spent)} of ${cash(item.limit)}${item.every?`<small>this ${item.every}</small>`:''}</span></div><progress max="${Math.max(1,item.limit)}" value="${Math.max(0,Math.min(item.spent,item.limit))}" aria-label="${escape(item.name)} limit used"></progress></li>`;}).join('')}</ul>`:''}${doubts.map(text=>`<p class="doubt">${icon('warning')}${escape(text)}</p>`).join('')}`);
}
function messageRow(message) {
  return `<li><button class="message ${message.unread?'unread':''}" data-key="mail ${escape(message.id)}" data-message="${escape(message.id)}"><span class="sender">${escape(message.sender)}${message.unread?'<span class="sr-only">, unread</span>':''}</span><span class="subject">${escape(message.subject)}</span><time>${escape(when(message.receivedAt))}</time></button></li>`;
}
function mailPanel() {
  const data=mail?.data;
  return panel('mail',mailLabel(),mail,data?`${data.unread} unread`:'Only your mailbox is shown',data?`${data.messages.length?`<ul class="messages">${data.messages.slice(0,4).map(messageRow).join('')}</ul>`:'<p class="hint">Your inbox is empty.</p>'}<a class="text-link" href="/inbox">Open inbox</a>`:notice(mail,session.mailEnabled));
}
function fleetPanel(source) {
  const words={up:'Online',down:'Offline',unknown:'Unknown'};
  return panel('machines','Machines',source,'Gatus',source?.data?`<ul class="machines">${source.data.map(item=>`<li class="${item.state}"><strong>${escape(item.name)}</strong><span class="state">${icon(item.state==='up'?'check-circle':'warning')}${words[item.state]}</span>${item.state==='up'?'':`<small>${item.checkedAt?`checked ${escape(when(item.checkedAt))}`:'not checked'}</small>`}</li>`).join('')}</ul>`:notice(source));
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
  return `<section class="panel apps-panel" id="apps" aria-labelledby="apps-title"><header class="panel-head"><h2 id="apps-title">Apps</h2>${groups.length?search:''}</header>${groups.length?`<div class="app-groups">${groups.map(group=>`<section class="app-group"><h3>${escape(group)}</h3><ul>${snapshot.services.filter(item=>item.group===group).map(item=>`<li data-service="${escape(item.name)}">${item.url?`<a href="${escape(item.url)}" target="_blank" rel="noopener noreferrer">${escape(item.name)}${icon('arrow-up-right')}</a>`:`<span class="no-link">${escape(item.name)}<small>${escape(item.note || 'No web shortcut configured')}</small></span>`}</li>`).join('')}</ul></section>`).join('')}</div><p id="search-empty" class="hint" role="status" hidden>No apps match this search.</p>`:notice({message:'No apps are listed yet. The administrator adds them to services.json on the server.'})}</section>`;
}
function filterApps() {
  const query=searchText.trim().toLowerCase();let count=0;
  document.querySelectorAll('.app-group').forEach(group=>{let matches=0;group.querySelectorAll('[data-service]').forEach(item=>{const match=item.dataset.service.toLowerCase().includes(query);item.hidden=!match;if(match) matches++;});group.hidden=!matches;count+=matches;});
  const none=document.querySelector('#search-empty');if(none) none.hidden=count>0;
}

// What is wrong right now, gathered from the panels so nobody has to look for it.
function attention() {
  const found=[],money=tally?.data;
  if(money) {
    const cash=value=>moneyFormat(money.currency,[value])(value);
    for(const item of money.due.filter(item=>item.late)) found.push(['money',`${escape(item.name)} was due ${calendarDay(item.on)}`]);
    for(const item of money.limits.filter(item=>item.spent>item.limit)) found.push(['money',`${escape(item.name)} is ${cash(item.spent-item.limit)} over its limit`]);
  }
  for(const item of snapshot.fleet?.data?.filter(item=>item.state==='down') || []) found.push(['machines',`${escape(item.name)} is offline`]);
  for(const item of failedBackups(snapshot.backups)) found.push(['backups',`${escape(item.name)} backup is ${item.state}`]);
  if(!found.length) return '';
  const shown=found.slice(0,5);
  return `<ul class="attention" aria-label="Needs attention">${shown.map(([where,text])=>`<li><a href="#${where}">${icon('warning')}${text}</a></li>`).join('')}${found.length>5?`<li class="hint">and ${found.length-5} more below</li>`:''}</ul>`;
}
function briefingText() {
  if(!(wallView()?session.wallBriefing:session.briefing)) return '';
  const text=(briefing?.data?.text || briefing?.message || 'Asking luwak about your day…').replace(/(\w)'(\w)/g,'$1’$2');
  return `<p class="briefing ${briefing?.data?'':'waiting'}">${escape(text)}${briefing?.updatedAt?` <span class="origin">luwak, ${escape(date(briefing.updatedAt,clock))}</span>`:''}</p>`;
}
function greeting() {
  const hour=Number(new Intl.DateTimeFormat('en',{timeZone:session.timezone || undefined,hour:'2-digit',hourCycle:'h23'}).format(new Date()));
  const words=hour<5?'Good night':hour<12?'Good morning':hour<17?'Good afternoon':'Good evening';
  return session.local?words:`${words}, ${escape(session.name.split(/\s+/)[0])}`;
}
const today=()=>escape(date(new Date(),{weekday:'long',day:'numeric',month:'long'}));
function overviewMarkup() {
  const own=session.tallyEnabled,both=own && snapshot.budget.status!=='not_configured';
  const home=homePanel(snapshot.home),apps=directory(),letters=mailPanel(),machines=fleetPanel(snapshot.fleet),backups=backupPanel(snapshot.backups);
  const money=own?tallyPanel():budgetPanel(snapshot.budget),shared=both?budgetPanel(snapshot.budget):'';
  const stack=(...panels)=>`<div class="stack">${panels.join('')}</div>`;
  // One column puts what changes daily first. In two, the last panel on the left keeps both columns about as long.
  const panels=narrow.matches?stack(home,money,letters,apps,shared,machines,backups)
    :`<div class="columns">${stack(home,apps,shared || backups)}${stack(money,letters)}</div>${shared?`<div class="columns even">${machines}${backups}</div>`:stack(machines)}`;
  return `<header class="intro"><div class="intro-text"><h1>${greeting()}</h1><p class="today">${today()}</p>${briefingText()}${attention()}</div><img src="/home-art.svg" alt="" width="284" height="180"></header>${panels}`;
}
function wallMarkup() {
  return `<div class="wall"><header class="wall-intro"><h1><span class="sr-only">Household display, </span>${today()}</h1><p class="wall-clock" data-clock>${escape(date(new Date(),clock))}</p>${briefingText()}</header>${homePanel(snapshot.home)}${budgetPanel(snapshot.budget)}${fleetPanel(snapshot.fleet)}</div>`;
}
function inboxMarkup() {
  const data=mail?.data;
  return `<header class="page-head"><div><h1>${escape(mailLabel())}</h1><p>${data?`${data.unread} unread, ${escape(data.address)}`:'Only your own mailbox is shown.'}</p></div><button class="button" data-key="refresh" data-refresh>${icon('arrow-clockwise')}Refresh</button></header><section class="panel inbox" aria-label="Messages">${data?data.messages.length?`<ul class="messages">${data.messages.map(messageRow).join('')}</ul>`:'<div class="notice"><div><h3>A quiet inbox</h3><p>There are no messages to show.</p></div></div>':notice(mail,session.mailEnabled)}</section>${data?`<p class="hint">The latest ${data.messages.length} messages, read-only. Fetched ${escape(date(mail.updatedAt,clock))}.</p>`:''}`;
}
function render() {
  if(!session) return;
  const content=page==='settings'?settingsMarkup():page==='inbox'?inboxMarkup():!snapshot?'':page==='wall'?wallMarkup():overviewMarkup();
  // Redrawing replaces every element, so put the keyboard focus back where it was.
  const keyOf=element=>element?.dataset?.key || element?.id || element?.getAttribute?.('href');
  const focused=app.contains(document.activeElement)?keyOf(document.activeElement):null;
  app.innerHTML=`${header()}<main class="page" id="main">${content}<footer class="page-foot"><span>Your home. Well brewed.</span><span>${page==='wall'?'Budget totals only. Personal mail stays private.':'Missing readings stay unknown.'}</span></footer></main>`;
  if(focused) [...app.querySelectorAll('a,button,input')].find(element=>keyOf(element)===focused)?.focus({preventScroll:true});
  if(searchText) filterApps();
}
let account, tallyAccount;
const connected=(on,text)=>`<p class="connection ${on?'on':''}">${on?icon('check-circle'):''}${text}</p>`;
function settingsMarkup() {
  const mailbox=`<section class="panel settings-panel"><h2>${escape(mailboxLabel())}</h2>${!session.mailEnabled?connected(false,'Mailbox access is not configured on this server. Ask the administrator to set the IMAP server.'):account?.connected?connected(true,`Connected as ${escape(account.address)}`):connected(false,'Connect your mailbox to see unread counts and message previews.')}${session.mailEnabled?`<form id="mail-form" class="settings-form"><label>Email address<input type="email" name="address" autocomplete="username" required maxlength="254" value="${escape(account?.address || '')}"></label><label>Mailbox password<input type="password" name="password" autocomplete="current-password" required maxlength="1024"></label><p class="form-error" role="status" id="form-status"></p><div class="form-actions"><button class="button primary" type="submit">${account?.connected?'Update connection':'Connect mailbox'}</button>${account?.connected?'<button class="button" type="button" data-disconnect>Disconnect</button>':''}</div></form><p class="hint">Your password is saved encrypted. Messages stay read-only, and attachments and remote images are not displayed.</p>`:''}</section>`;
  return `<header class="page-head"><div><h1>Settings</h1><p>These connections belong to your account. Nobody else sees them.</p></div></header><div class="columns even">${mailbox}${tallySettings()}</div><section class="household"><h2>Household connections</h2><p>Home Assistant, Actual Budget, Gatus and luwak are set up by the administrator on the server. Everyone shares one household budget, and the wall display gets its totals only.</p>${session.admin?'<a class="text-link" href="/previews/index.html">See the original design mockups</a>':''}</section>`;
}
function tallySettings() {
  if(!session.tallyEnabled) return '';
  return `<section class="panel settings-panel"><h2>Your tabbyTally</h2>${tallyAccount?.connected?connected(true,'Connected'):connected(false,'Connect your ledger to see your balance, what is due and your limits.')}<form id="tally-form" class="settings-form"><label>Briefing key<input type="password" name="key" autocomplete="off" required maxlength="206" aria-describedby="tally-help"></label><p class="hint" id="tally-help">It starts with tally_. The administrator makes it for you in tabbyTally, and it opens a few totals and nothing else. If luwak already uses your key, enter that same key: a new one would disconnect luwak.</p><p class="form-error" role="status" id="tally-status"></p><div class="form-actions"><button class="button primary" type="submit">${tallyAccount?.connected?'Update key':'Connect tabbyTally'}</button>${tallyAccount?.connected?'<button class="button" type="button" data-disconnect-tally>Disconnect</button>':''}</div></form></section>`;
}
// luwak can take many seconds, so these two arrive after the page instead of holding it back.
async function loadSide() {
  if(sideLoading || page==='inbox' || page==='settings') return;
  sideLoading=true;
  try {
    const wall=page==='wall';
    const ask=(on,path)=>on?api(path).catch(error=>({status:'unavailable',data:null,updatedAt:null,message:error.message})):null;
    await Promise.all([
      Promise.resolve(ask(!wall && session.tallyEnabled,'/api/tally')).then(result=>{if(result){tally=result;settle();}}),
      Promise.resolve(ask(wall?session.wallBriefing:session.briefing,`/api/briefing${wall?'?wall=1':''}`)).then(result=>{if(result){briefing=result;settle();}})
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
      const results=await Promise.all([page==='inbox'?Promise.resolve(null):api(`/api/overview${page==='wall'?'?wall=1':''}`),page==='wall'?Promise.resolve(null):api('/api/mail')]);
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
  if(target.hasAttribute('data-theme')) {const theme=isDark()?'light':'dark';document.documentElement.dataset.theme=theme;try {localStorage.setItem('purrbrews-theme',theme);} catch {}target.innerHTML=icon(theme==='dark'?'sun':'moon');return;}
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
narrow.addEventListener('change',settle);
setInterval(()=>{const face=document.querySelector('[data-clock]');if(face && session) face.textContent=date(new Date(),clock);},1000);
