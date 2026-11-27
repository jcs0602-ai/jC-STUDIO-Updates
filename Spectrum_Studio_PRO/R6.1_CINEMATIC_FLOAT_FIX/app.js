// Spectrum Studio PRO V4.1.38 R6.1 — Cinematic Floating Light visibility fix
const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
const audio = document.getElementById('audio');
const bgVideo = document.getElementById('bgVideo');
const $ = id => document.getElementById(id);

let audioCtx, analyser, source, dataArray, timeArray, bufferLength = 1024;
let bgImage = null, logoImage = null, petalImage = null, bgVideoActive = false;
let logoStoredPath = '', logoStoredName = '';
let rotation = 0, particles = [], recorder, chunks = [];
let recordingTimer = null, recordingStartTime = 0, recordingDuration = 0;
let smoothBands = [], displayBands = [], peakEnergy = 0, avgEnergy = 0.02, beat = 0, lastFrame = performance.now();
let waveBursts = [], lastBeatForWave = 0;
let musicNotes = [], lastMusicNoteSpawn = 0, speakerWooferEnergy = 0;
let subtitleCues = [], subtitleDisplayGroups = [], subtitleCueToGroup = [], subtitleFileName = '', subtitleFormat = '', lastSubtitleBounds = null;
let subtitleLayoutCache = {key:'',lines:[],widths:[],boxWidth:0};
let lastTitleBounds = null, lastSubTitleBounds = null;
let aiBgStoredPath = '', aiBgStoredDataUrl = '', aiBgStoredName = '', aiBgRegenerationCount = 0, aiBgApplied = false;
let aiLyricAnalysisCache = null, aiLyricSelectedRecommendationIndex = 0, aiLyricLastSignature = '';
let aiBgSuggestionAutoCache = '', aiBgSuggestionUserEdited = false;

const controls = ['renderMode','passBackground','autoCleanPass','spectrumLook','spectrumBeauty','noiseGate','barRoundness','spectrumOpacity','spectrumType','fftSize','freqScale','freqBalanceMode','sensitivity','autoGain','smoothing','beatPulse','bassBoost','trebleBoost','bassCut','midBoost','barCount','barWidth','lineThickness','barGap','spectrumHeight','rotationSpeed','posX','posY','specWidth','radiusBase','speakerModel','speakerScale','colorMode','glow','effectPrimary','effectSecondary','effectColorMode','effectDensity','effectSpeed','effectSize','aspectRatio','textMode','titleText','subText','titleDisplayMode','subTitleDisplayMode','titleFont','titleCustomFont','titleX','titleColor','titleStyle','titleOutlineColor','titleOutlineStrength','titleBgColor','titleBgOpacity','subTitleFont','subTitleCustomFont','subTitleFontSize','subTitleX','subTitleY','subTitleColor','subTitleStyle','subTitleOutlineColor','subTitleOutlineStrength','subTitleBgColor','subTitleBgOpacity','mainColor','subColor','exportFormat','outputResolution','outputFps','outputQuality','backgroundMode','logoMode','logoX','logoY','logoScale','logoEffectStrength','lyricsMode','fontSize','textY','subtitleFont','subtitleCustomFont','subtitleFontSize','subtitleWeight','subtitleLinesPerScreen','subtitleX','subtitleY','subtitleColor','subtitleStyle','subtitleOutlineColor','subtitleOutlineStrength','subtitleBgColor','subtitleBgOpacity','aiBgService','aiBgAutoSubmitChatGPT','aiBgScene','aiBgLook','aiBgMood','aiBgPeople','aiBgPeopleSize','aiBgAutoPerson','aiBgAutoSceneTone','aiBgLyricAutoApply','aiBgTextSpace','aiBgComposition','aiBgExtra','aiBgSuggestion','aiBgPrompt'];
const ranges = controls.filter(id => $(id)?.type === 'range');
ranges.forEach(id => { const el=$(id), out=$(id+'Val'); const sync=()=>{ if(out) out.textContent = el.value; }; el.addEventListener('input', sync); sync(); });

function loadBuiltInAssets(){
  petalImage = new Image();
  petalImage.decoding = 'async';
  petalImage.src = './assets/flower_petals.png';
}
loadBuiltInAssets();

function fontControlMeta(id){
  if(id==='titleFont') return {groupId:'titleSystemFontsGroup', customId:'titleCustomFont'};
  if(id==='subTitleFont') return {groupId:'subTitleSystemFontsGroup', customId:'subTitleCustomFont'};
  return {groupId:'subtitleSystemFontsGroup', customId:'subtitleCustomFont'};
}
function ensureSystemFontOptionFor(id,value){
  const normalized=String(value||'');
  if(!normalized.startsWith('system:')) return false;
  const family=normalized.slice(7).trim();
  if(!family) return false;
  const meta=fontControlMeta(id), select=$(id), group=$(meta.groupId);
  if(!select || !group) return false;
  let option=Array.from(select.options).find(opt=>opt.value===normalized);
  if(!option){
    option=document.createElement('option');
    option.value=normalized; option.textContent=family;
    group.appendChild(option);
  }
  group.hidden=false;
  return true;
}
function ensureSubtitleSystemFontOption(value){ return ensureSystemFontOptionFor('subtitleFont',value); }
function setControlValue(id, value){
  const el=$(id); if(!el) return;
  if(el.tagName === 'SELECT'){
    const normalized = String(value ?? '');
    let hasOption = Array.from(el.options).some(option => option.value === normalized);
    if(!hasOption && ['subtitleFont','titleFont','subTitleFont'].includes(id)) hasOption=ensureSystemFontOptionFor(id,normalized);
    if(!hasOption) return;
  }
  const min = el.min !== '' ? parseFloat(el.min) : -Infinity;
  const max = el.max !== '' ? parseFloat(el.max) : Infinity;
  const step = el.step && el.step !== 'any' ? parseFloat(el.step) : 1;
  let v = Number(value);
  if(Number.isFinite(v)){
    v = clamp(v, min, max);
    if(Number.isFinite(step) && step > 0) v = Math.round(v/step)*step;
    el.value = String(Number.isInteger(v) ? v : Number(v.toFixed(3)));
  } else {
    el.value = value;
  }
  const out=$(id+'Val'); if(out) out.textContent = el.value;
  el.dispatchEvent(new Event('input'));
  el.dispatchEvent(new Event('change'));
}


const SUBTITLE_FONT_STACKS = {
  malgun:'"Malgun Gothic", "맑은 고딕", sans-serif',
  nanumgothic:'"NanumGothic", "나눔고딕", "Malgun Gothic", sans-serif',
  nanummyeongjo:'"NanumMyeongjo", "나눔명조", "Batang", serif',
  notosanskr:'"Noto Sans KR", "Malgun Gothic", sans-serif',
  notoserifkr:'"Noto Serif KR", "Batang", serif',
  gulim:'"Gulim", "굴림", sans-serif',
  dotum:'"Dotum", "돋움", sans-serif',
  batang:'"Batang", "바탕", serif',
  gungsuh:'"Gungsuh", "궁서", serif',
  segoe:'"Segoe UI", "Malgun Gothic", sans-serif',
  arial:'Arial, "Malgun Gothic", sans-serif',
  georgia:'Georgia, "Batang", serif'
};
function fontStackFor(selectId,customId){
  const key=$(selectId)?.value || 'malgun';
  if(key.startsWith('system:')){
    const family=key.slice(7).trim().replace(/["\\]/g,'');
    if(family) return `"${family}", "Malgun Gothic", sans-serif`;
  }
  if(key==='custom'){
    const custom=String($(customId)?.value || '').trim().replace(/["\\]/g,'');
    if(custom) return `"${custom}", "Malgun Gothic", sans-serif`;
  }
  return SUBTITLE_FONT_STACKS[key] || SUBTITLE_FONT_STACKS.malgun;
}
function subtitleFontStack(){ return fontStackFor('subtitleFont','subtitleCustomFont'); }
function titleFontStack(){ return fontStackFor('titleFont','titleCustomFont'); }
function subTitleFontStack(){ return fontStackFor('subTitleFont','subTitleCustomFont'); }
function setSystemFontStatus(text, kind='info'){
  const el=$('systemFontStatus'); if(!el) return;
  el.textContent=text; el.dataset.kind=kind;
}
async function loadInstalledSystemFonts(refresh=false){
  const targets=[
    {select:$('subtitleFont'),group:$('subtitleSystemFontsGroup'),id:'subtitleFont'},
    {select:$('titleFont'),group:$('titleSystemFontsGroup'),id:'titleFont'},
    {select:$('subTitleFont'),group:$('subTitleSystemFontsGroup'),id:'subTitleFont'}
  ].filter(t=>t.select&&t.group);
  if(!targets.length) return;
  if(!window.spectrumFonts?.listInstalled){
    setSystemFontStatus('Windows 글꼴 목록 API를 사용할 수 없습니다. 직접 입력은 계속 사용할 수 있습니다.','warn');
    return;
  }
  setSystemFontStatus(refresh?'Windows 설치 글꼴을 다시 읽는 중…':'Windows 설치 글꼴을 읽는 중…');
  try{
    const res=await window.spectrumFonts.listInstalled(refresh);
    if(!res?.ok) throw new Error(res?.error||'글꼴 목록을 불러오지 못했습니다.');
    const fonts=Array.isArray(res.fonts)?res.fonts:[];
    for(const target of targets){
      const previous=target.select.value;
      target.group.replaceChildren();
      for(const family of fonts){
        const name=String(family||'').trim(); if(!name) continue;
        const option=document.createElement('option');
        option.value=`system:${name}`; option.textContent=name;
        target.group.appendChild(option);
      }
      target.group.hidden=!fonts.length;
      if(previous.startsWith('system:')){ ensureSystemFontOptionFor(target.id,previous); target.select.value=previous; }
    }
    setSystemFontStatus(fonts.length?`Windows 설치 글꼴 ${fonts.length}개를 제목·부제·자막에 불러왔습니다.`:'설치 글꼴을 찾지 못했습니다. 직접 입력을 사용할 수 있습니다.',fonts.length?'ok':'warn');
  }catch(err){
    for(const target of targets){ const previous=target.select.value; if(previous.startsWith('system:')) ensureSystemFontOptionFor(target.id,previous); }
    setSystemFontStatus(`설치 글꼴 불러오기 실패: ${err?.message||err}`,'warn');
  }
}
function updateSubtitleStatus(text, kind='info'){
  const el=$('subtitleStatus'); if(!el) return;
  el.textContent=text;
  el.dataset.kind=kind;
}
function stripSubtitleMarkup(text){
  return String(text||'')
    .replace(/<br\s*\/?>/gi,'\n')
    .replace(/<[^>]+>/g,'')
    .replace(/\{\\[^}]+\}/g,'')
    .replace(/&nbsp;/gi,' ')
    .replace(/&amp;/gi,'&')
    .replace(/&lt;/gi,'<')
    .replace(/&gt;/gi,'>')
    .trim();
}
function subtitleTimeToSeconds(raw){
  const t=String(raw||'').trim().replace(',', '.');
  const parts=t.split(':').map(Number);
  if(parts.some(v=>!Number.isFinite(v))) return NaN;
  if(parts.length===3) return parts[0]*3600+parts[1]*60+parts[2];
  if(parts.length===2) return parts[0]*60+parts[1];
  return parts[0]||0;
}
function parseSrtOrVtt(text){
  const normalized=String(text||'').replace(/^\uFEFF/,'').replace(/\r/g,'').replace(/^WEBVTT[^\n]*\n+/i,'');
  const blocks=normalized.split(/\n{2,}/);
  const cues=[];
  for(const block of blocks){
    const lines=block.split('\n').map(v=>v.trimEnd()).filter((v,i,a)=>!(i===0 && !v.trim() && a.length>1));
    if(!lines.length) continue;
    const timingIndex=lines.findIndex(line=>line.includes('-->'));
    if(timingIndex<0) continue;
    const timing=lines[timingIndex].split('-->');
    const start=subtitleTimeToSeconds((timing[0]||'').trim().split(/\s+/)[0]);
    const endToken=(timing[1]||'').trim().split(/\s+/)[0];
    const end=subtitleTimeToSeconds(endToken);
    const cueText=stripSubtitleMarkup(lines.slice(timingIndex+1).join('\n'));
    if(Number.isFinite(start) && Number.isFinite(end) && end>start && cueText) cues.push({start,end,text:cueText});
  }
  return cues.sort((a,b)=>a.start-b.start);
}
function parseLrc(text){
  const lines=String(text||'').replace(/^\uFEFF/,'').replace(/\r/g,'').split('\n');
  const starts=[];
  for(const line of lines){
    const matches=[...line.matchAll(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)];
    if(!matches.length) continue;
    const content=stripSubtitleMarkup(line.replace(/\[[^\]]+\]/g,'').trim());
    if(!content) continue;
    for(const m of matches){
      const min=Number(m[1]), sec=Number(String(m[2]).replace(':','.'));
      if(Number.isFinite(min)&&Number.isFinite(sec)) starts.push({start:min*60+sec,text:content});
    }
  }
  starts.sort((a,b)=>a.start-b.start);
  return starts.map((cue,i)=>({start:cue.start,end:i<starts.length-1?Math.max(cue.start+.08,starts[i+1].start-.02):cue.start+6,text:cue.text}));
}
function decodeSubtitleBytes(bytes){
  const input=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes||[]);
  try{ return new TextDecoder('utf-8',{fatal:true}).decode(input).replace(/^\uFEFF/,''); }
  catch(_){
    try{ return new TextDecoder('euc-kr').decode(input).replace(/^\uFEFF/,''); }
    catch(__){ return new TextDecoder('utf-8').decode(input).replace(/^\uFEFF/,''); }
  }
}
function decodeSubtitleBase64(base64){
  const binary=atob(String(base64||''));
  const bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++) bytes[i]=binary.charCodeAt(i);
  return decodeSubtitleBytes(bytes);
}
function subtitleFormatFromName(name){
  const ext=(String(name||'').match(/\.([^.]+)$/)?.[1]||'').toLowerCase();
  return ['srt','lrc','vtt'].includes(ext)?ext:'';
}
function resetAiBackgroundForNewSong({reason='새 곡'}={}){
  // Song-specific AI image state must never leak into the next song.
  // Preserve user-level preferences such as service/auto-submit/auto-apply toggles.
  aiLyricAnalysisCache=null;
  aiLyricLastSignature='';
  aiLyricSelectedRecommendationIndex=0;
  aiBgRegenerationCount=0;
  aiBgSuggestionAutoCache='';
  aiBgSuggestionUserEdited=false;

  const rawSet=(id,value)=>{
    const el=$(id); if(!el) return;
    el.value=String(value);
    const out=$(id+'Val'); if(out) out.textContent=el.value;
  };
  rawSet('aiBgScene','natureGeneral');
  rawSet('aiBgLook','currentPhoto');
  rawSet('aiBgMood','brightWarm');
  rawSet('aiBgPeople','none');
  rawSet('aiBgPeopleSize','3');
  rawSet('aiBgTextSpace','bottom');
  rawSet('aiBgComposition','wide');
  if($('aiBgExtra')) $('aiBgExtra').value='';
  if($('aiBgSuggestion')) $('aiBgSuggestion').value='';
  if($('aiBgPrompt')) $('aiBgPrompt').value='';

  try{ updateAiPeopleSizeUi(); }catch(_){}
  try{ updateAiScenePeopleRecommendations({applyDefault:false, silent:true}); }catch(_){}
  try{ updateAiSceneSettingRecommendations({applyDefault:false, silent:true}); }catch(_){}
  try{ renderAiLyricRecommendations(); }catch(_){}
  try{ setAiBgStatus(`${reason}: 이전 곡의 AI 장면·인물·분위기·추가 요청·추천 문구를 초기화했습니다.`,'ok'); }catch(_){}
}

function subtitleHasExplicitLines(cue){
  return String(cue?.text||'').split(/\n+/).map(v=>v.trim()).filter(Boolean).length>1;
}
function rebuildSubtitleDisplayGroups(){
  subtitleDisplayGroups=[];
  subtitleCueToGroup=new Array(subtitleCues.length).fill(-1);
  let i=0;
  while(i<subtitleCues.length){
    const first=subtitleCues[i];
    if(!first){ i++; continue; }
    let indices=[i];
    // SRT/VTT 한 cue 안에 이미 2줄이 있으면 그 cue 자체를 한 화면으로 사용한다.
    // 다시 다음 cue와 묶으면 두 번째 cue가 건너뛰어지는 현상이 생긴다.
    if(!subtitleHasExplicitLines(first)){
      const second=subtitleCues[i+1];
      if(second && !subtitleHasExplicitLines(second)){
        const gap=second.start-first.end;
        // 일반적인 연속 한 줄 자막만 2줄 화면으로 묶는다.
        // 긴 무음/겹침 구간을 억지로 묶지 않는다.
        if(gap>=-0.25 && gap<=1.20) indices.push(i+1);
      }
    }
    const group={
      indices,
      start:subtitleCues[indices[0]].start,
      end:subtitleCues[indices[indices.length-1]].end,
      text:indices.map(idx=>subtitleCues[idx]?.text||'').filter(Boolean).join('\n')
    };
    const gi=subtitleDisplayGroups.length;
    subtitleDisplayGroups.push(group);
    for(const idx of indices) subtitleCueToGroup[idx]=gi;
    i+=indices.length;
  }
  subtitleLayoutCache.key='';
}
function subtitleTimingSummary(){
  let overlaps=0, longGaps=0, explicitTwoLine=0;
  for(let i=0;i<subtitleCues.length;i++){
    if(subtitleHasExplicitLines(subtitleCues[i])) explicitTwoLine++;
    if(i>0){
      const gap=subtitleCues[i].start-subtitleCues[i-1].end;
      if(gap<-.25) overlaps++;
      if(gap>1.2) longGaps++;
    }
  }
  return {overlaps,longGaps,explicitTwoLine,groups:subtitleDisplayGroups.length};
}
function applySubtitleText(text, format, fileName){
  resetAiBackgroundForNewSong({reason:'새 자막'});
  // Clear the previous song lyrics BEFORE parsing. Even a malformed/unsupported new subtitle
  // must never leave the previous subtitleCues available to the AI scene director.
  subtitleCues=[]; subtitleDisplayGroups=[]; subtitleCueToGroup=[]; subtitleFileName=''; subtitleFormat=''; lastSubtitleBounds=null; subtitleLayoutCache.key='';
  const fmt=(format||subtitleFormatFromName(fileName)||'srt').toLowerCase();
  let cues=[];
  if(fmt==='lrc') cues=parseLrc(text); else cues=parseSrtOrVtt(text);
  if(!cues.length) throw new Error('시간 정보가 있는 자막 문장을 찾지 못했습니다.');
  subtitleCues=cues;
  rebuildSubtitleDisplayGroups();
  subtitleFileName=fileName||`subtitle.${fmt}`;
  subtitleFormat=fmt;
  pruneStaleGeneratedAiExtra();
  aiLyricAnalysisCache=null; aiLyricLastSignature=''; aiLyricSelectedRecommendationIndex=0;
  if($('lyricsMode')) setControlValue('lyricsMode', fmt);
  const timingInfo=subtitleTimingSummary();
  updateSubtitleStatus(`자막 준비 완료: ${subtitleFileName} · ${cues.length}개 구간 · 표시 묶음 ${timingInfo.groups}개${timingInfo.explicitTwoLine?` · 원본 2줄 ${timingInfo.explicitTwoLine}개`:''}${timingInfo.overlaps?` · 겹침 ${timingInfo.overlaps}개`:''}`, 'ok');
  setStatus(`자막 로드 완료: ${subtitleFileName}`);
  if($('aiBgPrompt')){ try{ buildAiBackgroundPrompt(); }catch(_){} }
}
function clearSubtitle(){
  subtitleCues=[]; subtitleDisplayGroups=[]; subtitleCueToGroup=[]; subtitleFileName=''; subtitleFormat=''; lastSubtitleBounds=null; subtitleLayoutCache.key='';
  aiLyricAnalysisCache=null; aiLyricLastSignature=''; aiLyricSelectedRecommendationIndex=0;
  if($('lyricsMode')) setControlValue('lyricsMode','auto');
  updateSubtitleStatus('자막을 해제했습니다. 음악을 다시 불러오면 같은 이름 자막을 자동 검색합니다.');
}
async function loadSubtitlePayload(payload){
  if(!payload?.ok) throw new Error(payload?.error||'자막 파일을 읽지 못했습니다.');
  if(payload.found===false) return false;
  const text=decodeSubtitleBase64(payload.base64);
  applySubtitleText(text,payload.ext,payload.fileName);
  return true;
}
async function tryAutoLoadSubtitle(audioFile){
  if($('lyricsMode')?.value==='none') return;
  if(!window.spectrumFiles?.findSubtitleForAudio){
    updateSubtitleStatus('자동 폴더 검색은 Electron 실행 버전에서 사용할 수 있습니다. 자막 직접 선택을 이용해 주세요.');
    return;
  }
  let audioPath='';
  try{ audioPath=window.spectrumFiles.getPathForFile?.(audioFile)||audioFile?.path||''; }catch(_){}
  if(!audioPath){
    updateSubtitleStatus('음악 경로를 확인할 수 없어 자동 검색을 건너뛰었습니다. 자막 직접 선택을 이용해 주세요.');
    return;
  }
  updateSubtitleStatus('같은 폴더에서 동일 이름 자막을 찾는 중…');
  try{
    const res=await window.spectrumFiles.findSubtitleForAudio(audioPath);
    if(res?.found===false){
      subtitleCues=[]; subtitleDisplayGroups=[]; subtitleCueToGroup=[]; subtitleFileName=''; subtitleFormat=''; lastSubtitleBounds=null; subtitleLayoutCache.key='';
      aiLyricAnalysisCache=null; aiLyricLastSignature=''; aiLyricSelectedRecommendationIndex=0;
      updateSubtitleStatus('같은 이름의 SRT/LRC/VTT 자막이 없습니다. 필요하면 자막 직접 선택을 이용해 주세요.');
      return;
    }
    await loadSubtitlePayload(res);
  }catch(err){
    console.warn('자막 자동 검색 실패',err);
    updateSubtitleStatus(`자막 자동 검색 실패: ${err?.message||err}`, 'error');
  }
}
function currentSubtitleCueIndex(time=audio.currentTime||0){
  if(!subtitleCues.length) return -1;
  const t=Number(time)||0;
  // 가장 최근에 시작한 cue를 먼저 찾은 뒤 뒤로 확인한다.
  // 기존 이진검색은 자막 시간이 조금만 겹쳐도 활성 cue를 놓칠 수 있었다.
  let lo=0, hi=subtitleCues.length-1, candidate=-1;
  while(lo<=hi){
    const mid=(lo+hi)>>1;
    if(subtitleCues[mid].start<=t){ candidate=mid; lo=mid+1; }
    else hi=mid-1;
  }
  for(let i=candidate;i>=0;i--){
    const cue=subtitleCues[i];
    if(t>=cue.start && t<cue.end) return i;
    // 너무 먼 과거까지 매 프레임 검색하지 않는다.
    if(t-cue.start>30) break;
  }
  return -1;
}
function currentSubtitleCue(time=audio.currentTime||0){
  const idx=currentSubtitleCueIndex(time);
  return idx>=0?subtitleCues[idx]:null;
}
function subtitlePairText(index){
  if(index<0 || index>=subtitleCues.length) return '';
  const groupIndex=subtitleCueToGroup[index];
  const group=groupIndex>=0?subtitleDisplayGroups[groupIndex]:null;
  return group?.text || subtitleCues[index]?.text || '';
}
function currentSubtitleGroupIndex(time=audio.currentTime||0){
  if(!subtitleDisplayGroups.length) return -1;
  const t=Number(time)||0;
  let lo=0,hi=subtitleDisplayGroups.length-1,candidate=-1;
  while(lo<=hi){
    const mid=(lo+hi)>>1;
    if(subtitleDisplayGroups[mid].start<=t){ candidate=mid; lo=mid+1; }
    else hi=mid-1;
  }
  for(let i=candidate;i>=0;i--){
    const g=subtitleDisplayGroups[i];
    if(t>=g.start && t<g.end) return i;
    if(t-g.start>30) break;
  }
  return -1;
}
function subtitleRenderText(){
  const mode=$('lyricsMode')?.value||'auto';
  if(mode==='none' || !subtitleCues.length) return {text:'',preview:false};
  const linesPerScreen=parseInt($('subtitleLinesPerScreen')?.value||'2',10)===1?1:2;
  const time=Number(audio.currentTime)||0;

  if(linesPerScreen===1){
    const idx=currentSubtitleCueIndex(time);
    if(idx>=0) return {text:subtitleCues[idx].text,preview:false};
    if(audio.paused) return {text:subtitleCues[0]?.text||'',preview:true};
    return {text:'',preview:false};
  }

  // 2줄 모드는 사전에 만든 표시 그룹을 사용한다.
  // 원본 cue가 이미 2줄이면 단독 그룹, 한 줄 cue만 연속 2개씩 묶는다.
  const gi=currentSubtitleGroupIndex(time);
  if(gi>=0) return {text:subtitleDisplayGroups[gi].text,preview:false};

  // 그룹 사이 짧은 틈만 최대 0.35초 유지한다. 긴 무음까지 이전 자막을 붙잡지 않는다.
  let prev=-1;
  for(let i=subtitleDisplayGroups.length-1;i>=0;i--){
    if(time>=subtitleDisplayGroups[i].end){ prev=i; break; }
  }
  if(prev>=0){
    const g=subtitleDisplayGroups[prev];
    const next=subtitleDisplayGroups[prev+1];
    const holdLimit=Math.min(g.end+0.35, next?next.start:g.end+0.35);
    if(time<holdLimit) return {text:g.text,preview:false};
  }

  if(audio.paused){
    return {text:subtitleDisplayGroups[0]?.text||subtitleCues[0]?.text||'',preview:true};
  }
  return {text:'',preview:false};
}
function hitSubtitleControl(pt){
  const b=lastSubtitleBounds;
  if(!b || !subtitleCues.length || $('lyricsMode')?.value==='none') return false;
  const pad=Math.max(18,canvas.width*.008);
  return pt.x>=b.left-pad && pt.x<=b.right+pad && pt.y>=b.top-pad && pt.y<=b.bottom+pad;
}
function hitTextBounds(pt,bounds){
  if(!bounds) return false;
  const pad=Math.max(16,canvas.width*.007);
  return pt.x>=bounds.left-pad && pt.x<=bounds.right+pad && pt.y>=bounds.top-pad && pt.y<=bounds.bottom+pad;
}
const INTRO_TEXT_VISIBLE_SECONDS=5;
function introTimedTextVisible(controlId){
  const displayMode=$(controlId)?.value||'all';
  if(displayMode!=='intro') return true;
  const t=Number.isFinite(audio.currentTime)?audio.currentTime:0;
  return t < INTRO_TEXT_VISIBLE_SECONDS;
}
function titleCurrentlyVisible(){ return introTimedTextVisible('titleDisplayMode'); }
function subTitleCurrentlyVisible(){ return introTimedTextVisible('subTitleDisplayMode'); }

function hitTitleControl(pt){
  const mode=$('textMode')?.value||'both';
  if(mode==='none' || mode==='subtitle' || !$('titleText')?.value.trim() || !titleCurrentlyVisible()) return false;
  return hitTextBounds(pt,lastTitleBounds);
}
function hitSubTitleControl(pt){
  const mode=$('textMode')?.value||'both';
  if(mode==='none' || mode==='title' || !$('subText')?.value.trim() || !subTitleCurrentlyVisible()) return false;
  return hitTextBounds(pt,lastSubTitleBounds);
}

function setAiBgStatus(text, kind='info'){
  const el=$('aiBgStatus'); if(!el) return;
  el.textContent=text; el.dataset.kind=kind;
}
function selectedAiServiceName(){ return ($('aiBgService')?.value==='gemini')?'Gemini':'ChatGPT'; }
function updateAiGenerateButtonLabel(){
  const btn=$('aiOpenGenerateBtn'); if(btn) btn.textContent=`${selectedAiServiceName()}에서 이미지 생성`;
}
function allSubtitleTextForAi(maxChars=12000){
  const lines=[];
  let last='';
  for(const cue of subtitleCues){
    for(const rawLine of String(cue?.text||'').split(/\n+/)){
      const line=rawLine.replace(/\s+/g,' ').trim();
      if(!line || line===last) continue;
      lines.push(line); last=line;
    }
  }
  const text=lines.join('\n');
  if(text.length<=maxChars) return text;
  return text.slice(0,maxChars).replace(/\n[^\n]*$/,'')+'\n[이하 일부 가사는 길이 때문에 생략됨]';
}

function escapeRegExp(text){ return String(text||'').replace(/[.*+?^${}()|[\]\\]/g,'\\$&'); }
function countKeywordScore(text, keywords=[]){ const normalized=String(text||''); let score=0; const hits=[]; for(const keyword of keywords){ const kw=String(keyword||'').trim(); if(!kw) continue; const match=normalized.match(new RegExp(escapeRegExp(kw),'g')); if(match?.length){ score += match.length; hits.push(kw); } } return { score, hits:[...new Set(hits)] }; }
function topEntries(obj={}, limit=3){ return Object.entries(obj).sort((a,b)=>b[1]-a[1]).filter(([,v])=>v>0).slice(0,limit); }
function dominantKey(obj={}, fallback=''){ const entry=topEntries(obj,1)[0]; return entry?.[0] || fallback; }
function sceneReasonLabel(scene){ return ({ hospital:'병실·회복', healing:'위로·회복', church:'예배·기도', cross:'십자가·신앙', family:'가정·가족', fellowship:'교제·함께함', congregationScene:'회중·예배', interior:'실내·창가', cityStreet:'도심·거리', parkWalk:'공원·산책', beach:'바닷가', lake:'호숫가', river:'강가', forestPath:'숲길', field:'들판', deepMountain:'깊은 산속', dawnNature:'새벽 자연', sunsetNature:'노을 풍경', skyCloud:'하늘·구름', memory:'회상·추억', natureGeneral:'자연 풍경' })[scene] || aiSceneLabelKo(scene); }
function aiLyricSignalDictionary(){ return {
  scenes:{
    natureGeneral:['야외','밖에서','밖으로','바람','푸른 하늘','여행','나들이'],
    cityStreet:['도심','거리','길거리','출근','퇴근','횡단보도','버스 정류장','상점','카페 거리','도시','집을 나서','현관을 나서','길을 나서'],
    parkWalk:['공원','공원길','산책','산책로','벤치','공원을 걷'],
    hospital:['병실','병상','침상','환자','치료실','수술','간호사','간호','회진','의료진','의사','입원','병원','링거','주사','휠체어'],
    healing:['위로','회복','안위','붙드시','일으키','평안','치유','고쳐','눈물','두려움','불안'],
    church:['교회','예배당','성전','강단','교회 의자','예배 자리','예배 자리에','주일예배','주일 예배','교회에 가','교회로','교회 안','교회 문'],
    cross:['십자가'],
    family:['가족','가정','자녀','아이','아들','딸','아내','남편','부부','엄마','아빠','부모','식탁'],
    fellowship:['친구','친구와','친구들과','동료','동료와','동료들과','이웃','교제','소그룹','모임'],
    congregationScene:['회중','성도들','함께 예배','함께 찬양','찬양대','성가대'],
    interior:['창가','창문','방 안','집안','실내','책상','식탁','침대','현관 안'],
    beach:['바닷가','해변','바다','파도','모래사장'],
    lake:['호수','호숫가'],
    river:['강가','시냇가','시냇물','강물','냇가'],
    forestPath:['숲길','오솔길','산책길'],
    deepMountain:['산속','깊은 산','산길','산에 올라','산을 오르'],
    field:['들판','초원','벌판'],
    dawnNature:['새벽','동틀','아침 햇살','아침빛','해뜰','새 아침','아침 밝아'],
    sunsetNature:['노을','해질','석양','저녁빛'],
    skyCloud:['하늘','구름'],
    memory:['돌아보니','지나온','지난날','추억','기억','세월','옛날']
  },
  actions:{
    walk:['걷','걸어','발걸음','걸음','산책','길을 가','길을 걷'],
    startDay:['하루 시작','하루가 시작','새 아침','오늘을 시작','새로운 하루','바쁜 하루','일이 기다','할 일이 기다'],
    goOut:['집을 나서','현관을 나서','밖으로 나','외출','출근','길을 나서'],
    work:['출근','퇴근','일하','업무','직장','해야 할 일','할 일이','많은 일이','일이 기다'],
    conversation:['대화','이야기','인사','안부','목소리','함께 웃','웃으며'],
    meal:['식사','밥','식탁','차 한 잔','물 한 잔'],
    pray:['기도','두 손 모','손을 모','무릎 꿇','기도하'],
    worship:['예배','찬양','송축','경배','찬송'],
    bible:['성경','말씀을 읽','한 구절','성경책'],
    medical:['의료진','회진','의사','간호사','치료','수술','주사','링거'],
    rest:['앉아','쉬어','쉼','벤치','잠시 멈'],
    returnHome:['집으로 돌아','돌아오는 저녁','귀가'],
    care:['돌봐','간병','보호자','손을 잡','곁을 지켜']
  },
  time:{ dawn:['새벽','동틀','아침','아침빛','새 아침','밝아오','동이 트'], day:['낮','오전','정오','한낮'], sunset:['노을','석양','해질녘','저녁빛'], night:['밤','어두운','깜깜한','늦은 밤'] },
  mood:{
    brightWarm:['감사','기쁨','기뻐','행복','따뜻','환하게','미소','웃','밝','선물','새로운'],
    peaceful:['평안','고요','안위','쉼','조용','잔잔','차분','편안'],
    reverent:['경건','예배','기도','거룩','십자가','경배'],
    hopeful:['소망','희망','새롭게','다시','일으키','회복','빛','새벽','새 아침']
  },
  people:{
    family:['가족','자녀','아이','아들','딸','아내','남편','부부','부모'],
    caregiver:['보호자','간병','손을 잡','곁을 지켜','돌봐'],
    medical:['의료진','회진','의사','간호사'],
    congregation:['회중','성도들','찬양대','성가대','여럿이 예배'],
    group:['친구와','친구들과','사람들과','동료와','동료들과','함께 걷','함께 앉','함께 먹'],
    child:['아이','자녀','아들','딸'],
    couple:['아내','남편','부부','둘이','두 사람'],
    prayer:['기도','두 손 모','손을 모','무릎','예배'],
    window:['창가','창문','창밖','밖을 바라보'],
    table:['식탁','둘러앉','밥','차 한 잔'],
    walk:['걷','걸어','발걸음','산책'],
    patient:['병실','병상','환자','침상']
  },
  symbols:{ light:['빛','햇살','광채','비추','밝아오','환하'], road:['길','걸어','발걸음','걸음'], door:['문','현관'], water:['바다','호수','강가','시냇가','물'], window:['창가','창문','창밖'], hands:['손','손길','붙드','손잡'], cross:['십자가'], tears:['눈물'], word:['말씀','성경'] }
}; }
function analyzeTextScores(text, dictionary){ const result={}; const hitMap={}; for(const [key, keywords] of Object.entries(dictionary||{})){ const data=countKeywordScore(text, keywords); result[key]=data.score; hitMap[key]=data.hits; } return { scores:result, hits:hitMap }; }
function lyricUniqueLines(lines=[]){ const out=[]; const seen=new Set(); for(const raw of lines){ const line=String(raw||'').replace(/^\s*\[[^\]]+\]\s*$/,'').replace(/\s+/g,' ').trim(); if(!line) continue; const key=line.replace(/[\s.,!?…~'"“”‘’]/g,''); if(!key || seen.has(key)) continue; seen.add(key); out.push(line); } return out; }
function lyricActivityScore(signals){ const a=signals.actionSignals||{}; return (a.walk||0)*2+(a.startDay||0)*1.5+(a.goOut||0)*2+(a.work||0)*1.5+(a.conversation||0)+(a.meal||0)*.6+(a.returnHome||0); }
function lyricConcreteChurchScore(signals){ return (signals.rawSceneScores?.church||0)+(signals.rawSceneScores?.cross||0)+(signals.rawSceneScores?.congregationScene||0); }
function lyricMedicalScore(signals){ return (signals.rawSceneScores?.hospital||0)+(signals.actionSignals?.medical||0)+(signals.peopleSignals?.patient||0)+(signals.peopleSignals?.medical||0); }
function buildVisualSceneScores(rawSceneScores, actionSignals, timeSignals, moodSignals, symbolSignals){
  const s={...rawSceneScores}; const a=actionSignals||{}; const t=timeSignals||{}; const m=moodSignals||{}; const y=symbolSignals||{};
  const active=(a.walk||0)+(a.startDay||0)+(a.goOut||0)+(a.work||0);
  s.cityStreet=(s.cityStreet||0)+(a.goOut||0)*2+(a.work||0)*1.8+(a.startDay||0)*1.1+(a.walk||0)*.8;
  s.parkWalk=(s.parkWalk||0)+(rawSceneScores.parkWalk||0)*1.5+((rawSceneScores.parkWalk||0)>0?(a.walk||0)*1.3:0);
  s.natureGeneral=(s.natureGeneral||0)+(a.walk||0)*.35+(t.dawn||0)*.25+(m.brightWarm||0)*.12;
  s.dawnNature=(s.dawnNature||0)+(t.dawn||0)*1.35+(y.light||0)*.35;
  s.sunsetNature=(s.sunsetNature||0)+(t.sunset||0)*1.5;
  if(active>0 && (rawSceneScores.hospital||0)===0) s.healing=Math.max(0,(s.healing||0)-active*.8);
  if((rawSceneScores.church||0)===0) s.church=0;
  if((rawSceneScores.hospital||0)===0) s.hospital=0;
  return s;
}
function strongestSpecificOutdoor(signals){ const raw=signals.rawSceneScores||{}; const keys=['beach','lake','river','forestPath','deepMountain','field','parkWalk','cityStreet']; let best=''; let score=0; for(const k of keys){ const v=raw[k]||0; if(v>score){ score=v; best=k; } } return score>0?best:''; }
function preferredEverydayScene(signals){ const a=signals.actionSignals||{}; const raw=signals.rawSceneScores||{}; const specific=strongestSpecificOutdoor(signals); if(specific) return specific; if((a.work||0)+(a.goOut||0)+(a.startDay||0)>0) return 'cityStreet'; if((a.walk||0)>0){ if((raw.cityStreet||0)>0) return 'cityStreet'; if((raw.parkWalk||0)>0) return 'parkWalk'; if((raw.forestPath||0)>0) return 'forestPath'; if((raw.beach||0)>0) return 'beach'; if((raw.lake||0)>0) return 'lake'; if((raw.river||0)>0) return 'river'; if((raw.field||0)>0) return 'field'; return 'natureGeneral'; } return ''; }
function topEvidenceWords(signals, limit=5){ const groups=[signals.actionHits,signals.timeHits,signals.moodHits,signals.sceneHits,signals.symbolHits]; const out=[]; for(const g of groups){ for(const arr of Object.values(g||{})){ for(const word of arr||[]){ if(word && !out.includes(word)) out.push(word); if(out.length>=limit) return out; } } } return out; }
function aiNarrativeLine(signals){ const parts=[]; const topScene=dominantKey(signals.visualSceneScores||signals.sceneScores, signals.baseScene); if(topScene) parts.push(`${sceneReasonLabel(topScene)} 중심`); const mid=[]; const a=signals.actionSignals||{}; if((a.walk||0)>0) mid.push('걷기·이동'); if((a.startDay||0)+(a.work||0)>0) mid.push('하루 일과'); if(lyricMedicalScore(signals)>0) mid.push('의료·회복 상황'); if((signals.peopleSignals.family||0)>0) mid.push('가족의 함께함'); if((a.pray||0)>0) mid.push('기도'); if((signals.timeSignals.dawn||0)>0) mid.push('아침빛'); if(mid.length) parts.push(mid.slice(0,3).join(' · ')); const ending=[]; const endScene=dominantKey(signals.endVisualSceneScores||signals.endSceneScores,''); if(endScene && endScene!==topScene) ending.push(sceneReasonLabel(endScene)); const endMood=dominantKey(signals.endMoodSignals,''); if(endMood) ending.push(aiMoodLabelKo(endMood)); if(ending.length) parts.push(`마지막 정서: ${ending.join(' · ')}`); return parts.join(' → ') || '가사 전반의 실제 생활 장면과 정서를 중심으로 대표 이미지를 추천합니다.'; }
function aiDetectedTags(signals){ const tags=[]; const a=signals.actionSignals||{}; for(const [scene] of topEntries(signals.visualSceneScores||signals.sceneScores,2)) tags.push(aiSceneLabelKo(scene)); for(const [time] of topEntries(signals.timeSignals,2)) tags.push(({dawn:'새벽/아침',day:'낮',sunset:'노을/저녁',night:'밤'})[time]); if((a.walk||0)>0) tags.push('걷기/이동'); if((a.startDay||0)>0) tags.push('하루 시작'); if((a.work||0)>0) tags.push('일상/일과'); for(const [mood] of topEntries(signals.moodSignals,2)) tags.push(aiMoodLabelKo(mood)); if((signals.peopleSignals.family||0)>0) tags.push('가족'); if((a.pray||0)>0) tags.push('기도'); if((signals.symbolSignals.light||0)>0) tags.push('빛'); return [...new Set(tags)].filter(Boolean).slice(0,9); }
function inferLyricPeople(scene, signals, purpose='representative'){ const familyScore=Math.max(signals.peopleSignals.family||0,signals.peopleSignals.child||0,signals.peopleSignals.couple||0); const groupScore=(signals.peopleSignals.group||0)+(signals.peopleSignals.congregation||0); const prayerScore=(signals.actionSignals?.pray||0); const windowScore=(signals.peopleSignals.window||0); const tableScore=(signals.peopleSignals.table||0); const coupleScore=(signals.peopleSignals.couple||0); const caregiverScore=(signals.peopleSignals.caregiver||0)+(signals.peopleSignals.medical||0); const walkScore=signals.actionSignals?.walk||0; if(purpose==='symbolic'){ if((signals.symbolSignals.light||0)>0 || (signals.symbolSignals.window||0)>0 || walkScore>0) return { value:'none', size:3 }; return { value:'soloBack', size:3 }; } if(scene==='hospital'){ if(windowScore>0 && purpose==='emotion') return { value:'soloWindow', size:4 }; if(caregiverScore>0 || familyScore>0) return { value:'patientCaregiver', size:5 }; if(prayerScore>0 && purpose==='faith') return { value:'soloPrayer', size:4 }; return { value:'soloNatural', size:4 }; } if(scene==='family'){ if(prayerScore>0 && purpose==='faith') return { value:'family45Prayer', size:5 }; if(tableScore>0) return { value:'family45Table', size:5 }; if(coupleScore>0 && familyScore<3) return { value:'seniorCouple', size:4 }; return { value:'family45Home', size:5 }; } if(scene==='church' || scene==='cross'){ if((purpose==='faith' && groupScore>1) || groupScore>2) return { value:'congregation', size:6 }; if(prayerScore>0) return { value:'soloPrayer', size:4 }; return { value:'soloChurch', size:4 }; } if(scene==='fellowship' || scene==='congregationScene'){ if(purpose==='faith') return { value:'worshipTeam', size:6 }; if(groupScore>2) return { value:'smallGroup45', size:5 }; return { value:'friends34', size:5 }; } if(scene==='interior'){ if(windowScore>0) return { value:'soloWindow', size:4 }; if(familyScore>1) return { value:'family45Home', size:5 }; if(coupleScore>0) return { value:'seniorCouple', size:4 }; if(prayerScore>0 && purpose==='faith') return { value:'soloPrayer', size:4 }; return { value:'soloNatural', size:4 }; } if(scene==='memory'){ if(familyScore>1) return { value:'family45Home', size:5 }; if(coupleScore>0) return { value:'seniorCouple', size:4 }; return { value:'soloBack', size:3 }; } if(['beach','lake','river','field','forestPath','natureGeneral','cityStreet','parkWalk','dawnNature','sunsetNature','deepMountain'].includes(scene)){ if(familyScore>1) return { value:'family45Outdoor', size:5 }; if(coupleScore>0) return { value:'seniorCouple', size:4 }; if(groupScore>0 && purpose!=='symbolic') return { value:'friends34', size:4 }; if(purpose==='daily' && (walkScore>0 || (signals.actionSignals?.startDay||0)>0)) return { value:'soloNatural', size:4 }; if(purpose==='faith' && prayerScore>0 && lyricActivityScore(signals)<2) return { value:'soloPrayer', size:4 }; return { value:'soloBack', size:3 }; } if(scene==='skyCloud') return { value:'none', size:3 }; if(prayerScore>0 && purpose==='faith') return { value:'soloPrayer', size:4 }; if(familyScore>1) return { value:'family45Home', size:5 }; return { value:'soloBack', size:3 }; }
function inferLyricLook(scene, signals, purpose='representative'){ if(scene==='memory') return 'oldAlbum'; if(purpose==='symbolic') return 'warmCinematic'; if(scene==='hospital' && (signals.timeSignals.night||0)>0) return 'filmPhoto'; if((signals.timeSignals.dawn||0)>0 || (signals.moodSignals.brightWarm||0)>0) return 'warmCinematic'; return 'currentPhoto'; }
function inferLyricScene(signals, purpose='representative'){
  const raw=signals.rawSceneScores||signals.sceneScores||{}; const visual=signals.visualSceneScores||signals.sceneScores||{}; const a=signals.actionSignals||{}; const topTime=dominantKey(signals.timeSignals,''); const everyday=preferredEverydayScene(signals); const specificOutdoor=strongestSpecificOutdoor(signals); const churchConcrete=lyricConcreteChurchScore(signals); const medical=lyricMedicalScore(signals); const activity=lyricActivityScore(signals);
  const specificPhysical=['beach','lake','river','forestPath','deepMountain','field']; let strongestPhysical=''; let physicalScore=0; for(const k of specificPhysical){ if((raw[k]||0)>physicalScore){physicalScore=raw[k]||0; strongestPhysical=k;} }
  if(purpose==='faith'){
    if(medical>0 && (raw.hospital||0)>0) return 'hospital';
    if((raw.cross||0)>0) return 'cross';
    if((raw.church||0)>0 || (raw.congregationScene||0)>0) return (raw.congregationScene||0)>(raw.church||0)?'congregationScene':'church';
    if((a.pray||0)>0 && activity<2) return (raw.interior||0)>0?'interior':'natureGeneral';
    return everyday || strongestPhysical || (topTime==='dawn'?'dawnNature':dominantKey(visual,'natureGeneral'));
  }
  if(purpose==='symbolic'){
    if((signals.symbolSignals.cross||0)>0) return 'cross';
    if((signals.symbolSignals.light||0)>0 && (signals.timeSignals.dawn||0)>0) return 'dawnNature';
    if((signals.symbolSignals.road||0)>0) return topTime==='dawn'?'dawnNature':'natureGeneral';
    if((raw.skyCloud||0)>0) return 'skyCloud';
    return strongestPhysical || 'natureGeneral';
  }
  if(purpose==='ending'){
    const endEveryday=preferredEverydayScene({...signals, actionSignals:signals.endActionSignals||{}, rawSceneScores:signals.endRawSceneScores||{}, visualSceneScores:signals.endVisualSceneScores||{}});
    if(endEveryday) return endEveryday;
    const endScene=dominantKey(signals.endVisualSceneScores||signals.endSceneScores,'');
    if(endScene && !['healing','memory'].includes(endScene)) return endScene;
    if((signals.timeSignals.sunset||0)>0) return 'sunsetNature';
    if((signals.timeSignals.dawn||0)>0) return everyday || 'dawnNature';
  }
  if(medical>0 && (raw.hospital||0)>0) return 'hospital';
  if(strongestPhysical) return strongestPhysical;
  if(purpose==='emotion' && activity>=2 && topTime==='dawn') return 'dawnNature';
  if(purpose==='daily' && everyday) return everyday;
  if((raw.cityStreet||0)>0 || (raw.parkWalk||0)>0) return (visual.cityStreet||0)>=(visual.parkWalk||0)?'cityStreet':'parkWalk';
  if(activity>=2 && everyday) return everyday;
  if((raw.family||0)>0 && activity<3 && (Math.max(signals.peopleSignals?.family||0,signals.peopleSignals?.child||0)>=2 || (signals.peopleSignals?.couple||0)>0 || (signals.peopleSignals?.table||0)>0 || (signals.peopleSignals?.group||0)>0)) return 'family';
  if(churchConcrete>0 && ((a.worship||0)+(a.pray||0)>0) && activity<3) return (raw.congregationScene||0)>(raw.church||0)?'congregationScene':'church';
  if((raw.interior||0)>0 && activity<2) return 'interior';
  if(purpose==='emotion'){
    if(activity>=2 && topTime==='dawn') return 'dawnNature';
    if(activity>=2) return everyday || 'natureGeneral';
    if((raw.memory||0)>0) return 'memory';
  }
  if(topTime==='dawn') return activity>=2?(everyday||'cityStreet'):'dawnNature';
  if(topTime==='sunset') return 'sunsetNature';
  const primary=dominantKey(visual, signals.baseScene||'natureGeneral');
  if(['healing','memory','church'].includes(primary) && activity>=2) return everyday||'natureGeneral';
  return primary||'natureGeneral';
}
function inferLyricMood(signals, scene, purpose='representative'){ const bright=signals.moodSignals.brightWarm||0, peaceful=signals.moodSignals.peaceful||0, hopeful=signals.moodSignals.hopeful||0; if(purpose==='faith'){ if(bright>0 && lyricActivityScore(signals)>=2) return 'brightWarm'; if(lyricConcreteChurchScore(signals)>0) return 'reverent'; return hopeful>=peaceful?'hopeful':'peaceful'; } if(purpose==='symbolic') return hopeful>=peaceful?'hopeful':'peaceful'; if(purpose==='emotion'){ if(bright>=peaceful && bright>0) return 'brightWarm'; if(hopeful>0) return 'hopeful'; return 'peaceful'; } if(purpose==='ending'){ const endMood=dominantKey(signals.endMoodSignals,''); if(endMood) return endMood; } const mood=dominantKey(signals.moodSignals,''); return mood || aiSceneSettingRecommendations(scene).mood || 'brightWarm'; }
function inferLyricComposition(scene, purpose='representative'){ if((purpose==='emotion' || purpose==='daily') && ['hospital','interior','family','memory'].includes(scene)) return 'simple'; if(purpose==='faith' && ['church','cross'].includes(scene)) return 'depth'; if(['forestPath','church','river','deepMountain','cityStreet'].includes(scene)) return 'depth'; if(['interior','hospital','family','memory'].includes(scene)) return 'simple'; return 'wide'; }
function inferLyricTextSpace(scene, purpose='representative'){ if(['interior','church','cross','hospital','memory'].includes(scene)) return 'left'; if(purpose==='symbolic' && scene==='skyCloud') return 'bottom'; return aiSceneSettingRecommendations(scene).textSpace || 'bottom'; }
function buildLyricSceneDetail(scene, signals, purpose='representative', people='soloBack'){
  const a=signals.actionSignals||{}; const morning=(signals.timeSignals.dawn||0)>0; const bright=(signals.moodSignals.brightWarm||0)>0; const walk=(a.walk||0)>0; const workday=(a.startDay||0)+(a.work||0)+(a.goOut||0)>0; const group=(signals.peopleSignals.group||0)>0; const noChurch=lyricConcreteChurchScore(signals)===0; const noMedical=lyricMedicalScore(signals)===0;
  if(scene==='hospital') return (a.medical||0)>0 ? `${morning?'아침 시간, ':''}병실에서 의료진이 환자를 자연스럽게 살피는 실제적인 회복 장면. 병실 전체 공간이 넓게 보이고 과도하게 무겁거나 극적인 연출은 피합니다.` : `환자가 병상에서 회복의 시간을 보내는 실제적인 병실 장면. 인물보다 주변 공간과 자연스러운 빛이 충분히 보이게 합니다.`;
  if(scene==='church' || scene==='congregationScene') return `가사에 실제 교회·예배 장면이 명시된 경우에만 예배 공간을 사용합니다. ${group?'여러 성도가 자연스럽게 예배하는':'인물이 예배 자리에서 자연스럽게 머무는'} 모습으로, 과장된 종교 연출은 피합니다.`;
  if(scene==='cross') return `가사에 직접 등장하는 십자가를 공간 속에 자연스럽게 배치하고, 십자가만 과도하게 강조하지 않는 넓고 경건한 장면.`;
  if(scene==='cityStreet'){
    if(purpose==='ending' && walk) return `${morning?'따뜻한 아침빛이 남아 있는 ':''}일상적인 길을 인물이 앞으로 계속 걸어가는 뒷모습. 길과 주변 생활 공간이 넓게 보이며 ${bright?'기쁘고 희망적인':'편안한'} 마무리 분위기.`;
    if(purpose==='faith') return `${morning?'따뜻한 아침 햇살 아래 ':''}일상의 길을 걸어가는 인물과 자연스러운 빛으로 주님의 동행과 감사를 은유적으로 표현합니다.${noChurch?' 교회 내부·교회 의자·큰 십자가를 억지로 추가하지 않습니다.':''}`;
    if(purpose==='daily') return `${morning?'아침에 ':''}하루 일과를 시작하는 성인 인물이 집이나 생활 공간을 나서 자연스럽게 거리로 걸어가는 모습. ${workday?'바쁜 일상이 시작되지만 표정과 걸음은 편안하고 밝게, ':''}주변 거리와 하늘이 충분히 보이는 생활 장면.`;
    return `${morning?'따뜻한 새 아침 햇살 아래 ':''}성인 인물이 일상적인 거리나 동네길을 자연스럽게 걸으며 하루를 시작하는 모습. ${bright?'기쁨과 감사가 느껴지는 밝은 분위기로, ':'편안한 분위기로 '}주변 공간을 넓게 보여 줍니다.${noChurch?' 교회 안에 앉아 기도하는 정적인 장면으로 바꾸지 않습니다.':''}`;
  }
  if(scene==='parkWalk') return `${morning?'아침 햇살이 비치는 ':''}공원이나 산책로에서 ${group?'사람들이 함께':'성인 인물이'} 자연스럽게 걷는 생활 장면. ${bright?'밝고 기쁜 표정과 가벼운 걸음':'편안하고 차분한 걸음'}을 살리고 주변 풍경을 넓게 보여 줍니다.`;
  if(scene==='dawnNature') return walk ? `새 아침의 따뜻한 빛이 비치는 넓은 길과 자연 풍경 속에서 작은 인물이 앞으로 걸어가는 모습. 빛과 길을 통해 새로운 하루와 감사의 정서를 표현합니다.` : `새 아침의 따뜻한 빛이 넓게 퍼지는 자연 풍경. 깨끗하고 희망적인 공기와 충분한 여백을 살립니다.`;
  if(scene==='natureGeneral') return walk ? `${morning?'아침 햇살 아래 ':''}넓은 야외 공간에서 인물이 자연스럽게 길을 걸어가는 모습. ${bright?'밝고 기쁜 하루의 움직임':'편안한 움직임'}이 느껴지도록 합니다.` : `가사의 정서에 맞는 넓고 자연스러운 야외 풍경. 공간과 빛이 중심이며 인물은 작고 자연스럽게 배치합니다.`;
  if(scene==='family') return `가정 안에서 가족이 실제 일상을 함께 보내는 자연스러운 장면. 식사·대화·기도 등 가사에 직접 나타난 행동만 사용하고 연출된 포즈는 피합니다.`;
  if(scene==='interior') return `가사에 등장하는 집안·창가·책상 같은 실제 생활 공간을 중심으로 한 자연스러운 실내 장면. ${walk||workday?'정적인 묵상 장면보다 하루를 준비하거나 움직이는 생활감을 우선합니다.':''}`;
  if(scene==='memory') return `지나온 시간을 돌아보는 따뜻한 회상 장면. 현재의 인물과 생활 공간을 자연스럽게 보여 주고 지나치게 낡거나 슬픈 사진 분위기는 피합니다.`;
  const base=aiSceneSuggestionKo(scene); return `${base}${noChurch?' 가사에 교회가 직접 나오지 않으면 교회 내부를 임의로 추가하지 않습니다.':''}${noMedical?' 가사에 의료 상황이 직접 나오지 않으면 병실이나 환자를 추가하지 않습니다.':''}`;
}
function buildLyricGuardrails(signals){ const rules=['구체적인 생활 행동·실제 장소·시간대를 추상적인 신앙 단어보다 우선해서 시각화']; if(lyricConcreteChurchScore(signals)===0) rules.push('주님·하나님·은혜·찬양 같은 단어만으로 교회 내부, 교회 의자, 강단, 십자가를 임의로 만들지 않기'); if(lyricMedicalScore(signals)===0) rules.push('회복·평안·위로 같은 정서 단어만으로 병실, 환자, 의료진을 만들지 않기'); if(lyricActivityScore(signals)>=2) rules.push('걷기·외출·하루 시작 등 활동이 반복되면 정적으로 앉아 있는 장면보다 움직이는 생활 장면을 우선하기'); return rules.join(' / '); }
function buildLyricReason(signals, scene, purpose){ const evidence=topEvidenceWords(signals,5); const ev=evidence.length?`감지어: ${evidence.map(v=>`‘${v}’`).join(', ')}`:'가사 전체 문맥'; const activity=lyricActivityScore(signals); if(purpose==='representative' && activity>=2) return `${ev}. 실제 행동과 하루의 흐름이 반복되어 정적인 종교 공간보다 생활 속 움직임을 대표 장면으로 우선했습니다.`; if(purpose==='faith' && lyricConcreteChurchScore(signals)===0) return `${ev}. 신앙성은 교회 공간을 강제하기보다 빛·동행·일상의 분위기로 자연스럽게 표현합니다.`; return `${ev}. 가사의 구체적 장면과 전체 정서를 함께 반영한 추천입니다.`; }
function buildLyricRecommendation(kind, title, description, reason, signals){ const scene=inferLyricScene(signals, kind); const people=inferLyricPeople(scene, signals, kind); const mood=inferLyricMood(signals, scene, kind); const composition=inferLyricComposition(scene, kind); const textSpace=inferLyricTextSpace(scene, kind); const look=inferLyricLook(scene, signals, kind); const sceneDetail=buildLyricSceneDetail(scene,signals,kind,people.value); const finalReason=buildLyricReason(signals,scene,kind) || reason; const baseScore={representative:95,daily:91,emotion:86,faith:82,symbolic:80,ending:89}[kind] || 80; const visual=signals.visualSceneScores||signals.sceneScores||{}; const sceneBoost=Math.min(4, Math.max(0, (visual[scene]||0)*.45)); const score=Math.max(68, Math.min(97, Math.round(baseScore + sceneBoost))); return { kind, title, description:sceneDetail||description, sceneDetail, reason:finalReason, score, scene, people:people.value, peopleSize:people.size, mood, composition, textSpace, look }; }
function dedupeLyricRecommendations(recommendations=[]){ const result=[]; const seen=new Set(); for(const rec of recommendations){ const softKey=`${rec.scene}|${rec.people}|${rec.kind}`; if(seen.has(softKey)) continue; seen.add(softKey); result.push(rec); } return result; }
function lyricFingerprint(text){
  let h=2166136261>>>0;
  const s=String(text||'');
  for(let i=0;i<s.length;i++){ h^=s.charCodeAt(i); h=Math.imul(h,16777619)>>>0; }
  return h.toString(16).padStart(8,'0').toUpperCase();
}
function lyricDistinctiveWords(text, limit=8){
  const stop=new Set(['주님','하나님','주의','주께','은혜','사랑','감사','찬양','오늘','우리','내가','나는','나를','내게','마음','모든','다시','함께','그리고','그러나','그때','이제','합니다','했습니다','있습니다','없습니다','되었습니다','바랍니다','걸어갑니다']);
  const words=String(text||'').replace(/\[[^\]]+\]/g,' ').match(/[가-힣]{2,}/g)||[];
  const freq=new Map();
  for(const w of words){ if(stop.has(w) || /^(주님|하나님|은혜|사랑|감사|찬양)/.test(w)) continue; freq.set(w,(freq.get(w)||0)+1); }
  return [...freq.entries()].sort((a,b)=>a[1]-b[1] || b[0].length-a[0].length).map(([w])=>w).slice(0,limit);
}
function lyricSupportingLines(lines=[], anchorLine='', limit=3){
  const anchorWords=new Set(lyricDistinctiveWords(anchorLine,10));
  return lines.filter(line=>line!==anchorLine).map((line,index)=>{
    const local=lyricLineSignals(line); const concrete=lyricLineSpecificity({line,signals:local},'representative');
    const overlap=lyricDistinctiveWords(line,10).filter(w=>anchorWords.has(w)).length;
    return {line,index,score:concrete+overlap*3};
  }).sort((a,b)=>b.score-a.score || a.index-b.index).slice(0,limit).map(v=>v.line);
}
function buildSceneIdentity(anchor, globalSignals, scene, people){
  const anchorLine=String(anchor?.line||'').trim();
  const support=lyricSupportingLines(globalSignals?.lines||[],anchorLine,3);
  const words=lyricDistinctiveWords([anchorLine,...support].join(' '),8);
  const id=lyricFingerprint([anchorLine,...support,scene,people].join('|'));
  return {id,anchorLine,support,words,brief:[
    anchorLine?`핵심 장면 문장: “${anchorLine}”`:'가사 전체 문맥을 사용',
    support.length?`보조 근거 문장: ${support.map(v=>`“${v}”`).join(' / ')}`:'',
    words.length?`이 노래만의 구체 단서: ${words.join(', ')}`:'',
    `장면 고유 ID: ${id}`
  ].filter(Boolean).join('\n')};
}
function lyricLineSignals(line, dict=aiLyricSignalDictionary()){
  const text=String(line||'').trim();
  const sceneData=analyzeTextScores(text,dict.scenes), actionData=analyzeTextScores(text,dict.actions), timeData=analyzeTextScores(text,dict.time), moodData=analyzeTextScores(text,dict.mood), peopleData=analyzeTextScores(text,dict.people), symbolData=analyzeTextScores(text,dict.symbols);
  const visualSceneScores=buildVisualSceneScores(sceneData.scores,actionData.scores,timeData.scores,moodData.scores,symbolData.scores);
  return {baseScene:'natureGeneral',sceneScores:visualSceneScores,visualSceneScores,rawSceneScores:sceneData.scores,sceneHits:sceneData.hits,actionSignals:actionData.scores,actionHits:actionData.hits,timeSignals:timeData.scores,timeHits:timeData.hits,moodSignals:moodData.scores,moodHits:moodData.hits,peopleSignals:peopleData.scores,peopleHits:peopleData.hits,symbolSignals:symbolData.scores,symbolHits:symbolData.hits,endSceneScores:visualSceneScores,endVisualSceneScores:visualSceneScores,endRawSceneScores:sceneData.scores,endActionSignals:actionData.scores,endMoodSignals:moodData.scores,lines:[text],sourceText:text};
}
function lyricLineSpecificity(item, purpose='representative'){
  const s=item.signals, a=s.actionSignals||{}, raw=s.rawSceneScores||{}, m=s.moodSignals||{}, y=s.symbolSignals||{}, p=s.peopleSignals||{}, t=s.timeSignals||{};
  const physical=['hospital','church','cross','family','fellowship','congregationScene','interior','cityStreet','parkWalk','beach','lake','river','forestPath','deepMountain','field','skyCloud'].reduce((n,k)=>n+(raw[k]||0)*4,0);
  const dailyAction=(a.walk||0)*2.7+(a.startDay||0)*2.2+(a.goOut||0)*3+(a.work||0)*1.2+(a.conversation||0)*2+(a.meal||0)*2.4+(a.medical||0)*4+(a.returnHome||0)*3+(a.care||0)*3;
  const devotionalAction=(a.pray||0)*2+(a.worship||0)*2+(a.bible||0)*3;
  const action=dailyAction+devotionalAction;
  const mood=Object.values(m).reduce((x,v)=>x+(v||0),0)*.8, symbol=Object.values(y).reduce((x,v)=>x+(v||0),0)*1.2, people=Object.values(p).reduce((x,v)=>x+(v||0),0)*.7, time=Object.values(t).reduce((x,v)=>x+(v||0),0)*.7;
  const genericFaith=(String(item.line||'').match(/주님|하나님|주의|은혜|사랑|찬양|감사/g)||[]).length*1.2;
  if(purpose==='daily') return physical+dailyAction*1.6+time+people+mood*.3;
  if(purpose==='emotion') return physical*.7+action*.6+mood*2+symbol*.7+people*.3;
  if(purpose==='faith') return (a.pray||0)*7+(a.worship||0)*7+(a.bible||0)*7+(raw.church||0)*7+(raw.cross||0)*8+(raw.congregationScene||0)*6+genericFaith*3+mood*.15+symbol*.2;
  if(purpose==='symbolic') return symbol*3+time*1.5+physical*.35+mood*.5;
  if(purpose==='ending') return physical+action+mood+symbol+time;
  return physical+action*1.2+mood*.5+symbol*.7+people*.4+time*.5;
}
function chooseLyricAnchor(items, purpose='representative', excluded=new Set()){
  const pool=purpose==='ending'?items.slice(Math.max(0,Math.floor(items.length*.62))):items;
  let best=null, bestScore=-1;
  for(const item of pool){
    if(excluded.has(item.key)) continue;
    const score=lyricLineSpecificity(item,purpose);
    if(score>bestScore){bestScore=score;best=item;}
  }
  if(!best){
    for(const item of items){ if(!excluded.has(item.key)){best=item;bestScore=lyricLineSpecificity(item,purpose);break;} }
  }
  return best?{...best,specificity:bestScore}:null;
}
function mergeLyricSignals(primary, fallback){
  // Use the selected lyric sentence as the main source. Whole-song context is only a fallback
  // for mood/time so one family/prayer/walking word elsewhere cannot dominate every card.
  if(!primary) return fallback;
  const merged={...primary};
  if(!Object.values(primary.moodSignals||{}).some(v=>v>0)) merged.moodSignals=fallback.moodSignals;
  if(!Object.values(primary.timeSignals||{}).some(v=>v>0)) merged.timeSignals=fallback.timeSignals;
  return merged;
}
function lyricAnchorReason(anchor, scene, purpose){
  if(!anchor) return '가사 전체 문맥을 바탕으로 장면을 추천했습니다.';
  const ev=topEvidenceWords(anchor.signals,4);
  const evidence=ev.length?` 감지 요소: ${ev.map(v=>`‘${v}’`).join(', ')}.`:'';
  const map={representative:'곡 전체를 대표할 만큼 구체적인 장면성이 높은 문장을 우선했습니다.',daily:'실제로 화면에 옮길 수 있는 생활 행동이 강한 문장을 우선했습니다.',emotion:'감정과 행동이 함께 드러나는 문장을 선택했습니다.',faith:'기도·예배·말씀 또는 신앙 고백이 가장 직접적인 문장을 선택했습니다.',symbolic:'빛·길·창문·물·하늘 같은 시각 상징이 드러나는 문장을 선택했습니다.',ending:'노래 후반부에서 남는 행동과 정서를 우선했습니다.'};
  return `가사 근거: “${anchor.line}”.${evidence} ${map[purpose]||''}`;
}
function recommendationConfidence(kind, anchor, scene, globalSignals){
  const specificity=Math.max(0,anchor?.specificity||0);
  const raw=anchor?.signals?.rawSceneScores||{};
  const concrete=(raw[scene]||0)>0?7:0;
  const evidence=Math.min(20,specificity*2.1);
  const base={representative:70,daily:66,emotion:64,faith:62,symbolic:60,ending:65}[kind]||62;
  return Math.max(58,Math.min(96,Math.round(base+evidence+concrete)));
}
function buildLyricRecommendationFromAnchor(kind,title,globalSignals,anchor){
  const local=mergeLyricSignals(anchor?.signals,globalSignals);
  let scene=inferLyricScene(local,kind);
  // Never invent a park from the generic verb 'walk'. Park needs literal park/stroll evidence.
  if(scene==='parkWalk' && !(local.rawSceneScores?.parkWalk||0)) scene=(local.rawSceneScores?.cityStreet||0)?'cityStreet':'natureGeneral';
  // Single mention of a child/family member is not enough to turn an unrelated scene into a 4–5 person family portrait.
  const familyMentions=Math.max(local.peopleSignals?.family||0,local.peopleSignals?.child||0,local.peopleSignals?.couple||0);
  if(scene==='family' && familyMentions<2 && !(local.peopleSignals?.group||0) && !(local.peopleSignals?.table||0) && !(local.peopleSignals?.couple||0)) scene=(local.rawSceneScores?.interior||0)?'interior':'natureGeneral';
  const people=inferLyricPeople(scene,local,kind);
  const mood=inferLyricMood(local,scene,kind), composition=inferLyricComposition(scene,kind), textSpace=inferLyricTextSpace(scene,kind), look=inferLyricLook(scene,local,kind);
  const baseDetail=buildLyricSceneDetail(scene,local,kind,people.value);
  const anchorLine=String(anchor?.line||'').trim();
  const sceneDetail=anchorLine?`가사 장면 “${anchorLine}”을 실제 화면으로 자연스럽게 해석합니다. ${baseDetail}`:baseDetail;
  const sceneIdentity=buildSceneIdentity(anchor,globalSignals,scene,people.value);
  return {kind,title,description:sceneDetail,sceneDetail,reason:lyricAnchorReason(anchor,scene,kind),score:recommendationConfidence(kind,anchor,scene,globalSignals),scene,people:people.value,peopleSize:people.size,mood,composition,textSpace,look,anchorLine,sceneIdentity};
}
function diversifyLyricRecommendations(recs=[]){
  // Diversity now comes from different lyric anchor sentences, not by forcing an unrelated location.
  // If a song really stays in one place (hospital/church/home), multiple cards may correctly share that place.
  return recs.filter(Boolean);
}
function analyzeLyricsForAiScene(lyrics, title='', sub=''){
  // Lyrics are the primary source. Title/subtitle are used only when no timed lyric text exists.
  const lyricText=String(lyrics||'').trim();
  const fallbackText=String([title,sub].filter(Boolean).join('\n')).trim();
  const sourceBase=lyricText||fallbackText;
  const rawLines=String(sourceBase||'').split(/\n+/).map(v=>v.replace(/\s+/g,' ').trim()).filter(Boolean);
  const lines=lyricUniqueLines(rawLines);
  const sourceText=lines.join('\n');
  const dict=aiLyricSignalDictionary();
  const sceneData=analyzeTextScores(sourceText,dict.scenes), actionData=analyzeTextScores(sourceText,dict.actions), timeData=analyzeTextScores(sourceText,dict.time), moodData=analyzeTextScores(sourceText,dict.mood), peopleData=analyzeTextScores(sourceText,dict.people), symbolData=analyzeTextScores(sourceText,dict.symbols);
  const visualSceneScores=buildVisualSceneScores(sceneData.scores,actionData.scores,timeData.scores,moodData.scores,symbolData.scores);
  const third=Math.max(1,Math.ceil(lines.length/3)), endText=lines.slice(-third).join('\n');
  const endSceneData=analyzeTextScores(endText,dict.scenes), endActionData=analyzeTextScores(endText,dict.actions), endTimeData=analyzeTextScores(endText,dict.time), endMoodData=analyzeTextScores(endText,dict.mood), endSymbolData=analyzeTextScores(endText,dict.symbols);
  const endVisualSceneScores=buildVisualSceneScores(endSceneData.scores,endActionData.scores,endTimeData.scores,endMoodData.scores,endSymbolData.scores);
  const signals={baseScene:'natureGeneral',sceneScores:visualSceneScores,visualSceneScores,rawSceneScores:sceneData.scores,sceneHits:sceneData.hits,actionSignals:actionData.scores,actionHits:actionData.hits,timeSignals:timeData.scores,timeHits:timeData.hits,moodSignals:moodData.scores,moodHits:moodData.hits,peopleSignals:peopleData.scores,peopleHits:peopleData.hits,symbolSignals:symbolData.scores,symbolHits:symbolData.hits,endSceneScores:endVisualSceneScores,endVisualSceneScores,endRawSceneScores:endSceneData.scores,endActionSignals:endActionData.scores,endMoodSignals:endMoodData.scores,lines,sourceText};
  const items=lines.map((line,index)=>({line,index,key:line.replace(/[\s.,!?…~'"“”‘’]/g,''),signals:lyricLineSignals(line,dict)}));
  const excluded=new Set();
  const anchors={};
  // Reserve the strongest faith sentence before the daily/emotion cards consume it.
  for(const purpose of ['representative','faith','daily','emotion','symbolic']){
    const anchor=chooseLyricAnchor(items,purpose,excluded);
    anchors[purpose]=anchor;
    if(anchor?.key) excluded.add(anchor.key);
  }
  // Ending must come from the latter part of the song even if it repeats a key idea.
  anchors.ending=chooseLyricAnchor(items,'ending',new Set());
  const recs=[
    buildLyricRecommendationFromAnchor('representative','대표 장면',signals,anchors.representative),
    buildLyricRecommendationFromAnchor('daily','생활 장면',signals,anchors.daily),
    buildLyricRecommendationFromAnchor('emotion','감정 장면',signals,anchors.emotion),
    buildLyricRecommendationFromAnchor('faith','신앙 장면',signals,anchors.faith),
    buildLyricRecommendationFromAnchor('symbolic','상징 장면',signals,anchors.symbolic),
    buildLyricRecommendationFromAnchor('ending','결말 장면',signals,anchors.ending)
  ];
  const recommendations=diversifyLyricRecommendations(recs);
  const summary=aiNarrativeLine(signals), tags=aiDetectedTags(signals), guardrails=buildLyricGuardrails(signals);
  const fingerprint=lyricFingerprint(sourceText);
  const sourcePreview={lineCount:lines.length,first:lines[0]||'',last:lines[lines.length-1]||'',fingerprint,subtitleName:String(subtitleFileName||'')};
  return {summary,tags,guardrails,recommendations,signals,sourcePreview};
}
function applyAiLyricRecommendation(index=0, {silent=false}={}){ if(!aiLyricAnalysisCache?.recommendations?.[index]) return null; const rec=aiLyricAnalysisCache.recommendations[index]; aiLyricSelectedRecommendationIndex=index; setControlValue('aiBgScene', rec.scene); setControlValue('aiBgLook', rec.look); setControlValue('aiBgMood', rec.mood); setControlValue('aiBgPeople', rec.people); setControlValue('aiBgPeopleSize', rec.peopleSize); setControlValue('aiBgTextSpace', rec.textSpace); setControlValue('aiBgComposition', rec.composition); updateAiPeopleSizeUi(); renderAiLyricRecommendations(); refreshAiSuggestionText(); if(!silent) setAiBgStatus(`가사 분석 추천을 적용했습니다: ${rec.title} · ${aiSceneLabelKo(rec.scene)} / ${aiPeopleLabelKo(rec.people)}`,'ok'); return rec; }
function renderAiLyricRecommendations(){
  const summaryEl=$('aiLyricDirectorSummary'), sourceEl=$('aiLyricSourceCheck'), tagsEl=$('aiLyricTags'), cardsEl=$('aiLyricRecommendCards');
  if(!summaryEl || !tagsEl || !cardsEl) return;
  if(!aiLyricAnalysisCache){
    summaryEl.textContent='자막을 불러오면 실제 행동·장소·시간대를 먼저 분석해 대표/생활/감정/신앙/상징/결말 장면을 추천합니다.';
    if(sourceEl) sourceEl.textContent=''; tagsEl.innerHTML=''; cardsEl.innerHTML=''; return;
  }
  summaryEl.textContent=`핵심 흐름: ${aiLyricAnalysisCache.summary}`;
  const src=aiLyricAnalysisCache.sourcePreview||{};
  if(sourceEl) sourceEl.textContent=`현재 분석 원문: ${src.subtitleName||'직접 입력'} · ${src.lineCount||0}줄 · ID ${src.fingerprint||'-'} · 첫 문장 “${src.first||'-'}” · 마지막 문장 “${src.last||'-'}”`;
  tagsEl.innerHTML=(aiLyricAnalysisCache.tags||[]).map(tag=>`<span class="ai-lyric-tag">${tag}</span>`).join('');
  cardsEl.innerHTML=(aiLyricAnalysisCache.recommendations||[]).map((rec,idx)=>{
    const active=idx===aiLyricSelectedRecommendationIndex?' active':'', top=idx===0?' best':'';
    return `<div class="ai-lyric-card${active}${top}"><div class="ai-lyric-card-head"><strong>${rec.title}</strong><span>${rec.score}%</span></div><div class="ai-lyric-card-anchor">가사 근거 · ${rec.anchorLine||'전체 문맥'}</div><div class="ai-lyric-card-body">${rec.description}</div><div class="ai-lyric-card-meta">${[aiSceneLabelKo(rec.scene),aiPeopleLabelKo(rec.people),aiMoodLabelKo(rec.mood),aiCompositionLabelKo(rec.composition)].join(' · ')}</div><div class="ai-lyric-card-reason">추천 이유: ${rec.reason}</div><button type="button" class="secondary ai-lyric-apply-btn" data-ai-lyric-apply="${idx}">${idx===aiLyricSelectedRecommendationIndex?'적용됨':'이 장면 적용'}</button></div>`;
  }).join('');
  cardsEl.querySelectorAll('[data-ai-lyric-apply]').forEach(btn=>btn.addEventListener('click',()=>applyAiLyricRecommendation(Number(btn.dataset.aiLyricApply)||0)));
}
function aiLyricSourceSignature(){
  const lyrics=allSubtitleTextForAi();
  const title=String($('titleText')?.value||'').trim();
  const sub=String($('subText')?.value||'').trim();
  const subtitleName=String(subtitleFileName||'').trim();
  return [subtitleName,title,sub,lyrics].join('\u241E');
}
function ensureAiLyricAnalysis({force=false, applyBest=false, silent=true}={}){ const signature=aiLyricSourceSignature(); if(force || !aiLyricAnalysisCache || signature!==aiLyricLastSignature){ const sourceChanged=!!aiLyricLastSignature && signature!==aiLyricLastSignature; if(sourceChanged) pruneStaleGeneratedAiExtra(); const lyrics=allSubtitleTextForAi(); const title=String($('titleText')?.value||'').trim(); const sub=String($('subText')?.value||'').trim(); aiLyricAnalysisCache=analyzeLyricsForAiScene(lyrics, title, sub); aiLyricLastSignature=signature; aiLyricSelectedRecommendationIndex=0; renderAiLyricRecommendations(); if(applyBest && $('aiBgLyricAutoApply')?.checked && aiLyricAnalysisCache.recommendations?.length) applyAiLyricRecommendation(0,{silent:true}); if(!silent){ const src=aiLyricAnalysisCache?.sourcePreview||{}; setAiBgStatus(`가사 분석 완료 · ${src.lineCount||0}줄 · 분석 ID ${src.fingerprint||'-'} · 새 가사 기준으로 6개 장면을 다시 계산했습니다.`,'ok'); } } return aiLyricAnalysisCache; }
function buildAiLyricGuidanceText(){ const analysis=ensureAiLyricAnalysis({force:false, applyBest:false, silent:true}); if(!analysis) return ''; const rec=analysis.recommendations?.[aiLyricSelectedRecommendationIndex] || analysis.recommendations?.[0]; if(!rec) return `[가사 분석 핵심] ${analysis.summary}`; return [`[가사 분석 핵심] ${analysis.summary}`,`[감지된 요소] ${(analysis.tags||[]).join(', ') || '대표 장면 중심 추천'}`,`[선호 장면 해석] ${rec.title} · ${aiSceneLabelKo(rec.scene)} / ${aiPeopleLabelKo(rec.people)}`,`[구체 장면] ${rec.sceneDetail||rec.description}`,`[장면 제한 규칙] ${analysis.guardrails||''}`,`[추천 이유] ${rec.reason}`].join('\n'); }
function aiSceneInstruction(value){
  return ({
    natureGeneral:'warm, spacious outdoor scene with natural light and an emotionally meaningful but realistic atmosphere',
    cityStreet:'bright natural everyday city-street scene with people walking, ordinary urban life, open surroundings and realistic daylight',
    parkWalk:'peaceful public park or walking-path scene with natural greenery, everyday activity, open space and gentle daylight',
    beach:'peaceful beach or seashore scene with open horizon, gentle light and calm waves',
    lake:'quiet lakeside or lake-view scene with still reflective water and peaceful atmosphere',
    river:'gentle riverside or stream scene with natural flow, freshness and calm movement',
    deepMountain:'deep mountain setting surrounded by quiet forest, natural depth and contemplative stillness',
    forestPath:'quiet forest path or woodland trail with natural greenery and a gentle journey feeling',
    field:'open field or meadow scene with spacious land, soft light and a sense of freedom',
    dawnNature:'dawn landscape with soft early morning light, freshness and quiet hope',
    sunsetNature:'sunset landscape with warm evening light, gratitude and reflective calm',
    skyCloud:'sky-and-cloud-centered scene with spacious atmosphere and uplifting openness',
    interior:'warm peaceful interior near a large window, natural daylight, everyday-life atmosphere',
    church:'quiet church or prayer space, reverent architecture, warm natural light, subtle Christian atmosphere',
    cross:'graceful space with a simple cross as a visual anchor, reverent and natural, never theatrical',
    healing:'gentle healing and recovery atmosphere, comforting light, calm surroundings, emotionally reassuring',
    family:'warm home or family-life scene with gentle togetherness and everyday grace',
    hospital:'comforting hospital or recovery-room scene with hope, warmth and visual reassurance',
    fellowship:'small-group or fellowship scene with warmth, calm interaction and friendly human connection',
    congregationScene:'natural worship gathering or congregation scene that feels sincere, warm and uncluttered',
    memory:'memory or reflective past-life scene with a sense of time, gratitude and gentle reminiscence'
  })[value] || 'warm spacious natural landscape';
}
function aiLookInstruction(value){
  return ({
    currentPhoto:'Use a clean present-day photographic look with natural colors and realistic detail.',
    warmCinematic:'Use a warm cinematic photographic look with elegant lighting and understated depth.',
    filmPhoto:'Use a soft analog film-photo look with gentle grain and organic color response.',
    vintagePhoto:'Use a vintage-photo look with mildly aged color, nostalgic softness and subtle film character.',
    oldAlbum:'Use an old family-album photo feel with gentle fading, nostalgic warmth and lived-in memory.',
    sepia:'Use a sepia-toned historical photo feel, warm brown tonal range and nostalgic atmosphere.',
    blackWhite:'Use a clean black-and-white photographic look with graceful tonal contrast and timeless mood.',
    watercolor:'Use a soft watercolor illustration look while keeping the image calm, elegant and readable.'
  })[value] || 'Use a clean present-day photographic look.';
}
function aiMoodInstruction(value){
  return ({
    brightWarm:'bright, warm, joyful and peaceful without looking loud or commercial',
    peaceful:'calm, peaceful and comforting, but not gloomy or desaturated',
    reverent:'graceful, reverent and devotional, restrained and sincere',
    hopeful:'clean, hopeful and gently uplifting with soft luminous atmosphere'
  })[value] || 'bright, warm and peaceful';
}
function aiPeopleSceneMeta(value){
  return ({
    none:{group:'none', instruction:'Do not include people. Let the environment and light carry the emotion.'},
    soloBack:{group:'single', instruction:'Include one person shown naturally from behind. Avoid close-up faces and keep the scene realistic and reverent.'},
    soloNatural:{group:'single', instruction:'Include one natural person in the environment. Avoid posed portrait shots and keep the person integrated into the scene.'},
    soloPrayer:{group:'single', instruction:'Include one person quietly praying in a natural, sincere posture.'},
    soloWindow:{group:'single', instruction:'Include one person quietly looking out a window in a calm everyday-life setting.'},
    soloChurch:{group:'single', instruction:'Include one person seated in a church or worship space, praying or reflecting naturally.'},
    couple:{group:'pair', instruction:'Include two people together naturally, such as a couple or close companions, with a warm and gentle atmosphere.'},
    seniorCouple:{group:'pair', instruction:'Include a middle-aged or senior couple together naturally, warm and graceful, suitable for a worship background.'},
    parentChild:{group:'pair', instruction:'Include a parent and child together naturally in a warm, reassuring scene.'},
    patientCaregiver:{group:'pair', instruction:'Include a patient and a caregiver or family member together in a gentle, comforting, hopeful scene.'},
    visitPrayer:{group:'smallgroup', instruction:'Include a natural scene of 2 to 4 people gathered for a visit or prayer, warm and sincere rather than staged.'},
    friends34:{group:'smallgroup', instruction:'Include 3 to 4 people in a natural fellowship or friendship scene, warm and calm.'},
    family45Home:{group:'family', instruction:'Include a family of 4 or 5 together at home in a warm, natural, everyday-life scene.'},
    family45Outdoor:{group:'family', instruction:'Include a family of 4 or 5 together outdoors in a natural walking, outing, or everyday-life scene. Do not move them indoors.'},
    family45Prayer:{group:'family', instruction:'Include a family of 4 or 5 gently gathered in prayer or family worship at home.'},
    family45Table:{group:'family', instruction:'Include a family of 4 or 5 gathered around a table naturally and warmly.'},
    smallGroup45:{group:'smallgroup', instruction:'Include 4 to 5 people in a small-group church fellowship scene, natural and warm.'},
    worshipTeam:{group:'smallgroup', instruction:'Include 4 to 6 people worshipping or praising together in a small, natural gathering.'},
    congregation:{group:'crowd', instruction:'Include a natural worship congregation or group scene with several people, while keeping the frame clean and readable.'}
  })[value] || {group:'none', instruction:'Do not include people.'};
}
function aiPeopleInstruction(value){
  return aiPeopleSceneMeta(value).instruction;
}
function aiPeopleSizeInstruction(sceneValue, rawSize){
  const meta = aiPeopleSceneMeta(sceneValue);
  if(meta.group==='none') return 'No people should appear, so person size is not applicable.';
  let size = Number(rawSize);
  if(!Number.isFinite(size)) size = 3;
  size = Math.max(1, Math.min(10, Math.round(size)));
  const levelMap = {
    1:'Make the people very tiny within a broad landscape or room; they are only a subtle emotional accent.',
    2:'Make the people extremely small, with the environment clearly dominating the frame.',
    3:'Make the people small but visible at a glance within a wide composition.',
    4:'Make the people slightly small, naturally noticeable without dominating the frame.',
    5:'Make the people medium-small and comfortably readable while preserving plenty of surrounding environment.',
    6:'Make the people medium sized and clearly noticeable, with a balanced relationship between people and environment.',
    7:'Make the people fairly prominent and easy to recognize while still keeping enough scene context.',
    8:'Make the people clearly prominent in the composition, but keep the shot natural rather than portrait-like.',
    9:'Make the people large and visually important while preserving some subtitle space and environmental context.',
    10:'Make the people strongly emphasized and quite large, yet still avoid an extreme close-up and keep the overall scene usable as a background.'
  };
  const groupAdd = ({
    single:'Show the full body or at least a natural medium-long view rather than a face close-up.',
    pair:'Ensure both people are clearly visible and naturally balanced in size and placement.',
    family:'Ensure all 4 or 5 family members are clearly visible and not reduced to tiny unrecognizable figures.',
    smallgroup:'Ensure each requested person remains clearly visible and the group reads naturally at a glance.',
    crowd:'Show a clearly readable group scene, but do not overcrowd the frame or make it chaotic.'
  })[meta.group] || '';
  return `${levelMap[size]} ${groupAdd}`.trim();
}
function updateAiPeopleSizeUi(){
  const sizeEl=$('aiBgPeopleSize'), out=$('aiBgPeopleSizeVal'), help=$('aiBgPeopleSizeHelp');
  if(!sizeEl) return;
  const size=Math.max(1, Math.min(10, Math.round(Number(sizeEl.value)||3)));
  const labels={1:'아주 작게',2:'매우 작게',3:'작게',4:'조금 작게',5:'적당히',6:'중간보다 조금 크게',7:'꽤 잘 보이게',8:'크게',9:'더 크게',10:'매우 크게'};
  if(out) out.textContent=`${size}단계 · ${labels[size]||''}`;
  const noPeople = ($('aiBgPeople')?.value||'none') === 'none';
  sizeEl.disabled = noPeople;
  if(help){
    help.textContent = noPeople
      ? '인물 없음일 때는 인물 크기가 적용되지 않습니다.'
      : '1 아주 작게 · 5 적당히 보이게 · 10 크게 강조';
  }
}
function aiTextSpaceInstruction(value){
  return ({
    bottom:'Keep the lower third visually calm and uncluttered so two lines of Korean subtitles remain highly readable.',
    left:'Keep generous clean negative space on the left side for title or subtitles.',
    right:'Keep generous clean negative space on the right side for title or subtitles.',
    center:'Keep the center and lower-center uncluttered so subtitles do not cover important subjects.'
  })[value] || 'Keep the lower third uncluttered for subtitles.';
}
function aiCompositionInstruction(value){
  return ({
    wide:'Use a wide establishing composition with plenty of surrounding space and a 16:9 YouTube background framing.',
    simple:'Use a simple, clean composition with few visual elements and excellent readability.',
    depth:'Use natural foreground-midground-background depth while keeping the frame calm and uncluttered.'
  })[value] || 'Use a wide 16:9 composition.';
}

function aiPeopleLabelKo(value){
  return ({
    none:'인물 없음',
    soloBack:'1명 · 자연스러운 뒷모습',
    soloNatural:'1명 · 자연스러운 단독 인물',
    soloPrayer:'1명 · 기도하는 인물',
    soloWindow:'1명 · 창가를 바라보는 인물',
    soloChurch:'1명 · 교회 의자/예배당의 인물',
    couple:'2명 · 함께하는 두 사람',
    seniorCouple:'2명 · 중년/시니어 부부',
    parentChild:'2명 · 부모와 자녀',
    patientCaregiver:'2명 · 환자와 보호자/간병 인물',
    visitPrayer:'2~4명 · 심방/방문 기도 장면',
    friends34:'3~4명 · 친구/소그룹 교제',
    family45Home:'4~5명 · 가정에서 함께하는 가족',
    family45Outdoor:'4~5명 · 야외에서 함께하는 가족',
    family45Prayer:'4~5명 · 가정 예배/함께 기도하는 가족',
    family45Table:'4~5명 · 식탁에 함께한 가족',
    smallGroup45:'4~5명 · 소그룹 모임/교회 교제',
    worshipTeam:'4~6명 · 함께 찬양/예배하는 소모임',
    congregation:'여럿 · 자연스러운 회중/예배 장면'
  })[value] || '인물 없음';
}
function aiPeopleSuggestionKo(value, size){
  const level={1:'아주 작게',2:'매우 작게',3:'작게',4:'조금 작게',5:'적당히',6:'조금 더 잘 보이게',7:'꽤 잘 보이게',8:'크게',9:'더 크게',10:'매우 크게'};
  const s=level[Math.max(1,Math.min(10,Math.round(Number(size)||3)))] || '적당히';
  return ({
    none:'인물은 넣지 않고 공간과 빛, 분위기만으로 감정을 표현해 주세요.',
    soloBack:`인물은 1명의 자연스러운 뒷모습으로 하고, ${s} 보이게 해 주세요.`,
    soloNatural:`인물은 1명이 자연스럽게 등장하되 과한 포즈 없이 ${s} 보이게 해 주세요.`,
    soloPrayer:`인물은 1명이 조용히 기도하는 모습으로 하고 ${s} 보이게 해 주세요.`,
    soloWindow:`인물은 1명이 창가나 창문 앞에서 바깥을 바라보는 모습으로 하고 ${s} 보이게 해 주세요.`,
    soloChurch:`인물은 1명이 교회 의자나 예배당 안에 자연스럽게 있는 모습으로 하고 ${s} 보이게 해 주세요.`,
    couple:`두 사람이 함께 있는 장면으로 하고 두 인물이 모두 ${s} 보이게 해 주세요.`,
    seniorCouple:`중년 또는 시니어 부부 두 사람이 함께 있는 자연스러운 장면으로 하고 두 사람이 ${s} 보이게 해 주세요.`,
    parentChild:`부모와 자녀 두 사람이 함께 있는 장면으로 하고 두 사람이 ${s} 보이게 해 주세요.`,
    patientCaregiver:`환자와 보호자 또는 간병 인물이 함께 있는 따뜻한 장면으로 하고 두 인물이 ${s} 보이게 해 주세요.`,
    visitPrayer:`2~4명이 함께 방문 기도하거나 심방하는 장면으로 하고 각 인물이 ${s} 보이게 해 주세요.`,
    friends34:`3~4명이 자연스럽게 교제하는 장면으로 하고 인물들이 ${s} 보이게 해 주세요.`,
    family45Home:`가정에서 4~5명의 가족이 함께하는 자연스러운 장면으로 하고 가족 구성원들이 너무 작게 묻히지 않도록 ${s} 보이게 해 주세요.`,
    family45Outdoor:`야외에서 4~5명의 가족이 함께 걷거나 나들이하는 자연스러운 장면으로 하고 가족 구성원들이 ${s} 보이게 해 주세요. 실내 가정 장면으로 바꾸지 말아 주세요.`,
    family45Prayer:`가정에서 4~5명의 가족이 함께 기도하거나 가정예배를 드리는 장면으로 하고 모든 인물이 ${s} 보이게 해 주세요.`,
    family45Table:`식탁에 4~5명의 가족이 함께 둘러앉은 장면으로 하고 가족 구성원들이 ${s} 보이게 해 주세요.`,
    smallGroup45:`4~5명의 소그룹 모임 장면으로 하고 각 인물이 ${s} 보이게 해 주세요.`,
    worshipTeam:`4~6명이 함께 찬양하거나 예배하는 소모임 장면으로 하고 인물들이 ${s} 보이게 해 주세요.`,
    congregation:`여럿이 예배하는 회중 장면으로 하되 너무 복잡하지 않게, 주요 인물군이 ${s} 읽히도록 해 주세요.`
  })[value] || '인물은 넣지 않고 공간과 분위기를 중심으로 표현해 주세요.';
}
function aiSceneLabelKo(value){
  return ({
    natureGeneral:'따뜻한 야외 / 자연 풍경',
    cityStreet:'도심 거리 / 일상 외출',
    parkWalk:'공원 / 산책',
    beach:'바닷가 / 해변',
    lake:'호수 / 호숫가',
    river:'강가 / 시냇가',
    deepMountain:'깊은 산속',
    forestPath:'숲길 / 오솔길',
    field:'들판 / 초원',
    dawnNature:'새벽 자연 풍경',
    sunsetNature:'노을 풍경',
    skyCloud:'하늘 / 구름 중심 풍경',
    interior:'실내 / 창가',
    church:'교회 / 기도 공간',
    cross:'십자가가 있는 공간',
    healing:'위로 / 회복 분위기',
    family:'가족 / 가정 장면',
    hospital:'병상 / 위로 장면',
    fellowship:'소그룹 / 교제 장면',
    congregationScene:'회중 / 예배 장면',
    memory:'과거 회상 / 추억 장면'
  })[value] || '따뜻한 자연 풍경';
}
function aiSceneSuggestionKo(value){
  return ({
    natureGeneral:'따뜻한 야외 풍경을 중심으로 넓은 공간감과 부드러운 빛을 살려 주세요.',
    cityStreet:'도심 거리나 일상 외출 장면을 자연스럽게 표현하고, 걷거나 이동하는 모습과 주변 도시 환경이 함께 보이게 해 주세요.',
    parkWalk:'공원이나 산책로에서 걷고 대화하거나 쉬는 자연스러운 일상 장면으로 표현해 주세요.',
    beach:'바닷가나 해변의 넓고 시원한 분위기, 부드러운 파도와 수평선 느낌을 자연스럽게 살려 주세요.',
    lake:'호수나 호숫가의 고요하고 잔잔한 분위기와 물의 평안함을 살려 주세요.',
    river:'강가나 시냇가의 맑고 부드러운 흐름이 느껴지는 장면으로 표현해 주세요.',
    deepMountain:'깊은 산속의 고요함과 경건함, 자연의 깊이감을 잘 살려 주세요.',
    forestPath:'숲길이나 오솔길을 따라 걷는 듯한 조용하고 따뜻한 분위기를 살려 주세요.',
    field:'들판이나 초원의 넓고 시원한 공간감, 평온한 개방감을 살려 주세요.',
    dawnNature:'새벽의 맑고 신선한 공기와 조용한 희망이 느껴지는 풍경으로 표현해 주세요.',
    sunsetNature:'노을이 비치는 따뜻하고 감사가 느껴지는 풍경으로 표현해 주세요.',
    skyCloud:'하늘과 구름이 중심이 되는 넓고 열려 있는 분위기를 살려 주세요.',
    interior:'실내와 창가의 따뜻하고 일상적인 평안함을 자연스럽게 표현해 주세요.',
    church:'교회나 기도 공간의 경건하고 따뜻한 분위기를 자연스럽게 살려 주세요.',
    cross:'십자가가 공간 안에서 자연스럽게 보이도록 하고 과한 연출은 피해주세요.',
    healing:'위로와 회복이 느껴지는 장면으로 편안하고 따뜻하게 표현해 주세요.',
    family:'가족과 가정의 따뜻한 일상과 함께함의 분위기가 느껴지게 표현해 주세요.',
    hospital:'병상이나 위로의 장면이 너무 무겁지 않게, 따뜻한 회복의 분위기로 표현해 주세요.',
    fellowship:'소그룹이나 교제 장면은 밝고 자연스럽고 부담 없게 표현해 주세요.',
    congregationScene:'회중이나 예배 장면은 복잡하지 않고 따뜻한 예배 분위기가 느껴지게 표현해 주세요.',
    memory:'과거를 회상하는 느낌이 들도록 세월과 추억, 감사의 정서를 담아 표현해 주세요.'
  })[value] || '따뜻하고 자연스러운 분위기로 표현해 주세요.';
}
function aiLookLabelKo(value){
  return ({
    currentPhoto:'현재 사진 느낌',
    warmCinematic:'따뜻한 시네마틱',
    filmPhoto:'필름 사진 느낌',
    vintagePhoto:'빈티지 사진 느낌',
    oldAlbum:'옛 앨범 사진 느낌',
    sepia:'세피아톤',
    blackWhite:'흑백 사진 느낌',
    watercolor:'수채화 느낌'
  })[value] || '현재 사진 느낌';
}
function aiLookSuggestionKo(value){
  return ({
    currentPhoto:'전체 질감은 현재의 자연스러운 사진 느낌으로 표현해 주세요.',
    warmCinematic:'전체 질감은 따뜻한 시네마틱 사진 느낌으로 표현해 주세요.',
    filmPhoto:'전체 질감은 필름 카메라로 찍은 듯한 부드러운 사진 느낌으로 표현해 주세요.',
    vintagePhoto:'전체 질감은 빈티지 사진 같은 색감과 분위기로 표현해 주세요.',
    oldAlbum:'전체 질감은 오래된 가족 앨범 같은 추억의 사진 느낌으로 표현해 주세요.',
    sepia:'전체 질감은 세피아톤의 과거 사진 느낌으로 표현해 주세요.',
    blackWhite:'전체 질감은 흑백 사진처럼 차분하고 timeless하게 표현해 주세요.',
    watercolor:'전체 질감은 부드러운 수채화 느낌으로 표현해 주세요.'
  })[value] || '전체 질감은 현재의 자연스러운 사진 느낌으로 표현해 주세요.';
}
function aiMoodSuggestionKo(value){
  return ({
    brightWarm:'전체 분위기는 밝고 따뜻하며 행복하고 편안하게 해 주세요.',
    peaceful:'전체 분위기는 차분하고 평안하지만 우중충하지 않게 해 주세요.',
    reverent:'전체 분위기는 은혜롭고 경건하며 과장되지 않게 해 주세요.',
    hopeful:'전체 분위기는 깨끗하고 소망 있게 느껴지도록 해 주세요.'
  })[value] || '전체 분위기는 따뜻하고 평안하게 해 주세요.';
}
function aiTextSpaceSuggestionKo(value){
  return ({
    bottom:'하단 자막이 잘 보이도록 아래쪽 여백을 충분히 확보해 주세요.',
    left:'왼쪽 자막이나 제목이 잘 들어가도록 왼쪽 여백을 넉넉히 비워 주세요.',
    right:'오른쪽 자막이나 제목이 잘 들어가도록 오른쪽 여백을 넉넉히 비워 주세요.',
    center:'중앙과 하단 중앙은 너무 복잡하지 않게 비워 주세요.'
  })[value] || '자막이 잘 보이도록 적절한 여백을 확보해 주세요.';
}
function aiCompositionSuggestionKo(value){
  return ({
    wide:'전체 화면은 넓은 공간이 보이는 와이드 구도로 구성해 주세요.',
    simple:'전체 화면은 단순하고 깔끔한 구도로 구성해 주세요.',
    depth:'앞·중간·뒤 공간이 자연스럽게 느껴지는 깊이감 있는 구도로 구성해 주세요.'
  })[value] || '전체 화면은 안정적인 와이드 구도로 구성해 주세요.';
}
function aiMoodLabelKo(value){
  return ({ brightWarm:'밝고 따뜻함', peaceful:'차분하고 평안함', reverent:'은혜롭고 경건함', hopeful:'소망 있고 깨끗함' })[value] || '밝고 따뜻함';
}
function aiCompositionLabelKo(value){
  return ({ wide:'넓은 공간 / 와이드 구도', simple:'단순하고 깨끗한 구도', depth:'자연스러운 깊이감' })[value] || '넓은 공간 / 와이드 구도';
}
function aiTextSpaceLabelKo(value){
  return ({ bottom:'하단 자막 여백 넓게', left:'왼쪽 여백 넓게', right:'오른쪽 여백 넓게', center:'중앙 시선 방해 최소화' })[value] || '하단 자막 여백 넓게';
}
function aiSceneSettingRecommendations(scene){
  return ({
    natureGeneral:{ mood:'brightWarm', composition:'wide', textSpace:'bottom', summary:'야외와 자연 풍경은 밝고 따뜻한 분위기, 넓은 와이드 구도, 하단 자막 여백이 잘 어울립니다.' },
    cityStreet:{ mood:'brightWarm', composition:'depth', textSpace:'bottom', summary:'도심 거리와 일상 외출 장면은 밝고 자연스러운 분위기, 주변 공간이 보이는 깊이감 있는 구도, 하단 자막 여백이 잘 어울립니다.' },
    parkWalk:{ mood:'brightWarm', composition:'wide', textSpace:'bottom', summary:'공원과 산책 장면은 밝고 편안한 분위기, 주변 풍경이 넓게 보이는 구도, 하단 자막 여백이 잘 어울립니다.' },
    beach:{ mood:'hopeful', composition:'wide', textSpace:'bottom', summary:'바닷가는 소망 있고 깨끗한 분위기, 넓은 수평선 중심 와이드 구도, 하단 자막 여백이 잘 어울립니다.' },
    lake:{ mood:'peaceful', composition:'wide', textSpace:'bottom', summary:'호수는 차분하고 평안한 분위기, 넓은 구도, 하단 자막 여백이 잘 어울립니다.' },
    river:{ mood:'peaceful', composition:'depth', textSpace:'bottom', summary:'강가와 시냇가는 평안한 분위기, 물의 흐름이 느껴지는 깊이감 있는 구도, 하단 여백이 잘 어울립니다.' },
    deepMountain:{ mood:'reverent', composition:'depth', textSpace:'bottom', summary:'깊은 산속은 경건하고 깊이 있는 분위기, 자연스러운 깊이감, 하단 자막 여백이 잘 어울립니다.' },
    forestPath:{ mood:'peaceful', composition:'depth', textSpace:'bottom', summary:'숲길과 오솔길은 평안한 분위기와 깊이감 있는 길 구도, 하단 자막 여백이 잘 어울립니다.' },
    field:{ mood:'brightWarm', composition:'wide', textSpace:'bottom', summary:'들판과 초원은 밝고 따뜻한 분위기, 넓고 시원한 와이드 구도, 하단 여백이 잘 어울립니다.' },
    dawnNature:{ mood:'hopeful', composition:'wide', textSpace:'bottom', summary:'새벽 풍경은 깨끗하고 소망 있는 분위기, 넓은 구도, 하단 자막 여백이 잘 어울립니다.' },
    sunsetNature:{ mood:'peaceful', composition:'wide', textSpace:'bottom', summary:'노을 풍경은 차분하고 감사가 느껴지는 분위기, 와이드 구도, 하단 여백이 잘 어울립니다.' },
    skyCloud:{ mood:'hopeful', composition:'simple', textSpace:'bottom', summary:'하늘과 구름 중심 풍경은 깨끗한 분위기, 단순한 구도, 하단 자막 여백이 잘 어울립니다.' },
    interior:{ mood:'brightWarm', composition:'simple', textSpace:'left', summary:'실내와 창가 장면은 밝고 따뜻한 분위기, 단순한 구도, 왼쪽 또는 한쪽 여백이 잘 어울립니다.' },
    church:{ mood:'reverent', composition:'depth', textSpace:'left', summary:'교회와 기도 공간은 은혜롭고 경건한 분위기, 깊이감 있는 구도, 왼쪽 여백이 잘 어울립니다.' },
    cross:{ mood:'reverent', composition:'simple', textSpace:'left', summary:'십자가가 있는 공간은 경건한 분위기, 단순한 구도, 왼쪽 여백이 잘 어울립니다.' },
    healing:{ mood:'peaceful', composition:'simple', textSpace:'right', summary:'위로와 회복 장면은 차분하고 평안한 분위기, 단순한 구도, 오른쪽 또는 한쪽 여백이 잘 어울립니다.' },
    family:{ mood:'brightWarm', composition:'simple', textSpace:'bottom', summary:'가족과 가정 장면은 밝고 따뜻한 분위기, 단순하고 편안한 구도, 하단 여백이 잘 어울립니다.' },
    hospital:{ mood:'peaceful', composition:'simple', textSpace:'left', summary:'병상과 위로 장면은 차분하고 평안한 분위기, 단순한 구도, 한쪽 여백이 잘 어울립니다.' },
    fellowship:{ mood:'brightWarm', composition:'simple', textSpace:'bottom', summary:'소그룹과 교제 장면은 밝고 따뜻한 분위기, 단순한 구도, 하단 자막 여백이 잘 어울립니다.' },
    congregationScene:{ mood:'reverent', composition:'wide', textSpace:'bottom', summary:'회중과 예배 장면은 은혜롭고 경건한 분위기, 넓은 와이드 구도, 하단 자막 여백이 잘 어울립니다.' },
    memory:{ mood:'peaceful', composition:'simple', textSpace:'left', summary:'과거 회상과 추억 장면은 차분하고 따뜻한 분위기, 단순한 구도, 한쪽 여백이 잘 어울립니다.' }
  })[scene] || { mood:'brightWarm', composition:'wide', textSpace:'bottom', summary:'선택한 장면에 어울리는 기본 추천값입니다.' };
}
function applyAiSceneSettingRecommendation(kind='all', rec=null){
  const scene=$('aiBgScene')?.value || 'natureGeneral';
  const data=rec || aiSceneSettingRecommendations(scene);
  if(kind==='mood' || kind==='all') setControlValue('aiBgMood', data.mood);
  if(kind==='composition' || kind==='all') setControlValue('aiBgComposition', data.composition);
  if(kind==='textSpace' || kind==='all') setControlValue('aiBgTextSpace', data.textSpace);
  refreshAiSuggestionText();
}
function updateAiSceneSettingRecommendations({applyDefault=false, silent=false}={}){
  const scene=$('aiBgScene')?.value || 'natureGeneral';
  const rec=aiSceneSettingRecommendations(scene);
  const summary=$('aiSceneSettingSummary');
  if(summary){
    summary.textContent = `${aiSceneLabelKo(scene)} 추천 → 분위기: ${aiMoodLabelKo(rec.mood)}, 구도: ${aiCompositionLabelKo(rec.composition)}, 자막 여백: ${aiTextSpaceLabelKo(rec.textSpace)}. ${rec.summary}`;
  }
  const moodBtn=$('aiSceneMoodBtn'), compBtn=$('aiSceneCompositionBtn'), txtBtn=$('aiSceneTextSpaceBtn'), allBtn=$('aiSceneApplyAllBtn');
  if(moodBtn){ moodBtn.textContent = `추천 분위기 적용 · ${aiMoodLabelKo(rec.mood)}`; moodBtn.onclick=()=>{ applyAiSceneSettingRecommendation('mood', rec); setAiBgStatus(`장면 연동 추천 분위기를 적용했습니다: ${aiMoodLabelKo(rec.mood)}`,'ok'); }; }
  if(compBtn){ compBtn.textContent = `추천 구도 적용 · ${aiCompositionLabelKo(rec.composition)}`; compBtn.onclick=()=>{ applyAiSceneSettingRecommendation('composition', rec); setAiBgStatus(`장면 연동 추천 구도를 적용했습니다: ${aiCompositionLabelKo(rec.composition)}`,'ok'); }; }
  if(txtBtn){ txtBtn.textContent = `추천 여백 적용 · ${aiTextSpaceLabelKo(rec.textSpace)}`; txtBtn.onclick=()=>{ applyAiSceneSettingRecommendation('textSpace', rec); setAiBgStatus(`장면 연동 추천 여백을 적용했습니다: ${aiTextSpaceLabelKo(rec.textSpace)}`,'ok'); }; }
  if(allBtn){ allBtn.onclick=()=>{ applyAiSceneSettingRecommendation('all', rec); setAiBgStatus('장면 연동 추천 분위기·구도·여백을 한 번에 적용했습니다.','ok'); }; }
  if(applyDefault && $('aiBgAutoSceneTone')?.checked){
    applyAiSceneSettingRecommendation('all', rec);
    if(!silent) setAiBgStatus('장면 변경에 따라 추천 분위기·구도·여백을 자동 적용했습니다.','ok');
  }
}
function aiPeopleSizeLabelKo(size){
  const labels={1:'아주 작게',2:'매우 작게',3:'작게',4:'조금 작게',5:'적당히',6:'조금 더 잘 보이게',7:'꽤 잘 보이게',8:'크게',9:'더 크게',10:'매우 크게'};
  const n=Math.max(1,Math.min(10,Math.round(Number(size)||3)));
  return `${n}단계 · ${labels[n]||''}`;
}
function aiScenePeopleRecommendations(scene){
  return ({
    natureGeneral:[
      {value:'soloBack', size:3, label:'자연스러운 뒷모습'},
      {value:'friends34', size:4, label:'함께 걷는 사람들'},
      {value:'couple', size:4, label:'두 사람 동행'}
    ],
    cityStreet:[
      {value:'friends34', size:4, label:'친구 / 동료와 외출'},
      {value:'soloBack', size:3, label:'혼자 걷는 일상'},
      {value:'couple', size:4, label:'두 사람 동행'}
    ],
    parkWalk:[
      {value:'friends34', size:4, label:'함께 산책'},
      {value:'soloBack', size:3, label:'혼자 산책'},
      {value:'seniorCouple', size:4, label:'두 사람 산책'}
    ],
    beach:[
      {value:'soloBack', size:3, label:'뒷모습'},
      {value:'family45Home', size:5, label:'가족'},
      {value:'couple', size:4, label:'산책형 두 사람'}
    ],
    lake:[
      {value:'soloBack', size:3, label:'뒷모습'},
      {value:'seniorCouple', size:4, label:'시니어 부부'},
      {value:'family45Home', size:5, label:'가족'}
    ],
    river:[
      {value:'soloBack', size:3, label:'뒷모습'},
      {value:'couple', size:4, label:'두 사람 동행'},
      {value:'family45Home', size:5, label:'가족'}
    ],
    deepMountain:[
      {value:'soloBack', size:3, label:'뒷모습'},
      {value:'none', size:3, label:'인물 없음'},
      {value:'soloPrayer', size:4, label:'기도형'}
    ],
    forestPath:[
      {value:'soloBack', size:3, label:'산책형 뒷모습'},
      {value:'couple', size:4, label:'두 사람 산책형'},
      {value:'family45Outdoor', size:5, label:'가족 산책형'}
    ],
    field:[
      {value:'soloBack', size:3, label:'뒷모습'},
      {value:'seniorCouple', size:4, label:'시니어 부부'},
      {value:'family45Home', size:5, label:'가족'}
    ],
    dawnNature:[
      {value:'soloBack', size:3, label:'아침길 뒷모습'},
      {value:'none', size:3, label:'인물 없음'},
      {value:'soloPrayer', size:4, label:'기도형(가사에 기도 있을 때)'}
    ],
    sunsetNature:[
      {value:'soloBack', size:3, label:'뒷모습'},
      {value:'seniorCouple', size:4, label:'시니어 부부'},
      {value:'family45Home', size:5, label:'가족'}
    ],
    skyCloud:[
      {value:'none', size:3, label:'인물 없음'},
      {value:'soloBack', size:3, label:'뒷모습'},
      {value:'soloPrayer', size:4, label:'기도형'}
    ],
    interior:[
      {value:'soloWindow', size:4, label:'창가형'},
      {value:'family45Home', size:5, label:'가족'},
      {value:'seniorCouple', size:4, label:'시니어 부부'}
    ],
    church:[
      {value:'soloPrayer', size:4, label:'기도하는 인물'},
      {value:'congregation', size:6, label:'회중 / 예배 장면'},
      {value:'soloChurch', size:4, label:'예배당 인물'}
    ],
    cross:[
      {value:'soloPrayer', size:4, label:'기도형'},
      {value:'soloChurch', size:4, label:'예배당 인물'},
      {value:'none', size:3, label:'인물 없음'}
    ],
    healing:[
      {value:'soloPrayer', size:4, label:'기도형'},
      {value:'patientCaregiver', size:5, label:'위로 / 보호자형'},
      {value:'seniorCouple', size:4, label:'동행형 부부'}
    ],
    family:[
      {value:'family45Home', size:5, label:'가정에서 함께하는 가족'},
      {value:'family45Prayer', size:5, label:'가정예배 / 함께 기도'},
      {value:'family45Table', size:5, label:'식탁 가족'}
    ],
    hospital:[
      {value:'patientCaregiver', size:5, label:'환자 / 보호자'},
      {value:'soloPrayer', size:4, label:'기도하는 인물'},
      {value:'visitPrayer', size:5, label:'심방 / 방문 기도'}
    ],
    fellowship:[
      {value:'smallGroup45', size:5, label:'소그룹 교제'},
      {value:'friends34', size:5, label:'친구 / 교제형'},
      {value:'worshipTeam', size:6, label:'함께 찬양'}
    ],
    congregationScene:[
      {value:'congregation', size:6, label:'회중 / 예배'},
      {value:'soloPrayer', size:4, label:'기도하는 인물'},
      {value:'worshipTeam', size:6, label:'함께 찬양'}
    ],
    memory:[
      {value:'seniorCouple', size:4, label:'시니어 부부'},
      {value:'family45Home', size:5, label:'가족 회상형'},
      {value:'soloBack', size:3, label:'회상형 뒷모습'}
    ]
  })[scene] || [
    {value:'none', size:3, label:'인물 없음'},
    {value:'soloBack', size:3, label:'뒷모습'},
    {value:'soloPrayer', size:4, label:'기도형'}
  ];
}
function updateAiScenePeopleRecommendations({applyDefault=false, silent=false}={}){
  const scene=$('aiBgScene')?.value || 'natureGeneral';
  const recs=aiScenePeopleRecommendations(scene);
  const summary=$('aiScenePeopleSummary');
  if(summary){
    summary.textContent = `${aiSceneLabelKo(scene)}에 어울리는 인물 추천입니다. 버튼을 누르면 바로 적용되며, 자동 적용이 켜져 있으면 1순위가 자동 선택됩니다.`;
  }
  const btnIds=['aiPersonRecommend1','aiPersonRecommend2','aiPersonRecommend3'];
  btnIds.forEach((id, idx)=>{
    const btn=$(id); if(!btn) return;
    const rec=recs[idx];
    if(!rec){ btn.hidden=true; return; }
    btn.hidden=false;
    btn.textContent=`${idx+1}순위 · ${rec.label} (${aiPeopleSizeLabelKo(rec.size)})`;
    btn.onclick=()=>{
      setControlValue('aiBgPeople', rec.value);
      setControlValue('aiBgPeopleSize', rec.size);
      refreshAiSuggestionText();
      setAiBgStatus(`장면 연동 인물 추천을 적용했습니다: ${rec.label}`,'ok');
    };
  });
  if(applyDefault && $('aiBgAutoPerson')?.checked && recs[0]){
    setControlValue('aiBgPeople', recs[0].value);
    setControlValue('aiBgPeopleSize', recs[0].size);
    refreshAiSuggestionText();
    if(!silent) setAiBgStatus(`장면 변경에 따라 1순위 인물 추천을 자동 적용했습니다: ${recs[0].label}`,'ok');
  }
}
function buildAiSuggestionText(){
  const people=$('aiBgPeople')?.value || 'none';
  const size=$('aiBgPeopleSize')?.value || '3';
  const scene=$('aiBgScene')?.value || 'natureGeneral';
  const look=$('aiBgLook')?.value || 'currentPhoto';
  const mood=$('aiBgMood')?.value || 'brightWarm';
  const textSpace=$('aiBgTextSpace')?.value || 'bottom';
  const composition=$('aiBgComposition')?.value || 'wide';
  const lyricGuidance=buildAiLyricGuidanceText();
  const parts=[];
  if(lyricGuidance) parts.push(lyricGuidance);
  parts.push(
    `[추천 인물 설정] ${aiPeopleLabelKo(people)}`,
    aiPeopleSuggestionKo(people,size),
    `[추천 장면/상황] ${aiSceneLabelKo(scene)}`,
    aiSceneSuggestionKo(scene),
    `[추천 스타일 질감] ${aiLookLabelKo(look)}`,
    aiLookSuggestionKo(look),
    aiMoodSuggestionKo(mood),
    aiTextSpaceSuggestionKo(textSpace),
    aiCompositionSuggestionKo(composition),
    '인물 표정과 포즈는 자연스럽게 하고, 과장된 연출이나 부자연스러운 AI 느낌은 피해주세요.',
    '이미지 안에는 글자, 자막, 로고, 워터마크를 넣지 말아 주세요.'
  );
  return parts.join('\n');
}
function refreshAiSuggestionText({forceOverwrite=false}={}){
  const el=$('aiBgSuggestion');
  const text=buildAiSuggestionText();
  aiBgSuggestionAutoCache=text;
  if(el){
    const current=String(el.value||'').trim();
    if(forceOverwrite || !current || !aiBgSuggestionUserEdited || current===text){
      el.value=text;
      aiBgSuggestionUserEdited=false;
    }
  }
  return text;
}
function getCurrentAiSuggestionText(){
  const current=String($('aiBgSuggestion')?.value||'').trim();
  return current || String(aiBgSuggestionAutoCache||'').trim() || String(buildAiSuggestionText()||'').trim();
}
function wrapGeneratedAiSuggestionText(text){
  const value=String(text||'').trim();
  if(!value) return '';
  return `[AI 추천 보조문구 시작]\n${value}\n[AI 추천 보조문구 끝]`;
}
function stripGeneratedAiSuggestionText(text){
  let raw=String(text||'');
  raw=raw.replace(/\[AI 추천 보조문구 시작\][\s\S]*?\[AI 추천 보조문구 끝\]/g,' ');
  const markers=['[가사 분석 핵심]','[감지된 요소]','[선호 장면 해석]','[구체 장면]','[추천 인물 설정]','[추천 장면/상황]','[추천 스타일 질감]'];
  const positions=markers.map(m=>raw.indexOf(m)).filter(i=>i>=0);
  if(positions.length){
    const first=Math.min(...positions);
    raw = raw.slice(0,first);
  }
  return raw.replace(/\n{3,}/g,'\n\n').trim();
}
function pruneStaleGeneratedAiExtra(){ const el=$('aiBgExtra'); if(!el) return; const before=String(el.value||''); const after=stripGeneratedAiSuggestionText(before); if(after!==before.trim()) el.value=after; }
function applyAiSuggestionText(mode='append'){
  const suggestion = wrapGeneratedAiSuggestionText(getCurrentAiSuggestionText());
  const target=$('aiBgExtra');
  if(!target || !suggestion) return;
  const current=String(target.value||'').trim();
  const cleanedCurrent=stripGeneratedAiSuggestionText(current);
  if(mode==='replace' || !cleanedCurrent){
    target.value = suggestion;
  }else{
    target.value = `${cleanedCurrent}\n\n${suggestion}`.trim();
  }
}

function buildAiBackgroundPrompt({variation=false}={}){
  ensureAiLyricAnalysis({force:false, applyBest:$('aiBgLyricAutoApply')?.checked, silent:true});
  const lyrics=allSubtitleTextForAi();
  const rawTitle=String($('titleText')?.value||'').trim();
  const rawSub=String($('subText')?.value||'').trim();
  const title=rawTitle==='은혜의 스펙트럼'?'':rawTitle;
  const sub=rawSub==='Audio Reactive Visualizer PRO V3'?'':rawSub;
  const extra=String($('aiBgExtra')?.value||'').trim();
  const suggestionText=getCurrentAiSuggestionText();
  if(!lyrics && !title && !sub) throw new Error('먼저 음악과 자막을 불러오거나 제목을 입력해 주세요.');
  if(variation) aiBgRegenerationCount += 1;
  const variationText=variation
    ? `This is regeneration attempt ${aiBgRegenerationCount}. Generate a NEW, separate image from scratch — do not edit any previous image. Create a clearly different visual interpretation from previous attempts: change the composition, viewpoint, lighting details, and scene arrangement while preserving the song meaning and selected mood.`
    : 'Create one strong representative background image for the entire song.';
  const lyricBlock=lyrics || '(No timed subtitle text is available. Infer the concept only from the title/subtitle.)';
  const analysis=aiLyricAnalysisCache;
  const selectedRec=analysis?.recommendations?.[aiLyricSelectedRecommendationIndex] || analysis?.recommendations?.[0] || null;
  // Keep the recommendation card and the emitted prompt in sync. In 4.1.37 the
  // card could recommend a hospital/family scene while the prompt still used
  // the old natureGeneral controls, making unrelated songs look the same.
  const effectiveScene=selectedRec?.scene || $('aiBgScene')?.value;
  const effectiveLook=selectedRec?.look || $('aiBgLook')?.value;
  const effectiveMood=selectedRec?.mood || $('aiBgMood')?.value;
  const effectivePeople=selectedRec?.people || $('aiBgPeople')?.value;
  const effectivePeopleSize=selectedRec?.peopleSize || $('aiBgPeopleSize')?.value;
  const effectiveTextSpace=selectedRec?.textSpace || $('aiBgTextSpace')?.value;
  const effectiveComposition=selectedRec?.composition || $('aiBgComposition')?.value;
  const identity=selectedRec?.sceneIdentity || null;
  if(selectedRec){
    setControlValue('aiBgScene',effectiveScene); setControlValue('aiBgLook',effectiveLook);
    setControlValue('aiBgMood',effectiveMood); setControlValue('aiBgPeople',effectivePeople);
    setControlValue('aiBgPeopleSize',effectivePeopleSize); setControlValue('aiBgTextSpace',effectiveTextSpace);
    setControlValue('aiBgComposition',effectiveComposition); updateAiPeopleSizeUi();
  }
  const lyricDirectorBlock = analysis ? `
LYRIC-BASED SCENE DIRECTOR — HIGH PRIORITY:
- Analysis priority: concrete everyday actions and literal locations > time of day > people/relationships > emotion > generic Christian vocabulary.
- Summary: ${analysis.summary}
- Detected elements: ${(analysis.tags||[]).join(', ') || 'N/A'}
- Guardrails: ${analysis.guardrails||'Use only scenes directly supported by the lyrics.'}
${selectedRec?`- Preferred interpretation: ${selectedRec.title}
- Concrete scene to visualize: ${selectedRec.sceneDetail||selectedRec.description}
- Reason: ${selectedRec.reason}
${identity?`- SONG-SPECIFIC SCENE IDENTITY (mandatory):
${identity.brief}
`:''}
`:''}- IMPORTANT: Words such as Lord, God, grace, praise, comfort, healing, or peace do NOT by themselves justify inventing a church, cross, hospital, patient, or prayer pose.
- If the lyrics repeatedly describe walking, going out, beginning a day, work, meals, conversation, or returning home, prioritize that visible everyday action over a static devotional pose.
- The anchor sentence and its visible action are mandatory. Do not replace them with a generic sunrise, mountain, lake, field, empty road, person praying, or person merely looking at scenery unless that exact subject/place/action is supported by the cited lyric lines.
- Decide WHO is present, WHAT they are doing, WHERE it occurs, WHEN it occurs, and the camera viewpoint from the song-specific clues. The image must remain recognizably tied to this song even without its title.
` : '';
  const prompt=`새로운 이미지 생성 요청입니다. 기존 이미지 편집 요청이 아닙니다. 첨부 이미지나 기존 이미지는 필요하지 않습니다. 이전 대화의 이미지가 있더라도 사용하거나 편집하지 말고, 아래 텍스트 설명만으로 완전히 새로운 이미지를 생성하세요.\nNEW IMAGE GENERATION REQUEST — CREATE A COMPLETELY NEW IMAGE FROM TEXT ONLY. DO NOT edit, modify, transform, restore, or reuse any existing image from this or any previous conversation. No source/reference image is required. Ignore previous image context and generate a brand-new image from the text prompt below.\n\nCreate a single 16:9 background image for a Korean Christian CCM/worship music visualizer.\n\nSONG TITLE: ${title||'(untitled)'}\nSUBTITLE / ARTIST NOTE: ${sub||'(none)'}\n\nFULL SONG LYRICS / SUBTITLES:\n${lyricBlock}\n\nTASK:\nFirst understand the overall meaning, emotional center, biblical/worship tone, and everyday-life imagery of the whole song. Then create ONE representative image that expresses the song as a whole rather than literally illustrating every lyric. ${variationText}\n\nVISUAL DIRECTION:\n- Scene / situation: ${aiSceneInstruction($('aiBgScene')?.value)}.\n- Visual texture / era style: ${aiLookInstruction($('aiBgLook')?.value)}.\n- Mood: ${aiMoodInstruction($('aiBgMood')?.value)}.\n- People scene: ${aiPeopleInstruction($('aiBgPeople')?.value)}\n- People size: ${aiPeopleSizeInstruction($('aiBgPeople')?.value, $('aiBgPeopleSize')?.value)}\n- ${aiTextSpaceInstruction($('aiBgTextSpace')?.value)}\n- ${aiCompositionInstruction($('aiBgComposition')?.value)}\n- Realistic, natural, graceful, warm, hopeful, clean and non-commercial.\n- Suitable for a Christian worship/CCM YouTube music background.\n- Avoid horror, occult imagery, parody, flashy advertising aesthetics, excessive drama, artificial neon colors, clutter, distorted anatomy, and obvious AI artifacts.\n- Do NOT put lyrics, captions, titles, logos, watermarks, letters, or readable text inside the generated image.\n${lyricDirectorBlock}${suggestionText?`- Editable suggestion guidance (user can modify this): ${suggestionText}\n`:''}${extra?`- User additional request (highest priority for fine adjustments): ${extra}\n`:''}\nFINAL ACTION: Generate a completely NEW image now from this text prompt. Do not ask for an existing/source image and do not switch to image-edit mode.`;
  if($('aiBgPrompt')) $('aiBgPrompt').value=prompt;
  setAiBgStatus(`대표 이미지 프롬프트 준비 완료 · 자막 ${subtitleCues.length}개 구간 반영${variation?` · 재생성 ${aiBgRegenerationCount}회차`:''}`,'ok');
  return prompt;
}
async function copyAiPrompt(text){
  const prompt=String(text||$('aiBgPrompt')?.value||'').trim();
  if(!prompt) throw new Error('복사할 프롬프트가 없습니다.');
  if(window.spectrumAi?.copyPrompt){
    const res=await window.spectrumAi.copyPrompt(prompt);
    if(!res?.ok) throw new Error(res?.error||'프롬프트 복사 실패');
  }else if(navigator.clipboard?.writeText){ await navigator.clipboard.writeText(prompt); }
  else throw new Error('클립보드 기능을 사용할 수 없습니다.');
  return prompt;
}
async function openAiServiceWithPrompt({variation=false}={}){
  try{
    const prompt=buildAiBackgroundPrompt({variation});
    await copyAiPrompt(prompt);
    const service=$('aiBgService')?.value||'chatgpt';
    const serviceName=selectedAiServiceName();
    const autoSubmit = !!$('aiBgAutoSubmitChatGPT')?.checked;
    if(autoSubmit && window.spectrumAi?.openServiceAutoSubmit){
      setAiBgStatus(`${serviceName}를 열고 있습니다. 페이지가 준비되면 프롬프트 자동 붙여넣기·전송을 시도합니다…`,'ok');
      const res=await window.spectrumAi.openServiceAutoSubmit(service);
      if(!res?.ok){
        if(!window.spectrumAi?.openService) throw new Error(res?.error||`${serviceName}를 열지 못했습니다.`);
        const fallback=await window.spectrumAi.openService(service);
        if(!fallback?.ok) throw new Error(fallback?.error||res?.error||`${serviceName}를 열지 못했습니다.`);
        setAiBgStatus(`${serviceName}는 열었지만 자동 입력을 완료하지 못했습니다. 프롬프트는 이미 복사되어 있으므로 입력창에서 Ctrl+V 후 Enter를 눌러 주세요.${res?.error?` (${res.error})`:''}`,'warn');
        return;
      }
      if(res.submitted){
        setAiBgStatus(`${serviceName}에 최신 프롬프트를 자동 붙여넣고 전송했습니다. 이미지 생성이 시작됩니다. 생성이 끝나면 이미지를 저장한 뒤 ‘생성 이미지 가져오기’를 누르세요.`,'ok');
      }else{
        setAiBgStatus(`${serviceName}를 열었습니다. 자동 입력을 완료하지 못했지만 프롬프트는 클립보드에 복사되어 있습니다.${res?.error?` ${res.error}`:''} Ctrl+V 후 Enter를 눌러 주세요.`,'warn');
      }
      return;
    }
    if(!window.spectrumAi?.openService) throw new Error('외부 AI 열기 기능을 사용할 수 없습니다.');
    const res=await window.spectrumAi.openService(service);
    if(!res?.ok) throw new Error(res?.error||'AI 서비스를 열지 못했습니다.');
    setAiBgStatus(`${selectedAiServiceName()}를 열었습니다. 프롬프트가 클립보드에 복사되었습니다. 붙여넣어 이미지를 생성한 뒤 PC에 저장하고 ‘생성 이미지 가져오기’를 누르세요.`,'ok');
  }catch(err){ setAiBgStatus(err?.message||String(err),'error'); alert('AI 이미지 생성 준비 중 오류가 발생했습니다.\n\n'+(err?.message||err)); }
}
function setAiPreviewFromDataUrl(dataUrl, filePath='', fileName=''){
  aiBgStoredDataUrl=String(dataUrl||''); aiBgStoredPath=String(filePath||''); aiBgStoredName=String(fileName||'');
  const img=$('aiBgPreview'), wrap=$('aiBgPreviewWrap');
  if(img && aiBgStoredDataUrl){ img.src=aiBgStoredDataUrl; if(wrap) wrap.hidden=false; }
  if($('aiApplyImageBtn')) $('aiApplyImageBtn').disabled=!aiBgStoredDataUrl;
}
function applyAiBackgroundDataUrl(){
  if(!aiBgStoredDataUrl){ setAiBgStatus('먼저 생성 이미지를 가져와 주세요.','warn'); return; }
  const img=new Image();
  img.onload=()=>{
    bgImage=img; bgVideoActive=false; aiBgApplied=true;
    try{ bgVideo.pause(); }catch(_){}
    setAiBgStatus(`AI 대표 이미지가 현재 배경으로 적용되었습니다${aiBgStoredName?`: ${aiBgStoredName}`:''}.`,'ok');
    setStatus('AI 대표 배경 적용 완료');
  };
  img.onerror=()=>setAiBgStatus('가져온 이미지를 배경으로 읽지 못했습니다.','error');
  img.src=aiBgStoredDataUrl;
}
async function restoreStoredAiBackground(filePath, applyAfter=false){
  if(!filePath || !window.spectrumAi?.readStoredImage) return;
  try{
    const res=await window.spectrumAi.readStoredImage(filePath);
    if(!res?.ok){ setAiBgStatus(res?.error||'저장된 AI 배경을 복원하지 못했습니다.','warn'); return; }
    setAiPreviewFromDataUrl(res.dataUrl,res.filePath,res.fileName);
    if(applyAfter) applyAiBackgroundDataUrl();
    else setAiBgStatus(`슬롯에서 AI 대표 이미지 설정을 복원했습니다: ${res.fileName}`,'ok');
  }catch(err){ setAiBgStatus(`AI 배경 복원 실패: ${err?.message||err}`,'warn'); }
}
$('aiBgService')?.addEventListener('change',updateAiGenerateButtonLabel);
$('aiBgPeople')?.addEventListener('change',updateAiPeopleSizeUi);
$('aiBgPeopleSize')?.addEventListener('input',updateAiPeopleSizeUi);
updateAiPeopleSizeUi();
updateAiScenePeopleRecommendations({applyDefault:false, silent:true});
updateAiSceneSettingRecommendations({applyDefault:false, silent:true});
try{
  ensureAiLyricAnalysis({force:true, applyBest:$('aiBgLyricAutoApply')?.checked, silent:true});
}catch(err){
  console.error('가사 기반 AI 장면 디렉터 초기화 실패', err);
  aiLyricAnalysisCache=null; aiLyricLastSignature=''; aiLyricSelectedRecommendationIndex=0;
}
try{ refreshAiSuggestionText({forceOverwrite:true}); }catch(err){ console.error('AI 배경 추천 보조문구 초기화 실패', err); }
$('aiBgScene')?.addEventListener('change',()=>{ updateAiScenePeopleRecommendations({applyDefault:true}); updateAiSceneSettingRecommendations({applyDefault:true}); refreshAiSuggestionText(); });
$('aiBgLook')?.addEventListener('change',refreshAiSuggestionText);
$('aiBgMood')?.addEventListener('change',refreshAiSuggestionText);
$('aiBgPeople')?.addEventListener('change',refreshAiSuggestionText);
$('aiBgPeopleSize')?.addEventListener('input',refreshAiSuggestionText);
$('aiBgTextSpace')?.addEventListener('change',refreshAiSuggestionText);
$('aiBgComposition')?.addEventListener('change',refreshAiSuggestionText);
$('titleText')?.addEventListener('input',()=>{ ensureAiLyricAnalysis({force:true, applyBest:false, silent:true}); refreshAiSuggestionText(); });
$('subText')?.addEventListener('input',()=>{ ensureAiLyricAnalysis({force:true, applyBest:false, silent:true}); refreshAiSuggestionText(); });
$('aiBgAutoPerson')?.addEventListener('change',()=>{ updateAiScenePeopleRecommendations({applyDefault:false, silent:true}); });
$('aiBgAutoSceneTone')?.addEventListener('change',()=>{ updateAiSceneSettingRecommendations({applyDefault:false, silent:true}); });
$('aiLyricAnalyzeBtn')?.addEventListener('click',()=>{ ensureAiLyricAnalysis({force:true, applyBest:$('aiBgLyricAutoApply')?.checked, silent:false}); refreshAiSuggestionText(); });
$('aiLyricApplyBestBtn')?.addEventListener('click',()=>{ ensureAiLyricAnalysis({force:false, applyBest:false, silent:true}); applyAiLyricRecommendation(0); });
$('aiBgSuggestion')?.addEventListener('input',()=>{ const current=String($('aiBgSuggestion')?.value||'').trim(); aiBgSuggestionUserEdited = !!current && current !== String(aiBgSuggestionAutoCache||'').trim(); });
$('aiSuggestRefreshBtn')?.addEventListener('click',()=>{ ensureAiLyricAnalysis({force:true, applyBest:false, silent:true}); refreshAiSuggestionText({forceOverwrite:true}); setAiBgStatus('추천 프롬프트 보조문구를 새로 만들었습니다. 필요하면 아래 문구를 직접 수정한 뒤 프롬프트를 생성하세요.','ok'); });
$('aiSuggestApplyBtn')?.addEventListener('click',()=>{ applyAiSuggestionText('append'); setAiBgStatus('현재 편집된 추천 보조문구를 추가 요청 칸에 넣었습니다.','ok'); });
$('aiSuggestReplaceBtn')?.addEventListener('click',()=>{ applyAiSuggestionText('replace'); setAiBgStatus('추가 요청을 현재 편집된 추천 보조문구로 교체했습니다.','ok'); });
$('aiBuildPromptBtn')?.addEventListener('click',()=>{ try{ buildAiBackgroundPrompt(); }catch(err){ setAiBgStatus(err?.message||err,'error'); alert(err?.message||err); } });
$('aiCopyPromptBtn')?.addEventListener('click',async()=>{ try{ const p=buildAiBackgroundPrompt(); await copyAiPrompt(p); setAiBgStatus('최신 추가 요청/보조문구를 반영한 프롬프트를 클립보드에 복사했습니다.','ok'); }catch(err){ setAiBgStatus(err?.message||err,'error'); } });
$('aiOpenGenerateBtn')?.addEventListener('click',()=>openAiServiceWithPrompt({variation:false}));
$('aiRegenerateBtn')?.addEventListener('click',()=>openAiServiceWithPrompt({variation:true}));
$('aiImportImageBtn')?.addEventListener('click',async()=>{
  try{
    if(!window.spectrumAi?.chooseAndStoreImage) throw new Error('이미지 가져오기 기능을 사용할 수 없습니다.');
    const songName=String(audio.dataset.name||$('titleText')?.value||'song').replace(/\.[^.]+$/,'');
    const res=await window.spectrumAi.chooseAndStoreImage(songName);
    if(res?.canceled) return;
    if(!res?.ok) throw new Error(res?.error||'이미지 가져오기 실패');
    setAiPreviewFromDataUrl(res.dataUrl,res.filePath,res.fileName);
    setAiBgStatus(`이미지를 가져와 앱 전용 보관 폴더에 복사했습니다: ${res.fileName}. 마음에 들면 ‘배경으로 적용’을 누르세요.`,'ok');
  }catch(err){ setAiBgStatus(err?.message||err,'error'); alert('생성 이미지 가져오기 실패\n\n'+(err?.message||err)); }
});
$('aiApplyImageBtn')?.addEventListener('click',applyAiBackgroundDataUrl);
$('aiOpenFolderBtn')?.addEventListener('click',async()=>{
  try{ const res=await window.spectrumAi?.openFolder?.(); if(!res?.ok) throw new Error(res?.error||'폴더를 열지 못했습니다.'); }
  catch(err){ setAiBgStatus(err?.message||err,'error'); }
});
updateAiGenerateButtonLabel();

const directEdit = {active:false, mode:null, startX:0, startY:0, startPosX:50, startPosY:58, startWidth:82, startRadius:22, startSpeakerScale:60, startLogoX:50, startLogoY:50, startSubtitleX:50, startSubtitleY:82, startTitleX:50, startTitleY:16, startSubTitleX:50, startSubTitleY:21};
function canvasPoint(evt){
  const rect=canvas.getBoundingClientRect();
  return { x:(evt.clientX-rect.left)*canvas.width/rect.width, y:(evt.clientY-rect.top)*canvas.height/rect.height, rect };
}
function isCircularType(){
  return ['circle','doubleCircle','ring','sunburst','petal','flower','ccm','aurora','particle'].includes($('spectrumType').value);
}
function logoGeometry(){
  const w=canvas.width,h=canvas.height;
  const mode=$('logoMode')?.value || 'none';
  const strength=parseFloat($('logoEffectStrength')?.value || 1);
  const t=performance.now()/1000;
  let scale=1, dx=0, dy=0, angle=0;
  if(mode==='pulse') scale += beat*.08*parseFloat($('beatPulse').value)*strength;
  else if(mode==='breathe') scale += Math.sin(t*1.35)*.035*strength;
  else if(mode==='wobble') angle = Math.sin(t*5.2)*.018*strength + (beat-.25)*.055*strength;
  else if(mode==='bounce') dy = -beat*Math.min(w,h)*.018*strength + Math.sin(t*7.5)*beat*Math.min(w,h)*.003*strength;
  // 이전 슬롯의 rotate 값도 비트 흔들림으로 호환
  else if(mode==='rotate') angle = Math.sin(t*5.2)*.018*strength + (beat-.25)*.055*strength;
  const s=Math.min(w,h)*(parseFloat($('logoScale')?.value || 15)/100)*Math.max(.72,scale);
  const x=w*(parseFloat($('logoX')?.value || 50)/100)+dx;
  const y=h*(parseFloat($('logoY')?.value || 50)/100)+dy;
  return {x,y,s,r:s/2,angle,strength,mode,t};
}
function hitLogoControl(pt){
  if(!logoImage) return false;
  const g=logoGeometry();
  return Math.hypot(pt.x-g.x, pt.y-g.y) <= Math.max(g.r, 24);
}
function currentClassicSpeakerModel(){
  return $('speakerModel')?.value || 'walnut3way';
}
function classicSpeakerAspectRatio(model=currentClassicSpeakerModel()){
  if(model==='creamGrille') return 1.28;
  if(model==='hornStudio') return 1.55;
  return 1.68;
}
function classicSpeakerGeometry(){
  const {x:cx,y:cy}=specCenter();
  const totalW=specW();
  const maxH=Math.max(canvas.height*.16,specH());
  const speakerScale=clamp(parseFloat($('speakerScale')?.value || 60),10,150)/100;
  const model=currentClassicSpeakerModel();
  const aspect=classicSpeakerAspectRatio(model);
  let cabinetW=clamp(totalW*.19*speakerScale,canvas.width*.012,canvas.width*.30);
  let cabinetH=cabinetW*aspect;
  const maxAllowedH=Math.min(canvas.height*.78,Math.max(canvas.height*.08,maxH*2.20));
  if(cabinetH>maxAllowedH){ cabinetH=maxAllowedH; cabinetW=cabinetH/aspect; }
  const left=cx-cabinetW/2, right=cx+cabinetW/2, top=cy-cabinetH/2, bottom=cy+cabinetH/2;
  return {cx,cy,totalW,maxH,speakerScale,model,aspect,cabinetW,cabinetH,left,right,top,bottom};
}
function hitClassicSpeakerResize(pt){
  if($('spectrumType')?.value!=='classicSpeaker') return false;
  const g=classicSpeakerGeometry();
  const hs=Math.max(18,Math.min(34,g.cabinetW*.20));
  return Math.abs(pt.x-g.right)<=hs && Math.abs(pt.y-g.bottom)<=hs;
}
function hitClassicSpeakerBody(pt){
  if($('spectrumType')?.value!=='classicSpeaker') return false;
  const g=classicSpeakerGeometry();
  return pt.x>=g.left && pt.x<=g.right && pt.y>=g.top && pt.y<=g.bottom;
}
function hitSpectrumControl(pt){
  const {x:cx,y:cy}=specCenter();
  const w=specW();
  const h=Math.max(40, specH());
  const circular=isCircularType();
  const r=Math.min(canvas.width,canvas.height)*parseFloat($('radiusBase').value)/100;
  if(circular){
    const dist=Math.hypot(pt.x-cx, pt.y-cy);
    if(Math.abs(dist-r) < Math.max(28, r*.16)) return 'resize';
    if(dist < Math.max(r+specH()*.28, 80)) return 'move';
    return null;
  }
  const left=cx-w/2, right=cx+w/2, top=cy-h, bottom=cy+h;
  const nearRight=Math.abs(pt.x-right) < 34 && pt.y > top-40 && pt.y < bottom+40;
  const nearLeft=Math.abs(pt.x-left) < 34 && pt.y > top-40 && pt.y < bottom+40;
  if(nearRight || nearLeft) return 'resize';
  if(pt.x > left && pt.x < right && pt.y > top-45 && pt.y < bottom+45) return 'move';
  return null;
}
function updateCanvasCursor(evt){
  if(directEdit.active) return;
  const pt=canvasPoint(evt);
  if(hitTitleControl(pt) || hitSubTitleControl(pt)){ canvas.style.cursor='grab'; return; }
  if(hitSubtitleControl(pt)){ canvas.style.cursor='grab'; return; }
  if(hitLogoControl(pt)){ canvas.style.cursor='grab'; return; }
  if(hitClassicSpeakerResize(pt)){ canvas.style.cursor='nwse-resize'; return; }
  const hit=hitSpectrumControl(pt);
  canvas.style.cursor = hit === 'resize' ? 'ew-resize' : (hit === 'move' ? 'grab' : 'default');
}
function drawDirectEditGuides(){
  if(recorder && recorder.state === 'recording') return;
  const {x:cx,y:cy}=specCenter();
  const circular=isCircularType();
  ctx.save();
  ctx.globalAlpha=.72;
  ctx.setLineDash([10,8]);
  ctx.lineWidth=Math.max(2, canvas.width/900);
  ctx.strokeStyle='rgba(248,213,107,.72)';
  ctx.fillStyle='rgba(248,213,107,.95)';
  ctx.shadowBlur=10; ctx.shadowColor='rgba(248,213,107,.45)';
  const drawTextGuide=(b,label)=>{ if(!b) return; ctx.save(); ctx.setLineDash([7,6]); ctx.strokeStyle='rgba(103,215,255,.72)'; ctx.fillStyle='rgba(103,215,255,.95)'; ctx.shadowColor='rgba(103,215,255,.35)'; ctx.strokeRect(b.left,b.top,Math.max(1,b.right-b.left),Math.max(1,b.bottom-b.top)); ctx.setLineDash([]); ctx.beginPath(); ctx.arc(b.x,b.y,5,0,Math.PI*2); ctx.fill(); ctx.restore(); };
  drawTextGuide(lastTitleBounds,'제목'); drawTextGuide(lastSubTitleBounds,'부제');
  if(circular){
    const r=Math.min(canvas.width,canvas.height)*parseFloat($('radiusBase').value)/100;
    ctx.beginPath(); ctx.arc(cx,cy,r,0,Math.PI*2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(cx,cy,8,0,Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx+r,cy,11,0,Math.PI*2); ctx.fill();
  } else if($('spectrumType')?.value==='classicSpeaker') {
    const g=classicSpeakerGeometry();
    // 전체 스펙트럼 영역은 얇게, 스피커 자체는 별도 선택 박스로 표시
    const w=specW(), h=Math.max(40,specH());
    ctx.globalAlpha=.32;
    ctx.strokeRect(cx-w/2,cy-h,w,h*2);
    ctx.globalAlpha=.86;
    ctx.strokeRect(g.left,g.top,g.cabinetW,g.cabinetH);
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(cx,cy,7,0,Math.PI*2); ctx.fill();
    const hs=Math.max(14,Math.min(24,g.cabinetW*.14));
    ctx.fillRect(g.right-hs/2,g.bottom-hs/2,hs,hs);
  } else {
    const w=specW(), h=Math.max(40, specH());
    ctx.strokeRect(cx-w/2, cy-h, w, h*2);
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(cx,cy,8,0,Math.PI*2); ctx.fill();
    ctx.fillRect(cx+w/2-8, cy-34, 16, 68);
  }
  ctx.restore();
}
function openStyleMenu(evt){
  evt.preventDefault();
  const menu=$('styleContextMenu'); if(!menu) return;
  const select=$('spectrumType');
  menu.innerHTML='';
  [...select.options].forEach(opt=>{
    const b=document.createElement('button');
    b.type='button'; b.textContent=opt.textContent;
    if(opt.value===select.value) b.classList.add('active');
    b.onclick=()=>{ setControlValue('spectrumType', opt.value); menu.hidden=true; setStatus(`스펙트럼 스타일 변경: ${opt.textContent}`); };
    menu.appendChild(b);
  });
  const card=canvas.parentElement.getBoundingClientRect();
  menu.style.left=`${evt.clientX-card.left}px`;
  menu.style.top=`${evt.clientY-card.top}px`;
  menu.hidden=false;
}
canvas.addEventListener('contextmenu', openStyleMenu);
document.addEventListener('click', e=>{ const m=$('styleContextMenu'); if(m && !m.hidden && !m.contains(e.target)) m.hidden=true; });
canvas.addEventListener('mousemove', evt=>{
  if(!directEdit.active){ updateCanvasCursor(evt); return; }
  const pt=canvasPoint(evt);
  if(directEdit.mode==='titleMove'){
    const dx=(pt.x-directEdit.startX)/canvas.width*100;
    const dy=(pt.y-directEdit.startY)/canvas.height*100;
    setControlValue('titleX', directEdit.startTitleX + dx);
    setControlValue('textY', directEdit.startTitleY + dy);
  } else if(directEdit.mode==='subTitleMove'){
    const dx=(pt.x-directEdit.startX)/canvas.width*100;
    const dy=(pt.y-directEdit.startY)/canvas.height*100;
    setControlValue('subTitleX', directEdit.startSubTitleX + dx);
    setControlValue('subTitleY', directEdit.startSubTitleY + dy);
  } else if(directEdit.mode==='subtitleMove'){
    const dx=(pt.x-directEdit.startX)/canvas.width*100;
    const dy=(pt.y-directEdit.startY)/canvas.height*100;
    setControlValue('subtitleX', directEdit.startSubtitleX + dx);
    setControlValue('subtitleY', directEdit.startSubtitleY + dy);
  } else if(directEdit.mode==='logoMove'){
    const dx=(pt.x-directEdit.startX)/canvas.width*100;
    const dy=(pt.y-directEdit.startY)/canvas.height*100;
    setControlValue('logoX', directEdit.startLogoX + dx);
    setControlValue('logoY', directEdit.startLogoY + dy);
  } else if(directEdit.mode==='move'){
    const dx=(pt.x-directEdit.startX)/canvas.width*100;
    const dy=(pt.y-directEdit.startY)/canvas.height*100;
    setControlValue('posX', directEdit.startPosX + dx);
    setControlValue('posY', directEdit.startPosY + dy);
  } else if(directEdit.mode==='speakerResize'){
    const g=classicSpeakerGeometry();
    const startCenterX=g.cx, startCenterY=g.cy;
    const targetW=Math.max(canvas.width*.035,Math.abs(pt.x-startCenterX)*2);
    const targetH=Math.max(canvas.height*.06,Math.abs(pt.y-startCenterY)*2);
    const targetByH=targetH/1.68;
    const desiredW=Math.max(targetW,targetByH);
    const baseW=Math.max(1,directEdit.startSpeakerBaseW || (specW()*.19));
    const pct=desiredW/baseW*100;
    setControlValue('speakerScale', pct);
  } else if(directEdit.mode==='resize'){
    const {x:cx}=specCenter();
    if(isCircularType()){
      const rPx=Math.max(10, Math.abs(pt.x-cx));
      const pct=rPx/Math.min(canvas.width,canvas.height)*100;
      setControlValue('radiusBase', pct);
    } else {
      const halfPx=Math.max(canvas.width*.08, Math.abs(pt.x-cx));
      const pct=halfPx*2/canvas.width*100;
      setControlValue('specWidth', pct);
    }
  }
});
canvas.addEventListener('mousedown', evt=>{
  if(evt.button !== 0) return;
  const pt=canvasPoint(evt);
  const titleHit=hitTitleControl(pt);
  const subTitleHit=hitSubTitleControl(pt);
  const subtitleHit=hitSubtitleControl(pt);
  const logoHit=hitLogoControl(pt);
  const speakerResizeHit=hitClassicSpeakerResize(pt);
  const hit=titleHit ? 'titleMove' : (subTitleHit ? 'subTitleMove' : (subtitleHit ? 'subtitleMove' : (logoHit ? 'logoMove' : (speakerResizeHit ? 'speakerResize' : hitSpectrumControl(pt)))));
  if(!hit) return;
  evt.preventDefault();
  const menu=$('styleContextMenu'); if(menu) menu.hidden=true;
  directEdit.active=true; directEdit.mode=hit; directEdit.startX=pt.x; directEdit.startY=pt.y;
  directEdit.startPosX=parseFloat($('posX').value); directEdit.startPosY=parseFloat($('posY').value);
  directEdit.startWidth=parseFloat($('specWidth').value); directEdit.startRadius=parseFloat($('radiusBase').value);
  directEdit.startSpeakerScale=parseFloat($('speakerScale')?.value || 60);
  directEdit.startSpeakerBaseW=Math.max(1,specW()*.19);
  directEdit.startLogoX=parseFloat($('logoX')?.value || 50); directEdit.startLogoY=parseFloat($('logoY')?.value || 50);
  directEdit.startSubtitleX=parseFloat($('subtitleX')?.value || 50); directEdit.startSubtitleY=parseFloat($('subtitleY')?.value || 82);
  directEdit.startTitleX=parseFloat($('titleX')?.value || 50); directEdit.startTitleY=parseFloat($('textY')?.value || 16);
  directEdit.startSubTitleX=parseFloat($('subTitleX')?.value || 50); directEdit.startSubTitleY=parseFloat($('subTitleY')?.value || 21);
  canvas.classList.add('dragging');
  setStatus(hit==='titleMove' ? '마우스로 제목 위치 이동 중' : (hit==='subTitleMove' ? '마우스로 부제 위치 이동 중' : (hit==='subtitleMove' ? '마우스로 자막 위치 이동 중' : (hit==='logoMove' ? '마우스로 로고 위치 이동 중' : (hit==='speakerResize' ? '마우스로 고전 스피커 크기 조절 중' : (hit==='move' ? '마우스로 스펙트럼 위치 이동 중' : '마우스로 스펙트럼 크기 조절 중'))))));
});
window.addEventListener('mouseup', ()=>{
  if(!directEdit.active) return;
  directEdit.active=false; directEdit.mode=null; canvas.classList.remove('dragging');
  setStatus('직접 조작 적용 완료');
});
canvas.addEventListener('mouseleave', evt=>{ if(!directEdit.active) canvas.style.cursor='default'; });
canvas.addEventListener('wheel', evt=>{
  const pt=canvasPoint(evt);
  if(hitClassicSpeakerBody(pt)){
    evt.preventDefault();
    const current=parseFloat($('speakerScale')?.value || 60);
    const delta=evt.deltaY < 0 ? 3 : -3;
    setControlValue('speakerScale', current + delta);
    setStatus(`고전 스피커 크기: ${$('speakerScale').value}%`);
    return;
  }
  if(!hitLogoControl(pt)) return;
  evt.preventDefault();
  const current=parseFloat($('logoScale')?.value || 15);
  const delta=evt.deltaY < 0 ? 1 : -1;
  setControlValue('logoScale', current + delta);
  setStatus(`로고 크기: ${$('logoScale').value}%`);
}, {passive:false});
$('resetLogoBtn')?.addEventListener('click', ()=>{
  setControlValue('logoX',50); setControlValue('logoY',50); setControlValue('logoScale',15); setControlValue('logoEffectStrength',1);
  setStatus('로고 위치와 크기를 초기화했습니다.');
});
function nudgeTextPosition(kind,dx,dy){
  const xId=kind==='title'?'titleX':'subTitleX';
  const yId=kind==='title'?'textY':'subTitleY';
  const x=parseFloat($(xId)?.value || 50);
  const y=parseFloat($(yId)?.value || (kind==='title'?16:21));
  setControlValue(xId,x+dx); setControlValue(yId,y+dy);
  setStatus(`${kind==='title'?'제목':'부제'} 위치: X ${$(xId)?.value}% / Y ${$(yId)?.value}%`);
}
[['titleNudgeLeft',-0.5,0],['titleNudgeRight',0.5,0],['titleNudgeUp',0,-0.5],['titleNudgeDown',0,0.5]].forEach(([id,dx,dy])=>$(id)?.addEventListener('click',()=>nudgeTextPosition('title',dx,dy)));
[['subTitleNudgeLeft',-0.5,0],['subTitleNudgeRight',0.5,0],['subTitleNudgeUp',0,-0.5],['subTitleNudgeDown',0,0.5]].forEach(([id,dx,dy])=>$(id)?.addEventListener('click',()=>nudgeTextPosition('subtitle',dx,dy)));
$('resetTitlePositionBtn')?.addEventListener('click',()=>{ setControlValue('titleX',50); setControlValue('textY',16); setStatus('제목 위치를 초기화했습니다.'); });
$('resetSubTitlePositionBtn')?.addEventListener('click',()=>{ setControlValue('subTitleX',50); setControlValue('subTitleY',21); setStatus('부제 위치를 초기화했습니다.'); });
$('resetSubtitlePositionBtn')?.addEventListener('click', ()=>{
  setControlValue('subtitleX',50); setControlValue('subtitleY',82); setControlValue('subtitleFontSize',1);
  setStatus('자막 위치를 가운데 아래로 초기화했습니다.');
});
$('subtitleClearBtn')?.addEventListener('click', clearSubtitle);
$('loadSystemFontsBtn')?.addEventListener('click',()=>loadInstalledSystemFonts(true));
$('subtitleBrowseBtn')?.addEventListener('click', async()=>{
  try{
    if(window.spectrumFiles?.chooseSubtitle){
      const res=await window.spectrumFiles.chooseSubtitle();
      if(res?.canceled) return;
      await loadSubtitlePayload(res);
    }else{
      $('subtitleFile')?.click();
    }
  }catch(err){
    updateSubtitleStatus(`자막 불러오기 실패: ${err?.message||err}`,'error');
    alert('자막 파일을 불러오지 못했습니다.\n\n'+(err?.message||err));
  }
});
$('subtitleFile')?.addEventListener('change', async e=>{
  const file=e.target.files?.[0]; if(!file) return;
  try{
    const bytes=new Uint8Array(await file.arrayBuffer());
    applySubtitleText(decodeSubtitleBytes(bytes),subtitleFormatFromName(file.name),file.name);
  }catch(err){
    updateSubtitleStatus(`자막 불러오기 실패: ${err?.message||err}`,'error');
    alert('자막 파일을 불러오지 못했습니다.\n\n'+(err?.message||err));
  } finally { e.target.value=''; }
});
$('lyricsMode')?.addEventListener('change',()=>{
  subtitleLayoutCache.key='';
  if($('lyricsMode').value==='none') lastSubtitleBounds=null;
});
['subtitleLinesPerScreen','subtitleFont','subtitleCustomFont','subtitleFontSize','subtitleWeight','subtitleStyle','subtitleColor','subtitleOutlineColor','subtitleOutlineStrength','subtitleBgColor','subtitleBgOpacity','subtitleX','subtitleY'].forEach(id=>$(id)?.addEventListener('input',()=>{ subtitleLayoutCache.key=''; }));
['subtitleLinesPerScreen','subtitleFont','subtitleStyle'].forEach(id=>$(id)?.addEventListener('change',()=>{ subtitleLayoutCache.key=''; }));


function setStatus(text){ $('audioStatus').textContent = text; }
function rand(a,b){ return a + Math.random()*(b-a); }
function clamp(v,a,b){ return Math.max(a, Math.min(b, v)); }
function lerp(a,b,t){ return a + (b-a)*t; }

function formatTime(sec){
  if(!Number.isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec/60);
  const s = Math.floor(sec%60);
  return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
}
function updateRecordUI(message, percent=0, done=false){
  const panel=$('recordPanel'), msg=$('recordMessage'), pct=$('recordPercent'), bar=$('recordProgressBar'), time=$('recordTime');
  if(!panel) return;
  panel.classList.add('active');
  panel.classList.toggle('done', !!done);
  msg.textContent = message;
  const p = clamp(percent, 0, 100);
  pct.textContent = `${Math.round(p)}%`;
  bar.style.width = `${p}%`;
  const elapsed = recordingStartTime ? Math.max(0, (performance.now()-recordingStartTime)/1000) : 0;
  const total = recordingDuration || audio.duration || 0;
  time.textContent = `${formatTime(elapsed)} / ${formatTime(total)}`;
}
function startRecordProgress(){
  clearInterval(recordingTimer);
  recordingStartTime = performance.now();
  recordingDuration = Number.isFinite(audio.duration) ? audio.duration : 0;
  updateRecordUI('녹화 진행 중...', 0, false);
  recordingTimer = setInterval(()=>{
    const total = recordingDuration || audio.duration || 0;
    const current = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
    const percent = total > 0 ? (current / total) * 100 : 0;
    updateRecordUI('녹화 진행 중...', percent, false);
  }, 250);
}
function finishRecordProgress(){
  clearInterval(recordingTimer);
  recordingTimer = null;
  updateRecordUI('녹화 완료 — 파일 저장을 준비했습니다.', 100, true);
}
function resetRecordProgress(){
  clearInterval(recordingTimer);
  recordingTimer = null;
  updateRecordUI('녹화 대기 중', 0, false);
}


function pickRecorderOptions(){
  const requested = $('exportFormat')?.value || 'webm';
  if(requested === 'premiere'){
    const premiereCandidates = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm'
    ];
    for(const mimeType of premiereCandidates){
      if(window.MediaRecorder && MediaRecorder.isTypeSupported(mimeType)){
        return {options:{mimeType}, ext:'webm', actual:mimeType, premiere:true};
      }
    }
  }
  const mp4Candidates = [
    'video/mp4;codecs="avc1.42E01E,mp4a.40.2"',
    'video/mp4;codecs="h264,aac"',
    'video/mp4'
  ];
  const webmCandidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm'
  ];
  const candidates = requested === 'mp4' ? mp4Candidates : webmCandidates;
  for(const mimeType of candidates){
    if(window.MediaRecorder && MediaRecorder.isTypeSupported(mimeType)){
      return {options:{mimeType}, ext: requested === 'mp4' ? 'mp4' : 'webm', actual:mimeType};
    }
  }
  if(requested === 'mp4'){
    alert('현재 브라우저는 MediaRecorder MP4 녹화를 지원하지 않습니다. WebM으로 저장합니다. MP4가 꼭 필요하면 Electron/FFmpeg 버전에서 안정적으로 구현하는 것이 좋습니다.');
    if($('exportFormat')) $('exportFormat').value = 'webm';
  }
  for(const mimeType of webmCandidates){
    if(window.MediaRecorder && MediaRecorder.isTypeSupported(mimeType)){
      return {options:{mimeType}, ext:'webm', actual:mimeType};
    }
  }
  return {options:{}, ext:'webm', actual:'video/webm'};
}

async function rewindForRecording(){
  audio.pause();
  try { audio.currentTime = 0; } catch(e) {}
  rotation = 0;
  particles = [];
  musicNotes = [];
  lastMusicNoteSpawn = 0;
  speakerWooferEnergy = 0;
  smoothBands = [];
  displayBands = [];
  beat = 0;
  await new Promise(resolve => {
    if(Math.abs((audio.currentTime || 0)) < 0.05) return resolve();
    const done = () => { audio.removeEventListener('seeked', done); resolve(); };
    audio.addEventListener('seeked', done, {once:true});
    setTimeout(resolve, 800);
  });
}

function setupAudio(){
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    analyser = audioCtx.createAnalyser();
    source = audioCtx.createMediaElementSource(audio);
    source.connect(analyser);
    analyser.connect(audioCtx.destination);
  }

  // 저장 슬롯/구버전 프로젝트에서 비어 있거나 잘못된 FFT 값이 들어와도
  // Web Audio API가 요구하는 32~32768 사이의 2의 거듭제곱 값으로 보정한다.
  const fftEl = $('fftSize');
  const allowedFftSizes = [32,64,128,256,512,1024,2048,4096,8192,16384,32768];
  let requestedFft = Number.parseInt(fftEl?.value, 10);
  if(!allowedFftSizes.includes(requestedFft)) requestedFft = 8192;
  if(fftEl && fftEl.value !== String(requestedFft)) fftEl.value = String(requestedFft);
  analyser.fftSize = requestedFft;

  const smoothingEl = $('smoothing');
  let smoothingValue = Number.parseFloat(smoothingEl?.value);
  if(!Number.isFinite(smoothingValue)) smoothingValue = 0.82;
  smoothingValue = clamp(smoothingValue, 0, 0.99);
  if(smoothingEl && smoothingEl.value !== String(smoothingValue)) smoothingEl.value = String(smoothingValue);
  analyser.smoothingTimeConstant = smoothingValue;

  bufferLength = analyser.frequencyBinCount;
  dataArray = new Uint8Array(bufferLength);
  timeArray = new Uint8Array(bufferLength);
}

let currentAudioObjectUrl = null;
$('audioFile').addEventListener('change', e => {
  const file = e.target.files[0]; if (!file) return;
  try {
    // Clear the previous song's timed lyrics immediately before searching for the new matching subtitle.
    subtitleCues=[]; subtitleDisplayGroups=[]; subtitleCueToGroup=[]; subtitleFileName=''; subtitleFormat=''; lastSubtitleBounds=null; subtitleLayoutCache.key='';
    resetAiBackgroundForNewSong({reason:'새 음악'});
    updateSubtitleStatus('새 음악을 불러왔습니다. 이전 자막을 해제하고 같은 이름 자막을 새로 찾습니다.');
    audio.pause();
    if (currentAudioObjectUrl) URL.revokeObjectURL(currentAudioObjectUrl);
    currentAudioObjectUrl = URL.createObjectURL(file);
    audio.src = currentAudioObjectUrl;
    audio.dataset.name = file.name; audio.dataset.type = file.type;
    audio.load();
    smoothBands=[]; displayBands=[]; particles=[]; musicNotes=[]; lastMusicNoteSpawn=0; speakerWooferEnergy=0; beat=0; rotation=0;
    setStatus(`원본 오디오 로드 중: ${file.name}`);
    audio.oncanplay = () => setStatus(`원본 오디오 준비 완료: ${file.name}`);
    audio.onerror = () => {
      const err = audio.error ? `코드 ${audio.error.code}` : '알 수 없는 오류';
      setStatus(`오디오 로드 실패: ${err}`);
      alert('오디오 파일을 불러오지 못했습니다. MP3 또는 WAV 파일로 다시 시도해 주세요.\n\n' + err);
    };
    tryAutoLoadSubtitle(file);
  } catch (err) {
    setStatus('오디오 로드 오류');
    alert('오디오 파일 로드 중 오류가 발생했습니다.\n\n' + (err && err.message ? err.message : err));
  }
});
$('bgFile').addEventListener('change', e => {
  const file = e.target.files[0]; if (!file) return;
  aiBgApplied=false;
  const url = URL.createObjectURL(file);
  if (file.type.startsWith('video/')) { bgVideo.src = url; bgVideoActive = true; bgImage = null; bgVideo.play(); }
  else { const img = new Image(); img.onload = () => { bgImage = img; bgVideoActive = false; }; img.src = url; }
});
$('logoFile').addEventListener('change', async e => {
  const file = e.target.files[0]; if (!file) return;
  const localUrl = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => { logoImage = img; try{ URL.revokeObjectURL(localUrl); }catch(_){} };
  img.src = localUrl;
  try{
    const sourcePath=window.spectrumFiles?.getPathForFile?.(file)||'';
    if(sourcePath && window.spectrumLogo?.storeImage){
      const res=await window.spectrumLogo.storeImage(sourcePath);
      if(res?.ok){ logoStoredPath=res.filePath||''; logoStoredName=res.fileName||file.name||''; if($('logoAssetStatus')) $('logoAssetStatus').textContent=`현재 로고/앨범아트: ${logoStoredName} · 슬롯 저장 가능`; setStatus(`로고/앨범아트 선택 및 슬롯용 보관 완료: ${logoStoredName}`); }
      else console.warn('로고/앨범아트 보관 실패',res?.error||'');
    }
  }catch(err){ console.warn('로고/앨범아트 슬롯 보관 준비 실패',err); }
});
async function restoreStoredLogoAsset(filePath){
  if(!filePath || !window.spectrumLogo?.readStoredImage) return;
  try{
    const res=await window.spectrumLogo.readStoredImage(filePath);
    if(!res?.ok){ console.warn('슬롯 로고 복원 실패',res?.error||''); return; }
    const img=new Image();
    img.onload=()=>{ logoImage=img; logoStoredPath=res.filePath||filePath; logoStoredName=res.fileName||''; if($('logoAssetStatus')) $('logoAssetStatus').textContent=`슬롯에서 복원된 로고/앨범아트: ${logoStoredName||'저장 이미지'}`; };
    img.src=res.dataUrl;
  }catch(err){ console.warn('슬롯 로고 복원 실패',err); }
}

async function waitForAudioReady(){
  if(!audio.src) throw new Error('먼저 음악 파일을 업로드해 주세요.');
  if(audio.readyState >= 2) return;
  await new Promise((resolve, reject)=>{
    const ok=()=>{ cleanup(); resolve(); };
    const fail=()=>{ cleanup(); reject(new Error('오디오 파일을 재생 준비할 수 없습니다.')); };
    const cleanup=()=>{ audio.removeEventListener('canplay', ok); audio.removeEventListener('loadeddata', ok); audio.removeEventListener('error', fail); };
    audio.addEventListener('canplay', ok, {once:true});
    audio.addEventListener('loadeddata', ok, {once:true});
    audio.addEventListener('error', fail, {once:true});
    setTimeout(ok, 2500);
  });
}
$('playBtn').onclick = async () => {
  try{
    await waitForAudioReady();
    setupAudio();
    await audioCtx.resume();
    await audio.play();
    setStatus('실제 오디오 분석/재생 중');
  } catch(err){
    const msg = err && err.message ? err.message : String(err);
    setStatus('재생/분석 시작 실패');
    alert('재생/분석을 시작하지 못했습니다.\n\n' + msg);
  }
};
$('pauseBtn').onclick = () => { audio.pause(); setStatus('일시정지'); };
$('resetBtn').onclick = () => { audio.pause(); audio.currentTime=0; rotation=0; particles=[]; musicNotes=[]; lastMusicNoteSpawn=0; speakerWooferEnergy=0; smoothBands=[]; displayBands=[]; beat=0; };
$('fftSize').onchange = () => { if(audioCtx) setupAudio(); };
$('spectrumLook')?.addEventListener('change', e => applySpectrumLookPreset(e.target.value));
$('spectrumType')?.addEventListener('change',()=>{ musicNotes=[]; lastMusicNoteSpawn=0; speakerWooferEnergy=0; });
$('speakerModel')?.addEventListener('change',()=>{ musicNotes=[]; lastMusicNoteSpawn=0; speakerWooferEnergy=0; });
$('smoothing').oninput = () => { if(analyser) analyser.smoothingTimeConstant = parseFloat($('smoothing').value); };
$('aspectRatio').onchange = resizeAspect;
if($('outputResolution')) $('outputResolution').onchange = resizeAspect;

function resizeAspect(){
  const ratio = $('aspectRatio').value;
  const res = $('outputResolution')?.value || '1080';
  const longSide = res === '720' ? 1280 : res === '1440' ? 2560 : res === '2160' ? 3840 : 1920;
  if (ratio === '9:16') { canvas.width=Math.round(longSide*9/16); canvas.height=longSide; }
  else if (ratio === '1:1') { canvas.width=Math.min(longSide, 2160); canvas.height=Math.min(longSide, 2160); }
  else { canvas.width=longSide; canvas.height=Math.round(longSide*9/16); }
  particles=[]; musicNotes=[]; lastMusicNoteSpawn=0; speakerWooferEnergy=0;
}
resizeAspect();

function normalizeEffectId(el){
  if(!el) return 'none';
  const raw=String(el.value||'').trim();
  const label=String(el.selectedOptions?.[0]?.textContent||'').trim();
  const probe=(raw+' '+label).toLowerCase().replace(/\s+/g,'');
  if(
    probe.includes('cinematicfloat') ||
    probe.includes('cinematicfloating') ||
    probe.includes('floatinglight') ||
    probe.includes('시네마틱') ||
    probe.includes('부유광')
  ) return 'cinematicFloat';
  return raw;
}
function activeEffects(){
  const values=[
    normalizeEffectId($('effectPrimary')),
    normalizeEffectId($('effectSecondary'))
  ].filter(v=>v&&v!=='none');
  return [...new Set(values)];
}
const particleEffectTypes=new Set(['fireflies','cinematicFloat','lightDust','bokeh','sunDust','flowerPetals']);
function ensureParticles(){
  const baseTarget=parseInt($('effectDensity')?.value||'48',10);
  const effects=activeEffects().filter(x=>particleEffectTypes.has(x));
  if(!effects.length){ particles=[]; return; }
  const flowerOnly = effects.length===1 && effects[0]==='flowerPetals';
  const flowerActive = effects.includes('flowerPetals');
  const cinematicOnly = effects.length===1 && effects[0]==='cinematicFloat';
  const cinematicActive = effects.includes('cinematicFloat');
  const target = flowerOnly ? Math.max(6, Math.min(14, Math.round(baseTarget*.24))) : cinematicOnly ? Math.max(32, Math.min(100, Math.round(baseTarget*1.25))) : baseTarget;
  particles=particles.filter(p=>effects.includes(p.type));
  while(particles.length<target){
    let type=effects[Math.floor(Math.random()*effects.length)];
    if(flowerActive && !flowerOnly && Math.random()<.22) type='flowerPetals';
    if(cinematicActive && !cinematicOnly && Math.random()<.34) type='cinematicFloat';
    particles.push(makeParticle(type));
  }
  if(particles.length>target) particles.length=target;
}
function makeParticle(type){
  const drift = rand(-.25,.25);
  const p={type,x:rand(0,canvas.width),y:rand(0,canvas.height),r:rand(1,4),a:rand(.15,.75),vx:drift,vy:rand(-.12,.22),life:rand(0,999),phase:rand(0,Math.PI*2),angle:rand(0,Math.PI*2),spin:rand(-.03,.03),swing:rand(.3,1.2),tilt:rand(-1,1)};
  if(type==='fireflies'){
    p.x=rand(canvas.width*.08,canvas.width*.92); p.y=rand(canvas.height*.18,canvas.height*.88); p.r=rand(1.1,3.0); p.a=rand(.25,.82); p.vx=rand(-.45,.45); p.vy=rand(-.28,.28);
  } else if(type==='cinematicFloat'){
    // R6.1: three clearly visible depth planes — far dust, mid glow, near soft bokeh.
    const roll=Math.random();
    p.depth=roll<.45?0:(roll<.85?1:2);
    p.x=rand(-canvas.width*.04,canvas.width*1.04);
    p.y=rand(canvas.height*.06,canvas.height*.98);
    if(p.depth===0){ p.r=rand(1.2,2.8); p.a=rand(.24,.52); p.vx=rand(.015,.065); p.vy=rand(-.085,-.018); p.swing=rand(.18,.50); }
    else if(p.depth===1){ p.r=rand(3.0,8.2); p.a=rand(.30,.66); p.vx=rand(.025,.095); p.vy=rand(-.105,-.026); p.swing=rand(.35,.82); }
    else { p.r=rand(18,48); p.a=rand(.12,.30); p.vx=rand(.010,.052); p.vy=rand(-.052,-.010); p.swing=rand(.22,.62); }
    p.phase=rand(0,Math.PI*2); p.life=rand(0,1600); p.driftPhase=rand(0,Math.PI*2);
  } else if(type==='lightDust'){
    p.r=rand(.8,2.6); p.a=rand(.12,.55); p.vx=rand(-.12,.16); p.vy=rand(-.18,.04);
  } else if(type==='bokeh'){
    p.r=rand(26,76); p.a=rand(.05,.18); p.vx=rand(-.04,.05); p.vy=rand(-.03,.03);
  } else if(type==='sunDust'){
    p.x=rand(0,canvas.width*.82); p.y=rand(0,canvas.height*.82); p.r=rand(.8,2.6); p.a=rand(.10,.42); p.vx=rand(.03,.22); p.vy=rand(.04,.18);
  } else if(type==='flowerPetals'){
    const hero=Math.random()<.14;
    p.x=rand(-canvas.width*.06, canvas.width*.10);
    p.y=rand(canvas.height*.78, canvas.height*.98);
    p.r=hero ? rand(18,30) : rand(8,18);
    p.a=hero ? rand(.80,.98) : rand(.62,.88);
    p.vx=hero ? rand(.34,.52) : rand(.24,.40);
    p.vy=hero ? rand(-.20,-.08) : rand(-.16,-.06);
    p.spin=rand(-.003,.003);
    p.swing=hero ? rand(.45,.95) : rand(.25,.70);
    p.tilt=rand(-.18,.18);
    p.angle=rand(-.18,.18);
  }
  return p;
}

function getRenderMode(){ return $('renderMode')?.value || 'full'; }
function getPassBackground(){ return $('passBackground')?.value || 'transparent'; }
function isLayerMode(){ return getRenderMode() !== 'full'; }
function prepareLayerCanvas(){
  const mode=getRenderMode();
  if(mode==='full' || mode==='background') return false;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  const bg=getPassBackground();
  if(bg==='green'){ ctx.fillStyle='#00ff00'; ctx.fillRect(0,0,canvas.width,canvas.height); }
  else if(bg==='blue'){ ctx.fillStyle='#005dff'; ctx.fillRect(0,0,canvas.width,canvas.height); }
  else if(bg==='black'){ ctx.fillStyle='#000000'; ctx.fillRect(0,0,canvas.width,canvas.height); }
  return true;
}
function activeRenderPasses(){ return [...document.querySelectorAll('.renderPass:checked')].map(x=>x.value); }
function updateCompositePreviewClass(){
  const card=canvas?.parentElement; if(!card) return;
  card.classList.toggle('transparent-preview', isLayerMode() && getPassBackground()==='transparent');
}

function drawBackground(){
  const w=canvas.width,h=canvas.height;
  const g=ctx.createRadialGradient(w*.5,h*.35,10,w*.5,h*.5,Math.max(w,h));
  g.addColorStop(0,'#24365d'); g.addColorStop(1,'#05070d');
  ctx.fillStyle=g; ctx.fillRect(0,0,w,h);
  if(bgVideoActive && bgVideo.readyState>=2) drawCover(bgVideo,w,h);
  if(bgImage) drawCover(bgImage,w,h);
  ctx.fillStyle='rgba(0,0,0,.30)'; ctx.fillRect(0,0,w,h);
}
function drawCover(media,w,h){
  const mw = media.videoWidth || media.width, mh = media.videoHeight || media.height;
  if(!mw||!mh)return; const s=Math.max(w/mw,h/mh), nw=mw*s, nh=mh*s;
  ctx.drawImage(media,(w-nw)/2,(h-nh)/2,nw,nh);
}

function getAudio(){
  if(analyser && !audio.paused){ analyser.getByteFrequencyData(dataArray); analyser.getByteTimeDomainData(timeArray); }
  else {
    if(!dataArray){ dataArray=new Uint8Array(bufferLength); timeArray=new Uint8Array(bufferLength); }
    // 대기/일시정지 상태에서는 가짜 데모 스펙트럼을 만들지 않습니다.
    dataArray.fill(0);
    timeArray.fill(128);
  }
  updateEnergy();
}
function updateEnergy(){
  let sum=0, bass=0, bassN=0;
  for(let i=0;i<bufferLength;i++){ const v=dataArray[i]/255; sum+=v*v; if(i<bufferLength*.08){bass+=v; bassN++;} }
  const rms=Math.sqrt(sum/bufferLength);
  avgEnergy = avgEnergy*.96 + rms*.04;
  const bassAvg = bass/Math.max(1,bassN);
  const trigger = bassAvg > avgEnergy*1.55 && bassAvg > peakEnergy*.9;
  beat = trigger ? 1 : beat*.88;
  peakEnergy = Math.max(bassAvg, peakEnergy*.94);
  $('levelBar').style.width = `${clamp(rms*260,0,100)}%`;
}

function presetEqWeight(pos){
  const mode = $('freqBalanceMode')?.value || 'visual';
  // 저음이 지나치게 커 보이는 FFT 원본 특성을 보기 좋은 비주얼 값으로 보정합니다.
  // raw는 실제 FFT에 가깝게 두고, visual/ccm은 저음 감쇠 + 중고음 보강을 적용합니다.
  let low=1, mid=1, high=1;
  if(mode==='balanced'){ low=.72; mid=1.12; high=1.45; }
  else if(mode==='ccm'){ low=.70; mid=1.20; high=1.60; }
  else if(mode==='visual'){ low=.55; mid=1.25; high=1.85; }
  else if(mode==='edm'){ low=1.45; mid=1.00; high=.85; }
  else if(mode==='custom'){ low=parseFloat($('bassCut')?.value||1); mid=parseFloat($('midBoost')?.value||1); high=parseFloat($('trebleBoost')?.value||1); }
  // 부드러운 3밴드 보간: 좌측=저음, 중앙=중음, 우측=고음
  if(pos < .38) return lerp(low, mid, pos/.38);
  return lerp(mid, high, (pos-.38)/.62);
}

function spectrumLook(){ return $('spectrumLook')?.value || 'standard'; }
function isV2Look(){ const look=spectrumLook(); return look==='v2classic' || look==='v2glow' || look==='compositeSoft'; }
function isPremiumLook(){ const look=spectrumLook(); return ['cinematicPro','studioSmooth','cleanOverlay','glassBars'].includes(look); }
function isSoftLook(){ return isV2Look() || isPremiumLook(); }
function applySpectrumLookPreset(look){
  const presets={
    standard:{},
    cinematicPro:{spectrumType:'bars',barCount:56,barWidth:10,barGap:5,specWidth:50,spectrumHeight:18,posY:87,sensitivity:2.4,autoGain:.88,smoothing:.92,beatPulse:.10,freqBalanceMode:'ccm',bassBoost:.68,trebleBoost:1.65,bassCut:.42,midBoost:1.34,glow:34,colorMode:'gradient',mainColor:'#ffd36a',subColor:'#68e6ff',spectrumBeauty:.92,noiseGate:.045,barRoundness:1,spectrumOpacity:.92},
    studioSmooth:{spectrumType:'bars',barCount:64,barWidth:8,barGap:4,specWidth:56,spectrumHeight:20,posY:86,sensitivity:2.25,autoGain:.82,smoothing:.91,beatPulse:.12,freqBalanceMode:'visual',bassBoost:.72,trebleBoost:1.55,bassCut:.46,midBoost:1.28,glow:30,colorMode:'rainbow',spectrumBeauty:.86,noiseGate:.04,barRoundness:.95,spectrumOpacity:.90},
    cleanOverlay:{spectrumType:'bars',barCount:48,barWidth:9,barGap:5,specWidth:44,spectrumHeight:14,posY:88,sensitivity:1.9,autoGain:.78,smoothing:.94,beatPulse:0,freqBalanceMode:'ccm',bassBoost:.60,trebleBoost:1.42,bassCut:.40,midBoost:1.22,glow:20,colorMode:'white',spectrumBeauty:.95,noiseGate:.06,barRoundness:1,spectrumOpacity:.82},
    glassBars:{spectrumType:'bars',barCount:52,barWidth:11,barGap:6,specWidth:48,spectrumHeight:16,posY:87,sensitivity:2.05,autoGain:.82,smoothing:.93,beatPulse:.05,freqBalanceMode:'balanced',bassBoost:.65,trebleBoost:1.48,bassCut:.42,midBoost:1.20,glow:26,colorMode:'gradient',mainColor:'#fff2b5',subColor:'#9ae6ff',spectrumBeauty:.90,noiseGate:.05,barRoundness:1,spectrumOpacity:.76},
    v2classic:{spectrumType:'bars',barCount:64,barWidth:7,barGap:2,specWidth:58,spectrumHeight:34,posY:82,sensitivity:2.05,autoGain:.78,smoothing:.88,beatPulse:.28,freqBalanceMode:'visual',bassBoost:.9,trebleBoost:1.25,bassCut:.55,midBoost:1.25,glow:28,colorMode:'rainbow'},
    v2glow:{spectrumType:'bars',barCount:72,barWidth:8,barGap:2,specWidth:66,spectrumHeight:40,posY:82,sensitivity:2.25,autoGain:.82,smoothing:.9,beatPulse:.35,freqBalanceMode:'ccm',bassBoost:.85,trebleBoost:1.35,bassCut:.52,midBoost:1.3,glow:36,colorMode:'rainbow'},
    compositeSoft:{spectrumType:'bars',barCount:64,barWidth:7,barGap:2,specWidth:54,spectrumHeight:30,posY:84,sensitivity:1.85,autoGain:.75,smoothing:.9,beatPulse:.18,freqBalanceMode:'ccm',bassBoost:.78,trebleBoost:1.25,bassCut:.50,midBoost:1.22,glow:22,colorMode:'gradient',mainColor:'#ffd15c',subColor:'#67d7ff'},
    minimalSoft:{spectrumType:'wave',barCount:96,specWidth:60,spectrumHeight:24,posY:84,sensitivity:1.45,autoGain:.55,smoothing:.86,beatPulse:0,freqBalanceMode:'balanced',glow:10,colorMode:'white'}
  };
  const cfg=presets[look]; if(!cfg) return;
  Object.entries(cfg).forEach(([k,v])=>setControlValue(k,v));
  displayBands=[]; smoothBands=[];
  setStatus(look==='standard'?'기본 스펙트럼 룩':'스펙트럼 룩 프리셋 적용: '+($('spectrumLook').selectedOptions[0]?.textContent||look));
}

function bandValue(i,count){
  const scale=$('freqScale').value;
  let start,end;
  if(scale==='linear') { start=Math.floor(i/count*bufferLength*.9); end=Math.floor((i+1)/count*bufferLength*.9); }
  else {
    let min = scale==='bass' ? 1 : 2;
    let max = scale==='vocal' ? bufferLength*.42 : bufferLength*.88;
    const a=i/count, b=(i+1)/count;
    start=Math.floor(min * Math.pow(max/min, a));
    end=Math.floor(min * Math.pow(max/min, b));
  }
  end=Math.max(start+1, Math.min(bufferLength-1,end));
  let sum=0, n=0;
  for(let k=start;k<end;k++){ sum += dataArray[k]/255; n++; }
  let v=sum/Math.max(1,n);
  const pos=i/Math.max(1,count-1);
  const bassBoost=parseFloat($('bassBoost').value), trebleBoost=parseFloat($('trebleBoost').value);
  const manualTilt = lerp(bassBoost, trebleBoost, pos);
  const presetWeight = presetEqWeight(pos);
  const sens=parseFloat($('sensitivity').value);
  const auto=parseFloat($('autoGain').value);
  const normalized = v / Math.max(.08, avgEnergy*2.2);
  v = lerp(v, normalized, auto) * sens * manualTilt * presetWeight;
  // 보기좋게 모드에서는 저음 피크가 화면을 지배하지 않도록 약하게 압축합니다.
  const mode = $('freqBalanceMode')?.value || 'visual';
  const look = spectrumLook();
  const gamma = mode==='raw' ? .72 : (isSoftLook()? .98 : .86);
  v = Math.pow(clamp(v,0,2.5), gamma);
  if(mode!=='raw' && pos < .12) v *= lerp(isSoftLook()? .38 : .72, 1, pos/.12);
  if(isSoftLook()){
    // V2/프리미엄 스타일: 저음 돌출을 더 줄이고 전체를 부드러운 소프트 니 방식으로 압축합니다.
    if(pos < .22) v *= lerp(.62,.95,pos/.22);
    v = (v/(1+v*.55))*1.34;
  }
  if(smoothBands[i] === undefined) smoothBands[i]=v;
  const smooth = parseFloat($('smoothing').value);
  const sAmt = isSoftLook() ? Math.max(smooth*.90,.80) : smooth*.72;
  smoothBands[i] = lerp(v, smoothBands[i], sAmt);
  return clamp(smoothBands[i],0,2.4);
}
function waveValue(i,count){
  const idx=Math.floor(i/count*bufferLength);
  return ((timeArray[idx]||128)-128)/128;
}
function colorAt(i,count){
  const mode=$('colorMode').value, main=$('mainColor').value, sub=$('subColor').value;
  if(mode==='rainbow') return `hsl(${Math.round(i/count*360 + rotation*25)%360} 95% 62%)`;
  if(mode==='gold') return i%3===0 ? '#fff4c4' : (i%2 ? '#f8d56b' : '#d79428');
  if(mode==='ice') return i%2 ? '#9fe8ff' : '#ffffff';
  if(mode==='white') return '#ffffff';
  if(mode==='gray') return i%2 ? '#cfcfcf' : '#777777';
  if(mode==='yellow') return i%2 ? '#fff176' : '#ffd000';
  if(mode==='red') return i%2 ? '#ff7a7a' : '#ff1f1f';
  if(mode==='green') return i%2 ? '#86ff9b' : '#18c964';
  if(mode==='purple') return i%2 ? '#d6a7ff' : '#8f45ff';
  if(mode==='pink') return i%2 ? '#ffb4d6' : '#ff4fa3';
  if(mode==='cyan') return i%2 ? '#9ffff4' : '#26d9ff';
  if(mode==='gradient') return mixColor(main,sub,i/Math.max(1,count-1));
  return i%2 ? main : sub;
}
function mixColor(a,b,t){
  const A=hex(a), B=hex(b); const r=Math.round(lerp(A[0],B[0],t)), g=Math.round(lerp(A[1],B[1],t)), bl=Math.round(lerp(A[2],B[2],t));
  return `rgb(${r},${g},${bl})`;
}
function hex(s){ const n=parseInt(s.slice(1),16); return [(n>>16)&255,(n>>8)&255,n&255]; }

function specCenter(){ return { x: canvas.width*parseFloat($('posX').value)/100, y: canvas.height*parseFloat($('posY').value)/100 }; }
function specW(){ return canvas.width*parseFloat($('specWidth').value)/100; }
function specH(){ return canvas.height*parseFloat($('spectrumHeight').value)/100; }

function drawSpectrum(){
  const type=$('spectrumType').value;
  ctx.lineCap='round'; ctx.lineJoin='round'; ctx.shadowBlur=parseFloat($('glow').value); ctx.shadowColor=$('mainColor').value;
  if(type==='bars'||type==='mirror'||type==='stage') { if(isPremiumLook()) drawPremiumBars(type==='stage'?'mirror':type); else drawBars(type==='stage'?'mirror':type); }
  else if(type==='circle'||type==='sunburst'||type==='doubleCircle'||type==='petal'||type==='flower'||type==='ccm') { drawCircle(type==='petal'||type==='flower'||type==='ccm'?'sunburst':type); if(type==='doubleCircle'){ ctx.save(); const old=$('radiusBase').value; $('radiusBase').value=String(parseFloat(old)*0.68); drawCircle('circle'); $('radiusBase').value=old; ctx.restore(); } }
  else if(type==='ring'||type==='aurora') drawRing();
  else if(type==='wave'||type==='dna') drawWave();
  else if(type==='ribbon') drawRibbon();
  else if(type==='particle') drawAudioParticles();
  else if(type==='classicSpeaker') drawClassicSpeakerSpectrum();
  ctx.shadowBlur=0;
}

function getBeautifulBands(count){
  const gate=parseFloat($('noiseGate')?.value || .04);
  const beauty=parseFloat($('spectrumBeauty')?.value || .8);
  const raw=[];
  for(let i=0;i<count;i++){
    let v=bandValue(i,count);
    const pos=i/Math.max(1,count-1);
    // 영상 위 합성용: 저음 첫 부분이 산처럼 치솟지 않도록 2차 감쇠
    if(pos < .18) v *= lerp(.42,.92,pos/.18);
    // 미세 잡음 컷. 작은 진동은 0부터 시작하게 처리
    v = Math.max(0, v-gate) / Math.max(.001, 1-gate);
    // 소프트 니 압축: 너무 높은 피크는 눌러서 예쁜 곡선으로 유지
    v = v/(1+v*.82);
    raw[i]=clamp(v,0,1.35);
  }
  // 인접 밴드 보간. 뾰족뾰족한 이빨 모양을 줄이고 자연스러운 산맥 형태로 만듦
  const smooth=[];
  for(let i=0;i<count;i++){
    const a=raw[Math.max(0,i-2)] || 0;
    const b=raw[Math.max(0,i-1)] || 0;
    const c=raw[i] || 0;
    const d=raw[Math.min(count-1,i+1)] || 0;
    const e=raw[Math.min(count-1,i+2)] || 0;
    smooth[i]=a*.08+b*.20+c*.44+d*.20+e*.08;
    smooth[i]=lerp(raw[i], smooth[i], beauty);
  }
  if(!displayBands || displayBands.length<count) displayBands=new Array(count).fill(0);
  for(let i=0;i<count;i++){
    const target=smooth[i];
    const prev=displayBands[i] || 0;
    // attack 빠르게, release 느리게. 상용 비주얼라이저의 부드러운 잔상 느낌
    const attack=.42, release=.075;
    displayBands[i] = target>prev ? lerp(prev,target,attack) : lerp(prev,target,release);
  }
  return displayBands.slice(0,count);
}

function drawPremiumBars(type){
  const count=parseInt($('barCount').value,10);
  const {x:cx,y:cy}=specCenter();
  const width=specW();
  const height=specH()*(1+beat*parseFloat($('beatPulse').value)*.035);
  const step=width/count;
  const gap=parseInt($('barGap').value,10);
  const requestedBw=parseInt($('barWidth').value,10);
  const realBw=Math.max(2, Math.min(requestedBw, step-gap));
  const start=cx-width/2;
  const roundness=parseFloat($('barRoundness')?.value || 1);
  const opacity=parseFloat($('spectrumOpacity')?.value || .9);
  const bands=getBeautifulBands(count);
  const glow=parseFloat($('glow').value);
  const baseY=cy;
  const isMirror=type==='mirror';

  ctx.save();
  ctx.lineCap='round';
  ctx.lineJoin='round';
  ctx.globalCompositeOperation='lighter';

  // 매우 얇은 하단 빛 베이스. 영상 위에서 스펙트럼이 따로 노는 느낌을 줄임
  const baseGrad=ctx.createLinearGradient(start,0,start+width,0);
  baseGrad.addColorStop(0,'rgba(255,210,90,0)');
  baseGrad.addColorStop(.28,'rgba(255,220,120,.28)');
  baseGrad.addColorStop(.72,'rgba(100,220,255,.28)');
  baseGrad.addColorStop(1,'rgba(100,220,255,0)');
  ctx.fillStyle=baseGrad;
  ctx.globalAlpha=opacity*.42;
  roundRect(start, baseY+3, width, Math.max(3, canvas.height*.004), 99);

  // 1차 글로우 패스
  ctx.shadowBlur=glow*1.35;
  ctx.globalAlpha=opacity*.22;
  for(let i=0;i<count;i++){
    const v=bands[i];
    const bh=v*height*.92;
    if(bh<.8) continue;
    const x=start+i*step+(step-realBw)/2;
    ctx.shadowColor=colorAt(i,count);
    ctx.fillStyle=colorAt(i,count);
    const r=Math.min(realBw*.5*roundness, 9);
    if(isMirror) roundRect(x,baseY-bh/2,realBw,bh,r);
    else roundRect(x,baseY-bh,realBw,bh,r);
  }

  // 2차 본체 패스
  ctx.globalCompositeOperation='source-over';
  ctx.globalAlpha=opacity;
  ctx.shadowBlur=glow*.35;
  for(let i=0;i<count;i++){
    const v=bands[i];
    const bh=v*height*.82 + (v>.03 ? 1.2 : 0);
    if(bh<.6) continue;
    const x=start+i*step+(step-realBw)/2;
    const c=colorAt(i,count);
    const topY=isMirror?baseY-bh/2:baseY-bh;
    const grad=ctx.createLinearGradient(0,topY,0,baseY+Math.max(2,bh*.12));
    grad.addColorStop(0,'rgba(255,255,255,.92)');
    grad.addColorStop(.18,c);
    grad.addColorStop(1,c);
    ctx.fillStyle=grad;
    ctx.shadowColor=c;
    const r=Math.min(realBw*.5*roundness, 10);
    if(isMirror) roundRect(x,baseY-bh/2,realBw,bh,r);
    else roundRect(x,baseY-bh,realBw,bh,r);
  }

  // 상단 하이라이트: 캡슐형 막대가 더 고급스럽게 보이게 함
  ctx.globalCompositeOperation='lighter';
  ctx.globalAlpha=opacity*.33;
  ctx.shadowBlur=0;
  for(let i=0;i<count;i++){
    const v=bands[i];
    const bh=v*height*.82;
    if(bh<2) continue;
    const x=start+i*step+(step-realBw)/2;
    const topY=isMirror?baseY-bh/2:baseY-bh;
    ctx.fillStyle='rgba(255,255,255,.55)';
    roundRect(x+realBw*.24, topY+1, realBw*.28, Math.max(2,bh*.18), realBw*.18);
  }
  ctx.restore();
  ctx.globalAlpha=1;
}

function drawBars(type){
  const count=parseInt($('barCount').value,10), bw=parseInt($('barWidth').value,10), gap=parseInt($('barGap').value,10);
  const total=count*(bw+gap), width=Math.min(specW(), total), step=width/count, realBw=Math.max(1, Math.min(bw, step-gap));
  const {x:cx,y:cy}=specCenter(); const baseY=cy; const height=specH()*(1+beat*parseFloat($('beatPulse').value)*.08); const start=cx-width/2;
  const v2=isV2Look();
  if(v2){
    // 합성용 V2 룩: 검은 테두리 대신 부드러운 컬러 글로우만 사용합니다.
    ctx.save();
    ctx.globalCompositeOperation='lighter';
    ctx.globalAlpha=.18;
    ctx.shadowBlur=parseFloat($('glow').value)*1.3;
    ctx.shadowColor=$('mainColor').value;
    for(let i=0;i<count;i++){
      const v=bandValue(i,count);
      if(displayBands[i]===undefined) displayBands[i]=v;
      displayBands[i]=Math.max(v, displayBands[i]*.94); // Peak hold: 올라갈 때 빠르고 내려갈 때 천천히
      const bh=Math.max(0,displayBands[i]*height*.72 + beat*5*parseFloat($('beatPulse').value));
      if(bh<0.8) continue;
      const x=start+i*step;
      ctx.fillStyle=colorAt(i,count);
      roundRect(x, type==='mirror'?baseY-bh/2:baseY-bh, realBw, type==='mirror'?bh:bh, Math.min(realBw/2,6));
    }
    ctx.restore();
  }
  for(let i=0;i<count;i++){
    let v=bandValue(i,count);
    if(v2){
      if(displayBands[i]===undefined) displayBands[i]=v;
      displayBands[i]=Math.max(v, displayBands[i]*.92);
      v=displayBands[i];
    }
    const bh=Math.max(0,v*height*(v2?.72:.58) + beat*(v2?5:12)*parseFloat($('beatPulse').value));
    const x=start+i*step; if(bh < 0.5) continue;
    if(v2){
      const grad=ctx.createLinearGradient(0,baseY-bh,0,baseY+2);
      grad.addColorStop(0,'rgba(255,255,255,.92)');
      grad.addColorStop(.22,colorAt(i,count));
      grad.addColorStop(1,colorAt(i,count));
      ctx.fillStyle=grad;
      ctx.shadowBlur=parseFloat($('glow').value)*.45;
      ctx.shadowColor=colorAt(i,count);
      ctx.globalAlpha=.88;
    } else {
      ctx.fillStyle=colorAt(i,count);
    }
    if(type==='mirror'){ roundRect(x,baseY-bh/2,realBw,bh,Math.min(realBw/2,8)); }
    else { roundRect(x,baseY-bh,realBw,bh,Math.min(realBw/2,8)); }
  }
  ctx.globalAlpha=1;
}

function drawCircle(kind){
  const count=parseInt($('barCount').value,10); const {x:cx,y:cy}=specCenter();
  const r=Math.min(canvas.width,canvas.height)*parseFloat($('radiusBase').value)/100*(1+beat*.05*parseFloat($('beatPulse').value));
  const maxLen=Math.min(canvas.width,canvas.height)*parseFloat($('spectrumHeight').value)/100*.42;
  rotation += parseFloat($('rotationSpeed').value)*.01;
  for(let i=0;i<count;i++){
    const v=bandValue(i,count); const a=i/count*Math.PI*2+rotation; const len=Math.max(0,(kind==='sunburst'?1.25:1)*maxLen*v + beat*20*parseFloat($('beatPulse').value)); if(len < 0.5) continue;
    ctx.strokeStyle=colorAt(i,count); ctx.globalAlpha=.86; ctx.lineWidth=parseFloat($('lineThickness').value);
    ctx.beginPath(); ctx.moveTo(cx+Math.cos(a)*r, cy+Math.sin(a)*r); ctx.lineTo(cx+Math.cos(a)*(r+len), cy+Math.sin(a)*(r+len)); ctx.stroke();
  }
  ctx.globalAlpha=1;
}
function drawRing(){
  const count=360; const {x:cx,y:cy}=specCenter(); const r=Math.min(canvas.width,canvas.height)*parseFloat($('radiusBase').value)/100; const amp=specH()*.25;
  rotation += parseFloat($('rotationSpeed').value)*.008;
  ctx.lineWidth=parseFloat($('lineThickness').value); ctx.beginPath();
  for(let i=0;i<count;i++){
    const v=waveValue(i,count); const a=i/count*Math.PI*2+rotation; const rr=r+v*amp*parseFloat($('sensitivity').value)+beat*18*parseFloat($('beatPulse').value);
    const x=cx+Math.cos(a)*rr, y=cy+Math.sin(a)*rr; i?ctx.lineTo(x,y):ctx.moveTo(x,y);
  }
  ctx.closePath(); ctx.strokeStyle=colorAt(0,1); ctx.stroke();
}
function drawWave(){
  const count=420; const {x:cx,y:cy}=specCenter(); const width=specW(); const amp=specH()*.34;
  ctx.lineWidth=parseFloat($('lineThickness').value); ctx.strokeStyle=colorAt(0,1); ctx.beginPath();
  for(let i=0;i<count;i++){ const x=cx-width/2+i/(count-1)*width; const y=cy+waveValue(i,count)*amp*parseFloat($('sensitivity').value); i?ctx.lineTo(x,y):ctx.moveTo(x,y); }
  ctx.stroke();
}
function drawRibbon(){
  const count=220; const {x:cx,y:cy}=specCenter(); const width=specW();
  for(let layer=0;layer<4;layer++){
    ctx.strokeStyle=colorAt(layer,4); ctx.globalAlpha=.25+layer*.1; ctx.lineWidth=parseFloat($('lineThickness').value)+layer*1.5; ctx.beginPath();
    for(let i=0;i<count;i++){ const v=bandValue(i,count); const x=cx-width/2+i/(count-1)*width; const motion=Math.sin(i*.07+performance.now()/700+layer)*28*v; const y=cy + motion + v*specH()*.22*(layer+1); i?ctx.lineTo(x,y):ctx.moveTo(x,y); }
    ctx.stroke();
  }
  ctx.globalAlpha=1;
}
function drawAudioParticles(){
  const count=parseInt($('barCount').value,10); const {x:cx,y:cy}=specCenter(); const r=Math.min(canvas.width,canvas.height)*parseFloat($('radiusBase').value)/100;
  rotation += .006 + parseFloat($('rotationSpeed').value)*.005;
  for(let i=0;i<count;i++){ const v=bandValue(i,count); if(v < 0.015 && beat < 0.02) continue; const a=i/count*Math.PI*2+rotation; ctx.globalAlpha=.08+v*.65; ctx.fillStyle=colorAt(i,count); ctx.beginPath(); ctx.arc(cx+Math.cos(a)*(r+v*specH()*.45),cy+Math.sin(a)*(r+v*specH()*.45),Math.max(0.1,v*8+beat*3),0,Math.PI*2); ctx.fill(); }
  ctx.globalAlpha=1;
}
function classicSpeakerBassEnergy(){
  if(!dataArray || !dataArray.length) return 0;
  const n=Math.max(8, Math.min(dataArray.length, Math.floor(dataArray.length*.035)));
  let sum=0;
  for(let i=0;i<n;i++) sum += dataArray[i]/255;
  const raw=sum/n;
  const sens=parseFloat($('sensitivity')?.value || 1.6);
  return clamp(raw*(1.05+sens*.18),0,1);
}

function drawClassicSpeakerDriver(x,y,r,energy,accent=false){
  const pulse=1+energy*(accent?.018:.035);
  r*=pulse;
  ctx.save();
  ctx.shadowBlur=accent ? r*.15 : r*.24;
  ctx.shadowColor=accent ? 'rgba(248,213,107,.22)' : hexToRgba($('mainColor').value,.28);

  const ring=ctx.createRadialGradient(x-r*.18,y-r*.2,r*.08,x,y,r);
  ring.addColorStop(0,'rgba(92,92,86,.98)');
  ring.addColorStop(.58,'rgba(36,37,36,.99)');
  ring.addColorStop(.82,'rgba(12,13,13,1)');
  ring.addColorStop(1,'rgba(128,114,86,.9)');
  ctx.fillStyle=ring; ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill();

  const cone=ctx.createRadialGradient(x-r*.18,y-r*.22,r*.03,x,y,r*.77);
  cone.addColorStop(0,accent?'rgba(222,211,176,.96)':'rgba(86,88,84,.98)');
  cone.addColorStop(.55,accent?'rgba(135,126,102,.97)':'rgba(44,46,44,.99)');
  cone.addColorStop(1,'rgba(15,16,16,.99)');
  ctx.fillStyle=cone; ctx.beginPath(); ctx.arc(x,y,r*.76,0,Math.PI*2); ctx.fill();

  const cap=ctx.createRadialGradient(x-r*.08,y-r*.10,0,x,y,r*.31);
  cap.addColorStop(0,accent?'rgba(246,231,190,.98)':'rgba(112,113,106,.98)');
  cap.addColorStop(1,'rgba(25,26,25,1)');
  ctx.fillStyle=cap; ctx.beginPath(); ctx.arc(x,y,r*.31,0,Math.PI*2); ctx.fill();

  ctx.globalAlpha=.34;
  ctx.strokeStyle='rgba(255,244,205,.72)';
  ctx.lineWidth=Math.max(1,r*.025);
  ctx.beginPath(); ctx.arc(x,y,r*.79,0,Math.PI*2); ctx.stroke();
  ctx.restore();
}

function spawnClassicSpeakerNote(speakerLeft,speakerRight,speakerTop,speakerH){
  const symbols=['♪','♫','♩','♬'];
  const side=Math.random()<.5?-1:1;
  const startX=side<0 ? speakerLeft+rand(0,Math.max(8,(speakerRight-speakerLeft)*.12)) : speakerRight-rand(0,Math.max(8,(speakerRight-speakerLeft)*.12));
  const startY=speakerTop+speakerH*rand(.18,.52);
  musicNotes.push({
    symbol:symbols[Math.floor(Math.random()*symbols.length)],
    startX,startY,side,
    vx:side*canvas.width*rand(.018,.055),
    vy:-canvas.height*rand(.045,.095),
    wobble:canvas.width*rand(.006,.018),
    phase:rand(0,Math.PI*2),
    born:performance.now(),
    duration:rand(1900,3400),
    size:canvas.height*rand(.030,.050),
    rot:rand(-.16,.16),
    colorIndex:Math.floor(rand(0,4))
  });
}

function drawClassicSpeakerNotes(speakerLeft,speakerRight,speakerTop,speakerH,energy,opacity){
  const now=performance.now();
  const flowerActive=activeEffects().includes('flowerPetals');
  const maxNotes=flowerActive?4:7;
  const liveAudio=!!(analyser && !audio.paused && !audio.ended);
  const strength=clamp(avgEnergy*5.2 + energy*.62 + beat*.22,0,1);
  const interval=lerp(780,260,strength);
  if(liveAudio && strength>.035 && musicNotes.length<maxNotes && now-lastMusicNoteSpawn>interval){
    spawnClassicSpeakerNote(speakerLeft,speakerRight,speakerTop,speakerH);
    lastMusicNoteSpawn=now;
    if(beat>.75 && !flowerActive && musicNotes.length<maxNotes && Math.random()<.28){
      spawnClassicSpeakerNote(speakerLeft,speakerRight,speakerTop,speakerH);
    }
  }

  musicNotes=musicNotes.filter(note=>now-note.born<note.duration);
  for(const note of musicNotes){
    const age=now-note.born;
    const p=clamp(age/note.duration,0,1);
    const t=age/1000;
    const x=note.startX + note.vx*t + Math.sin(t*2.1+note.phase)*note.wobble;
    const y=note.startY + note.vy*t - canvas.height*.018*p*p;
    const alpha=(1-p)*(flowerActive?.58:.84)*opacity;
    if(alpha<=.01) continue;
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(note.rot + Math.sin(t*1.7+note.phase)*.06);
    ctx.globalCompositeOperation='screen';
    ctx.globalAlpha=alpha;
    const c=colorAt(note.colorIndex,4);
    ctx.fillStyle=c;
    ctx.shadowColor=c;
    ctx.shadowBlur=Math.max(8,note.size*.32);
    ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.font=`700 ${Math.round(note.size*(.92+p*.18))}px Georgia, "Times New Roman", serif`;
    ctx.fillText(note.symbol,0,0);
    ctx.restore();
  }
}


function drawSpeakerCloth(x,y,w,h,r,opacity=1){
  ctx.save();
  ctx.globalAlpha*=opacity;
  const cloth=ctx.createLinearGradient(x,y,x+w,y+h);
  cloth.addColorStop(0,'rgba(224,211,177,.98)');
  cloth.addColorStop(.5,'rgba(171,156,124,.98)');
  cloth.addColorStop(1,'rgba(119,107,87,.99)');
  ctx.fillStyle=cloth; roundRect(x,y,w,h,r);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x,y,w,h,r); ctx.clip();
  ctx.globalAlpha=.17;
  ctx.strokeStyle='rgba(54,46,36,.9)';
  ctx.lineWidth=Math.max(1,w*.006);
  const step=Math.max(4,w*.026);
  for(let yy=y; yy<=y+h; yy+=step){ ctx.beginPath(); ctx.moveTo(x,yy); ctx.lineTo(x+w,yy); ctx.stroke(); }
  for(let xx=x; xx<=x+w; xx+=step){ ctx.beginPath(); ctx.moveTo(xx,y); ctx.lineTo(xx,y+h); ctx.stroke(); }
  ctx.restore();
  ctx.restore();
}

function drawHornMouth(x,y,w,h,energy){
  const pulse=1+energy*.018;
  w*=pulse; h*=pulse;
  ctx.save();
  ctx.shadowBlur=Math.max(8,w*.08); ctx.shadowColor='rgba(230,190,92,.22)';
  const horn=ctx.createLinearGradient(x-w/2,y-h/2,x+w/2,y+h/2);
  horn.addColorStop(0,'rgba(217,187,119,.98)');
  horn.addColorStop(.48,'rgba(118,92,53,.99)');
  horn.addColorStop(1,'rgba(45,37,28,1)');
  ctx.fillStyle=horn;
  ctx.beginPath();
  ctx.moveTo(x-w/2,y-h/2); ctx.lineTo(x+w/2,y-h*.34); ctx.lineTo(x+w/2,y+h*.34); ctx.lineTo(x-w/2,y+h/2); ctx.closePath(); ctx.fill();
  ctx.shadowBlur=0;
  const throat=ctx.createRadialGradient(x+w*.12,y,0,x+w*.12,y,w*.22);
  throat.addColorStop(0,'rgba(15,15,13,1)'); throat.addColorStop(1,'rgba(88,67,38,.96)');
  ctx.fillStyle=throat; ctx.beginPath(); ctx.ellipse(x+w*.10,y,w*.15,h*.24,0,0,Math.PI*2); ctx.fill();
  ctx.strokeStyle='rgba(245,222,161,.48)'; ctx.lineWidth=Math.max(1,w*.012);
  ctx.beginPath(); ctx.moveTo(x-w*.46,y-h*.43); ctx.lineTo(x+w*.42,y-h*.29); ctx.stroke();
  ctx.restore();
}

function drawClassicSpeakerCabinet(model,g,bass,opacity){
  const {cx,cabinetW,cabinetH,left,right,top,bottom}=g;
  ctx.save();
  ctx.globalAlpha=opacity;
  ctx.shadowBlur=Math.max(12,cabinetW*.08);
  ctx.shadowColor='rgba(0,0,0,.58)';

  if(model==='creamGrille'){
    // 1960~70년대 빈티지 북셀프: 밝은 티크 우드 + 크림 패브릭 그릴
    const wood=ctx.createLinearGradient(left,top,right,bottom);
    wood.addColorStop(0,'#6f4528'); wood.addColorStop(.23,'#b07b4e'); wood.addColorStop(.56,'#7d4f30'); wood.addColorStop(.82,'#c08a58'); wood.addColorStop(1,'#4a2e20');
    ctx.fillStyle=wood; roundRect(left,top,cabinetW,cabinetH,Math.max(9,cabinetW*.06));
    ctx.shadowBlur=0;
    const rim=cabinetW*.065;
    drawSpeakerCloth(left+rim,top+rim,cabinetW-rim*2,cabinetH-rim*2,Math.max(7,cabinetW*.035),.98);

    // 패브릭 뒤로 드라이버가 아주 은은하게 비치는 느낌
    ctx.globalAlpha=opacity*.22;
    drawClassicSpeakerDriver(cx,top+cabinetH*.28,cabinetW*.10,bass*.22,true);
    drawClassicSpeakerDriver(cx,top+cabinetH*.67,cabinetW*.27,bass*.82,false);
    ctx.globalAlpha=opacity;
    // 목재 하단 배지
    const badgeW=cabinetW*.22,badgeH=cabinetH*.032;
    const badge=ctx.createLinearGradient(cx-badgeW/2,0,cx+badgeW/2,0);
    badge.addColorStop(0,'rgba(91,63,31,.95)'); badge.addColorStop(.5,'rgba(225,190,113,.98)'); badge.addColorStop(1,'rgba(83,56,28,.95)');
    ctx.fillStyle=badge; roundRect(cx-badgeW/2,bottom-cabinetH*.065,badgeW,badgeH,badgeH/2);

  } else if(model==='hornStudio'){
    // 클래식 스튜디오형: 진한 오크 캐비닛 + 사각 혼 + 대형 우퍼
    const wood=ctx.createLinearGradient(left,top,right,bottom);
    wood.addColorStop(0,'#2c2016'); wood.addColorStop(.28,'#79583b'); wood.addColorStop(.52,'#483323'); wood.addColorStop(.78,'#8a6748'); wood.addColorStop(1,'#241a13');
    ctx.fillStyle=wood; roundRect(left,top,cabinetW,cabinetH,Math.max(8,cabinetW*.045));
    ctx.shadowBlur=0;
    const inset=cabinetW*.055;
    const face=ctx.createLinearGradient(0,top,0,bottom);
    face.addColorStop(0,'rgba(29,28,25,.99)'); face.addColorStop(1,'rgba(9,10,10,1)');
    ctx.fillStyle=face; roundRect(left+inset,top+inset,cabinetW-inset*2,cabinetH-inset*2,Math.max(6,cabinetW*.026));
    ctx.globalAlpha=opacity*.58; ctx.strokeStyle='rgba(214,183,115,.64)'; ctx.lineWidth=Math.max(1.2,cabinetW*.006);
    ctx.beginPath(); ctx.roundRect(left+inset*.68,top+inset*.68,cabinetW-inset*1.36,cabinetH-inset*1.36,Math.max(6,cabinetW*.03)); ctx.stroke();
    ctx.globalAlpha=opacity;
    drawHornMouth(cx,top+cabinetH*.22,cabinetW*.58,cabinetH*.18,bass*.35);
    drawClassicSpeakerDriver(cx,top+cabinetH*.50,cabinetW*.13,bass*.38,true);
    drawClassicSpeakerDriver(cx,top+cabinetH*.76,cabinetW*.29,bass,false);
    // 작은 두 개의 조정 노브
    for(const dx of [-.075,.075]){
      const nx=cx+cabinetW*dx, ny=top+cabinetH*.365;
      const ng=ctx.createRadialGradient(nx-cabinetW*.01,ny-cabinetW*.01,0,nx,ny,cabinetW*.028);
      ng.addColorStop(0,'rgba(239,213,153,.98)'); ng.addColorStop(1,'rgba(74,55,33,1)');
      ctx.fillStyle=ng; ctx.beginPath(); ctx.arc(nx,ny,cabinetW*.028,0,Math.PI*2); ctx.fill();
    }

  } else {
    // 기존 월넛 3웨이형
    const wood=ctx.createLinearGradient(left,top,right,bottom);
    wood.addColorStop(0,'#382315');
    wood.addColorStop(.18,'#765033');
    wood.addColorStop(.46,'#4a2e1d');
    wood.addColorStop(.72,'#8a603b');
    wood.addColorStop(1,'#2b1b12');
    ctx.fillStyle=wood; roundRect(left,top,cabinetW,cabinetH,Math.max(10,cabinetW*.055));
    ctx.shadowBlur=0;

    const inset=cabinetW*.055;
    const face=ctx.createLinearGradient(0,top,0,bottom);
    face.addColorStop(0,'rgba(38,34,27,.97)');
    face.addColorStop(.5,'rgba(22,22,19,.98)');
    face.addColorStop(1,'rgba(12,13,12,.99)');
    ctx.fillStyle=face; roundRect(left+inset,top+inset,cabinetW-inset*2,cabinetH-inset*2,Math.max(8,cabinetW*.035));

    ctx.globalAlpha=opacity*.52;
    ctx.strokeStyle='rgba(240,205,130,.72)';
    ctx.lineWidth=Math.max(1.5,cabinetW*.007);
    ctx.beginPath(); ctx.roundRect(left+inset*.55,top+inset*.55,cabinetW-inset*1.1,cabinetH-inset*1.1,Math.max(8,cabinetW*.045)); ctx.stroke();
    ctx.globalAlpha=opacity;

    drawClassicSpeakerDriver(cx,top+cabinetH*.19,cabinetW*.075,bass*.25,true);
    drawClassicSpeakerDriver(cx,top+cabinetH*.39,cabinetW*.135,bass*.42,true);
    drawClassicSpeakerDriver(cx,top+cabinetH*.72,cabinetW*.285,bass,false);

    const plaqueW=cabinetW*.27, plaqueH=cabinetH*.025;
    const plaque=ctx.createLinearGradient(cx-plaqueW/2,0,cx+plaqueW/2,0);
    plaque.addColorStop(0,'rgba(120,83,32,.9)'); plaque.addColorStop(.5,'rgba(242,209,127,.95)'); plaque.addColorStop(1,'rgba(106,70,27,.9)');
    ctx.fillStyle=plaque; ctx.globalAlpha=opacity*.72;
    roundRect(cx-plaqueW/2,bottom-cabinetH*.055,plaqueW,plaqueH,plaqueH/2);
  }
  ctx.restore();
}

function drawClassicSpeakerSpectrum(){
  const g=classicSpeakerGeometry();
  const {cx,cy,totalW,maxH,cabinetW,cabinetH,left,right,top,bottom}=g;
  const opacity=parseFloat($('spectrumOpacity')?.value || .92);

  const rawBass=classicSpeakerBassEnergy();
  const attack=rawBass>speakerWooferEnergy?.28:.07;
  speakerWooferEnergy=lerp(speakerWooferEnergy,rawBass,attack);
  const bass=clamp(speakerWooferEnergy + beat*.16,0,1);

  // 스피커 좌우에서 밖으로 퍼지는 대칭형 스펙트럼
  const sideGap=Math.max(canvas.width*.012,cabinetW*.10);
  const sideW=Math.max(20,(totalW-cabinetW)/2-sideGap);
  const sideCount=Math.max(18,Math.min(44,Math.round(parseInt($('barCount').value,10)/4)));
  const bands=getBeautifulBands(sideCount);
  const step=sideW/sideCount;
  const reqBar=parseFloat($('barWidth').value || 8);
  const bw=Math.max(2,Math.min(reqBar,step*.58,canvas.width*.009));
  const maxBarH=Math.min(Math.max(canvas.height*.10,specH()*.50),cabinetH*.66);
  const baseY=Math.min(canvas.height*.94,bottom-cabinetH*.07);
  const glow=parseFloat($('glow').value || 16);

  ctx.save();
  ctx.globalAlpha=opacity;
  ctx.lineCap='round'; ctx.lineJoin='round';
  for(let i=0;i<sideCount;i++){
    const v=bands[i]||0;
    const bh=Math.max(1,v*maxBarH*.78 + beat*canvas.height*.004);
    if(bh<1.2) continue;
    const c=colorAt(i,sideCount);
    const xL=left-sideGap-(i+1)*step+(step-bw)/2;
    const xR=right+sideGap+i*step+(step-bw)/2;
    const y=baseY-bh;
    const g=ctx.createLinearGradient(0,y,0,baseY);
    g.addColorStop(0,'rgba(255,255,255,.90)');
    g.addColorStop(.18,c); g.addColorStop(1,c);
    ctx.fillStyle=g; ctx.shadowColor=c; ctx.shadowBlur=glow*.55;
    roundRect(xL,y,bw,bh,Math.min(bw*.5,8));
    roundRect(xR,y,bw,bh,Math.min(bw*.5,8));
  }

  // 스펙트럼과 스피커를 잇는 은은한 빛선
  const connector=ctx.createLinearGradient(left-sideGap,0,right+sideGap,0);
  connector.addColorStop(0,'rgba(255,255,255,0)');
  connector.addColorStop(.45,hexToRgba($('mainColor').value,.30));
  connector.addColorStop(.55,hexToRgba($('subColor').value,.30));
  connector.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle=connector; ctx.shadowBlur=0; ctx.globalAlpha=opacity*.55;
  roundRect(cx-totalW*.43,baseY+canvas.height*.004,totalW*.86,Math.max(2,canvas.height*.004),99);
  ctx.restore();

  // 선택된 고전 스피커 모델 렌더링
  drawClassicSpeakerCabinet(g.model,g,bass,opacity);

  drawClassicSpeakerNotes(left,right,top,cabinetH,bass,opacity);
}

function roundRect(x,y,w,h,r){ ctx.beginPath(); ctx.roundRect(x,y,w,h,r); ctx.fill(); }


function effectColor(type, alpha=.8){
  const mode=$('effectColorMode')?.value||'natural';
  if(mode==='custom') return hexToRgba($('mainColor').value,alpha);
  const fixed={white:'255,255,255',gold:'248,213,107',blue:'125,190,255'};
  if(fixed[mode]) return `rgba(${fixed[mode]},${alpha})`;
  const natural={fireflies:'248,213,107',cinematicFloat:'255,225,171',lightDust:'255,244,210',bokeh:'255,226,188',sunDust:'255,227,164',lightWave:'255,232,168',dawnFog:'214,232,245',graceSweep:'255,235,180',waterLight:'165,215,255',flowerPetals:'190,245,110'};
  return `rgba(${natural[type]||'255,255,255'},${alpha})`;
}
function hexToRgba(h,a){ const [r,g,b]=hex(h); return `rgba(${r},${g},${b},${a})`; }

function drawEffects(){
  ensureParticles();
  const speed=parseFloat($('effectSpeed')?.value||'.7')*(1+beat*.12);
  const size=parseFloat($('effectSize')?.value||'1');
  const effects=activeEffects();
  const now=performance.now();

  if(effects.includes('dawnFog')) drawDawnFog(speed,size,now);
  if(effects.includes('sunDust')) drawSunRays(size,now);
  if(effects.includes('graceSweep')) drawGraceSweep(speed,size,now);
  if(effects.includes('waterLight')) drawWaterLight(speed,size,now);
  if(effects.includes('lightWave')) drawLightWave(size,now);

  for(const p of particles){
    ctx.save();
    ctx.translate(p.x,p.y);
    const r=p.r*size;
    if(p.type==='fireflies'){
      const blink=.28+.72*Math.pow((Math.sin(p.life*.075+p.phase)+1)/2,2.3);
      ctx.globalAlpha=p.a*blink; ctx.globalCompositeOperation='lighter'; ctx.shadowBlur=(16+beat*10)*size; ctx.shadowColor=effectColor('fireflies',1);
      const g=ctx.createRadialGradient(0,0,0,0,0,r*7); g.addColorStop(0,effectColor('fireflies',.95)); g.addColorStop(.28,effectColor('fireflies',.38)); g.addColorStop(1,'rgba(248,213,107,0)');
      ctx.fillStyle=g; ctx.beginPath(); ctx.arc(0,0,r*7,0,Math.PI*2); ctx.fill();
      p.vx+=Math.sin(p.life*.015+p.phase)*.012; p.vy+=Math.cos(p.life*.019+p.phase)*.009; p.vx=clamp(p.vx,-.55,.55); p.vy=clamp(p.vy,-.4,.4);
    } else if(p.type==='cinematicFloat'){
      const depth=p.depth||0;
      // Slow breathing, not firefly blinking.  Near particles are deliberately soft and large.
      const breathe=.72+.28*Math.sin(p.life*(depth===2?.0065:.0095)+p.phase);
      const shimmer=.90+.10*Math.sin(p.life*.021+p.phase*1.7);
      const sway=Math.sin(p.life*.0075+(p.driftPhase||0))*((depth+1)*1.8)*size;
      ctx.translate(sway,0);
      ctx.globalCompositeOperation='screen';
      ctx.globalAlpha=clamp(p.a*breathe*shimmer*1.35,0,.92);
      if(depth===2){
        const rr=r*3.2;
        const g=ctx.createRadialGradient(0,0,0,0,0,rr);
        g.addColorStop(0,effectColor('cinematicFloat',.55));
        g.addColorStop(.20,effectColor('cinematicFloat',.26));
        g.addColorStop(.60,effectColor('cinematicFloat',.09));
        g.addColorStop(1,'rgba(255,225,171,0)');
        ctx.fillStyle=g; ctx.beginPath(); ctx.arc(0,0,rr,0,Math.PI*2); ctx.fill();
      } else if(depth===1){
        const rr=r*8.5;
        ctx.shadowBlur=24*size; ctx.shadowColor=effectColor('cinematicFloat',.72);
        const g=ctx.createRadialGradient(0,0,0,0,0,rr);
        g.addColorStop(0,effectColor('cinematicFloat',.98));
        g.addColorStop(.12,effectColor('cinematicFloat',.52));
        g.addColorStop(.38,effectColor('cinematicFloat',.20));
        g.addColorStop(1,'rgba(255,225,171,0)');
        ctx.fillStyle=g; ctx.beginPath(); ctx.arc(0,0,rr,0,Math.PI*2); ctx.fill();
      } else {
        const rr=r*7.0;
        const g=ctx.createRadialGradient(0,0,0,0,0,rr);
        g.addColorStop(0,effectColor('cinematicFloat',.92));
        g.addColorStop(.18,effectColor('cinematicFloat',.40));
        g.addColorStop(.55,effectColor('cinematicFloat',.10));
        g.addColorStop(1,'rgba(255,225,171,0)');
        ctx.fillStyle=g; ctx.beginPath(); ctx.arc(0,0,rr,0,Math.PI*2); ctx.fill();
      }
      // Gentle curved drift gives the "floating in air" feel.
      p.vx += Math.sin(p.life*.0048+p.phase)*.0009;
      p.vy += Math.cos(p.life*.0057+p.phase)*.00055;
      const maxV=depth===2?.07:(depth===1?.13:.09);
      p.vx=clamp(p.vx,-.025,maxV); p.vy=clamp(p.vy,-.13,.018);
    } else if(p.type==='lightDust'){
      const twinkle=.58+.42*Math.sin(p.life*.038+p.phase);
      ctx.globalCompositeOperation='screen';
      ctx.globalAlpha=p.a*twinkle;
      const g=ctx.createRadialGradient(0,0,0,0,0,r*9);
      g.addColorStop(0,effectColor('lightDust',.95));
      g.addColorStop(.14,effectColor('lightDust',.42));
      g.addColorStop(.55,effectColor('lightDust',.12));
      g.addColorStop(1,'rgba(255,240,210,0)');
      ctx.fillStyle=g;
      ctx.beginPath(); ctx.arc(0,0,r*9,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle=effectColor('lightDust',.36*twinkle);
      ctx.lineWidth=Math.max(.6,r*.42);
      ctx.beginPath(); ctx.moveTo(-r*2.6,0); ctx.lineTo(r*2.6,0); ctx.moveTo(0,-r*2.2); ctx.lineTo(0,r*2.2); ctx.stroke();
    } else if(p.type==='sunDust'){
      const twinkle=.62+.38*Math.sin(p.life*.028+p.phase);
      ctx.globalCompositeOperation='screen';
      ctx.globalAlpha=p.a*twinkle;
      ctx.rotate(p.angle);
      const g=ctx.createRadialGradient(0,0,0,0,0,r*8);
      g.addColorStop(0,effectColor('sunDust',.9));
      g.addColorStop(.22,effectColor('sunDust',.34));
      g.addColorStop(1,'rgba(255,232,170,0)');
      ctx.fillStyle=g;
      ctx.beginPath(); ctx.arc(0,0,r*6,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle=effectColor('sunDust',.18*twinkle);
      ctx.lineWidth=Math.max(.8,r*.45);
      ctx.beginPath(); ctx.moveTo(-r*4.5,0); ctx.lineTo(r*7.5,0); ctx.stroke();
      p.angle += p.spin*.28;
    } else if(p.type==='bokeh'){
      const breathe=.78+.22*Math.sin(p.life*.012+p.phase);
      ctx.globalCompositeOperation='screen';
      ctx.globalAlpha=p.a*breathe;
      const g=ctx.createRadialGradient(0,0,0,0,0,r);
      g.addColorStop(0,effectColor('bokeh',.30));
      g.addColorStop(.38,effectColor('bokeh',.16));
      g.addColorStop(.72,effectColor('bokeh',.06));
      g.addColorStop(1,'rgba(255,230,180,0)');
      ctx.fillStyle=g; ctx.beginPath(); ctx.arc(0,0,r,0,Math.PI*2); ctx.fill();
      ctx.lineWidth=Math.max(1,r*.04);
      ctx.strokeStyle=effectColor('bokeh',.15*breathe);
      ctx.beginPath(); ctx.arc(0,0,r*.72,0,Math.PI*2); ctx.stroke();
      ctx.globalAlpha*=.42;
      ctx.beginPath(); ctx.arc(-r*.18,-r*.16,r*.22,0,Math.PI*2); ctx.fill();
    } else if(p.type==='flowerPetals'){
      const pulse=.96+Math.sin(p.life*.018+p.phase)*.04+beat*.04;
      const sway=Math.sin(p.life*.024+p.phase)*p.swing*11*size;
      const rock=Math.sin(p.life*.013+p.phase)*.08 + (p.tilt||0);
      ctx.globalCompositeOperation='screen';
      ctx.globalAlpha=p.a*(.9+.1*Math.sin(p.life*.014+p.phase));
      ctx.translate(sway,0);
      ctx.rotate(rock + p.angle);
      const s=r*2.18*pulse;
      if(petalImage && petalImage.complete){
        ctx.shadowBlur=18*size;
        ctx.shadowColor='rgba(185,255,90,.58)';
        ctx.drawImage(petalImage,-s/2,-s/2,s,s);
        ctx.globalAlpha*=.34;
        ctx.shadowBlur=28*size;
        ctx.drawImage(petalImage,-s*0.58,-s*0.58,s*1.16,s*1.16);
      } else {
        const g=ctx.createRadialGradient(0,0,0,0,0,s*.7);
        g.addColorStop(0,effectColor('flowerPetals',.88));
        g.addColorStop(1,'rgba(190,245,110,0)');
        ctx.fillStyle=g; ctx.beginPath(); ctx.ellipse(0,0,s*.42,s*.62,Math.PI/4,0,Math.PI*2); ctx.fill();
      }
    }
    ctx.restore();
    p.x+=p.vx*speed + (p.type==='flowerPetals' ? (.10 + Math.sin(p.life*.016+p.phase)*.12)*speed : 0);
    p.y+=p.vy*speed + (p.type==='flowerPetals' ? Math.cos(p.life*.018+p.phase)*.02*speed : 0);
    p.life++;
    if(p.type==='cinematicFloat'){
      if(p.x>canvas.width+90 || p.y<-90 || p.x<-110 || p.y>canvas.height+110) Object.assign(p,makeParticle(p.type));
    } else if(p.type==='flowerPetals'){
      const outRight = p.x>canvas.width+90;
      const outTop = p.y<canvas.height*.18 && p.x>canvas.width*.68;
      if(outRight || outTop) Object.assign(p,makeParticle(p.type));
    } else if(p.x<-120||p.x>canvas.width+120||p.y<-120||p.y>canvas.height+120) Object.assign(p,makeParticle(p.type));
  }
}
function drawDawnFog(speed,size,t){
  const w=canvas.width,h=canvas.height; ctx.save(); ctx.globalCompositeOperation='screen';
  for(let i=0;i<6;i++){
    const flow=(t*.006*speed*(.7+i*.08)+i*w*.19)%(w*1.45);
    const x=flow-w*.22;
    const y=h*(.42+i*.07)+Math.sin(t/4200+i*1.17)*h*.03;
    const rx=w*(.18+i*.055)*size;
    const ry=h*(.07+i*.02)*size;
    const g=ctx.createRadialGradient(x,y,0,x,y,rx);
    g.addColorStop(0,effectColor('dawnFog',.16));
    g.addColorStop(.4,effectColor('dawnFog',.09));
    g.addColorStop(.78,effectColor('dawnFog',.035));
    g.addColorStop(1,'rgba(220,230,240,0)');
    ctx.fillStyle=g; ctx.beginPath(); ctx.ellipse(x,y,rx,ry,Math.sin(i)*.18,0,Math.PI*2); ctx.fill();
  }
  const lowGlow=ctx.createLinearGradient(0,h*.38,0,h);
  lowGlow.addColorStop(0,'rgba(220,235,245,0)');
  lowGlow.addColorStop(.45,effectColor('dawnFog',.05));
  lowGlow.addColorStop(1,effectColor('dawnFog',.12));
  ctx.fillStyle=lowGlow; ctx.fillRect(0,h*.38,w,h*.62);
  ctx.restore();
}
function drawSunRays(size,t){
  const w=canvas.width,h=canvas.height; ctx.save(); ctx.globalCompositeOperation='screen';
  const pulse=.88+.12*Math.sin(t/3800)+beat*.12;
  const shafts=4;
  for(let i=0;i<shafts;i++){
    const offset=i*(w*.08);
    const g=ctx.createLinearGradient(0,0,w*.7,h*.82);
    g.addColorStop(0,effectColor('sunDust',(.14-i*.018)*pulse));
    g.addColorStop(.35,effectColor('sunDust',(.07-i*.012)*pulse));
    g.addColorStop(1,'rgba(255,235,180,0)');
    ctx.fillStyle=g;
    ctx.beginPath();
    ctx.moveTo(-w*.06+offset,0);
    ctx.lineTo(w*(.18+.1*i)*size,h);
    ctx.lineTo(w*(.34+.12*i)*size,h);
    ctx.lineTo(w*(.03+.05*i),0);
    ctx.closePath();
    ctx.fill();
  }
  const warm=ctx.createRadialGradient(0,0,0,w*.08,h*.06,w*.55);
  warm.addColorStop(0,effectColor('sunDust',.16*pulse));
  warm.addColorStop(.42,effectColor('sunDust',.06*pulse));
  warm.addColorStop(1,'rgba(255,232,170,0)');
  ctx.fillStyle=warm; ctx.fillRect(0,0,w,h);
  ctx.restore();
}
function drawGraceSweep(speed,size,t){
  const w=canvas.width,h=canvas.height; const cycle=11000/Math.max(.35,speed); const u=(t%cycle)/cycle; if(u>.82) return; const x=(-w*.42)+(u/.82)*w*1.95;
  ctx.save(); ctx.globalCompositeOperation='screen'; ctx.translate(x,h*.52); ctx.rotate(-.34);
  const outer=ctx.createLinearGradient(-w*.18,0,w*.18,0);
  outer.addColorStop(0,'rgba(255,240,190,0)');
  outer.addColorStop(.22,effectColor('graceSweep',.05*size));
  outer.addColorStop(.5,effectColor('graceSweep',.14*size));
  outer.addColorStop(.78,effectColor('graceSweep',.05*size));
  outer.addColorStop(1,'rgba(255,240,190,0)');
  ctx.fillStyle=outer; ctx.fillRect(-w*.22,-h,w*.44,h*2);
  const core=ctx.createLinearGradient(-w*.06,0,w*.06,0);
  core.addColorStop(0,'rgba(255,250,230,0)');
  core.addColorStop(.5,effectColor('graceSweep',.20*size));
  core.addColorStop(1,'rgba(255,250,230,0)');
  ctx.fillStyle=core; ctx.fillRect(-w*.07,-h,w*.14,h*2);
  ctx.restore();
}
function drawLightWave(size,t){
  const shouldBurst=(beat>.22 && t-lastBeatForWave>420) || (avgEnergy>.08 && t-lastBeatForWave>700);
  if(shouldBurst){
    waveBursts.push({life:0,maxLife:72+Math.random()*18,cx:canvas.width*(.46+Math.random()*.08),cy:canvas.height*(.48+Math.random()*.08)});
    lastBeatForWave=t;
  }
  waveBursts=waveBursts.filter(w=>w.life<w.maxLife);
  if(!waveBursts.length) return;
  for(const burst of waveBursts){
    const p=burst.life/burst.maxLife;
    const radius=Math.min(canvas.width,canvas.height)*(0.06+p*0.46)*size;
    const alpha=(1-p)*(0.24+beat*.12);
    ctx.save();
    ctx.globalCompositeOperation='screen';
    ctx.globalAlpha=alpha;
    ctx.strokeStyle=effectColor('lightWave',1);
    ctx.lineWidth=Math.max(1.6,5*(1-p));
    ctx.shadowBlur=18+28*(1-p);
    ctx.shadowColor=effectColor('lightWave',.85);
    ctx.beginPath(); ctx.arc(burst.cx,burst.cy,radius,0,Math.PI*2); ctx.stroke();
    ctx.globalAlpha*=.42;
    ctx.beginPath(); ctx.arc(burst.cx,burst.cy,radius*.72,0,Math.PI*2); ctx.stroke();
    ctx.restore();
    burst.life += 1.6 + beat*.4;
  }
}
function drawWaterLight(speed,size,t){
  const w=canvas.width,h=canvas.height; ctx.save(); ctx.globalCompositeOperation='screen'; ctx.lineCap='round';
  const bandTop=h*.62;
  const glow=ctx.createLinearGradient(0,bandTop,0,h);
  glow.addColorStop(0,'rgba(160,210,255,0)');
  glow.addColorStop(.22,effectColor('waterLight',.04));
  glow.addColorStop(1,effectColor('waterLight',.13));
  ctx.fillStyle=glow; ctx.fillRect(0,bandTop,w,h-bandTop);
  for(let i=0;i<14;i++){
    const y=h*(.66+i*.019);
    const alpha=.04+(i%4)*.01;
    ctx.strokeStyle=effectColor('waterLight',alpha);
    ctx.lineWidth=(1.4+i*.12)*size;
    ctx.beginPath();
    for(let x=0;x<=w;x+=16){
      const yy=y+Math.sin(x*.02+t*.00135*speed+i*.65)*5.6*size+Math.sin(x*.006-t*.0009*speed+i)*3.8;
      x===0?ctx.moveTo(x,yy):ctx.lineTo(x,yy);
    }
    ctx.stroke();
  }
  for(let i=0;i<7;i++){
    const gx=(Math.sin(t*.00028*speed+i*1.1)*.5+.5)*w;
    const gy=h*(.7+i*.036);
    const gr=ctx.createRadialGradient(gx,gy,0,gx,gy,w*.055*size);
    gr.addColorStop(0,effectColor('waterLight',.14));
    gr.addColorStop(.35,effectColor('waterLight',.06));
    gr.addColorStop(1,'rgba(150,205,240,0)');
    ctx.fillStyle=gr;
    ctx.beginPath(); ctx.ellipse(gx,gy,w*.05*size,h*.012*size,0,0,Math.PI*2); ctx.fill();
  }
  ctx.restore();
}
function drawAuroraCurtains(speed, size){
  const w=canvas.width,h=canvas.height;
  const t=performance.now()/1600;
  ctx.save();
  ctx.globalCompositeOperation='lighter';
  const bands=4;
  for(let b=0;b<bands;b++){
    const baseY=h*(0.16+b*.065);
    const amp=h*(0.035+b*.012)*size;
    const grad=ctx.createLinearGradient(0,baseY-amp*2,0,baseY+amp*5);
    grad.addColorStop(0,'rgba(90,255,190,0)');
    grad.addColorStop(.25,effectColor('aurora', .18));
    grad.addColorStop(.55,b%2?'rgba(120,150,255,.16)':'rgba(80,255,210,.16)');
    grad.addColorStop(1,'rgba(90,255,190,0)');
    ctx.fillStyle=grad;
    ctx.beginPath();
    ctx.moveTo(0, baseY);
    const steps=80;
    for(let i=0;i<=steps;i++){
      const x=i/steps*w;
      const y=baseY + Math.sin(i*.22+t*speed+b)*amp + Math.sin(i*.08+t*1.7*speed+b*2)*amp*.7;
      ctx.lineTo(x,y);
    }
    for(let i=steps;i>=0;i--){
      const x=i/steps*w;
      const y=baseY + amp*(4.5+b*.8) + Math.sin(i*.20+t*speed+b)*amp*.9;
      ctx.lineTo(x,y);
    }
    ctx.closePath(); ctx.fill();
  }
  ctx.globalCompositeOperation='source-over';
  ctx.restore();
}
function starPath(r){ ctx.beginPath(); for(let i=0;i<10;i++){ const a=i*Math.PI/5; const rr=i%2?r*.45:r; ctx.lineTo(Math.cos(a)*rr,Math.sin(a)*rr); } ctx.closePath(); ctx.fill(); }

function wrapSubtitleLines(text,maxWidth){
  const paragraphs=String(text||'').split(/\n+/);
  const lines=[];
  for(const paragraph of paragraphs){
    const words=paragraph.trim().split(/\s+/).filter(Boolean);
    if(!words.length){ lines.push(''); continue; }
    let line='';
    for(const word of words){
      const candidate=line?`${line} ${word}`:word;
      if(ctx.measureText(candidate).width<=maxWidth){ line=candidate; continue; }
      if(line) lines.push(line);
      if(ctx.measureText(word).width<=maxWidth){ line=word; continue; }
      let piece='';
      for(const ch of [...word]){
        const next=piece+ch;
        if(piece && ctx.measureText(next).width>maxWidth){ lines.push(piece); piece=ch; }
        else piece=next;
      }
      line=piece;
    }
    if(line) lines.push(line);
  }
  return lines.slice(0,4);
}
function drawSubtitleLayer(){
  const w=canvas.width,h=canvas.height;
  const render=subtitleRenderText();
  if(!render.text){ lastSubtitleBounds=null; return; }
  const x=w*(parseFloat($('subtitleX')?.value||50)/100);
  const y=h*(parseFloat($('subtitleY')?.value||82)/100);
  const size=Math.max(24,w*.028)*parseFloat($('subtitleFontSize')?.value||1);
  const weight=parseInt($('subtitleWeight')?.value||600,10)||600;
  const style=$('subtitleStyle')?.value||'outline';
  const color=$('subtitleColor')?.value||'#ffffff';
  const outlineColor=$('subtitleOutlineColor')?.value||'#000000';
  const outlineStrength=Math.max(.5,Math.min(2.5,parseFloat($('subtitleOutlineStrength')?.value||1)));
  const bgColor=$('subtitleBgColor')?.value||'#000000';
  const bgOpacity=Math.max(0,Math.min(.9,parseFloat($('subtitleBgOpacity')?.value||.52)));
  const lineHeight=size*1.35;
  const maxWidth=w*.84;
  ctx.save();
  ctx.textAlign='center'; ctx.textBaseline='middle';
  const fontStack=subtitleFontStack();
  ctx.font=`${weight} ${Math.round(size)}px ${fontStack}`;
  const maxSubtitleLines=parseInt($('subtitleLinesPerScreen')?.value||'2',10)===1?1:2;
  // 같은 자막이 유지되는 동안 매 프레임 한국어 문장 줄바꿈/measureText를 다시 계산하지 않는다.
  // 고해상도 녹화에서 자막 때문에 프레임이 잠깐 멈추는 현상을 줄인다.
  const layoutKey=[render.text,maxWidth,Math.round(size),weight,fontStack,maxSubtitleLines].join('|');
  let lines,widths,boxWidth;
  if(subtitleLayoutCache.key===layoutKey){
    lines=subtitleLayoutCache.lines; widths=subtitleLayoutCache.widths; boxWidth=subtitleLayoutCache.boxWidth;
  }else{
    lines=wrapSubtitleLines(render.text,maxWidth).slice(0,maxSubtitleLines);
    widths=lines.map(line=>ctx.measureText(line).width);
    boxWidth=Math.min(maxWidth,Math.max(...widths,1));
    subtitleLayoutCache={key:layoutKey,lines,widths,boxWidth};
  }
  const totalH=Math.max(lineHeight,lines.length*lineHeight);
  const top=y-totalH/2, bottom=y+totalH/2;
  const left=x-boxWidth/2, right=x+boxWidth/2;
  const roundedRect=(bx,by,bw,bh,r,fill=true,stroke=false)=>{
    ctx.beginPath();
    if(ctx.roundRect) ctx.roundRect(bx,by,bw,bh,r); else ctx.rect(bx,by,bw,bh);
    if(fill) ctx.fill(); if(stroke) ctx.stroke();
  };
  const drawBox=(opacity=bgOpacity, padXMul=.55, padYMul=.28, border=false)=>{
    const padX=size*padXMul,padY=size*padYMul;
    const bx=left-padX, by=top-padY, bw=boxWidth+padX*2, bh=totalH+padY*2;
    const r=Math.min(size*.35,24);
    ctx.fillStyle=hexToRgba(bgColor,opacity);
    if(border){ ctx.strokeStyle='rgba(255,255,255,.28)'; ctx.lineWidth=Math.max(1.5,size*.018); }
    roundedRect(bx,by,bw,bh,r,true,border);
  };
  if(style==='box') drawBox(bgOpacity);
  else if(style==='boxStrong') drawBox(Math.min(.9,Math.max(bgOpacity,.72)),.62,.32);
  else if(style==='glass') drawBox(Math.min(.72,Math.max(.18,bgOpacity*.72)),.62,.32,true);
  else if(style==='bar'){
    const barH=totalH+size*.68;
    ctx.fillStyle=hexToRgba(bgColor,Math.min(.9,Math.max(.18,bgOpacity)));
    ctx.fillRect(w*.035,y-barH/2,w*.93,barH);
  }else if(style==='pill'){
    ctx.fillStyle=hexToRgba(bgColor,Math.min(.9,Math.max(.18,bgOpacity)));
    lines.forEach((line,i)=>{
      const ly=top+lineHeight*(i+.5), bw=Math.min(maxWidth,(widths[i]||1)+size*1.08), bh=lineHeight*.92;
      roundedRect(x-bw/2,ly-bh/2,bw,bh,Math.min(bh/2,size*.45),true,false);
    });
  }
  ctx.globalAlpha=render.preview?.72:1;
  ctx.fillStyle=color;
  ctx.lineJoin='round';
  const strokeBase=Math.max(2,size*.09)*outlineStrength;
  if(style==='outline'){
    ctx.strokeStyle=hexToRgba(outlineColor,.92);
    ctx.lineWidth=Math.max(3,strokeBase*1.15);
    ctx.shadowColor=hexToRgba(outlineColor,.72); ctx.shadowBlur=Math.max(5,size*.14);
  }else if(style==='outlineSoft'){
    ctx.strokeStyle=hexToRgba(outlineColor,.82);
    ctx.lineWidth=Math.max(2,strokeBase*.72);
    ctx.shadowColor=hexToRgba(outlineColor,.42); ctx.shadowBlur=Math.max(2,size*.06);
  }else if(style==='outlineStrong'){
    ctx.strokeStyle=hexToRgba(outlineColor,.98);
    ctx.lineWidth=Math.max(4,strokeBase*1.65);
    ctx.shadowColor=hexToRgba(outlineColor,.8); ctx.shadowBlur=Math.max(6,size*.13);
  }else if(style==='doubleOutline'){
    ctx.strokeStyle=hexToRgba(outlineColor,.98);
    ctx.lineWidth=Math.max(5,strokeBase*1.85);
  }else if(style==='shadow'){
    ctx.shadowColor=hexToRgba(outlineColor,.9); ctx.shadowBlur=Math.max(8,size*.22);
    ctx.shadowOffsetX=Math.max(1,size*.025); ctx.shadowOffsetY=Math.max(2,size*.04);
  }else if(style==='shadowStrong'){
    ctx.shadowColor=hexToRgba(outlineColor,.96); ctx.shadowBlur=Math.max(12,size*.32);
    ctx.shadowOffsetX=Math.max(2,size*.045); ctx.shadowOffsetY=Math.max(3,size*.07);
  }
  lines.forEach((line,i)=>{
    const ly=top+lineHeight*(i+.5);
    if(['outline','outlineSoft','outlineStrong'].includes(style)) ctx.strokeText(line,x,ly,maxWidth);
    else if(style==='doubleOutline'){
      ctx.strokeText(line,x,ly,maxWidth);
      ctx.save();
      ctx.shadowBlur=0; ctx.shadowOffsetX=0; ctx.shadowOffsetY=0;
      ctx.strokeStyle='rgba(255,255,255,.72)';
      ctx.lineWidth=Math.max(1.5,strokeBase*.48);
      ctx.strokeText(line,x,ly,maxWidth);
      ctx.restore();
    }
    ctx.fillText(line,x,ly,maxWidth);
  });
  ctx.restore();
  lastSubtitleBounds={left,right,top,bottom,x,y};
}
function drawStyledSingleText(text,x,y,maxWidth,size,font,weight,config){
  const style=config.style||'shadow';
  const color=config.color||'#ffffff';
  const outlineColor=config.outlineColor||'#000000';
  const outlineStrength=Math.max(.5,Math.min(2.5,Number(config.outlineStrength)||1));
  const bgColor=config.bgColor||'#000000';
  const bgOpacity=Math.max(0,Math.min(.9,Number(config.bgOpacity)||0));
  ctx.save();
  ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.lineJoin='round';
  ctx.font=`${weight} ${Math.round(size)}px ${font}`;
  const width=Math.min(maxWidth,ctx.measureText(text).width);
  const height=size*1.25;
  const left=x-width/2,right=x+width/2,top=y-height/2,bottom=y+height/2;
  const roundedRect=(bx,by,bw,bh,r,fill=true,stroke=false)=>{
    ctx.beginPath();
    if(ctx.roundRect) ctx.roundRect(bx,by,bw,bh,r); else ctx.rect(bx,by,bw,bh);
    if(fill) ctx.fill(); if(stroke) ctx.stroke();
  };
  const drawBox=(opacity=bgOpacity,padXMul=.5,padYMul=.2,border=false)=>{
    const padX=size*padXMul,padY=size*padYMul;
    const bx=left-padX,by=top-padY,bw=width+padX*2,bh=height+padY*2;
    ctx.fillStyle=hexToRgba(bgColor,opacity);
    if(border){ ctx.strokeStyle='rgba(255,255,255,.28)'; ctx.lineWidth=Math.max(1.5,size*.018); }
    roundedRect(bx,by,bw,bh,Math.min(size*.32,24),true,border);
  };
  if(style==='box') drawBox(bgOpacity);
  else if(style==='boxStrong') drawBox(Math.min(.9,Math.max(bgOpacity,.72)),.56,.26);
  else if(style==='glass') drawBox(Math.min(.72,Math.max(.18,bgOpacity*.72)),.56,.26,true);
  else if(style==='bar'){
    const barH=height+size*.48;
    ctx.fillStyle=hexToRgba(bgColor,Math.min(.9,Math.max(.18,bgOpacity)));
    ctx.fillRect(canvas.width*.035,y-barH/2,canvas.width*.93,barH);
  }else if(style==='pill'){
    const bw=Math.min(maxWidth,width+size*1.05),bh=height*.96;
    ctx.fillStyle=hexToRgba(bgColor,Math.min(.9,Math.max(.18,bgOpacity)));
    roundedRect(x-bw/2,y-bh/2,bw,bh,Math.min(bh/2,size*.45),true,false);
  }
  ctx.fillStyle=color;
  const strokeBase=Math.max(2,size*.09)*outlineStrength;
  if(style==='outline'){
    ctx.strokeStyle=hexToRgba(outlineColor,.92); ctx.lineWidth=Math.max(3,strokeBase*1.15);
    ctx.shadowColor=hexToRgba(outlineColor,.72); ctx.shadowBlur=Math.max(5,size*.14);
  }else if(style==='outlineSoft'){
    ctx.strokeStyle=hexToRgba(outlineColor,.82); ctx.lineWidth=Math.max(2,strokeBase*.72);
    ctx.shadowColor=hexToRgba(outlineColor,.42); ctx.shadowBlur=Math.max(2,size*.06);
  }else if(style==='outlineStrong'){
    ctx.strokeStyle=hexToRgba(outlineColor,.98); ctx.lineWidth=Math.max(4,strokeBase*1.65);
    ctx.shadowColor=hexToRgba(outlineColor,.8); ctx.shadowBlur=Math.max(6,size*.13);
  }else if(style==='doubleOutline'){
    ctx.strokeStyle=hexToRgba(outlineColor,.98); ctx.lineWidth=Math.max(5,strokeBase*1.85);
  }else if(style==='shadow'){
    ctx.shadowColor=hexToRgba(outlineColor,.82); ctx.shadowBlur=Math.max(8,size*.20);
    ctx.shadowOffsetX=Math.max(1,size*.022); ctx.shadowOffsetY=Math.max(2,size*.035);
  }else if(style==='shadowStrong'){
    ctx.shadowColor=hexToRgba(outlineColor,.96); ctx.shadowBlur=Math.max(12,size*.32);
    ctx.shadowOffsetX=Math.max(2,size*.045); ctx.shadowOffsetY=Math.max(3,size*.07);
  }
  if(['outline','outlineSoft','outlineStrong'].includes(style)) ctx.strokeText(text,x,y,maxWidth);
  else if(style==='doubleOutline'){
    ctx.strokeText(text,x,y,maxWidth);
    ctx.save();
    ctx.shadowBlur=0;ctx.shadowOffsetX=0;ctx.shadowOffsetY=0;
    ctx.strokeStyle='rgba(255,255,255,.72)';ctx.lineWidth=Math.max(1.5,strokeBase*.48);
    ctx.strokeText(text,x,y,maxWidth);
    ctx.restore();
  }
  ctx.fillText(text,x,y,maxWidth);
  ctx.restore();
  return {left,right,top,bottom,x,y};
}
function drawTextLayer(){
  const w=canvas.width,h=canvas.height;
  const mode=$('textMode')?.value||'both';
  lastTitleBounds=null; lastSubTitleBounds=null;
  if(mode!=='none'){
    const title=$('titleText')?.value.trim()||'';
    const sub=$('subText')?.value.trim()||'';
    const titleX=w*(parseFloat($('titleX')?.value||50)/100);
    const titleY=h*(parseFloat($('textY')?.value||16)/100);
    const titleSize=Math.max(28,w*.04)*parseFloat($('fontSize')?.value||1);
    if((mode==='both'||mode==='title')&&title&&titleCurrentlyVisible()){
      lastTitleBounds=drawStyledSingleText(title,titleX,titleY,w*.92,titleSize,titleFontStack(),800,{
        color:$('titleColor')?.value||'#ffffff',
        style:$('titleStyle')?.value||'shadow',
        outlineColor:$('titleOutlineColor')?.value||'#000000',
        outlineStrength:$('titleOutlineStrength')?.value||1,
        bgColor:$('titleBgColor')?.value||'#000000',
        bgOpacity:$('titleBgOpacity')?.value||.52
      });
    }
    const subX=w*(parseFloat($('subTitleX')?.value||50)/100);
    const subY=h*(parseFloat($('subTitleY')?.value||21)/100);
    const subSize=Math.max(16,w*.018)*parseFloat($('subTitleFontSize')?.value||1);
    if((mode==='both'||mode==='subtitle')&&sub&&subTitleCurrentlyVisible()){
      lastSubTitleBounds=drawStyledSingleText(sub,subX,subY,w*.92,subSize,subTitleFontStack(),400,{
        color:$('subTitleColor')?.value||'#e6e6e6',
        style:$('subTitleStyle')?.value||'shadow',
        outlineColor:$('subTitleOutlineColor')?.value||'#000000',
        outlineStrength:$('subTitleOutlineStrength')?.value||1,
        bgColor:$('subTitleBgColor')?.value||'#000000',
        bgOpacity:$('subTitleBgOpacity')?.value||.44
      });
    }
  }
  drawSubtitleLayer();
}
function drawLogoLayer(){
  if(logoImage){
    const {x,y,s,r,angle,strength,mode,t}=logoGeometry();

    // 비트 파동: 로고 바깥으로 퍼지는 오디오 반응형 링
    if(mode==='ripple'){
      ctx.save();
      ctx.translate(x,y);
      for(let i=0;i<3;i++){
        const phase=(t*1.15+i/3)%1;
        const energy=Math.min(1, .16+beat*.9+avgEnergy*2.2);
        const alpha=(1-phase)*energy*.58*strength;
        if(alpha<=.01) continue;
        ctx.globalAlpha=alpha;
        ctx.lineWidth=Math.max(2,s*(.018-phase*.008));
        ctx.strokeStyle='rgba(255,235,170,.95)';
        ctx.shadowBlur=s*.08*energy*strength;
        ctx.shadowColor='rgba(255,220,120,.9)';
        ctx.beginPath(); ctx.arc(0,0,r*(1.05+phase*.75),0,Math.PI*2); ctx.stroke();
      }
      ctx.restore();
    }

    ctx.save();
    if(mode==='glow'){
      const energy=Math.min(1, .18+avgEnergy*3.2+beat*.8);
      ctx.shadowBlur=Math.max(10,s*(.08+.28*energy)*strength);
      ctx.shadowColor=`rgba(255,235,175,${Math.min(.95,.38+energy*.55)})`;
    }
    ctx.translate(x,y);
    if(angle) ctx.rotate(angle);
    ctx.beginPath(); ctx.arc(0,0,r,0,Math.PI*2); ctx.clip();
    ctx.drawImage(logoImage,-r,-r,s,s);
    ctx.restore();

    // Glow 외곽 링을 추가해 음악 반응이 더 잘 보이게 함
    if(mode==='glow'){
      const energy=Math.min(1, .15+avgEnergy*3+beat*.75);
      ctx.save(); ctx.globalAlpha=(.12+energy*.5)*strength;
      ctx.lineWidth=Math.max(2,s*.018); ctx.strokeStyle='rgba(255,241,190,.95)';
      ctx.shadowBlur=s*.18*energy*strength; ctx.shadowColor='rgba(255,220,120,.95)';
      ctx.beginPath(); ctx.arc(x,y,r*1.035,0,Math.PI*2); ctx.stroke(); ctx.restore();
    }

    if(!(recorder && recorder.state==='recording')){
      ctx.save(); ctx.globalAlpha=.62; ctx.setLineDash([8,6]); ctx.lineWidth=Math.max(2,canvas.width/900);
      ctx.strokeStyle='rgba(126,231,255,.9)'; ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.stroke(); ctx.restore();
    }
  }
  ctx.shadowBlur=0;
}
function drawTextAndLogo(){ drawTextLayer(); drawLogoLayer(); }
function drawFrameContent(){
  updateCompositePreviewClass();
  const mode=getRenderMode();
  if(mode==='full'){ drawBackground(); drawEffects(); drawSpectrum(); drawDirectEditGuides(); drawTextAndLogo(); return; }
  if(mode==='background'){ drawBackground(); return; }
  prepareLayerCanvas();
  if(mode==='spectrum'){ drawSpectrum(); drawDirectEditGuides(); }
  else if(mode==='effects'){ drawEffects(); }
  else if(mode==='text'){ drawTextLayer(); }
  else if(mode==='logo'){ drawLogoLayer(); }
}
function frame(now){
  const dt=Math.min(50, now-lastFrame); lastFrame=now;
  getAudio(); drawFrameContent();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

const presets={
  worship:{freqBalanceMode:'ccm',bassCut:.7,midBoost:1.2,trebleBoost:1.6,spectrumType:'circle',colorMode:'gold',mainColor:'#f8d56b',subColor:'#ffffff',posY:54,radiusBase:20,spectrumHeight:45,barCount:160,glow:22,titleText:'은혜의 예배',subText:'Worship Visualizer',effects:['bokeh','graceSweep']},
  dawn:{freqBalanceMode:'ccm',bassCut:.7,midBoost:1.2,trebleBoost:1.5,spectrumType:'ring',colorMode:'ice',mainColor:'#9fd3ff',subColor:'#ffffff',posY:56,radiusBase:24,spectrumHeight:42,barCount:180,glow:18,titleText:'새벽기도',subText:'Quiet Prayer Visualizer',effects:['fireflies','lightDust']},
  power:{freqBalanceMode:'visual',bassCut:.6,midBoost:1.15,trebleBoost:1.7,spectrumType:'sunburst',colorMode:'rainbow',mainColor:'#ffd15c',subColor:'#7cc7ff',posY:52,radiusBase:18,spectrumHeight:62,barCount:220,beatPulse:1.5,glow:26,titleText:'강력한 찬양',subText:'Power Worship Visualizer',effects:['sunDust','lightWave']},
  shorts:{freqBalanceMode:'visual',bassCut:.55,midBoost:1.2,trebleBoost:1.75,aspectRatio:'9:16',spectrumType:'bars',colorMode:'gradient',posY:78,specWidth:88,spectrumHeight:48,barCount:96,barWidth:7,barGap:3,titleText:'Shorts Worship',subText:'Vertical Spectrum',effects:['bokeh','lightDust']},
  minimal:{freqBalanceMode:'balanced',bassCut:.75,midBoost:1.1,trebleBoost:1.35,spectrumType:'wave',colorMode:'custom',mainColor:'#ffffff',subColor:'#bbbbbb',posY:72,specWidth:78,spectrumHeight:36,barCount:128,glow:6,titleText:'Minimal Spectrum',subText:'Original Audio Safe',effects:['dawnFog']}
};
[$('effectPrimary'),$('effectSecondary')].filter(Boolean).forEach(e=>e.addEventListener('change',()=>{ if($('effectPrimary').value===$('effectSecondary').value&&e===$('effectSecondary')) $('effectSecondary').value='none'; particles=[]; }));
document.querySelectorAll('.effect-preset').forEach(btn=>btn.addEventListener('click',()=>{ setControlValue('effectPrimary',btn.dataset.primary); setControlValue('effectSecondary',btn.dataset.secondary); particles=[]; setStatus('영상효과 프리셋을 적용했습니다.'); }));
$('effectColorMode')?.addEventListener('change',()=>{ particles=[]; });
$('renderMode')?.addEventListener('change',()=>{ particles=[]; updateCompositePreviewClass(); setStatus('출력 모드 변경: '+$('renderMode').selectedOptions[0].textContent); });
$('passBackground')?.addEventListener('change',()=>{ updateCompositePreviewClass(); });

document.querySelectorAll('.preset').forEach(btn=>btn.onclick=()=>applyPreset(btn.dataset.preset));
function applyPreset(name){
  const p=presets[name];
  for(const [k,v] of Object.entries(p)){
    if(k==='effects'){ setControlValue('effectPrimary',v[0]||'none'); setControlValue('effectSecondary',v[1]||'none'); particles=[]; }
    else if($(k)){ $(k).value=v; $(k).dispatchEvent(new Event('input')); $(k).dispatchEvent(new Event('change')); }
  }
  resizeAspect();
}

async function recordWithCurrentMode(fileSuffix){
  if(!audio.src){ alert('먼저 음악 파일을 업로드해 주세요.'); return false; }
  try { await waitForAudioReady(); } catch(err) { alert('오디오 파일이 아직 준비되지 않았습니다.\n\n' + (err && err.message ? err.message : err)); return false; }
  setupAudio(); await audioCtx.resume();
  resetRecordProgress();
  updateRecordUI('처음 위치로 이동 중...', 0, false);
  await rewindForRecording();
  chunks=[];
  const fps = parseInt($('outputFps')?.value || '30', 10);
  const canvasStream=canvas.captureStream(fps);
  const mixedStream=new MediaStream([...canvasStream.getVideoTracks()]);
  const audioStream = audio.captureStream ? audio.captureStream() : (audio.mozCaptureStream ? audio.mozCaptureStream() : null);
  if(audioStream){ audioStream.getAudioTracks().forEach(t=>mixedStream.addTrack(t)); }
  else { alert('이 브라우저는 오디오 포함 녹화를 지원하지 않습니다. Chrome/Edge 최신 버전을 사용해 주세요.'); return false; }
  const picked = pickRecorderOptions();
  return await new Promise(async resolve=>{
    recorder = new MediaRecorder(mixedStream,picked.options);
    recorder.ondataavailable=e=>{ if(e.data.size) chunks.push(e.data); };
    recorder.onstop=async ()=>{
      finishRecordProgress();
      const blob=new Blob(chunks,{type:recorder.mimeType || picked.actual || 'video/webm'});
      const modeName=fileSuffix || getRenderMode();
      const requestedFormat = $('exportFormat')?.value || 'webm';
      if(requestedFormat === 'premiere'){
        try{
          if(!window.spectrumFFmpeg || !window.spectrumFFmpeg.transcodePremiereMaster){
            throw new Error('Electron FFmpeg 브리지가 없습니다. WebM으로 대신 저장합니다.');
          }
          updateRecordUI('녹화 완료 — FFmpeg Premiere Master MP4 변환 중...', 100, false);
          setStatus('FFmpeg로 Premiere 호환 MP4 생성 중');
          const arrayBuffer = await blob.arrayBuffer();
          const result = await window.spectrumFFmpeg.transcodePremiereMaster({
            buffer: arrayBuffer,
            defaultName: `spectrum-pro-${modeName}-premiere-master.mp4`,
            fps: parseInt($('outputFps')?.value || '30', 10),
            quality: $('outputQuality')?.value || 'balanced'
          });
          if(result && result.ok){
            updateRecordUI('Premiere 호환 MP4 저장 완료', 100, true);
            setStatus(`Premiere Master 저장 완료: ${result.filePath || ''}`);
          } else if(result && result.canceled){
            updateRecordUI('저장이 취소되었습니다.', 100, true);
            setStatus('Premiere Master 저장 취소');
          } else {
            throw new Error((result && result.error) ? result.error : 'FFmpeg 변환 실패');
          }
        } catch(err){
          alert('Premiere Master MP4 변환에 실패했습니다.\n\n' + (err && err.message ? err.message : err) + '\n\nffmpeg.exe를 resources\\bin 폴더에 넣거나 Windows PATH에 등록해 주세요. 원본 WebM을 대신 저장합니다.');
          const a=document.createElement('a');
          a.href=URL.createObjectURL(blob);
          a.download=`spectrum-pro-${modeName}-source.webm`;
          a.click();
          updateRecordUI('FFmpeg 변환 실패 — 원본 WebM 저장', 100, true);
          setStatus('FFmpeg 변환 실패, WebM 저장');
        }
      } else {
        const a=document.createElement('a');
        a.href=URL.createObjectURL(blob);
        a.download=`spectrum-pro-${modeName}-with-audio.${picked.ext}`;
        a.click();
        setStatus(`${modeName} 레이어 녹화 완료`);
      }
      $('recordVideoBtn').disabled=false;
      $('recordPassesBtn').disabled=false;
      $('stopRecordBtn').disabled=true;
      resolve(true);
    };
    recorder.onerror=()=>{ resetRecordProgress(); $('recordVideoBtn').disabled=false; $('recordPassesBtn').disabled=false; $('stopRecordBtn').disabled=true; setStatus('녹화 오류 발생'); resolve(false); };
    const stopWhenEnded = () => { if(recorder && recorder.state === 'recording') recorder.stop(); audio.removeEventListener('ended', stopWhenEnded); };
    audio.addEventListener('ended', stopWhenEnded);
    await audio.play();
    recorder.start(1000);
    $('recordVideoBtn').disabled=true; $('recordPassesBtn').disabled=true; $('stopRecordBtn').disabled=false;
    startRecordProgress();
    const modeLabel=$('renderMode')?.selectedOptions?.[0]?.textContent || '현재 출력';
    setStatus(`처음부터 ${modeLabel} 녹화 중`);
  });
}
$('recordVideoBtn').onclick = async () => { await recordWithCurrentMode(getRenderMode()); };
$('recordPassesBtn').onclick = async () => {
  const passes=activeRenderPasses();
  if(!passes.length){ alert('순차 녹화할 레이어를 하나 이상 선택해 주세요.'); return; }
  const oldMode=getRenderMode();
  const oldFormat=$('exportFormat')?.value;
  if($('exportFormat')) $('exportFormat').value='webm';
  for(const pass of passes){
    setControlValue('renderMode', pass);
    if(pass !== 'background') setControlValue('passBackground', 'transparent');
    const ok=await recordWithCurrentMode(pass);
    if(!ok) break;
    await new Promise(r=>setTimeout(r, 700));
  }
  setControlValue('renderMode', oldMode);
  if($('exportFormat') && oldFormat) $('exportFormat').value=oldFormat;
  setStatus('선택 레이어 순차 녹화 완료');
};
$('stopRecordBtn').onclick=()=>{
  if(recorder && recorder.state === 'recording') recorder.stop();
};
const LOCKED_DEFAULTS = Object.freeze({
  fftSize:'8192',
  outputResolution:'1080',
  outputFps:'30',
  exportFormat:'premiere'
});
function enforceLockedDefaults(){
  Object.entries(LOCKED_DEFAULTS).forEach(([id,value])=>{
    const el=$(id);
    if(!el) return;
    el.value=String(value);
    el.disabled=true;
  });
}

const ENV_SLOT_PREFIX='spectrumStudio.environmentSlot.';
let selectedEnvironmentSlot=1;
let environmentSlotsCache={};
function captureEnvironmentSettings(){
  enforceLockedDefaults();
  return {
    version:'4.1.38-r5-clean-ai-logo-slot',
    savedAt:new Date().toISOString(),
    settings:Object.fromEntries(controls.filter(id=>$(id)).map(id=>[id,$(id).type==='checkbox'?$(id).checked:$(id).value])),
    effects:activeEffects(), renderPasses:activeRenderPasses(),
    aiBackground:{storedPath:aiBgStoredPath||'',storedName:aiBgStoredName||'',regenerationCount:aiBgRegenerationCount||0,applied:!!aiBgApplied},
    logoAsset:{storedPath:logoStoredPath||'',storedName:logoStoredName||''}
  };
}
function applyEnvironmentSettings(data){
  if(!data || !data.settings) throw new Error('저장된 설정 형식이 올바르지 않습니다.');
  Object.entries(data.settings).forEach(([id,value])=>{
    const el=$(id); if(!el) return;
    if(el.type==='checkbox'){ el.checked=!!value; el.dispatchEvent(new Event('change')); }
    else setControlValue(id,value);
  });
  if(Array.isArray(data.effects)){ setControlValue('effectPrimary',data.effects[0]||'none'); setControlValue('effectSecondary',data.effects[1]||'none'); particles=[]; }
  if(Array.isArray(data.renderPasses)) document.querySelectorAll('.renderPass').forEach(el=>el.checked=data.renderPasses.includes(el.value));
  if(data.aiBackground){
    aiBgRegenerationCount=Number(data.aiBackground.regenerationCount)||0;
    aiBgApplied=!!data.aiBackground.applied;
    if(data.aiBackground.storedPath) restoreStoredAiBackground(data.aiBackground.storedPath, aiBgApplied);
  }
  if(data.logoAsset){
    if(data.logoAsset.storedPath) restoreStoredLogoAsset(data.logoAsset.storedPath);
    else{ logoImage=null; logoStoredPath=''; logoStoredName=''; if($('logoAssetStatus')) $('logoAssetStatus').textContent='이 슬롯에는 로고/앨범아트 이미지가 저장되어 있지 않습니다.'; }
  }
  updateAiGenerateButtonLabel();
  enforceLockedDefaults();
  resizeAspect();
  particles=[];
}
function updateEnvironmentSlotUI(){
  document.querySelectorAll('.env-slot').forEach(btn=>{
    const n=Number(btn.dataset.slot); const has=!!environmentSlotsCache[String(n)];
    btn.classList.toggle('active',n===selectedEnvironmentSlot); btn.classList.toggle('saved',has);
    btn.title=has?`슬롯 ${n}: 저장된 설정 있음`:`슬롯 ${n}: 비어 있음`;
  });
  const has=!!environmentSlotsCache[String(selectedEnvironmentSlot)];
  const status=$('environmentSlotStatus'); if(status) status.textContent=`슬롯 ${selectedEnvironmentSlot} 선택됨 · ${has?'저장된 설정 있음':'비어 있음'}`;
}
async function initializeEnvironmentSlots(){
  try{
    if(window.spectrumSettings?.getEnvironmentSlots){
      const res=await window.spectrumSettings.getEnvironmentSlots();
      if(res?.ok) environmentSlotsCache=res.slots||{};
    }else{
      for(let n=1;n<=7;n++){ const raw=localStorage.getItem(ENV_SLOT_PREFIX+n); if(raw){ try{ environmentSlotsCache[String(n)]=JSON.parse(raw); }catch(_){} } }
    }
  }catch(err){ console.warn('슬롯 초기화 실패',err); }
  updateEnvironmentSlotUI();
}
document.querySelectorAll('.env-slot').forEach(btn=>btn.addEventListener('click',()=>{ selectedEnvironmentSlot=Number(btn.dataset.slot); updateEnvironmentSlotUI(); }));
$('saveEnvironmentSlotBtn')?.addEventListener('click',async()=>{
  const data=captureEnvironmentSettings();
  try{
    if(window.spectrumSettings?.saveEnvironmentSlot){
      const res=await window.spectrumSettings.saveEnvironmentSlot(selectedEnvironmentSlot,data);
      if(!res?.ok) throw new Error(res?.error||'저장 실패');
      environmentSlotsCache=res.slots||environmentSlotsCache;
    }else{
      localStorage.setItem(ENV_SLOT_PREFIX+selectedEnvironmentSlot,JSON.stringify(data));
      environmentSlotsCache[String(selectedEnvironmentSlot)]=data;
    }
    updateEnvironmentSlotUI(); setStatus(`통합환경 설정을 슬롯 ${selectedEnvironmentSlot}에 저장했습니다. (⑤ 텍스트/자막 + ⑥ 로고/앨범아트 + 가져온 AI 배경 포함)`);
  }catch(err){ alert('설정 저장 실패: '+(err?.message||err)); }
});
$('loadEnvironmentSlotBtn')?.addEventListener('click',()=>{
  const data=environmentSlotsCache[String(selectedEnvironmentSlot)];
  if(!data){ alert(`슬롯 ${selectedEnvironmentSlot}에 저장된 설정이 없습니다.`); return; }
  try{ applyEnvironmentSettings(data); setStatus(`슬롯 ${selectedEnvironmentSlot} 설정을 불러왔습니다. (⑤ 텍스트/자막 + ⑥ 로고/앨범아트 + 가져온 AI 배경 포함)`); }
  catch(err){ alert('설정 불러오기 실패: '+(err?.message||err)); }
});
$('clearEnvironmentSlotBtn')?.addEventListener('click',async()=>{
  if(!environmentSlotsCache[String(selectedEnvironmentSlot)]){ updateEnvironmentSlotUI(); return; }
  if(!confirm(`슬롯 ${selectedEnvironmentSlot}의 저장 설정을 비울까요?`)) return;
  try{
    if(window.spectrumSettings?.clearEnvironmentSlot){
      const res=await window.spectrumSettings.clearEnvironmentSlot(selectedEnvironmentSlot);
      if(!res?.ok) throw new Error(res?.error||'삭제 실패');
      environmentSlotsCache=res.slots||{};
    }else{
      localStorage.removeItem(ENV_SLOT_PREFIX+selectedEnvironmentSlot); delete environmentSlotsCache[String(selectedEnvironmentSlot)];
    }
    updateEnvironmentSlotUI(); setStatus(`슬롯 ${selectedEnvironmentSlot}을 비웠습니다.`);
  }catch(err){ alert('슬롯 비우기 실패: '+(err?.message||err)); }
});
enforceLockedDefaults();
loadInstalledSystemFonts(false);
initializeEnvironmentSlots();

$('saveProjectBtn').onclick=()=>{
  const obj={version:'4.1.38-song-specific-scene-identity',note:'원본 오디오 파일은 저장하지 않고 설정값과 AI 배경 참조 경로만 저장합니다.',settings:Object.fromEntries(controls.filter(id=>$(id)).map(id=>[id,$(id).type==='checkbox'?$(id).checked:$(id).value])),effects:activeEffects(),renderPasses:activeRenderPasses(),aiBackground:{storedPath:aiBgStoredPath||'',storedName:aiBgStoredName||'',regenerationCount:aiBgRegenerationCount||0,applied:!!aiBgApplied}};
  const blob=new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}); const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='spectrum-pro-project.json'; a.click();
};