# 02. 데이터 모델

이 문서의 모델·필드는 **설계 제안**이다. 정책은 [work.md](../../work.md), 세부 미정은 [07](07-decisions-and-traceability.md)를 따른다. 신규 테이블은 `partner` 앱의 `default` DB에 둔다.

## 1. 관계

```mermaid
erDiagram
  PartnerNotice ||--o{ NoticeGroupLink : targets
  NoticeGroup ||--o{ NoticeGroupLink : selected
  NoticeGroup ||--o{ NoticeGroupMember : contains
  PartnerNotice ||--o{ PartnerNoticeRead : read
  PartnerNotice ||--o{ NoticeAudienceCandidate : candidate
  CommunicationEvent ||--o{ NoticeAudienceCandidate : produces
  NoticePushBatch ||--o{ NoticePushContribution : collects
  NoticeAudienceCandidate ||--o{ NoticePushContribution : expands
```

`NoticeGroupMember.restaurant_id`는 별도 DB에 있는 매장 원장의 ID다. 일반 DB 외래키를 만들지 않는다. 매장명은 식별자로 사용하지 않는다.

## 2. 그룹과 연결 테이블

| 모델 제안 | 주요 필드 | 제약·인덱스 |
|---|---|---|
| `PartnerNoticeGroup` | `id: UUID`, `name`, `name_key`, `origin`, `version: bigint`, `created_at`, `updated_at` | `name_key UNIQUE`, 표시 이름 공백 금지, 양수 version |
| `PartnerNoticeGroupMember` | `id`, `group_id`, `restaurant_id: bigint` | `(group_id, restaurant_id) UNIQUE`, `(restaurant_id, group_id)` 역조회 인덱스 |
| `PartnerNoticeGroupLink` | `id`, `notice_id`, `group_id` | `(notice_id, group_id) UNIQUE`, `(group_id, notice_id)` 역조회 인덱스 |
| `PartnerNoticeAudienceState` | 고정 `id=1`, `revision: bigint` | 단일 행. 대상 변경·삭제 미리보기 검증용이며 이력 아님 |

- `origin`은 `MANUAL`, `DIRECT_SELECTION`, `DELETE_REPLACEMENT` 등 생성 경로만 표현한다. 권한·재사용·자동 삭제 조건으로 사용하지 않는다.
- `name_key`는 P05 확정 후 같은 규칙으로 계산한다. 앱 검증만 하지 않고 DB에서도 중복을 막는다.
- 이름 최대 길이와 날짜 표기는 P05다. 자동 이름에는 접미사를 붙일 공간을 확보한다.
- 매장 ID는 기존 API와 같은 양수·정수 범위 검사를 적용한다. 사용자·계정 ID를 매장 ID로 저장하지 않는다.
- 그룹 member는 그룹 삭제 시 CASCADE할 수 있다. 공지 link의 그룹 FK는 PROTECT로 두어 대체 누락 상태의 삭제를 막는다.
- 공지 link의 공지 FK는 CASCADE 가능하나 이번 범위에 공지 물리 삭제 API는 추가하지 않는다.
- 실제 그룹 삭제는 참조 공지를 잠금·대체한 후 수행한다. 단순 ORM `delete()`로 업무 절차를 우회하지 않는다.
- 새 사용자 FK를 무심코 추가하지 않는다. 생성자 표시가 필요하면 기존 관리자 FK 관례와 계정 삭제 경로를 별도 검토한다.

## 3. 공지·읽음·문의 변경

기존 `PartnerNotice`의 `status`, `version`, `content_revision` 의미를 구분한다.

| 변화 | version | content_revision | 읽음 |
|---|---|---|---|
| 제목·본문·분류 변경 | 기존 정책으로 증가 | 게시 공지는 기존 정책으로 증가 | 기존 내용 버전 정책 |
| 공지의 그룹 연결 변경 | 증가 제안 | 유지 | 유지 |
| 참조 그룹 구성 변경 | 영향 공지 증가 제안 | 유지 | 유지 |
| 그룹 이름만 변경 | 그룹 version만 증가 제안 | 유지 | 유지 |

대상 구성 변경으로 공지 version을 증가시키면 작성 중인 다른 관리자가 대상 변경을 인지할 수 있다. 기존 revision 번호가 연속이어야 한다는 코드·테스트 가정이 있는지 확인한다. 내용 revision 테이블에 공개 범위 스냅샷을 추가하지 않는다.

기존 `PartnerNoticeRead`의 `(notice, user, restaurant_id)` 유일 제약과 `read_content_revision`을 그대로 쓴다. 그룹 제외 시 행을 지우지 않는다. 읽음 판정은 현재 내용 버전에 대해 기존 기준을 사용한다.

문의의 `notice_title_snapshot`, `notice_content_revision`은 보존한다. `available`은 응답 시점의 공지 게시 상태와 해당 문의 매장의 현재 공개 권한으로 계산한다. 문의 자체는 공지 공개 필터로 제외하지 않는다.

## 4. 공개 조회 쿼리

설계 예시이며 실제 related name은 구현 시 맞춘다.

```python
membership = NoticeGroupLink.objects.filter(
    notice_id=OuterRef("pk"),
    group__members__restaurant_id=restaurant_id,
)
visible = Notice.objects.filter(status="PUBLISHED").filter(Exists(membership))
```

목록에서 여러 그룹을 단순 JOIN해 공지와 건수가 중복되지 않게 한다. 읽음 annotate와 정렬·페이지 처리는 이 공개 쿼리에 연결한다. 상세·다음 공지·홈·새 문의·읽음 저장도 같은 기준을 호출한다.

관리자 공지 전체 조회와 그룹 삭제의 참조 조회는 별개다. 삭제 영향 목록에는 `WITHDRAWN`을 제외하는 기존 `notices()` 관리자 쿼리를 그대로 사용하지 않는다.

## 5. 전체 등록 매장과 무소속 조회

매장 원장은 분리 구성에서 `cloudsql`, 그룹 소속은 `default`다. DB 간 ORM JOIN이나 서브쿼리로 무소속을 계산하지 않는다.

설계 제안:

1. 원장의 전체 등록 ID를 읽는 서비스와 그룹 소속 ID를 읽는 서비스를 분리한다.
2. 목록 페이지의 매장 ID에 대해 그룹 정보를 `default`에서 일괄 조회해 합친다.
3. 무소속 전체 건수·목록은 등록 ID와 소속 ID의 차집합으로 계산한다. 현재 규모에서는 ID 목록 배치 방식, 커지면 전용 동기화 read model을 검토한다.
4. 원장에 없는 고아 소속 ID를 무소속 집계의 분모나 표시 매장으로 포함하지 않는다. 실제 정리 방식은 P06이다.
5. 원장 장애 시 빈 목록이나 무소속 0곳으로 정상 응답하지 않고 재시도 가능한 오류를 반환한다.

`is_affiliate`·`hidden_from_app`·활성 OwnerProfile 존재로 선택 목록을 제한하지 않는다. 목록 포함과 공지 열람에 필요한 계정 권한은 다른 조건이다.

## 6. 알림용 운영 데이터

아래 데이터는 공개 변경 이력 화면이나 영구 감사 저장소가 아니다. 시간 내 여러 변경을 정확하게 묶고 재시도하는 데 필요한 일시적 업무 데이터다.

| 모델 제안 | 주요 필드 | 제약·목적 |
|---|---|---|
| `NoticeAudienceCandidate` | `event_id`, `notice_id`, `restaurant_id` | `(event, notice, restaurant_id) UNIQUE`; 변경 트랜잭션에서 실제 새 공개 쌍만 저장 |
| `NoticePushBatch` | `id: UUID`, `user_id`, `restaurant_id`, `state`, `window_started_at`, `closes_at`, `version` | 사용자·매장별 OPEN 묶음 유일성 또는 P01의 시간 구간 키 유일성 |
| `NoticePushContribution` | `candidate_id`, `user_id`, `restaurant_id`, `batch_id` | `(candidate, user_id, restaurant_id) UNIQUE`; 사건 재확장으로 다른 묶음에 중복 포함되지 않게 함 |

`user_id`를 논리 ID로 두는 안을 제안한다. 새 FK가 없어도 계정 삭제·보존 만료 시 운영 데이터 정리는 필요하다. 새 FK를 선택한다면 기존 직접 SQL 계정 삭제 서비스와 함께 변경해야 한다.

묶음 안에서는 여러 contribution이 같은 공지를 가리킬 수 있다. 발송 후보는 공지 ID를 중복 제거한 후 **현재 공개·현재 내용 버전의 미확인·현재 수신 자격**으로 다시 필터한다.

### 6.1 기존 event/delivery 연계

기존 `PartnerCommunicationEvent`를 outbox로 사용하되 새 사건 유형을 명시적으로 분기한다.

| 사건 유형 제안 | aggregate_id | 용도 |
|---|---|---|
| `NOTICE_AUDIENCE_ADDED` | 변경 command UUID | candidate를 수신자별 묶음으로 확장. 직접 외부 전송하지 않음 |
| `NOTICE_DIGEST_READY` | batch UUID | 마감된 묶음의 외부 전송 사건 |
| `NOTICE_PUBLISHED` | 기존 notice UUID | 최초 게시 경로. 집계 포함 여부 P02 결정 후 경로 통일 또는 분리 |

raw 사건의 매장별 후보는 `NoticeAudienceCandidate`에서 조회한다. fanout의 `audience_cutoff_at`, `audience_max_profile_id`는 재시도 중 수신자가 무한 확대되지 않도록 기존 구조를 활용한다. 계정 신규 연결 알림 정책은 P07과 구분한다.

digest delivery는 `recipient_key=user:{user_id}:restaurant:{restaurant_id}`로 구분한다. 조회·취소·딥링크에서 안정적으로 쓸 수 있도록 delivery에 nullable `recipient_restaurant_id`를 추가하는 안을 제안한다. 문의 답변·Slack 행은 기존 의미를 보존한다.

처리 완료·만료 contribution과 candidate를 언제 정리할지는 운영 보존 설정으로 정한다. 명령 재시도 보장 기간과 사건 만료 전에는 중복 방지 근거를 먼저 삭제하지 않는다. `PROTECT` 연결 순서와 delivery/event 보존을 고려해 정리한다.

## 7. DB 변경과 이관 경계

- 새 테이블·제약·인덱스 및 필요한 nullable 필드를 추가하는 schema migration을 작성한다. 번호는 구현 당시 migration graph를 확인해 배정한다.
- 단일 잠금 행은 data migration으로 초기화할 수 있다. 이는 기존 공지 이관과 별개다.
- 사용자 확인상 공지가 없으므로 이관용 그룹·공지 대상 backfill은 만들지 않는다. 실제 DB 무자료 여부를 이번 문서 작성에서 검증한 것은 아니다.
- 기존 문의·읽음·프로필·플랜 데이터를 삭제하지 않는다.
- `cloudsql` 매장 테이블이나 unmanaged 모델의 스키마를 수정하지 않는다. 분리·통합 DB 라우팅에서 모두 검사한다.
- 공개 범위 이력 테이블, 그룹 구성의 과거 버전 스냅샷, 이력을 위한 신규 감사 기록을 추가하지 않는다. 기존 내용 수정 이력은 유지하되 그룹 메타데이터가 자동 편입되지 않게 한다.
