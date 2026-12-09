export type Mode = 'review' | 'tag' | 'criterion';
export type Version = 'v1' | 'v2' | 'v3';
export type Verdict = 'pass' | 'fail';
export type Trace = { id: string; input_id?: string; message: string; reply: string; model?: string; prompt_version?: string; language?: string; sender_type?: string; intent?: string; tone?: string; latency_ms?: number|null; input_tokens?: number|null; output_tokens?: number|null; facts?: string|null; instructions?: string|null; review_note?: string|null; verdict?: Verdict|null; modes?: string[]; criterion_verdict?: Verdict|null; judge?: Verdict; reasoning?: string; source?: string; outcome?: string; alternative?: string; calls?: unknown[]; config_key?: string|null; context_json?: string|null };
export type Queue = {trace: Trace|null; progress: {total:number; done:number; passed?:number;failed?:number;remaining?:number};rubric?:string;criterion?:string;rubricVersion?:string;labeler?:string};
export type Draft = {note:string;tags:string[];selected?:Verdict};
export const TAGS = [
 ['unnecessary-engagement','Unnecessary engagement','Irrelevant offers or continued engagement'],
 ['unsupported-claim','Unsupported claim','Unsupported facts, policies or commitments'],
 ['context-mismatch','Context mismatch','Misreads identity, intent or relationship'],
 ['not-ready-to-send','Not ready to send','Meta-commentary or role confusion'],
 ['too-long','Too long','Over 80 words without a valid exception'],
 ['wrong-language','Wrong language','Violates language requirements'],
] as const;
export const templates = ['Invented availability or commitment','Negative claim without evidence','Unsupported agreement or policy','Overgeneralized professional restriction','Misread sender or intent','Unnecessary continued engagement'];
export const blank = ():Draft => ({note:'',tags:[]});
export const labelerFor = (v:Version) => v === 'v1' ? 'me' : `me-${v}`;
export async function request<T>(url:string, options?:RequestInit):Promise<T> {const r=await fetch(url,options);const data=await r.json().catch(()=>null);if(!r.ok||data===null)throw Error(data?.error||`API request failed (${r.status}). Check the server and proxy.`);return data as T;}
export const post = (url:string, data:unknown) => request<{ok:boolean}>(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
export function readLocal<T>(key:string, fallback:T):T {try{return JSON.parse(localStorage.getItem(key)||'null')??fallback;}catch{return fallback;}}
export function writeLocal(key:string,value:unknown):boolean {try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}}
export function download(name:string,data:unknown){const blob=new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export function quoteNote(note:string,quote:string){return [note.trim(),`Evidence: “${quote.trim()}”`].filter(Boolean).join('\n');}
export function parseImport(data:unknown):Trace[]{
 const d=data as any;
 const out:Trace[]=[];
 const add=(r:any,extra:Partial<Trace>={})=>{if(!r||typeof r.message!=='string'||typeof r.reply!=='string')return;const inputId=extra.input_id??r.input_id??r.inputId;const dims=typeof inputId==='string'?inputId.split('|'):[];const meta=dims.length===4?{language:dims[0],sender_type:dims[1],intent:dims[2],tone:dims[3]}:{};out.push({...meta,...r,...extra,input_id:inputId,id:String(extra.id??r.id??`import-${out.length+1}`),message:r.message,reply:r.reply});};
 if(Array.isArray(d)) d.forEach(r=>add(r,{source:'Imported trace'}));
 else if(Array.isArray(d?.pairs)) for(const p of d.pairs){for(const [variant,other] of [['baseline','treatment'],['treatment','baseline']]){const r=p[variant];add(r,{id:String(r?.id??`${p.inputId}:${variant}`),input_id:p.inputId,prompt_version:variant==='baseline'?'v2':'v3',source:'E01 comparison',judge:r?.prediction?.judge,reasoning:r?.prediction?.reasoning,outcome:p.outcome,alternative:p[other]?.reply});}}
 else if(Array.isArray(d?.rows)&&d.rows.some((r:any)=>Array.isArray(r.result?.attempts))) for(const r of d.rows){const attempts=r.result?.attempts??[];for(const a of attempts){const call=r.result.calls?.find((c:any)=>c.kind===a.stage);const parts=String(r.id).split('|');add({id:`${r.id}:${a.stage}`,message:r.message,reply:a.reply},{input_id:r.id,source:'E02 cascade',prompt_version:'v2',language:parts[0],sender_type:parts[1],intent:parts[2],tone:parts[3],model:call?.model,judge:a.verdict,reasoning:a.reasoning,outcome:r.result.escalated?'escalated':'not escalated',alternative:attempts.find((x:any)=>x.stage!==a.stage)?.reply,latency_ms:call?.latencyMs,input_tokens:call?.usage?.inputTokens,output_tokens:call?.usage?.outputTokens,calls:r.result.calls});}}
 else if(Array.isArray(d?.rows))d.rows.forEach((r:any)=>add(r,{source:'Imported report'}));
 if(!out.length)throw Error('No readable traces. Import target.json, target-v3.json, E01-comparison.json, or a cascade report.');
 return Array.from(new Map(out.map(t=>[t.id,t])).values());
}
