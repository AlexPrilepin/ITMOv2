const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const read = file => JSON.parse(readFileSync(join(__dirname, file), 'utf8'));
const workflows = ['72-precheck-inline','72-classifier','72-issues','72-weekly'].map(k => read(k+'.json'));
const [inline, classifier, issues, weekly] = workflows;
const nodes = w => Object.fromEntries(w.nodes.map(n => [n.name,n.parameters]));
const params = nodes(weekly);
const runs = read('runs.json');
const items = a => ({first:()=>({json:a[0]}), all:()=>a.map(json=>({json}))});
function run(w,name,src=[],refs={},now) {
  const fn = Function('$','$json','$input','$now',nodes(w)[name].jsCode);
  return fn(n=>items([refs[n]]),src[0],items(src),now).map(r=>r.json);
}
test('Сценарии отключены при импорте. Все связи разрешаются',()=>{
  for (const w of workflows) {
    assert.equal(w.active,false);
    const names=new Set(w.nodes.map(n=>n.name));
    assert.equal(names.size,w.nodes.length);
    for(const [from,outputs] of Object.entries(w.connections)){
      assert(names.has(from));
      for(const channels of Object.values(outputs))
        for(const dest of channels.flat()) assert(names.has(dest.node));
    }
    for(const n of w.nodes) {
      if(n.parameters.jsCode) Function(n.parameters.jsCode);
      assert(!n.credentials);
    }
  }
  assert.equal(params.Monday.rule.interval[0].expression,'0 9 * * MON');
  assert.equal(weekly.settings.timezone,'Europe/Moscow');
  assert.equal(weekly.connections.Monday.main[0].length,1);
  assert.equal(weekly.connections.Monday.main[0][0].node,'Week');
  assert(!weekly.connections['Preview groups']);
});
test('Маршрутизация реальных ответов №10–13 совпадает до и после выноса',()=>{
  assert.equal(runs.issues.length,4);
  for (const row of runs.issues) {
    const input={type:row.type,confidence:row.confidence};
    const normalized=run(classifier,'Normalize',[{output:input}]);
    for (const w of [inline,issues]) {
      const [v]=run(w,'Route',normalized,{Issue:{number:row.issue,newcomer:false}});
      assert.equal(v.labels[0],row.label);
      assert.equal(Boolean(v.comment),row.reply);
    }
  }
});
test('Порог 0,8 и неизвестный тип',()=>{
  for (const [type,confidence,label] of [['bug',0.8,'bug'],['bug',0.799,'needs-triage'],['unknown',1,'needs-triage']]) {
    const [v]=run(issues,'Route',[{type,confidence}],{Issue:{newcomer:false}});
    assert.equal(v.labels[0],label);
    if (label==='needs-triage') assert.equal(v.comment,null);
  }
  assert.throws(()=>run(classifier,'Normalize',[{output:{type:'bug',confidence:3}}]));
});
test('При повторной доставке Issue не попадает к модели',()=>{
  assert.equal(run(issues,'New issue',[{issue_id:'789'}],{Issue:{issue_id:'789'}}).length,0);
});
function monday(day) {
  return {startOf:()=>monday(day),plus:({weeks})=>monday(day+weeks*7),
    minus:({weeks,days,seconds})=>monday(day-(weeks*7||days||seconds/86400)),
    toISODate:()=>new Date(Date.UTC(2026,11,day)).toISOString().slice(0,10),
    toUTC:()=>({toFormat:()=>new Date(Math.round(Date.UTC(2026,11,1)+(day-1)*86400000-10800000)).toISOString().replace('.000','')})};
}
test('Отчёт и предварительный просмотр выбирают разные недели, UTC+3',()=>{
  for (const [name,week,end,current] of [['Week','2026-12-14','2026-12-20',false],['This week','2026-12-21','2026-12-27',true]]){
    const [r]=run(weekly,name,[],{},monday(21));
    assert.deepEqual([r.week,r.last,r.current,r.queries.length],[week,end,current,4]);
    const range=current?'2026-12-20T21:00:00Z..2026-12-27T20:59:59Z':'2026-12-13T21:00:00Z..2026-12-20T20:59:59Z';
    assert(r.queries.every(url=>decodeURIComponent(url).endsWith(range)));
  }
});
test('Группировка на примере четырёх обращений №6–9 из GitHub',()=>{
  const rows=['bug','task','feature','needs-triage'].map((name,i)=>({number:i+6,user:{login:'AlexPrilepin'},labels:[{name}]}));
  const empty={total_count:0,items:[]};
  for (const [node,labels] of [['Stats',['Week','Opened issues','Closed issues','Opened PRs','Merged PRs']],
                              ['Preview groups',['This week','New issues now','Closed issues now','New PRs now','Merged PRs now']]]){
    const refs=Object.fromEntries(labels.map(name=>[name,empty]));
    refs[labels[1]]={items:rows,total_count:4};
    const [v]=run(weekly,node,[],refs);
    assert.deepEqual(v.totals,[4,0,0,0]);
    assert.deepEqual(v.authors.AlexPrilepin,v.totals);
    for(const r of rows)assert.deepEqual(v.types[r.labels[0].name],[1,0,0,0]);
    refs[labels[1]].total_count=5;
    assert.throws(()=>run(weekly,node,[],refs));
  }
});
test('Разница и письмо воспроизводят значения запуска №56',()=>{
  const Stats=read('proof/weekly/stats-2026-12-14.json')[0];
  const baseline={week:Stats.prev,snapshot:JSON.stringify({week:Stats.prev,totals:[2,1,1,0],test:true})};
  const [Delta]=run(weekly,'Delta',[baseline],{Stats});
  assert.deepEqual(Delta,runs.weekly.Delta);
  assert.equal(run(weekly,'Delta',[],{Stats})[0].diff,null);
  assert.throws(()=>run(weekly,'Delta',[baseline,baseline],{Stats}));
  const [Facts]=run(weekly,'Facts',[],{Delta});
  const [v]=run(weekly,'HTML',[{text:'A1 B2'}],{Delta,Facts});
  assert.equal(v.note,runs.weekly.note);
  assert.equal(v.source,'model');
  assert(v.html.includes('AI-комментарий недели'));
  const [backup]=run(weekly,'HTML',[{text:'<script>999</script>'}],{Delta,Facts});
  assert.equal(backup.source,'table');
  assert(!backup.html.includes('999') && !backup.html.includes('AI-комментарий недели'));
});
