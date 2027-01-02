// Read the public Japanese master DB; do not execute downloaded site code.
import fs from 'node:fs/promises';
import { writeAtomic } from "./io.mjs";
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { masterRewardRows } from './masterRewards.mjs';

const path=process.argv[2]??'.audit/rewards/master.mdb';
const bytes=await fs.readFile(path);
const db=new DatabaseSync(path,{readOnly:true});
const reference='https://github.com/SimpleSandman/UmaMusumeMetaMasterMDB/blob/master/master/master.mdb';
const {rows,evidence}=masterRewardRows(db,{dateKeys:['startJp','endJp'],reference,excluded:/シンデレラグレイ|Cinderella Gray/i});

const report={checkedAt:new Date().toISOString().slice(0,10),masterSha256:createHash('sha256').update(bytes).digest('hex'),masterDataThrough:'2025-10-10',reference,scope:'time-limited-event-rewards-only',rows:rows.sort((a,b)=>a.startJp-b.startJp||a.id.localeCompare(b.id)),evidence};
await writeAtomic('lib/data/eventMaster.json',JSON.stringify({...report,rows:undefined},null,2).replace(/\n\}$/,`,\n  "rows": [\n${report.rows.map(r=>'    '+JSON.stringify(r)).join(',\n')}\n  ]\n}`)+'\n');
db.close();
console.log(JSON.stringify({records:rows.length,sourceTables:evidence.length,categories:Object.fromEntries([...new Set(rows.map(r=>r.source))].map(k=>[k,rows.filter(r=>r.source===k).length]))},null,2));
