/* REEL ATELIER v3.0 — three-action reel maker.
   Previous editing engine and projects remain available internally. */
'use strict';
(function(){
 const main=document.querySelector('main.workspace');
 const director=window.REEL_ATELIER_DIRECTOR,brand=window.REEL_ATELIER_BRAND;
 const types=window.REEL_ATELIER_SHOT_TYPES||{};
 if(!main||!director||!brand)return;
 const get=id=>document.getElementById(id),safe=s=>escapeHTML(String(s??''));
 const legacy=document.createElement('div');legacy.id='v3Internal';legacy.setAttribute('aria-hidden','true');
 [...main.children].forEach(child=>legacy.appendChild(child));
 main.appendChild(legacy);
 const studio=document.createElement('section');studio.id='v3Studio';studio.className='v3-studio';
 main.insertBefore(studio,legacy);
 studio.innerHTML=[
 '<div class="v3-head"><p class="v3-overline">REEL ATELIER <span>✦</span> GALAXY</p>',
 '<h1>예시만 보여주세요.<em>제작은 AI가 돕습니다.</em></h1>',
 '<p>필요한 자료만 올리면, 늘 같은 분위기의 릴스로 완성합니다.</p></div>',
 '<section class="v3-pane"><span class="v3-num">01</span><div class="v3-body">',
 '<h2>예시 릴스 올리기</h2><p id="v3RefStatus" class="v3-sub">예시 영상 파일을 선택하면 내용을 자동 분석합니다.</p>',
 '<label class="v3-main-action">＋ 예시 릴스 선택<input type="file" id="v3RefInput" accept="video/*" hidden></label>',
 '</div></section>',
 '<div id="v3Loading" class="v3-loading" role="status" aria-live="polite" hidden><span class="v3-pulse"></span><div><strong>AI가 영상을 살펴보고 있어요</strong><p id="v3LoadingText">내용과 컷을 분석합니다.</p></div></div>',
 '<section class="v3-pane"><span class="v3-num">02</span><div class="v3-body">',
 '<h2>필요한 자료 올리기</h2><p id="v3MaterialStatus" class="v3-sub">예시 릴스의 필요한 자료만 요청합니다.</p>',
 '<div id="v3NeedList" class="v3-needs"></div>',
 '<label class="v3-secondary-action">＋ 내 사진·영상 한 번에 올리기<input id="v3BatchInput" type="file" accept="image/*,video/*" multiple hidden></label>',
 '<input id="v3SingleInput" type="file" accept="image/*,video/*" hidden><p id="v3MaterialFeedback" class="v3-feedback" aria-live="polite"></p>',
 '</div></section>',
 '<section class="v3-pane"><span class="v3-num">03</span><div class="v3-body">',
 '<h2>수정 요청 또는 생성하기</h2>',
 '<textarea id="v3Command" rows="2" class="v3-command" placeholder="수정할 내용이 있을 때만 입력하세요.&#10;예: 전체 분위기를 더 밝게"></textarea>',
 '<button class="v3-apply" id="v3Apply" type="button">수정 요청 적용</button>',
 '<p id="v3CommandFeedback" class="v3-feedback" aria-live="polite"></p>',
 '<div id="v3PreviewSection" class="v3-preview" hidden><div id="v3PreviewSlot"></div></div>',
 '<button class="v3-generate" id="v3Generate" type="button" disabled>예시 릴스를 올려주세요</button>',
 '<p id="v3OutputStatus" class="v3-feedback" aria-live="polite"></p>',
 '<div id="v3DownloadArea" class="v3-download"><div id="v3OutputSlot"></div>',
 '<a id="v3Cover" class="v3-cover" download="REEL_ATELIER_COVER.png" hidden>표지 이미지 저장</a></div>',
 '</div></section>',
 '<p class="v3-foot">SIGNATURE STYLE · 시그니처 디자인 자동 적용</p>'
 ].join('');
 document.body.classList.add('v3-mode');
 const videoPreview=document.querySelector('.reelWrap');
 if(videoPreview)get('v3PreviewSlot').appendChild(videoPreview);
 const dl=get('downloadLink');if(dl)get('v3OutputSlot').appendChild(dl);
 const pg=get('exportProgress');if(pg)get('v3OutputSlot').prepend(pg);
 let processing=false,batching=false,currentShot=null,coverURL=null,lastCardKey='',queued=false;
 function outstanding(){return state.analysis?director.getRequests():[];}
 function isReady(){
  return !!state.analysis && outstanding().length===0 &&
    (state.scenes.some(s=>!!assetById(s.assetId)) || state.scenes.every(s=>director.guidedType(s)==='text'));
 }
 function renderCards(requests){
  return requests.map(r=>{
   const scene=state.scenes.find(s=>s.id===r.id);if(!scene)return '';
   const thumb=scene.refThumb?'<img src="'+scene.refThumb+'" alt="참고 컷 '+r.number+'">':'<div class="v3-no-thumb">✦</div>';
   const name=types[r.type]?.label||'내용 확인 필요';
   const options=Object.keys(types).map(t=>'<option value="'+safe(t)+'"'+(t===r.type?' selected':'')+'>'+safe(types[t].label)+'</option>').join('');
   return '<article class="v3-need" data-v3-scene="'+safe(r.id)+'"><div class="v3-need-row"><div class="v3-thumb">'+thumb+'</div>'+
    '<div class="v3-need-description"><span>'+r.number+'번 컷 · '+safe(r.kind||'사진 또는 영상')+'</span><strong>'+safe(r.need)+'</strong></div></div>'+
    '<button class="v3-upload-cut" type="button" data-v3-upload="'+safe(r.id)+'">＋ 이 컷에 올리기</button>'+
    (r.type==='unknown'?'<details class="v3-unknown"><summary>AI가 장면을 정확히 모르겠어요 · 종류 지정</summary><select data-v3-type="'+safe(r.id)+'">'+options+'</select></details>':'')+
    '</article>';
  }).join('');
 }
 function render(){
  const hasRef=!!state.ref,analyzed=!!state.analysis,run=director.getStatus().running;
  const busy=processing||batching||run,missing=outstanding(),ready=isReady();
  get('v3RefStatus').textContent=hasRef?'✓ '+state.ref.name:'예시 영상 파일을 선택하면 내용을 자동 분석합니다.';
  get('v3Loading').hidden=!hasRef||(!busy&&analyzed);
  if(hasRef)get('v3LoadingText').textContent=get('aiDirectorProgress')?.textContent||'장면을 분석하고 있어요.';
  get('v3MaterialStatus').textContent=!hasRef?'예시 릴스의 필요한 자료만 요청합니다.':
    !analyzed?'AI 분석을 진행하고 있습니다.':
    missing.length?missing.length+'개 장면에 사진 또는 영상이 더 필요합니다.':
    ready?'✓ 모든 자료가 준비됐습니다.':'영상용 사진이나 영상을 올려주세요.';
  const key=JSON.stringify({analyzed,missing:missing.map(r=>[r.id,r.type,r.kind,r.need]),s:state.scenes.map(s=>[s.id,s.assetId,s.shotTypeManual])});
  if(key!==lastCardKey){
   lastCardKey=key;
   get('v3NeedList').innerHTML=!analyzed?'':missing.length?renderCards(missing):
    '<div class="v3-all-set">✓ 필요한 자료가 모두 준비됐습니다.</div>';
  }
  get('v3PreviewSection').hidden=!ready;
  const gen=get('v3Generate');gen.disabled=!ready||busy||state.exporting;
  gen.textContent=state.exporting?'릴스 생성 중…':!hasRef?'예시 릴스를 올려주세요':
   !analyzed?'AI 분석 중…':!ready?'필요한 자료를 올려주세요':'✦ 릴스 생성하기';
  get('v3OutputStatus').textContent=get('exportStatus')?.textContent||'';
 }
 function queue(){
  if(queued)return;queued=true;
  requestAnimationFrame(()=>{queued=false;render();});
 }
 function refreshBrand(){brand.apply();renderAll();autosave();}
 async function importReference(file){
  if(!file)return;
  if(!(file.type||'').startsWith('video/')){get('v3MaterialFeedback').textContent='영상 파일을 선택해주세요.';return;}
  if(processing)return;
  processing=true;get('v3MaterialFeedback').textContent='';
  get('v3Cover').hidden=true;
  if(coverURL){URL.revokeObjectURL(coverURL);coverURL=null;}
  brand.clearTitle();queue();
  try{
   await setReference(file);
   await director.run();
   if(!state.analysis)throw new Error('영상 분석을 마치지 못했습니다. MP4 동영상을 확인해주세요.');
   refreshBrand();
  }catch(e){
   console.error(e);
   get('v3MaterialFeedback').textContent='영상 분석 오류: '+e.message;
  }finally{processing=false;queue();}
 }
 get('v3RefInput').addEventListener('change',async e=>{
  const file=e.target.files?.[0];e.target.value='';await importReference(file);
 });
 get('v3NeedList').addEventListener('click',e=>{
  const btn=e.target.closest('[data-v3-upload]');if(!btn)return;
  const scene=state.scenes.find(s=>s.id===btn.dataset.v3Upload);if(!scene)return;
  currentShot=scene.id;
  const media=types[director.guidedType(scene)]?.media;
  get('v3SingleInput').accept=media==='video'?'video/*':media==='image'?'image/*':'video/*,image/*';
  get('v3SingleInput').click();
 });
 get('v3NeedList').addEventListener('change',e=>{
  const select=e.target.closest('[data-v3-type]');if(!select||!types[select.value])return;
  const scene=state.scenes.find(s=>s.id===select.dataset.v3Type);if(!scene)return;
  scene.shotTypeManual=select.value;scene.shotNote=types[select.value].need;
  renderAll();autosave();queue();
 });
 get('v3SingleInput').addEventListener('change',async e=>{
  const file=e.target.files?.[0],shot=currentShot;e.target.value='';currentShot=null;
  if(!file||!shot)return;
  const scene=state.scenes.find(s=>s.id===shot);if(!scene)return;
  const media=types[director.guidedType(scene)]?.media;
  if(media==='video'&&!file.type.startsWith('video/')||media==='image'&&!file.type.startsWith('image/')){
   get('v3MaterialFeedback').textContent='이 컷에 요청된 사진/동영상 유형과 맞지 않습니다.';return;
  }
  batching=true;
  try{
   const before=new Set(state.assets.map(a=>a.id));
   await addAssets([file]);
   const added=state.assets.find(a=>!before.has(a.id));
   if(!added)throw new Error('파일을 저장하지 못했습니다.');
   scene.assetId=added.id;
   refreshBrand();
   get('v3MaterialFeedback').textContent='✓ '+(state.scenes.indexOf(scene)+1)+'번 컷에 자료가 연결됐습니다.';
  }catch(e){get('v3MaterialFeedback').textContent='추가 실패: '+e.message;}
  finally{batching=false;queue();}
 });
 get('v3BatchInput').addEventListener('change',async e=>{
  const files=[...e.target.files];e.target.value='';if(!files.length)return;
  batching=true;get('v3MaterialFeedback').textContent='AI가 사진·영상의 내용을 비교해 배치 중입니다.';queue();
  try{
   await addAssets(files);
   await director.autofill();
   refreshBrand();
   get('v3MaterialFeedback').textContent='✓ 자동 배치했습니다. 확실하지 않은 장면만 위에 남겼습니다.';
  }catch(err){get('v3MaterialFeedback').textContent='처리 오류: '+err.message;}
  finally{batching=false;queue();}
 });
 get('v3Apply').addEventListener('click',()=>{
  const command=get('v3Command').value.trim();if(!command)return;
  let message='';
  const quoted=command.match(/[‘'“"]([^’'”"]{1,90})[’'”"]/);
  if(/(?:표지|커버)\s*(?:제목|문구)/.test(command)){
   if(quoted){brand.setTitle(quoted[1]);message='✓ 표지 제목을 바꿨습니다.';}
   else message='예: 표지 제목을 ‘운동의 기준’으로 바꿔줘';
  }else if(/(?:브랜드명|브랜드 이름|서명)/.test(command)){
   if(quoted){brand.setName(quoted[1]);message='✓ 브랜드 이름을 앞으로도 동일하게 적용합니다.';}
   else message='예: 브랜드 이름을 ‘이상민 트레이너’로 바꿔줘';
  }else if(/(?:전체|영상|릴스|분위기|톤|색감).*(?:밝게|화이트|화사하게|깨끗하게)/.test(command)){
   brand.setTheme('light');message='✓ 전체 색감을 밝은 시그니처 톤으로 맞췄습니다.';
  }else if(/(?:전체|영상|릴스|분위기|톤|색감).*(?:어둡게|고급스럽게|골드|다크|시네마)/.test(command)){
   brand.setTheme('dark');message='✓ 전체 색감을 다크 골드 시그니처 톤으로 맞췄습니다.';
  }else{
   get('commandInput').value=command;get('applyCommand').click();
   const feedback=get('commandResult')?.textContent||'';
   message=/적용 완료/.test(feedback)?'✓ '+feedback:
     '이 수정은 현재 자동 적용할 수 없습니다. 예: “2번 컷 3초로”, “전체 자막을 ‘정확한 운동’으로”, “전체 분위기 밝게”.';
  }
  refreshBrand();get('v3CommandFeedback').textContent=message;queue();
 });
 get('v3Generate').addEventListener('click',async()=>{
  if(!isReady()||processing||batching)return;
  refreshBrand();
  try{
   const data=await brand.cover();
   if(coverURL)URL.revokeObjectURL(coverURL);
   coverURL=URL.createObjectURL(data.blob);
   const cover=get('v3Cover');cover.href=coverURL;
   cover.download=data.name||'REEL_ATELIER_COVER.png';cover.hidden=false;
  }catch(err){get('v3CommandFeedback').textContent='표지 생성 오류: '+err.message+' · 영상 생성은 계속합니다.';}
  get('resolution').value='1080';
  get('exportButton').click();queue();
 });
 const output=get('exportStatus');
 if(output)new MutationObserver(queue).observe(output,{childList:true,subtree:true,characterData:true});
 const progress=get('aiDirectorProgress');
 if(progress)new MutationObserver(queue).observe(progress,{childList:true,subtree:true,characterData:true});
 const dlWatcher=get('downloadLink');
 if(dlWatcher)new MutationObserver(queue).observe(dlWatcher,{attributes:true,attributeFilter:['hidden','href']});
 const originalRenderAll=renderAll;
 renderAll=function(){const result=originalRenderAll.apply(this,arguments);queue();return result;};
 const originalRenderAnalysis=renderAnalysis;
 renderAnalysis=function(){const result=originalRenderAnalysis.apply(this,arguments);queue();return result;};
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)queue();});
 queue();
 window.REEL_ATELIER_QUICK={render,needs:outstanding,importReference};
})();