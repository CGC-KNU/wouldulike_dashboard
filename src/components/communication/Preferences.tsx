"use client";
import type { CommunicationApi } from "@/lib/communication/types";
import { useCommand, useQuery } from "@/lib/communication/client";
import { Alert, Loading, Modal } from "./ui";
type Preference = { notice_push_enabled: boolean; inquiry_reply_push_enabled: boolean; policy_version: string };
export default function Preferences({ api, close }: { api: CommunicationApi; close: () => void }) {
  const query = useQuery<{ item: Preference }>(api, "preferences", 60000);
  const command = useCommand(api);
  return <Modal title="알림 수신 설정" locked={command.busy} close={close}><p className="mb-4 text-sm leading-relaxed text-gray-500">공지와 문의 답변을 앱 푸시로 받을 수 있습니다. 설정은 계정의 모든 매장에 적용되며, 수신을 꺼도 공지·문의 내역은 확인할 수 있습니다.</p><Alert error={query.error || command.error} retry={query.reload} />{query.loading && <Loading />}{query.data && <div className="space-y-4">{([["notice_push_enabled", "공지 알림"], ["inquiry_reply_push_enabled", "문의 답변 알림"]] as const).map(([key, label]) => <label key={key} className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-gray-200 p-3 text-sm font-semibold">{label}<input type="checkbox" checked={query.data!.item[key]} disabled={command.busy} onChange={async event => { const result = await command.execute("preferences", "PATCH", { [key]: event.target.checked, policy_version: "v1" }); if (result) query.reload(); }} className="h-5 w-5 accent-[#050072]" /></label>)}</div>}</Modal>;
}
