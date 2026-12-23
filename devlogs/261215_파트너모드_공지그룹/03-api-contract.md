# 03. API 계약

아래는 **추가할 API의 설계 제안**이다. 현재 구현된 경로라고 해석하지 않는다. 그룹 관련 신규 경로는 관리자에게만 제공한다. [07](07-decisions-and-traceability.md)의 P03·P05 결정에 따라 이름·혼합 선택의 세부 검증을 맞춘다.

## 1. 기본 계약

| 구분 | 접두사 |
|---|---|
| Django 관리자 | `/api/partner/admin/communication/` |
| Django 매장 | `/api/partner/communication/` |
| dashboard BFF | `/api/partner-communication/{admin 또는 owner}/` |

- 기존 인증·관리자 `can_restaurants`·CSRF·no-store를 유지한다.
- ID는 UUID 문자열, version·revision은 기존 공지 version처럼 10진 문자열로 전송한다. 매장 ID는 기존 양수 정수 검증을 사용한다.
- 모든 변경 명령은 `Idempotency-Key`가 필요하다. 원문 읽음 등 기존 비명령 API는 기존 계약을 유지한다.
- 편집은 `expected_version`, 대상 확정이 필요한 작업은 `expected_audience_revision`을 검사하는 안을 제안한다.
- 목록은 `items`, `total_count`, `next_cursor`, `has_more`, `server_time` 관례를 사용한다. 커서는 actor·필터·revision에 묶고 다른 목록에 재사용하지 못하게 한다.
- 잘못된/중복 쿼리·본문 키를 무시하지 않는다. 신규 키는 Django와 BFF 허용 목록 양쪽에 추가한다.

## 2. 관리자 그룹·매장 API

| 메서드·상대 경로 | 동작 | 주요 입력 |
|---|---|---|
| `GET groups` | 그룹 목록 | `q`, `cursor`, `limit` |
| `POST groups` | 일반 그룹 생성 | `name`, `restaurant_ids` |
| `GET groups/{id}` | 이름·구성·참조 요약 | 없음 |
| `GET groups/{id}/members` | 구성 매장 페이지 | `q`, `cursor`, `limit` |
| `PATCH groups/{id}` | 이름 및/또는 구성 교체 | `expected_version`, `name?`, `restaurant_ids?` |
| `GET groups/{id}/delete-preview` | 삭제 영향 공지 페이지·검증 토큰 | `cursor`, `limit` |
| `POST groups/{id}/delete` | 공지별 대체 후 삭제 | 아래 삭제 본문 |
| `GET audience-stores` | 전체 등록 매장 선택 목록 | `q`, `unassigned_only`, `cursor`, `limit` |
| `GET audience-summary` | 무소속·전체 등록 매장 수 | 없음 |

`restaurant_ids`는 PATCH에서 **누락은 구성 유지, 빈 배열은 구성 비우기**다. 생성 시 빈 배열 허용은 P04다. 이름만 수정하면 공개 추가 알림을 만들지 않는다.

그룹 detail에 구성 ID를 모두 담는 초기 구현도 가능하지만 큰 그룹을 위해 members 페이지와 총수를 구분한다. 구성 교체 명령은 기존 64KiB 제한을 넘으면 413 등 명확한 오류를 내고 일부만 반영하지 않는다.

그룹 요약 응답 예시:

```json
{
  "item": {
    "id": "11111111-1111-4111-8111-111111111111",
    "name": "경북대 운영 안내",
    "version": "3",
    "origin": "MANUAL",
    "member_count": 12,
    "notice_count": 4
  },
  "audience_revision": "18",
  "server_time": "2026-12-15T10:00:00+09:00"
}
```

예시의 이름·시각·ID·수치는 샘플이다. 별도 시스템 전체 그룹을 생성하지 않는다.

`audience-summary`는 전체 등록 매장 중 어떤 그룹에도 속하지 않은 수를 반환한다. 매장 원장 조회 장애는 503 계열 오류로 구분하며 `unassigned_count: 0`으로 정상 응답하지 않는다. 직접 선택 그룹 소속도 집계에 포함한다.

## 3. 공지 대상 입력

기존 관리자 공지 생성·수정 경로에 `audience`와 `expected_audience_revision`을 추가하는 안이다.

그룹 선택 예시:

```json
{
  "title": "운영 안내",
  "body": "공지 내용",
  "category": "OPERATIONS",
  "is_pinned": false,
  "publish": true,
  "audience": {
    "group_ids": ["11111111-1111-4111-8111-111111111111"]
  },
  "expected_audience_revision": "18"
}
```

매장 직접 선택 예시:

```json
{
  "title": "개별 매장 안내",
  "body": "공지 내용",
  "category": "OPERATIONS",
  "publish": false,
  "audience": {
    "direct_restaurant_ids": [101, 102]
  },
  "expected_audience_revision": "18"
}
```

두 예시를 동시에 허용할지는 P03이다. 임시 그룹 이름·생성 시점도 P03 확정 후 구현한다. 저장과 생성의 원자성을 보장하는 안을 권고한다.

| 입력 | 의미 |
|---|---|
| 신규 임시저장에서 audience 누락 | 미선택 허용 |
| 기존 공지 PATCH에서 audience 누락 | 기존 그룹 연결 유지 |
| `audience.group_ids: []` | 공지의 그룹 연결 비우기. 저장된 그룹 자체는 삭제하지 않음 |
| 직접 선택 ID 존재 | 새 일반 그룹 생성 후 연결. 응답에 생성 그룹 ID 제공 |
| 저장된 직접 선택 그룹 재사용 | 일반 group_ids로 선택 |
| 최초 게시의 최종 대상 0곳 | 400 `audience_required` |
| 게시 후 변경의 최종 대상 0곳 | 정상 저장, PUBLISHED 유지 |

`audience`를 제공하면 최종 연결 집합을 교체하는 의미로 제안한다. 생략 필드와 빈 배열을 혼동하거나 기존 연결을 몰래 유지하지 않는다. 직접 선택을 다시 제출하면 새 그룹 생성 의도로 보므로 UI가 성공 응답 뒤 group_ids로 정규화해야 한다. 공유 그룹 구성 편집은 그룹 PATCH에서 명시적으로 수행한다.

기존 `POST notices/{id}/publish`는 `expected_version`과 최신 대상 확인 revision을 받아 현재 구성으로 게시한다. 기존 UI가 필드를 보내지 않으면 신규 게시를 명확히 거절하며 전체 공개 호환 처리를 하지 않는다.

관리자 공지 응답에는 `audience.groups`, 중복 제거한 `audience.store_count`, `audience_revision`, 직접 생성 시 `created_group_id`를 추가한다. 매장용 공지 응답에는 이 필드를 넣지 않는다.

## 4. 삭제 미리보기와 실행

미리보기에는 원본 그룹 요약, 구성 매장 수, 현재 state revision, 서명한 preview_token, 참조 공지 페이지를 제공한다. 공지 항목은 `id`, `title`, `status`, `version`, 현재 그룹 연결 요약을 담는다. `DRAFT`, `PUBLISHED`, `WITHDRAWN`을 전부 포함한다.

페이지 커서는 같은 preview_token/revision에 묶는다. 다음 페이지를 읽는 동안 구성이 바뀌면 409로 미리보기를 다시 시작한다. 실행 전 모든 참조 공지에 행동을 지정한다.

실행 본문 예시:

```json
{
  "expected_version": "3",
  "preview_token": "서버가 발급한 검증 토큰",
  "replacements": [
    {
      "notice_id": "22222222-2222-4222-8222-222222222222",
      "expected_version": "4",
      "replacement": {"kind": "TEMPORARY"}
    },
    {
      "notice_id": "33333333-3333-4333-8333-333333333333",
      "expected_version": "2",
      "replacement": {
        "kind": "EXISTING",
        "group_id": "44444444-4444-4444-8444-444444444444"
      }
    }
  ]
}
```

응답 예시:

```json
{
  "item": {
    "deleted_group_id": "11111111-1111-4111-8111-111111111111",
    "replacement_group_id": "55555555-5555-4555-8555-555555555555",
    "replaced_notice_count": 2
  },
  "replayed": false,
  "audience_revision": "19"
}
```

`replacement_group_id`는 이번 삭제에서 새로 생성한 공유 임시 그룹이며 없으면 null이다. 원본 그룹을 대체로 지정할 수 없다. 계획 누락·중복·추가 공지는 실패한다. 이미 연결된 대체 그룹은 중복 없이 처리한다.

참조가 없는 그룹도 같은 실행 경로에서 빈 replacements로 삭제한다. 미리보기 검증은 유지한다. 요청 본문이 필요한 삭제는 POST 명령을 사용하여 현재 BFF의 DELETE 본문 누락을 피한다.

## 5. 매장 API·문의

매장 전용 그룹 API는 만들지 않는다. 그룹 목록에 접근하면 관리자 권한 검증으로 거절한다.

- 기존 `GET notices`, 상세·다음 공지·summary는 현재 매장 공개 조건을 공통 적용한다.
- 공지 읽음 POST는 잠금 후 공개 조건을 재검증한다.
- 문의 생성의 `notice_id`는 현재 매장에서 열람 가능해야 한다. 게시 상태만 검사하지 않는다.
- 기존 문의 목록·상세·후속 메시지·답변 알림·첨부는 원래 매장 권한을 사용한다. 공지 대상 상실만으로 끊지 않는다.
- 기존 문의의 `notice.available`은 게시 상태와 현재 대상 포함 여부를 함께 계산한다. 제목 스냅샷은 유지한다.
- 관리자 preview는 선택 매장의 공개 범위를 반영하되 기존 읽기 전용 제한을 유지한다.

## 6. 오류와 복구

| HTTP·코드 제안 | 조건 | 화면 처리 |
|---|---|---|
| 400 `audience_required` | 최초 게시 대상 0곳 | 대상 선택 영역에 안내 |
| 400 `invalid_input` | 잘못된 필드·중복 ID·금지 혼합 입력 | 해당 입력 안내 |
| 404 `not_found` | 없는 그룹·비대상 공지 | 목록 재조회, 정보 추측 노출 금지 |
| 409 `group_name_conflict` | 수동 이름 중복 | 이름 수정. 자동 생성은 서버 접미사로 해결 |
| 409 `version_conflict` | 편집 version 불일치 | 초안 보존 후 최신 내용 비교 |
| 409 `audience_changed` | 대상 확인 revision 불일치 | 대상 수 재조회·확인 |
| 409 `group_plan_stale` | 삭제 미리보기 이후 변경 | 새 미리보기, 계획 재확인 |
| 428 `precondition_required` | 필수 version/revision 없음 | 최신 화면 재조회 |
| 413 | 기존 본문 한도 초과 | 일부 적용 없이 선택 규모 안내 |
| 503 `store_catalog_unavailable` | 매장 원장 조회 장애 | 입력 유지, 재시도 |

403·429·`idempotency_conflict`는 기존 명령 계약을 따른다. 그룹 명령 operation은 `group.create`, `group.save`, `group.delete` 등으로 확장한다. 명령 결과 조회는 삭제된 group 조회를 요구하지 않는 receipt 형태여야 한다.

## 7. BFF 연결

`routes.ts`에 그룹 경로·POST 삭제·목록 쿼리를 명시적으로 추가한다. `server.ts`의 JSON 크기 제한·CSRF·no-store·리다이렉트 금지를 유지한다. Django endpoint의 쿼리 허용 목록도 맞춘다.

`client.ts`의 operation 추론·receipt 저장·`recoverCommands`는 공지/문의만 가정하므로 그룹 작업을 구별해 확장한다. 삭제 복구가 공지 상세나 문의 탭으로 잘못 이동하지 않게 한다. 신규 필드와 오류를 `types.ts`에 반영하고 관리자·매장 응답 타입을 분리한다.
