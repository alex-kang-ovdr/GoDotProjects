/** ReleaseGate's stateless MCP boundary. No filesystem or account state is exposed here. */
import { AGENT_API_VERSION, TOOL_DEFINITIONS, callAgentTool } from './agent-api.mjs';

export const MCP_PROTOCOL_VERSION = '2026-07-28';
export const MCP_LEGACY_VERSION = '2025-11-25';
export const MCP_LIMITS = Object.freeze({ requestBytes:8*1024*1024, resultBytes:8*1024*1024, depth:48, nodes:120000 });
const SUPPORTED = Object.freeze([MCP_PROTOCOL_VERSION, MCP_LEGACY_VERSION]);
const META = 'io.modelcontextprotocol/';
const encoder = new TextEncoder();
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value) && [Object.prototype,null].includes(Object.getPrototypeOf(value));
const validId = id => (typeof id === 'string' && id.length>0 && id.length<=256) || Number.isSafeInteger(id);
const serverInfo = () => ({name:'releasegate',title:'ReleaseGate · AI 출시 검수',version:AGENT_API_VERSION});
const instructions = 'Use releasegate_capabilities first, create or supply an exact-build profile, run review, prepare AI evidence, then apply evidence and review again. AI, automated TC and reviewer results remain separate. Inputs are transient; this server does not submit to stores, execute apps, call models, or read your browser workspace. The stdio server exposes local artifact inspection only when started with an explicit --root.';

export function rpcError(id, code, message, data) {
  return {jsonrpc:'2.0',...(validId(id)?{id}:{}),error:{code,message,...(data===undefined?{}:{data})}};
}
function complete(id, result, legacy=false) {
  return {jsonrpc:'2.0',id,result:{...(!legacy?{resultType:'complete'}:{}),...result,_meta:{...result._meta,[META+'serverInfo']:serverInfo()}}};
}
function invalid(message){throw new Error(message);}
/** Bounds decoded JSON as well as serialized bytes; rejects unsafe object keys. */
export function validateMcpValue(value) {
  const stack=[[value,0]], seen=new Set();let nodes=0;
  while(stack.length){
    const [item,depth]=stack.pop();
    if(++nodes>MCP_LIMITS.nodes||depth>MCP_LIMITS.depth)invalid('Request exceeds JSON depth or node limits.');
    if(item===null||typeof item==='boolean'||typeof item==='string')continue;
    if(typeof item==='number'){if(!Number.isFinite(item))invalid('JSON numbers must be finite.');continue;}
    if(typeof item!=='object'||(!Array.isArray(item)&&!plain(item)))invalid('Expected a JSON value.');
    if(seen.has(item))invalid('Cyclic or repeated object references are not accepted.');seen.add(item);
    for(const [key,child] of Object.entries(item)){
      if(['__proto__','prototype','constructor'].includes(key))invalid('Unsafe JSON object key.');
      stack.push([child,depth+1]);
    }
  }
  const serialized=JSON.stringify(value);
  if(encoder.encode(serialized).byteLength>MCP_LIMITS.requestBytes)invalid('Request exceeds the 8 MiB transport limit.');
  return value;
}
function paramsKeys(params, allowed){
  for(const key of Object.keys(params))if(key!=='_meta'&&!allowed.includes(key))invalid(`Unexpected method parameter: ${key}.`);
}
function toolSet(context){
  const extra=context.transport==='stdio'&&Array.isArray(context.extraTools)?context.extraTools:[];
  const tools=[...TOOL_DEFINITIONS,...extra];
  const names=tools.map(t=>t.name);
  if(new Set(names).size!==names.length)invalid('Duplicate tool registration.');
  return tools;
}
function protocol(message, context){
  const meta=message.params?._meta;
  if(meta!==undefined&&!plain(meta))invalid('_meta must be an object.');
  const declared=meta?.[META+'protocolVersion'];
  const version=declared??context.protocolVersion??context.legacyProtocol;
  if(declared!==undefined&&typeof declared!=='string')invalid('Protocol version must be a string.');
  if(version!==undefined&&!SUPPORTED.includes(version))return {error:{code:-32022,message:'Unsupported protocol version',data:{supported:SUPPORTED,requested:version}}};
  const legacy=version===MCP_LEGACY_VERSION;
  const probe=['server/discover','tools/list','ping'].includes(message.method)&&version===undefined;
  if(!legacy&&!probe&&message.method!=='initialize'){
    if(declared!==MCP_PROTOCOL_VERSION||!plain(meta?.[META+'clientCapabilities']))invalid('Modern requests require _meta protocolVersion and clientCapabilities.');
    const info=meta?.[META+'clientInfo'];
    if(info!==undefined&&(!plain(info)||typeof info.name!=='string'||typeof info.version!=='string'))invalid('clientInfo must include name and version strings.');
  }
  return {legacy,version:version||MCP_PROTOCOL_VERSION,probe};
}

export async function handleMcpMessage(message, context={}) {
  let id;
  try{
    validateMcpValue(message);
    if(!plain(message)||message.jsonrpc!=='2.0'||typeof message.method!=='string'||message.method.length<1||message.method.length>128||Object.hasOwn(message,'result')||Object.hasOwn(message,'error'))return rpcError(undefined,-32600,'Invalid JSON-RPC request.');
    if(Object.hasOwn(message,'id')){
      if(!validId(message.id))return rpcError(undefined,-32600,'Request ID must be a nonempty string or safe integer.');
      id=message.id;
    }
    if(message.params!==undefined&&!plain(message.params))return rpcError(id,-32602,'params must be an object.');
    if(id===undefined){
      // Notifications never execute a tool and never receive a JSON-RPC response.
      if(message.method==='notifications/initialized'&&context.legacyProtocol)context.legacyInitialized=true;
      if(message.method==='notifications/cancelled'&&validId(message.params?.requestId))context.cancel?.(message.params.requestId);
      return null;
    }
    const params=message.params||{};
    if(message.method==='initialize'){
      paramsKeys(params,['protocolVersion','capabilities','clientInfo']);
      if(typeof params.protocolVersion!=='string'||!plain(params.capabilities)||!plain(params.clientInfo)||typeof params.clientInfo.name!=='string'||typeof params.clientInfo.version!=='string')return rpcError(id,-32602,'initialize requires protocolVersion, capabilities and clientInfo.');
      // Legacy negotiation returns the supported handshake-era version.
      if(context.transport==='stdio')context.legacyProtocol=MCP_LEGACY_VERSION;
      return complete(id,{protocolVersion:MCP_LEGACY_VERSION,capabilities:{tools:{}},serverInfo:serverInfo(),instructions},true);
    }
    const selected=protocol(message,context);
    if(selected.error)return rpcError(id,selected.error.code,selected.error.message,selected.error.data);
    const {legacy}=selected;
    if(message.method==='server/discover'){
      paramsKeys(params,[]);
      return complete(id,{supportedVersions:SUPPORTED,capabilities:{tools:{}},instructions,ttlMs:300000,cacheScope:'public'},false);
    }
    if(message.method==='ping'){paramsKeys(params,[]);return complete(id,{},legacy);}
    if(message.method==='tools/list'){
      paramsKeys(params,['cursor']);
      if(params.cursor!==undefined)return rpcError(id,-32602,'This bounded tool list has no pagination cursor.');
      return complete(id,{tools:toolSet(context)},legacy);
    }
    if(message.method!=='tools/call')return rpcError(id,-32601,'Method not found.');
    paramsKeys(params,['name','arguments']);
    if(typeof params.name!=='string'||params.name.length>128||!plain(params.arguments??{}))return rpcError(id,-32602,'tools/call requires a tool name and object arguments.');
    const tools=toolSet(context),definition=tools.find(t=>t.name===params.name);
    if(!definition)return rpcError(id,-32602,'Unknown tool. Call tools/list for available tools.');
    try{
      if(context.signal?.aborted)return null;
      const isExtra=context.transport==='stdio'&&context.extraTools?.some(t=>t.name===params.name);
      const data=await (isExtra?context.callExtraTool(params.name,params.arguments??{},context):callAgentTool(params.name,params.arguments??{},context));
      if(context.signal?.aborted)return null;
      const serialized=JSON.stringify(data);
      if(serialized===undefined||encoder.encode(serialized).byteLength>MCP_LIMITS.resultBytes)throw new Error('Tool output exceeds 8 MiB. Request summary format or a smaller page.');
      return complete(id,{content:[{type:'text',text:serialized}],structuredContent:data,isError:false},legacy);
    }catch(error){
      if(context.signal?.aborted)return null;
      const safe={code:typeof error.code==='string'?error.code:'TOOL_ERROR',message:String(error.message||'Tool failed.').slice(0,1600)};
      return complete(id,{content:[{type:'text',text:JSON.stringify(safe)}],structuredContent:{error:safe},isError:true},legacy);
    }
  }catch(error){return rpcError(id,-32602,String(error.message||'Invalid request.').slice(0,1600));}
}

function jsonResponse(body,status=200,extra={}){
  return new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...extra}});
}
function headerName(value){
  if(value===null)return null;
  if(value.startsWith('=?base64?')&&value.endsWith('?=')){
    const b64=value.slice(9,-2);
    if(b64.length>2048||!/^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(b64))invalid('Invalid Base64 header.');
    const raw=atob(b64);return new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(raw,c=>c.charCodeAt(0)));
  }
  if(!/^[\x20-\x7e]*$/.test(value))invalid('Invalid header characters.');
  return value;
}
async function boundedBody(request){
  const length=request.headers.get('content-length');
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MCP_LIMITS.requestBytes))throw Object.assign(new Error('Request exceeds the 8 MiB transport limit.'),{status:413});
  if(!request.body)return '';
  const reader=request.body.getReader(),chunks=[];let bytes=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>MCP_LIMITS.requestBytes){await reader.cancel();throw Object.assign(new Error('Request exceeds the 8 MiB transport limit.'),{status:413});}chunks.push(value);}}
  finally{reader.releaseLock();}
  const all=new Uint8Array(bytes);let at=0;for(const chunk of chunks){all.set(chunk,at);at+=chunk.byteLength;}
  return new TextDecoder('utf-8',{fatal:true}).decode(all);
}
/** Sites authenticates access before invoking this handler; no user data is retained. */
export async function handleMcpHttp(request, context={}) {
  const origin=request.headers.get('origin');
  if(origin!==null){
    const allowed=[new URL(request.url).origin,...(context.allowedOrigins||[])];
    let valid=false;try{valid=new URL(origin).origin===origin&&allowed.includes(origin);}catch{}
    if(!valid)return jsonResponse(rpcError(undefined,-32600,'Origin is not allowed.'),403);
  }
  if(request.method!=='POST')return jsonResponse(rpcError(undefined,-32600,'Use POST for this MCP endpoint.'),405,{Allow:'POST'});
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return jsonResponse(rpcError(undefined,-32600,'Content-Type must be application/json.'),415);
  if(!['','identity'].includes(request.headers.get('content-encoding')||''))return jsonResponse(rpcError(undefined,-32600,'Compressed requests are not supported.'),415);
  let message;
  try{message=JSON.parse(await boundedBody(request));}
  catch(error){return jsonResponse(rpcError(undefined,-32700,error.status===413?error.message:'Invalid JSON request.'),error.status||400);}
  const id=message?.id;
  const versionHeader=request.headers.get('MCP-Protocol-Version');
  const declared=message?.params?._meta?.[META+'protocolVersion'];
  const modern=versionHeader===MCP_PROTOCOL_VERSION||declared===MCP_PROTOCOL_VERSION;
  const probe=['server/discover','tools/list','ping'].includes(message?.method)&&versionHeader===null&&declared===undefined;
  try{
    if(versionHeader!==null&&!SUPPORTED.includes(versionHeader))return jsonResponse(rpcError(id,-32022,'Unsupported protocol version',{supported:SUPPORTED,requested:versionHeader}),400);
    if(versionHeader!==null&&declared!==undefined&&versionHeader!==declared)invalid('MCP-Protocol-Version does not match the body.');
    const methodHeader=request.headers.get('Mcp-Method'),nameHeader=headerName(request.headers.get('Mcp-Name'));
    if((modern&&methodHeader===null)||(methodHeader!==null&&methodHeader!==message?.method))invalid('Mcp-Method is missing or does not match the body.');
    if((modern&&message?.method==='tools/call'&&nameHeader===null)||(nameHeader!==null&&nameHeader!==message?.params?.name))invalid('Mcp-Name is missing or does not match the body.');
    if(modern&&versionHeader===null)invalid('MCP-Protocol-Version header is required.');
  }catch(error){return jsonResponse(rpcError(id,-32020,String(error.message).slice(0,500)),400);}
  if(!probe&&message?.method!=='initialize'&&message?.method!=='notifications/initialized'&&versionHeader===null&&declared===undefined)return jsonResponse(rpcError(id,-32602,'Protocol metadata is required. Use server/discover to select a version.'),400);
  const accept=request.headers.get('accept')||'';
  if(modern&&(!accept.includes('application/json')||!accept.includes('text/event-stream')))return jsonResponse(rpcError(id,-32600,'Accept must include application/json and text/event-stream.'),406);
  const result=await handleMcpMessage(message,{...context,transport:'http',protocolVersion:versionHeader||undefined,signal:request.signal,extraTools:undefined,callExtraTool:undefined});
  if(result===null)return new Response(null,{status:202,headers:{'Cache-Control':'no-store'}});
  const status=result.error?(result.error.code===-32601?404:400):200;
  return jsonResponse(result,status);
}
