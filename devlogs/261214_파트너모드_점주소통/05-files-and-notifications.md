# 05. 첨부 이미지·알림·통신

[설계 목차](README.md) · [API 계약](03-api-contract.md)

## 통신 구성

```mermaid
flowchart LR
  WEB[Next 점주·관리자 화면] -->|same-origin HTTPS JSON| BFF[Next Route Handlers]
  APP[Flutter 파트너 화면] -->|Bearer HTTPS JSON| BFF
  BFF -->|서명된 사용자 토큰| API[Django partner 서비스]
  API --> DB[(default PostgreSQL)]
  WEB -->|제한된 presigned POST| RAW[비공개 업로드 영역]
  APP -->|제한된 presigned POST| RAW
  WORKER[별도 이미지·알림 워커] --> DB
  WORKER --> RAW
  WORKER --> SAFE[검증된 비공개 이미지]
  WORKER --> SLACK[운영팀 Slack]
  WORKER --> FCM[점주 FCM]
  API -->|현재 권한 확인 후 짧은 URL| SAFE
```

일반 데이터는 REST, 화면 갱신은 폴링, 이미지 전송은 저장소 직접 업로드, 외부 알림은 비동기 발송이다. 웹이 Django/FCM/Slack에 서비스 비밀키로 직접 연결하지 않는다. 기존 이미지 업로더가 매장 홍보물용 공개 URL을 만들 수 있으므로 문의 사진에는 별도 비공개 저장소 경로를 사용한다.

## 사진 업로드와 보관

### 제한

최대 3장, 장당 10MiB(10,485,760 byte), image/jpeg·image/png·image/webp다. MIME·확장자만 신뢰하지 않고 실제 디코딩으로 판정한다. SVG/GIF/HTML/PDF/동영상은 미지원이다. 이미지의 최대 픽셀 수는 24메가픽셀을 초기 제안값으로 두고 메모리/화질 부하 검증 후 설정한다. 제한을 넘는 압축 폭탄이나 손상 파일은 거부한다. 사진의 글자를 식별할 수 있도록 리사이즈/재압축 품질을 실제 오류 화면으로 테스트한다.

### 처리 순서

1. 로그인·매장·quota 확인 후 attachment PENDING을 생성한다. 동일 행위 key 재시도는 같은 파일 ID를 사용한다.
2. 서버가 원본 업로드용 `quarantine/<attachment_uuid>/<nonce>` key에만 유효한 5분짜리 presigned POST를 발급한다. byte range·정확한 key·MIME 조건을 policy에 넣는다. AWS는 POST policy에 만료와 content-length-range 조건을 지원한다. [S3 POST policy](https://docs.aws.amazon.com/AmazonS3/latest/developerguide/sigv4-HTTPPOSTConstructPolicy.html)
3. 웹/앱이 직접 전송 후 complete를 호출한다. 서버는 해당 파일의 존재/크기/해시를 확인하고 VERIFYING으로 원자 전환한다. 검증 워커가 재시작 후에도 이어 처리할 수 있어야 한다.
4. 원본의 동일 byte snapshot을 한 번 읽어 해시 검증·이미지 디코딩·EXIF/GPS 제거·표준 형식 재인코딩한다. 헤더와 실제 파일이 다르거나 해시가 다르면 REJECTED다.
5. 검증된 결과는 `verified/<attachment_uuid>/<random>`처럼 업로드 자격으로 덮어쓸 수 없는 별도 key에 쓴다. READY가 참조하는 것은 이 최종 객체다. 원본 presigned POST가 만료 전에 재사용되어도 READY 파일이 바뀌지 않아야 한다.
6. 문의 접수 transaction에서 READY를 ATTACHED로 전환하고 첫 메시지에 귀속한다. 파일 변경 없이 ID만 전달한다.
7. 임시 원본은 만료 후 정리한다. 미귀속 PENDING/READY는 24시간 후 만료·삭제한다. ATTACHED는 별도 확정 보관 정책에 따르며 임시 prefix lifecycle로 삭제하면 안 된다.

이 처리를 위해 스키마의 attachment에는 `upload_object_key varchar(512) unique`와 `object_key varchar(512) unique null`을 구분한다. object_key는 검증 성공 전 null이고 이후 최종 key다. 원본 크기/해시와 재인코딩 결과 크기/해시를 혼용하지 않도록 `verified_sha256 char(64) null`도 둔다. declared_size/sha256는 원본 기준, stored_size/verified_sha256는 최종 객체 기준이다.

이미지 검증은 문의 본문 저장 transaction 안에서 하지 않는다. complete 직후 처리할 수 있더라도 durable한 VERIFYING 상태를 기록하고, 처리 시간을 초과하면 202로 응답한다. 검증 워커가 PENDING 또는 READY를 임의로 ATTACHED로 만들지 않는다. 상태가 바뀌었는데 최종 객체가 없으면 정합성 경보를 발생시킨다.

### 열람과 삭제

사진 열람 시 현재 매장 권한/관리자 권한을 검사하고 60초짜리 GET URL을 발급한다. 별도 자격 증명 없이 타인이 URL을 알면 만료 전에는 열 수 있으므로 만료를 짧게 잡고 URL을 로그·분석·Slack에 넣지 않는다. 이미 발급한 URL의 즉시 권한 회수는 보장하지 않는다. 즉시 차단이 필요한 경우 객체 key 회수/삭제 또는 인증 다운로드 프록시를 운영 절차로 사용한다.

저장소 Block Public Access, 암호화, 최소 IAM 권한을 적용하고 CORS는 승인 웹 origin과 필요한 POST/GET 헤더만 허용한다. CORS 자체를 파일 권한 검사로 취급하지 않는다. Content-Type을 검증된 값으로 고정하고 파일명은 Content-Disposition에서 정제한다. 문의 사진을 Next Image 공개 최적화 캐시나 전역 서비스워커 캐시에 넣지 않는다.

클라이언트 object URL은 제거/화면 종료 시 revoke한다. 저장 안 된 사진 제거는 로컬 삭제+서버 미귀속 DELETE를 시도하며 실패하면 정리 작업이 회수한다. 본문이 접수 실패해도 READY 사진은 만료까지 재사용 가능하다. 접수 성공 후 원래 파일 ID로 다른 문의를 만드는 재시도는 거부한다.

## 알림 행렬

아래 외부 발송은 이번 구현의 제안 기본 정책이며 실제 운영 채널·수신 동의는 출시 전에 확정한다. 화면 배지와 서버 원장은 외부 채널 설정과 무관하게 제공한다.

| 사건 | 화면 변화 | 외부 수신자·채널 | 중복·억제 정책 |
|---|---|---|---|
| 최초 공지 게시 | 점주 공지 안 읽음·홈 카드 | 게시 시점 활성 파트너 계정 FCM | notice당 사용자 1건, 다매장 중복 제거 |
| 공지 수정/중요 고정 | 수정 revision 반영 또는 순서 변경 | 기본 재발송 없음 | 업무 상태만 갱신 |
| 점주 최초 문의 | 관리자 미답변 증가 | 운영팀 지정 Slack 채널 | inquiry당 최초 즉시 |
| 미답변 중 추가 질문 | 최근 대화/본문 갱신 | Slack, 같은 inquiry 10분 coalesce | 배지는 억제하지 않음 |
| 답변 후 점주 재질문 | 다시 미답변 | Slack 즉시 | 새 pending 구간은 이전 throttle과 구분 |
| 관리자 확인 중 | 점주 상태 갱신 | 외부 없음 | 답변 알림 아님 |
| 관리자 답변 | 점주 새 답변·상태 갱신 | 해당 매장 활성 구성원 FCM | event×user 유일, 작성한 관리자는 제외 |
| 사진 검증 실패/전송 오류 | 해당 화면 오류 | 외부 없음 | 업무 알림과 분리 |
| 장기 미답변 | 관리자 대기 시간 관측 | 운영 경보 선택 | 자동 종결/완료 처리 금지 |

STAFF도 기존 공유 대화 권한에 따라 답변을 수신한다. 계정의 현재 push 허용 설정을 반영한다. 문의 내용·사진·연락처·쿠폰 코드 등은 잠금화면 알림에 넣지 않는다. 공지에 프로모션 내용이 있을 수 있으므로 운영성 알림과 홍보성 알림의 채널 사용 조건을 운영 정책에서 확정하고 필요한 동의/템플릿 조건 없이 발송하지 않는다.

### 인앱 알림

초기에는 별도 알림함을 새로 만들지 않는다. 공지는 NoticeRead, 문의 새 답변은 공유 read cursor를 원장으로 삼고 summary에서 집계한다. FCM을 못 받아도 앱/웹을 열면 정확한 상태가 보인다. 기존 다른 제품의 알림 테이블을 같은 공지 읽음 원장으로 중복 사용하지 않는다.

### Slack

기존 `SLACK_OPS_PARTNER_CHANNEL_ID`와 백엔드 Slack 서비스의 인증 수단을 재사용한다. 채널 ID를 소스 fallback으로 고정하지 않고 환경 설정 누락 시 발송 설정 오류로 관측한다. 메시지에는 매장명/매장 ID·유형·미답변 구간 시작 시각·관리자 문의 딥링크만 넣는다. 원문 인용과 사진 링크는 기본 제외한다.

메시지 문자열에 포함되는 사용자 입력은 Slack mention/link 포맷으로 해석되지 않게 escaping한다. 관리자 링크는 `/dashboard/admin?tab=astro-notices&communication=inquiries&inquiry=<uuid>`다. 봇 `chat:write` 권한과 해당 채널 접근을 확인한다. [Slack chat.postMessage](https://docs.slack.dev/reference/methods/chat.postMessage/)

coalesce는 Redis만으로 보장하지 않는다. 같은 pending 구간의 최근 ACCEPTED/예약된 Slack delivery를 DB에서 확인해 최초 하나를 남기고 나머지는 SKIPPED(coalesced)로 기록한다. Redis는 부하 절감에만 쓴다. 외부 발송 timeout 후 결과를 모르는 경우에는 중복 가능성을 분리해서 다룬다.

### FCM

기존 `accounts.User.fcm_token`과 FCM HTTP v1 자격을 재사용한다. 수신자를 kakao_id로만 찾지 말고 User PK로 찾는다. Apple 가입 사용자도 활성 매장 구성원이면 대상이다. 전체 손님/guest 발송 함수나 대학가 전체 대상 selector를 호출하지 않는다.

현재 User에는 토큰 하나이므로 초기 지원은 계정당 현재 등록 기기 1개다. 여러 기기 동시 수신을 제품 요구로 추가하면 account-device별 token registry와 등록/로그아웃 해제 API를 별도 도입한다. 현재 구조로 모든 기기에 보낸다고 설명하지 않는다. 토큰 없는 웹 사용자도 인앱 배지는 정상이다. 수신 설정은 전용 CommunicationPreference의 두 boolean이며 미설정은 false다. 기존 앱 알림 설정에 이를 연결하고 허용한 사용자에게만 보낸다.

예시 payload:

```json
{
  "notification":{"title":"문의 답변이 도착했어요","body":"파트너 모드에서 내용을 확인해 주세요."},
  "data":{
    "event_id":"193abeb3-bd05-4f04-8381-d8a1716b164e",
    "type":"PARTNER_INQUIRY_REPLY",
    "restaurant_id":"123",
    "inquiry_id":"39f27abd-60b1-491f-8eac-9b8c6ebcc13a",
    "sequence":"4",
    "deep_link":"wouldulike://partner/inquiries/39f27abd-60b1-491f-8eac-9b8c6ebcc13a?restaurant_id=123"
  }
}
```

FCM data 값은 문자열이다. collapse/tag를 지원 플랫폼에 설정해 같은 문의의 연속 알림을 묶더라도 읽음 원장을 삭제하지 않는다. 수신 event_id 중복은 앱에서 제거하고 알림을 탭해도 자동 읽음 처리하지 않는다. 실제 메시지가 화면에 나타난 뒤 read를 보낸다.

발송 직전에 현재 구성원/활성 계정·현재 token·설정·공지 공개 상태를 재검사한다. 문의 답변을 이미 공유 읽음 위치까지 읽었거나 후속 OWNER 질문으로 해당 답변보다 새 상황이 된 경우 지연된 FCM은 SKIPPED로 처리할 수 있다. Outbox에는 지연 판단 근거인 seq를 보존한다.

FCM UNREGISTERED는 해당 실패 token이 여전히 User의 현재 token인 경우에만 비운다. 그 사이 새 token이 등록되었으면 새 값을 지우지 않는다. 429/일시 5xx는 공급자 Retry-After와 backoff를 적용한다. [FCM 오류 코드](https://firebase.google.com/docs/cloud-messaging/error-codes)

### 알림톡·SMS·이메일

현재 알림톡 모듈에는 온보딩/인증/계약 템플릿만 있다. 새 공지/문의 응답은 기존 템플릿을 재사용하지 않는다. 기본 출시는 인앱+Slack+FCM이다. 웹만 쓰는 점주에게 외부 답변 통지가 필수라면 `partner_inquiry_reply` 전용 승인 템플릿, 검증된 수신 전화번호 원장, 대상 동의/채널 조건, 비용 한도와 실패 정책을 확정한 뒤 ALIMTALK 채널을 켠다.

FCM 실패 시 SMS/알림톡을 자동 연쇄 발송하지 않는다. 웹용 연락처가 매장 전화번호뿐인 경우 실제 운영자 수신번호인지 먼저 확인해야 한다. 이메일은 확인된 사용자 이메일 원장과 템플릿이 없으므로 초기 채널로 가정하지 않는다. 이 채널들은 기본 프로토타입 완료 판정과 분리하되, 출시 통지 정책 결정은 필요하다. 알림톡을 추가한다면 현재 Next의 TypeScript 모듈을 Django에서 직접 import할 수 없으므로 같은 공급자 계약의 Python 발송 adapter를 구현하고 새 템플릿 환경 설정을 사용한다.

## Outbox 워커와 발송 보장

### 실행 방식

새 관리 명령 `deliver_partner_communication`을 별도 지속 워커로 실행한다. 처리 대상 event/delivery를 짧은 batch로 `select_for_update(skip_locked=True)` 선점하고 lease를 설정한 뒤 transaction을 닫고 외부 통신한다. 결과 저장 시 같은 lease_owner를 확인한다. row lock을 네트워크 호출 동안 유지하지 않는다. 잠금 지원과 실제 동작은 운영 PostgreSQL에서 검증한다. [Django select_for_update](https://docs.djangoproject.com/en/4.2/ref/models/querysets/#select-for-update)

idle poll 30초, 처리 중 poll 1~5초, event fanout batch 100명, 공급자 요청 timeout 5초·총 처리 예산 20초를 초기값으로 제안한다. 공급자 제한·부하 측정 후 조정한다. `on_commit` wake-up은 지연 단축 보조 수단일 뿐이며 DB 스캔으로 유실을 복구한다. Redis/Celery 추가 도입은 필수로 두지 않는다.

현재 기존 알림은 앱 요청에 따라 잠든 서버를 깨우는 비용 정책을 갖는다. 새 응답 알림의 적시성을 보장하려면 별도 워커 최소 실행 인스턴스/비용을 배포 구성에 반영해야 한다. 요청이 들어올 때만 발송하는 방식으로 두고 “60초 내 알림”을 보장하지 않는다. 워커 운영 방식과 지연 목표는 출시 전에 확정한다.

### 대상 전개

공지 event 생성 시 cutoff 시각과 당시 profile 최대 ID를 저장한다. 워커는 `verified_at<=cutoff`, 활성 OwnerProfile을 ID cursor로 배치 조회하여 user별 delivery를 UPSERT한다. 동일 사용자가 여러 매장이면 event×channel×user unique로 한 건만 만든다. 딥링크 매장은 해당 사용자의 당시 대상 매장 중 하나를 선택하되, 발송 시 그 매장 권한이 없어졌으면 현재 남아 있는 대상 매장으로 재해석하거나 SKIPPED한다.

현재 membership 테이블은 변경 이력 원장이 아니므로 cutoff 당시 모든 상태의 완전한 역사 snapshot을 보장하지 않는다. 이번 기본 정책은 “cutoff 이전에 만들어진 연결이며 발송 때 활성인 계정”이다. cutoff 이후 새 profile로 연결된 계정은 제외하지만, 이전 profile이 재활성화된 계정은 포함될 수 있다. 이를 금지하는 엄밀한 게시 시점 audience가 필요하면 membership 이력 또는 별도 target snapshot을 추가해야 한다. 공지 목록 가시성은 외부 수신 대상 여부와 독립이다.

문의 답변도 해당 매장의 cutoff 이전 생성된 연결 중 현재 활성인 계정을 같은 방식으로 전개한다. 전개 도중 새 profile로 추가된 계정에게 과거 답변 push를 보내지 않지만 접근 권한에 따른 대화 이력은 보인다. 수신자 없음은 성공적인 EXPANDED/zero deliveries이며 무한 재시도하지 않는다.

### 재시도·중복·최종 실패

발송 시도는 30초 → 2분 → 10분 → 30분 → 2시간의 지수 backoff+jitter를 초기값으로 하고 공급자 Retry-After가 더 길면 따른다. 24시간 지난 공지/답변 알림은 최신 상태를 확인하고 오래된 외부 알림은 SKIPPED한다. 인앱 원장은 유지한다. 설정 오류/영구 오류/한도 초과는 DEAD와 경보로 분리한다.

외부 공급자가 받아들인 직후 워커가 죽으면 DB에 결과를 기록하지 못할 수 있다. 따라서 보장은 “업무 데이터 정확히 한 번, 이벤트/수신자 생성 중복 방지, 외부 전송 최소 한 번 시도”다. 외부 알림의 정확히 한 번 도달을 약속하지 않는다. timeout은 UNKNOWN으로 기록하고 provider ID 조회/멱등키 지원이 있으면 확인한 뒤 재시도한다. 없으면 제한 재시도와 앱 event_id dedupe로 영향도를 줄인다. ACK 이전에 ACCEPTED로 미리 표시하여 조용히 누락시키지 않는다.

ACCEPTED는 전송 제공자의 접수다. FCM 데이터에서도 공급자 접수와 실제 기기 도달/열람은 별개이므로 제품 읽음은 read API에서만 결정한다. [FCM 전달 이해](https://firebase.google.com/docs/cloud-messaging/understand-delivery)

운영 재처리는 사유·실행자·원 delivery를 감사하고, 동일 delivery의 state/attempt를 갱신한다. 업무 메시지나 공지 최초 게시 이벤트를 새로 생성하지 않는다. lease가 만료된 PROCESSING/SENDING은 재획득하되 UNKNOWN 가능성을 남긴다.

## 딥링크

| 목적 | 웹 | 앱 신규 경로 |
|---|---|---|
| 점주 공지 | `/dashboard/owner/notices?rid=123&notice=<uuid>` | `wouldulike://partner/notices/<uuid>?restaurant_id=123` |
| 점주 문의 | `/dashboard/owner/notices?rid=123&tab=inquiries&inquiry=<uuid>` | `wouldulike://partner/inquiries/<uuid>?restaurant_id=123` |
| 관리자 문의 | `/dashboard/admin?tab=astro-notices&communication=inquiries&inquiry=<uuid>` | 웹으로만 |

로그아웃이면 목적 경로를 내부 allowlist에 한해 보관하고 로그인→현재 매장 권한 재검증→매장 선택→대상 화면 순으로 복원한다. 권한 없음/회수/삭제된 공지는 안전한 안내 후 목록으로 간다. URL 매장 ID만으로 현재 매장을 강제 전환하지 않는다. 앱 deep_link_service/router에 partner route가 현재 없으므로 파싱·로그인 대기·콜드/웜 시작을 모두 추가한다. 앱 지원 버전 전까지 해당 경로 FCM을 활성화하지 않는다.

## 안전한 테스트 발송

스테이징은 테스트 Slack 채널·테스트 계정 allowlist·별도 bucket을 사용한다. provider mock이 기본이며 실발송 검증은 테스트 수신자만 허용한다. 기존 `notifications/utils.py`의 dry_run 구현은 주석과 달리 실제 전송될 수 있으므로 그대로 사용하지 않는다. FCM HTTP v1은 `validate_only:true`를 제공하므로 새 adapter의 검증 모드는 이를 사용하고, 실제 호출되는 payload까지 테스트한다. [FCM send 공식 계약](https://firebase.google.com/docs/reference/fcm/rest/v1/projects.messages/send)
