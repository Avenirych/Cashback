import { createSyntheticStorefrontSource, readSyntheticStorefront, storefrontRows, SyntheticStorefrontSource } from './storefrontProvider';
import { createImportScope, startImport, finishImport } from './importReceipt';
import { createSyntheticReadProvider } from './providerContracts';
import { syntheticSource, syntheticPolicy, syntheticSnapshot } from './syntheticAdapter';
import { storefrontMessages } from './storefrontMessages';
const reference=Date.UTC(2027,0,1,12);
function accepted(value:unknown=syntheticSnapshot(reference)) {
  const start=startImport(createImportScope('storefront-test'),syntheticSource,{id:'one',order:1,referenceTime:reference});
  return finishImport(start.scope,start.ticket!,{kind:'snapshot',value,policy:syntheticPolicy}).scope;
}
function source(value:unknown=syntheticSnapshot(reference),time=reference) {
  return createSyntheticStorefrontSource(createSyntheticReadProvider(accepted(value)),time);
}
test('explicit issued source preserves exact identities, currency, units and provenance',async()=>{
  const injected=source(),read=await readSyntheticStorefront(injected,new AbortController().signal),row=read.view!.catalog.offers[0];
  expect(injected.kind).toBe('synthetic-snapshot');expect(Object.isFrozen(injected)).toBe(true);expect(read.status).toBe('ready');
  expect(row.price).toEqual({currency:'GBP',minorUnits:12345});expect(row.advertisedCashback).toEqual({basisPoints:500,meaning:'advertised-only'});
  expect(JSON.parse(row.offerId)).toEqual(['synthetic','alpha','offer','offer-1']);expect(JSON.parse(row.productId)).toEqual(['synthetic','alpha','product','product-1']);
  expect(row.provenance.offerObservedAt).toBe(new Date(reference).toISOString());expect(row.actionable).toBe(false);expect(JSON.stringify(read)).not.toContain('https:');
});
test('forged and copied injection contracts are unavailable without provider dispatch',async()=>{
  const issued=source(),read=jest.fn(issued.provider.read),fake={...issued,provider:{kind:'synthetic-snapshot' as const,read}};
  await expect(readSyntheticStorefront(fake,new AbortController().signal)).resolves.toEqual({status:'unavailable',view:null});expect(read).not.toHaveBeenCalled();
});
test('production refuses factory and previously issued source before provider dispatch',async()=>{
  const read=jest.fn(source().provider.read),issued=createSyntheticStorefrontSource({kind:'synthetic-snapshot',read},reference),env=process.env as Record<string,string|undefined>,old=env.NODE_ENV;
  env.NODE_ENV='production';
  try {
    expect(()=>createSyntheticStorefrontSource(issued.provider,reference)).toThrow('SYNTHETIC_STOREFRONT_DENIED');
    await expect(readSyntheticStorefront(issued,new AbortController().signal)).resolves.toEqual({status:'unavailable',view:null});expect(read).not.toHaveBeenCalled();
  } finally { env.NODE_ENV=old; }
});
test.each([NaN,-1,Infinity,1.5])('invalid reference %s fails before provider use',time=>{
  const read=jest.fn();expect(()=>createSyntheticStorefrontSource({kind:'synthetic-snapshot',read},time)).toThrow();expect(read).not.toHaveBeenCalled();
});
test('cancel before read and before asynchronous publication rejects',async()=>{
  const injected=source(),c=new AbortController();c.abort();await expect(readSyntheticStorefront(injected,c.signal)).rejects.toThrow('CANCELLED');
  const next=new AbortController(),pending=readSyntheticStorefront(injected,next.signal);next.abort();await expect(pending).rejects.toThrow('CANCELLED');
});
test('contradictory live classification and clock mismatch fail closed',async()=>{
  const view=source().provider.read(reference);
  const live=createSyntheticStorefrontSource({kind:'synthetic-snapshot',read:()=>({...view,source:{...view.source,live:true as false}})},reference);
  await expect(readSyntheticStorefront(live,new AbortController().signal)).rejects.toThrow('SYNTHETIC_STOREFRONT_VIEW');
  const wrong=createSyntheticStorefrontSource({kind:'synthetic-snapshot',read:()=>({...view,catalog:{...view.catalog,referenceTime:reference+1}})},reference);
  await expect(readSyntheticStorefront(wrong,new AbortController().signal)).rejects.toThrow('SYNTHETIC_STOREFRONT_VIEW');
});
test('empty, unavailable and loading remain distinct without fallback',async()=>{
  const raw=syntheticSnapshot(reference),empty=source({...raw,sellers:[],products:[],offers:[]});
  expect((await readSyntheticStorefront(empty,new AbortController().signal)).status).toBe('empty');
  const never=createSyntheticStorefrontSource(createSyntheticReadProvider(createImportScope('never')),reference);
  expect((await readSyntheticStorefront(never,new AbortController().signal)).status).toBe('unavailable');
  const loading=startImport(createImportScope('loading'),syntheticSource,{id:'one',order:1,referenceTime:reference});
  expect((await readSyntheticStorefront(createSyntheticStorefrontSource(createSyntheticReadProvider(loading.scope),reference),new AbortController().signal)).status).toBe('loading');
});
test('failed import retains accepted state and source-bound failure independently',async()=>{
  const next=startImport(accepted(),syntheticSource,{id:'two',order:2,referenceTime:reference});
  const failed=finishImport(next.scope,next.ticket!,{kind:'unavailable'}),injected=createSyntheticStorefrontSource(createSyntheticReadProvider(failed.scope),reference);
  const read=await readSyntheticStorefront(injected,new AbortController().signal);
  expect(read.status).toBe('failed');expect(read.view!.catalog.offers).toHaveLength(1);expect(read.view!.admin.sources[0].importState).toBe('failure-with-retained-data');
});
test.each([[reference,'available'],[reference+3599999,'available'],[reference+3600000,'expired'],[reference-1,'future']])('exact supplied clock %s yields %s',async(time,status)=>{
  const read=await readSyntheticStorefront(source(undefined,time as number),new AbortController().signal);expect(read.view!.catalog.offers[0].status).toBe(status);
});
test('stale boundary and unavailable do not become eligible or actionable',()=>{
  const raw=syntheticSnapshot(reference),old=source({...raw,offers:[{...raw.offers[0],validUntil:null}]},reference+86400000);
  expect(old.provider.read(old.referenceTime).catalog.offers[0]).toEqual(expect.objectContaining({status:'stale',eligible:false,actionable:false}));
  expect(source({...raw,offers:[{...raw.offers[0],available:false}]}).provider.read(reference).catalog.offers[0].status).toBe('unavailable');
});
test('currency filter precedes monetary ordering, with identity tie-break and no mixed sorting',()=>{
  const raw=syntheticSnapshot(reference),view=source({...raw,offers:[raw.offers[0],{...raw.offers[0],externalId:'eur',price:{currency:'EUR',minorUnits:1},cashbackBps:1}]}).provider.read(reference),base={search:'',seller:'',currency:'',availability:'',sort:'identity' as const};
  expect(()=>storefrontRows(view.catalog.offers,{...base,sort:'price'})).toThrow('CURRENCY_REQUIRED');
  expect(storefrontRows(view.catalog.offers,{...base,currency:'EUR',sort:'price'}).map(row=>row.price.currency)).toEqual(['EUR']);
  expect(storefrontRows(view.catalog.offers,{...base,sort:'cashback'})[0].price.minorUnits).toBe(12345);
  expect(storefrontRows(view.catalog.offers,{...base,search:'missing'})).toEqual([]);
  expect(storefrontRows(view.catalog.offers,{...base,seller:'another'})).toEqual([]);
  expect(storefrontRows(view.catalog.offers,{...base,availability:'expired'})).toEqual([]);
});
test.each(['ru','en','de','fr'])('complete localized storefront shape (%s)',lang=>{
  const text=storefrontMessages(lang);expect(Object.keys(text)).toEqual(Object.keys(storefrontMessages('en')));expect(Object.values(text).every(value=>typeof value!=='string'||value.length>0)).toBe(true);
  expect(Object.keys(text.states)).toEqual(['available','unavailable','expired','stale','future']);
});
// Compile-time discriminant: synthetic identities cannot be submitted to legacy load().
const shape: Pick<SyntheticStorefrontSource,'kind'>={kind:'synthetic-snapshot'};
test('synthetic discriminant is not legacy DEMO',()=>expect(shape.kind).not.toBe('demo'));
