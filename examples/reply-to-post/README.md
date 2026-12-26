# Reply to post

Run from the repository root with Node.js 22.15 or later. No npm install, remote API, credentials or account required.

```sh
npm run demo
npm run ideas
node examples/reply-to-post/index.mjs examples/reply-to-post/sample.json
```

Open the generated `threads-demo.html` locally. Switch languages with EN. The demo includes synthetic writing samples. It does not fetch trends, store text, or publish posts.

The separate CLI prints Markdown to stdout. Pass a local JSON file like [sample.json](sample.json). Each reply has a unique string ID, text and an optional nonnegative integer view count. Unknown counts stay unknown. Put your earlier posts in `previous` as strings. Keep personal inputs and outputs outside the repository.

## 내 댓글에서 글감 찾기

공통 함수 [harvest](../../web/harvest.mjs)는 짧은 인사, 중복과 기존 글에 포함된 문장을 거릅니다. 드립·경험·정보·질문 단서를 보고 서로 다른 갈래부터 고릅니다. 내용이 비슷해도 표현이 다르면 통과할 수 있습니다. 예제의 정렬 기준은 고정이고 실제 앱에서는 한국 날짜에 따라 달라집니다.

`npm run demo`는 현재 폴더의 threads-demo.html을 새로 만듭니다. 원본과 편집본을 직접 대조하고 고칠 수 있습니다. 샘플 JSON은 실제 쓰레드 내보내기 형식과 다릅니다.
