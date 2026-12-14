#!/usr/bin/env node
/** Local stdio MCP. It never exposes an HTTP listener or executes submitted code. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { handleMcpMessage, MCP_LIMITS, rpcError } from './mcp-protocol.mjs';
import { analyzeLocalArtifact } from './agent-local.mjs';

export const LOCAL_ARTIFACT_TOOL = Object.freeze({
  name:'releasegate_analyze_artifact',title:'Inspect a local release artifact',
  description:'Read an APK, JavaScript bundle or Forge artifact inside the explicitly configured --root. Performs bounded static analysis only, never app/device execution. Use format full to obtain analysis for releasegate_review. No uploads or file writes.',
  inputSchema:{type:'object',properties:{path:{type:'string',minLength:1,maxLength:4096},kind:{type:'string',enum:['auto','apk','javascript','forge'],default:'auto'},format:{type:'string',enum:['summary','full'],default:'summary'}},required:['path'],additionalProperties:false},
  annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}
});

async function localCall(root,name,args){
  if(name!=='releasegate_analyze_artifact')throw new Error('Unknown local tool.');
  if(!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).some(k=>!['path','kind','format'].includes(k)))throw new Error('Expected path, optional kind and format.');
  if(typeof args.path!=='string'||!args.path||args.path.length>4096||args.path.includes('\0'))throw new Error('A local artifact path is required.');
  if(args.kind!==undefined&&!['auto','apk','javascript','forge'].includes(args.kind))throw new Error('Unsupported artifact kind.');
  if(args.format!==undefined&&!['summary','full'].includes(args.format))throw new Error('format must be summary or full.');
  const analysis=await analyzeLocalArtifact(args.path,args.kind||'auto',{root});
  const result={kind:analysis.kind,file:analysis.file,summary:analysis.summary,execution:analysis.execution,limitations:analysis.limitations};
  if(args.format==='full')result.analysis=analysis;
  else{
    result.findings=analysis.findings.filter(f=>f.status!=='pass').slice(0,20);
    result.omittedFindings=Math.max(0,analysis.findings.filter(f=>f.status!=='pass').length-result.findings.length);
    result.next='Use format:"full" to obtain analysis for releasegate_review. Static inspection does not prove runtime behavior.';
  }
  return result;
}

export async function runStdio({input=process.stdin,output=process.stdout,error=process.stderr,root}={}){
  let canonicalRoot;
  if(root){canonicalRoot=await fs.realpath(path.resolve(root));if(!(await fs.stat(canonicalRoot)).isDirectory())throw new Error('--root must name an existing directory.');}
  const active=new Map();let held=0,buffer=Buffer.alloc(0),ending=false,failed=false;
  let artifactBusy=false;
  const context={transport:'stdio',...(canonicalRoot?{extraTools:[LOCAL_ARTIFACT_TOOL],callExtraTool:async(name,args)=>{
    if(artifactBusy)throw new Error('A local artifact inspection is already running. Retry after its response.');
    artifactBusy=true;try{return await localCall(canonicalRoot,name,args);}finally{artifactBusy=false;}
  }}:{})};
  function write(message){if(message!==null&&!output.destroyed)output.write(JSON.stringify(message)+'\n');}
  function abortAll(){for(const job of active.values())job.controller.abort();}
  context.cancel=id=>active.get(id)?.controller.abort();
  output.on('error',()=>{failed=true;abortAll();input.destroy();});
  let resolveFinished;
  const finished=new Promise(resolve=>{resolveFinished=resolve;});
  function finish(){if(ending&&active.size===0)resolveFinished();}
  function processLine(line){
    if(!line.length)return;
    if(line.length>MCP_LIMITS.requestBytes){write(rpcError(undefined,-32600,'Message exceeds the 8 MiB transport limit.'));failed=true;ending=true;abortAll();input.destroy();finish();return;}
    let message;try{message=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(line));}
    catch{write(rpcError(undefined,-32700,'Invalid JSON message.'));return;}
    if(message?.jsonrpc==='2.0'&&message?.method==='notifications/cancelled'&&!Object.hasOwn(message,'id')){context.cancel(message.params?.requestId);return;}
    const id=message?.id;
    const key=(typeof id==='string'||Number.isSafeInteger(id))?id:Symbol();
    if(active.has(key)){write(rpcError(id,-32600,'Duplicate in-flight request ID.'));return;}
    if(active.size>=32||held+line.length>2*MCP_LIMITS.requestBytes){write(rpcError(id,-32600,'Too many pending requests. Wait for outstanding responses.'));return;}
    const controller=new AbortController();held+=line.length;active.set(key,{controller});
    // Legacy negotiation is process-scoped; modern requests remain fully self-contained.
    const requestContext=Object.create(context);requestContext.signal=controller.signal;
    Promise.resolve(handleMcpMessage(message,requestContext)).then(response=>{
      if(message?.method==='initialize'&&response?.result?.protocolVersion)context.legacyProtocol=response.result.protocolVersion;
      if(!controller.signal.aborted&&!failed)write(response);
    }).catch(()=>{if(!controller.signal.aborted&&!failed)write(rpcError(id,-32603,'Internal protocol error.'));})
      .finally(()=>{active.delete(key);held-=line.length;finish();});
  }
  input.on('data',chunk=>{
    if(failed)return;
    buffer=Buffer.concat([buffer,Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk)]);
    let end;
    while((end=buffer.indexOf(10))!==-1){let line=buffer.subarray(0,end);if(line.at(-1)===13)line=line.subarray(0,-1);buffer=buffer.subarray(end+1);processLine(line);if(failed)return;}
    if(buffer.length>MCP_LIMITS.requestBytes){write(rpcError(undefined,-32600,'Message exceeds the 8 MiB transport limit.'));failed=true;ending=true;abortAll();input.destroy();finish();}
  });
  input.on('end',()=>{if(buffer.length)processLine(buffer);buffer=Buffer.alloc(0);ending=true;finish();});
  input.on('error',()=>{failed=true;ending=true;abortAll();finish();});
  input.on('close',()=>{if(!ending){ending=true;abortAll();finish();}});
  await finished;
  if(failed)throw new Error('MCP input/output transport closed after an error.');
}

async function main(){
  let root;
  const args=process.argv.slice(2);
  for(let i=0;i<args.length;i++){
    if(args[i]==='--help'||args[i]==='-h'){
      process.stdout.write('ReleaseGate MCP stdio\n\nnode mcp-server.mjs [--root /absolute/release-workspace]\n\nPure profile, TC and evidence tools are always available. An explicit --root adds bounded read-only local artifact inspection; paths outside that directory are rejected. No HTTP listener, model calls, store submission or device execution. Normal server stdout contains JSON-RPC only.\n');return;
    }
    if(args[i]!=='--root'||root||!args[i+1]||args[i+1].startsWith('--'))throw new Error('Usage: node mcp-server.mjs [--root /absolute/release-workspace]');
    root=args[++i];
  }
  await runStdio({root});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  main().catch(error=>{process.stderr.write('ReleaseGate MCP: '+String(error.message).slice(0,1600)+'\n');process.exitCode=2;});
}
