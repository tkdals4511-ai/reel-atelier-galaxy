/* REEL ATELIER v2.4 · simple on-device creation workflow.
   All videos remain on the phone. The advanced editor and saved projects are retained.
   Instagram handles are navigation only: a public URL is not a video file. */
'use strict';
(function(){
  const main=document.querySelector('main.workspace');
  if(!main || !window.REEL_ATELIER_DIRECTOR) return;
  const $q=id=>document.getElementById(id);
  const oldChildren=[...main.children];
  const advanced=document.createElement('div');advanced.id='legacyWorkspace';advanced.className='q-legacy';
  oldChildren.forEach(node=>advanced.appendChild(node));
  main.appendChild(advanced);
  main.insertAdjacentHTML('afterbegin',[
    '<section id="quickStudio" class="q-studio" aria-label="간편 릴스 자동 제작">',
      '<div class="q-heading"><div><p class="q-kicker">REEL ATELIER · SMART STUDIO</p><h1>예시만 골라주세요.<br><em>제작은 AI가 돕겠습니다.</em></h1><p>필요한 사진·영상만 요청하고, 나머지는 자동으로 준비합니다.</p></div><span class="q-spark" aria-hidden="true">✦</span></div>',
      '<div class="q-steps" aria-label="제작 진행"><span id="qStepOne" class="active">01 참고 릴스</span><span id="qStepTwo">02 필요한 자료</span><span id="qStepThree">03 완성하기</span></div>',
      '<section class="q-card q-start" id="qStart"><div class="q-card-heading"><span class="q-label">STEP 01</span><h2>어떤 릴스를 만들까요?</h2><p>예시 릴스 파일 하나면 분석을 자동으로 시작합니다.</p></div>',
        '<label class="q-primary q-upload">＋ 예시 릴스 가져오기<input type="file" id="qReferenceFile" accept="video/*" hidden></label>',
        '<details class="q-instagram"><summary>인스타그램에서 예시 찾기 <span>↗</span></summary>',
          '<p>인스타그램 계정이나 릴스 주소를 입력하면 해당 페이지를 열어드립니다.</p>',
          '<div class="q-inline"><input type="text" id="qInstagram" inputmode="url" spellcheck="false" placeholder="@계정아이디 또는 릴스 링크" aria-label="인스타그램 아이디 또는 링크"><button type="button" id="qInstagramOpen">찾기</button></div>',
          '<p class="q-quiet">인스타그램 링크만으로 영상 내용이 자동 수집되지는 않습니다. 분석하려면 사용 권한이 있는 원본 영상 파일이 필요합니다.</p>',
        '</details>',
      '</section>',
      '<div class="q-banner" id="qBanner" role="status" aria-live="polite" hidden><span class="q-spinner" id="qSpinner"></span><div><strong id="qBannerTitle">AI가 준비하고 있어요</strong><p id="qBannerText">분석을 준비 중입니다.</p></div></div>',
      '<section id="qNeedsSection" class="q-needs q-card" hidden><div class="q-card-heading"><span class="q-label">STEP 02</span><h2 id="qNeedsTitle">필요한 자료만 준비해주세요</h2><p id="qNeedsDesc">각 컷에 넣을 사진·영상을 요청합니다.</p></div>',
        '<div id="qNeedsList" class="q-needs-list"></div>',
        '<label class="q-secondary q-upload q-bulk">＋ 사진·영상 한 번에 올리기<input id="qBulkAssets" type="file" accept="image/*,video/*" multiple hidden></label>',
        '<input id="qShotAsset" type="file" accept="image/*,video/*" hidden>',
        '<div class="q-small-status" id="qNeedsStatus"></div>',
      '</section>',
      '<section id="qFinish" class="q-finish q-card" hidden><div class="q-card-heading"><span class="q-label">STEP 03</span><h2>내 릴스 미리보기</h2><p>AI가 재구성한 결과를 보고 마음에 들면 저장하세요.</p></div>',
        '<div id="qPreviewHost" class="q-preview-host"></div>',
        '<div class="q-quality"><label for="qQuality">영상 품질</label><select id="qQuality"><option value="720">안정적 · HD</option><option value="1080">고화질 · FHD</option></select></div>',
        '<button type="button" class="q-primary" id="qMakeReel">릴스 만들기 <span>→</span></button>',
        '<div class="q-small-status" id="qExportMessage" aria-live="polite"></div><div id="qExportHost"></div>',
      '</section>',
      '<div class="q-tools"><details id="qTextChange" class="q-text-tools"><summary>자막이나 문구 바꾸기</summary><p>예: 1번 컷 자막을 ‘운동은 정확하게’로</p><div class="q-inline"><input id="qTextInput" placeholder="어떻게 바꿀까요?"><button type="button" id="qTextApply">적용</button></div><p id="qTextResponse" class="q-quiet"></p></details>',
        '<button type="button" class="q-advanced-toggle" id="qAdvancedToggle" aria-expanded="false">세부 편집·설정 <span>⌄</span></button></div>',
      '<div class="q-footnote">사용료 0원 · 휴대폰 안에서 처리 · 기존 작업 자동 보관</div>',
    '</section>'
  ].join(''));
  document.body.classList.add('q-mode');
  const wrap=document.querySelector('.reelWrap');
  if(wrap) $q('qPreviewHost').appendChild(wrap);
  const link=document.getElementById('downloadLink');
  if(link) $q('qExportHost').appendChild(link);
  const prog=document.getElementById('exportProgress');
  if(prog) $q('qExportHost').prepend(prog);
  let activeShot=null;
  let working=false;
  let renderPending=false;
  let lastRenderKey='';
  let progressMirror=null;
  const safe=x=>escapeHTML(String(x==null?'':x));
  function reasonFor(scene){
    const type=window.REEL_ATELIER_DIRECTOR.guidedType(scene);
    const info=SHOT_TYPES[type]||SHOT_TYPES.unknown;
    let desc=(scene.aiNeedType===type && scene.aiNeed) || info.need;
    return {type,info,desc,manual:!!scene.shotTypeManual};
  }
  function missingFor(scene){
    const {type}=reasonFor(scene);
    return type!=='text' && !assetById(scene.assetId);
  }
  function needs(){
    return state.scenes.map((scene,index)=>({scene,index})).filter(x=>missingFor(x.scene));
  }
  function renderCards(list){
    return list.map(({scene,index})=>{
      const info=reasonFor(scene);
      const thumb=scene.refThumb ? '<img loading="lazy" src="'+scene.refThumb+'" alt="참고 영상 '+(index+1)+'번 컷">' : '<div class="q-thumb-placeholder">✦</div>';
      const media=info.info.media==='video'?'동영상':info.info.media==='image'?'사진':'사진 또는 동영상';
      const label=info.info.label;
      const canEdit=info.type==='unknown';
      const options=Object.keys(SHOT_TYPES).map(key=>'<option value="'+safe(key)+'" '+(key===info.type?'selected':'')+'>'+safe(SHOT_TYPES[key].label)+'</option>').join('');
      return '<article class="q-need" data-q-scene="'+safe(scene.id)+'"><div class="q-need-top"><div class="q-thumb">'+thumb+'</div><div class="q-need-description"><span class="q-cut-tag">'+(index+1)+'번 컷 · '+Number(scene.duration||0).toFixed(1)+'초 · '+media+'</span><strong>'+safe(label)+'</strong><p>'+safe(info.desc)+'</p></div></div>'+
        (canEdit?'<label class="q-category-label">AI가 내용을 확신하지 못했습니다. 장면 유형 선택<select class="q-category" data-q-type="'+safe(scene.id)+'">'+options+'</select></label>':'<button class="q-category-link" type="button" data-q-reclassify="'+safe(scene.id)+'">내용이 다르게 인식됐나요?</button><div class="q-category-box" id="category-'+safe(scene.id)+'" hidden><select class="q-category" data-q-type="'+safe(scene.id)+'">'+options+'</select></div>')+
        '<button class="q-item-upload" data-q-upload="'+safe(scene.id)+'" type="button">＋ '+media+' 올리기</button></article>';
    }).join('');
  }
  function statusNote(){
    const raw=$q('aiDirectorProgress')?.textContent||'';
    if(!state.ref) return '';
    if(!state.analysis) return raw || '영상 구조를 파악하고 있습니다.';
    return raw || 'AI가 필요한 자료를 판단하고 있습니다.';
  }
  function scheduled(){
    if(renderPending) return;
    renderPending=true;
    requestAnimationFrame(()=>{renderPending=false;renderQuick();});
  }
  function renderQuick(){
    const hasRef=!!state.ref;
    const analyzed=!!state.analysis;
    const pending=analyzed?needs():[];
    const done=analyzed&&!pending.length;
    const scenes=state.scenes.length;
    $q('qStart').hidden=hasRef;
    $q('qNeedsSection').hidden=!analyzed;
    $q('qFinish').hidden=!done;
    $q('qStepOne').classList.toggle('active',!hasRef);
    $q('qStepTwo').classList.toggle('active',hasRef&&!done);
    $q('qStepThree').classList.toggle('active',done);
    $q('qTextChange').hidden=!analyzed;
    $q('qBanner').hidden=!hasRef;
    if(hasRef){
      const running=window.REEL_ATELIER_DIRECTOR.getStatus().running;
      const title=running?'AI가 영상 내용을 분석하고 있습니다':!analyzed?'영상 구조를 분석하고 있습니다':done?'촬영 자료 준비 완료':'부족한 자료가 있습니다';
      const msg=running?statusNote():!analyzed?'갤럭시에서 예시 릴스 장면을 확인하고 있어요.':done?scenes+'개 컷을 준비했습니다. 미리보기를 확인하세요.':pending.length+'개 컷의 자료가 더 필요합니다.';
      $q('qBannerTitle').textContent=title;
      $q('qBannerText').textContent=msg;
      $q('qSpinner').hidden=!running&&!working;
      $q('qBanner').classList.toggle('success',done);
    }
    if(analyzed){
      const key=state.scenes.map(s=>[s.id,s.assetId,s.shotTypeManual,s.refOCR,s.refVision,s.aiNeed,s.aiSemantic?.type].join(':')).join('|');
      if(key!==lastRenderKey){
        lastRenderKey=key;
        $q('qNeedsList').innerHTML=pending.length ? renderCards(pending) : '<div class="q-all-ready"><strong>✓ 모든 컷 준비 완료</strong><p>사진·영상이 각 컷에 연결됐습니다. 미리보기에서 확인하세요.</p></div>';
      }
      $q('qNeedsTitle').textContent=pending.length?'필요한 자료 '+pending.length+'개만 올려주세요':'모든 자료가 준비됐어요';
      $q('qNeedsDesc').textContent=pending.length?'예시의 컷에 맞게 요청합니다. 맞는 자료가 없다면 직접 촬영해 올려주세요.':'자료를 바꾸고 싶으면 세부 편집에서 수정할 수 있어요.';
      $q('qNeedsStatus').textContent=(scenes-pending.length)+'/'+scenes+'개 컷 준비 · 저장은 갤럭시에서 자동 진행';
    }
    if(progressMirror!==$('exportStatus')?.textContent){
      progressMirror=$('exportStatus')?.textContent;
      $q('qExportMessage').textContent=progressMirror||'';
    }
  }
  async function importReference(file){
    if(!file)return;
    working=true;
    $q('qBanner').hidden=false;
    $q('qBannerTitle').textContent='참고 릴스를 분석하고 있습니다';
    $q('qBannerText').textContent='영상 컷을 나누고, 장면의 내용·글자·대사를 확인합니다.';
    $q('qSpinner').hidden=false;
    try{
      await setReference(file);
      renderQuick();
      await window.REEL_ATELIER_DIRECTOR.run();
      if(!state.analysis) throw Error('영상 분석이 완료되지 않았습니다. 다른 동영상 파일을 사용해주세요.');
      renderQuick();
      $q('qNeedsSection').scrollIntoView({behavior:'smooth',block:'start'});
    }catch(err){
      console.error(err);
      $q('qBannerTitle').textContent='분석을 완료하지 못했습니다';
      $q('qBannerText').textContent=err.message||'다른 MP4 파일을 사용해주세요.';
    }finally{working=false;renderQuick();}
  }
  $q('qReferenceFile').addEventListener('change',async e=>{const f=e.target.files?.[0];e.target.value='';await importReference(f);});
  $q('qInstagramOpen').addEventListener('click',()=>{
    const raw=$q('qInstagram').value.trim();
    if(!raw)return $q('qInstagram').focus();
    let url='';
    if(/^https?:\/\//i.test(raw)){
      try{const u=new URL(raw);if(!/^(www\.)?instagram\.com$/.test(u.hostname))throw Error('인스타그램 주소만 입력해주세요.');url=u.href;}catch(e){alert('인스타그램 주소를 확인해주세요.');return;}
    }else{
      const name=raw.replace(/^@/,'').replace(/^instagram\.com\//i,'').replace(/\/+$/,'');
      if(!/^[A-Za-z0-9_.]{1,30}$/.test(name)){alert('인스타그램 아이디를 확인해주세요.');return;}
      url='https://www.instagram.com/'+encodeURIComponent(name)+'/reels/';
    }
    window.open(url,'_blank','noopener,noreferrer');
  });
  $q('qNeedsList').addEventListener('click',e=>{
    const upload=e.target.closest('[data-q-upload]');if(upload){
      activeShot=upload.dataset.qUpload;
      const scene=state.scenes.find(s=>s.id===activeShot);if(!scene)return;
      const media=reasonFor(scene).info.media;
      $q('qShotAsset').accept=media==='image'?'image/*':media==='video'?'video/*':'image/*,video/*';
      $q('qShotAsset').click();return;
    }
    const change=e.target.closest('[data-q-reclassify]');
    if(change){const target=$q('category-'+change.dataset.qReclassify);if(target)target.hidden=!target.hidden;}
  });
  $q('qNeedsList').addEventListener('change',e=>{
    const sel=e.target.closest('[data-q-type]');if(!sel||!SHOT_TYPES[sel.value])return;
    const scene=state.scenes.find(s=>s.id===sel.dataset.qType);if(!scene)return;
    scene.shotTypeManual=sel.value;
    scene.shotNote=SHOT_TYPES[sel.value].need;
    renderAll();autosave();scheduled();
  });
  $q('qShotAsset').addEventListener('change',async e=>{
    const file=e.target.files?.[0],id=activeShot;
    activeShot=null;e.target.value='';
    if(!file||!id)return;
    const scene=state.scenes.find(s=>s.id===id);if(!scene)return;
    const n=state.assets.length;
    const media=reasonFor(scene).info.media;
    if(media==='video'&&!file.type.startsWith('video/') || media==='image'&&!file.type.startsWith('image/')){
      alert('이 컷에 필요한 자료 형식과 다릅니다. 다른 파일을 선택해주세요.');return;
    }
    try{
      await addAssets([file]);
      const asset=state.assets[n];if(!asset)throw Error('파일을 추가할 수 없습니다.');
      scene.assetId=asset.id;renderAll();autosave();scheduled();
    }catch(err){alert('파일 저장 중 오류: '+err.message);}
  });
  $q('qBulkAssets').addEventListener('change',async e=>{
    const files=[...e.target.files];e.target.value='';
    if(!files.length)return;
    try{await addAssets(files);await window.REEL_ATELIER_DIRECTOR.autofill();scheduled();}
    catch(err){$q('qNeedsStatus').textContent='자동 배치 오류: '+err.message;}
  });
  $q('qAdvancedToggle').addEventListener('click',()=>{
    const open=advanced.classList.toggle('is-open');
    $q('qAdvancedToggle').setAttribute('aria-expanded',String(open));
    $q('qAdvancedToggle').innerHTML=open?'세부 편집 닫기 <span>⌃</span>':'세부 편집·설정 <span>⌄</span>';
    if(open)advanced.scrollIntoView({behavior:'smooth',block:'start'});
  });
  $q('qTextApply').addEventListener('click',()=>{
    const command=$q('qTextInput').value.trim();if(!command)return;
    $('commandInput').value=command;$('applyCommand').click();
    $q('qTextResponse').textContent=$('commandResult').textContent||'자막 수정 설정을 확인해주세요.';
    scheduled();
  });
  $q('qQuality').addEventListener('change',()=>$('resolution').value=$q('qQuality').value);
  $q('qMakeReel').addEventListener('click',()=>{
    if(needs().length){$q('qNeedsSection').scrollIntoView({behavior:'smooth'});return;}
    $('resolution').value=$q('qQuality').value;
    $('exportButton').click();
    scheduled();
  });
  const observed=$q('aiDirectorProgress');
  if(observed)new MutationObserver(scheduled).observe(observed,{subtree:true,childList:true,characterData:true,attributes:true});
  const exported=$('exportStatus');
  if(exported)new MutationObserver(scheduled).observe(exported,{subtree:true,childList:true,characterData:true});
  const originalRenderAll=renderAll;
  renderAll=function(){const result=originalRenderAll.apply(this,arguments);scheduled();return result;};
  const originalRenderAnalysis=renderAnalysis;
  renderAnalysis=function(){const result=originalRenderAnalysis.apply(this,arguments);scheduled();return result;};
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)scheduled();});
  $q('qQuality').value=$('resolution').value==='1080'?'1080':'720';
  scheduled();
  window.REEL_ATELIER_QUICK={render:renderQuick,needs:()=>needs().map(x=>({index:x.index+1,type:reasonFor(x.scene).type})),importReference};
})();