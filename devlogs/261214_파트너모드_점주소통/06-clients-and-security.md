# 06. 클라이언트 연결·보안

[설계 목차](README.md)

## 화면별 변경

| 대상 파일/영역 | 구현 작업 |
|---|---|
| `useNoticePrototype.ts` | 샘플/localStorage hook 대신 typed 서버 조회·쓰기 hook. readIds를 is_unread/revision으로 교체 |
| `useInquiryPrototype.ts` | 브라우저 scope 집계 제거, 서버 매장별/관리자별 조회, 메시지 페이지·명령키·상태 DTO 연결 |
| `PartnerNoticeCard` / `PartnerHome` | summary 기반 홈 카드·안 읽은 수, rid 보존. 실제 홈 데이터 실패와 공지 오류를 분리 |
| `PartnerNotices` | 서버 검색/분류/안 읽음/페이지, 상세 read 명시 전송, 서버 next_notice 사용 |
| `NoticeScreen` / `PartnerCommunication` | 탭·공지·문의·매장 context URL 유지, 신규 문의 성공 시 상세로 이동 |
| `NoticeInquiryDialog` | typed category, 첨부 3장 업로드·검증, 초안 분리, 실패 보존, 실제 접수 성공 안내 |
| `PartnerInquiries` | 서버 목록·상태 필터·대화 페이지·추가 질문, prototype 작성자 전환 제거 |
| `AdminCommunication` | 전체 summary와 탭, communication/inquiry URL 진입·뒤로가기 지원 |
| `AdminNotices` | 조회/임시저장/바로 게시/기존 글 publish/PATCH, version 충돌 처리, shared renderer 미리보기 |
| `AdminInquiries` | 서버 전체 목록·category/source/status/search·페이지, 기존 대화 포함, 실제 매장명 |
| 관리자 상세 | review·read·답변을 별도 명령으로 연결, 초안 유지, version/관측 seq 검사 |
| `src/app/api/partner-communication/*` | 신규 cookie BFF·CSRF·입력/응답 검증·header 전달 |
| `src/lib/owner/{routes,operations,appAuth}.ts` | 앱 통신 allowlist·쿼리·전용 operations, 권한/업스트림 오류 코드 보존 |
| `src/app/api/app/owner/[...operation]/route.ts` | communication 경로별 필터·pagination·명령 헤더 허용 |
| `src/middleware.ts` | 신규 웹/API 역할 경계, CSRF bootstrap·앱 Bearer 경로 처리 |
| Flutter `partner_api_client.dart` | typed query와 명령 헤더, response DTO·pagecursor, 이미지 multipart 업로드 |
| Flutter partner 화면 | 홈 카드·공지/문의 탭·목록·작성·상세·반복 대화·첨부 UI 구현 |
| Flutter deep link / push | partner 경로, 로그인 대기·매장 선택·foreground/background/cold-start 처리 |

시안용 `PrototypeLabel`, 샘플 fallback, `scope=partner`, 고정 매장명/날짜, 임시 작성자 team/owner 전환을 운영 화면에서 제거한다. API 오류 시 샘플 데이터를 보여주지 않는다. standalone HTML은 디자인 검토 자료로 유지할 수 있으나 별도 운영 데이터 경로를 만들지 않는다.

## 클라이언트 DTO와 상태 관리

서버 코드(enum)와 라벨을 명시적으로 매핑한다. 문의 제목에 있는 문자열, 마지막 preview, 브라우저 메모리로 상태를 추정하지 않는다. 서버 needs_reply/status/unread count가 원장이다. 목록 API는 본문 전체를 포함하지 않고 상세 메시지 API로 가져온다.

조회 key는 `(actor/session,role,restaurant_id,resource,filters,cursor)`를 포함한다. 계정·매장·역할 변경 시 이전 요청을 abort하고, request epoch가 다른 응답은 버린다. 이전 매장의 늦게 온 응답으로 새 매장 화면/초안/배지를 덮어쓰지 않는다. 권한 오류·로그아웃 시 메모리 캐시·초안·서명 URL·이미지 미리보기를 제거한다.

검색은 300ms debounce, 필터 변경 시 cursor 초기화다. 필터값과 상세 선택을 URL에 남기되 본문·첨부 URL·민감 검색어를 분석 이벤트로 전송하지 않는다. 검색어를 URL에 둘 경우 지원 관련 개인정보 입력 가능성을 고려해 q는 기본 화면 상태로 유지하고 공유 링크에는 매장/탭/대상 ID만 넣는다.

## 갱신 방식

| 화면 | 초기값 제안 | 동작 |
|---|---|---|
| 현재 열린 문의 상세 | 5초 + jitter | after_sequence 증분; 신규가 많으면 남은 페이지 즉시 소진 |
| 문의 목록 / 관리자 미답변 | 30초 | 현재 첫 페이지와 집계 갱신 |
| 홈/전역 배지 | 60초 | summary |
| 공지 목록·상세 | 60초 / 포커스 복귀 | 새 게시·수정·회수 반영 |
| 첨부 VERIFYING | 2초, 최대 대기 안내 | READY/REJECTED까지, 장시간이면 재시도 안내 |

비활성 탭·백그라운드 앱에서는 반복 폴링을 중지한다. foreground/online/focus 복귀 때 즉시 새로 조회한다. 네트워크 실패 시 5→10→30→60초 backoff를 적용하고 중복 interval·겹친 요청을 만들지 않는다. 연속 401/403은 중단하고 로그인/권한 안내로 전환한다. 이 갱신 간격은 채팅 SLA나 외부 알림 도착 보장이 아니다.

reply 성공 시 상세 inquiry와 해당 목록/summary를 즉시 갱신한다. read 성공 시 점주 새 답변·공지 배지 관련 조회를 갱신한다. 다른 기기·관리자 변경은 다음 폴링으로 수렴한다. BroadcastChannel을 사용하더라도 refetch 힌트로만 쓰며 업무 데이터 원장을 공유 메모리로 대체하지 않는다.

스크롤이 하단이면 신규 메시지 위치를 유지한다. 과거 대화를 보는 중이면 강제 이동하지 않고 “새 메시지 N개”를 표시한다. 과거 페이지 로딩은 현재 스크롤 위치를 유지한다. `aria-live`로 기존 대화 전체를 매 폴링마다 반복 낭독하지 않는다.

## 초안·전송 결과 복구

초안 key는 신규 문의 `(user,restaurant_id,notice_id|general)`, 점주/관리자 답변 `(actor,restaurant_id,inquiry_id)`다. 미전송 본문/사진은 세션 메모리에서만 보관하며 새로고침 영구 복구를 약속하지 않는다. 관리자 임시 공지는 서버 DRAFT여서 기기 간 다시 열 수 있다.

제출 시 키를 한 번 만들고 성공 응답 전까지 body/첨부 목록/Idempotency-Key를 같은 요청 단위로 고정한다. 버튼은 중복 클릭을 막고 429·타임아웃은 같은 키로 재시도한다. 전송 중 입력을 수정했다면 진행 중 요청과 다음 초안을 분리한다. 어떤 메시지를 전송했는지 알 수 없게 같은 키의 body를 바꾸지 않는다.

예외적으로 새로고침 후 “직전 전송이 저장됐는가”를 확인할 수 있도록 sessionStorage에는 본문 없이 command key·operation·대상 ID·restaurant_id만 보관할 수 있다. 저장 범위에 계정/세션을 포함하고 로그아웃 시 삭제한다. 이를 위한 양쪽 API `GET commands/{client_request_uuid}/?operation=<code>`는 현재 actor의 command receipt만 조회하며 resource 접근 권한을 다시 확인한다. 성공 시 저장된 결과 참조를 반환하고, 없으면 404다. 존재하지 않음은 진행 중 transaction일 수 있어 즉시 실패로 단정하지 않고 짧게 재조회한다.

직전 본문이 새로고침으로 사라졌고 receipt도 없다면 “전송 결과를 확인하지 못했습니다”를 표시하고 자동으로 다른 문의를 만들지 않는다. receipt 조회 API 때문에 미전송 본문을 서버에 선저장하는 것은 아니다. command에 매장 ID를 저장해 조회 권한 범위를 명확히 한다.

## 성공·오류·접근성

- 접수/답변 성공은 DB 커밋 후에만 표시한다. “점주에게 알림 발송 완료” 대신 “답변을 등록했습니다”라고 안내한다.
- 저장 후 조회만 실패하면 저장 실패로 표시하여 새 명령을 생성하지 않는다. receipt로 확인한 뒤 상세를 다시 연다.
- version 충돌은 새 이력을 보여주고 초안을 보존한다. 강제 저장 버튼이나 자동 재게시로 우회하지 않는다.
- 텅 빈 DB와 조회 실패를 구분한다. 네트워크/503은 오류+재시도, 검색 결과 없음은 필터 초기화, 최초 문의 없음은 새 문의 유도다.
- 최초 상세 링크가 없거나 권한이 없으면 목록 안내를 표시하고 다른 샘플 상세를 대신 열지 않는다.
- 모달 focus trap·닫기/ESC·포커스 복귀, label, 필드 오류 연결, 상태 메시지 `role=status`, 핵심 오류 `role=alert`를 제공한다.
- 360/390/768/1440px, 긴 제목·줄바꿈·이모지·큰 글자·모바일 키보드에서 검증한다. 색상만으로 미답변을 표현하지 않고 텍스트 배지를 함께 쓴다.
- 사진 삭제/파일 검증 상태/업로드 진행을 스크린리더와 키보드로 조작 가능하게 한다. 실패 사진은 사유와 다시 선택 경로를 제공한다.

## 웹 인증과 CSRF

현재 웹은 HttpOnly access 쿠키를 BFF가 Bearer로 바꿔 Django에 전달한다. Django가 Bearer만 받는다는 이유로 브라우저→BFF의 CSRF를 면제하면 안 된다. Next Route Handler에는 Django CSRF middleware가 자동 적용되지 않는다.

모든 cookie 기반 unsafe method(POST/PATCH/PUT/DELETE)에 동일 origin 검증과 세션에 연결된 CSRF 토큰을 요구한다. 신규 웹 전용 `GET /api/partner-communication/csrf/`에서 현재 인증 세션에 결합된 토큰을 발급하고 브라우저가 X-CSRF-Token 헤더로 보낸다. Bootstrap도 same-origin/현재 세션만 허용하고 외부 CORS를 열지 않는다. 구체 구현은 검토된 토큰 방식으로 통일하며 단순히 요청 body에 임의 랜덤 값을 넣는 것을 CSRF 방어로 취급하지 않는다.

Origin은 승인 origin과 정확히 일치해야 하고, 없는 경우 HTTPS Referer origin을 검사한다. 둘 다 없는 cookie 기반 쓰기는 거부한다. Content-Type은 JSON으로 제한한다. Secure/HttpOnly/SameSite 쿠키와 host 경계를 유지한다. Bearer 전용 native 앱 경로는 cookie를 인증 수단으로 사용하지 않고 CSRF 경로와 구분한다. Django의 Origin/Referer·토큰 방어는 [공식 CSRF 문서](https://docs.djangoproject.com/en/4.2/ref/csrf/)를 기준으로 검증한다.

## 권한·본문·파일 보호

객체 접근은 ID 조회 뒤 검사하는 방식에만 의존하지 말고 가능한 queryset 자체를 restaurant_id/현재 멤버십으로 제한한다. 목록·detail·messages·read·사진 download·receipt·summary를 모두 같은 권한 테스트에 넣는다. 부분 권한을 주는 is_owner JWT만으로 전체 관리자 조회를 통과시키지 않는다.

신규 서비스의 관리자 계정/권한은 현재 DB 행 기준이며 기존 chat writer도 같은 보호를 적용한다. 단기 캐시를 쓰면 권한 회수 무효화와 유효 기간을 문서화하고 회수 직후 요청 차단을 검증한다. 필요 없는 내부 User ID/Admin ID는 점주 응답에서 제거한다.

본문 렌더러는 React/Flutter 일반 텍스트다. `dangerouslySetInnerHTML`, HTML markdown 실행, 임의 iframe, 외부 링크 미리보기를 도입하지 않는다. URL을 자동 링크로 만들 경우 HTTPS 허용과 noopener/noreferrer를 검증한다. 서버가 사용자가 준 URL에서 이미지를 다운로드하는 기능은 없어야 한다.

네트워크 오류 응답에 토큰/HTML traceback을 포함하지 않는다. 로그에는 actor·restaurant·entity·request·event ID와 결과 코드만 남기고 원문·첨부 서명 URL·FCM token·전화번호를 제외한다. 분석 이벤트에는 문의 본문·제목·검색어를 보내지 않는다. 응답 JSON과 이미지 파일을 공유 CDN/브라우저 영구 캐시에 저장하지 않는다.

## 요청 제한과 자원 예산

초기 제안: 사용자×매장 신규 문의 10건/시간, 추가 메시지 30건/분, 업로드 발급 30회/시간·원본 합계 100MiB/일, 관리자 쓰기 60건/분이다. 실제 운영 패턴으로 조정한다. 제한을 신규 BFF에만 두면 기존 chat 경로로 우회되므로 공통 도메인 서비스에서도 적용한다.

Redis는 빠른 제한에 사용하되 장애 시 쓰기를 무제한 허용하지 않는다. DB 명령/첨부 이력 기반 보수적 한도로 fallback하거나 503을 반환한다. 읽기/폴링에는 별도 높은 한도와 캐시되지 않는 가벼운 summary를 둔다. 요청 JSON 전체 최대 크기는 공지 본문 한도를 고려해 64KiB로 시작하고 이미지 base64를 금지한다. cursor·q·limit·필터 배열 크기에도 상한을 둔다.

지원 문의를 악용한 쿠폰 발급·플랜 변경은 자동 실행하지 않는다. 정산·개인정보 관련 내용은 운영팀의 검증된 업무 절차를 거쳐 처리한다. AI/봇 읽기 확대는 별도 결정이며 새 문의 작성 시 기존 legacy 채팅의 AI 고지를 복사만 해서 자동 허용하지 않는다.

## 보관·탈퇴·감사

확정 보관 기간, 개인정보 처리 고지, 사진 삭제 요청, 매장 양도 시 이력 공개 범위, 백업 만료를 운영 정책과 함께 구현한다. 이는 법률 자문이 아니라 제품·데이터 운영에서 확정해야 할 항목 목록이다. 법정 기간 수치를 추정하지 않는다.

계정 삭제 서비스는 SQL 직접 삭제와 새 FK 정리를 함께 수정해야 한다. ID를 null로 만드는 것과 본문/사진의 개인정보 삭제는 서로 다르다. 운영 비식별화는 화면 미리보기·검색 대상·공지 수정 이력·파일까지 동일 정책을 적용하고 감사에는 사유와 처리 사실만 남긴다. 다운로드 URL의 짧은 잔여 유효시간과 백업 반영 시점을 삭제 안내에 포함한다.
