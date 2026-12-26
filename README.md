# 한국교원대학교 게시판 단축 URL 생성기

## 소개

한국교원대학교(KNUE) 홈페이지의 공지사항이나 게시글을 짧은 링크와 QR 코드로 공유할 수 있습니다. 단축 링크를 열면 브라우저가 게시글 주소를 복원해 해당 글로 이동합니다. 별도의 API 서버나 데이터베이스는 필요하지 않습니다.

## 주요 특징

- **주소 단축** — [Sqids](https://github.com/sqids/sqids-javascript)로 사이트 ID와 게시글 식별 번호를 최소 3자의 코드로 변환합니다. 영문 대소문자, 숫자, 기호 `-._~` 등 66자를 사용합니다.
- **유효기간 설정** — 필요하면 만료일도 코드에 담습니다. 같은 번호와 만료일로 만든 코드는 항상 같습니다. 코드는 누구나 복원할 수 있으므로 민감한 정보를 숨기는 용도로 쓸 수 없습니다.
- **주소 검증** — 입력값의 형식과 범위를 확인하고 코드를 복원한 뒤 다시 인코딩해 처음과 같은지 검사합니다. 게시글로 이동할 때는 `https://www.knue.ac.kr/`로 시작하는 주소만 허용합니다.
- **배포 전 검사** — 여러 링크를 한꺼번에 복원해 원본 주소와 비교할 수 있습니다. 화면 언어는 한국어와 영어 중에서 선택할 수 있습니다.

---

## 프로젝트 구조

```
. (프로젝트 루트)
├── src/
│   ├── app.ts                 # 클라이언트 애플리케이션 진입점
│   ├── urlEncoder.ts          # 핵심 인코딩/디코딩 로직 (Sqids 기반)
│   ├── validators.ts          # 입력값 해석 및 유효성 검사
│   ├── inspectionBatch.ts     # 배포 전 링크 일괄 검사 처리
│   ├── uiHandlers.ts          # 클립보드 복사, QR 코드, 검사 화면 처리
│   ├── analytics.ts           # 리다이렉트 접속 통계 전송 (Umami)
│   ├── i18n.ts                # 한국어/영어 전환 및 메시지 조회
│   ├── errorLogger.ts         # 오류 로그 출력
│   ├── constants.ts           # 메시지, 검증 기준 등 공통 상수
│   ├── knueSites.ts           # KNUE 사이트 매핑 (사이트 경로 32개)
│   └── styles/                # 스타일시트
│       └── main.css           # 메인 스타일시트
├── test/
│   ├── index.test.ts          # 핵심 인코딩/디코딩 로직 테스트
│   ├── main.test.ts           # 입력값 검사 및 애플리케이션 로직 테스트
│   ├── inspection.test.ts     # 링크 검사 로직 테스트
│   ├── inspection-ui.test.ts  # 링크 검사 화면 테스트
│   ├── analytics.test.ts      # 접속 통계 전송 테스트
│   ├── i18n.test.ts           # 언어 전환 테스트
│   ├── errorLogger.test.ts    # 오류 로그 테스트
│   ├── security-meta.test.ts  # 보안 메타 태그 테스트
│   └── seo.test.ts            # SEO 메타 태그 테스트
├── public/                    # 정적 파일 (OG 이미지)
├── docs/                      # 구조·규칙·기능 명세 문서
├── .github/                   # CI 워크플로 및 Dependabot 설정
├── index.html                 # 메인 HTML (보안 메타 태그 포함)
├── package.json               # 프로젝트 의존성 및 스크립트
├── bun.lock                   # 의존성 잠금 파일
├── vite.config.ts             # Vite 빌드 및 Vitest 테스트 설정
├── tsconfig.json              # TypeScript 설정
├── eslint.config.js           # ESLint 설정
├── .prettierrc.json           # Prettier 설정
├── lefthook.yml               # 커밋 전 검사 설정
├── tasks.md                   # 진행 중인 스프린트의 작업 기록
├── CHANGELOG.md               # 변경 이력
├── AGENTS.md                  # AI 에이전트 작업 가이드
├── CLAUDE.md                  # Claude Code 작업 가이드 (AGENTS.md 참조)
└── README.md                  # 프로젝트 설명 (현재 파일)
```

---

## 개발 환경 설정 및 실행

Bun으로 의존성을 설치하고 Vite로 개발 서버를 실행하거나 배포 파일을 빌드합니다. 저장소 루트에서 아래 명령을 실행하세요.

### 의존성 설치

```bash
bun install --frozen-lockfile
```

### 개발 서버 실행

```bash
bun run dev
```

터미널에 표시된 주소를 여세요. 소스 파일을 수정하면 브라우저에 변경 사항이 반영됩니다.

### 프로젝트 빌드

```bash
bun run build
```

빌드 결과는 `dist/`에 생성됩니다.

### 테스트 실행

Vitest와 jsdom으로 주소 변환 로직과 화면 동작을 검사합니다. CI의 주요 검사 순서는 다음과 같습니다.

```bash
bun audit --audit-level=moderate
bun run lint
bun run format:check
bun run typecheck
bun run test -- --run --coverage
bun run build
```

커버리지는 줄·함수·구문 각각 80% 이상, 분기 70% 이상이어야 합니다. Lefthook의 커밋 전 검사에서도 같은 기준을 적용합니다. 타입과 커버리지는 매번 검사하고 TypeScript 또는 JavaScript 파일을 커밋할 때는 린트와 서식도 검사합니다.

---

## 사용 방법

[시작 화면](https://www.knue.ac.kr/s/)에서 일괄 검사로 이동할 수 있습니다. 주소에 `?fbclid=abc`처럼 추적 매개변수만 붙어 있어도 시작 화면이 열립니다.

### 1. 인코딩 모드 (단축 URL 생성)

게시글 주소에서 사이트 경로와 세 번호를 찾아 다음 예시처럼 입력하세요.

```text
https://www.knue.ac.kr/s/?site=www&key=12345&bbsNo=678&nttNo=9012
```

- `site`는 [사이트 목록](src/knueSites.ts)에 등록된 경로 이름입니다. 예를 들어 `/www/selectBbsNttView.do`에서는 `www`입니다.
- `key`, `bbsNo`(게시판 번호), `nttNo`(게시글 번호)는 각각 0부터 999999999까지의 정수입니다.
- 네 항목 중 하나라도 있으면 생성 화면에서 입력을 검사합니다. 링크를 만들려면 네 항목이 모두 필요합니다.

위 예시에서는 `https://www.knue.ac.kr/s/?~joeGJWlxyyLo`와 QR 코드가 표시됩니다. 단축 주소를 클릭하면 클립보드에 복사됩니다.

#### 유효기간 설정

```text
https://www.knue.ac.kr/s/?site=www&key=12345&bbsNo=678&nttNo=9012&expDays=30
```

`expDays`에 1부터 3650까지의 정수를 입력하세요. 생략하거나 비워 두면 만료일이 없습니다. 위 링크로 코드를 만들면 한국 시간(Asia/Seoul)으로 생성일에서 30일 뒤가 만료일입니다. 만료일 당일까지 사용할 수 있고 다음 날 0시부터 만료됩니다.

### 2. 디코딩 모드 (원본 URL로 리다이렉트)

`?` 바로 뒤에 단축 코드를 넣습니다. 코드 뒤에 `&fbclid=abc`가 붙어도 같은 글로 이동합니다.

```text
https://www.knue.ac.kr/s/?~joeGJWlxyyLo
```

위 코드를 복원하면 다음 주소로 이동합니다. 코드에 담지 않은 원본의 다른 매개변수는 복원하지 않습니다.

```text
https://www.knue.ac.kr/www/selectBbsNttView.do?key=12345&bbsNo=678&nttNo=9012
```

코드가 잘못됐거나 만료되면 오류 알림을 표시한 뒤 현재 경로에서 쿼리를 제거하고 시작 화면으로 돌아갑니다. 만료 알림은 “만료된 코드입니다.”입니다.

### 3. 배포 전 링크 일괄 검사

[일괄 검사 화면](https://www.knue.ac.kr/s/?inspect=1)을 여세요. 첫 번째 `inspect` 값이 `1`이면 다른 매개변수보다 일괄 검사가 우선합니다.

1. 한 줄에 운영 사이트의 단축 URL을 하나씩 붙여 넣으세요. `https://www.knue.ac.kr/s/?` 뒤에는 50자 이내의 코드만 허용하므로 추적 매개변수는 제거하세요.
2. 원본과 비교하려면 같은 줄에 탭을 넣고 `https://`로 시작하는 원본 주소를 적으세요. 스프레드시트에서 두 열을 그대로 복사해도 됩니다. 빈 줄은 건너뛰고 줄 번호는 유지합니다.
3. 검사 결과 표에서 복원 주소와 만료, 형식 오류, 원본 불일치 여부를 확인하세요. **문제 행만 복사**를 누르면 문제가 있는 줄의 번호, 입력값, 비교할 원본 주소, 상태, 사유만 복사됩니다. 입력을 수정하면 이전 결과는 사라집니다.

쿼리 매개변수 순서를 맞춘 뒤 전체 주소를 비교합니다. 식별 매개변수가 중복되면 일치로 인정하지 않습니다. 만료된 코드도 복원할 수 있으면 주소를 표시하며 원본 불일치보다 만료 상태를 우선합니다.

검사는 브라우저 안에서만 진행합니다. 게시글로 이동하거나 접속 통계를 보내지 않으며 붙여 넣은 내용을 저장하거나 전송하지 않습니다. 게시글이 실제로 존재하는지, 내용이 맞는지, 수신자에게 열람 권한이 있는지는 별도로 확인하세요.

---

## 배포 및 운영

### 정적 사이트 배포

`dist/`의 내용을 HTTPS를 지원하는 정적 호스팅에 올리세요. Vite의 기준 경로는 상대 경로(`./`)입니다. 생성 화면은 현재 사이트 주소와 경로를 사용해 단축 URL을 만듭니다. 일괄 검사에 사용할 운영 링크는 `https://www.knue.ac.kr/s/`에서 생성하세요.

### 보안 고려사항

`index.html`의 콘텐츠 보안 정책(CSP)은 같은 출처의 스크립트만 허용합니다. 스타일과 글꼴은 jsDelivr에서도 불러올 수 있으며 외부 연결은 정책에 지정한 Umami와 jsDelivr 경로에 허용합니다.

### 모니터링

전역 오류와 처리하지 않은 Promise 거부는 브라우저 콘솔에서 확인할 수 있습니다. 게시글로 이동할 때는 접속 통계를 위해 단축 코드를 Umami Cloud로 보냅니다. 통계 전송에 실패해도 이동합니다.

---

## 기술 스택

- 화면과 스타일 — TypeScript, CSS, Pretendard
- 개발 및 빌드 — Bun, Vite
- 테스트 — Vitest, jsdom
- 주소 변환과 QR 코드 생성 — `sqids`, `qrcode`

## 기여

GitHub 이슈나 풀 리퀘스트로 참여할 수 있습니다. 아직 시작하지 않은 작업은 `task-queue` 라벨이 붙은 이슈에서 확인하세요.

### 개발 가이드라인

1. ESLint와 Prettier 규칙을 따르고 주요 함수의 사용법은 JSDoc으로 설명하세요.
2. 새 기능에는 테스트를 추가하고 외부 입력을 검증하세요.
3. 기존 단축 링크가 계속 작동하도록 사이트 ID는 바꾸지 말고 새 항목만 추가하세요.

### 라이선스

ISC License
