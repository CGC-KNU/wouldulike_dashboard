# 구현 내역과 운영 절차

작성일: 2026-12-15 (Asia/Seoul). `README.md`와 01~07 문서는 최초 설계를 그대로 보존한다. 이 문서는 실제 구현 위치, 설계에서 구체화한 계약, 검증 결과와 배포 조건을 설명한다. 운영 환경에 대한 배포·마이그레이션·외부 발송은 실행하지 않았다.

## 저장소와 구현 위치

세 저장소 모두 `feat/partner-communication` 브랜치를 사용한다. 기존에 진행 중이던 Docker·로컬 개발 환경 변경은 이번 기능 커밋에서 제외한다. 폐기 대상 프로토타입과 캡처도 커밋에서 제외한다.

| 저장소 | 구현 |
|---|---|
| dashboard | `src/components/communication/`: 공지 목록·상세·작성·수정·미리보기, 통합 문의·대화·문의 작성·사진·알림 설정 |
| dashboard | `src/lib/communication/`: DTO, 조회·명령 클라이언트, 세션별 명령 영수증 복구, CSRF, BFF 경로·메서드 제한 |
| dashboard | `/api/partner-communication/{owner,admin}/…`, `/api/partner-communication/csrf`, 기존 `/api/app/owner/communication/…` 연결 |
| backend | `partner/communication_models.py`, `partner/migrations/0004_partner_communication.py`, `0005_communication_invariants.py` |
| backend | `partner/communication/{common,views,legacy,files,delivery,operations}.py`: 권한·트랜잭션·기존 대화·비공개 파일·발송 원장·운영 정리 |
| backend | `partner/chat.py`: 기존 채팅 writer의 사전 조건·멱등성·통합 문의 동기화·알림 원장 연동 |
| backend | `accounts/services/account_deletion.py`: 직접 SQL 탈퇴 시 신규 FK 정리·참조 비식별화 |
| frontend | `lib/partner/communication_api.dart`, `communication_page.dart`, `widgets/communication_entry.dart`: 네이티브 점주 화면·사진·알림 설정 |
| frontend | `deep_link_service.dart`, `deep_link_router.dart`: 로그인 복귀·매장 권한 재검증 후 공지/문의 이동 |

웹 진입은 점주 `/dashboard/owner/notices?rid=<매장ID>`, 관리자 `/dashboard/admin?tab=astro-notices`다. 점주 홈과 앱 파트너 홈에 실제 서버 요약을 표시한다. 목록은 서버 검색·필터·페이지 이동을 사용한다. 화면 안에 샘플 문의·가상 공지·브라우저 로컬 업무 원장을 두지 않는다.

## 확정한 업무 동작

- 공지는 임시 저장, 미리보기, 최초 게시, 게시 후 수정, 상단 고정이 가능하다. 최초 게시 시각을 유지하고 제목·본문·분류 수정에만 내용 리비전을 증가시킨다. 고정 변경만으로 읽음을 초기화하지 않는다.
- 공지 읽음은 사용자×매장×내용 리비전이다. 실제 표시한 리비전을 전달한다. 게시 수정과 읽음이 경합하면 최신 내용을 읽은 것으로 처리하지 않는다.
- 일반 문의, 공지 관련 문의, 기존 매장 채팅을 관리자 통합 목록에서 조회한다. 여섯 문의 유형, 검색, 미답변/답변 완료, 경로 필터와 페이지 이동을 지원한다.
- `REVIEWING`은 미답변이다. 운영팀 답변 저장 시에만 `ANSWERED`가 되고 점주의 후속 메시지는 다시 `RECEIVED`가 된다. 미답변 시작 시각은 같은 대기 구간의 후속 메시지로 초기화하지 않는다.
- 공지 문의는 공지 ID·당시 제목·내용 리비전을 보존한다. 공지가 철회되어도 문의 대화는 남는다.
- 문의 사진은 첫 메시지에 최대 3장, 장당 10MiB, JPG/PNG/WEBP다. 해시·크기·실제 디코딩을 검증하고 EXIF 등 메타데이터를 제거해 별도 최종 객체로 재인코딩한다. 24메가픽셀을 초과하는 이미지는 거부한다.
- 활성 OWNER/STAFF의 해당 매장 이력을 공유한다. 문의 읽음은 매장 측/운영팀 측 공유 위치이며 공지 개인 읽음과 다르다. 가상 AllAccess는 실제 매장 구성원을 대신해 이 기능에 쓰기 권한을 얻지 않는다.

## API와 통신 보완

API 전체 목록은 03 문서에 있다. 실제 Django prefix는 `/api/partner/communication/`, 관리자 prefix는 `/api/partner/admin/communication/`이다. 웹은 같은 출처 BFF와 쿠키, 앱은 기존 owner BFF와 Bearer 인증을 사용한다. 첨부 바이트만 서버가 발급한 비공개 저장소 POST로 직접 보낸다.

| 항목 | 실제 계약 |
|---|---|
| 정수와 시간 | 버전·메시지 순번·메시지 ID는 JSON 문자열, UUID는 문자열, 시각은 ISO 8601. 화면은 KST로 표시 |
| 쓰기 중복 방지 | 명령마다 `Idempotency-Key: <UUID>`. 같은 행위자의 같은 operation/key는 같은 요청일 때 기존 결과를 반환하고 다른 요청이면 409 |
| 동시 답변 | `expected_version`, `observed_sequence`가 모두 필요. 최신 대화를 확인하지 않은 답변은 409. 작성 중 폴링으로 기준 버전을 자동 변경하지 않음 |
| 공지 수정·게시 | `PATCH notices/<id>`에 `expected_version`과 `publish: true`를 함께 보내 기존 초안을 수정·게시하는 단일 트랜잭션 지원. 별도 `POST …/publish`도 유지 |
| 명령 결과 확인 | `GET commands/<UUID>?operation=…`. 현재 계정·매장 권한을 다시 확인하며 원문 대신 저장 결과 식별자만 반환 |
| 메시지 페이지 | `after_sequence` 증분 조회, `before_sequence` 과거 조회. 순번을 읽음 상한으로 사용 |
| 과거 내용 삭제 | 문의 DTO `history_revision` 증가. 웹/앱은 기존 메시지·사진 링크 캐시를 버리고 서버 대화를 다시 조회 |
| 페이지 커서 | 필터·계정·매장에 결합한 서명된 keyset 커서. 다른 범위에 재사용 불가 |
| 오류 | 400 입력, 401 로그인, 403 권한/CSRF, 404 범위 밖 리소스, 409 버전·키 충돌, 428 기존 관리자 writer 사전 조건 누락, 429 제한, 503 기능/저장소 미가용 |

웹 쓰기는 세션에 결합한 만료형 CSRF 토큰과 Origin 검사를 함께 사용한다. 클라이언트가 전달한 관리자 이름·매장 ID만 신뢰하지 않고 DB의 활성 관리자·`can_restaurants` 또는 활성 `OwnerProfile`을 검사한다. JSON은 64KiB로 제한하며 허용한 경로·메서드·조회 항목만 BFF가 전달한다. 응답은 `private, no-store`다.

웹의 미확인 명령은 `sessionStorage`에 세션 범위의 key·operation·시각만 보관한다. 본문·사진·인증 토큰은 보관하지 않는다. 재진입 시 서버 영수증을 조회하고 저장된 항목으로 이동할 수 있다. 미확인 명령을 자동 재제출하지 않는다. 작성 중인 내용은 화면 메모리에 유지되며 새로고침·앱 종료 후 복원하는 영구 초안 저장소는 아니다.

문의 상세는 전경에서 5초 간격으로 조회하고 목록은 기본 30초, 앱 홈 카드는 60초 간격으로 조회한다. 숨긴 웹 문서·백그라운드 앱에서는 조회를 멈추며 복귀 시 갱신한다. 웹 일반 조회에는 실패 backoff가 있다. 계정·매장 변경 후 늦게 도착한 응답으로 이전 매장 화면을 복원하지 않는다.

## 데이터베이스 변경

0004는 02 문서의 업무·원장 테이블 11개와 인덱스·상태 제약을 생성한다. 기존 `User.preferences` JSON을 덮어쓰지 않고 별도 `partner_communication_preference`에 두 종류의 opt-in을 저장한다. 기본값은 모두 false다.

0005는 제목/본문 길이, 공지 문의의 필수 스냅샷 제약과 다음 필드를 추가한다.

| 테이블 | 필드 | 용도 |
|---|---|---|
| `partner_inquiry` | `history_revision bigint` 기본 1 | 개인정보 삭제 후 기존 클라이언트 대화 캐시 무효화 |
| `partner_inquiry` | `retention_redacted_at timestamptz null` | 보관 기간 정리 완료 위치. 새 메시지 저장 시 null로 되돌려 다음 보관 구간 적용 |

모든 신규 원장은 `default` DB에 있다. 매장 번호는 외부 매장 DB와의 물리 FK를 추가하지 않는다. 기존 메시지는 복제하지 않으며 기존 방과 통합 문의를 1:1로 연결한다. 메시지·업무 변경·명령 결과·이벤트를 같은 DB 트랜잭션에 저장한다. 외부 저장소/FCM/Slack I/O는 업무 트랜잭션 밖에서 수행한다.

## 환경 설정

백엔드 전용 설정은 Django settings 값 또는 같은 이름의 환경 변수를 읽는다. bool은 `true`/`1`, 일수·초는 정수로 설정한다. 기존 배포 settings 파일을 일괄 교체하지 않는다.

| 설정 | 기본값 | 운영 용도 |
|---|---|---|
| `PARTNER_COMMUNICATION_ENABLED` | true | API 전체 차단. 사전 배포에서는 false로 명시 |
| `PARTNER_COMMUNICATION_WRITES_ENABLED` | true | 읽기는 유지하며 쓰기 차단 |
| `PARTNER_PRIVATE_BUCKET` | 빈 값 | 문의 전용 비공개 S3 bucket. 비어 있으면 사진 기능 사용 불가 |
| `PARTNER_UPLOAD_TTL_SECONDS` | 300 | 원본 업로드 자격 유효 기간 |
| `PARTNER_DOWNLOAD_TTL_SECONDS` | 60 | 현재 권한 확인 후 발급하는 최종 객체 GET URL 기간 |
| `PARTNER_COMMUNICATION_SLACK_ENABLED` | false | 운영팀 Slack 외부 발송 허용 |
| `SLACK_BOT_TOKEN` | 기존 비밀 설정 | Slack Bot 자격 증명. 소스·문서·요청 로그에 기록 금지 |
| `SLACK_OPS_PARTNER_CHANNEL_ID` | 빈 값 | 전용 운영 채널 |
| `PARTNER_COMMUNICATION_ORIGIN` | `https://app.wouldulike.kr` | Slack에서 사용하는 관리자 웹 주소 |
| `PARTNER_COMMUNICATION_PUSH_ENABLED` | false | 명시적 opt-in 사용자의 FCM 발송 허용 |
| `PARTNER_COMMUNICATION_PROMOTION_PUSH_ENABLED` | false | 별도 정책 확인이 필요한 프로모션 공지 푸시 |
| `PARTNER_COMMUNICATION_INQUIRY_RETENTION_DAYS` | 0 | 확정된 답변 완료 문의 보관 일수. 0이면 보관 정리 명령 실행 불가 |

웹은 기존 `NEXT_PUBLIC_API_URL`과 owner 모드·인증 설정을 사용한다. 앱은 기존 dashboard origin과 owner JWT 교환 경로를 사용한다. FCM은 기존 `notifications.utils._build_authorized_session`의 자격 증명을 재사용하되 신규 adapter로 전송한다.

S3는 공개 접근 차단, 저장 시 암호화, 최소 IAM, 승인된 dashboard origin의 POST/GET CORS를 구성해야 한다. 원본 `partner-communication/quarantine/`과 최종 `partner-communication/verified/`를 구분한다. 최종 객체를 임시 prefix lifecycle로 삭제하지 않는다. 현재 구현은 AWS S3 presigned POST를 기준으로 하며 앱도 AWS HTTPS 업로드 주소만 허용한다. 저장소 버전 관리·복제본·백업의 삭제 정책은 별도 확정이 필요하다.

## 알림과 워커

```text
python manage.py deliver_partner_communication --once --batch 100
python manage.py deliver_partner_communication --batch 100 --cleanup
```

첫 명령은 단회 점검, 두 번째는 지속 실행이다. API 프로세스와 별도로 재시작 정책이 있는 워커를 운영한다. 이미지 검증도 이 워커가 처리하므로 푸시를 사용하지 않더라도 사진 기능에는 워커가 필요하다. `--cleanup`은 비공개 bucket 설정 후 사용한다.

업무 저장과 외부 발송 성공은 별개다. 이벤트와 수신자 delivery를 분리하고, DB lease·조건부 결과 기록·제한된 재시도로 중단 후 재개한다. 시간 초과는 `UNKNOWN`, 제공자 접수는 `ACCEPTED`로 기록한다. 정확히 한 번의 외부 도달은 보장하지 않으며 앱 알림에는 안정된 event ID와 Android tag/APNs collapse ID를 전달한다.

최초 공지 게시와 운영팀 답변은 활성 구성원을 대상으로 전개한다. 발송 직전에도 탈퇴·매장 권한·opt-in·최신 FCM 토큰·이미 읽은 답변·철회 공지를 다시 검사한다. 같은 대기 구간의 운영팀 Slack은 10분 단위로 병합한다. 뒤늦게 처리할 때 이미 답변한 문의라면 발송하지 않는다. 오래된 이벤트는 24시간 후 보내지 않는다.

FCM은 현재 계정의 단일 `User.fcm_token`을 사용한다. 다중 기기 토큰 원장으로 전환하는 작업, 알림톡, 웹 Push는 포함하지 않는다. 외부 발송 OFF 상태에서도 인앱 조회·배지·대화는 작동한다. OFF 상태에서 처리한 delivery는 SKIPPED이므로 설정을 켰다고 과거 공지를 일괄 재발송하지 않는다.

## 기존 대화 전환

```text
python manage.py reconcile_partner_inquiries --dry-run
python manage.py reconcile_partner_inquiries
```

사람의 메시지가 있는 기존 방을 연결한다. 봇·시스템 안내만 있는 방은 미답변 문의로 만들지 않는다. 반복 실행할 수 있고 메시지 복제나 과거 알림 재발송은 하지 않는다. 전환 후에도 기존 점주 채팅 writer는 같은 방에 기록하며 통합 목록·읽음·미답변 상태를 갱신한다.

기존 관리자 답변 writer도 `expected_version`, `observed_sequence`를 요구한다. 이를 보내지 않는 이전 관리자 클라이언트는 428을 받는다. 모든 관리자 writer 호출자를 확인하고 웹/BFF와 함께 전환해야 한다. `client_id`의 재사용은 작성자·본문이 같을 때만 기존 메시지를 반환한다.

## 철회·개인정보 삭제·보관 정리·발송 재처리

모두 활성 슈퍼관리자 `--actor`와 영문 사유 코드 `--reason`을 요구한다. 기본값은 dry-run이고 실제 변경에만 `--apply`를 붙인다. 사용자 화면에 파괴적인 삭제 API를 추가하지 않았다.

```text
python manage.py maintain_partner_communication --withdraw-notice <UUID> --actor <관리자명> --reason publication_error
python manage.py maintain_partner_communication --redact-notice <UUID> --actor <관리자명> --reason privacy_request --apply
python manage.py maintain_partner_communication --redact-message msg:<ID> --actor <관리자명> --reason privacy_request --apply
python manage.py maintain_partner_communication --redact-message legacy:<ID> --actor <관리자명> --reason privacy_request --apply
python manage.py maintain_partner_communication --retry-delivery <UUID> --actor <관리자명> --reason provider_recovered --apply
python manage.py maintain_partner_communication --retention --batch 100 --actor <관리자명> --reason retention_policy_v1
```

공지 삭제는 현재 제목·본문뿐 아니라 수정 이력의 원문과 연결 문의의 공지 제목 스냅샷도 정리한다. 메시지 삭제는 본문·작성자 참조·미리보기·파일명·사진 열람을 정리하면서 메시지 순번과 미답변 업무 상태를 유지한다. 사진 객체의 실제 제거는 `--cleanup` 워커가 이어서 수행한다. 발급된 GET URL은 최대 TTL 동안 유효할 수 있다.

보관 정리는 확정한 `PARTNER_COMMUNICATION_INQUIRY_RETENTION_DAYS`가 있어야 실행할 수 있다. `last_activity_at` 기준 기간을 지난 **답변 완료** 문의만 고르고, 잠금 후 상태를 다시 확인한다. 본문·제목·작성자·사진을 비식별화하고 감사 기록을 남긴다. 미답변 문의는 자동 종결·삭제하지 않는다. 실제 정기 실행은 정책 승인 후 위 명령에 `--apply`를 붙여 스케줄러에 등록한다.

멱등성 명령 영수증은 요청 해시·최소 결과만 보존한다. 보관 기간이 지났다고 삭제하면 오래된 재시도가 새 쓰기로 처리될 수 있으므로 자동 만료시키지 않는다. 공지 원문/수정 이력, 감사 기록, 명령 해시, 발송 기록, 인프라 로그·백업은 각각 보관 기간·삭제 주체를 확정해야 하며 문의 기간 하나로 일괄 삭제하지 않는다. 정책이 미확정인 상태에서 운영 공개하지 않는다.

## 검증과 배포 순서

검증용 Python은 `conda run --no-capture-output -n wouldulike-python python …`으로 실행했다. venv와 이름에 밑줄이 들어간 환경은 사용하지 않았다.

| 검증 | 방법 |
|---|---|
| 백엔드 일반 회귀 | `python manage.py test partner --settings=wouldulike_backend.ci_settings --noinput` |
| PostgreSQL 행 잠금·스키마 | `partner.tests_communication`, `tests_communication_concurrency`, `tests_communication_migrations`, `tests_chat`; 로컬 전용 `communication_test_settings`, `PARTNER_TEST_DB_PORT` |
| 실제 웹 통합 | `PARTNER_BROWSER_TEST=1` + `partner.tests_communication_browser`; 실제 React·BFF·JWT·Django·격리 PostgreSQL과 로컬 Chrome |
| 웹 | `npm test`, `tsc --noEmit --incremental false` |
| 앱 | 신규 통신/위젯 테스트 및 기존 partner mode/transport/lab guard 테스트, 관련 파일 `flutter analyze --no-pub` |

최종 확인 결과: 백엔드 전체 partner 118건(환경별 5건 제외) 통과, PostgreSQL API·기존 채팅·동시성·마이그레이션 48건 통과, 실제 웹 브라우저 통합 1건 통과, 웹 단위 테스트 545건·타입 검사 통과. 앱 통신/기존 파트너 회귀 16건(2건 제외)과 이후 보강한 위젯 테스트 3건이 통과했고 관련 7개 파일 정적 분석에서 지적이 없었다. 위젯 3건은 공지 읽음, 후속 문의·권한 회수, 개인정보 삭제 후 화면 갱신을 검증한다.

로컬 PostgreSQL 테스트는 운영 주소를 읽지 않는 `127.0.0.1` 전용 설정이다. 마이그레이션 테스트는 테스트 DB 안에 별도 스키마를 생성해 0004→0005 적용·제약 생성·0005→0004 역적용을 확인한다. 기존 전체 migration 이력의 운영 정합성을 대신 검증하는 것은 아니다.

웹 통합 검사는 관리자 초안→게시→점주 공지 읽음→공지 문의→관리자 확인 중(미답변 유지)→답변→점주 후속 질문→새로고침 후 이력 유지, CSRF 거부, 알림 설정, 360/390/1440px 화면을 확인한다. 테스트용 캡처는 무시된 `node_modules/.cache`에만 저장한다. 실사용 데이터·실제 Slack/FCM/S3 자격으로 발송·업로드하지 않았다.

로컬 Flutter SDK는 3.35.7/Dart 3.9.2다. 저장소 lockfile의 기존 SDK/패키지 버전을 낮추지 않고, 이미 사용하던 crypto 3.0.7을 직접 의존성으로 명시했다. 로컬 테스트는 설치된 SDK에 맞춘 오프라인 의존성 해석 후 `--no-pub`으로 수행했다. 릴리스 빌드는 프로젝트 기준 SDK에서도 별도 검증해야 한다.

배포 순서:

1. 스테이징의 기존 migration 이력·DB router·백업/복구를 확인하고 API를 명시적으로 OFF로 둔다. `migrate --plan`으로 0004/0005와 선행 의존성을 검토한 뒤 적용한다. `--fake`로 제약을 건너뛰지 않는다.
2. private bucket·IAM·암호화·CORS를 구성하고 워커를 올린다. 테스트 수신자 환경에서 사진 원본/최종 key 분리, 검증·삭제 재시도, 외부 제공자 연결을 확인한다.
3. 기존 채팅 backfill을 dry-run 후 실행하고 캐시·행 수·미답변 상태를 점검한다. 관리자 writer 전환을 완료한다.
4. 웹과 지원 앱을 배포하고 기존 계정·여러 매장·STAFF·권한 회수·탈퇴·콜드/웜 딥링크를 스테이징에서 확인한다.
5. 보관/백업·구성원 이력 공유·SLA·당직·알림 동의 정책을 확정한다. 지원 앱 배포 전에는 FCM을 켜지 않는다. 프로모션 푸시는 별도 확인 후 활성화한다.
6. API를 열고 outbox/검증 대기 최장 시간, delivery UNKNOWN/DEAD, 저장소 정리 실패, 미답변 수/최장 대기 시간을 감시한다. 임계값과 경보 수신자는 배포 환경에서 지정한다.

문제가 생기면 먼저 쓰기와 외부 발송 플래그를 끄고 원장을 보존한다. 앱/웹 되돌리기는 신규 테이블을 삭제하지 않고 수행한다. 역마이그레이션은 신규 업무 데이터 삭제를 수반하므로 운영 롤백의 기본 수단으로 사용하지 않는다. PostgreSQL 테스트에서의 역적용 성공을 운영 데이터 삭제 승인으로 해석하지 않는다.
