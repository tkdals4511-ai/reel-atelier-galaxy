'use strict';
(function shotGuideV22(){
'use strict';
const SHOT_TYPES={
 unknown:{label:'내용 확인 필요',media:'either',need:'예시 컷과 비슷한 구도·동작·분위기의 사진 또는 영상을 준비하세요.',how:'예시 화면을 확인하고 아래에서 장면 유형을 선택하면 준비물이 더 구체적으로 표시됩니다.'},
 coaching:{label:'운동 지도 · 레슨',media:'video',need:'회원에게 직접 운동을 지도하는 영상을 올려주세요.',how:'트레이너와 회원이 함께 보이고, 자세 교정·동작 설명·피드백하는 모습이 잘 보이는 세로 영상을 추천합니다.'},
 exercise:{label:'운동 시범 · 동작',media:'video',need:'직접 운동 동작을 수행하는 영상을 올려주세요.',how:'예시와 비슷한 운동 종류·카메라 각도·동작 속도로 촬영한 세로 영상이 좋습니다.'},
 credential:{label:'학위 · 자격증 · 교육',media:'image',need:'학위증, 자격증, 수료증 또는 교육·연구 경력을 보여주는 사진을 올려주세요.',how:'글자가 보이는 선명한 세로 사진을 추천합니다. 주민번호, 학번 등 불필요한 개인정보는 가려주세요.'},
 achievement:{label:'수상 · 경력 · 성과',media:'image',need:'상장, 수상 사진, 활동 이력 또는 성과를 보여주는 사진을 올려주세요.',how:'상이나 활동 내용을 확인할 수 있는 사진을 추천합니다.'},
 transformation:{label:'변화 · 전후 비교',media:'image',need:'변화를 보여주는 전후 비교 사진 또는 기록 이미지를 올려주세요.',how:'촬영 구도·조명이 비슷한 자료가 좋습니다. 다른 사람이 나온다면 공개 동의를 확인하세요.'},
 review:{label:'회원 후기 · 증언',media:'either',need:'회원의 후기 글 캡처 또는 후기 인터뷰 영상을 올려주세요.',how:'개인정보를 가린 실제 후기나 사용 허가를 받은 인터뷰를 사용하세요.'},
 introduction:{label:'자기소개 · 인물',media:'either',need:'본인을 소개하는 인물 사진이나 말하는 영상을 올려주세요.',how:'얼굴·표정·상반신이 보이도록 원본의 카메라 구도와 가깝게 준비하세요.'},
 facility:{label:'센터 · 공간 소개',media:'either',need:'운동 공간, 시설, 기구를 촬영한 사진이나 영상을 올려주세요.',how:'전체 분위기나 핵심 기구가 보이는 세로 자료를 추천합니다.'},
 text:{label:'제목 · 정보 카드',media:'image',need:'해당 문구를 담을 배경 사진 또는 직접 만든 정보 카드 이미지를 올려주세요.',how:'자막이 잘 보이도록 비어 있는 공간이 있는 배경을 추천합니다.'}
};
window.REEL_ATELIER_SHOT_TYPES=SHOT_TYPES;
const SHOT_PATTERNS=[
 ['credential',/(학위|졸업장|졸업증|대학원|박사|석사|학사|수료증|자격증|면허증|certificat|diploma|degree|ph\.?d\.?|master'?s|graduat|university|credential|license)/i],
 ['coaching',/(운동.{0,8}(지도|수업|교정|티칭)|자세.{0,6}(교정|지도)|회원.{0,10}(지도|운동|레슨)|개인.{0,5}(레슨|트레이닝)|트레이너.{0,8}(지도|레슨|회원)|training session|personal train|coaching|coaching a|instructing|trainer (helping|guiding)|instructor|teaching (exercise|fitness)|spotting (a|the)|helping (a|the) (client|person))/i],
 ['transformation',/(전후|변화 전|변화 후|비포.?애프터|체형.?변화|감량.?전후|before.?after|transformation|progress photo|body change)/i],
 ['achievement',/(수상|상장|우승|표창|수상경력|award|prize|trophy|medal|winner)/i],
 ['review',/(후기|리뷰|testimonial|feedback|고객.?평가|회원.?후기|수강.?후기)/i],
 ['facility',/(헬스장|피트니스.?센터|운동.?공간|체육관|내부.?전경|fitness (studio|center|centre)|gym (interior|equipment|room)|workout room|training facility)/i],
 ['exercise',/(운동.?시범|데드리프트|스쿼트|벤치.?프레스|러닝|런지|풀업|스트레칭|exercise|workout|lifting weights|weight lifting|barbell|dumbbell|squat|deadlift|push.up|treadmill|lifting a weight|performing an exercise)/i],
 ['introduction',/(소개합니다|트레이너.?소개|자기.?소개|제.?이름|프로필|about me|introduction|introducing myself|portrait|speaking to camera|talking to the camera)/i],
 ['text',/(핵심.?정리|오늘의.?주제|결론|한눈에|요약|chapter|title card|text slide|infographic)/i]
];
function sceneGuide(scene){
 const manual=scene.shotTypeManual&&SHOT_TYPES[scene.shotTypeManual];
 const content=[scene.refOCR||'',scene.refVision||''].join(' ');
 if(manual)return {type:scene.shotTypeManual,basis:'직접 선택한 장면 유형',confidence:'manual'};
 if(content.trim()){
  for(const [id,pattern] of SHOT_PATTERNS){if(pattern.test(content))return {type:id,basis:(pattern.test(scene.refOCR||'')?'화면 글자':'AI 장면 설명')+' 기반 자동 추천 · 확인 필요',confidence:'suggested'};}
 }
 return {type:'unknown',basis:content.trim()?'분석된 설명만으로 종류를 확정할 수 없습니다':'컷 분할만으로 내용은 알 수 없습니다',confidence:'unknown'};
}
window.REEL_ATELIER_SCENE_GUIDE=sceneGuide;
function shotMediaLabel(media){return media==='video'?'추천: 동영상':media==='image'?'추천: 사진':'사진 또는 동영상';}
function showSceneGuideInEditor(){
 const s=selectedScene();if(!s)return;
 const g=sceneGuide(s),type=SHOT_TYPES[g.type],old=document.getElementById('shotGuideEditor');if(old)old.remove();
 const panel=document.createElement('div');panel.id='shotGuideEditor';panel.className='shot-guide-editor';
 panel.innerHTML=`<strong>이 컷에 필요한 자료</strong><p>${escapeHTML(type.need)}</p><small>${escapeHTML(type.how)}</small><span>${escapeHTML(g.basis)}</span>`;
 const readout=document.getElementById('referenceReadout');readout?.parentNode?.insertBefore(panel,readout);
}
function makeShotCard(s,i){
 const guide=sceneGuide(s),type=SHOT_TYPES[guide.type],asset=assetById(s.assetId),opts=Object.entries(SHOT_TYPES).map(([key,v])=>`<option value="${key}" ${key===guide.type?'selected':''}>${escapeHTML(v.label)}</option>`).join('');
 const media=asset?`<span class="shot-asset-name" title="${escapeHTML(asset.name)}">✓ ${escapeHTML(asset.name)}</span>`:'<span class="shot-asset-empty">아직 이 컷에 등록된 파일이 없습니다.</span>';
 const tag=guide.confidence==='manual'?'직접 지정':guide.confidence==='suggested'?'자동 추천 · 확인 필요':'유형 직접 선택 필요';
 return `<article class="shotGuideCard" data-guide-card="${escapeHTML(s.id)}">
   <div class="shot-guide-top"><img src="${s.refThumb||''}" alt="예시 영상 ${i+1}번 컷" loading="lazy"/><div class="shot-guide-description"><div class="shot-guide-time">컷 ${i+1} · ${(s.refStart||0).toFixed(1)}초부터 · ${Number(s.duration).toFixed(1)}초</div><strong>${escapeHTML(type.label)}</strong><small>${escapeHTML(tag)}</small><p class="shot-guide-need">${escapeHTML(type.need)}</p></div></div>
   <p class="shot-guide-how">${escapeHTML(type.how)}</p>
   <div class="shot-guide-cue">판단 근거: ${escapeHTML(guide.basis)}${s.refOCR?`<span>화면 글자: ${escapeHTML(s.refOCR.slice(0,100))}</span>`:''}${s.refVision?`<span>AI 설명: ${escapeHTML(s.refVision.slice(0,110))}</span>`:''}</div>
   <label class="shot-guide-label" for="shot-type-${i}">이 장면의 종류 선택 / 수정</label>
   <select id="shot-type-${i}" class="shot-type-select" data-shot-type="${escapeHTML(s.id)}" aria-label="컷 ${i+1} 장면 유형">${opts}</select>
   <div class="shot-guide-actions"><button class="shot-upload-button" type="button" data-shot-upload="${escapeHTML(s.id)}">+ 이 컷에 ${type.media==='video'?'영상':type.media==='image'?'사진':'사진·영상'} 올리기</button><button class="shot-edit-button" type="button" data-shot-edit="${escapeHTML(s.id)}">컷 편집</button></div>
   <div class="shot-guide-assigned"><span class="shot-guide-format">${shotMediaLabel(type.media)}</span>${media}${asset?`<button class="shot-clear-button" type="button" data-shot-clear="${escapeHTML(s.id)}" aria-label="컷 ${i+1} 등록 해제">교체 취소</button>`:''}</div>
 </article>`;
}
const originalRenderAnalysis=renderAnalysis;
renderAnalysis=function(){
 originalRenderAnalysis();
 const c=document.getElementById('shotChecklist');if(!c||!state.scenes.some(s=>s.refThumb))return;
 c.classList.add('shotGuideGrid');
 c.innerHTML=state.scenes.map(makeShotCard).join('');
 const a=state.scenes.filter(s=>assetById(s.assetId)).length;
 const progress=document.getElementById('shotGuideProgress');if(progress)progress.textContent=`${a}/${state.scenes.length}개 컷에 내 자료 등록됨`;
};
const originalRenderEditor=renderEditor;
renderEditor=function(){originalRenderEditor();showSceneGuideInEditor();};
const shotInput=document.getElementById('shotAssetInput');
let activeShotId=null;
const shotList=document.getElementById('shotChecklist');
shotList.addEventListener('click',event=>{
 const upload=event.target.closest('[data-shot-upload]');
 if(upload){activeShotId=upload.dataset.shotUpload;const scene=state.scenes.find(s=>s.id===activeShotId);if(!scene)return;const type=SHOT_TYPES[sceneGuide(scene).type];shotInput.accept=type.media==='image'?'image/*':type.media==='video'?'video/*':'image/*,video/*';shotInput.click();return;}
 const edit=event.target.closest('[data-shot-edit]');if(edit){const idx=state.scenes.findIndex(s=>s.id===edit.dataset.shotEdit);if(idx<0)return;pause();state.selected=idx;renderAll();document.getElementById('editor').scrollIntoView({behavior:'smooth',block:'center'});return;}
 const clear=event.target.closest('[data-shot-clear]');if(clear){const scene=state.scenes.find(s=>s.id===clear.dataset.shotClear);if(scene){scene.assetId='';renderAll();autosave();notify('이 컷의 소재 연결을 해제했습니다. 원본 파일은 보관됩니다.');}}
});
shotList.addEventListener('change',event=>{
 const sel=event.target.closest('[data-shot-type]');if(!sel||!SHOT_TYPES[sel.value])return;
 const scene=state.scenes.find(s=>s.id===sel.dataset.shotType);if(!scene)return;
 scene.shotTypeManual=sel.value;
 if(scene.shotTypeManual){scene.shotNote=SHOT_TYPES[scene.shotTypeManual].need;}
 renderAnalysis();renderEditor();autosave();
});
shotInput.addEventListener('change',async event=>{
 const file=event.target.files?.[0],id=activeShotId;
 event.target.value='';activeShotId=null;
 if(!file||!id)return;
 const scene=state.scenes.find(s=>s.id===id);if(!scene){notify('대상 컷이 없어 업로드가 취소됐습니다.','error');return;}
 const count=state.assets.length;
 try{
  await addAssets([file]);
  const asset=state.assets[count];if(!asset){notify('소재를 추가하지 못했습니다. 파일 형식을 확인해주세요.','error');return;}
  scene.assetId=asset.id;
  renderAll();autosave();notify(`${state.scenes.indexOf(scene)+1}번 컷에 ${file.name}을(를) 등록했습니다.`);
 }catch(error){console.error(error);notify('파일 등록 실패: '+error.message,'error');}
});
const semanticButton=document.getElementById('analyzeShotContent');
semanticButton.addEventListener('click',async()=>{
 if(!state.ref||!state.scenes.some(s=>s.refThumb)){alert('먼저 예시 릴스 컷을 분석해 주세요.');return;}
 semanticButton.disabled=true;semanticButton.textContent='컷 내용을 분석 중입니다…';
 try{await runOcrAnalysis();await runVisionAnalysis();renderAll();autosave();notify('내용 분석을 시도했습니다. 추천이 불확실한 컷은 종류를 직접 선택하세요.');}
 finally{semanticButton.disabled=false;semanticButton.textContent='컷 내용 다시 분석하고 추천 업데이트';}
});
})();
