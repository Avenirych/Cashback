import {fireEvent,render,screen} from '@testing-library/react';
import {LanguageProvider,useLang} from './LanguageContext';

function Probe(){
 const {lang,setLang}=useLang();
 return <><output data-testid="language">{lang}</output><button onClick={()=>setLang('DE')}>German</button></>;
}
const mount=()=>render(<LanguageProvider><Probe/></LanguageProvider>);
beforeEach(()=>{localStorage.clear();});
afterEach(()=>{jest.restoreAllMocks();});

test.each(['ru','EN','de','fr'])('restores supported saved language %s',value=>{
 localStorage.setItem('lang',value);mount();
 expect(screen.getByTestId('language')).toHaveTextContent(value.toLowerCase());
});

test.each(['unsupported','fr-CA',''])('preserves unsupported saved values for explicit document-language handling: %s',value=>{
 localStorage.setItem('lang',value);mount();
 expect(screen.getByTestId('language')).toHaveTextContent((value || 'en').toLowerCase());
});

test('storage denial does not crash startup or block in-memory language changes',()=>{
 jest.spyOn(Storage.prototype,'getItem').mockImplementation(()=>{throw new DOMException('Denied','SecurityError');});
 jest.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw new DOMException('Denied','SecurityError');});
 mount();expect(screen.getByTestId('language')).toHaveTextContent('en');
 fireEvent.click(screen.getByText('German'));
 expect(screen.getByTestId('language')).toHaveTextContent('de');
});
