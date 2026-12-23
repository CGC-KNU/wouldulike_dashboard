# 07. 개발·배포·검증·운영

[설계 목차](README.md)

## 구현 작업 분해

아래는 계획 작업이며 이 문서 작성으로 구현이 완료된 것은 아니다. 모델명·경로는 앞 문서의 계약을 따른다.

| 순서 | 영역 | 작업 산출물 | 선행 조건 |
|---|---|---|---|
| 1 | 공통 정책 | 분류/길이/읽음/권한/상태 enum, 타입, API schema | 01 검토 |
| 2 | DB | Notice/Revision/Read, Inquiry/Message, Attachment, Command/Event/Delivery/Audit/Preference migration | DB 라우터·기존 migration 확인 |
| 3 | 인증·BFF | 활성 관리자·OwnerProfile 권한, store context, cookie CSRF, 헤더/query 전달 | 기존 인증 테스트 유지 |
| 4 | 공지 서비스 | 생성·임시저장·바로 게시·publish·수정·읽음·검색·summary | 2,3 |
| 5 | 문의 서비스 | 최초 접수·추가 메시지·미답변·review·read·pagination·receipt | 2,3 |
| 6 | 기존 채팅 | adapter, 공통 writer/read 서비스, backfill/reconcile, 중복 Slack 제거 | 5, 호출자 인벤토리 |
| 7 | 이미지 | 비공개 저장소, presigned POST, 검증 워커, 상태·귀속·삭제·정리 | 저장소/IAM/CORS 구성 |
| 8 | 알림 | Outbox fanout/lease/retry, Slack/FCM adapters, 수신 설정, 상태 경보 | 4~6, 외부 자격·테스트 대상 |
| 9 | 웹 점주 | 홈·공지·문의·사진·반복 대화·URL 복귀를 서버와 연결 | 4~8 |
| 10 | 웹 관리자 | 공지 편집/게시, 전체 문의/미답변, 답변·충돌·legacy | 4~8 |
| 11 | Flutter | typed API/query/헤더·화면·첨부·앱 딥링크·수신 설정 | 4~8, 최소 지원 앱 버전 |
| 12 | 운영 | 회수/비식별화/재처리 명령, 탈퇴 변경, 보관·백업·대시보드 | 정책 확정 |
| 13 | 통합 검증 | PostgreSQL 동시성·다매장·실패 주입·E2E·접근성·성능 | 9~12 |
| 14 | 배포 | additive migration→기존 writer 호환→backfill→내부→일부→전체 | 아래 gate |

기능 단위 개발 완료와 외부 발송 활성화는 구분한다. 알림 비활성 상태에서도 서버 조회·저장·읽음·미답변은 완전하게 동작해야 한다. 실제 운영 공개 시에는 선택한 외부 알림 정책까지 검증한다.

## 마이그레이션 계획

### 1단계: 스키마 추가

현재 partner migration은 `0003_partner_application.py`까지 확인했다. 구현 시 최신 브랜치를 다시 확인하고 다음 번호를 생성한다. 새 테이블은 default에만 생성하며 통합/분리 모드 모두 migration plan과 실제 스키마를 검증한다. 앱 라우팅이 새 모델을 다른 alias로 보내지 않는지 테스트한다.

DB 변경은 Django migration을 유일한 배포 원장으로 한다. 기존 `migration_fix*`의 수동 스키마 복구 경로와 충돌하지 않도록 실제 migration 이력/테이블 상태를 사전 비교한다. 새 기능을 위해 계정·매장 DB 통합을 강제하지 않는다.

기존 대형 테이블에는 즉시 NOT NULL 대량 backfill을 결합하지 않는다. 새 표 생성, 필요한 인덱스, FK/제약 검증, 데이터 채우기 작업을 나눈다. 운영 인덱스 추가는 규모·지원 버전에 따라 concurrent 방식과 atomic migration 제한을 검토한다.

### 2단계: 기존 경로의 공통 서비스 전환

구버전 앱 OWNER 쓰기/읽음과 관리자 도구의 호출자를 조사한다. 새 서비스가 legacy 메시지·기존 room·새 inquiry 캐시를 같은 transaction에 갱신하도록 전환한다. 관리자 writer의 사전 조건 지원을 먼저 배포한다. 프로세스가 혼재하는 rolling deploy 중 구 코드가 room만 갱신할 수 있으므로 전환 기간에는 새 전체 UI를 공개하지 않고 reconcile을 실행한다.

### 3단계: legacy backfill

사람 메시지가 있는 방만 대상으로, room 단위 lock+UNIQUE 연결+checkpoint를 사용한다. batch 크기 100으로 시작하고 DB 부하에 따라 조정한다. 이미 변환된 room은 캐시 비교 후 건너뛴다. 도중 새 메시지가 생기면 공통 서비스의 lock 순서로 직렬화한다. 알림은 발생시키지 않는다.

원문 수·문의별 메시지 수·마지막 사람 방향·pending_since·legacy room 상태·공유 read 위치를 대조한다. 총 방 수만 비교해서 완료를 판정하지 않는다. 시스템 안내만 있는 방을 미답변 문의로 만들지 않는다.

### 4단계: 시안 데이터 정리

`wouldulike.partner-notices.prototype.v1`, `wouldulike.partner-inquiries.prototype.v1:*`는 운영 이력이 아니다. localStorage 내용을 자동 업로드하지 않는다. 샘플 공지·샘플 문의·샘플 답변·체험 작성자를 production seed에 넣지 않는다. 새 hook이 해당 key를 읽지 않게 한 뒤 클라이언트에서 알려진 prototype key만 선택 정리할 수 있다. 다른 localStorage 전체를 삭제하지 않는다.

기존 시안 화면 캡처·HTML·가이드는 검토 자료로 남겨도 된다. 운영 안내에서는 “실제 전송 안 됨” 같은 시안 문구를 제거하고 실제 저장 범위·초안 수명·알림 조건에 맞춰 문구를 갱신한다.

## 배포 구성과 설정

아래 변수명은 제안이며 기존 환경 설정 체계에 맞춰 확정한다. 비밀 값은 문서/소스에 넣지 않는다.

| 설정 | 역할 | 초기 운영 원칙 |
|---|---|---|
| PARTNER_COMMUNICATION_ENABLED | 전체 기능 | 관리자 내부 검증 후 점진 활성화 |
| PARTNER_COMMUNICATION_WRITES_ENABLED | 쓰기 킬 스위치 | 장애 시 읽기 유지·신규 쓰기 일시 중지 |
| PARTNER_COMMUNICATION_PUSH_ENABLED | 새 FCM 외부 발송 | 앱 딥링크·수신 정책 검증 전 OFF |
| PARTNER_COMMUNICATION_SLACK_ENABLED | 새 Slack 발송 | 테스트 채널 검증 후 ON |
| SLACK_OPS_PARTNER_CHANNEL_ID | 운영 문의 채널 | 미설정 감지·하드코딩 fallback 금지 |
| PARTNER_COMMUNICATION_ORIGIN | 웹 딥링크 origin | 승인된 HTTPS canonical origin |
| PARTNER_PRIVATE_BUCKET / PREFIX | 사진 비공개 저장소 | 공개 홍보물 경로와 분리 |
| PARTNER_UPLOAD_TTL_SECONDS | 업로드 서명 만료 | 제안 300초 |
| PARTNER_DOWNLOAD_TTL_SECONDS | 열람 서명 만료 | 제안 60초 |
| PARTNER_UNATTACHED_TTL_HOURS | 임시 파일 수명 | 제안 24시간 |
| PARTNER_*_RETENTION_DAYS | 원문·파일·이력·발송 보관 | 운영 정책 확정 후 필수 설정 |
| PARTNER_WORKER_* | batch/lease/backoff/예산 | 부하·공급자 제한에 맞춰 조정 |
| APP_OWNER_MODE_ENABLED | 기존 앱 BFF 플래그 | 새 기능 플래그와 함께 검사 |

기존 FCM_SERVICE_ACCOUNT_JSON/FILE, FCM_PROJECT_ID, Slack 자격, 저장소 자격은 설정 유무·실제 최소 권한을 점검하되 로그에 출력하지 않는다. worker는 별도 실행·health check·lease 만료 복구를 제공한다. provider가 꺼져 있으면 성공으로 위장하지 말고 delivery SKIPPED(configuration_disabled)로 기록한다.

## 권장 배포 순서

1. 백업/복구 리허설과 migration plan 확인. 스키마 추가만 배포하고 기능 플래그는 OFF.
2. 현재 권한 서비스·기존 chat writer/read 공통화·관리자 writer 업그레이드·탈퇴 정리를 배포한다.
3. backfill 및 정합성 비교를 완료한다. 혼재 버전 쓰기가 더 이상 없는지 확인한다.
4. API·첨부·워커를 테스트 환경에서 검증한다. 외부 발송은 mock/테스트 대상만 허용한다.
5. 웹 관리자의 내부 계정부터 활성화하고 신규 기능과 legacy 대화를 함께 확인한다.
6. 점주 내부 테스트 매장 → 제한된 실제 매장 순으로 공개한다. 오류/누락/미답변·배지 비교를 관측한다.
7. Flutter 지원 버전 배포와 딥링크 최소 버전 확인 후 새 FCM을 켠다. 그전에는 인앱 배지로 제공 범위를 명확히 한다.
8. 전체 공개 후 backlog/지연/권한 회수/파일 정리를 감시한다. 구버전 관리자 쓰기 경로의 428 발생을 추적한다.

## 롤백

첫 대응은 새 쓰기/발송 feature flag를 끄고 읽기 가능한 버전을 유지하는 것이다. 이미 저장된 문의·답변·공지·첨부·명령키를 삭제하거나 DRAFT로 돌리지 않는다. 발송 워커를 멈춰도 Outbox는 보존한다. 재개 시 오래된 알림 suppression과 현재 권한을 확인한다.

스키마를 삭제하는 reverse migration은 일반 롤백 수단으로 사용하지 않는다. 새 Inquiry 데이터를 이해하지 못하는 구 코드로 되돌리면 안 된다. legacy 공통 writer와 권한/멱등성 보호를 유지하는 호환 버전으로 되돌린다. 첨부 삭제 작업은 검증될 때까지 중지할 수 있어야 한다. 잘못 발송된 알림 자체는 DB 롤백으로 되돌릴 수 없으며 오게시 회수·사용자 안내 절차를 사용한다.

## 검증 매트릭스

### 도메인·API

| 범주 | 필수 시나리오 |
|---|---|
| 공지 | 초안 비공개, 바로 게시/초안 게시, 수정 시 최초 게시일 유지, pin만 변경 시 unread 유지, 내용 변경 시 unread 재생성 |
| 공지 탐색 | 3개 분류, 제목·본문 검색, 중요 우선, 동일 시간 타이브레이커, 안 읽음 필터, 다음 공지·회수 링크 |
| 접수 | 유형 6개 전부, GENERAL/NOTICE/LEGACY 구분, title80/body2000 경계, 공백·개행·NFC·이모지 |
| 관련 공지 | 클라이언트 제목 위조 차단, snapshot 유지, 접수 직전 회수 경쟁, 회수 후 기존 이력 유지 |
| 상태 | received/reviewing/answered, 열람해도 미답변 유지, TEAM 후 OWNER 재질문, SYSTEM/BOT 무영향 |
| 집계 | 한 페이지 넘는 데이터, 200건 넘는 legacy 포함, 필터와 전체 summary 차이, 중복 JOIN 없는 count |
| 읽음 | 계정×매장 공지 분리, 매장 공유 문의 읽음, 늦은 기기 위치 역행 금지, 렌더 후 새 답변 unread 유지 |
| 권한 | OWNER/STAFF, 연결 없음, 권한 회수, 다매장 IDOR, 관리자 비활성/권한 변경, 앱 토큰의 관리자 접근 |
| 명령 | 같은 키 같은 body 재생, 같은 키 다른 body409, 서로 다른 actor scope, 응답 유실 후 receipt 조회 |
| 기존 채팅 | 같은 방 유일 adapter, 원문/ID 보존, 양쪽 read 동기화, 기존 client_id 충돌, 새 Slack 중복 없음 |
| 탈퇴 | SQL 직접 User 삭제 성공, 새 FK 정리, 기존 sender 정리, 사진/본문/이력 개인정보 삭제 정책 반영 |

### 동시성·장애 주입

PostgreSQL transaction 테스트에서 실제 동시 연결을 사용한다. Django 일반 TestCase의 자동 transaction이나 SQLite만으로 select_for_update 동작을 보장하지 않는다. [QuerySet 잠금 문서](https://docs.djangoproject.com/en/4.2/ref/models/querysets/#select-for-update)

- 관리자 2명 동시 답변, OWNER 메시지와 TEAM 답변 경쟁, review와 답변 경쟁, 읽음과 메시지 경쟁.
- 최초 문의 동일 key 병렬 전송: inquiry/message/event 각각 1건.
- 공지 publish 병렬 호출: 최초 게시일/게시 event 각각 1개.
- 첨부를 서로 다른 문의에 동시 귀속: 한 건만 성공, 다른 접수 전체 rollback.
- DB commit 직후 BFF 응답 끊기: 동일 키/receipt로 성공 복구.
- Outbox 선점 직후 워커 kill, 공급자 접수 직후 kill, lease 만료, duplicate worker.
- 원본 업로드 재사용/덮어쓰기, 검사 도중 파일 변경, 최종 객체 쓰기 후 DB 실패, VERIFYING 워커 중단.
- Redis 장애, 매장 외부 DB 장애, FCM/Slack429·5xx·timeout·토큰 교체·권한 회수.
- backfill 중 legacy 새 메시지, 배포 중 구버전 writer 혼재, 중간 중단 후 재실행.

### 사진·보안

실제 JPG/PNG/WEBP, 0/정확히10MiB/초과, 3/4장, MIME 위조·SVG·손상·압축 폭탄, SHA 불일치, 다른 사용자·매장 파일, 임시/귀속/만료/삭제 파일을 검사한다. public access, 추측 key, 서명 만료, 비로그인 download 발급, CDN 캐시·로그 유출도 확인한다.

cookie CSRF 헤더 없음/잘못됨/외부 Origin·Referer, native Bearer 경로의 cookie 인증 거부, HTML/스크립트 본문, Slack mention 삽입, cursor 위조/다른 매장 재사용, 과도한 body/limit/q를 테스트한다. 무단 객체는 API·첨부 모두 동일한 비노출 정책을 적용한다.

### 브라우저·Flutter E2E

점주 공지 확인→읽음 배지 감소→공지 문의+사진 접수→관리자 전체 목록→review(미답변 유지)→TEAM 답변→점주 새 답변→OWNER 추가 질문→관리자 재미답변 흐름을 PC와 모바일에서 검증한다. 일반 문의도 독립적으로 반복한다.

동일 ID가 존재하는 서로 다른 매장, 로그인 계정 변경, 요청 도중 매장 변경, 이전 응답 지연 도착, 필터 후 신규 접수, 목록/상세 뒤로가기, 초안 보존, 새로고침 receipt, offline 재시도, 과거 메시지 페이지와 신규 증분 동시 수신을 검증한다.

앱은 로그인 전/후 push 탭, 종료/백그라운드/foreground, 다른 매장 선택 중 탭, 접근 회수, 공지 회수, 구버전 지원을 테스트한다. 실제 provider 발송 검증은 테스트 수신자로만 하며 FCM validate_only와 실제 delivery를 구분한다.

기존 `scripts/check-partner-communication.cjs`, `check-admin-communication.cjs`는 시안 회귀 근거다. 운영 완료 검증은 localStorage harness 통과로 대체하지 않고 실제 BFF·Django·PostgreSQL·비공개 저장소 경계를 포함한다.

## 성능·용량 기준

예시 데이터셋: 공지 1,000개, 문의 100,000개, 메시지 1,000,000개, 매장 구성원 10,000명. 이는 현재 실측 규모가 아니라 부하 검증 목표의 초기 제안이다. 실제 예상 규모가 작거나 크면 조정하고 측정 환경을 남긴다.

초기 목표는 목록/summary API p95 500ms, 메시지 저장 p95 1초(알림 발송 제외), 열린 상세 갱신 5~10초, 외부 알림 대기 p95 60초다. 이미지 검증 시간은 별도 지표로 수집한다. DB·네트워크·콜드 스타트·워커 가용성에 따른 결과를 기록하고 검증되지 않은 SLO를 사용자에게 약속하지 않는다.

목록의 N+1, 외부 DB 매장명 반복 조회, 메시지 전체 반환, 필터 없는 전수 count, 불필요한 polling 중첩을 확인한다. SQL 실행계획·읽은 행 수·p95를 기준으로 인덱스를 조정한다. pg_trgm 도입은 확장 권한·한국어 검색 결과·write 부하를 검증한 뒤 선택한다.

## 운영 지표·경보·런북

| 지표 | 의미·조치 |
|---|---|
| pending_count / oldest_pending_age | 응대 누락 감시. 운영 임계값을 초과하면 관리자/운영팀에 경보 |
| first_reply_latency / pending_cycle_latency | 첫 답변과 재문의 구간 응대 시간 구분 |
| command_replay / idempotency_conflict / version_conflict | 네트워크 재시도·클라이언트 키 오용·동시 응대 파악 |
| outbox_oldest_pending_age / fanout_backlog | 워커 중단·대상 전개 지연 확인 |
| delivery accepted/skipped/retry/dead/unknown | 공급자 접수·불명·실패를 구분; 읽음 지표와 혼용 금지 |
| lease_expiration / worker_heartbeat | 처리 중 사망과 워커 가용성 확인 |
| attachment_verifying_age / orphan_bytes | 검증 중단·임시 파일 비용/누락 정리 |
| inquiry_cache_mismatch | last human/status/legacy read 캐시 불일치 탐지 |
| authorization_denied / csrf_failed | 권한 우회·잘못된 클라이언트 배포 파악 |
| account_deletion_failure | 새 FK·비식별화 오류 확인 |

로그는 request_id→command→entity→event→delivery로 연결한다. 경보에 본문/사진/토큰을 포함하지 않는다. 장기 미답변은 자동 ANSWERED로 바꾸지 않는다. 외부 발송 실패 시 업무 원장의 저장 여부를 먼저 확인하고 delivery만 재처리한다. 파일 장애 시 파일 ID·state·최종 객체 존재를 대조하며 전체 bucket을 비우지 않는다.

## 출시 전 확정·검증 항목

| 항목 | 이번 설계 기본안 | 미확정 시 처리 |
|---|---|---|
| 전체 범위 | 최신 React+HTML 사진 요구 포함 | 기능 추적표와 실제 화면 차이 검토 |
| STAFF·공유 이력 | 활성 구성원 모두 문의/답변 열람·작성 | 구성원 추가/매장 양도 안내 확정 |
| 공지 읽음 | 사용자×매장, 내용 수정 시 다시 unread | 통계/운영 문구 일치 확인 |
| 신규 AI 접근 | 새 문의·사진은 자동 허용하지 않음 | 필요 시 별도 목적/고지·권한 결정 |
| 외부 알림 | 인앱+운영팀 Slack, 점주 FCM opt-in | 지원 앱·동의·채널 확인 전 외부 발송 OFF |
| 웹 전용 점주 통지 | 인앱 기본, 알림톡 선택 확장 | 웹 외부 통지가 필수면 템플릿·수신 원장 먼저 개발 |
| 알림 워커 | 별도 지속 실행 | 비용/최소 인스턴스·지연 목표 확정 전 적시 알림 약속 금지 |
| 보관/삭제 | 원문·사진·수정 이력·명령·발송·백업 정책 분리 | 보관 설정/정리 작업/탈퇴 검증 전 운영 공개 차단 |
| 운영자 응대 시간 | 미답변 보존, 자동 종결 없음 | SLA/당직/장기 대기 담당 절차 확정 |
| 기존 관리자 writer | 사전 조건 지원 후 전환, 미지원428 | 호출자 조사/업그레이드 전 전환 차단 |
| PostgreSQL·확장 | 정확한 버전 미확인, 기본 B-tree | 실제 환경 migration/잠금 검증 필수 |
| 의존성 지원 | 저장소 Django4.2.6 기준 검토 | 지원되는 Django 계열로의 보안 업데이트 계획과 호환성 검증 필요 |

확인한 Django 4.2 공식 문서는 해당 버전이 지원 종료 상태임을 안내한다. 기능 개발과 별도 작업으로 관리하더라도 신규 운영 공개 전 의존성 보안 검토와 지원 버전 업그레이드 계획을 확정해야 한다. 구체 목표 버전은 현 배포 환경과 다른 앱의 호환성 확인 후 선택한다. [Django 4.2 문서의 지원 상태 안내](https://docs.djangoproject.com/en/4.2/ref/models/querysets/)

## 최종 수용 기준

1. 공지 작성·임시저장·게시·수정·미리보기, 점주의 홈/검색/분류/안 읽음/상세/다음 공지가 실제 서버 데이터로 동작한다.
2. 유형 6개·일반/공지·사진 3장·기존 채팅을 포함해 권한 있는 모든 문의를 서버 전체 범위에서 조회하며 페이지 제한으로 누락되지 않는다.
3. 관리자 review는 미답변을 유지하고 실제 답변 저장만 완료 처리한다. 점주의 후속 메시지는 다시 미답변이다.
4. 서로 다른 기기/계정/매장/관리자에서 읽음·대화·상태가 정해진 범위와 시간 안에 일치한다.
5. 동시 답변·중복 제출·응답 유실·워커 중단에도 메시지/첨부 귀속/이벤트가 중복 또는 부분 저장되지 않는다.
6. 비공개 파일·인증/CSRF·권한 회수·탈퇴·보관 정책이 실제 경계 테스트를 통과한다.
7. 선택한 외부 채널은 올바른 수신자만 통지하고 상태·중복 가능성·실패 재처리가 관측된다. 봇·손님·guest로 문의 데이터가 확산되지 않는다.
8. 운영에 샘플/localStorage 원장이 없고, 배포·롤백·복구·장기 미답변 대응 절차를 실행할 수 있다.
