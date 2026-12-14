"use client";
import { useRef, useState } from "react";
import { INQUIRY_CATEGORIES, type Attachment, type CommunicationApi, type Inquiry, type Notice } from "@/lib/communication/types";
import { useCommand } from "@/lib/communication/client";
import { Alert, button, field, length, Modal, secondary } from "./ui";
import { Photo } from "./Inquiries";

export type InquiryDraft = { category: keyof typeof INQUIRY_CATEGORIES; title: string; body: string; files: Attachment[] };
type Upload = { item: Attachment; upload: { url: string; fields: Record<string, string> } | null };
export default function InquiryComposer({ api, notice, draft, onDraft, close, submitted }: { api: CommunicationApi; notice: Notice | null; draft: InquiryDraft; onDraft: (draft: InquiryDraft) => void; close: () => void; submitted: (item: Inquiry) => void }) {
  const command = useCommand(api);
  const [uploading, setUploading] = useState(false);
  const [fileError, setFileError] = useState("");
  const latest = useRef(draft); latest.current = draft;
  const input = useRef<HTMLInputElement>(null);
  const uploadKeys = useRef(new Map<string, string>());
  async function upload(files: FileList | null) {
    if (!files || uploading) return;
    setUploading(true); setFileError("");
    try {
      for (const file of Array.from(files)) {
        if (latest.current.files.length >= 3) throw new Error("사진은 최대 3장까지 첨부할 수 있습니다.");
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || !file.size || file.size > 10485760) throw new Error("JPG·PNG·WEBP 사진을 장당 10MiB 이하로 첨부해 주세요.");
        const bytes = await file.arrayBuffer();
        const digest = await crypto.subtle.digest("SHA-256", bytes);
        const sha256 = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
        const fingerprint = JSON.stringify([file.name, file.type, file.size, sha256]);
        const key = uploadKeys.current.get(fingerprint) ?? crypto.randomUUID();
        uploadKeys.current.set(fingerprint, key);
        const result = await api<Upload>("attachments", "POST", { filename: file.name, mime_type: file.type, size: file.size, sha256 }, key);
        if (result.upload) {
          const form = new FormData();
          Object.entries(result.upload.fields).forEach(([key, value]) => form.append(key, value));
          form.append("file", file);
          const response = await fetch(result.upload.url, { method: "POST", body: form, credentials: "omit" });
          if (!response.ok) throw new Error("사진 업로드에 실패했습니다. 다시 선택해 주세요.");
        }
        await api(`attachments/${result.item.id}/complete`, "POST", {});
        let ready: Attachment = result.item;
        for (let attempt = 0; attempt < 45; attempt++) {
          const checked = await api<{ item: Attachment }>(`attachments/${ready.id}`);
          ready = checked.item;
          if (ready.state === "READY") break;
          if (["REJECTED", "EXPIRED", "DELETED"].includes(ready.state ?? "")) throw new Error("사진을 검증하지 못했습니다. 다른 사진을 선택해 주세요.");
          await new Promise(resolve => setTimeout(resolve, 2000));
        }
        if (ready.state !== "READY") throw new Error("사진 검증이 지연되고 있습니다. 잠시 뒤 다시 선택해 주세요.");
        uploadKeys.current.delete(fingerprint);
        onDraft({ ...latest.current, files: [...latest.current.files, ready] });
      }
    } catch (error) { setFileError(error instanceof Error ? error.message : "사진을 업로드하지 못했습니다."); }
    finally { setUploading(false); if (input.current) input.current.value = ""; }
  }
  return <Modal title="문의하기" locked={uploading || command.busy} close={close}>
    {notice && <p className="mb-4 rounded-xl bg-navy/5 p-3 text-sm text-navy">관련 공지 · {notice.title}</p>}
    <form className="space-y-4" onSubmit={async event => {
      event.preventDefault();
      if (length(draft.title.trim()) > 80 || length(draft.body.trim()) > 2000) { setFileError("제목은 80자, 내용은 2,000자 이하로 입력해 주세요."); return; }
      const response = await command.execute<{ item: Inquiry }>("inquiries", "POST", { category: draft.category, title: draft.title, body: draft.body, ...(notice ? { notice_id: notice.id } : {}), attachment_ids: draft.files.map(file => file.id) });
      if (response) submitted(response.item);
    }}>
      <label className="block space-y-2 text-sm font-semibold">문의 유형<select value={draft.category} onChange={event => onDraft({ ...draft, category: event.target.value as InquiryDraft["category"] })} className={field}>{Object.entries(INQUIRY_CATEGORIES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="block space-y-2 text-sm font-semibold">제목<input required value={draft.title} onChange={event => onDraft({ ...draft, title: event.target.value })} className={field} /><span className="block text-right text-xs font-normal text-gray-400">{length(draft.title)} / 80자</span></label>
      <label className="block space-y-2 text-sm font-semibold">문의 내용<textarea required rows={6} value={draft.body} onChange={event => onDraft({ ...draft, body: event.target.value })} className={`${field} resize-y`} /><span className="block text-right text-xs font-normal text-gray-400">{length(draft.body)} / 2,000자</span></label>
      <div className="space-y-2"><p className="text-sm font-semibold">사진 {draft.files.length} / 3장</p><input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={uploading || command.busy} onChange={event => void upload(event.target.files)} aria-label="문의 사진 추가" className="w-full text-sm" /><p className="text-xs text-gray-500">JPG·PNG·WEBP · 장당 10MiB 이하</p><ul className="space-y-2">{draft.files.map(file => <li key={file.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 px-3 py-2 text-sm"><Photo api={api} file={file} /><button type="button" disabled={uploading || command.busy} className={secondary} onClick={() => { onDraft({ ...draft, files: draft.files.filter(x => x.id !== file.id) }); void api(`attachments/${file.id}`, "DELETE").catch(() => {}); }}>제거</button></li>)}</ul></div>
      {uploading && <p role="status" className="text-sm text-navy">사진 업로드·검증 중입니다…</p>}
      <Alert error={fileError || command.error} />
      <p className="text-xs text-gray-500">창을 닫아도 작성 중인 내용은 이 화면에 유지됩니다. 새로고침하면 초기화됩니다.</p>
      <button type="submit" disabled={command.busy || uploading} className={`${button} w-full`}>{command.busy ? "접수 중…" : "문의 접수하기"}</button>
    </form>
  </Modal>;
}
