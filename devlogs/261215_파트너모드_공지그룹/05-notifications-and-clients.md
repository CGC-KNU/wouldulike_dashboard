# 05. 알림·클라이언트

확정 정책은 [work.md](../../work.md)의 P01/P02·U05/U06/U07이다. 이 문서에서 사용하는 사건·테이블·처리 단계는 [02](02-data-model.md)의 **설계 제안**이며 집계 세부값 P01/P02는 미정이다.

## 1. 알림 단위

공개 추가 알림은 변경 작업당 즉시 보내지 않는다. 일정 시간에 생긴 후보를 사용자 × 매장별로 합친다. 여러 매장을 관리하는 사용자의 알림을 하나로 합치지 않는다.

```text
후보 = 집계 시간 내 실제로 새로 공개된 notice ID 합집합
     ∩ 현재 해당 매장에서 열람 가능한 게시 notice
     - 해당 사용자·매장에서 현재 내용 버전을 이미 읽은 notice
```

그룹에 매장을 추가했어도 연결된 게시 공지가 없다면 후보가 없다. 다른 그룹으로 이미 보던 공지도 새 후보가 아니다. 모든 후보를 읽었거나 제외되었으면 발송하지 않는다.

읽음은 사용자·매장별이다. 사장님이 읽어도 직원의 미확인 후보는 남고, 같은 사용자가 A 매장에서 읽어도 B 매장의 읽음은 바뀌지 않는다.

## 2. 변경 저장부터 외부 발송까지

```mermaid
sequenceDiagram
  participant A as 관리자
  participant S as 대상 변경 서비스
  participant D as default DB
  participant W as 알림 worker
  participant F as FCM
  A->>S: 그룹 구성·공지 대상·삭제 대체 저장
  S->>D: 원자적 관계 변경 + 실제 added 후보 + outbox
  D-->>A: 저장 완료
  W->>D: source 사건 선점·수신자별 묶음 contribution 저장
  W->>D: 집계 마감 후 묶음 seal·delivery 생성
  W->>D: 현재 권한·읽음·수신 설정 재검증
  alt 유효한 미확인 후보 존재
    W->>F: 사용자·매장별 푸시
    F-->>W: 수락 또는 오류
    W->>D: 발송 결과 기록
  else 유효 후보 없음
    W->>D: SKIPPED·취소 사유 기록
  end
```

관계 저장과 outbox 저장 사이에 장애가 나도 둘 중 하나만 남지 않게 같은 트랜잭션에 기록한다. source 확장·묶음 선점·delivery 저장도 각각 재시도 가능한 DB 트랜잭션으로 처리한다. 외부 I/O는 row lock 밖에서 수행한다.

## 3. Source 사건 확장

`NOTICE_AUDIENCE_ADDED`와 후보 notice–restaurant 쌍을 저장한다. worker는 원래 그룹의 과거 구성을 재구성하지 않는다.

1. source event를 기존 lease/skip_locked 방식으로 선점한다.
2. cutoff와 최대 profile ID에 들어오는 활성 사장님·직원 프로필을 순서대로 처리한다.
3. 프로필 매장에 해당하는 candidate만 조회한다. 실제 후보가 없는 프로필은 건너뛴다.
4. 기존 contribution 유일 키를 먼저 확인한다. 같은 source 재시도로 새 묶음에 다시 배정하지 않는다.
5. P01 방식의 사용자·매장 묶음을 잠그거나 만든다. 후보 contribution과 fanout_cursor를 같은 트랜잭션에 저장한다.
6. 늦게 처리된 사건의 구간 귀속은 최초 사건 시각·P01 규칙으로 일관되게 계산한다. worker 실행 시각만 바뀌었다고 새 구간에 중복 배정하지 않는다.

수신자가 실제로 읽었는지는 여기서 일부 최적화할 수 있지만 마지막 발송 검사가 최종 기준이다. 원장 조회 장애나 중간 데이터 누락을 이유로 모든 매장을 대상으로 확대하지 않는다.

## 4. 시간 집계와 묶음 봉인

P01에서 시간 길이, 고정 구간/마지막 변경 후 대기, 최대 대기 여부를 정해야 한다. 특정 분 수나 한 작업 단위 즉시 발송을 문서에서 확정하지 않는다.

묶음 상태 제안:

```text
OPEN -> SEALED -> EXPANDED
```

- OPEN에만 contribution을 추가한다.
- 마감 시 worker가 묶음을 잠그고 SEALED로 전환하며 `NOTICE_DIGEST_READY` 사건을 한 번 생성한다.
- 사건 키는 batch UUID 기준으로 유일하게 한다. delivery가 만들어지면 EXPANDED로 전환한다.
- SEALED 이후 새 후보는 P01 규칙의 다음 묶음으로 들어간다. 봉인 직전·직후 동시 삽입에서 후보가 유실되지 않게 같은 batch 잠금을 사용한다.
- contribution 재시도는 기존 batch_id를 존중한다. 같은 source를 다음 묶음으로 옮기지 않는다.
- 후보가 당시에 없었다고 불필요한 비어 있는 묶음을 계속 남기지 않는다. 처리 완료 데이터 정리는 멱등 보장 기간을 고려한다.

최초 게시 `NOTICE_PUBLISHED`를 같은 묶음에 포함할지는 P02다. 어떤 안을 택하든 동일 공지를 최초 게시 경로와 공개 추가 경로에서 이중 발송하지 않게 사건 생성 책임을 하나로 정한다.

## 5. 발송 직전 자격 검사

| 검사 | 실패 처리 |
|---|---|
| 사용자 활성 상태 | skip |
| 그 알림의 restaurant_id에 대한 실제 활성 프로필 | skip, 다른 보유 매장으로 대체하지 않음 |
| 후보 공지의 PUBLISHED 및 현재 합집합 포함 | 해당 후보 제거 |
| 현재 내용 버전 기준 이미 읽음 | 해당 후보 제거 |
| 기존 공지 알림 수신 설정 | skip. 임의 수신 동의 금지 |
| 프로모션 제한 등 기존 발송 가능 조건 | 후보별 또는 전체 조건에 따라 제외, P07 정책 적용 |
| 남은 후보 수 | 0이면 skip, 1개 이상이면 알림 한 건 |
| 토큰·전송 설정·만료 | 기존 재시도/skip 정책과 맞춤 |

수신자가 여러 매장을 보유해도 `profiles.order_by(...).first()`로 임의 매장을 고르지 않는다. source에서 결정한 알림 매장과 현재 프로필을 일치시킨다.

후보 일부만 읽거나 제외되어도 나머지가 유효하면 알림을 보낸다. 그룹 삭제·대체가 기존 공개 범위를 그대로 유지한 경우 새 후보를 만들지 않는다.

## 6. 취소와 재시도

발송 대기 중 공개 대상에서 제외되면 취소한다. 관계 변경 시 빠르게 무효화할 수 있고, 실제 send 전에도 다시 검사해야 한다. 후보 일부만 사라졌을 때 묶음 전체를 취소하지 않는다.

검사 직후 외부 전송이 시작되는 순간까지 그룹 변경과 완전한 원자성을 보장하지는 않는다. U07에 따라 이 구간의 경쟁은 허용한다. 외부 서비스가 수락한 푸시는 회수하지 못하며 클릭 시 현재 조회 권한으로 다시 검사한다.

기존 UNKNOWN/RETRY와 provider 결과 불명확 처리를 유지한다. DB 유일 키는 내부 작업 중복을 줄이지만 네트워크 timeout 이후 외부의 정확히 한 번 수신을 보장하지 않는다. 동일 delivery 재시도는 같은 batch/notification 식별자를 사용한다.

기존 event의 24시간 만료와 재시도 간격이 집계 마감 이전에 사건을 만료시키지 않는지 확인한다. 시간 설정은 집계·worker 지연·만료를 함께 검토한다. 마감된 묶음과 contribution을 재시도보다 먼저 정리하지 않는다.

## 7. 기존 worker 수정 경계

현재 `expand_one()`은 OWNER_MESSAGE 이외 사건을 수신자 fanout으로 처리하고, `eligibility()`는 NOTICE_PUBLISHED 이외를 문의 답변으로 해석한다. 새 사건을 추가할 때 두 곳을 모두 명시적 유형 분기로 바꿔야 한다.

`send_fcm()` 역시 신규 digest를 문의 답변으로 표시하지 않게 처리한다. Slack OWNER_MESSAGE와 TEAM_MESSAGE, 첨부 검증은 기존 동작을 보존한다.

현재 `deliver_partner_communication` 명령에 다음 처리를 연결하는 안을 제안한다.

- source candidate fanout
- 마감된 OPEN batch 봉인 및 digest 사건 생성
- 기존 event 확장과 delivery 발송

`--once`에서도 마감된 묶음을 처리하고, 아직 마감되지 않은 묶음을 강제로 보내지 않는다. worker idle 대기가 집계 시각에 더하는 지연을 계측한다.

## 8. 모바일 알림과 링크

알림 식별자와 중복 제거 키에 매장 문맥을 포함한다. 사용자 기준 recipient_key만 바꾸고 FCM tag·APNs collapse ID·앱 내부 notification ID가 계속 같으면 다른 매장 알림이 덮어써질 수 있다.

설계 제안은 매장별 batch UUID를 일관된 알림 ID로 사용하는 것이다. 같은 batch 재시도는 같은 ID, 다른 매장 batch는 다른 ID다. payload에는 `restaurant_id`, 새 사건 유형, batch/event ID, deep_link를 제공한다. 그룹 ID·이름·구성은 보내지 않는다.

묶음 클릭은 해당 매장 공지 목록으로 이동하는 안을 제안하되 P02로 남긴다. 상세 링크는 기존 `wouldulike://partner/notices/{notice_id}?restaurant_id=...` 구조를 활용한다. 목록 링크는 실제 parser가 지원하는 문법을 정하고 cold start·로그인 대기·매장 전환에서 확인한다.

확인 대상은 Flutter `lib/main.dart`의 push data 처리와 `services/deep_link_service.dart`, `services/deep_link_router.dart`, 파트너 shell 진입 경로다. 새 digest가 `aggregate_id`를 공지 ID로 오해해 batch UUID 상세를 조회하지 않도록 한다.

## 9. dashboard·앱 화면 연결

| 영역 | 구현 내용 |
|---|---|
| 관리자 Notice Editor | 대상 선택·중복 제거 수·무소속 경고·직접 선택 그룹 생성 결과 반영 |
| 그룹 관리 | 목록·검색·구성 편집·참조 영향·삭제 계획·중간 변경 처리 |
| BFF | 신규 경로·쿼리·operation·receipt 복구. 관리자 권한은 Django에서도 검사 |
| 매장 공지 목록·홈 | 서버 공개 결과 사용. 그룹은 표시하지 않음 |
| 매장 상세 | 403/404 등 권한 상실 시 cached 본문·다음 공지·새 문의 버튼 정리 |
| 기존 문의 | 제목 유지·available=false 안내·원문 비활성화. 후속 대화·첨부·답변 표시 유지 |
| 매장 전환·계정 전환 | 이전 매장 응답을 새 화면에 적용하지 않음. 현재 세션·매장에 query/요청 연결 |

현재 React `useQuery`는 오류 후 이전 data를 보존할 수 있으므로 권한 상실 오류는 데이터 초기화 정책을 별도로 적용한다. Flutter도 동일하게 서버 거절 후 이전 본문을 계속 표시하지 않게 한다.

관리자 API 응답의 그룹 필드를 공통 NoticeArticle에 그대로 전달해 매장 화면에 렌더하지 않도록 관리자·매장 타입과 직렬화를 구분한다. 사용자에게 DB·워커·그룹 구현 용어를 설명하는 화면은 추가하지 않는다.
