"use client";

import { useSearchParams } from "next/navigation";
import CommunicationScreen from "@/components/communication/CommunicationScreen";

export default function NoticeScreen() {
  const rid = useSearchParams().get("rid");
  return <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6"><CommunicationScreen key={rid ?? "current"} /></div>;
}
