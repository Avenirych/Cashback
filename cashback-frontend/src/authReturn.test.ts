import {act, renderHook} from '@testing-library/react';
import {clearAuthReturn, productIdentity, requestedAuthReturn, RETURN_TTL_MS, safeReturnPath, useAuthReturn} from './authReturn';

afterEach(()=>{clearAuthReturn();jest.useRealTimers();jest.restoreAllMocks();});
test.each(['/shop','/shop?product=1','/shop?product=9007199254740991','/forum','/forum/reviews/new','/bonuses','/bonuses/ads?x=1#demo','/bonuses/research/science'])('strict accepted destination %s',value=>expect(safeReturnPath(value)).toBe(value));
test.each(['//evil.test','https://evil.test','/shop?product=01','/shop?product=0','/shop?product=-1','/shop?product=1e2','/shop?product=9007199254740992','/shop?product=1&product=2','/shop?product=1#x','/shop?product=%31','/%73hop?product=1','/bonuses/../admin','/bonuses/%2e%2e/admin','/bonuses\\evil','/bonuses/a?next=evil','/bonuses/a?x=1&x=2','/profile','/admin','/forum//reviews/new',' /shop','/shop\n'])('rejects bypass or ambiguity %s',value=>expect(safeReturnPath(value)).toBeNull());
test('every control character and oversized destinations are rejected',()=>{for(let i=0;i<32;i++)expect(safeReturnPath('/bonuses/a'+String.fromCharCode(i))).toBeNull();expect(safeReturnPath('/bonuses/'+'a'.repeat(512))).toBeNull();expect(productIdentity('?product=42')).toBe(42);});
const guest={user:null,token:null,loading:false};
test('catalog fragments are unsupported even without a query',()=>expect(safeReturnPath('/shop#other')).toBeNull());
test('outer next must be unique and is decoded exactly once',()=>{
 expect(requestedAuthReturn('?next=%2Fshop%3Fproduct%3D2')).toBe('/shop?product=2');
 expect(requestedAuthReturn('?next=%2Fshop&next=%2Fforum')).toBeNull();
 expect(requestedAuthReturn('?next=%252Fshop')).toBeNull();
});
type Props={kind:'login'|'register'|'verify';next:string|null;session:{user:{id:number}|null;token:string|null;loading:boolean}};
const initial:Props={kind:'register',next:'/shop?product=2',session:guest};
test('one flow survives confirmed registration and verification, then is consumed exactly once',()=>{
 const view=renderHook((p:Props)=>useAuthReturn(p.kind,p.next,p.session),{initialProps:initial});
 expect(view.result.current.path).toBe(initial.next);
 let finish!:ReturnType<typeof view.result.current.begin>;act(()=>{finish=view.result.current.begin();});
 expect(view.result.current.path).toBeNull();
 view.rerender({...initial,session:{user:{id:1},token:'pending-fixture',loading:false}});
 expect(view.result.current.path).toBeNull();act(()=>{expect(finish()).toBe(true);});expect(view.result.current.path).toBe(initial.next);
 view.rerender({kind:'verify',next:null,session:{user:{id:1},token:'pending-fixture',loading:false}});
 act(()=>{finish=view.result.current.begin();expect(finish()).toBe(true);});
 view.rerender({kind:'verify',next:null,session:{user:{id:1},token:'verified-fixture',loading:false}});
 expect(view.result.current.path).toBe(initial.next);act(()=>{expect(view.result.current.consume()).toBe(initial.next);expect(view.result.current.consume()).toBeNull();});
});
test.each(['logout','account','token','unrelated'] as const)('%s invalidates the old destination',reason=>{
 const p:Props={...initial,session:{user:{id:1},token:'fixture-a',loading:false}};
 const view=renderHook((p:Props)=>useAuthReturn(p.kind,p.next,p.session),{initialProps:p});
 view.rerender(reason==='unrelated'?{...p,kind:'login',next:null}:{...p,session:reason==='logout'?guest:{user:{id:reason==='account'?2:1},token:'fixture-b',loading:false}});
 expect(view.result.current.path).toBeNull();
});
test('expiry, storage denial and unmounted late authentication fail closed',async()=>{
 jest.useFakeTimers();jest.spyOn(Storage.prototype,'getItem').mockImplementation(()=>{throw Error('denied');});jest.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw Error('denied');});
 const view=renderHook(()=>useAuthReturn('login',initial.next,guest));expect(view.result.current.path).toBe(initial.next);
 let finish!:ReturnType<typeof view.result.current.begin>;act(()=>{finish=view.result.current.begin();jest.advanceTimersByTime(RETURN_TTL_MS);});expect(view.result.current.path).toBeNull();expect(finish()).toBe(false);
 view.unmount();await Promise.resolve();
 const utils=renderHook(()=>useAuthReturn('register',initial.next,guest));act(()=>{finish=utils.result.current.begin();});utils.unmount();expect(finish()).toBe(false);await Promise.resolve();
 expect(Storage.prototype.setItem).not.toHaveBeenCalled();
});
