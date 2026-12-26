/**
 * Font sizing adapted from Dun-sin/Threstagram, src/utils/helper.ts (7eb44e6), MIT.
 * MIT License
 * 
 * Copyright (c) 2023 Dunsin
 * 
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 * 
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 * 
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
function startingSize(text) {
  const length = [...text].length;
  // 4:5 원본의 비율을 유지하고, 한글과 줄바꿈 폭을 실제로 재며 한 번 더 맞춘다.
  const scale = length <= 40 ? 2 : length <= 290 ? 1.9 - length / 290 : length >= 340 ? .55 : 290 / length;
  return Math.max(32, Math.round(40 * scale));
}

const palette = [['#163daa','#385de7','#dce6ff'],['#2c1948','#70368a','#f2d9ff'],['#092e31','#006853','#bcf7df']];
const font = (px,weight=600) => weight+' '+px+'px -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo",sans-serif';

function surface(theme) {
  const [base,accent,muted] = palette[theme] || palette[0];
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d'), bg = ctx.createLinearGradient(0,0,1080,1350);
  bg.addColorStop(0,base); bg.addColorStop(1,accent);
  ctx.fillStyle=bg; ctx.fillRect(0,0,1080,1350);
  const write = (str,x,y,size,weight=600,color='#fff') => {
    ctx.fillStyle=color; ctx.font=font(size,weight); ctx.fillText(str,x,y,932);
  };
  write('Threads 10k',72,112,46,750);
  ctx.fillStyle=muted; ctx.fillRect(72,166,936,2);
  return { canvas,ctx,write,muted };
}

export function reunionCard({ start,end,total,returning },theme=0,en=false) {
  const {canvas,ctx,write,muted}=surface(theme);
  ctx.textAlign='right';
  write(start+' — '+end,1008,109,31,500,muted);
  ctx.textAlign='center';
  write(en?'Where did we first meet?':'우리, 처음에 무슨 얘기 했더라?',540,285,54,700);
  // 집계치만으로 고리를 그린다. 큰 계정은 비율에 맞춰 600점으로 축소한다.
  const count=Math.min(600,total), active=Math.round(returning*count/total);
  for(let i=0;i<count;i++){
    const radius=Math.sqrt(146**2+(348**2-146**2)*(i+.5)/count), angle=i*2.39996323;
    ctx.fillStyle=i<active?'#fff':'#ffffff54';
    ctx.beginPath();
    ctx.arc(540+radius*Math.cos(angle),682+radius*Math.sin(angle),Math.min(19,205/Math.sqrt(count))*(i < active ? .92 : .62),0,2*Math.PI);
    ctx.fill();
  }
  write(String(returning),540,697,returning>=1000?74:108,750);
  write(en?'met again':'다시 만난 계정',540,759,33,550,muted);
  write(en?'Across days and posts':'다른 날, 다른 글에서 다시 만났어요',540,1154,46,700);
  write(en?'From '+total+' accounts in collected replies':'수집한 댓글의 작성 계정 '+total+'개 기준',540,1241,34,500,muted);
  return canvas;
}

export function draftCard(text, theme=0, en=false) {
  const {canvas,ctx,write,muted}=surface(theme);
  ctx.textAlign='right'; write(en?'DRAFT':'발행 전',1008,110,34,600,muted); ctx.textAlign='left';
  const segments = new Intl.Segmenter(undefined,{granularity:'grapheme'});
  for(let px=startingSize(text);px>=28;px-=2){
    ctx.font=font(px);
    const lines=[];
    for(const paragraph of text.split('\n')){
      let line='';
      for(const {segment} of segments.segment(paragraph)){
        if(line && ctx.measureText(line+segment).width>918) { lines.push(line); line=''; }
        line+=segment;
      }
      lines.push(line);
    }
    if(lines.length*px*1.52>970) continue;
    lines.forEach((line,i)=>write(line,80,730+(i-(lines.length-1)/2)*px*1.52,px));
    write(en?'From a reply':'댓글에서 건진 한 편',80,1251,34,550,muted);
    return canvas;
  }
  return null;
}
