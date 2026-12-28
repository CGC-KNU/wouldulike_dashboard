/**
 * 화면 파일을 못 받아 화면이 통째로 죽었을 때 저절로 다시 연다(1228).
 *
 * 1228 12:57 운영 — 배포가 켜진 몇 초 뒤 처음 열었더니 `/_next/static` 의 파일 하나를 못 받아 「Application error」 흰 화면이 됐다.
 * 다시 여니 같은 파일이 정상으로 왔다. 이때는 우리 화면 코드가 아직 돌지 않으므로 HTML 에 바로 넣는 짧은 글로 둔다.
 *
 * 처음 여는 중(15초 안)에만 한다 — 쓰던 화면을 다시 열면 적던 것이 날아간다. 1분에 세 번까지. 저장소를 못 쓰면 하지 않는다(끝없이 열리지 않게).
 *
 * 이 글은 CSS 를 받은 뒤에야 돈다(브라우저 규칙). 그 전에 이미 실패한 파일은 오류 신호를 놓치므로 브라우저의 받은 기록에서 찾는다.
 */
export const REOPEN_SCRIPT = `(function(){var K="reopen-files",set=0;function ours(u){return String(u).indexOf("/_next/static/")>=0}
function again(){if(set||performance.now()>15000)return;
try{var now=Date.now(),p=JSON.parse(sessionStorage.getItem(K)||"[]").filter(function(x){return now-x<60000});if(p.length>=3)return;
p.push(now);sessionStorage.setItem(K,JSON.stringify(p));set=1;setTimeout(function(){location.reload()},2000*p.length)}catch(_){}}
addEventListener("error",function(e){var t=e.target;if(t&&t.tagName==="SCRIPT"&&ours(t.src))again()},true);
try{performance.getEntriesByType("resource").forEach(function(r){var c=r.responseStatus;if(ours(r.name)&&/\\.js/.test(r.name)&&(c===0||c>=400))again()})}catch(_){}})()`;
