# 03. API 계약

[설계 목차](README.md) · [데이터 모델](02-data-model.md)

모든 아래 경로는 신규 제안이다. 기존 `/api/partner/chat/`의 유지·호환은 04에서 별도로 정의한다. Django가 업무 규칙과 권한을 검증하고 BFF는 인증 변환·입력 제한·응답 정규화를 맡는다.

## 공통 규약

- HTTPS, UTF-8 `application/json`. 파일 본문은 사전 서명 업로드로 저장소에 직접 전송한다.
- Django `Authorization: Bearer <access>` 필수. 웹 BFF는 HttpOnly 쿠키의 토큰을 전달하고 앱 BFF는 요청 Bearer를 인증/교환한다. 요청 payload에 토큰을 넣지 않는다.
- 업무 쓰기에는 UUID `Idempotency-Key` 헤더 필수. 공지 PATCH/게시/회수, 문의 확인 중/관리자 답변에는 `expected_version`도 필수. 읽음·complete 같은 상태 UPSERT에는 키를 요구하지 않는다.
- BFF는 Idempotency-Key, X-Request-ID, 상태 코드, Retry-After를 보존한다. 기존 `proxyBody`는 사용자 지정 헤더·query 전달이 충분하지 않으므로 전용 확장이 필요하다.
- UUID는 소문자 표준 문자열, bigint ID/sequence/version은 JSON 문자열, restaurant_id는 양의 안전한 정수다. 서버에서 boolean을 숫자 ID로 인정하지 않는다.
- 성공 201=최초 생성, 동일 명령 재호출 200+`replayed:true`. 나머지 조회/저장/읽음 200. API GET은 상태·읽음을 쓰지 않는다.
- 응답은 `Cache-Control: private, no-store`, `Vary: Authorization, Cookie`. 304/공유 CDN 캐시는 초기 미지원.
- 목록 `limit` 기본 20, 최대 100. 메시지는 기본 50, 최대 100. `cursor`는 서버 서명된 불투명 문자열이고 다른 사용자·매장·필터로 재사용할 수 없다.
- 응답 envelope: 목록은 `{items,next_cursor,has_more,total_count,server_time}`, 상세는 `{item,server_time}`, mutation은 `{item,replayed,server_time}`. 메시지는 아래 별도 envelope.

### 오류

```json
{
  "code": "version_conflict",
  "detail": "새 메시지가 도착했습니다. 내용을 확인한 뒤 다시 답변해 주세요.",
  "field_errors": {},
  "request_id": "a643ae01-ce49-4f4c-b313-082c45992049",
  "current_version": "8"
}
```

| 상태 | code 예시 | 클라이언트 처리 |
|---|---|---|
| 400 | invalid_input, invalid_cursor, invalid_category, invalid_read_sequence | 필드 오류, 초안 유지 |
| 401 | authentication_required, token_expired | 로그인 후 내부 복귀 경로 유지 |
| 403 | owner_access_revoked, permission_denied, csrf_failed | 현재 접근 중단·민감 캐시 제거 |
| 404 | not_found | 권한 없는 객체도 존재 여부 숨김 |
| 409 | store_selection_required, store_context_mismatch | 올바른 매장 선택 |
| 409 | version_conflict, idempotency_conflict | 자동 덮어쓰기/새 키 재전송 금지 |
| 409 | attachment_not_ready, attachment_already_used, notice_unavailable | 파일/공지 상태 재확인 |
| 413 | payload_too_large | 크기 제한 안내 |
| 415 | unsupported_media_type | JSON 또는 허용 이미지 확인 |
| 428 | precondition_required | 기존 관리자 writer도 version/관측 sequence를 추가해야 함 |
| 429 | rate_limited | Retry-After에 따라 재시도 |
| 502/503/504 | upstream_unavailable, communication_disabled, storage_unavailable | 전송 여부 불명 시 동일 키로 복구 |

HTML traceback이나 외부 공급자 응답 원문은 사용자에게 반환하지 않는다. 500이어도 토큰·개인정보를 오류 문자열에 포함하지 않는다.

## 경로 매핑과 전달 방식

| 역할 | 브라우저/앱 요청 prefix | Django upstream prefix |
|---|---|---|
| 웹 점주 | `/api/partner-communication/owner/` | `/api/partner/communication/` |
| 웹 관리자 | `/api/partner-communication/admin/` | `/api/partner/admin/communication/` |
| Flutter 점주 | `/api/app/owner/communication/` | `/api/partner/communication/` |

각 prefix 뒤의 리소스 경로는 아래 표와 동일하다. 앱은 기존 `authenticateOwner`로 현재 매장 access를 얻고 고정 upstream을 호출한다. `src/lib/owner/routes.ts`, `operations.ts`, catch-all의 query 제한, middleware를 함께 확장해야 한다. 허용 query: restaurant_id, q, category, source, status, unread_only, cursor, limit, before_sequence, after_sequence, include_legacy, operation. endpoint별로 실제 필요한 항목만 허용하고 중복 query·알 수 없는 항목은 400이다. 앱 클라이언트도 typed query를 추가해야 하며 임의 URL 전달은 받지 않는다.

관리자 BFF는 점주 토큰을 받으면 거부한다. 점주 BFF는 관리자 미리보기를 실제 점주 읽음/작성으로 변환하지 않는다. Django admin prefix는 기존 scoped_auth 내부 경계에 이미 포함되지만 별도 현재 권한 검사는 여전히 필수다.

### 관리자 계정의 파트너 화면 미리보기 (2026-12-15)

`/dashboard/owner?rid=...` 및 `/dashboard/owner/notices?rid=...`는 관리자 쿠키를 그대로 점주 BFF에 전달한다. Django 점주 prefix도 현재 활성 관리자 신원과 `can_restaurants`를 확인하면 읽기 전용 미리보기를 허용한다. 모든 매장을 선택할 수 있지만 `restaurant_id`는 필수이며 생략 시 409 `store_selection_required`다. 문의 ID와 첨부 ID는 선택한 매장에 한정하고 페이지 cursor도 관리자·매장별로 검증한다.

- 허용: GET config/summary, 게시 공지 목록·상세, 매장 문의 목록·상세·대화, 귀속된 첨부 metadata. POST 첨부 download는 조회에 필요한 서명 URL만 발급한다.
- 거부: 점주 명의 문의·메시지 작성, 공지/문의 읽음, 업로드·완료·삭제, preferences 조회·변경, commands 복구. 403 `read_only_preview`를 반환한다.
- 점주 형식의 summary에 `read_only: true`를 추가한다. 실제 점주는 false다. 관리자 공지 조회는 사용자 읽음 기록을 참조하거나 생성하지 않으며 `is_unread: false`, `notice_unread_count: 0`을 반환한다. 문의의 기존 매장 공유 읽음 상태는 보존한다.
- 웹은 summary 권한 확인 전까지 쓰기와 자동 읽음을 중지한다. 미리보기에서는 문의 작성·추가 메시지·알림 설정·안 읽은 공지 필터를 숨기고 관리자 화면 링크를 제공한다. 관리자 응대 화면의 공지 관리·TEAM 답변은 기존 admin prefix를 사용한다.

백엔드와 대시보드를 함께 반영한다. 백엔드를 먼저 배포하며 DB 마이그레이션과 Flutter 앱 변경은 필요 없다. 회귀 검증은 `partner.tests_communication`과 `PARTNER_BROWSER_TEST=1`의 `partner.tests_communication_browser`에 포함한다. 브라우저 검증은 실제 관리자 쿠키로 홈 카드·공지·문의 대화를 열고 자동 읽음/쓰기 요청이 없음을 확인한다.

## 점주 API

아래 경로는 Django 점주 prefix 기준 상대 경로이며 모두 `restaurant_id` query를 검증한다.

| 메서드·경로 | 역할 | 입력 |
|---|---|---|
| GET `config/` | 분류·제한·기능 플래그 | 없음 |
| GET/PATCH `preferences/` | 계정의 파트너 push 수신 설정 | PATCH: notice_push_enabled,inquiry_reply_push_enabled |
| GET `commands/{client_request_uuid}/` | 현재 actor의 전송 결과 복구 | operation |
| GET `summary/` | 홈·배지 | 현재 매장 |
| GET `notices/` | 공개 공지 목록 | q, category, unread_only, cursor, limit |
| GET `notices/{uuid}/` | 공개 상세·다음 공지 | 목록 context의 category/q/unread_only 선택 |
| POST `notices/{uuid}/read/` | 읽음 | `{content_revision:1}` |
| GET `inquiries/` | 현재 매장 문의 | q, category, source, status, cursor, limit, include_legacy |
| POST `inquiries/` | 최초 문의·첫 메시지·첨부 귀속 | category,title,body,notice_id?,attachment_ids[] |
| GET `inquiries/{uuid}/` | 문의 metadata | 없음 |
| GET `inquiries/{uuid}/messages/` | 대화·증분/과거 페이지 | before_sequence 또는 after_sequence, limit |
| POST `inquiries/{uuid}/messages/` | 점주 추가 메시지 | `{body:"..."}` |
| POST `inquiries/{uuid}/read/` | 점주 측 공유 읽음 | `{last_seen_sequence:"4"}` |
| POST `attachments/` | 업로드 발급 | filename,mime_type,size,sha256 |
| POST `attachments/{uuid}/complete/` | 원본 업로드 완료·검증 요청 | `{}` |
| GET `attachments/{uuid}/` | 검증 상태 | 없음 |
| DELETE `attachments/{uuid}/` | 미귀속 첨부 제거 | 없음 |
| POST `attachments/{uuid}/download/` | 사진 열람 URL 발급 | `{}` |

`status` 필터는 ALL / PENDING / ANSWERED다. PENDING은 RECEIVED+REVIEWING, ANSWERED는 needs_reply=false. 문의 개수와 총 페이지는 실제 접근 가능한 전체 DB 행 기준이다. `include_legacy` 기본 true이며 LEGACY_CHAT도 동일 목록에 보인다.

### config / summary

```json
{
  "enabled": true,
  "notice_categories": [{"code":"OPERATIONS","label":"운영 안내"}],
  "inquiry_categories": [{"code":"OTHER","label":"기타"}],
  "limits": {
    "notice_title":100,"notice_body":10000,
    "inquiry_title":80,"message_body":2000,
    "attachments_per_initial_message":3,"attachment_max_bytes":10485760
  },
  "capabilities": {"initial_message_images":true,"followup_images":false},
  "server_time":"2026-12-14T04:00:00Z"
}
```

분류 배열은 실제 응답에서 각각 3/6개 모두 반환한다. 지원 연락/응대 시간 안내가 필요하면 설정된 문구만 추가하고 예상 답변 시간을 코드에 고정하지 않는다.

```json
{
  "restaurant_id":123,
  "notice_unread_count":2,
  "inquiry_total_count":7,
  "inquiry_pending_count":3,
  "inquiry_with_new_reply_count":2,
  "unread_team_message_count":4,
  "latest_notice":{"id":"46a4140c-f88b-4e17-b438-1910019e4b7d","title":"운영 안내","is_pinned":true,"published_at":"2026-12-14T01:00:00Z"},
  "server_time":"2026-12-14T04:00:00Z"
}
```

홈 기존 공지 배지는 `notice_unread_count`를 사용한다. 문의 탭 수는 `inquiry_total_count`, “새 답변”은 문의별 unread count>0이다. 메시지 수와 새 답변이 있는 문의 수를 같은 필드에 혼용하지 않는다.

preferences GET/PATCH의 item은 `{notice_push_enabled:false,inquiry_reply_push_enabled:false,policy_version:"v1"}`다. PATCH는 변경할 boolean과 현재 안내 policy_version만 받아 전용 CommunicationPreference 행에 저장한다. 초기 미설정은 false이며 인앱 표시와 무관하다. PATCH에는 Idempotency-Key를 요구하고 동일 사용자/설정 행을 잠근다. 수신 설정은 계정 전체에 적용되며 앱 기존 알림 설정 화면에 연결한다. 기존 User.preferences 전체 업데이트로 새 설정을 덮어쓰지 않는다.

command receipt는 `{item:{operation,resource_id,message_id?,sequence?,resulting_version?,restaurant_id?},server_time}`를 반환한다. 조회 actor·operation·매장·현재 대상 권한이 모두 일치해야 한다. receipt는 command의 존재/커밋 여부 확인이며 원문 복구 API가 아니다. 404를 받았어도 진행 중 transaction 가능성이 있어 잠시 재조회할 수 있다. 웹 CSRF bootstrap `GET /api/partner-communication/csrf/`는 BFF 전용이며 Django upstream에는 전달하지 않는다.

### 공지 상세와 읽음

공지 DTO: id,title,body,category,is_pinned,published_at,content_updated_at,content_revision,is_unread. 관리자 DTO에서만 status,version,created_at,updated_at,작성자 표시를 추가한다.

상세 응답은 `{item, next_notice:{id,title}|null,server_time}`. `next_notice`는 중요 우선·게시일·ID 순서의 전체 공개 목록 기준이다. category/q context를 전달했다면 동일 context를 적용한다. `unread_only`는 읽음 POST로 항목이 없어질 수 있으므로 상세/다음 공지 계산에는 적용하지 않고 목록 복귀 필터에만 유지한다. 이 규칙을 클라이언트와 API 테스트에 고정한다.

read POST는 `{item:{notice_id,read_content_revision,last_read_at},notice_unread_count,server_time}`. 서버가 현재 revision을 대신 읽음으로 기록하지 않는다. 표시 후 읽음 POST 전에 공지가 수정되었다면 이전 revision만 읽은 것으로 남아 다음 갱신에서 새 공지 표시가 유지된다.

### 문의 최초 생성

```http
POST /api/partner/communication/inquiries/?restaurant_id=123
Authorization: Bearer ...
Idempotency-Key: 71e51cc1-40e3-46fd-9ae2-36bda0d260dd
Content-Type: application/json
```

```json
{
  "category":"PROMOTION",
  "title":"[공지 문의] 12월 프로모션 참여 안내",
  "body":"기존 혜택으로 참여할 수 있나요?",
  "notice_id":"46a4140c-f88b-4e17-b438-1910019e4b7d",
  "attachment_ids":["4e932970-4072-4974-aabe-cc24c814a1bc"]
}
```

notice_id가 없으면 GENERAL, 있으면 NOTICE를 서버가 정한다. notice title/source/status/작성자/user_id/매장명을 클라이언트가 지정하지 않는다. 현재 게시·열람 가능한 공지인지 확인한 후 snapshot을 저장한다. 작성 중 공지가 회수되면 409 notice_unavailable이며 초안은 유지하고 일반 문의 전환 선택을 제공한다.

201 응답은 `{item:<InquiryDTO>,initial_message:<MessageDTO>,replayed:false,server_time}`. 저장·상태 갱신·첨부 귀속·Outbox 기록이 모두 커밋되면 성공이다. 외부 알림 완료를 기다리지 않는다.

### 문의 DTO

```json
{
  "id":"39f27abd-60b1-491f-8eac-9b8c6ebcc13a",
  "restaurant_id":123,
  "restaurant_name":"우주카페",
  "source":"NOTICE",
  "category":"PROMOTION",
  "title":"프로모션 문의",
  "status":"RECEIVED",
  "needs_reply":true,
  "pending_since":"2026-12-14T02:00:00Z",
  "version":"4",
  "last_message_seq":"3",
  "last_activity_at":"2026-12-14T03:00:00Z",
  "last_message_preview":"추가 질문입니다.",
  "message_count":3,
  "unread_team_message_count":0,
  "unread_owner_message_count":1,
  "notice":{"id":"46a4140c-f88b-4e17-b438-1910019e4b7d","title_snapshot":"12월 프로모션 참여 안내","content_revision":1,"available":true},
  "created_at":"2026-12-14T02:00:00Z"
}
```

위는 필드 형식 예시다. REVIEWING 이후 OWNER가 추가 메시지를 보내면 RECEIVED가 된다. `unread_owner_message_count`와 내부 확인자 정보는 관리자 응답 전용이며 점주 응답에는 필요하지 않으므로 제외한다. 관련 공지가 회수된 뒤에도 제목 snapshot은 남고 available=false다. legacy에 notice는 null, title은 서버가 구성한 “기존 매장 대화”, source는 LEGACY_CHAT이다.

### 메시지 페이지 / 추가 메시지 / 읽음

```json
{
  "inquiry":{"id":"39f27abd-60b1-491f-8eac-9b8c6ebcc13a","version":"5","last_message_seq":"4","needs_reply":false,"status":"ANSWERED"},
  "items":[{
    "id":"msg:9001","sequence":"4","sender_side":"TEAM","sender_label":"우주라이크 운영팀",
    "body":"기존 혜택으로 참여하실 수 있습니다.","created_at":"2026-12-14T04:00:00Z",
    "attachments":[]
  }],
  "has_older":true,"before_sequence":"4","has_more_after":false,"after_sequence":"4",
  "server_time":"2026-12-14T04:00:00Z"
}
```

before/after 둘 다 보내면 400이다. 둘 다 없으면 최근 N개를 오래된→최신순으로 반환한다. before는 `<`, after는 `>` 비교이고 결과는 항상 sequence 오름차순이다. after 응답에 `has_more_after=true`면 지연 없이 다음 페이지를 추가 조회한다. global seq를 클라이언트에서 +1 계산하지 않는다.

추가 메시지 성공은 `{message, inquiry, replayed, server_time}`. 점주 메시지에는 version 사전 조건을 요구하지 않는다. 관리자 답변의 사전 조건은 아래 참조. legacy에도 같은 DTO를 사용하고 adapter가 기존 방에 저장한다.

read는 실제 렌더링한 마지막 메시지 sequence만 보낸다. 허용 범위는 해당 문의에 존재하는 sequence 또는 0이며 GREATEST로 갱신한다. 모든 메시지의 실제 열람을 개별 증명하는 기능은 아니다. 응답은 `{item:{last_read_sequence,unread_team_message_count},server_time}`이고 관리자 경로는 unread_owner_message_count를 반환한다.

## 관리자 API

아래는 Django 관리자 prefix 기준 상대 경로다. 매장 query는 목록 검색을 제한할 때만 선택이며 관리자 본인의 권한을 확대하지 않는다.

| 메서드·경로 | 역할 | 입력 |
|---|---|---|
| GET `summary/` | 공지·문의 집계 | 없음 |
| GET `commands/{client_request_uuid}/` | 현재 관리자의 전송 결과 복구 | operation,restaurant_id 선택 |
| GET `notices/` | 전체/게시/임시 목록 | status,q,category,cursor,limit |
| POST `notices/` | 서버 임시저장 또는 바로 게시 | title,body,category,is_pinned,publish:boolean |
| GET `notices/{uuid}/` | 편집용 상세·미리보기 데이터 | 없음 |
| PATCH `notices/{uuid}/` | 임시/게시 글 수정 | expected_version + 변경 필드 |
| POST `notices/{uuid}/publish/` | 임시 글 게시 | `{expected_version:"2"}` |
| GET `inquiries/` | 모든 매장 통합 문의 | restaurant_id,q,category,source,status,cursor,limit |
| GET `inquiries/{uuid}/` | 상세 metadata | 없음 |
| GET `inquiries/{uuid}/messages/` | 대화 이력 | before_sequence/after_sequence,limit |
| POST `inquiries/{uuid}/messages/` | 관리자 답변 | body,expected_version,observed_sequence |
| POST `inquiries/{uuid}/review/` | 확인 중 표시 | expected_version |
| POST `inquiries/{uuid}/read/` | 운영팀 공유 읽음 | last_seen_sequence |
| POST `attachments/{uuid}/download/` | 권한 있는 사진 열람 | `{}` |

공지 미리보기는 관리자 상세의 데이터 또는 현재 편집 중인 form 값을 공지 렌더러에 전달한다. 미리보기를 위한 임시 공개 URL/API나 임시 게시는 만들지 않는다. 임시저장과 게시하기 버튼은 서버에서 각각 한 번의 명령이다. 새 공지의 바로 게시 `publish=true`는 초안 생성+게시를 한 transaction으로 수행한다.

관리자 summary 예:

```json
{
  "notices":{"all":8,"published":6,"draft":2,"withdrawn":0},
  "inquiries":{"all":1200,"pending":47,"answered":1153,"reviewing":12,"oldest_pending_at":"2026-12-12T04:00:00Z"},
  "server_time":"2026-12-14T04:00:00Z"
}
```

공지 화면의 전체는 기본 WITHDRAWN 제외이며 운영 조회에서만 회수 건수를 확인한다. inquiry의 reviewing은 pending의 부분집합이다. summary는 화면 검색과 무관한 전체 권한 범위, 목록 total_count는 필터 적용 결과다. 검색 결과가 없다고 상단 전체 미답변 수를 0으로 바꾸지 않는다.

### 동시 수정과 답변

```json
{
  "body":"확인 후 안내드립니다.",
  "expected_version":"7",
  "observed_sequence":"6"
}
```

답변은 row lock 후 현재 version/last_message_seq가 모두 일치해야 한다. 답변 작성 중 점주의 새 메시지나 다른 관리자의 응답이 저장되면 409다. 클라이언트는 새 이력을 표시하고 작성 중 답변은 보존한다. 재검토 후 다시 전송할 때 변경된 expected_version/observed_sequence를 사용하므로 새 Idempotency-Key를 발급한다. 네트워크 결과만 불명확한 재시도는 원래 payload와 원래 키를 유지한다.

review는 needs_reply=true일 때만 가능하다. 이미 ANSWERED면 409 version_conflict 또는 review_not_applicable을 반환한다. review로 pending_since/last_activity_at/읽음을 바꾸지 않는다.

## 파일 API 세부

발급 요청: `{filename:"error.png",mime_type:"image/png",size:204800,sha256:"64자리 hex"}`. 서버는 현재 사용자/매장/할당량을 검사하고 파일 ID를 만든다.

```json
{
  "item":{"id":"4e932970-4072-4974-aabe-cc24c814a1bc","state":"PENDING"},
  "upload":{"method":"POST","url":"https://private-upload.example.invalid/","fields":{"key":"server-generated","policy":"...","signature":"..."},"expires_at":"2026-12-14T04:05:00Z"},
  "server_time":"2026-12-14T04:00:00Z"
}
```

URL/fields는 형식 예시이며 실제 공급자값을 코드에 고정하지 않는다. 브라우저 multipart POST는 storage가 직접 받고, 앱도 동일 field 규격을 따른다. policy의 key·content type·content-length-range·만료를 서버가 제한한다. 발급 재시도는 같은 attachment_id를 반환하되 만료 시 아직 미귀속 파일에 대해서만 새 policy를 발급할 수 있다.

complete는 HEAD만으로 READY 처리하지 않는다. 오브젝트를 검증·재인코딩하며 처리 중이면 202 `{item:{id,state:"VERIFYING"}}`, 완료됐으면 200 READY다. 실패는 REJECTED+안전한 rejection_code다. 클라이언트는 상태 GET을 폴링하고 READY인 파일만 접수에 포함한다. 202는 파일 검증 경로에서만 쓰며 문의 접수 성공을 의미하지 않는다.

다운로드 POST는 ATTACHED 파일의 현재 매장/관리자 권한을 확인한 후 `{download_url,expires_at,filename,mime_type}`를 반환한다. 서명 만료는 60초 제안이며 GET은 비공개 객체다. READY 미귀속 사진은 업로더만 미리보기 URL을 발급받을 수 있다. DELETE는 본인 소유 미귀속 파일에 한해 204, 재삭제도 204다. ATTACHED 삭제는 사용자에게 허용하지 않는다.

## 페이지·검색의 일관성

공지 cursor는 pinned/published_at/id, 문의 cursor는 last_activity_at/id의 마지막 값을 담는다. 관리자/점주/매장/필터 hash와 TTL을 서명 검증한다. 검색어는 100자, limit는 최대100, URL/JSON 본문 크기도 제한한다. 현재 페이지가 아니라 전체 DB 범위에서 필터·검색 후 페이지를 자른다.

폴링 중 목록의 정렬 키가 바뀔 수 있어 페이지 전체를 고정 snapshot으로 보장하지 않는다. 클라이언트는 ID로 중복 제거하며 새 활동 감지/포커스 복귀 시 첫 페이지부터 다시 조회한다. 뒤 페이지를 계속 읽는 동안의 완전한 일관 snapshot이 필요한 대량 내보내기는 현재 범위가 아니다. 시간 같음을 ID 타이브레이커로 해결하고 페이지 경계 테스트를 포함한다.

## 운영 전용 명령

프로토타입 UI와 분리하여 `withdraw_partner_notice`, `redact_partner_communication`, `retry_partner_delivery`, `reconcile_partner_inquiries` 관리 명령을 제공한다. 실행자는 별도 운영 권한과 사유를 제출하며 감사 로그를 남긴다. 공개 API에 무권한 “재발송”, “상태를 ANSWERED로 지정”, “남의 작성자 지정” 경로를 열지 않는다.
