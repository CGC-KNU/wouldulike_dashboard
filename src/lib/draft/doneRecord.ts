import type { DoneNote } from "./doneLog";
import { seedActivities } from "./seed";
import { appendDraftItem } from "./store";
import { remoteSend } from "./remote";
import type { Activity } from "./types";

/** 끝낸 사람을 매장 활동 기록에 남긴다. 기록을 못 남겨도 이미 끝난 처리는 실패로 돌리지 않는다. */
export async function recordDone(rid: number | string, notes: DoneNote[], who: string): Promise<void> {
  for (const n of notes) {
    const row = { target_type: "store" as const, target_id: String(rid), kind: n.kind as Activity["kind"], body: n.body, author: who };
    try {
      const r = await remoteSend("POST", "/api/astro/activities/", row);
      if (!r.handled) appendDraftItem<Activity>("astro_activities", seedActivities, { ...row, created_at: new Date().toISOString() });
      else if (!r.ok) console.warn("[doneRecord] 끝낸 사람을 남기지 못했습니다", r.status);
    } catch (e) {
      console.warn("[doneRecord] 끝낸 사람을 남기지 못했습니다", (e as Error).message);
    }
  }
}
