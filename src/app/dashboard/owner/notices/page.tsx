import { Suspense } from "react";
import NoticeScreen from "./NoticeScreen";

export default function NoticesPage() {
  return <Suspense fallback={<p className="p-6 text-[14px] text-gray-500">파트너 알림/문의를 준비하고 있어요.</p>}><NoticeScreen /></Suspense>;
}
