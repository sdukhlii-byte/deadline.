import {access} from './commerce.js';
import {initialRpg,ensureRpg,applyRpg,eligible,variant} from './rpg.js';
import {L,locale,worldCatalog} from './worlds.js';
import {readdirSync,readFileSync} from 'node:fs';
import {createHmac,timingSafeEqual,randomUUID} from 'node:crypto';
export const stories=Object.fromEntries(readdirSync(new URL('./stories/',import.meta.url)).filter(f=>f.endsWith('.json')).map(f=>{const s=JSON.parse(readFileSync(new URL('./stories/'+f,import.meta.url)));return [s.id,s]}));
export function fail(message,status=400){throw Object.assign(new Error(message),{status});}
export function verifyInit(raw,token,now=Date.now()){
 if(!raw||!token)fail('Открой приложение через Telegram.',401);
 const p=new URLSearchParams(raw);const hash=p.get('hash');if(!/^[a-f0-9]{64}$/i.test(hash||''))fail('Неверная подпись Telegram.',401);
 if(new Set([...p.keys()]).size!==[...p.keys()].length)fail('Неверные данные Telegram.',401);
 p.delete('hash');const check=[...p.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>`${k}=${v}`).join('\n');
 const key=createHmac('sha256','WebAppData').update(token).digest();const actual=createHmac('sha256',key).update(check).digest();
 if(!timingSafeEqual(actual,Buffer.from(hash,'hex')))fail('Неверная подпись Telegram.',401);
 const age=now/1000-Number(p.get('auth_date'));if(!p.get('auth_date')||!Number.isFinite(age)||age>86400||age< -60)fail('Сессия истекла. Открой приложение заново.',401);
 let u;try{u=JSON.parse(p.get('user'))}catch{fail('Нет пользователя.',401)}
 if(!Number.isSafeInteger(u?.id)||u.id<=0)fail('Нет пользователя.',401);
 return {id:String(u.id),name:String(u.first_name||'Detective').slice(0,80),language:u.language_code,start:p.get('start_param')||''};
}
export function fresh(){return {runs:{},unlocked:{},orders:{},endings:{},events:{},settings:{sound:false,timers:true,language:"en",notifications:false},ref:null,activity:0,crm:{},worldMemory:{},completedRuns:{},attribution:null};}
export function storyOf(id){const s=stories[id];if(!Object.hasOwn(stories,id)||!s)fail('Дело не найдено.',404);return s;}
export function entitled(state,s){return s.price===0||access(state,s.id);}
export function newRun(s,state){const rpg=initialRpg();rpg.world=structuredClone(state?.worldMemory?.[s.world]||{});return {id:randomUUID(),node:s.start,rev:0,clues:[],risk:0,trust:0,steps:0,started:Date.now(),entered:Date.now(),finished:false,rpg};}
export function view(state,s){const run=state.runs[s.id];if(!run)return null;const n=s.nodes[run.node],lang=locale(state.settings.language),t=x=>L(x,lang),rpg=ensureRpg(run),v=variant(run,n);const locked=Boolean((n.paywall||n.chapter>=(s.paywallChapter||4))&&!entitled(state,s));return {story:s.id,runId:run.id,rev:run.rev,steps:run.steps,chapter:n.chapter,chapters:s.chapters,clues:run.clues.map(id=>({id,text:t(s.clues?.[id]||id)})),risk:run.risk,trust:run.trust,danger:rpg.danger,profile:run.finished?rpg.traits:undefined,finished:run.finished,discovered:state.endings[s.id]?.length||0,totalEndings:Object.values(s.nodes).filter(x=>x.kind==='ending').length,locked,price:s.price,world:s.world,scene:locked?{kind:'locked',title:t({en:'The next act',es:'El próximo acto',ru:'Следующий акт'}),text:t({en:'Unlock the complete investigation.',es:'Desbloquea la investigación completa.',ru:'Открой полное расследование.'}),choices:[]}:{title:t(n.title),text:[t(n.text),v?t(v.append):''].filter(Boolean).join('\n\n'),kind:n.kind,chat:(n.chat||[]).map(x=>({...x,text:t(x.text),name:t(x.name)})),grade:n.grade,tag:n.tag,endingId:n.kind==='ending'?run.node:undefined,timer:state.settings.timers?n.timer:undefined,deadline:state.settings.timers&&n.timer?run.entered+n.timer*1000:undefined,choices:n.choices.map((c,i)=>({i,label:t(c.label),available:eligible(run,c)})).filter(c=>c.available)}};}
export function start(state,s,restart=false){if(!state.runs[s.id]||restart){state.runs[s.id]=newRun(s,state);event(state,'story_started');}return view(state,s);}
export function event(state,name){state.events[name]=(state.events[name]||0)+1;}
export function choose(state,s,{runId,rev,choice},now=Date.now()){
 const r=state.runs[s.id];if(!r||r.id!==runId||r.rev!==rev)fail('Сцена уже изменилась. Обнови экран.',409);
 const n=s.nodes[r.node];if(r.finished)fail('Дело завершено.',409);if((n.paywall||n.chapter>=(s.paywallChapter||4))&&!entitled(state,s))fail('Сначала открой дело.',403);
 if(!Number.isInteger(choice)||!n.choices[choice])fail('Неверный выбор.');
 if(state.settings.timers&&n.timer&&now>=r.entered+n.timer*1000)choice=n.choices.findLastIndex(c=>eligible(r,c));
 const c=n.choices[choice];if(!eligible(r,c))fail('Choice unavailable.');applyRpg(r,c,n);
 if(c.clue&&!r.clues.includes(c.clue))r.clues.push(c.clue);r.risk=Math.max(0,Math.min(10,r.risk+(c.risk||0)));r.trust=Math.max(0,Math.min(10,r.trust+(c.trust||0)));
 r.history??=[];r.history.push({node:r.node,choice,at:now});r.node=c.to;r.rev++;r.steps++;r.entered=now;event(state,'choice');const next=s.nodes[r.node];
 if(next.kind==='ending'){r.finished=true;const endings=state.endings[s.id]??=[];if(!endings.includes(r.node))endings.push(r.node);event(state,'story_completed');state.completedRuns??={};state.completedRuns[s.id]={ending:r.node,traits:r.rpg.traits,steps:r.steps};state.worldMemory??={};state.worldMemory[s.world]??={};state.worldMemory[s.world][s.id]={ending:r.node,flags:r.rpg.flags};}
 return view(state,s);
}
export function catalog(state){const lang=locale(state.settings.language),t=x=>L(x,lang);return Object.values(stories).map(s=>({id:s.id,world:s.world,related:s.related||null,title:t(s.title),genre:t(s.genre),hook:t(s.hook),price:s.price,theme:s.theme,icon:s.icon,minutes:s.minutes,chapters:s.chapters,warning:t(s.warning),unlocked:entitled(state,s),started:!!state.runs[s.id],finished:!!state.runs[s.id]?.finished,discovered:state.endings[s.id]?.length||0,totalEndings:Object.values(s.nodes).filter(n=>n.kind==='ending').length}));}
export function paymentMatch(order,data){return Boolean(order&&data.currency==='XTR'&&data.total_amount===order.amount&&data.invoice_payload===order.payload);}
export function applyPayment(state,uid,p){const order=state.orders[p.invoice_payload];if(!paymentMatch(order,p)||order.uid!==uid||!p.telegram_payment_charge_id)fail('Несовпадение платежа.',409);if(order.status==='refunded')return false;if(order.status==='paid'){if(order.charge!==p.telegram_payment_charge_id)fail('Повторная оплата: нужен возврат.',409);return false;}order.status='paid';order.charge=p.telegram_payment_charge_id;order.paidAt=Date.now();if(!order.type&&order.story)state.unlocked[order.story]=true;event(state,'purchase');return true;}
export function applyRefund(state,p){const order=state.orders[p.invoice_payload];if(!paymentMatch(order,p)||order.charge!==p.telegram_payment_charge_id||order.status==='refunded')return false;order.status='refunded';if(order.story&&!Object.values(state.orders).some(x=>x.story===order.story&&x.status==='paid'&&!x.type))delete state.unlocked[order.story];event(state,'refund');return true;}
