import { Hono } from 'hono';
import { z } from 'zod';
import { db } from '../lib/db';
import { migrateEvals } from '../lib/eval-db';

// Local review API only. Do not expose this unauthenticated route publicly.
export const workbenchRoutes = new Hono();
const versionSchema = z.enum(['v1','v2','v3']);
workbenchRoutes.get('/traces', async c => {
  const prompt = versionSchema.safeParse(c.req.query('prompt') ?? 'v2');
  const labeler = c.req.query('labeler') ?? 'me-v2';
  if (!prompt.success || !labeler.trim()) return c.json({error:'Invalid prompt or labeler'},400);
  await migrateEvals();
  const result = await db.execute({sql:`
    SELECT t.id, t.input_id, t.prompt_version, t.model, t.reply,
      t.latency_ms, t.input_tokens, t.output_tokens,
      i.message, i.language, i.sender_type, i.intent, i.tone,
      e.facts, e.instructions, e.config_key, e.context_json,
      (SELECT l.verdict FROM labels l WHERE l.trace_id=t.id AND l.labeler=? ORDER BY l.id DESC LIMIT 1) AS verdict,
      (SELECT l.note FROM labels l WHERE l.trace_id=t.id AND l.labeler=? ORDER BY l.id DESC LIMIT 1) AS review_note,
      (SELECT group_concat(ft.mode, '|') FROM failure_tags ft WHERE ft.trace_id=t.id) AS tag_list,
      (SELECT cl.verdict FROM criterion_labels cl WHERE cl.trace_id=t.id AND cl.criterion='unsupported-claim' AND cl.rubric_version='r1' AND cl.labeler='me-r1' LIMIT 1) AS criterion_verdict
    FROM traces t JOIN inputs i ON i.id=t.input_id
    LEFT JOIN trace_evidence e ON e.trace_id=t.id
    WHERE t.prompt_version=? ORDER BY t.created_at DESC,t.id
  `,args:[labeler,labeler,prompt.data]});
  return c.json({traces:result.rows.map(r=>{const {tag_list,...trace}=r;return {...trace,source:'Database',modes:typeof tag_list==='string'?tag_list.split('|'):[]};})});
});
const verdict = z.enum(['pass','fail']);
const revision = z.object({trace_id:z.string().min(1),labeler:z.string().min(1),prompt:versionSchema,verdict,note:z.string().trim(),expectedVerdict:verdict,expectedNote:z.string()}).refine(x=>x.verdict!=='fail'||x.note.length>0,{message:'Fail requires a rationale'});
workbenchRoutes.post('/revise', async c=>{
  const p=revision.safeParse(await c.req.json().catch(()=>null));
  if(!p.success)return c.json({error:'Invalid revision'},400);
  await migrateEvals();
  const x=p.data;
  // Only overall labels are editable; criterion labels and experiment files remain untouched.
  const existing=await db.execute({sql:`SELECT l.id FROM labels l JOIN traces t ON t.id=l.trace_id WHERE l.trace_id=? AND l.labeler=? AND t.prompt_version=?`,args:[x.trace_id,x.labeler,x.prompt]});
  if(existing.rows.length!==1)return c.json({error:'Expected exactly one saved overall label'},409);
  const id=existing.rows[0].id;
  await db.execute(`CREATE TABLE IF NOT EXISTS overall_label_revisions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, label_id INTEGER NOT NULL REFERENCES labels(id),
    previous_verdict TEXT NOT NULL, previous_note TEXT NOT NULL,
    new_verdict TEXT NOT NULL, new_note TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  const results=await db.batch([
    {sql:`INSERT INTO overall_label_revisions(label_id,previous_verdict,previous_note,new_verdict,new_note)
      SELECT id,verdict,COALESCE(note,''),?,? FROM labels WHERE id=? AND verdict=? AND COALESCE(note,'')=?`,args:[x.verdict,x.note,id,x.expectedVerdict,x.expectedNote]},
    {sql:`UPDATE labels SET verdict=?,note=? WHERE id=? AND verdict=? AND COALESCE(note,'')=?`,args:[x.verdict,x.note,id,x.expectedVerdict,x.expectedNote]},
  ],'write');
  if(results[1].rowsAffected!==1)return c.json({error:'Label changed since it was loaded. Reload database.'},409);
  return c.json({ok:true});
});
