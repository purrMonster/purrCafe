// tabbyTally and luwak: two apps that already do the thinking. The dashboard
// asks each for its one read-only summary and shows it; it does no sums itself.
import { ready, missing, unavailable, cached } from './data.mjs';
import { json } from './connectors.mjs';

const day=value=> {if(typeof value!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Unsupported date.');return value;};
// A sum that isn't a whole number means tabbyTally changed. A wrong amount is worse than none.
const whole=value=> {if(!Number.isSafeInteger(value)) throw new Error('Unsupported amount.');return value;};
const name=value=>String(value ?? '').slice(0,80);
export const tallyKey=value=>typeof value==='string' && /^tally_[\w-]{20,200}$/.test(value.trim())?value.trim():null;

export function normalizeTally(raw) {
  const asOf=day(raw.as_of), now=raw.balance.now;
  return {
    asOf, currency:'INR',
    // null: no mailbox is connected in tabbyTally. false: its mail reader is behind.
    mailFresh:raw.mail_fresh===null?null:raw.mail_fresh===true,
    balance:now===null?null:{now:whole(now),lowest:whole(raw.balance.lowest),lowestOn:day(raw.balance.lowest_on)},
    spent:{yesterday:whole(raw.spent.yesterday),week:whole(raw.spent.week),month:whole(raw.spent.month)},
    due:raw.due.slice(0,50).map(item=>({name:name(item.name),amount:item.paise===null?null:whole(item.paise),on:day(item.on),late:item.on<asOf})),
    limits:raw.limits.slice(0,50).map(item=>({name:name(item.name),limit:whole(item.paise),spent:whole(item.spent),every:['week','month','year'].includes(item.every)?item.every:''})),
    needsLook:whole(raw.needs_look)
  };
}
export async function readTally(server,key) {
  return normalizeTally(await json(`${server}/api/briefing`,{headers:{Authorization:`Bearer ${key}`}}));
}

export function companions(config) {
  const people=new Map();
  return {
    // One cache per person: a key sees one person's money, and so must a cached answer.
    tally(username,key) {
      let entry=people.get(username);
      if(entry?.key!==key) {
        entry={key,get:cached(60,async()=> {
          try {return ready(await readTally(config.tally.url,key));}
          catch(error) {return unavailable(error.status===401?'tabbyTally no longer accepts this key. Connect a new one in settings.':'tabbyTally could not be read.');}
        })};
        people.set(username,entry);
      }
      return entry.get();
    },
    // luwak asks the mailbox, the tasks and the house each time, and takes up to 18 seconds when one is slow.
    briefing:cached(600,async()=> {
      if(!config.luwak.url || !config.luwak.key) return missing('Configure luwak’s address and speak key.');
      try {
        const data=await json(`${config.luwak.url}/v1/briefing/spoken`,{headers:{Authorization:`Bearer ${config.luwak.key}`}},25000);
        if(typeof data.speech!=='string' || !data.speech.trim()) throw new Error('Invalid briefing.');
        return ready({text:data.speech.trim().slice(0,1000)});
      } catch {return unavailable('luwak could not be reached or authenticated.');}
    })
  };
}
