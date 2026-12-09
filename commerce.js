import {randomUUID} from 'node:crypto';
import {L} from './worlds.js';
export const DAY=86400000;
const tr=(en,es,ru)=>({en,es,ru});
export const PASS_PRICE=1499;
export function products(stories){const cases=Object.values(stories).filter(s=>s.price>0);return [...cases.map(s=>({id:'case_'+s.id,type:'case',amount:s.price,title:s.title,cases:[s.id]})),...(cases.length>=3?[{id:'collection',type:'bundle',amount:799,title:tr('Archive collection','Colección del archivo','Коллекция архива'),cases:['londonink','midnightfile','spaceecho'].filter(id=>cases.some(s=>s.id===id))}]:[]),{id:'black30',type:'pass',amount:PASS_PRICE,title:tr('Black Access · 30 days','Black Access · 30 días','Black Access · 30 дней'),cases:[]}];}
export function access(state,id,now=Date.now()){return !!state.unlocked[id]||Object.values(state.orders).some(o=>o.status==='paid'&&(o.cases?.includes(id)||(o.type==='pass'&&o.paidAt+30*DAY>now)));}
export function owns(state,p,now=Date.now()){return p.type==='pass'?Object.values(state.orders).some(o=>o.type==='pass'&&o.status==='paid'&&o.paidAt+30*DAY>now):p.cases.every(id=>access(state,id,now));}
export function offers(state,stories,lang){return products(stories).map(p=>({...p,title:L(p.title,lang),owned:owns(state,p)}));}
export function makeOrder(state,uid,p,now=Date.now()){if(owns(state,p,now))return null;const old=Object.values(state.orders).find(o=>o.product===p.id&&o.status==='pending'&&now-o.created<30*60000);if(old)return old;const payload=`dl:${uid}:${randomUUID()}`;return state.orders[payload]={payload,uid,product:p.id,story:p.type==='case'?p.cases[0]:undefined,type:p.type,cases:p.cases,amount:p.amount,status:'pending',created:now};}
export function passUntil(s){return Math.max(0,...Object.values(s.orders).filter(o=>o.type==='pass'&&o.status==='paid').map(o=>o.paidAt+30*DAY));}
