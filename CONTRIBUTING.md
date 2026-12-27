# Contributing

Use Node.js 22.15+ and run `npm test`, `npm run demo`, and `npm run ideas`. These commands work locally without any API keys or external accounts.

- If you change the [SDK](sdk/README.md), also run `npm run sdk:test`. Keep pure analytics modules in `web/` and TypeScript declarations in `sdk/`.
- For [reply classification](web/harvest.mjs), add synthetic fixtures and expected buckets to `tests/discovery.test.mjs` (include both false-positive and missed-case examples when possible).
- Keep the [public writing home](web/explore.js) bilingual (English & Korean) and verify layouts at 320 px width without overlapping text or buttons.
- App text is written in Korean in the code and wrapped in `_`. When you add or change it, add the English to [web/en.js](web/en.js). `npm test` reports anything missing.
- Never include usernames or raw post/reply text in shareable [audience network](web/analytics.mjs) aggregates. Keep tests covering the unauthenticated boundary vs. private APIs.
- Never attach real account exports, tokens, OAuth URLs, usernames, personal databases, or private configs to issues or pull requests. Reproduce bugs with synthetic fixtures.

---

## 기여하기 (한국어)

Node.js 22.15 이상에서 `npm test`, `npm run demo`, `npm run ideas`를 실행하세요. 이 세 명령에는 외부 계정이나 실제 자료가 필요 없습니다.

- [SDK](sdk/README.md)를 바꾸면 `npm run sdk:test`로 설치 예제도 확인하세요. 순수 분석 모듈은 `web/`에서 고치고 타입 선언은 `sdk/`에서 관리합니다.
- [댓글 분류](web/harvest.mjs)는 가상 댓글과 기대하는 갈래를 `tests/discovery.test.mjs`에 추가해 주세요. 오탐과 누락을 한 쌍으로 주면 도움이 됩니다.
- [공개 홈](web/explore.js)에는 영어와 한국어를 함께 넣습니다. 320px에서도 버튼과 글이 겹치지 않는지 확인해 주세요.
- 앱의 글은 코드에 한국어로 적고 `_`로 감쌉니다. 새로 쓰거나 고치면 [web/en.js](web/en.js)에 영어도 넣어 주세요. 빠진 것은 `npm test`가 알려 줍니다.
- [관계망](web/analytics.mjs)의 공유 데이터에는 계정 이름과 원문을 넣지 않습니다. 로그인 전 화면과 개인용 API의 경계를 테스트하세요.
- 실제 기록, 토큰, 인증 주소, 사용자명, 개인 DB와 설정은 이슈나 PR에 첨부하지 마세요. 제보에는 가상 자료로 재현하는 단계와 기대 결과를 적어 주세요.
