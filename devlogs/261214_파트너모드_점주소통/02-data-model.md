# 02. 데이터 모델

[설계 목차](README.md) · [API](03-api-contract.md) · [트랜잭션](04-transactions-and-legacy-chat.md)

## 배치와 공통 규격

새 모델은 모두 Django `partner` 앱, 라우터 기준 `default` DB에 둔다. CloudSQL 통합 모드에서도 ORM alias는 `default`다. 문의·메시지·첨부 메타데이터·명령 중복 방지·Outbox가 동일 DB에 있어야 원자적으로 저장된다. PostgreSQL 버전은 배포 전에 확인한다. 아래 논리 스키마를 Django migration으로 구현하며 운영 DB에 수동 DDL을 먼저 적용하지 않는다.

기존 `restaurants.AffiliateRestaurant`는 분리 모드에서 다른 DB다. 새 테이블의 `restaurant_id`는 양의 bigint 숫자 참조로 두고 물리 FK를 만들지 않는다. 신규 접수 전에 실제 매장과 활성 권한을 검증한다. 기존 문의는 매장이 삭제/미조회되어도 관리자 이력을 유지한다. 사용자·관리자 및 새 테이블끼리는 같은 DB인지 확인하고 FK를 사용한다. `allow_relation=True`가 DB 간 FK나 분산 트랜잭션을 제공하지는 않는다.

- 시간: `timestamptz`, 저장/API UTC ISO 8601, 화면 Asia/Seoul. 클라이언트 시계는 상태 판정에 쓰지 않는다.
- 공지·문의·첨부·명령·이벤트 식별자: 서버 생성 UUID. 메시지는 bigint PK지만 API에서는 문자열로 표현한다. UUID·정수 어느 쪽도 권한 수단이 아니다.
- 코드: varchar + Django TextChoices + DB CHECK. choice만으로 DB 제약이 생긴다고 가정하지 않는다.
- `version`: bigint, 초기 1, 업무 변경마다 증가. 읽음·전송 상태 변경은 공지/문의 version을 증가시키지 않는다.
- 사용자/관리자 ID는 nullable FK와 표시용 비식별 스냅샷을 사용한다. 보관을 위한 `CASCADE` 삭제를 금지하고 탈퇴 정리 절차를 명시한다.
- 본문은 text, 파일 원문은 비공개 오브젝트 저장소. base64/서명 URL/FCM 토큰/전화번호를 문의 본문 컬럼에 별도 복제하지 않는다.

```mermaid
erDiagram
  PARTNER_NOTICE ||--o{ PARTNER_NOTICE_REVISION : versions
  PARTNER_NOTICE ||--o{ PARTNER_NOTICE_READ : receipts
  PARTNER_NOTICE o|--o{ PARTNER_INQUIRY : context
  PARTNER_INQUIRY ||--o{ PARTNER_INQUIRY_MESSAGE : normal_messages
  PARTNER_CHAT_ROOM o|--o| PARTNER_INQUIRY : legacy_adapter
  PARTNER_CHAT_ROOM ||--o{ PARTNER_CHAT_MESSAGE : existing_messages
  PARTNER_INQUIRY_MESSAGE o|--o{ PARTNER_COMMUNICATION_ATTACHMENT : attachments
  PARTNER_COMMUNICATION_EVENT ||--o{ PARTNER_COMMUNICATION_DELIVERY : fanout
```

## 1. `partner_notice` — 공지

| 컬럼 | 타입 / 기본값 | 규칙 |
|---|---|---|
| id | uuid PK | 서버 생성 |
| title | varchar(100) | 정규화 후 1~100자 |
| body | text | 정규화 후 1~10,000자 |
| category | varchar(24) | OPERATIONS / SERVICE_UPDATE / PROMOTION |
| status | varchar(12), DRAFT | DRAFT / PUBLISHED / WITHDRAWN |
| is_pinned | boolean, false | 전체 파트너 공지 목록 상단 고정 |
| version | bigint, 1 | 모든 쓰기의 동시 수정 토큰 |
| content_revision | integer, 0 | 최초 게시 1, 공개 콘텐츠 변경 시 증가 |
| published_at | timestamptz null | 최초 게시일, 이후 불변 |
| content_updated_at | timestamptz null | 마지막 공개 내용 변경 시각 |
| withdrawn_at | timestamptz null | 운영 회수 시각 |
| created_by_id / updated_by_id | FK AdminAccount null, SET_NULL | 서버 인증 주체 |
| created_by_label / updated_by_label | varchar(64) | 당시 운영자 표시명, 개인정보 최소화 |
| created_at / updated_at | timestamptz | 서버 시각 |

CHECK: DRAFT는 published_at=NULL/content_revision=0, PUBLISHED는 published_at!=NULL/content_revision>=1/withdrawn_at=NULL, WITHDRAWN은 published_at!=NULL/withdrawn_at!=NULL. title/body의 공백 정규화는 서비스에서 검증하고 `char_length` 상한도 DB에 둔다.

인덱스: `(status, is_pinned DESC, published_at DESC, id DESC)`, `(status, updated_at DESC, id DESC)`. 공개 대상은 현재 ALL_PARTNERS 고정이며 임의 대상 JSON 컬럼을 미리 만들지 않는다.

## 2. `partner_notice_revision` — 관리자 변경 이력

| 컬럼 | 타입 | 규칙 |
|---|---|---|
| id | bigint PK | 내부 식별자 |
| notice_id | FK Notice, PROTECT | 원 공지 |
| version | bigint | 저장된 Notice.version |
| content_revision | integer | 당시 공개 revision. pin 변경 시 같은 값 가능 |
| snapshot | jsonb | title/body/category/is_pinned/status/published_at/content_updated_at |
| actor_admin_id | FK AdminAccount null, SET_NULL | 변경자 |
| action | varchar(16) | CREATE / SAVE / PUBLISH / UPDATE / WITHDRAW / REDACT |
| created_at | timestamptz | 변경 시각 |

UNIQUE `(notice_id, version)`. 일반 점주 API에는 반환하지 않는다. 본문 스냅샷도 개인정보 삭제 대상이며, 감사 로그만 지우고 이력에 원문을 남기는 실수를 방지한다. 초안 저장마다 version 이력을 남기되 동일 payload 재시도는 이력을 추가하지 않는다.

## 3. `partner_notice_read` — 사용자×매장 읽음

| 컬럼 | 타입 | 규칙 |
|---|---|---|
| id | bigint PK | 내부 |
| notice_id | FK Notice, CASCADE | 공지 |
| user_id | FK accounts.User, CASCADE | 실제 읽은 앱/웹 계정 |
| restaurant_id | bigint | 현재 선택 매장 |
| read_content_revision | integer | 실제 화면에 표시된 revision, 1 이상 |
| first_read_at / last_read_at | timestamptz | 최초/마지막 읽음 |

UNIQUE `(notice_id, user_id, restaurant_id)`, INDEX `(user_id, restaurant_id, notice_id)`. UPSERT 시 revision은 GREATEST(기존, 요청)이며 현재 공개 revision을 초과한 요청은 400이다. 공지 미열람 행은 만들지 않는다. 게시 공지에 대응 행이 없거나 read revision이 작으면 unread다. 게시 공지 건수는 전체 테이블 수가 아니라 동일한 가시성 조건으로 계산한다.

## 4. `partner_inquiry` — 문의·기존 채팅의 통합 목록 원장

| 컬럼 | 타입 / 기본값 | 규칙 |
|---|---|---|
| id | uuid PK | 사용자에게 노출되는 문의 ID |
| restaurant_id | bigint | 양의 매장 ID, 물리 매장 FK 없음 |
| restaurant_name_snapshot | varchar(255) | 접수/갱신 당시 이름, 외부 DB 장애 시 fallback |
| category | varchar(24) | 6개 문의 유형 코드 |
| source | varchar(16) | GENERAL / NOTICE / LEGACY_CHAT |
| title | varchar(80) | 일반/공지 문의 정규화 후 1~80자 |
| notice_id | FK Notice null, SET_NULL | NOTICE의 원 공지. 회수 시에도 연결 유지 |
| notice_title_snapshot | varchar(100) null | 서버가 접수 시 채움, 이후 원제목 수정과 독립 |
| notice_content_revision | integer null | 접수 시점 맥락 |
| legacy_room_id | OneToOne PartnerChatRoom null, PROTECT | LEGACY_CHAT에만 존재 |
| status | varchar(12), RECEIVED | RECEIVED / REVIEWING / ANSWERED |
| needs_reply | boolean, true | 마지막 OWNER 사람 메시지 기준 캐시 |
| pending_since | timestamptz null | 현재 미답변 구간의 첫 OWNER 메시지 시각 |
| last_human_side | varchar(8) | OWNER / TEAM |
| last_message_seq | bigint, 0 | 문의 내 전체 메시지 읽음/증분 커서 |
| last_activity_at | timestamptz | 마지막 OWNER/TEAM 메시지 시각; 목록 정렬 |
| last_message_preview | varchar(240) | 마지막 사람 메시지 요약, 비식별화 시 함께 갱신 |
| message_count | bigint, 0 | 공개 표시 메시지 수 |
| owner_last_read_seq / team_last_read_seq | bigint, 0 | 매장 측/운영팀 측 공유 읽음 위치 |
| first_reply_at / last_owner_at / last_team_at | timestamptz null | 응대 지표용 |
| reviewing_by_id | FK AdminAccount null, SET_NULL | 담당 배정이 아닌 마지막 확인 표시자 |
| reviewing_at | timestamptz null | 마지막 확인 중 표시 시각 |
| created_by_user_id | FK User null, SET_NULL | 신규 문의 작성자. 기존방 변환은 알 수 없으면 null |
| version | bigint, 1 | 메시지 추가/확인 중 시 증가 |
| created_at / updated_at | timestamptz | created_at=최초 접수, 기존방은 최초 사람 메시지 시각 |

CHECK/불변식:

- `restaurant_id>0`, 모든 seq/count>=0, 두 read seq는 last_message_seq 이하.
- needs_reply=true ↔ status IN (RECEIVED, REVIEWING), last_human_side=OWNER, pending_since NOT NULL.
- needs_reply=false ↔ status=ANSWERED, last_human_side=TEAM, pending_since=NULL.
- source=LEGACY_CHAT ↔ legacy_room_id NOT NULL. 이 경우 category=OTHER, notice_id/공지 snapshot=NULL.
- source=GENERAL은 notice_id/snapshot=NULL. source=NOTICE는 snapshot/revision 필수이며 운영 purge 후 notice_id만 NULL일 수 있다.
- 최초 문의 행과 최초 메시지는 한 트랜잭션에서 생성한다. 커밋된 “메시지 없는 일반 문의”는 허용하지 않는다. FK 간 내용 불변식은 서비스·정합성 검사에서 검증한다.

인덱스:

| 인덱스 | 목적 |
|---|---|
| `(restaurant_id, last_activity_at DESC, id DESC)` | 점주 목록 |
| `(last_activity_at DESC, id DESC)` | 관리자 전체 |
| `(needs_reply, last_activity_at DESC, id DESC)` | 미답변/완료 필터 |
| `(pending_since, id) WHERE needs_reply` | 장기 대기 감시 |
| `(category, last_activity_at DESC, id DESC)` | 유형 필터 |
| `(source, last_activity_at DESC, id DESC)` | 경로 필터 |
| unique `(legacy_room_id) WHERE legacy_room_id IS NOT NULL` | 기존 방 중복 어댑터 방지 |

매장명은 목록 페이지의 매장 ID를 한 번에 조회해 최신 이름을 표시한다. 검색은 snapshot 이름도 포함한다. 별도 동기화 작업이 이름 변경을 snapshot에 반영하며 장애 시 저장된 이름 또는 `매장 #ID`로 표시한다. 서버에서 DB 간 JOIN을 전제하지 않는다.

## 5. `partner_inquiry_message` — 신규 문의의 메시지

| 컬럼 | 타입 | 규칙 |
|---|---|---|
| id | bigint PK | API는 문자열 |
| inquiry_id | FK Inquiry, PROTECT | GENERAL/NOTICE만 저장 |
| sequence | bigint | 문의별 1부터 증가. row lock 안에서 발급 |
| sender_side | varchar(8) | OWNER / TEAM / SYSTEM; BOT 작성은 신규 미지원 |
| sender_user_id | FK User null, SET_NULL | OWNER 작성자 |
| sender_admin_id | FK AdminAccount null, SET_NULL | TEAM 작성자 |
| sender_label | varchar(64) | 점주 화면에는 점주/우주라이크 운영팀, 내부 ID 비공개 |
| body | text | OWNER/TEAM 1~2,000자 |
| created_at | timestamptz | 서버 시각 |
| redacted_at / redaction_reason_code | timestamptz null / varchar(32) null | 별도 운영 비식별화 |

UNIQUE `(inquiry_id, sequence)`, INDEX `(inquiry_id, sender_side, sequence)`. 작성자 조합 CHECK: OWNER는 user만, TEAM은 admin만, SYSTEM은 둘 다 null. 탈퇴 후 작성자 FK가 null이 될 수 있도록 이 CHECK는 활성 원문 작성 시 서비스에서 강제하고 DB에는 양쪽 동시 지정 금지만 둔다.

LEGACY_CHAT은 이 테이블에 쓰지 않는다. 기존 `partner_chat_message`를 어댑터로 반환한다. 새 테이블 ID와 기존 ID가 겹쳐도 API에서 메시지 ID는 `msg:<id>` / `legacy:<id>` 네임스페이스를 사용한다. sequence는 일반 문의의 국소 번호 또는 기존 메시지의 기존 bigint id다. 기존 sequence에 빈 번호가 있는 것은 정상이다.

## 6. `partner_communication_attachment` — 임시/귀속 이미지

| 컬럼 | 타입 | 규칙 |
|---|---|---|
| id | uuid PK | 파일 ID |
| restaurant_id | bigint | 작성 시작 시 확정, 변경 불가 |
| uploaded_by_user_id | FK User null, SET_NULL | 점주 업로드 주체 |
| message_id | FK InquiryMessage null, PROTECT | 접수 트랜잭션에서 한 메시지에 귀속 |
| state | varchar(16) | PENDING / VERIFYING / READY / ATTACHED / REJECTED / EXPIRED / DELETED |
| upload_object_key | varchar(512), unique | 원본 격리 영역 key, 서버 생성 |
| object_key | varchar(512) null, unique | 검증된 최종 영역 key, READY부터 필수 |
| original_filename | varchar(255) | 표시용 정제 문자열 |
| declared_mime / verified_mime | varchar(64) / varchar(64) null | 검증 결과와 구분 |
| declared_size / stored_size | bigint / bigint null | 최대 10,485,760 byte |
| sha256 / verified_sha256 | char(64) / char(64) null | 업로드 원본과 검증·재인코딩 결과 해시 |
| width / height | integer null | 이미지 디코딩 후 검사 |
| created_at / verified_at / attached_at | timestamptz / null / null | 단계 시각 |
| expires_at | timestamptz | 미귀속 업로드 24시간 후 만료 제안 |
| verification_lease_owner / verification_lease_until | varchar(64) null / timestamptz null | 검증 워커 중단·재선점 |
| verification_attempts | integer, 0 | 검증 재시도 수 |
| deleted_at / rejection_code | timestamptz null / varchar(32) null | 정리·검증 결과 |

INDEX `(state, expires_at)`, `(uploaded_by_user_id, restaurant_id, created_at)`, `(message_id)`, `(verification_lease_until) WHERE state='VERIFYING'`. ATTACHED에는 message_id 필수. 동일 파일을 두 메시지에 재사용하지 않는다. 메시지당 3개 상한과 같은 매장/작성자 검사는 해당 첨부 행을 잠근 후 서비스에서 검사한다. 공개 URL과 사전 서명 URL은 DB에 저장하지 않는다. LEGACY_CHAT 첨부는 구버전 API에 기능이 없으므로 초기 미지원이다.

## 7. `partner_communication_command` — 영구 멱등성 키

| 컬럼 | 타입 | 규칙 |
|---|---|---|
| id | uuid PK | 서버 생성 |
| actor_key | varchar(96) | `user:<id>` / `admin:<id>`, 서버 구성 |
| restaurant_id | bigint null | 매장 관련 명령의 권한 context, 전체 공지/계정 설정은 null |
| operation | varchar(48) | notice.create/save/publish, inquiry.create/message/review, attachment.create 등 |
| client_request_id | uuid | 클라이언트가 한 행위에 생성한 키 |
| request_hash | char(64) | 정규화 payload+매장+대상+기대 version의 SHA-256 |
| result | jsonb | resource_id, message_id, sequence, resulting_version, http_status 등 최소 결과 |
| created_at | timestamptz | 최초 성공 시각 |

UNIQUE `(actor_key, operation, client_request_id)`. 업무 행위와 같은 트랜잭션에 기록한다. 실패한 입력/권한 오류는 성공 명령으로 저장하지 않는다. 동일 키·동일 hash면 기존 결과, 동일 키·다른 hash면 409. actor의 현재 접근 권한은 재시도에도 재검사한다. 이 키를 단기 TTL로 지워 과거 메시지가 중복 생성되게 만들지 않는다. 대용량 응답 본문을 저장하지 않고 영구 최소 매핑을 보관하며 보관 정책에 따라 익명화한다.

읽음 POST는 GREATEST UPSERT로 자체 멱등적이므로 이 테이블에 매번 쌓지 않는다. attachment complete도 상태 기반 재호출을 허용한다. 기존 채팅의 `client_id`와 새 command 연결은 [04](04-transactions-and-legacy-chat.md)에 따른다.

## 8. `partner_communication_event` — Transactional Outbox

| 컬럼 | 타입 | 규칙 |
|---|---|---|
| id | uuid PK | 알림 event_id |
| event_key | varchar(160), unique | `notice.published:<id>:1`, `inquiry.message:<inquiry>:<seq>` 등 |
| event_type | varchar(48) | NOTICE_PUBLISHED / OWNER_MESSAGE / TEAM_MESSAGE |
| aggregate_id / aggregate_version | uuid / bigint | 공지 또는 문의 |
| restaurant_id | bigint null | 전체 공지는 null |
| payload | jsonb | entity ID, seq, revision, route만; 원문·연락처 없음 |
| audience_cutoff_at | timestamptz | 대상 snapshot 경계 |
| audience_max_profile_id / fanout_cursor | bigint null / bigint, 0 | 공지 수신자 배치 전개 |
| state | varchar(16) | PENDING / PROCESSING / EXPANDED / CANCELLED / DEAD |
| attempt_count / next_attempt_at | integer / timestamptz | fanout 재시도 |
| lease_owner / lease_until | varchar(64) null / timestamptz null | 워커 선점·회수 |
| created_at / expanded_at | timestamptz / null | 처리 시각 |

INDEX `(state, next_attempt_at, created_at)`, `(lease_until) WHERE state='PROCESSING'`. EXPANDED는 수신자 전개가 끝났다는 뜻이며 외부 전송 성공과 다르다. 수신자 생성과 fanout_cursor 갱신은 같은 transaction이다.

## 9. `partner_communication_delivery` — 채널별 발송 결과

| 컬럼 | 타입 | 규칙 |
|---|---|---|
| id | uuid PK | 발송 단위 |
| event_id | FK Event, PROTECT | 원 이벤트 |
| channel | varchar(16) | SLACK / FCM / ALIMTALK |
| recipient_key | varchar(128) | `channel:<id>` 또는 `user:<id>`; 전화번호/토큰 아님 |
| recipient_user_id | FK User null, SET_NULL | 사용자 수신자 |
| deep_link | varchar(512) | 허용 내부 경로/앱 경로 |
| state | varchar(16) | PENDING / SENDING / ACCEPTED / SKIPPED / RETRY / DEAD / UNKNOWN |
| attempts / next_attempt_at | integer / timestamptz | 재시도 |
| lease_owner / lease_until | varchar(64) null / timestamptz null | 중단 복구 |
| provider_message_id / last_error_code | varchar(255) null / varchar(64) null | 본문 없는 결과 |
| accepted_at / created_at / updated_at | timestamptz null / timestamptz / timestamptz | 관측 시각 |

UNIQUE `(event_id, channel, recipient_key)`, INDEX `(state, next_attempt_at)`, `(lease_until) WHERE state='SENDING'`. FCM ACCEPTED는 공급자 접수이고 기기 도달/사용자 열람이 아니다. 읽음은 별도 API만 갱신한다. SKIPPED 원인에는 권한 회수, 토큰 없음, 공지 회수, 이미 읽음, 발송 설정 OFF 등이 있다.

## 10. `partner_communication_audit` — 행위 감사

id bigint PK, actor_key varchar(96), action varchar(48), entity_type varchar(24), entity_id uuid, restaurant_id bigint null, request_id uuid, before_version/after_version bigint null, metadata jsonb, created_at timestamptz.

metadata에는 변경 필드명·사유 코드·운영 작업 번호만 넣는다. 메시지 원문·사진·토큰·전화번호는 넣지 않는다. INDEX `(entity_type, entity_id, created_at)`, `(actor_key, created_at)`. 공지 쓰기, 확인 중, 관리자 답변, 기존 대화 연결, 회수, 비식별화, 발송 재처리를 기록한다. 성공한 업무 변경과 같은 transaction에 저장한다. 접근 거부/보안 이벤트는 별도 보안 로그로 기록한다.

## 11. `partner_communication_preference` — 계정별 외부 수신 설정

| 컬럼 | 타입 / 기본값 | 규칙 |
|---|---|---|
| user_id | OneToOne User PK, CASCADE | 다른 계정 ID를 요청으로 받지 않음 |
| notice_push_enabled | boolean, false | 파트너 공지 외부 push |
| inquiry_reply_push_enabled | boolean, false | 파트너 답변 외부 push |
| policy_version | varchar(32) | 표시한 수신 안내/설정 정책 버전 |
| notice_enabled_at / reply_enabled_at | timestamptz null | 현재 허용으로 전환한 시각 |
| updated_at | timestamptz | 마지막 설정 변경 |

미생성 행은 두 설정 모두 false다. PATCH는 해당 사용자/설정 행을 잠그고 보낸 boolean만 변경한다. 명령 멱등성과 설정 변경 감사 이력을 남긴다. 감사 entity는 해당 command UUID로 두고 사용자 식별은 actor_key로 연결한다. 프로모션 공지의 외부 전송은 별도의 검증된 채널/수신 조건까지 충족해야 하며 이 boolean만으로 모든 조건을 충족한다고 간주하지 않는다.

별도 표를 쓰는 이유는 현재 `accounts/views.py`의 일반 프로필 업데이트가 User.preferences를 통째로 교체하고 온보딩 flags 경로도 read-modify-write하기 때문이다. 수신 설정을 거기에 넣으면 기존 클라이언트가 설정을 소실시킬 수 있다. 기존 preferences 계약은 변경하지 않고 새 전용 API·앱 알림 설정 UI를 연결한다. 사용자 SQL 직접 삭제 서비스에서는 이 표도 먼저 삭제한다.

## 검색·집계·성능

초기 검색은 정규화한 1~100자 문자열의 case-insensitive 부분 일치다. `%`와 `_`는 ORM 매개변수로 이스케이프하여 리터럴로 취급한다. 공지는 제목·본문, 문의는 제목·유형 라벨·관련 공지 snapshot·매장명 snapshot·대화 본문이 대상이다. 서로 다른 DB의 현재 매장명 검색은 선조회한 ID 집합으로 제한하거나 snapshot을 사용한다.

문의 검색은 Message EXISTS 서브쿼리와 legacy message EXISTS를 사용하고 JOIN 중복으로 문의 수를 부풀리지 않는다. 전체 메시지를 응답으로 내려 클라이언트에서 필터링하지 않는다. 한국어 부분검색 때문에 영문 중심 전문검색 사전을 전제로 하지 않는다. 초기 실행계획과 실제 데이터량으로 검증한 후 PostgreSQL `pg_trgm` 확장 사용 가능 시 GIN 인덱스를 별도 migration으로 도입한다. 공개 PostgreSQL current 버전을 운영 버전이라고 추정하지 않는다.

summary의 전체·미답변·답변 완료는 같은 가시성 queryset과 한 집계 SQL에서 산출한다. 목록 limit=200 같은 묵시적 절단을 금지하고 페이지 조회를 제공한다. 조회 시마다 메시지 전체를 읽어 상태를 재계산하지 않는다. 상태 캐시 재검증 작업은 마지막 OWNER/TEAM 메시지를 기준으로 한다.

## 사용자 삭제와 보관

현 `delete_user_account`는 SQL로 User를 직접 삭제하므로 Django의 SET_NULL/CASCADE가 자동 실행된다고 가정하면 안 된다. 삭제 서비스에 NoticeRead·CommunicationPreference 삭제, 메시지/문의/첨부 사용자 FK null 처리, Delivery 사용자 연결 정리, 보유 개인정보의 삭제/가명화, legacy sender_user_id 정리를 명시적으로 추가한 뒤 User를 삭제한다. 미처리 FK로 탈퇴가 실패하거나 본문·이력·파일에 개인정보가 남는 것을 통합 테스트한다.

법정 보관 기간을 이 설계가 확정하지 않는다. 문의/사진/이력/발송/백업의 보관 기간은 출시 전에 정하며, 확정 기간을 설정값으로 적용하는 삭제 작업을 개발한다. 삭제는 원문→미리보기→수정 이력→오브젝트→내부 캐시 순서의 누락을 검사하고, 감사 로그에는 삭제 사실과 최소 식별자만 남긴다.
