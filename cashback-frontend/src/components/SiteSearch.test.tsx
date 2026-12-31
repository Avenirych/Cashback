import React from 'react';
import userEvent from '@testing-library/user-event';
import {render,screen,fireEvent,waitFor,act} from '@testing-library/react';
import {MemoryRouter,useLocation} from 'react-router';
import Header from './Header';
import SiteSearch, {getPublicSearchPages} from './SiteSearch';
let mockLanguage='ru';
jest.mock('../context/LanguageContext',()=>({useLang:()=>({lang:mockLanguage,setLang:jest.fn()})}));
jest.mock('../context/AuthContext',()=>({useAuth:()=>({user:null,forumUser:null,logout:jest.fn()})}));
const pages=[{path:'/faq',title:'Часто задаваемые вопросы',titleEn:'FAQ',text:'Кешбэк не появился. Свяжитесь со службой поддержки.'},{path:'/privacy',title:'Политика конфиденциальности',titleEn:'Privacy Policy',text:'Personal data retention and security'}];
function Location(){return <span data-testid="location">{useLocation().pathname+useLocation().search}</span>}
beforeEach(()=>{mockLanguage='ru';global.fetch=jest.fn().mockResolvedValue({ok:true,json:async()=>pages});});
function setup(entry='/',header=false){return render(<MemoryRouter initialEntries={[entry]}>{header?<Header/>:<SiteSearch resultsPage/>}<Location/></MemoryRouter>)}
test.each([['ru','Результаты поиска'],['en','Search results'],['de','Suchergebnisse'],['fr','Résultats de recherche']])('%s results heading is localized',async(lang,title)=>{mockLanguage=lang;await act(async()=>{setup('/search?q=faq');});expect(screen.getByRole('heading',{level:1,name:title})).toBeInTheDocument();});
test.each(['button','enter'])('header %s submission navigates to editable search results',async(method)=>{await act(async()=>{setup('/',true);});const input=screen.getByPlaceholderText('Поиск по сайту');fireEvent.change(input,{target:{value:'кешбэк'}});if(method==='button')fireEvent.click(screen.getByRole('button',{name:'Найти'}));else userEvent.type(input,'{enter}');expect(screen.getByTestId('location')).toHaveTextContent('/search?q=');expect(screen.getByRole('link',{name:'О нас'})).toBeInTheDocument();expect(screen.getByRole('button',{name:'Вход / Регистрация'})).toBeInTheDocument();});
test('English header labels',async()=>{mockLanguage='en';await act(async()=>{setup('/',true);});expect(screen.getByPlaceholderText('Search the site')).toBeInTheDocument();expect(screen.getByRole('button',{name:'Search'})).toBeInTheDocument();});
test('direct search route displays indexed content excerpts and safe links',async()=>{setup('/search?q=retention');const link=await screen.findByRole('link',{name:/Privacy|Политика/});expect(link).toHaveAttribute('href','/privacy');expect(link).toHaveTextContent('retention');});
test('Russian content search and editing query',async()=>{setup('/search?q=Свяжитесь');expect(await screen.findByRole('link',{name:/Часто/})).toHaveAttribute('href','/faq');fireEvent.change(screen.getByRole('searchbox'),{target:{value:'zzzznomatch'}});expect(screen.getByText('Ничего не найдено')).toBeInTheDocument();});
test('empty input does not navigate',async()=>{await act(async()=>{setup('/',true);});fireEvent.click(screen.getByRole('button',{name:'Найти'}));expect(screen.getByTestId('location')).toHaveTextContent('/');expect(screen.queryByText('Ничего не найдено')).not.toBeInTheDocument();});
test('index cannot inject external or private links',async()=>{(fetch as jest.Mock).mockResolvedValue({ok:true,json:async()=>[{path:'https://evil.test',title:'evil',titleEn:'evil',text:'secret'},{path:'/profile',title:'private',titleEn:'private',text:'secret'}]});setup('/search?q=secret');await waitFor(()=>expect(fetch).toHaveBeenCalled());expect(screen.getByText('Ничего не найдено')).toBeInTheDocument();});
test('unmount aborts pending index request without unhandled rejection',()=>{let signal:AbortSignal;(fetch as jest.Mock).mockImplementation((_url,options)=>{signal=options.signal;return new Promise(()=>{});});const view=setup();view.unmount();expect(signal!.aborted).toBe(true);});
test('an abort-aware index request settles on unmount without logging a failure',async()=>{
 const warning=jest.spyOn(console,'warn').mockImplementation(()=>{});let settled=false;
 try {(fetch as jest.Mock).mockImplementation((_url,options)=>new Promise((_resolve,reject)=>{options.signal.addEventListener('abort',()=>{settled=true;reject(new DOMException('Aborted','AbortError'));},{once:true});}));
 const view=setup();view.unmount();await waitFor(()=>expect(settled).toBe(true));expect(warning).not.toHaveBeenCalled();
 } finally {warning.mockRestore();}
});


test('public search routes match the generated index',()=>{
  const index=require('../../public/search-index.json') as Array<{path:string}>;
  const paths=getPublicSearchPages(false).map(page=>page.path).sort();
  expect(paths).toHaveLength(17);
  expect(paths).toEqual(index.map(page=>page.path).sort());
});

test('functional staging excludes the protected moderation destination',()=>{
  const normal=getPublicSearchPages(false).map(page=>page.path);
  const staging=getPublicSearchPages(true).map(page=>page.path);
  expect(staging).toHaveLength(16);
  expect(staging).not.toContain('/forum/moderation');
  expect(staging).toContain('/activity-limits');
  expect(staging).toEqual(normal.filter(path=>path!=='/forum/moderation'));
});

test.each([
  ['/activity-limits','activitymarker'],
  ['/forum/moderation','moderationmarker']
])('new public route %s accepts indexed content',async(path,marker)=>{
  (fetch as jest.Mock).mockResolvedValue({
    ok:true,
    json:async()=>[{path,title:'Public document',titleEn:'Public document',text:marker}]
  });
  setup('/search?q='+marker);
  expect(await screen.findByRole('link',{name:/Public document/})).toHaveAttribute('href',path);
});

test.each([
  ['de','/cookies','Cookie-Richtlinie'],
  ['fr','/cookies','Politique de cookies'],
  ['de','/product-offers','Produktangebote'],
  ['fr','/product-offers','Offres de produits'],
  ['de','/forum/rules','Forenregeln'],
  ['fr','/forum/rules','R\u00e8gles du forum'],
  ['de','/activity-limits','Aktivit\u00e4tsregeln'],
  ['fr','/activity-limits','R\u00e8gles d\u2019activit\u00e9'],
  ['de','/forum/moderation','Moderation, Mitteilungen und Einspr\u00fcche'],
  ['fr','/forum/moderation','Mod\u00e9ration, notifications et recours']
])('localized search title %s %s',async(language,path,title)=>{
  mockLanguage=language;
  (fetch as jest.Mock).mockResolvedValue({
    ok:true,
    json:async()=>[{path,title:'Document',titleEn:'Document',text:'localizedmarker'}]
  });
  setup('/search?q=localizedmarker');
  expect(await screen.findByRole('link',{name:new RegExp(title)})).toHaveAttribute('href',path);
});
