import { act, fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import Shop from './Shop';
import ProductOffers from './ProductOffers';
import { LanguageProvider } from '../context/LanguageContext';
import { CatalogProvider } from '../catalog';
import { createSyntheticStorefrontSource, StorefrontSource } from '../partnerIntegration/storefrontProvider';
import { storefrontMessages } from '../partnerIntegration/storefrontMessages';
import { createSyntheticReadProvider, SyntheticView } from '../partnerIntegration/providerContracts';
import { createImportScope, startImport, finishImport } from '../partnerIntegration/importReceipt';
import { syntheticPolicy, syntheticSnapshot, syntheticSource } from '../partnerIntegration/syntheticAdapter';

let mockAuth:any;
jest.mock('../context/AuthContext',()=>({useAuth:()=>mockAuth}));
const reference=Date.UTC(2027,0,1,12);
const demo:CatalogProvider={load:async()=>[]};
function scope(value:unknown=syntheticSnapshot(reference)) {
  const pending=startImport(createImportScope('storefront-ui'),syntheticSource,{id:'one',order:1,referenceTime:reference});
  return finishImport(pending.scope,pending.ticket!,{kind:'snapshot',value,policy:syntheticPolicy}).scope;
}
function source(value:unknown=syntheticSnapshot(reference),time=reference) {
  return createSyntheticStorefrontSource(createSyntheticReadProvider(scope(value)),time);
}
function Route(){const location=useLocation();return <output data-testid="route">{location.pathname+location.search}</output>;}
function tree(injected?:StorefrontSource,lang='en',page:'shop'|'offers'='shop',entry='/shop') {
  return <MemoryRouter initialEntries={[entry]}><LanguageProvider>{page==='shop'?<Shop lang={lang} source={injected} provider={demo}/>:<ProductOffers source={injected} provider={demo}/>}<Route/></LanguageProvider></MemoryRouter>;
}
function deferredSource() {
  const completions:((view:SyntheticView)=>void)[]=[],read=jest.fn(()=>new Promise<SyntheticView>(resolve=>completions.push(resolve)));
  return {injected:createSyntheticStorefrontSource({kind:'synthetic-snapshot',read:read as unknown as (time:number)=>SyntheticView},reference),completions,read};
}
beforeEach(()=>{
  localStorage.clear();localStorage.setItem('lang','en');mockAuth={user:null,token:null,loading:false};
  jest.spyOn(global,'fetch').mockRejectedValue(new Error('Unexpected external request'));
});
afterEach(()=>{expect(global.fetch).not.toHaveBeenCalled();jest.restoreAllMocks();jest.useRealTimers();localStorage.clear();});

test.each(['ru','en','de','fr'])('Shop synthetic labels, exact money/rate and accessible identity details (%s)',async lang=>{
  const t=storefrontMessages(lang),injected=source();render(tree(injected,lang));
  const card=await screen.findByRole('article',{name:'Synthetic product'});
  expect(screen.getByRole('heading',{level:1,name:t.title})).toBeVisible();expect(screen.getByText(t.classification)).toBeVisible();
  expect(card.textContent).toContain(new Intl.NumberFormat(lang,{style:'currency',currency:'GBP'}).format(123.45));
  expect(card.textContent).toContain(new Intl.NumberFormat(lang,{style:'percent',maximumFractionDigits:2}).format(.05));
  expect(screen.getByLabelText(t.currency)).toBeVisible();expect(screen.getByLabelText(t.search)).toBeVisible();
  expect(within(card).getByText(t.details,{selector:'summary'})).toBeVisible();
  expect(card.textContent).toContain(injected.provider.read(reference).catalog.offers[0].offerId);
  expect(within(card).getByRole('button',{name:t.disabled})).toBeDisabled();expect(screen.queryByRole('img')).toBeNull();expect(screen.queryByRole('link')).toBeNull();
});
test.each(['ru','en','de','fr'])('ProductOffers shares localized read-only presentation without legacy averages (%s)',async lang=>{
  localStorage.setItem('lang',lang);const t=storefrontMessages(lang);render(tree(source(),lang,'offers','/product-offers'));
  expect(await screen.findByRole('article')).toBeVisible();expect(screen.getByRole('heading',{level:1,name:t.offers})).toBeVisible();
  expect(screen.queryByRole('table')).toBeNull();expect(screen.queryByRole('link')).toBeNull();expect(screen.queryByRole('img')).toBeNull();
});
test('query and persistent preference cannot activate synthetic mode; explicit DEMO discriminant works',async()=>{
  localStorage.setItem('catalog-source','synthetic');render(tree({kind:'demo',provider:demo},'en','shop','/shop?source=synthetic'));
  await screen.findByText('Invalid product link.');expect(screen.queryByRole('heading',{name:'Synthetic catalog'})).toBeNull();expect(screen.getByText('240')).toBeVisible();
});
test('copied unissued contract is unavailable, never DEMO fallback',async()=>{
  const injected=source();render(tree({...injected}));expect(await screen.findByText(storefrontMessages('en').unavailable)).toBeVisible();expect(screen.queryByRole('article')).toBeNull();expect(screen.queryByText('240')).toBeNull();
});
test('production denies an issued source without calling provider',async()=>{
  const original=source(),read=jest.fn(original.provider.read),injected=createSyntheticStorefrontSource({kind:'synthetic-snapshot',read},reference),env=process.env as Record<string,string|undefined>,old=env.NODE_ENV;
  env.NODE_ENV='production';
  try {render(tree(injected));expect(await screen.findByText(storefrontMessages('en').unavailable)).toBeVisible();expect(read).not.toHaveBeenCalled();}
  finally {env.NODE_ENV=old;}
});
test('mixed currencies filter before price sort, search/seller/status filters and pagination remain deterministic',async()=>{
  const raw=syntheticSnapshot(reference),injected=source({...raw,offers:Array.from({length:30},(_,i)=>({...raw.offers[0],externalId:`offer-${String(i).padStart(2,'0')}`,price:{currency:i<15?'GBP':'EUR',minorUnits:100+i},cashbackBps:i,available:i!==29}))});
  const read=jest.fn(injected.provider.read),observed=createSyntheticStorefrontSource({kind:'synthetic-snapshot',read},reference);render(tree(observed));
  await screen.findAllByRole('article');expect(screen.getAllByRole('article')).toHaveLength(25);expect(screen.getByRole('option',{name:'Price (select one currency)'})).toBeDisabled();
  fireEvent.click(screen.getByRole('button',{name:'Next page'}));expect(screen.getByText('Page: 2 / 2')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Currency'),{target:{value:'EUR'}});fireEvent.change(screen.getByLabelText('Order offers'),{target:{value:'price'}});
  expect(screen.getAllByRole('article')).toHaveLength(15);expect(screen.getByText('Page: 1 / 1')).toBeVisible();expect(screen.getAllByRole('article').every(card=>!card.textContent?.includes('(GBP)'))).toBe(true);
  fireEvent.change(screen.getByLabelText('Availability / freshness'),{target:{value:'unavailable'}});expect(screen.getAllByRole('article')).toHaveLength(1);
  fireEvent.change(screen.getByLabelText('Seller'),{target:{value:observed.provider.read(reference).catalog.offers[0].sellerId}});
  fireEvent.change(screen.getByLabelText('Search products or identities'),{target:{value:'offer-29'}});expect(screen.getAllByRole('article')).toHaveLength(1);
  fireEvent.change(screen.getByLabelText('Search products or identities'),{target:{value:'not-found'}});expect(screen.getByText('No matching synthetic offers.')).toBeVisible();
  expect(read).toHaveBeenCalledTimes(2); // one UI read, one explicit identity observation above
});
test.each([[reference-1,'future'],[reference+3600000,'expired'],[reference+86400000,'stale']])('supplied reference %s renders %s without actionable records',async(time,status)=>{
  const raw=syntheticSnapshot(reference),injected=source({...raw,offers:[{...raw.offers[0],validUntil:status==='stale'?null:raw.offers[0].validUntil}]},time as number);
  render(tree(injected));const card=await screen.findByRole('article');expect(card).toHaveTextContent(storefrontMessages('en').states[status as 'stale']);expect(within(card).getByRole('button')).toBeDisabled();
});
test('valid empty and unavailable have distinct messages, no invented records',async()=>{
  const raw=syntheticSnapshot(reference),view=render(tree(source({...raw,sellers:[],products:[],offers:[]})));
  expect(await screen.findByText('Valid empty snapshot.')).toBeVisible();expect(screen.queryByRole('article')).toBeNull();
  view.rerender(tree(createSyntheticStorefrontSource(createSyntheticReadProvider(createImportScope('never')),reference)));
  expect(await screen.findByText(storefrontMessages('en').unavailable)).toBeVisible();expect(screen.queryByText('Valid empty snapshot.')).toBeNull();
});
test('failed import retains accepted data, provider exception is sanitized without fallback',async()=>{
  const next=startImport(scope(),syntheticSource,{id:'two',order:2,referenceTime:reference}),failed=finishImport(next.scope,next.ticket!,{kind:'unavailable'});
  const view=render(tree(createSyntheticStorefrontSource(createSyntheticReadProvider(failed.scope),reference)));
  expect(await screen.findByRole('alert')).toHaveTextContent(storefrontMessages('en').failed);expect(screen.getByText('Previously accepted data')).toBeVisible();expect(screen.getByRole('article')).toBeVisible();
  view.rerender(tree(createSyntheticStorefrontSource({kind:'synthetic-snapshot',read:()=>{throw Error('PRIVATE_PAYLOAD');}},reference)));
  expect(await screen.findByRole('alert')).toHaveTextContent(storefrontMessages('en').error);expect(screen.queryByRole('article')).toBeNull();expect(screen.queryByText(/PRIVATE_PAYLOAD/)).toBeNull();expect(screen.queryByText('240')).toBeNull();
});
test('synthetic identities never enter numeric product restore, registration or commercial actions',async()=>{
  mockAuth={user:{id:1,email:'one@example.invalid',email_verified:true},token:'synthetic',loading:false};
  const injected=source(),entry='/shop?product='+encodeURIComponent(injected.provider.read(reference).catalog.offers[0].productId);render(tree(injected,'en','shop',entry));
  const card=await screen.findByRole('article');fireEvent.click(within(card).getByRole('button'));expect(screen.getByTestId('route')).toHaveTextContent(entry);expect(screen.queryByRole('dialog')).toBeNull();expect(screen.queryByText('Selected product opened.')).toBeNull();
});
test('provider replacement and DEMO switching cancel old publications and clear synthetic data',async()=>{
  const first=deferredSource(),replacement=source(),view=render(tree(first.injected));expect(within(screen.getByRole('main')).getByRole('status')).toHaveTextContent('Loading synthetic snapshot');
  view.rerender(tree(replacement));await screen.findByRole('article');
  await act(async()=>first.completions[0]({...replacement.provider.read(reference),catalog:{...replacement.provider.read(reference).catalog,offers:[]}}));expect(screen.getByRole('article')).toBeVisible();
  view.rerender(tree());await screen.findByText('No offers are available yet.');expect(screen.queryByRole('heading',{name:'Synthetic catalog'})).toBeNull();expect(screen.getByText('240')).toBeVisible();
});
test.each(['logout','token','user'] as const)('session %s rejects previous-session late data',async mode=>{
  mockAuth={user:{id:1,email:'one@example.invalid',email_verified:true},token:'one',loading:false};const pending=deferredSource(),data=source().provider.read(reference),view=render(tree(pending.injected));
  mockAuth=mode==='logout'?{user:null,token:null,loading:false}:mode==='token'?{...mockAuth,token:'two'}:{...mockAuth,user:{...mockAuth.user,id:2}};view.rerender(tree(pending.injected));
  expect(pending.read).toHaveBeenCalledTimes(2);await act(async()=>pending.completions[0](data));expect(screen.queryByRole('article')).toBeNull();
  await act(async()=>pending.completions[1](data));expect(screen.getByRole('article')).toBeVisible();
});
test('unmount and bounded timeout prevent late rendering; no automatic retry',async()=>{
  jest.useFakeTimers();const pending=deferredSource(),data=source().provider.read(reference),view=render(tree(pending.injected));
  await act(async()=>{jest.advanceTimersByTime(8000);});expect(screen.getByRole('alert')).toHaveTextContent(storefrontMessages('en').error);
  await act(async()=>pending.completions[0](data));expect(screen.queryByRole('article')).toBeNull();expect(pending.read).toHaveBeenCalledTimes(1);
  view.unmount();expect(screen.queryByRole('main')).toBeNull();
});
test('unmount while a read is pending rejects its late completion',async()=>{
  const pending=deferredSource(),data=source().provider.read(reference),view=render(tree(pending.injected));view.unmount();
  await act(async()=>pending.completions[0](data));expect(screen.queryByRole('main')).toBeNull();expect(pending.read).toHaveBeenCalledTimes(1);
});
test('rerender keeps supplied time stable and accessible native filter controls',async()=>{
  const injected=source(),view=render(tree(injected));const card=await screen.findByRole('article'),time=within(card).getByText(/UTC$/,{selector:'time'}).textContent;
  screen.getByLabelText('Search products or identities').focus();expect(screen.getByLabelText('Search products or identities')).toHaveFocus();
  view.rerender(tree(injected));await waitFor(()=>expect(within(screen.getByRole('article')).getByText(/UTC$/,{selector:'time'}).textContent).toBe(time));
});
