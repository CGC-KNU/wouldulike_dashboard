# 파트너 안내(공지)·문의 기능 구현 설계

작성일: 2026-12-14 (Asia/Seoul) · 상태: 구현을 위한 제안 설계 · 범위: 이번 대화에서 검토한 점주·관리자 공지/문의 프로토타입 전체

이 문서는 구현 명세다. 아래 API, 모델, 워커가 이미 개발·배포되었다는 의미는 아니다. 현재 소스에서 확인한 사실과 이번 설계에서 선택한 정책을 구분한다. 제품 화면은 현재 프로토타입을 유지하고, 브라우저 샘플 데이터를 서버 데이터로 교체한다.

## 문서 구성

| 문서 | 다루는 내용 |
|---|---|
| [01. 기능·권한·상태](01-product-and-permissions.md) | 전체 기능 목록, 읽음과 미답변의 차이, 매장·계정·관리자 권한, 상태 전이 |
| [02. 데이터 모델](02-data-model.md) | PostgreSQL 테이블, 컬럼·타입·제약·인덱스, 이력·멱등성·알림 저장 |
| [03. API 계약](03-api-contract.md) | Django API와 Next BFF 매핑, 요청·응답, 검색·페이지·오류·파일 계약 |
| [04. 트랜잭션·기존 채팅](04-transactions-and-legacy-chat.md) | 생성·게시·답변의 처리 순서, 동시 수정, 기존 대화 통합과 호환 |
| [05. 첨부·알림·전송](05-files-and-notifications.md) | 비공개 이미지, 업로드 검증, Outbox 워커, Slack·FCM·알림톡, 딥링크 |
| [06. 클라이언트·보안](06-clients-and-security.md) | 화면별 연결, 폴링, Flutter 변경, 초안·오류 UX, 인증·CSRF·정보 보호 |
| [07. 개발·배포·검증](07-delivery-and-verification.md) | 작업 분해, 마이그레이션, 배포·롤백, 테스트, 모니터링, 출시 전 확인사항 |

## 핵심 결정

1. Django `partner` 앱을 업무 데이터의 단일 원장으로 삼는다. Next.js는 웹·앱용 BFF를 제공한다. 프런트의 localStorage·메모리를 운영 데이터 원장으로 사용하지 않는다.
2. 공지는 전체 파트너 대상이며, 문의는 매장에 속한다. 점주 화면에서는 현재 권한이 있는 매장만, 관리자 화면에서는 `can_restaurants` 권한 범위의 전체 문의를 조회한다.
3. 문의 유형 6개, 일반/공지 관련 경로, 양방향 반복 대화, 사진 첨부까지 구현한다. 사진은 HTML 시안에는 있으나 현재 React 폼에는 빠져 있으므로 구현 범위에 포함한다.
4. 미답변은 마지막 사람 메시지가 점주 쪽인 상태다. 열람·확인 중·알림 발송 성공으로는 해제되지 않는다. 관리자 답변 후 점주가 추가 질문하면 다시 미답변이다.
5. 기존 `PartnerChatRoom` / `PartnerChatMessage`도 관리자 통합 문의 목록에 포함한다. 기존 방마다 호환 문의 한 건을 연결하고, 기존 메시지는 복제하지 않는다.
6. 공지 읽음은 사용자×매장×공지 단위다. 문의 읽음은 기존 매장 채팅 정책을 이어 매장 측/운영팀 측 공유 위치로 둔다. 두 개념을 구분한다.
7. HTTPS JSON REST와 짧은 폴링으로 시작한다. WebSocket·SSE는 현재 프로토타입의 기능 구현에 필수적이지 않다.
8. 저장과 발송을 분리한다. 같은 DB 트랜잭션에 업무 데이터와 Outbox 이벤트를 기록한 뒤 별도 워커가 알림을 보낸다. 재전송·중복 클릭·동시 답변을 서버에서 제어한다.

## 확인한 현재 구조

| 항목 | 확인한 소스와 의미 |
|---|---|
| 점주 공지·문의 | `src/components/notices/PartnerNotices.tsx`, `PartnerCommunication.tsx`, `PartnerInquiries.tsx`, `NoticeInquiryDialog.tsx` |
| 관리자 | `AdminCommunication.tsx`, `AdminNotices.tsx`, `AdminInquiries.tsx`; `/dashboard/admin?tab=astro-notices` |
| 시안 저장소 | `useNoticePrototype.ts`, `useInquiryPrototype.ts`; 브라우저 로컬 저장, 샘플 ID·고정 날짜·작성자 체험 전환 |
| 별도 HTML 시안 | `partner-notice-prototype.html`, `partner-inquiry-prototype.js`; JPG/PNG/WEBP 최대 3장, 장당 10MiB 첨부 |
| 백엔드 | `../wouldulike_backend/requirements.txt`: Django 4.2.6, DRF 3.15.2. 설계는 기존 ORM/API 구조에 맞추며 의존성 업그레이드는 별도 작업 |
| 데이터베이스 | `wouldulike_backend/settings.py`, `db_routers.py`: PostgreSQL `default`/`cloudsql` 분리 및 통합 모드 지원. 운영 PostgreSQL 정확한 버전은 배포 환경에서 확인 필요 |
| 매장 권한 | `dashboard/models.py`: `OwnerProfile(user, restaurant, role, is_active)`; OWNER/STAFF, 다매장, `PartnerAllAccess` |
| 기존 대화 | `partner/models.py`, `partner/chat.py`, `partner/urls.py`: 매장별 방, 메시지, 공유 읽음, needs_reply, 3~5초 폴링, Slack 통지 |
| 알림 | `notifications/utils.py`: FCM HTTP v1. `notifications/delivery.py`: 기존 대량 발송은 발송 구간 선점 방식이며 워커 중단 시 일부 누락 가능성이 주석에 명시됨 |
| 인증 경계 | `accounts/scoped_auth.py`: `/api/partner/admin/` 사내 토큰 제한. 단, 실제 관리자/매장 권한 검사는 각 서비스에서 추가로 필요 |
| 앱 BFF | `src/lib/owner/routes.ts`, `appAuth.ts`, `operations.ts`, `src/app/api/app/owner/[...operation]/route.ts`: 현재 허용 경로·메서드·쿼리가 제한되어 있어 확장 필요 |
| 모바일 | `../wouldulike_frontend/lib/partner/partner_api_client.dart`, `partner_shell.dart`, `services/deep_link_service.dart`, `deep_link_router.dart`: 새 화면·쿼리·딥링크 추가 필요 |
| 계정 삭제 | `accounts/services/account_deletion.py`: 사용자 SQL 직접 삭제. 새 사용자 FK를 추가하면 삭제 서비스도 반드시 함께 변경 |

기존 PDF/가이드 일부에는 이전 탐색 구조나 사진·읽음의 시안 동작이 남아 있다. 화면 위치와 동작은 최신 React/HTML 코드로 확인하고, HTML에 남아 있는 사진 첨부 요구는 누락하지 않는다. 홈의 공지·문의 진입과 화면 내부 탭을 기준으로 구현하며 이전 하단 전용 메뉴를 다시 추가하지 않는다.

## 범위 경계

구현 대상은 공지·문의 프로토타입이다. 다른 관리자 제품의 모든 실험 화면이나 매장 정보/혜택/정산 자체를 다시 개발하는 범위가 아니다. 문의에서 “혜택을 바꿔 달라”고 요청해도 답변 등록이 `astro.BenefitChangeRequest` 승인, 쿠폰 발급, 정산 변경을 자동 실행하지 않는다. 해당 업무 화면으로 사람이 이동하여 처리하고 대화에 결과를 안내한다.

공지 예약 게시, 세그먼트 대상 발송, 문의 취소/삭제/종결, 담당자 배정 UI, AI 자동 답변, 답변 수정·삭제, 리치 텍스트 편집, 영상·문서 첨부는 현재 화면에 없는 기능이다. 기본 출시 범위에는 넣지 않는다. 오게시 회수·개인정보 삭제·알림 실패 재처리 같은 운영 기능은 별도 권한의 관리 명령/운영 절차로 준비한다.

## 읽는 순서와 완료 기준

기획·운영 검토는 01 → 05 → 07, 구현은 02 → 03 → 04 → 06 → 07 순서를 권한다. 07의 수용 기준이 모두 충족되어야 “현재 프로토타입 전체가 실제 기능으로 구현됨”으로 판단한다. 보관 기간·외부 발송 채널 등 사업 정책이 필요한 항목은 07에 출시 차단 조건과 함께 모았다. 미결정 정책을 법적 의무나 기존 확정 요구로 단정하지 않는다.
