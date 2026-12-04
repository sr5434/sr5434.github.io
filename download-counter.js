(() => {
const root=document.getElementById('npm-download-counter');if(!root)return;
const value=root.querySelector('strong'),rateLabel=root.querySelector('.download-rate'),status=root.querySelector('[role=status]');
let rate=16566275/7/86400,running=false,lastCheck=0,lastPaint=0,displayed=null,day=-1,queue=[],segmentEnd=0;
let rendered='',reels=[];
function renderDigits(number,reduced){
const next=number.toLocaleString('en-US');
value.setAttribute('aria-label',next+' estimated downloads today');
if(next.length!==rendered.length){
value.replaceChildren();reels=[];
for(const ch of next){const cell=document.createElement('span');cell.setAttribute('aria-hidden','true');cell.className=ch===','?'counter-comma':'counter-digit';
if(ch===','){cell.textContent=ch;reels.push(null)}else{const strip=document.createElement('span');strip.className='counter-reel';const face=document.createElement('span');face.textContent=ch;strip.append(face);cell.append(strip);reels.push(strip)}value.append(cell)}
rendered=next;return;
}
[...next].forEach((ch,i)=>{const strip=reels[i];if(!strip)return;strip.getAnimations().forEach(a=>a.cancel());
const old=Number(rendered[i]),digit=Number(ch);strip.replaceChildren();
if(reduced||ch===rendered[i]){const face=document.createElement('span');face.textContent=ch;strip.append(face);return}
const steps=10+(digit-old+10)%10;
for(let j=0;j<=steps;j++){const face=document.createElement('span');face.textContent=String((old+j)%10);strip.append(face)}
const animation=strip.animate([{transform:'translateY(0)'},{transform:'translateY(-'+steps+'em)'}],{duration:850+(i/next.length)*220,easing:'cubic-bezier(.18,.65,.15,1)',fill:'forwards'});
animation.onfinish=()=>{animation.cancel();strip.replaceChildren();const face=document.createElement('span');face.textContent=ch;strip.append(face)};
});rendered=next;
}
function valid(d){return d?.package==='quickjs-wasi'&&Array.isArray(d.downloads)&&d.downloads.length===7&&d.downloads.every((x,i,a)=>Number.isSafeInteger(x.downloads)&&x.downloads>=0&&/^\d{4}-\d{2}-\d{2}$/.test(x.day)&&Number.isFinite(Date.parse(x.day))&&(i===0||Date.parse(x.day)-Date.parse(a[i-1].day)===86400000))}
function apply(d){rate=d.downloads.reduce((sum,x)=>sum+x.downloads,0)/7/86400;rateLabel.textContent='≈ '+rate.toFixed(1)+' downloads / second';status.textContent='7-day average · '+d.start+' to '+d.end+' · resets at 00:00 UTC';paint(true)}
function buildBursts(now){
const midnight=Math.floor(now/86400000)*86400000;
segmentEnd=Math.min(now+30000,midnight+86400000);
const target=Math.max(displayed,Math.floor((segmentEnd-midnight)/1000*rate));
let t=now,steps=[];
while(t<segmentEnd){const next=Math.min(segmentEnd,t+1500+Math.random()*3000);steps.push({at:next,weight:(next-t)*(.55+Math.random()*.9)});t=next}
const total=steps.reduce((sum,s)=>sum+s.weight,0),start=displayed;let cumulative=0;
queue=steps.map((s,i)=>{cumulative+=s.weight;return{at:s.at,count:i===steps.length-1?target:start+Math.round((target-start)*cumulative/total)}});
}
function paint(force=false){
const now=Date.now(),today=Math.floor(now/86400000);
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.classList.contains('motion-off');
if(displayed===null||today!==day||now-lastPaint>60000){day=today;displayed=Math.floor((now%86400000)/1000*rate);buildBursts(now)}
if(reduced&&!force&&now-lastPaint<60000)return;
if(reduced){displayed=Math.max(displayed,Math.floor((now%86400000)/1000*rate));buildBursts(now)}
while(queue.length&&now>=queue[0].at)displayed=queue.shift().count;
if(now>=segmentEnd)buildBursts(now);
if(force||rendered!==displayed.toLocaleString('en-US')){renderDigits(displayed,reduced);lastPaint=now}
}
try{const d=JSON.parse(localStorage.getItem('quickjs-estimate-baseline'));if(valid(d))apply(d)}catch{}
async function refresh(){if(running||document.hidden||Date.now()-lastCheck<60000)return;running=true;lastCheck=Date.now();const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);try{const r=await fetch('https://api.npmjs.org/downloads/range/last-week/quickjs-wasi',{signal:controller.signal,credentials:'omit'});if(!r.ok)throw Error();const d=await r.json();if(!valid(d))throw Error();apply(d);try{localStorage.setItem('quickjs-estimate-baseline',JSON.stringify(d))}catch{}}catch{status.textContent=status.textContent.replace(' · checking npm','')+' · cached baseline'}finally{clearTimeout(timer);running=false}}
rateLabel.textContent='≈ '+rate.toFixed(1)+' downloads / second';paint(true);refresh();setInterval(()=>{if(!document.hidden)paint()},100);setInterval(refresh,300000);document.addEventListener('visibilitychange',()=>{paint(true);refresh()});window.addEventListener('online',refresh);
})();
