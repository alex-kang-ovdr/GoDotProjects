import {handleMcpMessage} from './mcp-protocol.mjs';

export function createAgentPanel({esc,icon,button,header,badge,current,render,toast,safeFilename,getScope}){
  let checking=false,connection=null;
  const command=()=>`node releasegate.mjs review --profile ${safeFilename(current().name.toLowerCase())}-profile.json --scope ${getScope?.()||'all'} --reports-dir review-run`;
  function page(){
    const p=current(),cmd=command();
    return `${header('AI · CLI · MCP','AI가 같은 검수 엔진을 직접 호출하고, 자동화 TC와 AI 의견을 따로 기록합니다.',button('ai-prompt','AI 검수 요청 복사','spark')+button('download-kit','CLI · MCP 키트','download','primary'))}
    <div class="notice">${icon('info',16)}<p>현재 선택 범위: <strong>${esc(getScope?.()||'all')}</strong>. 앱·출시 자료·전체 범위는 검수 리포트에서 변경할 수 있습니다.<br>ChatGPT에서는 ReleaseGate 플러그인으로, 로컬 파일은 CLI 또는 stdio MCP로 검사하세요. 브라우저의 현재 프로젝트는 프로필로 내보내 전달합니다.</p></div>
    <div class="grid-two">
      <section class="panel"><div class="panel-head"><div><div class="kicker">HOSTED MCP</div><h2>AI에게 바로 호출시키기</h2><p>프로필 생성 · TC 조회 · 출시 자료 검수 · 증거 반영</p></div>${icon('spark',26)}</div>
        <div class="flow-step"><div class="step-icon">${icon('link',18)}</div><div><h3>ReleaseGate 플러그인 연결</h3><p>ChatGPT 또는 Codex에서 이 사이트의 ReleaseGate 플러그인을 사용하세요. 연결 도구가 보이지 않으면 플러그인 목록에서 확인합니다.</p></div></div>
        <div class="flow-step"><div class="step-icon">${icon('file',18)}</div><div><h3>프로필을 전달하고 검수 요청</h3><p>현재 프로필과 AI 검수 요청을 전달합니다. 기본 응답은 판정 요약과 수정 항목이며, 필요할 때 상세 결과를 조회합니다.</p></div></div>
        <div class="flow-step"><div class="step-icon">${icon('shield',18)}</div><div><h3>정확한 빌드와 자료에 결과 연결</h3><p>AI·CI 증거는 앱 ID, 버전, 빌드, 파일 해시와 출시 자료를 대조합니다. AI가 사람의 확인 결과를 대신 등록할 수 없습니다.</p></div></div>
        <div class="panel-footer"><span>${connection?esc(connection):'MCP 엔드포인트를 확인할 수 있습니다.'}</span>${button('agent-check-mcp',checking?'확인 중':'MCP 도구 확인','refresh','small',checking?'disabled':'')}</div>
      </section>
      <section class="panel automation-main"><div class="kicker">LOCAL CLI · NODE.JS 20+</div><h2>한 명령으로 분리 리포트 생성</h2><p style="margin-top:10px">키트를 풀고 <code>releasegate</code> 폴더에서 실행합니다. 실행에 필요한 별도 npm 패키지는 없습니다.</p>
        <pre class="code-block">${esc(cmd)}</pre>
        <div class="actions">${button('profile-export','현재 프로필','download','small')}${button('agent-copy-command','명령 복사','copy','small')}<a class="btn small" href="./AGENT-QUICKSTART.md" download>${icon('book',15)}빠른 시작</a></div>
        <div class="section-label">실제 파일 검사</div><pre class="code-block">node releasegate.mjs review --profile profile.json --artifact app.apk --profile-out bound-profile.json --scope ${getScope?.()||'all'} --reports-dir review-run</pre>
        <div class="connection"><span>자동화 TC</span>${badge('pass','별도 JSON · Markdown · JUnit')}</div>
        <div class="connection"><span>AI 검수</span>${badge('review','분석 증거를 받아 별도 기록')}</div>
        <p style="margin-top:16px;font-size:.875rem">종료 코드 <code>0</code> 전체 게이트 통과 · <code>1</code> 필수 실패 또는 보류 · <code>2</code> 입력 오류. 선택 범위와 전체 출시 게이트를 함께 확인하세요. APK 정적 검사는 기기 실행 결과와 구분됩니다.</p>
      </section>
    </div>
    <section class="panel section-gap"><div class="panel-head"><div><h2>실패와 보류를 근거로 구분</h2><p>같은 TC라도 AI 기록·입력 검증·자동화 실행은 별도로 보고합니다.</p></div>${icon('shield',24)}</div><div class="agent-decision-guide"><p><strong>실패</strong>는 확인된 기준 미달입니다. <strong>보류</strong>는 판정에 필요한 근거가 부족한 상태입니다. 위험 문자열·분석기 오류·미설치 도구만으로 앱 실패를 만들지 않습니다.</p><p>각 결과의 <code>reasonCode</code>, 통과·실패·보류 기준, <code>nextAction</code>, <code>holdRelease</code>를 확인하세요. AI 실패 의견은 <code>failureEvidence</code>로 실제 기준 미달과 현재 빌드의 근거를 연결해야 합니다.</p><p>입력 검증 수, 정적 파일·CI 실행 수, AI 기록 수를 따로 집계합니다. 기기·OS·실행 로그가 없는 일반 CI 기록을 실기기 시험으로 표시하지 않습니다.</p></div></section>
    <section class="panel section-gap"><div class="panel-head"><div><h2>로컬 AI 도구에 MCP 등록</h2><p>명시한 작업 폴더 안의 APK·ZIP을 읽는 도구를 추가합니다.</p></div>${icon('terminal',24)}</div><div style="padding:0 22px 22px"><pre class="code-block">${esc(JSON.stringify({mcpServers:{releasegate:{command:'node',args:['/absolute/releasegate/mcp-server.mjs','--root','/absolute/review-directory']}}},null,2))}</pre><p class="provenance">경로를 실제 폴더로 바꾸세요. 호스팅 MCP는 로컬 파일에 접근하지 않습니다. 로컬 MCP도 앱 코드 실행이나 기기 설치를 수행하지 않으며, 설치·시작 시험은 기존 Android 도구의 별도 단계입니다.</p></div></section>
    <section class="panel section-gap"><div class="panel-head"><div><h2>검증 자료를 현재 빌드에 연결</h2><p>${esc(p.name)} · ${esc(p.version||'버전 미입력')} · ${esc(p.build||'빌드 미입력')}</p></div>${button('evidence','AI · CI 결과 가져오기','upload','primary')}</div><div style="padding:0 22px 22px"><p>스토어 이미지 원본의 구조·해시 검사와 내용 분석을 구분합니다. 원본이나 픽셀 디코딩 증거가 없는 메타데이터만으로 이미지 검증을 완료 처리하지 않습니다.</p><p class="provenance">MCP 요청과 응답은 서버에 저장하지 않습니다. 웹 작업 공간과 자동 동기화되지 않으며, AI 모델 호출·스토어 제출·실기기 시험은 연결된 에이전트의 별도 작업입니다.</p><a href="./agent-manifest.json" target="_blank" rel="noopener">도구 스키마와 호출 범위 보기</a></div></section>`;
  }
  async function handleAction(action){
    if(action==='agent-copy-command'){
      try{await navigator.clipboard.writeText(command());toast('CLI 명령을 복사했습니다.');}catch{toast('복사 권한을 사용할 수 없습니다. 화면의 명령을 직접 복사하세요.',true);}return true;
    }
    if(action!=='agent-check-mcp')return false;
    if(checking)return true;checking=true;connection=null;render();
    try{
      const rpc=async(method,id)=>{
        const response=await fetch('/mcp',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({jsonrpc:'2.0',id,method,params:{}}),signal:AbortSignal.timeout(10000)});
        if(response.status===401||response.status===403)throw Object.assign(new Error('MCP 인증이 필요합니다. ChatGPT의 ReleaseGate 플러그인에서 연결 상태를 확인하세요.'),{authenticationRequired:true});
        if(response.status===404||response.status===405)throw Object.assign(new Error('STATIC_HOSTING'),{staticHosting:true});
        if(!response.ok)throw new Error(`MCP 연결 응답 ${response.status}`);
        const data=await response.json();if(data.error)throw new Error(data.error.message);return data.result;
      };
      const discovered=await rpc('server/discover',1),listed=await rpc('tools/list',2);
      if(!Array.isArray(listed.tools))throw new Error('도구 목록을 확인하지 못했습니다.');
      connection=`연결 확인 · 도구 ${listed.tools.length}개 · MCP ${discovered.supportedVersions?.[0]||'확인'}`;
      toast('MCP 도구 목록을 확인했습니다. 플러그인 연결 상태는 ChatGPT에서 확인하세요.');
    }catch(error){
      if(error?.staticHosting){
        try{
          const discovered=(await handleMcpMessage({jsonrpc:'2.0',id:1,method:'server/discover',params:{}}))?.result;
          const listed=(await handleMcpMessage({jsonrpc:'2.0',id:2,method:'tools/list',params:{}}))?.result;
          if(Array.isArray(listed?.tools)){
            connection=`정적 호스팅 · 인브라우저 MCP 스키마 ${listed.tools.length}개 확인 (${discovered?.supportedVersions?.[0]||'2026-07-28'}) — 로컬 CLI · stdio MCP 사용`;
            toast(`PlayHub Experiments 정적 호스팅 모드: 내장 MCP 도구 ${listed.tools.length}개 스키마를 확인했습니다.`);
          }else{
            connection='정적 호스팅 · 로컬 CLI / stdio MCP 사용';
          }
        }catch(localErr){
          connection='정적 호스팅 · 로컬 CLI / stdio MCP 사용';
          toast(localErr?.message||'로컬 MCP 스키마 확인 실패',true);
        }
      }else{
        connection=error.authenticationRequired?'ChatGPT 플러그인 인증 필요':'연결 확인 필요';
        toast(error.message,true);
      }
    }
    finally{checking=false;render();}
    return true;
  }
  return {page,handleAction};
}
