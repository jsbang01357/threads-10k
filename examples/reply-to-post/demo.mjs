// 공개 홈의 실제 화면을 파일 한 장으로 만든다. 데이터와 계정 연결은 넣지 않는다.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = file => readFileSync(new URL('../../web/'+file,import.meta.url),'utf8');
const icon = 'data:image/png;base64,' + readFileSync(new URL('../../web/icon-180.png',import.meta.url)).toString('base64');
const js = ['cards.mjs','harvest.mjs','explore.js'].map(read).join('\n').replace(/^import .*$/gm,'').replace(/^export /gm,'');
const html = read('explore.html').replace('<html lang="ko">','<html lang="ko" data-offline>')
  .replaceAll('/icon-180.png',icon).replace(/<nav>.*?<\/nav>/,'').replace(/<a class="login".*?<\/a>/,'')
  .replace('<link rel="stylesheet" href="/explore.css">',()=>'<style>'+read('explore.css')+' .pair{grid-template-columns:1fr}</style>')
  .replace('<script type="module" src="/explore.js"></script>',()=>'<script type="module">'+js+'</script>');
const name=resolve('threads-demo.html');
writeFileSync(name,html);
console.log('Open '+name);
