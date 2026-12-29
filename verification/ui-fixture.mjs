// Disposable browser verification only. Never included in the production image.
// All data below is fictional. FIXTURE picks the situation to look at:
//   (unset)     every panel connected, with a few things that need attention
//   no-budget   the same, without Actual Budget
//   calm        every panel connected and nothing that needs attention
//   setup       nothing connected yet
//   errors      every source unreachable
// SLOW=ms delays each answer, to see the loading state. PORT changes the port.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
const port = Number(process.env.PORT || 4175);
const mode = process.env.FIXTURE || 'full';
const calm = mode === 'calm', setup = mode === 'setup', errors = mode === 'errors';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const now = Date.now();
const ago = hours => new Date(now - hours * 3600000).toISOString();
const day = offset => new Date(now + offset * 86400000).toISOString().slice(0, 10);
const missing = message => ({ status: 'not_configured', updatedAt: null, data: null, message });
const unavailable = message => ({ status: 'unavailable', updatedAt: null, data: null, message });
function source(data, setupMessage, errorMessage) {
  if (setup) return missing(setupMessage);
  if (errors) return unavailable(errorMessage);
  return { status: 'ready', updatedAt: new Date().toISOString(), data };
}
const session = { name: 'Robin Sample', local: false, admin: true, wallOnly: false, timezone: 'UTC', locale: 'en-IN', mailEnabled: true, mailProvider: '', tallyEnabled: true, briefing: !setup, wallBriefing: !setup };
const light = (id, label, area, state) => ({ id: `light.${id}`, label, area, state, unit: '', available: state !== 'unavailable', wall: true, wallControl: true, actions: ['turn_on', 'turn_off'] });
const devices = [
  { id: 'weather.fixture', label: 'Weather', area: 'Outside', state: 'partlycloudy', unit: '', reading: { temperature: 24, unit: '°C', humidity: 61 }, available: true, wall: true, actions: [] },
  light('living', 'Living room light', 'Living room', 'on'),
  light('bedroom', 'Bedroom light', 'Bedroom', 'off'),
  light('study', 'Study light', 'Study', 'on'),
  light('corridor', 'Corridor light', 'Corridor', 'off'),
  light('foyer', 'Foyer light', 'Foyer', calm ? 'off' : 'unavailable'),
  { id: 'switch.lamp', label: 'Shelf lamp', area: 'Dining room', state: 'off', unit: '', available: true, wall: false, actions: ['turn_on', 'turn_off'] },
  { id: 'switch.kettle', label: 'Kettle', area: 'Kitchen', state: 'off', unit: '', available: true, wall: false, actions: ['turn_on', 'turn_off'] },
  { id: 'vacuum.fixture', label: 'Vacuum', area: 'Living room', state: 'docked', unit: '', available: true, wall: true, actions: ['start', 'return_to_base'] },
  { id: 'sensor.battery', label: 'Vacuum battery', area: 'Living room', state: '100', unit: '%', available: true, wall: false, actions: [] },
  { id: 'sensor.bag', label: 'Vacuum dust bag left', area: 'Living room', state: '62', unit: '%', available: true, wall: false, actions: [] },
  { id: 'script.wind_down', label: 'Bedtime wind-down', area: 'House', state: 'off', unit: '', available: true, wall: false, actions: ['activate'] },
  { id: 'script.lights_out', label: 'Lights out', area: 'House', state: 'off', unit: '', available: true, wall: false, actions: ['activate'] }
];
const tally = { asOf: day(0), currency: 'INR', mailFresh: true, balance: { now: 4215000, lowest: 1180000, lowestOn: day(7) }, spent: { yesterday: 64000, week: 312500, month: 2894000 }, due: [...(calm ? [] : [{ name: 'Sample rent', amount: 2200000, on: day(-1), late: true }]), { name: 'Sample broadband', amount: 94900, on: day(3), late: false }, { name: 'Sample licence renewal', amount: null, on: day(6), late: false }], limits: [{ name: 'Eating out', limit: 600000, spent: calm ? 210000 : 655000, every: 'month' }, { name: 'Groceries', limit: 1200000, spent: 540000, every: 'month' }], needsLook: calm ? 0 : 2 };
const budget = { month: day(0).slice(0, 7), currency: 'INR', available: 3850000, assigned: 6200000, activity: 2350000, categories: [['Groceries', 1200000, 540000], ['Household', 900000, 310000], ['Transport', 400000, 185000], ['Eating out', 600000, 655000], ['Health', 500000, 0], ['Savings', 2600000, 660000]].map(([name, assigned, activity], id) => ({ id: String(id), name, assigned, activity, available: assigned - activity })) };
const mail = { address: 'robin@example.invalid', unread: 3, messages: [['Sample Electric', 'Your bill for this month is ready', 1, true], ['Kit Example', 'Dinner on Saturday?', 3, true], ['Sample Library', 'Two books are due back next week', 7, true], ['Sample Post', 'Your parcel was delivered', 26, false], ['Kit Example', 'Photos from the weekend', 50, false], ['A sender with a rather long name that has to fit somewhere', 'And a subject line that runs on for much longer than any reasonable subject line should, to see where it ends up', 75, false]].map(([sender, subject, hours, unread], index) => ({ id: `10.${index + 1}`, sender, subject, receivedAt: ago(hours), unread })) };
const fleet = ['node-a', 'node-b', 'node-c', 'node-d'].map((name, index) => ({ name, state: calm || index < 3 ? 'up' : 'down', checkedAt: ago(0) }));
const backups = [['node-a', 'current', 14], ['node-b', calm ? 'current' : 'overdue', calm ? 15 : 52], ['node-c', 'current', 16], ['Offsite copy', calm ? 'current' : 'unknown', 40]].map(([name, state, hours]) => ({ name, state, backupAt: ago(hours), checkedAt: ago(6) }));
const services = [['Everyday', ['Photos', 'Files', 'Passwords', 'Documents']], ['Home', ['Budget', 'Recipes', 'To-do lists', 'News', 'Chat', 'Home automation']], ['Operations', ['Status', 'Accounts', 'Containers', 'Backups']]].flatMap(([group, names]) => names.map(name => name === 'Backups' ? { name, group, note: 'No web page' } : { name, group, url: `https://${name.toLowerCase().replace(/\W/g, '')}.example.invalid` }));

const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', woff2: 'font/woff2' };
const pages = ['/', '/money', '/inbox', '/machines', '/apps', '/settings', '/wall'];
http.createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const url = new URL(req.url, `http://127.0.0.1:${port}`);
  const send = data => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)); };
  if (url.pathname.startsWith('/api/') && process.env.SLOW) await pause(Number(process.env.SLOW));
  if (url.pathname === '/api/session') return send(session);
  if (url.pathname === '/api/mail') return send(source(mail, 'Connect your mailbox in settings.', 'Mail could not be reached or authenticated. Check your mailbox settings.'));
  if (url.pathname === '/api/tally') return send(source(tally, 'Connect your tabbyTally in settings.', 'tabbyTally could not be read.'));
  if (url.pathname === '/api/tally/account') return send({ connected: !setup });
  if (url.pathname === '/api/briefing') { await pause(1200); return send(source({ text: calm ? 'It\'s Thursday. Partly cloudy, 24 degrees. Nothing is due today.' : 'It\'s Thursday. Partly cloudy, 24 degrees. 2 tasks are due today, and 1 is overdue. 3 emails need a look.' }, '', 'luwak could not be reached or authenticated.')); }
  if (url.pathname === '/api/mail/account') return send(setup ? { connected: false, address: null } : { connected: true, address: mail.address });
  if (url.pathname.startsWith('/api/mail/message/')) { await pause(900); return send({ subject: 'Your bill for this month is ready', sender: 'Sample Electric <bills@example.invalid>', text: 'Plain text check: <img src="https://example.invalid/tracker">\nNo remote image should appear.' }); }
  if (url.pathname === '/api/home/control' && req.method === 'POST') {
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    const { id, action } = JSON.parse(Buffer.concat(chunks));
    // Like a real house, the reading catches up a little after the command.
    setTimeout(() => { devices.find(item => item.id === id).state = { turn_on: 'on', turn_off: 'off', start: 'cleaning', return_to_base: 'returning' }[action] || 'off'; }, 2000);
    return send({ message: 'Command accepted. Device state will refresh from Home Assistant.' });
  }
  if (url.pathname === '/api/overview') {
    const wall = url.searchParams.has('wall');
    return send({
      home: source(devices.filter(item => !wall || item.wall).map(item => wall && !item.wallControl ? { ...item, actions: [] } : item), 'Configure Home Assistant and select your entities.', 'Home Assistant could not be reached or authenticated.'),
      budget: mode === 'no-budget' ? missing('Configure the Actual server, Sync ID, and authentication.') : source(wall ? { ...budget, categories: undefined } : budget, 'Configure the Actual server, Sync ID, and authentication.', 'Actual Budget sync failed or timed out. Check credentials, Sync ID, and server access.'),
      fleet: source(fleet, 'Configure a backend connection to Gatus.', 'Gatus could not be reached or authenticated.'),
      ...(wall ? {} : { backups: source(backups, 'No backup monitor is connected. Confirm a successful backup and restore before relying on it.', 'Gatus could not be reached or authenticated.') }),
      services: wall ? [] : services
    });
  }
  const file = pages.includes(url.pathname) ? 'index.html' : /^\/(?:fonts\/)?[\w-]+\.(?:js|css|svg|woff2)$/.test(url.pathname) ? url.pathname.slice(1) : '';
  if (!file) { res.writeHead(404); return res.end(); }
  try { const content = await readFile(new URL(`app/${file}`, root)); res.setHeader('Content-Type', types[file.split('.').at(-1)]); res.end(content); } catch { res.writeHead(404); res.end(); }
}).listen(port, '127.0.0.1', () => console.log(`Fictional UI verification fixture (${mode}): http://127.0.0.1:${port}`));
