# URL 디코딩 (원본 URL 복원)

**Spec-ID**: `SPEC-URL-DEC-001`

**Intent**: 단축 코드를 원본 KNUE URL로 복원

**Scope**:
- In: 단축 코드 (문자열)
- Out: 완전한 KNUE URL 또는 오류 메시지
- 의존성: Sqids (reversible decoding), knueSites.ts (역매핑)

---

## Behaviour (GWT)

- **AC-1**: 유효한 단축 코드가 주어지면 원본 URL을 반환
  ```gherkin
  GIVEN 단축 코드 "ABC123"이 올바른 인코딩 결과
  WHEN decodeURL("ABC123") 호출
  THEN {url: "https://www.knue.ac.kr/..."} 반환, 오류 없음
  ```

- **AC-2**: 디코딩한 URL은 항상 KNUE 도메인
  ```gherkin
  GIVEN 유효한 단축 코드
  WHEN decodeURL() 호출
  THEN URL은 https://www.knue.ac.kr/ 로 시작
  ```

- **AC-3**: 잘못된 코드면 오류 반환
  ```gherkin
  GIVEN 단축 코드 "invalid"이 등록되지 않음
  WHEN decodeURL("invalid") 호출
  THEN {error: "잘못된 코드입니다."} 반환
  ```

- **AC-4**: 디코딩한 URL 파라미터는 인코딩 전과 동일
  ```gherkin
  GIVEN encodeURL({site, key, bbsNo, nttNo}) → code
  WHEN decodeURL(code) 호출
  THEN URL에 key, bbsNo, nttNo 파라미터 정확히 포함
  ```

- **AC-5**: 존재하지 않는 사이트 코드면 오류
  ```gherkin
  GIVEN 디코딩된 사이트 ID가 siteMapReverse에 없음
  WHEN decodeURL() 호출
  THEN {error: "존재하지 않는 사이트 코드입니다."} 반환
  ```

- **AC-6**: 만료일이 지난 코드는 만료 오류를 반환 (KST 기준)
  ```gherkin
  GIVEN 5-요소 코드([siteNum, key, bbsNo, nttNo, expiryEpochDay])이며
        expiryEpochDay가 나타내는 KST 날짜가 이미 지남
  WHEN decodeURL(code, now) 호출
  THEN {error: "만료된 코드입니다."} 반환
  ```
  만료 여부는 `toKstEpochDay(now) > expiryEpochDay`로 판정한다. 날짜 경계는
  항상 Asia/Seoul(KST, 고정 +9시간, DST 없음)에 고정된다 — 단축 코드는
  여러 수신자에게 공유되므로, 열람자의 로컬 타임존으로 경계를 계산하면
  같은 코드가 사람마다 다른 날짜에 만료된 것처럼 보이게 된다.

- **AC-7**: 단축 링크 뒤에 붙은 파라미터는 무시
  ```gherkin
  GIVEN 외부 서비스가 파라미터를 붙인 주소 "?<code>&fbclid=..."
  WHEN 페이지를 열면
  THEN "?<code>"와 같은 원본 URL로 이동하고, 접속 통계에는 code만 전송
  ```
  쿼리의 첫 구간(`&` 앞)이 비어 있지 않고 `=`가 없으면 단축 코드로 처리한다.
  `site=...`로 시작하는 인코딩 쿼리와 `inspect=1`은 해당하지 않는다
  (validators.ts의 `parseRoute`).

- **AC-8**: 다시 인코딩했을 때 같은 코드가 나오지 않으면 오류
  ```gherkin
  GIVEN 발급된 코드에서 한 글자가 바뀌어, 해석한 숫자를 다시 인코딩하면 다른 코드가 됨
  WHEN decodeURL(code) 호출
  THEN {error: "잘못된 코드입니다."} 반환, 이동과 접속 통계 전송 없음
  ```
  Sqids는 거의 모든 문자열을 숫자로 해석하므로 이 비교가 없으면 오타 난 코드
  대부분이 다른 게시글로 연결된다. 오타 난 코드가 우연히 다른 유효한 코드와
  같으면 걸러낼 수 없다.

- **AC-9**: 2025-07-27 이전 설정으로 발급된 코드도 복원
  ```gherkin
  GIVEN Sqids 기본 설정(알파벳, 최소 길이, 차단 단어)으로 발급된 4-요소 코드
  WHEN decodeURL(code) 호출
  THEN 원본 URL 반환
  ```
  현재 설정으로 먼저 해석하고, 유효하지 않을 때만 이전 설정으로 해석한다.
  AC-8의 비교는 두 설정에 모두 적용한다.

---

## Examples (Tabular)

| Case | Code | Expected Result | Notes |
|------|------|---|---|
| Valid decode | "ABC123" (인코딩된) | {url: "https://www.knue.ac.kr/..."} | 왕복 테스트 (4-요소, 만료 없음) |
| Valid decode with expiry | 5-요소 코드, 만료일 미도래 | {url: "https://www.knue.ac.kr/..."} | 왕복 테스트 |
| Invalid code | "invalid" | {error: "잘못된 코드입니다."} | Sqids.decode([]) 반환 |
| Wrong length | "XYZ" (3개 미만 값) | {error: "잘못된 코드입니다."} | 배열 길이가 4도 5도 아님 |
| Mistyped code | "2XG-DpM8" (원래 "2XG-DpMu") | {error: "잘못된 코드입니다."} | 다시 인코딩하면 다른 코드 |
| First configuration | "RgerNuT8" | {url: "https://www.knue.ac.kr/..."} | 2025-07-27 이전 발급 |
| Bad siteNum | code가 36을 디코드 | {error: "존재하지 않는 사이트 코드입니다."} | siteMapReverse 누락 |
| Expired | 5-요소 코드, expiryEpochDay(KST)가 지남 | {error: "만료된 코드입니다."} | `toKstEpochDay(now) > expiryEpochDay` |

---

## API

```javascript
function decodeURL(code: string)
```

**Parameters**:
- `code` (string): Sqids로 인코딩된 단축 코드

**Returns**:
- Success: `{url: string}` - `https://www.knue.ac.kr/`로 시작하는 완전한 URL
- Failure: `{error: string}` - 한글 오류 메시지

**Errors**:
- `"오류: 코드 길이가 너무 깁니다."` - 코드가 50자(`VALIDATION.MAX_CODE_LENGTH`)를 넘음. 다른 검사보다 먼저 확인
- `"잘못된 코드입니다."` - 코드 형식 오류, 배열 길이가 4(만료 없음)도 5(만료 포함)도 아님, 또는 다시 인코딩한 결과가 코드와 다름
- `"존재하지 않는 사이트 코드입니다."` - siteMapReverse 누락
- `"만료된 코드입니다."` - 5-요소 코드이며 KST 기준 만료일이 지남

---

## Data & State

**Input Constraints**:
- code는 최대 50자
- code는 Sqids.decode() 호출로 배열 변환
- 배열 길이는 4 ([siteNum, key, bbsNo, nttNo], 만료 없음) 또는 5
  ([siteNum, key, bbsNo, nttNo, expiryEpochDay], 만료 포함)
- siteNum ∈ siteMapReverse 키
- expiryEpochDay(있는 경우)는 KST(Asia/Seoul, 고정 +9시간) 기준 epoch day

**Output Format**:
- URL: `https://www.knue.ac.kr/{site}/selectBbsNttView.do?key={key}&bbsNo={bbsNo}&nttNo={nttNo}`
- site: siteMapReverse.get(siteNum)

---

## Security

- **Domain Whitelisting**: 모든 반환 URL은 `https://www.knue.ac.kr/`로 제한 (app.ts에서 검증)
- **No Injection**: URLSearchParams로 안전한 파라미터 인코딩

---

## Acceptance / DoD

- [x] AC-1~9 구현
- [x] 모든 테스트 통과
- [x] 100% 라인 커버리지
- [x] 원본 파라미터 왕복 검증
- [x] 보안: URL 도메인 검증 (app.ts 포함)

**Test Files**: `test/index.test.ts` — decodeURL 테스트, `test/main.test.ts` — 라우팅(AC-7)·도메인 검증 테스트

---

## Tracing

**Trace-To**:
- `test/index.test.ts`
- `test/main.test.ts`
- `src/urlEncoder.ts:decodeURL()`
- `src/validators.ts:parseRoute()`
- `src/app.ts:render()`

## Local bulk inspection

`inspectShortUrl(input, expected?, now?)` returns a stable status (`valid`,
`expired`, `invalid`, or `mismatch`), a localized-message key in `reason`, and
`url` when restoration is possible. `decodeURL` and inspection share a decoding
core; the existing redirect API still returns only an error for expired links.
Inspection retains a structurally valid expired URL and prioritizes expiry over
expected-original mismatch in its status; its reason reports both issues when an
expired link also mismatches the expected original. Invalid site IDs remain invalid
even when expired. The shared core rejects decoded numbers outside the safe-integer
range before canonical re-encoding, so malformed rows cannot interrupt the batch.

The input boundary accepts only complete `https://www.knue.ac.kr/s/?<code>` URLs,
with the configured maximum code length and Sqids alphabet. Other origins,
paths, credentials, fragments, query parameters, percent-encoded codes, and
noncanonical Sqids codes are invalid. Expected originals must use the KNUE domain
and start with `https://` (case-insensitive). Missing slashes count as a mismatch.
Comparison normalizes query ordering only and rejects repeated `key`, `bbsNo`,
or `nttNo` parameters. No HTTP existence check is performed.

`?inspect=1` is routed before encode/decode. The default page links to this screen.
The screen accepts newline-separated short URLs with an optional tab-separated
expected original. It skips blank lines, retains original line numbers, rejects
extra columns, and uses text nodes for all pasted content. Expired, invalid, and
mismatched rows can be copied with line numbers and reasons; clipboard failure
and unsupported environments receive localized feedback. Input edits discard
stale results. Draft input and results survive locale changes in memory only.

Inspection invokes neither navigation nor redirect analytics and sends no input
externally. The UI explicitly distinguishes restoration from verification of
post existence, content, and access permission. Coverage lives in
`test/inspection.test.ts` and `test/inspection-ui.test.ts`.
