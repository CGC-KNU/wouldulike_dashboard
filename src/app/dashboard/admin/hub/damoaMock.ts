/**
 * 허브 「다모아」 목업 파일(1224) — 단독 HTML 을 gzip → base64 로 줄여 주고받는다(백엔드 본문 한도 2.5MB).
 * 화면(Damoa.tsx)과 떼어 둔 함수라 tests/hubDamoa.test.ts 가 돌린다.
 */
const through = (data: BlobPart, t: CompressionStream | DecompressionStream) => new Response(new Blob([data]).stream().pipeThrough(t));

export async function packHtml(html: string): Promise<string> {
  const b = new Uint8Array(await through(html, new CompressionStream("gzip")).arrayBuffer());
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function unpackHtml(gz: string): Promise<string> {
  return through(Uint8Array.from(atob(gz), (c) => c.charCodeAt(0)), new DecompressionStream("gzip")).text();
}

const KEY = "damoa:height";
/**
 * 문서 끝에 제 높이를 알리는 스크립트를 붙인다 — 격리된 iframe 이라 바깥에서 잴 수 없다.
 * 폰 폭(480 이하)이면 0 을 보낸다: 목업이 화면 높이(svh)를 쓰는 폭이라 높이를 맞춰 주면 서로 끝없이 커진다.
 */
export function frameDoc(html: string): string {
  const tail = `<script>new ResizeObserver(function(){parent.postMessage({type:"${KEY}",h:innerWidth<=480?0:Math.ceil(document.body.getBoundingClientRect().height)},"*")}).observe(document.body)</script>`;
  const at = html.lastIndexOf("</body>");
  return at < 0 ? html + tail : html.slice(0, at) + tail + html.slice(at);
}

/** 목업이 보낸 높이. 0 은 「맞추지 말고 안에서 스크롤」, 다른 메시지 · 이상한 값이면 null */
export function heightOf(data: unknown): number | null {
  const d = data as { type?: unknown; h?: unknown } | null;
  return d?.type === KEY && typeof d.h === "number" && d.h >= 0 ? d.h && Math.min(30_000, Math.max(400, d.h)) : null;
}
