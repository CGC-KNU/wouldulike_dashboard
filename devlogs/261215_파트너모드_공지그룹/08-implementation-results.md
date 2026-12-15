# 08. 구현·검증 기록

2026-12-15 (Asia/Seoul). 세 저장소 모두 `main`에서 만든 `feat/partner-notice-groups`에서 개발했다. 원격 push·배포·운영 DB migration·실제 푸시/Slack 발송은 하지 않았다. `work.md`는 초안이며 01~07 명세와 이번 대화의 추가 결정을 구현 기준으로 삼았다.

## 추가 확정 P01~P07

사용자가 이번 개발 대화에서 아래 권장안을 승인했다. 이전 문서의 ‘세부 미정’ 표기는 이 결정으로 해소한다.

| ID | 구현 정책 |
|---|---|
| P01 | 사용자·매장별 첫 공개 추가 사건부터 5분 고정 집계. 마지막 변경으로 마감을 연장하지 않는다. `PARTNER_COMMUNICATION_AUDIENCE_WINDOW_SECONDS=300`으로 조정하며 허용 범위는 1~3600초다. 늦은 worker도 원본 사건 시각을 사용한다. |
| P02 | 최초 게시는 즉시 상세 알림. 공개 추가 묶음은 `wouldulike://partner/notices?restaurant_id={id}` 목록 링크. 최초 게시를 공개 추가 사건으로 중복 생성하지 않는다. |
| P03 | 기존 그룹과 직접 매장 선택을 함께 허용한다. 저장 트랜잭션에서 `직접 선택 YYYY-MM-DD` 일반 그룹을 생성한다. 실패 시 함께 rollback하고 성공 후 그룹 ID로 재사용한다. |
| P04 | 구성원 0명인 그룹 생성 허용. 최초 게시에는 등록 매장 1곳 이상 필요하다. |
| P05 | 이름 최대 100자, 양끝 공백 제거·NFC·casefold 중복 판정. 한국 날짜, 자동 이름 충돌 시 `-2`부터 접미사, 삭제 이름 재사용, 일반 그룹 이름 ‘전체’ 허용. 시스템 전체 공개 기능은 없다. |
| P06 | 신규 매장 자동 편입 없음. `restaurants_affiliate` 전체 등록 매장을 사용하며 제휴·앱 숨김·계정 여부로 제한하지 않는다. 삭제 매장은 공개·실제 대상 수에서 제외하고 worker `--cleanup`에서 고아 소속과 후보를 정리한다. 원장 장애는 503으로 반환한다. |
| P07 | 새 계정 연결만으로 소급 발송하지 않는다. 사건 시점 프로필 상한·연결 시각과 현재 활성 연결을 검사한다. 기존 수신 동의와 프로모션 푸시 제한을 유지한다. |

## 저장소별 구현

| 작업 | 실제 변경 |
|---|---|
| BE-1 | backend `partner/communication_models.py`, `partner/migrations/0006_notice_audience_groups.py`: 그룹·소속·공지 연결·revision 잠금 행·알림 후보/묶음/기여, 매장별 delivery 식별자. 공지 backfill 없음. |
| BE-2/3 | `partner/communication/audience.py`, `groups.py`, `views.py`: 공통 합집합, 등록 매장 검증, 버전·대상 revision·멱등 명령, 직접 선택, 삭제 미리보기·전체 참조 대체·rollback. 그룹 이름 변경은 공지 내용 이력에 넣지 않는다. |
| BE-4 | `views.py`, `operations.py`: 목록·검색·홈·건수·다음·상세·읽음·새 문의 권한 통일. 기존 문의와 제목 스냅샷 보존. 명시적 회수도 대상 잠금 순서를 사용한다. |
| PUSH-1/2 | `digest.py`, `delivery.py`, `deliver_partner_communication.py`: 실제 공개 증분 후보, 사용자·매장별 고정 집계, 읽음 제외, 발송 직전 재검증, 일부 후보 유지, source 재확장 중복 방지. 최초 게시도 원본 수신 매장 후보를 보존하여 대상 제거 후 오래된 작업이 부활하지 않게 한다. |
| WEB-1/2/3 | dashboard `AudiencePicker.tsx`, `NoticeGroups.tsx`, `Notices.tsx`, `Inquiries.tsx`, `src/lib/communication/`: 그룹 관리·삭제별 대체·직접 선택·중복 제거 대상 수·무소속 목록·BFF 허용 목록·그룹 receipt 복구·권한 오류 후 이전 공지 데이터 제거. |
| APP-1/2 | frontend `communication_page.dart`, `widgets/communication_entry.dart`, `services/deep_link_service.dart`: 공지 목록 딥링크, 권한 거절 후 본문·홈 캐시 정리, 기존 문의 제목·열람 불가 안내·원문 링크 상태. 기존 router의 로그인 대기·매장 권한 검사와 push의 `deep_link` 처리를 재사용한다. |
| OPS-1 | 운영 배포는 수행하지 않았다. 아래 전환 순서와 각 저장소 운영/검증 문서를 추가했다. 계정 삭제 시 새 논리 사용자 ID 운영 데이터도 정리한다. |

매장용 응답·푸시에 그룹 ID·이름·구성은 포함하지 않는다. 대상 연결/구성만 수정하면 `content_revision`과 읽음을 유지한다. 공개 범위 이력·기존 공지 이관은 추가하지 않았다.

## 검증 결과

Windows, 기존 Python conda 환경(Django 4.2.6), Node 22, 설치된 Flutter SDK를 사용했다. PostgreSQL 16은 기존 로컬 Docker 이미지로 만든 임시 DB(`127.0.0.1:15436`)다. 테스트 DB 이름은 `test_` 접두사를 사용하며 운영 DB와 분리했다. provider는 mock으로 대체했다.

| 검사 | 결과 |
|---|---|
| backend `manage.py test partner --settings=wouldulike_backend.ci_settings --noinput` | 147개 실행, 성공, PostgreSQL/분리 DB/브라우저 opt-in 검사 9개 skip |
| `partner.tests_notice_groups`, `tests_communication`, `tests_notice_groups_concurrency`, `tests_communication_concurrency`, `tests_communication_migrations` + `communication_test_settings` | PostgreSQL 59개 성공. 실제 connection 경합, 같은 명령 재시도, 0004→0005→0006 적용 및 역방향 포함 |
| `partner.tests_notice_catalog` + `audience_test_settings` | 실제 default/cloudsql 테스트 DB 분리 1개 성공. 비제휴·미가입·앱 숨김 매장, 무소속 차집합, 원장 장애 검사 |
| `partner.tests_communication_browser` + `PARTNER_BROWSER_TEST=1` | Chrome headless 1개 성공. 실제 React+BFF+Django+DB에서 임시저장/직접 선택 게시, 문의·답변·후속 질문, 그룹 편집·삭제 대체·대상 0곳, 기존 문의 보존, CSRF, 관리자 preview, 반응형 검증 |
| partner `makemigrations --check --dry-run` | 추가 drift 없음. 다른 앱의 migration 변경은 만들지 않음 |
| dashboard `npm test` | 546개 성공 |
| dashboard `tsc --noEmit --incremental false` / `npm run build` | 성공. 그룹 상세 로딩 중 입력을 막는 최종 보강은 이후 TypeScript·Chrome 검사로 확인 |
| Flutter `partner_communication_test`, `partner_communication_widget_test`, `partner_deep_link_exit_test` | 14개 성공 |
| Flutter 변경 파일 5개 `flutter analyze --no-pub` | 문제 없음 |

테스트 로그는 workspace `reports/notice-*.log`, Chrome 캡처는 dashboard `node_modules/.cache/communication-live-*`에 로컬로만 남긴다. 로그인 토큰을 포함하는 테스트 임시 credentials는 종료 시 삭제된다. 로그·캡처는 커밋하지 않는다.

## A01~A32 근거

| 시나리오 | 자동 검증 근거 |
|---|---|
| A01·A02·A06·A07 | `test_union_dedup_removal_keeps_other_group_and_content_reads`, 기존 사용자/매장 읽음 검사, `test_reentry_already_read_is_excluded_independently_for_each_user` |
| A03·A08·A17·A18·A32 | `test_final_removal_blocks_every_entry_but_keeps_inquiry_and_title`, `test_catalog_and_group_privacy_store_context_and_preview`, 기존 관리자 preview 검사, Chrome·Flutter 화면 검사 |
| A04·A05·A16·A24·A28~A31 | `test_digest_multiple_changes_reads_retries_store_scoping_and_final_cancellation`, `test_initial_publish_fanout_and_provider_identifiers_keep_each_store`, 읽은 사용자 제외·재편입·대기 취소·지연 worker 검사 |
| A09·A10·A20·A25 | `test_empty_drafts_old_client_publish_and_empty_first_audience`, 최종 대상 제거 검사, Chrome 대상 0곳 저장 |
| A11~A15 | 모든 상태의 삭제·단일 임시 그룹·공지별 기존 그룹/임시 그룹 혼합·연결 중복·stale 계획·실패 주입 rollback 검사, PostgreSQL 삭제/게시 경합 |
| A19·A21·A22 | migration 적용/역방향 및 초기 그룹/후보 0건, 이름 정규화/자동 접미사/멱등, 직접 선택 재사용 검사 |
| A23 | 기존 partner 전체 회귀 및 communication 인증·기존 문의·첨부·Slack mock·계정 삭제 검사. 쿠폰 등 모든 타 앱의 전체 suite를 실행했다는 의미는 아님 |
| A26·A27 | 분리 원장 DB 검사, 직접 선택 그룹의 무소속 제외 검사 |

실제 Android/iOS 수신·cold start의 OS 알림 표시와 구버전 앱 호환은 기기 배포 검증이 필요하다. 서버 payload의 매장별 Android tag/APNs collapse ID는 provider mock으로 검증했다. 외부 전송이 시작된 이후 경쟁·timeout의 정확히 한 번 수신은 보장하지 않는다(U07).

## 전환·복구

1. 외부 발송을 끄고 `default`의 partner migration 0006을 적용한다. 실제 공지 자료 유무를 운영에서 읽기 전용 확인하고 사용자 전제와 다르면 임의 backfill 없이 계획을 갱신한다.
2. 서버와 새 사건 유형을 아는 worker를 함께 전환한다. 구형 worker가 새 사건을 문의 답변으로 해석할 수 있으므로 혼용하지 않는다.
3. dashboard와 목록 링크를 지원하는 앱을 배포한다. 이전 앱이 남아 있으면 묶음 푸시 활성화 전에 호환성을 확인한다.
4. `deliver_partner_communication --once`는 마감된 묶음만 봉인한다. 상시 worker와 기존 수신 동의/프로모션 flag를 점검한 뒤 발송을 켠다. `--cleanup`은 기존 첨부 정리와 삭제 매장의 고아 소속 정리를 함께 수행한다.
5. 첫 사건부터 마감까지 기본 300초이며 worker idle(최대 약 30초), backlog와 재시도가 실제 발송 지연에 더해질 수 있다. 처리 완료 후보/기여의 기간 기반 일괄 삭제 정책은 아직 추가하지 않았으며 재시도 근거를 보존한다.

문제 발생 시 발송·대상 변경을 멈추되 공개 필터는 유지한다. 대상 관계를 무시하는 구형 전체 공개 서버로 되돌리지 않는다. 운영 스키마 역 migration과 자료 삭제는 수행하지 않았다.
