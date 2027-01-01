import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLang } from '../../context/LanguageContext';
import { adminSections, AdminSection, SectionStatus, ConfirmedMetric } from '../../admin/contracts';
import { adminMessages, syntheticAdminMessages } from '../../admin/adminMessages';
import { SyntheticAdminSource, syntheticAdminFixture } from '../../admin/catalogDirectory';
import { CatalogProvider, demoCatalogProvider } from '../../catalog';
import { catalogTitle, getCatalogMessages } from '../../catalogMessages';
import { useCatalog } from '../../useCatalog';
import { PartnerProvider, demoPartnerProvider } from '../../partnerDirectory';
import AdminPartnersPanel from './AdminPartnersPanel';
import ModerationCenter from '../../pages/ModerationCenter';
import FunctionalStagingGate, { functionalStagingBuild, permits } from '../FunctionalStagingGate';
import DemoClosed from '../DemoClosed';
import { FORUM_API_URL } from '../../forum';
import './AdminShell.css';
import AdminUsersPanel from './AdminUsersPanel';
import { UserDirectoryProvider } from '../../admin/userDirectory';
import AdminAuditPanel from './AdminAuditPanel';
import { AuditDirectoryProvider } from '../../admin/auditDirectory';
import AdminCatalogPanel from './AdminCatalogPanel';

interface Props { catalogProvider?: CatalogProvider; partnerProvider?: PartnerProvider; userProvider?: UserDirectoryProvider; auditProvider?: AuditDirectoryProvider; syntheticSource?:SyntheticAdminSource }
/** Closed staging route only; this permission is not a production administrator role. */
export function StagingAdminShell() {
 const {user,token,loading}=useAuth();
 if(!functionalStagingBuild||loading||!token||!user?.email_verified||!/@example\.invalid$/i.test(user.email))return <DemoClosed/>;
 return <FunctionalStagingGate key={JSON.stringify([user.id,user.email,user.email_verified,token])} permission="moderation"><AdminShell/></FunctionalStagingGate>;
}
export default function AdminShell(props: Props) {
 const { user, token, loading } = useAuth();
 const { lang } = useLang();
 // Remount before rendering a new identity: no previous-session state or permission flash.
 return <SessionShell key={JSON.stringify([user?.id, user?.email, user?.email_verified, token, loading])} {...props} lang={lang}/>;
}
function SessionShell({ catalogProvider = demoCatalogProvider, partnerProvider = demoPartnerProvider, userProvider, auditProvider, syntheticSource, lang }: Props & {lang: string}) {
 const [section, setSection] = useState<AdminSection>('dashboard');
 const [source,setSource]=useState('demo');
 // Fixed synthetic fixture clock, deliberately independent of wall time and rerenders.
 const fixture=useMemo(()=>syntheticAdminFixture(Date.UTC(2027,0,1,12)),[]);
 const synthetic=source==='synthetic'?(syntheticSource??fixture):undefined,s=syntheticAdminMessages(lang);
 const t = adminMessages(lang);
 return <main className="admin-shell"><h1>{t.title}</h1><p>{t.boundary}</p>
  <nav aria-label={t.title}>{adminSections.map((id,i)=><button type="button" key={id} aria-current={section===id?'page':undefined} onClick={()=>setSection(id)}>{t.sections[i]}</button>)}</nav>
  <section aria-label={t.sections[adminSections.indexOf(section)]}><h2>{t.sections[adminSections.indexOf(section)]}</h2>
   {(section==='catalog'||section==='partners')&&<div className="admin-user-filters"><label>{s.source}<select value={source} onChange={e=>setSource(e.target.value)}><option value="demo">{s.demo}</option><option value="synthetic">{s.synthetic}</option></select></label></div>}
   {section==='dashboard' && <CatalogRead key={section} dashboard provider={catalogProvider} lang={lang}/>}
   {section==='catalog' && <AdminCatalogPanel provider={catalogProvider} synthetic={synthetic} lang={lang}/>}
   {section==='partners' && <AdminPartnersPanel provider={partnerProvider} catalogProvider={catalogProvider} synthetic={synthetic} lang={lang}/>}
   {section==='moderation' && <ModerationAccess lang={lang}/>}
   {section==='users' && <AdminUsersPanel provider={userProvider} lang={lang}/>}
   {section==='audit' && <AdminAuditPanel provider={auditProvider} lang={lang}/>}
  </section>
 </main>;
}
function CatalogRead({provider,lang,dashboard}:{provider:CatalogProvider;lang:string;dashboard:boolean}) {
 const t=adminMessages(lang), catalogText=getCatalogMessages(lang), read=useCatalog(provider);
 const [receipt,setReceipt]=useState<{items:typeof read.items;metric:ConfirmedMetric}|null>(null);
 useEffect(()=>{if(read.status==='ready')setReceipt({items:read.items,metric:{value:read.items.length,source:provider===demoCatalogProvider?'demoCatalogProvider':'CatalogProvider',receivedAt:new Date().toISOString()}});},[provider,read.status,read.items]);
 const metric=read.status==='ready'&&receipt!==null&&receipt.items===read.items?receipt.metric:null;
 return <><p>{t.notice}</p>{read.status==='loading'&&<p role="status">{t.loading}</p>}
  {read.status==='error'&&<div role="alert">{t.error} <button type="button" onClick={read.retry}>{t.retry}</button></div>}
  {read.status==='ready'&&read.items.length===0&&<p>{t.empty}</p>}
  {dashboard?<>{metric&&<dl><dt>{t.offers}</dt><dd>{metric.value}</dd><dt>{t.source}</dt><dd>{metric.source}</dd><dt>{t.received}</dt><dd><time dateTime={metric.receivedAt}>{metric.receivedAt}</time></dd></dl>}<p>{t.unknown}</p></>:
   read.status==='ready'&&<ul>{read.items.map(item=><li key={item.id}>{catalogTitle(item,lang)} — {item.seller}; {catalogText.basePrice}: {item.basePrice.toFixed(2)} €; {catalogText.discount}: {item.discountPercent}%; {catalogText.cashback}: {item.cashbackPercent}%</li>)}</ul>}
 </>;
}
function ModerationAccess({lang}:{lang:string}) {
 const {user,token,loading}=useAuth(),t=adminMessages(lang);
 const [attempt,setAttempt]=useState(0),[status,setStatus]=useState<SectionStatus>('denied');
 useEffect(()=>{
  if(loading||!functionalStagingBuild||!token||!user?.email_verified||!/@example\.invalid$/i.test(user.email))return;
  const controller=new AbortController();let alive=true;
  setStatus('loading');
  const timer=setTimeout(()=>{controller.abort();if(alive)setStatus('error');},8000);
  void fetch(FORUM_API_URL+'/forum/staging-access',{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:controller.signal})
   .then(async response=>{if(response.ok)return await response.json();if(response.status===401||response.status===403)return null;throw new Error('Access check failed');})
   .then(payload=>{if(alive&&!controller.signal.aborted)setStatus(permits(payload,user,'moderation')?'ready':'denied');})
   .catch(()=>{if(alive&&!controller.signal.aborted)setStatus('error');})
   .finally(()=>clearTimeout(timer));
  return()=>{alive=false;controller.abort();clearTimeout(timer);};
 },[user,token,loading,attempt]);
 if(status==='ready')return <ModerationCenter embedded/>;
 return <div>{status==='loading'?<p role="status">{t.loading}</p>:status==='error'?<div role="alert">{t.error} <button type="button" onClick={()=>setAttempt(v=>v+1)}>{t.retry}</button></div>:<p>{t.denied}</p>}</div>;
}
