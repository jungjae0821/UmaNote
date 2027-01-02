// 한국판 클라이언트의 master.mdb에서 한국 날짜 그대로의 보상·셀렉트 픽업 일정을 뽑아 lib/data/krMaster.json에 쓴다.
// DB 파일은 이 PC에만 있으므로 값만 뽑아 커밋한다. DB 자체는 저장소에 올리지 않는다.
// 사용: node scripts/extract-kr-master.mjs "C:\kakaogames\umamusume\client\Assets\master\master.mdb"
import fs from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { writeAtomic } from './io.mjs';
import { dbDay, masterRewardRows } from './masterRewards.mjs';
import { addRewards, hasRewards } from '../lib/rewards.ts';

const path=process.argv[2]??'C:/kakaogames/umamusume/client/Assets/master/master.mdb';
const bytes=await fs.readFile(path);
const db=new DatabaseSync(path,{readOnly:true});
const reference='한국판 클라이언트 master.mdb';
/** 2040년 이후 날짜는 "아직 정하지 않음"(2050·2099년) 자리표시다 */
const FAR=dbDay('2040-01-01');
const dated=v=>{const d=dbDay(v);return Number.isInteger(d)&&d<FAR;};

// 기간 한정 미션만 넣는다. 데일리(5·7·9·11·14·16)와 상시 미션은 사료계산기가 따로 센다
const LIMITED_MISSION_TYPES=new Set([4,8,10,12,15,17]);
const {rows,evidence,push,mark,reader:{all,text,slots}}=masterRewardRows(db,{
 dateKeys:['startKr','endKr'],reference,
 missionFilter:m=>LIMITED_MISSION_TYPES.has(m.mission_type)&&dated(m.start_date)&&dated(m.end_date),
});

// 스토리 이벤트: 포인트 보상 + 이벤트 미션 + 빙고(룰렛) 시트 + 스토리 추가 보상. 교환소는 event-shop 행으로 따로 센다
const pointRewards=all('story_event_point_reward'),storyMissions=all('story_event_mission'),bingoLines=all('story_event_bingo_reward');
const roulette=all('story_event_roulette_bingo'),storyData=all('story_event_story_data');
for(const e of all('story_event_data')){
 const id=e.story_event_id;
 // 반복(can_loop) 시트는 한 바퀴만 센다. 같은 시트 번호의 여러 칸은 reward_set_id가 같다
 const sheets=new Map();
 for(const r of roulette.filter(r=>r.story_event_id===id))if(!sheets.has(r.sheet_num))sheets.set(r.sheet_num,r.reward_set_id);
 const reward=addRewards([
  ...pointRewards.filter(r=>r.story_event_id===id).map(r=>slots(r)),
  ...storyMissions.filter(r=>r.story_event_id===id).map(r=>slots(r)),
  ...[...sheets.values()].flatMap(set=>bingoLines.filter(l=>l.reward_set_id===set).map(l=>slots(l))),
  ...storyData.filter(r=>r.story_event_id===id).map(r=>slots(r,'add_reward')),
 ]);
 push(`story-${id}`,'story',`스토리 이벤트 「${text.get(`189:${id}`)??id}」`,e.start_date,e.end_date,reward,['story_event_data','story_event_point_reward','story_event_mission','story_event_roulette_bingo','story_event_bingo_reward','story_event_story_data'],{condition:'이벤트 포인트·미션·빙고 보상 전부 획득'});
}
mark('story_event_point_reward','story-event-totals',pointRewards.length,'교환소는 event-shop 행으로 분리');

// 마스터즈 챌린지: 모든 레이스·난이도 첫 클리어
const ultimate=all('ultimate_race_contents');
for(const e of all('ultimate_race_data')){
 const reward=addRewards(ultimate.filter(r=>r.event_id===e.id).map(r=>slots(r,'first_clear_item')));
 push(`masters-${e.id}`,'masters',`마스터즈 챌린지 #${e.id%1000}`,e.start_date,e.end_date,reward,['ultimate_race_data','ultimate_race_contents'],{condition:'모든 레이스·난이도 첫 클리어'});
}
mark('ultimate_race_contents','each-race-first-clear-once',ultimate.length);

// 로그인 보너스: 일반(1)·컴백(5)은 빼고, 날짜별로 한 행씩
const details=all('login_bonus_detail');
for(const l of all('login_bonus_data').filter(l=>[2,3,4].includes(l.type)&&dated(l.start_date)&&dated(l.end_date))){
 const title=text.get(`70:${l.id}`)??`로그인 보너스 #${l.id}`;
 for(const d of details.filter(d=>d.login_bonus_id===l.id)){
  const at=dbDay(l.start_date)+d.count-1;
  const reward=slots(d);
  if(at>dbDay(l.end_date))continue;
  const r={id:`login-${l.id}-${d.count}`,source:'login',name:`${title} (${d.count}일차)`,startKr:at,endKr:at,...reward,reference,evidence:['login_bonus_data','login_bonus_detail'],condition:'기간 중 매일 로그인',loginDay:d.count};
  if(hasRewards(reward))rows.push(r);
 }
}
mark('login_bonus_detail','limited-login-bonus-days',details.length,'일반·컴백 로그인 보너스 제외');

// 셀렉트 픽업 뽑기 (유저가 픽업 카드를 직접 고른다). gametora 한국 가챠 목록에는 없어서 여기서 일정을 넣는다
const selectPickups=all('gacha_data').filter(g=>g.type===12&&g.start_date<1900000000).map(g=>({
 id:g.id,
 lane:g.card_type===1?'train':'support',
 name:(text.get(`26:${g.id}`)??'셀렉트 픽업 뽑기').replace(/\s+/g,' ').trim(),
 startTs:g.start_date,endTs:g.end_date+1,
})).sort((a,b)=>a.startTs-b.startTs||a.id-b.id);

// DB에 한국 일정이 들어 있는 마지막 날: 가장 늦게 시작하는 가챠·카드
const lastStart=Math.max(...['gacha_data','card_data','support_card_data'].flatMap(t=>all(t).map(r=>r.start_date).filter(s=>typeof s==='number'&&s<1900000000)));
const coversUntilKr=dbDay(lastStart);

// 출처·근거 테이블은 파일 머리(reference·evidence)에 한 번만 적는다
const keep=rows.filter(r=>r.startKr<=coversUntilKr).map(({reference:_r,evidence:_e,...r})=>r).sort((a,b)=>a.startKr-b.startKr||a.id.localeCompare(b.id));
const report={checkedAt:new Date().toISOString().slice(0,10),masterSha256:createHash('sha256').update(bytes).digest('hex'),coversUntilKr,reference,scope:'time-limited-event-rewards-only',evidence,selectPickups,rows:keep};
const lines=arr=>arr.map(r=>'    '+JSON.stringify(r)).join(',\n');
await writeAtomic('lib/data/krMaster.json',JSON.stringify({...report,selectPickups:undefined,rows:undefined},null,2).replace(/\n\}$/,`,\n  "selectPickups": [\n${lines(selectPickups)}\n  ],\n  "rows": [\n${lines(keep)}\n  ]\n}`)+'\n');
db.close();
const day=n=>new Date(n*86400000).toISOString().slice(0,10);
console.log(JSON.stringify({coversUntilKr:day(coversUntilKr),rows:keep.length,selectPickups:selectPickups.length,categories:Object.fromEntries([...new Set(keep.map(r=>r.source))].map(k=>[k,keep.filter(r=>r.source===k).length]))},null,2));
