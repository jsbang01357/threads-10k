# 기여하기

Node.js 22.15 이상에서 `npm test`, `npm run demo`, `npm run ideas`를 실행하세요. 이 세 명령에는 외부 계정이나 실제 자료가 필요 없습니다.

- [SDK](sdk/README.md)를 바꾸면 `npm run sdk:test`로 설치 예제도 확인하세요. 순수 분석 모듈은 web에서 고치고 타입 선언은 sdk에서 관리합니다.
- [댓글 분류](web/harvest.mjs)는 가상 댓글과 기대하는 갈래를 tests/discovery.test.mjs에 추가해 주세요. 오탐과 누락을 한 쌍으로 주면 도움이 됩니다.
- [공개 홈](web/explore.js)에는 한국어와 영어를 함께 넣습니다. 320px에서도 버튼과 글이 겹치지 않는지 확인해 주세요.
- [관계망](web/analytics.mjs)의 공유 데이터에는 계정 이름과 원문을 넣지 않습니다. 로그인 전 화면과 개인용 API의 경계를 테스트하세요.
- 실제 기록, 토큰, 인증 주소, 사용자명, 개인 DB와 설정은 이슈나 PR에 첨부하지 마세요. 제보에는 가상 자료로 재현하는 단계와 기대 결과를 적어 주세요.

## Contributing

Use Node.js 22.15+ and run `npm test`, `npm run demo` and `npm run ideas`. These commands work without credentials. Use synthetic fixtures and include a regression test. Check both editor languages at 320 px. Keep personal records, tokens and identifiable screenshots out of issues and pull requests.
