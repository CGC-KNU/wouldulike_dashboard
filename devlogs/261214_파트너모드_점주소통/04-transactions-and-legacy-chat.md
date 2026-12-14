# 04. 트랜잭션·기존 채팅 연동

[설계 목차](README.md) · [데이터](02-data-model.md) · [API](03-api-contract.md)

## 서비스 경계

권장 파일 분리는 `partner/communication/{permissions,selectors,serializers,notices,inquiries,legacy,attachments,outbox}.py`, API는 `partner/communication/views_owner.py`, `views_admin.py`다. 모델은 기존 partner 모델 등록 방식에 맞춰 분리한다. 일반·앱 BFF, 관리자 BFF, 기존 채팅 endpoint가 같은 도메인 서비스를 호출한다. UI마다 별도로 상태를 UPDATE하지 않는다.

단일 DB의 짧은 `transaction.atomic(using=default)` 안에서 행 잠금·업무 쓰기·감사·Outbox를 함께 커밋한다. Django atomic은 그 블록의 원자성을 제공하며, 외부 시스템의 성공까지 묶지는 않는다. [`on_commit`](https://docs.djangoproject.com/en/4.2/topics/db/transactions/)은 커밋 후 처리에 사용할 수 있지만 프로세스 종료 시 재실행 원장이 되지 않으므로 Outbox를 생략하는 근거가 아니다.

외부 DB 매장명 조회, 이미지 처리, Slack/FCM 호출, 네트워크 응답 대기는 행 잠금 밖에서 수행한다. 회원/관리자 권한은 요청 시 확인하고, 중요한 쓰기는 transaction 시작 시 현재 활성 상태를 다시 확인한다. 권한 회수와 동시 실행되는 쓰기의 경계는 “활성 권한 행을 잠근 transaction이 커밋할 때까지 해당 행위는 허용”으로 정한다.

잠금 순서: command → 현재 actor의 권한 행(OwnerProfile 또는 AdminAccount) → 공지 → legacy room → inquiry → 첨부 UUID 정렬 순. 특정 흐름에 없는 행은 건너뛴다. 다른 서비스·워커도 이 순서를 어기지 않는다. 대기 timeout 시 전체 rollback 후 안전한 오류를 반환한다.

## 멱등성 처리

1. 입력 정규화와 actor·매장 접근 검사를 수행한다. operation·target·restaurant_id·본문·파일 순서·expected_version을 포함하여 canonical JSON hash를 만든다.
2. 같은 `(actor_key,operation,Idempotency-Key)` command가 있으면 현재 권한을 다시 확인한다. hash 일치 시 기존 resource/message/sequence 결과를 반환하고 새 쓰기·알림·감사를 만들지 않는다.
3. 없으면 transaction 안에서 command를 선점한다. 동시에 같은 UNIQUE 키가 들어오면 savepoint 밖에서 기존 완료 command를 다시 조회한다. IntegrityError를 잡고 깨진 atomic 블록에서 계속 SQL을 실행하지 않는다.
4. 업무 처리·Outbox·감사 후 최소 결과를 command에 저장하여 함께 커밋한다. 결과가 없는 command만 독립적으로 먼저 커밋하지 않는다.
5. hash가 다르면 409 idempotency_conflict. 사용자가 수정한 입력은 새 행위로 새 키를 쓰고, 네트워크 재시도는 원래 키를 유지한다.

클라이언트 버튼 비활성화는 보조 UX다. BFF/Koyeb 재시도, 모바일 중복 탭, 타임아웃 후 수동 재시도에 대한 최종 보장은 DB UNIQUE와 서버 transaction이다.

## 공지 저장·게시·수정

### 새 공지

관리자 현재 권한 → command 선점 → title/body/category 검증 → DRAFT 생성 → revision/audit 생성 → command 완료 순서다. `publish=true`라면 같은 transaction에서 PUBLISHED, published_at, content_revision=1로 만든 뒤 NOTICE_PUBLISHED 이벤트를 하나 기록한다. 최초 게시 이벤트의 event_key는 notice ID에 대해 유일하다.

### 임시저장한 공지 게시

공지 row lock → expected_version 검사 → DRAFT 확인 → PUBLISHED 전환 → 최초 published_at 지정 → version/content_revision 증가 → revision/audit/outbox 생성이다. 이미 같은 명령으로 게시되었다면 command 재생으로 200. 다른 키로 이미 게시된 글의 publish를 요청하면 현재 상태를 반환하거나 409 already_published로 일관되게 정하며, 여기서는 409를 사용한다. 두 경우 모두 최초 게시 알림을 추가 생성하지 않는다.

### 게시 글 수정

현재 version과 expected_version이 다르면 409. 제목/본문/분류가 바뀌면 content_revision과 content_updated_at 증가, 고정만 바뀌면 version만 증가한다. published_at은 그대로다. 최초 게시 이후 수정은 외부 알림 이벤트를 만들지 않는다. 첫 게시 알림이 아직 대기 중인 경우 발송 링크는 최신 공지로 연결하되 메시지는 일반 문구만 사용한다.

### 오게시 회수

운영 권한·사유 → 공지 lock → WITHDRAWN → version/revision/audit 기록. 점주 목록·상세에서 제외하고 대기 중 최초 게시 delivery는 SKIPPED 처리한다. 이미 전달된 알림은 회수할 수 없으므로 링크 진입 시 안내한다. 공지 문의 이력의 snapshot은 유지한다. 새 공지 문의 생성과 회수는 같은 공지 lock 순서로 직렬화하여 커밋 순서에 맞게 허용/거부한다.

## 최초 문의 접수

```mermaid
sequenceDiagram
  participant C as 점주 화면
  participant B as Next BFF
  participant S as Django 서비스
  participant D as default DB
  participant W as 알림 워커
  C->>B: 문의 + READY 첨부 ID + Idempotency-Key
  B->>S: 인증 토큰과 현재 매장 전달
  S->>D: transaction / command·권한·공지·첨부 검사
  S->>D: Inquiry + 최초 메시지 + 첨부 귀속
  S->>D: Audit + OWNER_MESSAGE Outbox + command 결과
  D-->>S: commit
  S-->>C: 201 문의 ID와 대화
  W->>D: 미처리 Outbox 선점
  W-->>W: Slack 발송·결과 기록
```

첨부는 모두 같은 사용자·매장·READY·미귀속이어야 한다. 하나라도 오류면 문의/메시지/첨부 귀속 전체를 rollback한다. 중복 attachment_id, 4장 이상, 다른 매장/작성자 파일을 거부한다. 문의는 RECEIVED, needs_reply=true, pending_since=최초 메시지 시각, version=1이다. 첫 메시지는 sequence=1이다. 사진 없는 접수도 동일 경로다.

## 메시지와 상태 원자성

일반/공지 문의에서는 inquiry row를 `select_for_update()`로 잠그고 다음 sequence를 발급한다. 메시지 insert와 상태·preview·count·last_activity_at 갱신을 같은 transaction에서 수행한다.

### OWNER 메시지

현재 매장 구성원 검사 → command → inquiry lock → sequence 발급 → 메시지 저장 → status=RECEIVED, last_human_side=OWNER, needs_reply=true. 이전 상태도 pending이었다면 pending_since를 유지하고 ANSWERED에서 다시 열린 경우 현재 메시지 시각으로 설정한다. last_owner_at/preview/message_count/version을 갱신하고 OWNER_MESSAGE Outbox를 쓴다.

### TEAM 답변

현재 관리자 권한 → command 재생 여부 우선 확인 → inquiry lock → expected_version와 observed_sequence 비교 → 답변 저장 → ANSWERED, needs_reply=false, pending_since=NULL, last_human_side=TEAM. first_reply_at은 최초에만 설정하고 last_team_at/preview/count/version을 갱신한다. TEAM_MESSAGE Outbox와 감사 이력을 쓴다. 외부 알림 실패로 답변 상태를 rollback하지 않는다.

이 순서 덕분에 “첫 답변은 저장되었는데 네트워크 재시도 시 version이 달라 실패”하는 문제를 피한다. command 재생 검사를 낙관적 잠금 검사보다 먼저 수행한다.

### 관리자 확인 중

버전 확인 후 pending일 때만 REVIEWING과 확인자/시각/version을 갱신한다. pending_since, last_activity_at, 읽음은 그대로다. 이 행위는 점주 추가 답변 알림을 만들지 않는다. 점주 화면의 상태는 폴링으로 갱신한다.

### 읽음

명시된 sequence가 현재 문의에 속하는지 검증하고 `GREATEST` 업데이트한다. 뒤늦은 기기의 작은 read가 최신 read를 덮어쓰지 않는다. read가 날아간 후 새 메시지가 오더라도 클라이언트가 보내지 않은 새 sequence를 읽음 처리하지 않는다. 읽음은 version과 미답변을 바꾸지 않는다. 메시지 발신 자체로 화면에 표시되지 않은 상대 메시지까지 읽었다고 처리하지 않는다.

### 동시성 결과 예

| 동시 상황 | 결과 |
|---|---|
| 관리자 A/B가 같은 version에 답변 | 먼저 커밋한 한 건만 성공, 나머지 409·초안 보존 |
| 관리자 작성 중 OWNER 추가 질문 | OWNER 성공, 관리자 관측 seq/version 불일치로 409 |
| TEAM 커밋 뒤 OWNER가 추가 메시지 | 최종 RECEIVED, pending=true |
| OWNER 커밋 뒤 최신 내용을 본 TEAM 답변 | 최종 ANSWERED |
| 두 OWNER 메시지 | row lock 순서대로 서로 다른 seq, pending_since는 첫 질문 기준 |
| 전송 저장 후 응답 유실 | 동일 키로 기존 message 반환, 알림 중복 생성 없음 |
| read 요청 중 TEAM 새 답변 | read가 지정한 seq까지만 반영, 새 답변 표시 유지 |

## 기존 매장 채팅의 통합

현재 존재하는 것은 매장별 방 하나의 채팅이며 제목·문의 유형·관련 공지가 없다. 새 프로토타입은 주제별 여러 문의다. 두 모델을 강제로 하나의 메시지 테이블로 복제하면 이력·ID·읽음·봇 접근·구버전 앱이 뒤섞이므로 다음 어댑터를 사용한다.

### 데이터 연결

- 사람 메시지(OWNER/TEAM)가 하나 이상 있는 기존 room마다 `source=LEGACY_CHAT`, category=OTHER, title=`기존 매장 대화`, legacy_room_id=해당 room인 inquiry를 유일하게 만든다.
- 최초 created_at은 최초 사람 메시지, 마지막 활동/상태는 마지막 사람 메시지로 계산한다. SYSTEM/BOT 메시지로 미답변을 해제하지 않는다. pending_since는 마지막 TEAM 이후 첫 OWNER 시각이다.
- 메시지 원문은 `PartnerChatMessage`에 그대로 둔다. 새 InquiryMessage로 복제하지 않는다. API는 `legacy:<id>` ID와 기존 id를 sequence로 어댑트한다.
- 같은 매장에서 새 일반/공지 문의가 생겨도 기존 legacy 방에 섞어 쓰지 않는다. 반대로 구버전 앱의 기존 방 메시지는 동일 LEGACY_CHAT 문의에만 들어간다.
- 새 관리자/점주 통합 목록은 Inquiry 테이블을 페이지 조회하므로 기존 200개 room 제한으로 대화가 누락되지 않는다.

### 쓰기 경로의 필수 정리

`partner/chat.py`의 owner_chat, admin_room, read와 새로운 legacy adapter는 공통 `append_legacy_message` / `mark_legacy_read`를 호출해야 한다. 모델 signal만 추가하면 `_post` 이후 다른 함수의 상태 UPDATE와 경쟁하므로 signal에 정합성을 맡기지 않는다.

공통 서비스는 room → inquiry 순으로 잠그고 기존 메시지를 한 번 저장한 뒤 room의 last_message_id/needs_reply/공유 read와 inquiry의 대응 캐시를 한 transaction에서 맞춘다. legacy 기존 id는 sparse sequence로 허용한다. 새 메시지에서 adapter inquiry가 아직 없으면 UNIQUE legacy_room 기준으로 생성한다. 전체 backfill 이전에도 새 쓰기가 누락되지 않아야 한다.

기존 owner POST의 `client_id`는 유지하고 `(room,client_id)` unique를 사용한다. 새 API 명령 키는 `communication:<UUID>` 형태로 이 client_id에 연결한다. 동일 client_id의 sender/actor/body가 다르면 기존처럼 무조건 과거 메시지를 반환하지 말고 409로 거부한다. 기존 legacy 키와 신규 UUID command의 idempotency 도메인을 구분한다.

### 읽음 호환

LEGACY_CHAT의 canonical 읽음 위치는 기존 room의 owner_last_read_id/team_last_read_id다. inquiry의 해당 read 컬럼은 같은 값의 캐시다. 구버전 read API와 새 read API가 모두 공통 서비스를 거치고 GREATEST를 양쪽에 반영한다. 일반/공지 문의는 inquiry 자체 위치만 쓴다. 새 unread 합계에 legacy 방의 unread를 또 더하지 않는다.

### 구버전 관리자와 봇

기존 관리자 조회/읽음 URL은 유지한다. 기존 관리자 답변 클라이언트도 observed_sequence/expected_version을 보내도록 업데이트한다. 전환 후 이 사전 조건이 없는 관리자 쓰기는 428 `precondition_required`를 반환한다. 이는 기존 writer와의 의도된 계약 변경이므로 호출자 인벤토리·기능 플래그·사전 업그레이드가 출시 조건이다. 일반 앱의 기존 OWNER 쓰기는 이 사전 조건을 요구하지 않아 계속 사용할 수 있다.

기존 봇 `/api/astro/bot/partner-chat/`는 기존 legacy 채팅에 대한 기존 읽기 권한만 유지한다. 새 일반/공지 문의와 사진에 대한 AI 읽기 권한을 자동 부여하지 않는다. 새 문의까지 요약하려면 목적·접근 범위·고지·보관 정책을 별도로 확정해야 하며 현재 출시 필수는 아니다.

기존 `_notify_team`는 공통 Outbox로 교체하고 직접 Slack 발송을 중단한다. 한 메시지에서 기존 직접 발송과 신규 Outbox를 함께 호출하지 않는다. 이벤트 키는 canonical inquiry+legacy seq로 고정해 경로가 달라도 한 이벤트만 남긴다.

## backfill과 정합성 작업

마이그레이션은 additive schema → 모든 writer의 공통 서비스 전환 → legacy backfill → 전수 비교 → 새 UI 공개 순서다. backfill은 room 단위 transaction/row lock을 사용하고 checkpoint를 저장하며 반복 실행해도 같은 legacy inquiry를 생성하지 않는다. backfill 자체로 OWNER/TEAM 알림을 발생시키지 않는다.

`reconcile_partner_inquiries --dry-run`은 마지막 사람 메시지·pending_since·count·read upper bound·legacy room 캐시·첨부 소유 관계를 검사한다. 수정 모드는 운영 권한/사유와 함께 차이가 있는 캐시만 재계산한다. 원문 메시지를 삭제하거나 누락 원문을 추정 생성하지 않는다. 운영 PostgreSQL에서 잠금·동시성 검증을 하고 SQLite 성공만으로 정합성을 판정하지 않는다.
