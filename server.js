import {worldCatalog,locales,L,locale} from './worlds.js';
import http from 'node:http';import {readFile} from 'node:fs/promises';import {randomUUID,timingSafeEqual} from 'node:crypto';
import {makeStore} from './store.js';import {verifyInit,stories,storyOf,view,start,choose,catalog,entitled,event,fail,paymentMatch,applyPayment,applyRefund} from './engine.js';
const env=process.env,demo=env.DEMO_MODE==='true',token=env.BOT_TOKEN,appUrl=(env.APP_URL||'').replace(/\/$/,''),secret=env.WEBHOOK_SECRET||'',bot=(env.BOT_USERNAME||'').replace(/^@/,'');
if(!demo&&(!token||!bot||!env.DATABASE_URL||!/^https:\/\//.test(appUrl)||! /^[A-Za-z0-9_-]{16,256}$/.test(secret)||!env.SUPPORT_CONTACT))throw Error('Required: BOT_TOKEN, BOT_USERNAME, DATABASE_URL, HTTPS APP_URL, WEBHOOK_SECRET (16–256 chars), SUPPORT_CONTACT.');
if(demo&&env.RAILWAY_ENVIRONMENT)throw Error('Demo mode is not permitted on Railway.');
const store=await makeStore(demo),admins=new Set((env.ADMIN_IDS||'').split(',').map(s=>s.trim()).filter(Boolean));
async function tg(method,data){const r=await fetch(`https://api.telegram.org/bot${token}/${method}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(6000)});const j=await r.json();if(!j.ok)throw Error(`Telegram ${method}: ${j.description}`);return j.result;}
const files={'/':'index.html','/index.html':'index.html','/app.js':'app.js','/style.css':'style.css','/icon.svg':'icon.svg'};const types={html:'text/html; charset=utf-8',js:'application/javascript; charset=utf-8',css:'text/css; charset=utf-8',svg:'image/svg+xml'};
function json(res,data,status=200){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(data));}
async function body(req){let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>65536)fail('Слишком большой запрос.',413);}try{return raw?JSON.parse(raw):{}}catch{fail('Неверный JSON.')}}
function eq(a,b){const x=Buffer.from(a||''),y=Buffer.from(b||'');return x.length===y.length&&timingSafeEqual(x,y);}
function auth(req){if(demo){const id=req.headers['x-demo-id'];if(typeof id!=='string'||!/^demo-[a-zA-Z0-9-]{8,80}$/.test(id))fail('Нет demo ID.',401);return {id,name:'Детектив',start:''};}return verifyInit(req.headers['x-telegram-init-data'],token);}
const rates=new Map();function limit(key){const now=Date.now();let r=rates.get(key);if(!r||now-r.t>60000){r={t:now,n:0};rates.set(key,r);}if(++r.n>180)fail('Слишком много запросов.',429);if(rates.size>10000)for(const [k,v] of rates)if(now-v.t>60000)rates.delete(k);}
function parseUid(payload){return /^dl:(\d+):[a-f0-9-]{36}$/.exec(payload||'')?.[1];}
async function webhook(update){
 if(update.pre_checkout_query){const q=update.pre_checkout_query,uid=String(q.from.id);let ok=false;try{if(parseUid(q.invoice_payload)===uid){ok=await store.tx(uid,s=>{const o=s.orders[q.invoice_payload];if(!paymentMatch(o,q)||o.uid!==uid||o.status!=='pending'||Date.now()-o.created>30*60*1000||s.unlocked[o.story])return false;if(o.checkout&&o.checkout!==q.id&&Date.now()-o.checkoutAt<10*60*1000)return false;o.checkout=q.id;o.checkoutAt=Date.now();return true;});}}catch(e){console.error('checkout validation failed',e.message);}await tg('answerPreCheckoutQuery',{pre_checkout_query_id:q.id,ok,...(!ok?{error_message:'Счёт устарел или дело уже открыто. Создай новый счёт.'}:{})});return;}
 const m=update.message;if(!m)return;
 if(m.successful_payment){const p=m.successful_payment,uid=String(m.from.id);if(parseUid(p.invoice_payload)!==uid)throw Error('Invalid payment owner');await store.tx(uid,s=>applyPayment(s,uid,p));return;}
 if(m.refunded_payment){const p=m.refunded_payment,uid=parseUid(p.invoice_payload);if(uid)await store.tx(uid,s=>applyRefund(s,p));return;}
 if(!m.text||m.chat.type!=='private')return;const cmd=m.text.split(' ')[0].split('@')[0];const uid=String(m.from.id);let text,extra={};
 if(cmd==='/start'){text='DEADLINE. Ты готов узнать правду? Открой первое дело бесплатно.';extra={reply_markup:{inline_keyboard:[[{text:'Открыть расследование',web_app:{url:appUrl}}]]}};}
 else if(cmd==='/paysupport'||cmd==='/support'){text=`Помощь с покупками и возвратами: ${env.SUPPORT_CONTACT}. Укажи номер транзакции из чека Telegram. /privacy — данные и хранение.`;}
 else if(cmd==='/terms'){text='Истории вымышлены. Покупка открывает выбранное дело и все его финалы. Возвраты и вопросы: /paysupport.';}
 else if(cmd==='/privacy'){text='Храним Telegram ID, прогресс, настройки и сведения о покупках. Не запрашиваем телефон или контакты. По вопросам доступа и удаления данных: /support.';}
 else if(cmd==='/stats'&&admins.has(uid)){text=JSON.stringify(await store.stats(),null,2).slice(0,3900);}
 else if(cmd==='/refund'&&admins.has(uid)){const [,target,charge]=m.text.split(/\s+/);if(!/^\d+$/.test(target||'')||!charge){text='Формат: /refund USER_ID CHARGE_ID';}else{const o=await store.tx(target,s=>Object.values(s.orders).find(o=>o.charge===charge&&o.status==='paid'));if(!o)text='Оплаченный заказ не найден.';else{await tg('refundStarPayment',{user_id:Number(target),telegram_payment_charge_id:charge});await store.tx(target,s=>applyRefund(s,{invoice_payload:o.payload,currency:'XTR',total_amount:o.amount,telegram_payment_charge_id:charge}));text='Возврат выполнен, доступ обновлён.';}}}
 else return;await tg('sendMessage',{chat_id:m.chat.id,text,...extra});
}
const server=http.createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://localhost'),path=u.pathname;res.setHeader('x-content-type-options','nosniff');res.setHeader('referrer-policy','no-referrer');res.setHeader('content-security-policy',"default-src 'self'; script-src 'self' https://telegram.org; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://telegram.org; frame-ancestors https://web.telegram.org https://*.telegram.org; base-uri 'none'; object-src 'none'");
 if(path==='/healthz'&&req.method==='GET'){await store.ping();return json(res,{ok:true});}
 if(files[path]&&req.method==='GET'){const f=files[path];res.writeHead(200,{'content-type':types[f.split('.').pop()],'cache-control':'no-cache'});return res.end(await readFile(new URL('./public/'+f,import.meta.url)));}
 if(path==='/telegram/webhook'&&req.method==='POST'&&!demo){if(!eq(req.headers['x-telegram-bot-api-secret-token'],secret))return json(res,{error:'Forbidden'},403);await webhook(await body(req));return json(res,{ok:true});}
 if(!path.startsWith('/api/'))return json(res,{error:'Not found'},404);
 const user=auth(req);limit(user.id);const data=req.method==='POST'?await body(req):{};const id=user.id;
 if(path==='/api/bootstrap'&&req.method==='GET')return json(res,await store.tx(id,s=>{if(!s.events.first_open){event(s,'first_open');if(/^(case_[a-z0-9]+|ref_\d+)$/.test(user.start))s.ref=user.start;}return {user:{name:user.name},catalog:catalog(s),worlds:worldCatalog(locale(s.settings.language)),settings:s.settings,bot,demo,support:env.SUPPORT_CONTACT||'Demo',ref:s.ref,start:user.start,stats:{endings:Object.values(s.endings).flat().length,completed:Object.values(s.runs).filter(r=>r.finished).length}};}));
 if(path==='/api/settings'&&req.method==='POST')return json(res,await store.tx(id,s=>{for(const k of ['sound','timers'])if(typeof data[k]==='boolean')s.settings[k]=data[k];if(locales.includes(data.language))s.settings.language=data.language;return s.settings;}));
 if(path==='/api/share'&&req.method==='POST')return json(res,await store.tx(id,s=>{event(s,'share_clicked');return {ok:true};}));
 if(path==='/api/admin/stats'&&req.method==='GET'){if(!admins.has(id))fail('Forbidden',403);return json(res,await store.stats());}
 const match=/^\/api\/story\/([a-z0-9]+)\/(start|view|choose|invoice|demo-unlock)$/.exec(path);if(!match)fail('Не найдено.',404);const [,storyId,action]=match,s=storyOf(storyId);
 if(action==='view'&&req.method==='GET')return json(res,await store.tx(id,state=>view(state,s)));
 if(req.method!=='POST')fail('Method not allowed',405);
 if(action==='start')return json(res,await store.tx(id,state=>start(state,s,data.restart===true)));
 if(action==='choose')return json(res,await store.tx(id,state=>choose(state,s,data)));
 if(action==='demo-unlock'&&demo)return json(res,await store.tx(id,state=>{state.unlocked[s.id]=true;return view(state,s);}));
 if(action==='invoice'&&!demo){const order=await store.tx(id,state=>{if(entitled(state,s))return null;const active=Object.values(state.orders).find(o=>o.story===s.id&&o.status==='pending'&&Date.now()-o.created<30*60*1000);if(active)return active;const payload=`dl:${id}:${randomUUID()}`;const o={payload,uid:id,story:s.id,amount:s.price,status:'pending',created:Date.now()};state.orders[payload]=o;event(state,'invoice_created');return o;});if(!order)return json(res,{unlocked:true});const url=await tg('createInvoiceLink',{title:L(s.title,'en'),description:'Полный доступ к истории и всем её финалам',payload:order.payload,currency:'XTR',provider_token:'',prices:[{label:L(s.title,'en'),amount:order.amount}]});return json(res,{url});}
 fail('Недоступно.',404);
 }catch(e){if(!e.status||e.status>=500)console.error('request failed:',e.message);if(!res.headersSent)json(res,{error:e.status?e.message:'Сервис временно недоступен. Попробуй ещё раз.'},e.status||500);else res.end();}});
server.listen(Number(env.PORT||3000),'0.0.0.0',()=>console.log(`DEADLINE listening ${env.PORT||3000} demo=${demo}`));
