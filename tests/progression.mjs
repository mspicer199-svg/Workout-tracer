// Run from the repository root with node --test tests/progression.mjs.
// Use synthetic sessions only. No Supabase client, browser storage or network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const page=readFileSync(new URL('../index.html', import.meta.url),'utf8');
function section(start,stop) {
  const a=page.indexOf(start), b=page.indexOf(stop,a+start.length);
  assert.ok(a>=0 && b>a,'Missing inline section '+start);
  return page.slice(a,b);
}
const rules=[
  section('function mgUnit(', 'function render(){'),
  section('function mgTrend(', 'function buildCoachRecommendations('),
  section('const fmt=v=>Number(v).toLocaleString(undefined,{maximumFractionDigits:2});\nfunction pastExercise(', 'const previousRender=render;'),
  '({mgComparable,mgSummary,mgTrend,buildSuggestion,mgStack})'
].join('\n');

const day='Workout A', other='Workout B';
const target='Test curl';
const sets=(...reps)=>reps.map(r=>[2,r,'']);
function engine(rows,name=target,count=3,range='8–12'){
  const records=rows.map((data,i)=>({
    workout:day,date:'2030-01-0'+(i+1),status:'completed',
    exercises:[{name,sets:data.sets,...data.exercise}],...data.session
  }));
  const before=JSON.stringify(records);
  const plan={[day]:[[name,count,range]],[other]:[[name,2,range]]};
  const app=runInNewContext(rules,{records,plan,window:{},escapeHtml:String,isDeletedTest:()=>false});
  const suggestion=app.buildSuggestion(name,day,'2030-02-01',count,range);
  assert.equal(JSON.stringify(records),before);
  return {...app,suggestion};
}

test('day and prescription both match before recommending a load',()=>{
  const {suggestion}=engine([
    {sets:sets(10,9,7)},
    {sets:sets(12,12),session:{workout:other}},
    {sets:sets(12,12)},
    {sets:sets(12,12,12),exercise:{target:{count:3,range:'6–8',unit:'reps'}}},
    {sets:sets(12,12,12),exercise:{review:'interrupted'}}
  ]);
  assert.match(suggestion,/Repeat 2 kg/);
  assert.doesNotMatch(suggestion,/Next · Add weight/);
});
test('a different number of top sets does not count as two comparable misses',()=>{
  const {suggestion}=engine([{sets:sets(6)},{sets:sets(9,7)}],'Example (top set)',2);
  assert.match(suggestion,/Repeat/);
  assert.doesNotMatch(suggestion,/Drop 5/);
});
test('a large rep drop requests review and leaves the entered sets alone',()=>{
  assert.match(engine([{sets:sets(11,10,3)}]).suggestion,/Check the drop/);
});
test('a plateau cannot include a recent record',()=>{
  const {mgTrend}=engine([]);
  const trend=(...chronological)=>mgTrend(chronological.reverse().map(n=>({exercise:{sets:sets(n)}})));
  assert.match(trend(8,9,10,10),/New rep total/);
  assert.match(trend(10,10,10,10),/Matched/);
  assert.match(trend(10,9,8,8),/Below/);
});
test('the stack stays in the higher range once earned',()=>{
  const rows=[{sets:[[80,20],[80,20]]},{sets:[[80,23],[80,18]]}];
  const {suggestion}=engine(rows,'Hip Adductor Machine',2,'12–20');
  assert.match(suggestion,/20–30/);
  assert.doesNotMatch(suggestion,/Stop each set at 20/);
});
test('distance and bodyweight reps are distinct from external load volume',()=>{
  const name='Carry (metres)';
  const {mgSummary,suggestion}=engine([{sets:sets(1,2)}],name,2,'30–40');
  assert.match(suggestion,/unit unconfirmed/);
  assert.doesNotMatch(suggestion,/Drop 5/);
  const summary=mgSummary([{name,target:{unit:'m'},sets:sets(30,30)},{name:'Leg raise',sets:[[0,9]]}]);
  assert.match(summary,/60 m carried/);
  assert.match(summary,/9 bodyweight reps/);
  assert.doesNotMatch(summary,/kg·reps/);
});
test('a new install has no built-in training history',()=>{
  assert.match(page,/const baseline=\[\];/);
  assert.doesNotMatch(page,/max_gains_plan_reset_v73/);
});
