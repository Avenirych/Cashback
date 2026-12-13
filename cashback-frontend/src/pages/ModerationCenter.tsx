import {useCallback,useEffect,useRef,useState} from 'react';
import {Link,Navigate} from 'react-router';
import {useAuth} from '../context/AuthContext';
import {useLang} from '../context/LanguageContext';
import {FORUM_API_URL} from '../forum';
import {reviewCopy} from '../components/ReviewsCarousel';
import activityContent from '../content/myActivity.json';
type Identifier = number|string;
interface Case {id:Identifier;kind?:string;target_id?:number;state?:string;confirmed_at?:string;revoked_at?:string;title?:string;review_body?:string;content?:string;appeal_id?:Identifier;appeal_reason?:string}
interface Notice {id:Identifier;case_id:Identifier;action:string;reason:string}
interface Mine {restriction:{level:number;blocked:boolean;until:string|null};cases:Case[];notifications:Notice[]}
const messages = {
 en:{loading:'Loading moderation data…',error:'Moderation data could not be loaded.',denied:'Access to this moderation data is unavailable.',retry:'Refresh moderation data',mineEmpty:'No moderation cases or notifications.',queueEmpty:'No cases awaiting review.',pending:'Submitting moderation action…',failed:'The action could not be completed.',uncertain:'The action result is unconfirmed. A read-only refresh was requested; the action will not be resent.',duplicate:'This action was already submitted in this session and will not be sent again.'},
 ru:{loading:'Загружаем данные модерации…',error:'Не удалось загрузить данные модерации.',denied:'Доступ к этим данным модерации недоступен.',retry:'Обновить данные модерации',mineEmpty:'Нет дел модерации или уведомлений.',queueEmpty:'Нет дел, ожидающих рассмотрения.',pending:'Отправляем действие модерации…',failed:'Не удалось выполнить действие.',uncertain:'Результат действия не подтверждён. Запрошено обновление только для чтения; действие не будет отправлено повторно.',duplicate:'Это действие уже отправлено в текущей сессии и не будет отправлено повторно.'},
 de:{loading:'Moderationsdaten werden geladen…',error:'Moderationsdaten konnten nicht geladen werden.',denied:'Der Zugriff auf diese Moderationsdaten ist nicht verfügbar.',retry:'Moderationsdaten aktualisieren',mineEmpty:'Keine Moderationsfälle oder Benachrichtigungen.',queueEmpty:'Keine Fälle zur Prüfung.',pending:'Moderationsaktion wird gesendet…',failed:'Die Aktion konnte nicht abgeschlossen werden.',uncertain:'Das Ergebnis der Aktion ist unbestätigt. Eine reine Leseaktualisierung wurde angefordert; die Aktion wird nicht erneut gesendet.',duplicate:'Diese Aktion wurde in dieser Sitzung bereits gesendet und wird nicht erneut gesendet.'},
 fr:{loading:'Chargement des données de modération…',error:'Impossible de charger les données de modération.',denied:'L’accès à ces données de modération est indisponible.',retry:'Actualiser les données de modération',mineEmpty:'Aucun dossier de modération ni notification.',queueEmpty:'Aucun dossier en attente de révision.',pending:'Envoi de l’action de modération…',failed:'Impossible de terminer l’action.',uncertain:'Le résultat de l’action n’est pas confirmé. Une actualisation en lecture seule a été demandée ; l’action ne sera pas renvoyée.',duplicate:'Cette action a déjà été envoyée dans cette session et ne sera pas renvoyée.'},
};
type Status = 'loading'|'ready'|'error'|'denied';
type Result<T> = {status:Status;data:T|null};
const empty = <T,>(status:Status):Result<T> => ({status,data:null});
const validId = (value:unknown) => (typeof value==='number'||(typeof value==='string'&&/^[1-9][0-9]*$/.test(value)))&&Number.isSafeInteger(Number(value))&&Number(value)>0;
function cases(value:unknown):value is Case[] {
 return Array.isArray(value)&&value.every(c=>c&&validId(c.id)&&['title','review_body','content','appeal_reason','state','confirmed_at','revoked_at'].every(k=>c[k]==null||typeof c[k]==='string')&&(c.appeal_id==null||validId(c.appeal_id)));
}
function own(value:unknown):value is Mine {
 const m=value as Mine;
 return !!m&&!!m.restriction&&typeof m.restriction.level==='number'&&Number.isFinite(m.restriction.level)&&typeof m.restriction.blocked==='boolean'&&(m.restriction.until==null||typeof m.restriction.until==='string')&&cases(m.cases)&&Array.isArray(m.notifications)&&m.notifications.every(n=>n&&validId(n.id)&&validId(n.case_id)&&typeof n.reason==='string'&&typeof n.action==='string');
}
export default function ModerationCenter({embedded=false}:{embedded?:boolean}={}) {
 const {token,user,loading}=useAuth(),{lang}=useLang();
 const copy=messages[lang.toLowerCase() as keyof typeof messages]||messages.en;
 if(loading)return <p role="status">{copy.loading}</p>;
 if(!user)return <Navigate replace to="/login"/>;
 if(!token)return <p role="alert">{copy.denied}</p>;
 // Unmounting this keyed instance also resets inputs, flights and action receipts.
 return <SessionModeration key={JSON.stringify([user.id,token])} token={token} lang={lang} embedded={embedded}/>;
}
function SessionModeration({token,lang,embedded}:{token:string;lang:string;embedded:boolean}) {
 const t=reviewCopy(lang),copy=messages[lang.toLowerCase() as keyof typeof messages]||messages.en;
 const [read,setRead]=useState<{mine:Result<Mine>;queue:Result<Case[]>}>({mine:empty('loading'),queue:empty('loading')});
 const [reading,setReading]=useState(true),[busy,setBusy]=useState(false);
 const [notice,setNotice]=useState<''|'failed'|'uncertain'|'denied'|'duplicate'>('');
 const [reason,setReason]=useState(''),[manualCase,setManualCase]=useState('');
 const generation=useRef(0),alive=useRef(false);
 const controllers=useRef(new Set<AbortController>());
 const readFlight=useRef<{epoch:number;unauthorized:boolean}|null>(null);
 const writeFlight=useRef<object|null>(null),submitted=useRef(new Set<string>());
 const current=(epoch:number)=>alive.current&&generation.current===epoch;
 const request=useCallback(async <T,>(work:(signal:AbortSignal)=>Promise<T>):Promise<T>=>{
  const controller=new AbortController();controllers.current.add(controller);
  let abort!:()=>void;
  const cancelled=new Promise<never>((_,reject)=>{abort=()=>reject(new Error('REQUEST_CANCELLED'));controller.signal.addEventListener('abort',abort,{once:true});});
  const timer=setTimeout(()=>controller.abort(),10000);
  try{return await Promise.race([work(controller.signal),cancelled]);}
  finally{clearTimeout(timer);controller.signal.removeEventListener('abort',abort);controllers.current.delete(controller);}
 },[]);
 const refresh=useCallback(async (afterWrite=false)=>{
  if(!alive.current||readFlight.current||(!afterWrite&&writeFlight.current))return;
  const flight:{epoch:number;unauthorized:boolean;queueIds?:number[]}={epoch:generation.current,unauthorized:false};readFlight.current=flight;
  setReading(true);setRead({mine:empty('loading'),queue:empty('loading')});
  const load=async (field:'mine'|'queue')=>{
   try {
    const result=await request(async signal=>{
     const response=await fetch(FORUM_API_URL+'/forum/moderation/'+field,{headers:{Authorization:'Bearer '+token},signal});
     if(response.status===401){
      if(current(flight.epoch)){flight.unauthorized=true;setRead({mine:empty('denied'),queue:empty('denied')});}
      return empty('denied');
     }
     if(response.status===403)return empty('denied');
     if(!response.ok)throw Error('READ_FAILED');
     const data:unknown=await response.json();
     if(!(field==='mine'?own(data):cases(data)))throw Error('READ_INVALID');
     return {status:'ready' as const,data};
    });
    if(current(flight.epoch)&&!flight.unauthorized){
     if(field==='queue'&&result.status==='ready')flight.queueIds=(result.data as Case[]).map(item=>Number(item.id));
     setRead(previous=>({...previous,[field]:result}));
    }
   }catch{if(current(flight.epoch)&&!flight.unauthorized)setRead(previous=>({...previous,[field]:empty('error')}));}
  };
  try{await Promise.all([load('mine'),load('queue')]);return flight.unauthorized?undefined:flight.queueIds;}
  finally{if(readFlight.current===flight){readFlight.current=null;if(current(flight.epoch))setReading(false);}}
 },[request,token]);
 useEffect(()=>{
  const sessionGeneration=generation,sessionControllers=controllers;
  alive.current=true;sessionGeneration.current++;void refresh();
  return()=>{alive.current=false;sessionGeneration.current++;for(const controller of sessionControllers.current)controller.abort();readFlight.current=null;writeFlight.current=null;};
 },[refresh]);
 const mine=read.mine.status==='ready'?read.mine.data:null,queue=read.queue.status==='ready'?read.queue.data:null;
 const disabled=busy||reading||reason.trim().length<3||reason.trim().length>2000;
 const action=async(caseId:number,verb:string,extra:object={})=>{
  if(!alive.current||writeFlight.current||readFlight.current||disabled||!validId(caseId))return;
  const scope=verb==='appeal'?'mine':'queue';
  if(read[scope].status!=='ready')return;
  const c=(scope==='mine'?mine?.cases:queue)?.find(item=>Number(item.id)===caseId);
  const key=JSON.stringify([caseId,verb,extra,c?.state,c?.confirmed_at,c?.revoked_at,c?.appeal_id]);
  if(submitted.current.has(key)){setNotice('duplicate');return;}
  const flight={},epoch=generation.current;writeFlight.current=flight;submitted.current.add(key);
  setBusy(true);setNotice('');
  try {
   const response=await request(signal=>fetch(FORUM_API_URL+'/forum/moderation/'+caseId+'/'+verb,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({reason,...extra}),signal}));
   if(!current(epoch))return;
   if(response.status===401){setRead({mine:empty('denied'),queue:empty('denied')});setNotice('denied');return;}
   if(response.status===403){setRead(previous=>({...previous,[scope]:empty('denied')}));setNotice('denied');return;}
   if(!response.ok){
    if(response.status>=400&&response.status<500&&response.status!==408){submitted.current.delete(key);setNotice('failed');return;}
    throw Error('WRITE_UNCONFIRMED');
   }
   setReason('');setManualCase('');
   const queueIds=await refresh(true);
   // A confirmed response plus observed removal ends this review round. A later
   // reappearance can be a new report/appeal; uncertain writes never use this release.
   if(current(epoch)&&scope==='queue'&&c&&verb!=='revoke'&&queueIds&&!queueIds.includes(caseId))submitted.current.delete(key);
  }catch{
   if(current(epoch)){setNotice('uncertain');await refresh(true);}
  }finally{
   if(writeFlight.current===flight){writeFlight.current=null;if(current(epoch))setBusy(false);}
  }
 };
 if(!t)return null;
 const Container=embedded?'div':'main',Title=embedded?'h3':'h1';
 const labels=activityContent[lang.toLowerCase() as keyof typeof activityContent]||activityContent.en;
 return <Container style={embedded?undefined:{maxWidth:850,margin:'auto',padding:24}}><Title>{t.manage}</Title><Link to="/forum">{t.read}</Link>
  {reading&&<p role="status">{copy.loading}</p>}
  {busy&&<p role="status">{copy.pending}</p>}
  {notice&&<p role="alert">{copy[notice]}</p>}
  {(read.mine.status==='error'||read.queue.status==='error')&&<p role="alert">{copy.error}</p>}
  {(read.mine.status==='denied'||read.queue.status==='denied')&&<p role="status">{copy.denied}</p>}
  <button type="button" disabled={reading||busy} onClick={()=>void refresh()}>{copy.retry}</button>
  {mine&&<><h2>{t.restricted}</h2><dl><dt>{labels.level}</dt><dd>{Number.isFinite(mine.restriction.level)?mine.restriction.level:labels.unknown}</dd><dt>{labels.blocked}</dt><dd>{typeof mine.restriction.blocked==='boolean'?(mine.restriction.blocked?labels.yes:labels.no):labels.unknown}</dd><dt>{labels.until}</dt><dd>{mine.restriction.until||'—'}</dd></dl>
   <h2>{t.notices}</h2>{mine.notifications.map(n=><p key={n.id}>#{n.case_id}: {labels.actions[n.action as keyof typeof labels.actions]||labels.unknown} — {n.reason}</p>)}
   {mine.cases.length===0&&mine.notifications.length===0&&<p>{copy.mineEmpty}</p>}
   {mine.cases.filter(c=>c.confirmed_at&&!c.revoked_at).map(c=><p key={c.id}>#{c.id} <button disabled={disabled} onClick={()=>void action(Number(c.id),'appeal')}>{t.appeal}</button></p>)}
  </>}
  <label>{t.reason}<textarea minLength={3} maxLength={2000} value={reason} disabled={busy||reading} onChange={e=>setReason(e.target.value)}/></label>
  {queue&&<><h2>{t.queue}</h2>{queue.length===0&&<p>{copy.queueEmpty}</p>}{queue.map(c=><article key={c.id} style={{border:'1px solid #bbb',padding:16,marginTop:12}}><h3>#{c.id} {c.title}</h3><p style={{whiteSpace:'pre-wrap'}}>{c.review_body||c.content}</p><p>{c.appeal_reason}</p>
   {c.appeal_id?<><button disabled={disabled} onClick={()=>void action(Number(c.id),'resolve-appeal',{revoke:true})}>{t.revoke}</button><button disabled={disabled} onClick={()=>void action(Number(c.id),'resolve-appeal',{revoke:false})}>{t.uphold}</button></>:<>{(['publish','hold','confirm'] as const).map(decision=><button key={decision} disabled={disabled} onClick={()=>void action(Number(c.id),'decision',{decision})}>{t[decision]}</button>)}</>}
  </article>)}<label>{t.caseId}<input type="number" min={1} value={manualCase} disabled={busy||reading} onChange={e=>setManualCase(e.target.value)}/></label><button disabled={disabled||!validId(Number(manualCase))} onClick={()=>void action(Number(manualCase),'revoke')}>{t.revoke}</button></>}
 </Container>;
}
