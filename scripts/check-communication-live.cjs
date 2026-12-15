// Invoked by partner.tests_communication_browser against a Django LiveServer and isolated DB.
// Mounts production components and proxy; only Next cookies/navigation use test adapters.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const { AsyncLocalStorage } = require('node:async_hooks');
const { spawn, execFileSync } = require('node:child_process');
const { build } = require('esbuild');
const root = path.resolve(__dirname,'..');
const pause = ms => new Promise(resolve => setTimeout(resolve,ms));
const cache = path.join(root,'node_modules/.cache');
fs.mkdirSync(cache,{recursive:true});
const output = fs.mkdtempSync(path.join(cache,'communication-live-'));
let browser, socket, server;

async function main() {
  assert.ok(/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(process.env.COMMUNICATION_BACKEND_URL || ''),'Only a local test backend is allowed');
  const credentials = JSON.parse(fs.readFileSync(process.env.COMMUNICATION_TEST_CREDENTIALS,'utf8'));
  process.env.NEXT_PUBLIC_API_URL = process.env.COMMUNICATION_BACKEND_URL;
  const src = path.join(root,'src').replaceAll('\\','/');
  const harness = path.join(output,'harness.tsx');
  fs.writeFileSync(harness,`import React from 'react';import {createRoot} from 'react-dom/client';import CommunicationScreen from '${src}/components/communication/CommunicationScreen';import PartnerCommunicationCard from '${src}/components/communication/PartnerCommunicationCard';createRoot(document.getElementById('root')).render(<main className="mx-auto max-w-6xl p-4 sm:p-8">{location.pathname==='/dashboard/owner'?<PartnerCommunicationCard ridParam={location.search}/>:<CommunicationScreen admin={location.pathname==='/dashboard/admin'}/>}</main>);`);
  const navigation = `import {useSyncExternalStore} from 'react';const sub=cb=>{window.addEventListener('popstate',cb);return()=>window.removeEventListener('popstate',cb)};export function useSearchParams(){return new URLSearchParams(useSyncExternalStore(sub,()=>location.search,()=>''))}export function useRouter(){return {push(url){history.pushState(null,'',url);window.dispatchEvent(new Event('popstate'))}}}`;
  await build({entryPoints:[harness],bundle:true,outfile:path.join(output,'app.js'),platform:'browser',jsx:'automatic',tsconfig:path.join(root,'tsconfig.json'),plugins:[{name:'test-navigation',setup(b){
    b.onResolve({filter:/^next\/(link|navigation)$/},args=>({path:args.path,namespace:'fixture'}));
    b.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:args.path==='next/link'?'import React from "react";export default function Link(p){return React.createElement("a",p)}':navigation,loader:'js',resolveDir:root}));
  }}]});
  const serverEntry = path.join(output,'server.ts');
  fs.writeFileSync(serverEntry,`export {communicationProxy} from '${src}/lib/communication/server';export {issueCsrf,communicationSession} from '${src}/lib/communication/csrf';`);
  await build({entryPoints:[serverEntry],bundle:true,outfile:path.join(output,'server.cjs'),platform:'node',format:'cjs',external:['next','next/*'],tsconfig:path.join(root,'tsconfig.json'),plugins:[{name:'test-cookie-context',setup(b){
    b.onResolve({filter:/^@\/lib\/apiProxy$/},()=>({path:'cookie-adapter',namespace:'fixture'}));
    b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export async function getAccessToken(){return globalThis.__communicationContext.getStore()?.access??""}',loader:'js'}));
  }}]});
  const {communicationProxy,issueCsrf,communicationSession} = require(path.join(output,'server.cjs'));
  globalThis.__communicationContext = new AsyncLocalStorage();
  fs.writeFileSync(path.join(output,'input.css'),fs.readFileSync(path.join(root,'src/app/globals.css'),'utf8').replace(/^@import[^\n]*\n/gm,''));
  execFileSync(process.execPath,[path.join(root,'node_modules/tailwindcss/lib/cli.js'),'-i',path.join(output,'input.css'),'-o',path.join(output,'app.css'),'--content',[harness,path.join(root,'src/components/communication/*.tsx')].join(',')],{windowsHide:true,stdio:'pipe'});
  let base;
  server = http.createServer(async(req,res)=>{
    try {
      const url = new URL(req.url,base);
      if (url.pathname==='/app.js'||url.pathname==='/app.css') {res.setHeader('Content-Type',url.pathname.endsWith('.js')?'application/javascript':'text/css');res.end(fs.readFileSync(path.join(output,url.pathname.slice(1))));return;}
      if (url.pathname.startsWith('/api/partner-communication/')) {
        const match = /(?:^|;\s*)access_token=([^;]+)/.exec(req.headers.cookie || '');
        const access = match ? decodeURIComponent(match[1]) : '';
        if (url.pathname==='/api/partner-communication/csrf') {res.setHeader('Content-Type','application/json');res.end(JSON.stringify({token:issueCsrf(access),session:communicationSession(access)}));return;}
        const parts = url.pathname.slice('/api/partner-communication/'.length).split('/');
        const side = parts.shift();
        const chunks = [];for await(const chunk of req)chunks.push(chunk);
        const body = Buffer.concat(chunks);
        const request = new Request(url,{method:req.method,headers:req.headers,...(body.length?{body}: {})});
        const result = await globalThis.__communicationContext.run({access},()=>communicationProxy(request,side,parts.join('/')));
        res.writeHead(result.status,Object.fromEntries(result.headers.entries()));res.end(await result.text());return;
      }
      res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="root"></div><script src="/app.js"></script></html>');
    }catch(error){res.statusCode=500;res.end(JSON.stringify({detail:error.message}));}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base='http://127.0.0.1:'+server.address().port;
  const profile = path.join(output,'chrome-profile');
  browser = spawn(process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:'ignore'});
  let launchError;browser.on('error',error=>{launchError=error;});
  let port;for(let i=0;i<100;i++){if(launchError)throw launchError;try{port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];break;}catch{}await pause(100);}assert.ok(port,'Chrome starts');
  const targets=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket=new WebSocket(targets.find(target=>target.type==='page').webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  let sequence=0;const pending=new Map(),errors=[];
  socket.onmessage=event=>{const message=JSON.parse(event.data);if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails);const call=pending.get(message.id);if(call){pending.delete(message.id);message.error?call.reject(new Error(JSON.stringify(message.error))):call.resolve(message.result);}};
  const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
  const evaluate=async expression=>{const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw new Error(JSON.stringify(result.exceptionDetails));return result.result.value;};
  const run=code=>evaluate(`(()=>{${code}})()`);
  const ready=async(expression,label)=>{for(let i=0;i<100;i++){try{if(await evaluate(expression))return;}catch{}await pause(100);}throw new Error(label+'\n'+await evaluate('document.body.innerText'));};
  const click=async label=>{await run(`const b=[...document.querySelectorAll('button')].find(b=>b.getClientRects().length&&(b.textContent.trim()===${JSON.stringify(label)}||b.getAttribute('aria-label')===${JSON.stringify(label)}));if(!b)throw new Error('Missing button '+${JSON.stringify(label)});b.click();`);await pause(120);};
  const edit=async(selector,value)=>{await run(`const el=document.querySelector(${JSON.stringify(selector)});const proto=el.tagName==='SELECT'?HTMLSelectElement.prototype:el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));`);await pause(100);};
  const navigate=async(side,url)=>{await send('Network.setCookie',{name:'access_token',value:credentials[side],url:base,httpOnly:true,sameSite:'Lax'});await send('Page.navigate',{url:base+url});await ready('!!document.querySelector("[aria-label=\\"공지 및 문의 화면 전환\\"]")','Screen ready');};
  const shot=async name=>{const result=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});fs.writeFileSync(path.join(output,name+'.png'),Buffer.from(result.data,'base64'));};
  await send('Page.enable');await send('Runtime.enable');await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await navigate('admin','/dashboard/admin?tab=astro-notices');await click('새 공지 작성');
  await edit('form input[required]','브라우저에서 등록한 공지');await edit('form textarea','실제 API와 DB에 저장하는 공지 내용입니다.');await click('임시저장');
  await ready('document.body.innerText.includes("브라우저에서 등록한 공지") && !!document.querySelector("button")','Draft saved');
  await click('수정');await ready('!!document.querySelector("form textarea")','Editor loaded');
  await run('document.querySelector("form details summary").click();');
  await ready('!!document.querySelector("form details input[type=checkbox]")','Store picker loaded');
  await run('document.querySelector("form details input[type=checkbox]").click();');
  await ready('document.body.innerText.includes("대상 1곳")','Audience selected');
  await click('게시하기');
  await ready('document.body.innerText.includes("공지 내용을 저장했습니다")','Notice published');await shot('admin-notices');
  await navigate('owner',`/dashboard/owner/notices?rid=${credentials.restaurant_id}`);
  await ready('document.body.innerText.includes("브라우저에서 등록한 공지")','Published notice visible');
  await run('[...document.querySelectorAll("li button")].find(b=>b.textContent.includes("브라우저에서 등록한 공지")).click();');
  await ready('document.body.innerText.includes("실제 API와 DB에 저장하는 공지 내용")','Notice detail');await click('이 공지에 대해 문의하기');
  await ready('!!document.querySelector("dialog[open]")','Composer opened');
  assert.equal(await evaluate('document.querySelector("dialog input:not([type=file])").value.startsWith("[공지 문의]")'),true);
  await edit('dialog textarea','공지에 연결된 첫 질문입니다.');await click('문의 접수하기');
  await ready('!!document.querySelector("[role=log]") && document.querySelector("[role=log]").innerText.includes("첫 질문")','Inquiry saved');
  const inquiry=await evaluate('new URLSearchParams(location.search).get("inquiry")');assert.ok(inquiry);
  await navigate('admin',`/dashboard/admin?tab=astro-notices&communication=inquiries&inquiry=${inquiry}`);
  await ready('document.body.innerText.includes("점주의 마지막 메시지")','Pending thread');await click('확인 중으로 표시');
  await ready('document.body.innerText.includes("미답변 · 확인 중")','Review keeps pending');
  await edit('#communication-reply','운영팀의 실제 답변입니다.');await click('답변 등록');
  await ready('document.querySelector("[role=log]").innerText.includes("운영팀의 실제 답변")','Reply persisted');await shot('admin-reply');
  await navigate('owner',`/dashboard/owner/notices?rid=${credentials.restaurant_id}&tab=inquiries&inquiry=${inquiry}`);
  await ready('!!document.querySelector("[role=log]") && document.querySelector("[role=log]").innerText.includes("운영팀의 실제 답변")','Reply visible to owner');
  await edit('#communication-reply','점주의 추가 질문입니다.');await click('전송');
  await ready('document.querySelector("[role=log]").innerText.includes("점주의 추가 질문")','Follow-up persisted');
  await send('Page.reload');await ready('!!document.querySelector("[role=log]") && document.querySelectorAll("[role=log] article").length===3','Messages survive reload');
  for(const width of [360,390,1440]){await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<600});assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true,'Responsive width '+width);}
  await shot('owner-thread');
  await click('알림 수신 설정');await ready('!!document.querySelector("dialog[open]")','Preferences');
  assert.equal(await evaluate('document.querySelectorAll("dialog input[type=checkbox]").length'),2);await click('알림 수신 설정 닫기');
  const denied=await evaluate('fetch("/api/partner-communication/owner/inquiries",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({category:"OTHER",title:"csrf",body:"blocked"})}).then(r=>r.status)');assert.equal(denied,403,'Missing CSRF rejected by real proxy');
  // Use the real admin cookie on owner pages, including a direct thread entry.
  await send('Page.addScriptToEvaluateOnNewDocument',{source:'window.__communicationWrites=[];const originalFetch=window.fetch;window.fetch=(input,init)=>{const method=init?.method??"GET";if(String(input).includes("/api/partner-communication/")&&method!=="GET")window.__communicationWrites.push([String(input),method]);return originalFetch(input,init)};'});
  await send('Network.setCookie',{name:'access_token',value:credentials.admin,url:base,httpOnly:true,sameSite:'Lax'});
  await send('Page.navigate',{url:base+`/dashboard/owner?rid=${credentials.restaurant_id}`});
  await ready('document.body.innerText.includes("브라우저에서 등록한 공지") && document.body.innerText.includes("문의 내역 1건")','Admin owner home summary');
  assert.equal(await evaluate('document.body.innerText.includes("점주 계정으로")'),false);
  await run('document.querySelector("a[href*=notices]").click();');
  await ready('document.body.innerText.includes("관리자 미리보기") && document.body.innerText.includes("브라우저에서 등록한 공지")','Admin owner notice list');
  assert.equal(await evaluate('document.body.innerText.includes("안 읽은 공지만")'),false);
  await run('[...document.querySelectorAll("li button")].find(b=>b.textContent.includes("브라우저에서 등록한 공지")).click();');
  await ready('document.body.innerText.includes("실제 API와 DB에 저장하는 공지 내용")','Admin owner notice detail');
  assert.equal(await evaluate('document.body.innerText.includes("이 공지에 대해 문의하기")'),false);
  assert.deepEqual(await evaluate('window.__communicationWrites'),[],'Preview notice sends no read or write requests');
  await navigate('admin',`/dashboard/owner/notices?rid=${credentials.restaurant_id}&tab=inquiries&inquiry=${inquiry}`);
  await ready('document.body.innerText.includes("관리자 미리보기") && !!document.querySelector("[role=log]") && document.querySelectorAll("[role=log] article").length===3','Admin owner thread preview');
  assert.equal(await evaluate('!!document.querySelector("textarea")'),false,'Preview has no message form');
  assert.equal(await evaluate('[...document.querySelectorAll("button")].some(b=>["문의하기","알림 수신 설정","확인 중으로 표시"].includes(b.textContent.trim()))'),false);
  assert.deepEqual(await evaluate('window.__communicationWrites'),[],'Preview thread sends no read or write requests');
  await shot('admin-owner-preview');
  await navigate('admin','/dashboard/admin?tab=astro-notices');
  await ready('document.body.innerText.includes("직접 선택")','Direct selection group is reusable in group management');
  await run('[...document.querySelectorAll("li")].find(li=>li.textContent.includes("직접 선택")).querySelector("button").click();');
  await ready('!!document.querySelector("dialog form input[required]:not(:disabled)")','Group editor');
  await edit('dialog form input[required]','브라우저 대상 그룹');await click('그룹 저장');
  await ready('!document.querySelector("dialog[open]") && document.body.innerText.includes("브라우저 대상 그룹")','Group renamed');
  await run('[...document.querySelectorAll("li")].find(li=>li.textContent.includes("브라우저 대상 그룹")).querySelectorAll("button")[1].click();');
  await ready('!!document.querySelector("dialog select")','Delete preview includes notice');
  await edit('dialog select','temporary');await click('대체 후 그룹 삭제');
  await ready('!document.querySelector("dialog[open]") && document.body.innerText.includes("삭제 대체")','Shared replacement committed');
  await run('[...document.querySelectorAll("li")].find(li=>li.textContent.includes("삭제 대체")).querySelector("button").click();');
  await ready('document.querySelector("dialog")?.innerText.includes("선택 1곳")','Copied membership loaded');
  await click('선택 비우기');await click('그룹 저장');
  await ready('!document.querySelector("dialog[open]")','Empty published audience saved');
  await navigate('owner',`/dashboard/owner/notices?rid=${credentials.restaurant_id}&tab=inquiries&inquiry=${inquiry}`);
  await ready('document.body.innerText.includes("현재 열람할 수 없는 공지") && !!document.querySelector("[role=log]") && document.querySelectorAll("[role=log] article").length===3','Inquiry and title survive loss of notice audience');
  await shot('owner-unavailable-notice');
  assert.deepEqual(errors,[],'No browser runtime exceptions');
  console.log('PASS: actual React + BFF + Django database draft/publish, notice-context inquiry, review, reply, owner follow-up, reload, CSRF, responsive layouts and admin read-only owner preview.');
  console.log('Local evidence (not committed): '+output);
  await send('Browser.close');
}
const timer=setTimeout(()=>{console.error('Live browser check timed out');socket?.close();browser?.kill();server?.close();process.exit(1);},120000);
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{clearTimeout(timer);socket?.close();browser?.kill();server?.close();});
