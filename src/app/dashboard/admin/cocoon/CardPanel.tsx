"use client";

import { useEffect, useRef, useState } from "react";
import { IconArrowDown, IconArrowUp, IconCopy, IconExternalLink, IconPhotoPlus, IconTrash } from "@tabler/icons-react";
import { Button, Chip, Field, FilterPills, Input, Notice, Select, Spinner, Textarea, focusRing } from "../_shared/ui";
import type { SatStore } from "../campaign/campaignApi";
import { CARD_MAX, FIELDS, TEXT_MAX, benefit, clampPlaced, closing, frameOf, menu, noteCard, picksOnly, place, pool, take, type Card, type Deck, type LabelTag, type Slot } from "@/lib/cocoon/deck";
import { coverTitles } from "@/lib/cocoon/auto";
import { hookCount, topicHint } from "@/lib/cocoon/caption";
import { storeInfo } from "./cocoonIo";

const range = "w-full accent-[#050072] h-6";
const color = `h-9 w-14 cursor-pointer rounded-[9px] border border-black/[0.08] bg-white p-1 ${focusRing}`;

/** 오른쪽 칸 — 지금 카드 · 강조색 · 캡션 */
export default function CardPanel({ deck, i, colors, sat, busy, onDeck, onCard, onSelect, onFile, onUrl, onStore, onTitle, onDelete, onMove, onAdd }: {
  deck: Deck; i: number; colors: string[]; sat: { stores: SatStore[]; available: boolean } | null; busy: boolean;
  onDeck: (p: Partial<Deck>) => void; onCard: (p: Partial<Card>) => void; onSelect: (i: number) => void;
  onFile: (f: File, s: Slot) => void; onUrl: (u: string, s: Slot) => void;
  /** 매장을 고르면 이름 · 주소 · 사진을 채운다. force = 적어 둔 것도 바꾼다 */
  onStore: (rid: number | null, force?: boolean) => void; onTitle: () => void;
  onDelete: () => void; onMove: (d: -1 | 1) => void; onAdd: (c: Card | "copy") => void;
}) {
  const c = deck.cards[i];
  const [slot, setSlot] = useState<Slot>("photo");
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { setSlot("photo"); }, [c.id]);
  const outer = picksOnly(c);
  const P = pool(deck);
  const cur = c[slot];
  const ph = cur ? deck.photos[cur.key] : undefined;
  const setLabel = (n: number, p: Partial<LabelTag>) => onCard({ labels: (c.labels ?? []).map((l, j) => (j === n ? { ...l, ...p } : l)) });

  return (
    <div className="divide-y divide-black/[0.06]">
      <Part title={`${i + 1}번 카드 · ${c.k}`}>
        {c.box && (
          <FilterPills<Slot> soft label="사진 자리" value={slot} onChange={setSlot} options={[{ key: "photo", label: "전체 사진" }, { key: "in2", label: "작은 사진" }]} />
        )}
        {outer ? (
          <>
            <p className="text-[12px] text-gray-500">{P.length ? "내용 장에 쓴 사진 중에서 고릅니다." : "내용 장에 사진을 넣으면 여기서 고를 수 있습니다."}</p>
            {P.length > 0 && (
              <div className="grid grid-cols-4 gap-1.5">
                {P.map((o) => {
                  const on = cur?.key === o.p.key;
                  return (
                    <button key={o.p.key} type="button" aria-pressed={on} aria-label={`${o.n}번 카드 사진 쓰기`} onClick={() => onCard({ [slot]: take(o, frameOf(c, slot), deck.photos[o.p.key]) })}
                      className={`aspect-[3/4] overflow-hidden rounded-[9px] ${on ? "ring-2 ring-navy ring-offset-1" : "ring-1 ring-black/10"} ${focusRing}`}>
                      <img src={deck.photos[o.p.key].d} alt="" className="h-full w-full object-cover" />
                    </button>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <>
            <input ref={file} type="file" accept="image/*,.heic,.heif" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f, slot); }} />
            <Button size="sm" icon={busy ? <Spinner size={14} /> : <IconPhotoPlus />} disabled={busy} onClick={() => file.current?.click()}>{cur ? "사진 바꾸기" : "사진 올리기"}</Button>
            {c.k === "혜택" && <p className="text-[12px] leading-relaxed text-gray-500">브랜드 사진은 써도 된다고 허락받은 것만 넣어 주세요. 허브에 모인 사진은 자동으로 넣지 않습니다.</p>}
            {c.k === "장소" || c.k === "메뉴" ? <StorePhotos key={c.id} rid={c.rid ?? null} sat={sat} busy={busy} onRid={onStore} onFill={c.k === "장소" && c.rid ? () => onStore(c.rid!, true) : undefined} onPick={(u) => onUrl(u, slot)} /> : null}
          </>
        )}
        {cur && ph && (
          <>
            <Field label={slot === "photo" ? "사진 크기" : "작은 사진 안 확대"}>
              <input type="range" min={1} max={3} step={0.01} value={cur.z} className={range} onChange={(e) => onCard({ [slot]: clampPlaced({ ...cur, z: Number(e.target.value), own: true }, ph, frameOf(c, slot)) })} />
            </Field>
            {(slot === "in2" || c.bg) && <Button size="sm" variant="ghost" onClick={() => onCard({ [slot]: null })}>{slot === "in2" ? "작은 사진 빼기" : "사진 빼고 배경색 쓰기"}</Button>}
          </>
        )}
        <p className="text-[12px] leading-relaxed text-gray-500">사진, 티켓, 라벨은 그림 위에서 끌어 옮깁니다. 매장 사진에 와이파이 비밀번호나 QR이 없는지 꼭 봐 주세요.</p>
      </Part>

      {c.src && (
        <Part title="허브 출처" action={<Chip tone={c.src.check === "사람 검수" ? "green" : "gray"}>{c.src.check}</Chip>}>
          <dl className="grid grid-cols-[44px_minmax(0,1fr)] gap-x-2 gap-y-1.5 text-[13px] text-gray-900 [&_dt]:text-gray-500">
            <dt>출처</dt><dd>{c.src.from || "적혀 있지 않음"}</dd>
            <dt>기간</dt><dd>{c.src.period}</dd>
            {c.src.who && <><dt>대상</dt><dd>{c.src.who}</dd></>}
          </dl>
          {c.src.url && <a href={c.src.url} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1 rounded text-[13px] font-semibold text-navy underline underline-offset-2 ${focusRing}`}>원문 열기<IconExternalLink size={14} aria-hidden="true" /></a>}
          {c.src.full && <details className="text-[12.5px] leading-relaxed text-gray-600"><summary className={`cursor-pointer rounded font-medium text-gray-700 ${focusRing}`}>줄이기 전 전체 내용</summary><p className="mt-1 whitespace-pre-line">{c.src.full}</p></details>}
        </Part>
      )}

      <Part title="글" hint="[대괄호]로 감싸면 강조됩니다">
        {c.k === "표지" && coverTitles(deck).length > 0 && <Button size="sm" onClick={onTitle}>제목 바꾸기</Button>}
        {FIELDS[c.k].filter((f) => c.k !== "장소" || f.k !== "body" || deck.type === "shop").map((f) => (
          <Field key={f.k} label={f.label}>
            {f.area
              ? <Textarea rows={5} maxLength={TEXT_MAX} value={c[f.k] ?? ""} placeholder={f.ph} onChange={(e) => onCard({ [f.k]: e.target.value })} />
              : <Input maxLength={TEXT_MAX} value={c[f.k] ?? ""} placeholder={f.ph} onChange={(e) => onCard({ [f.k]: e.target.value })} />}
          </Field>
        ))}
        {c.bg && <Field label="사진이 없을 때 배경색"><input type="color" value={c.bg} className={color} onChange={(e) => onCard({ bg: e.target.value })} /></Field>}
      </Part>

      {(c.k === "장소" || c.k === "쿠폰 코드") && (
        <Part title="쿠폰 티켓" action={c.k === "장소" ? <Button size="sm" variant="ghost" onClick={() => onCard({ tk: !c.tk })}>{c.tk ? "티켓 빼기" : "티켓 넣기"}</Button> : undefined}>
          {c.k === "장소" && c.tk && (["a", "b", "c"] as const).map((k) => (
            <Field key={k} label={{ a: "윗줄", b: "혜택", c: "조건" }[k]}><Input maxLength={TEXT_MAX} value={c[k] ?? ""} placeholder={k === "c" ? "없으면 비워 두기" : undefined} onChange={(e) => onCard({ [k]: e.target.value })} /></Field>
          ))}
          {(c.k === "쿠폰 코드" || c.tk) && <Field label="기울기"><input type="range" min={-15} max={15} step={0.5} value={c.r ?? 0} className={range} onChange={(e) => onCard({ r: Number(e.target.value) })} /></Field>}
        </Part>
      )}

      {c.k === "메뉴" && (
        <Part title="사진 위 라벨" action={<Button size="sm" variant="ghost" onClick={() => onCard({ labels: [...(c.labels ?? []), { t: "새 라벨", s: "연한", x: 540, y: 560 }] })}>라벨 추가</Button>}>
          {(c.labels ?? []).map((l, n) => (
            <div key={n} className="space-y-2">
              <Textarea rows={2} maxLength={TEXT_MAX} aria-label={`라벨 ${n + 1}`} value={l.t} onChange={(e) => setLabel(n, { t: e.target.value })} />
              <div className="flex flex-wrap items-center gap-1.5">
                <FilterPills<LabelTag["s"]> soft label="라벨 모양" value={l.s} onChange={(s) => setLabel(n, { s })} options={(["연한", "진한", "말풍선"] as const).map((k) => ({ key: k, label: k }))} />
                <Button size="sm" variant="ghost" onClick={() => onCard({ labels: (c.labels ?? []).filter((_, j) => j !== n) })}>지우기</Button>
              </div>
            </div>
          ))}
          {(c.labels ?? []).length > 0 && <Field label="라벨 색"><input type="color" value={deck.label} className={color} onChange={(e) => onDeck({ label: e.target.value })} /></Field>}
        </Part>
      )}

      <Part title="카드 순서">
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" icon={<IconArrowUp />} disabled={i === 0} onClick={() => onMove(-1)}>앞으로</Button>
          <Button size="sm" icon={<IconArrowDown />} disabled={i === deck.cards.length - 1} onClick={() => onMove(1)}>뒤로</Button>
          <Button size="sm" icon={<IconCopy />} disabled={deck.cards.length >= CARD_MAX} onClick={() => onAdd("copy")}>복제</Button>
          <Button size="sm" variant="danger" icon={<IconTrash />} disabled={deck.cards.length < 2} onClick={onDelete}>삭제</Button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {([["혜택", benefit], ["장소", place], ["메뉴", menu], ["공지 내용", noteCard], ["마무리", closing]] as const).map(([n, f]) => (
            <Button key={n} size="sm" variant="ghost" disabled={deck.cards.length >= CARD_MAX} onClick={() => onAdd(f())}>+ {n}</Button>
          ))}
        </div>
        {deck.cards.length >= CARD_MAX && <p className="text-[12px] text-gray-500">카드는 {CARD_MAX}장까지 넣을 수 있습니다.</p>}
      </Part>

      <Part title="강조색">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" aria-pressed={deck.auto} onClick={() => onDeck({ auto: true })}
            className={`h-8 rounded-[9px] px-3 text-[12px] font-semibold ${deck.auto ? "bg-navy/[0.07] text-navy" : "bg-black/[0.05] text-gray-700 hover:bg-black/[0.08]"} ${focusRing}`}>표지 사진에서 자동</button>
          {colors.map((h) => (
            <button key={h} type="button" aria-label={`강조색 ${h}`} aria-pressed={deck.accent === h} onClick={() => onDeck({ auto: false, accent: h })} style={{ background: h }}
              className={`h-8 w-8 rounded-[9px] ${deck.accent === h ? "ring-2 ring-navy ring-offset-1" : "ring-1 ring-black/10"} ${focusRing}`} />
          ))}
          <input type="color" aria-label="강조색 직접 고르기" value={deck.accent} className={color} onChange={(e) => onDeck({ auto: false, accent: e.target.value.toUpperCase() })} />
        </div>
        <p className="text-[12px] text-gray-500">{deck.auto ? "표지 사진을 바꾸면 색도 따라 바뀝니다." : "직접 고른 색이라 사진을 바꿔도 그대로입니다."}</p>
      </Part>

      <Part title="캡션">
        {deck.type !== "notice" && <Field label="주제"><Input value={deck.topic} placeholder={topicHint[deck.type]} onChange={(e) => onDeck({ topic: e.target.value })} /></Field>}
        {deck.type === "camp" && <Field label="캠페인 이름"><Input value={deck.name} placeholder="예: 연말 기획전" onChange={(e) => onDeck({ name: e.target.value })} /></Field>}
        <Textarea id="cocoon-caption" rows={14} aria-label="캡션" value={deck.caption} onChange={(e) => onDeck({ caption: e.target.value, capHand: true })} />
        <div className="flex flex-wrap items-center gap-1.5">
          {hookCount(deck.type) > 1 && !deck.capHand && <Button size="sm" onClick={() => onDeck({ hook: deck.hook + 1 })}>첫 문장 바꾸기</Button>}
          {deck.capHand && <Button size="sm" onClick={() => onDeck({ capHand: false })}>카드 내용으로 다시 채우기</Button>}
          <CopyButton text={deck.caption} />
        </div>
        {deck.caption.length > 2200 && <p role="alert" className="text-[12px] font-medium text-red-600">인스타 캡션은 2,200자까지입니다. 지금 {deck.caption.length.toLocaleString()}자이니 줄여 주세요.</p>}
        <p className="text-[12px] text-gray-500">{deck.capHand ? "직접 고친 캡션이라 카드를 바꿔도 그대로입니다." : "카드를 고치면 캡션도 따라 바뀝니다. 앞 두세 줄은 정해진 문장이니 다듬어서 써 주세요."}</p>
      </Part>
    </div>
  );
}

function Part({ title, hint, action, children }: { title: string; hint?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-3 px-4 py-4">
      <header className="flex min-h-8 items-center justify-between gap-2">
        <h2 className="text-[14px] font-semibold text-gray-900">{title}{hint && <span className="ml-2 text-[12px] font-normal text-gray-500">{hint}</span>}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}

function CopyButton({ text }: { text: string }) {
  const [say, setSay] = useState("");
  useEffect(() => { if (!say) return; const t = setTimeout(() => setSay(""), 2500); return () => clearTimeout(t); }, [say]);
  return <Button size="sm" icon={<IconCopy />} onClick={() => { void navigator.clipboard.writeText(text).then(() => setSay("복사했습니다"), () => setSay("복사하지 못했습니다")); }}><span aria-live="polite">{say || "캡션 복사"}</span></Button>;
}

/** 세틀라이트에 등록된 매장 사진. 이름으로 못 찾은 매장은 직접 고른다 */
function StorePhotos({ rid, sat, busy, onRid, onFill, onPick }: { rid: number | null; sat: { stores: SatStore[]; available: boolean } | null; busy: boolean; onRid: (rid: number | null) => void; onFill?: () => void; onPick: (u: string) => void }) {
  const [got, setGot] = useState<{ rid: number; urls: string[]; err: string } | null>(null);
  useEffect(() => {
    if (!rid) return;
    let dead = false;
    storeInfo(rid).then(({ photos: urls }) => { if (!dead) setGot({ rid, urls, err: "" }); }, (e: Error) => { if (!dead) setGot({ rid, urls: [], err: e.message }); });
    return () => { dead = true; };
  }, [rid]);
  if (!sat) return <p className="flex items-center gap-2 text-[12px] text-gray-500"><Spinner size={14} />매장 목록 읽는 중</p>;
  if (!sat.available) return <Notice tone="amber" title="세틀라이트 매장 목록을 읽지 못했습니다">사진을 직접 올려 주세요.</Notice>;
  const now = got && got.rid === rid ? got : null;
  return (
    <div className="space-y-2">
      <Field label="세틀라이트 매장">
        <Select value={rid ?? ""} onChange={(e) => onRid(Number(e.target.value) || null)}>
          <option value="">매장을 골라 주세요</option>
          {[...sat.stores].sort((a, b) => a.name.localeCompare(b.name, "ko")).map((s) => <option key={s.restaurant_id} value={s.restaurant_id}>{s.name}</option>)}
        </Select>
      </Field>
      {onFill && <Button size="sm" onClick={onFill}>이 매장 정보로 채우기</Button>}
      {rid && !now && <p className="flex items-center gap-2 text-[12px] text-gray-500"><Spinner size={14} />등록 사진 읽는 중</p>}
      {now?.err && <p role="alert" className="text-[12px] text-red-600">{now.err}</p>}
      {now && !now.err && !now.urls.length && <p className="text-[12px] text-gray-500">이 매장은 등록된 사진이 없습니다. 직접 올려 주세요.</p>}
      {now && now.urls.length > 0 && (
        <div className="grid grid-cols-4 gap-1.5">
          {now.urls.map((u, n) => (
            <button key={u} type="button" disabled={busy} aria-label={`등록 사진 ${n + 1} 쓰기`} onClick={() => onPick(u)} className={`aspect-[3/4] overflow-hidden rounded-[9px] bg-black/[0.05] ring-1 ring-black/10 disabled:opacity-50 ${focusRing}`}>
              <img src={u} alt="" loading="lazy" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
