const test = require("node:test");
const assert = require("node:assert/strict");
globalThis.window = {};
for (const name of ["data","replacement","planner","family-guide"]) require("./"+name+".js");
const {VACCINE_GUIDE:g,VACCINE_DATA:data,VACCINE_PLANNER:p,VACCINE_REPLACEMENTS:r} = window;
const state = () => ({...p.empty(), birthDate:"2018-08-25", asOfDate:"2024-08-25"});
const school = (s,day) => g.schoolCheck(s,g.fullMonths(s.birthDate,day),day);
const subject = (rows,name) => rows.find(row => row.label===name);
const metrics = s => [s.count,s.injections,s.oral,s.low,s.high];

test("budget assumptions produce itemized price ranges; oral doses are never counted as injections", () => {
  assert.deepEqual(g.budgets(7).map(metrics),[[22,20,2,0,0],[38,33,5,4622,5084],[36,33,3,7894,8356]]);
  assert.deepEqual(g.budgets(6).map(metrics),[[22,20,2,0,0],[37,32,5,4540,4936],[35,32,3,7812,8208]]);
  assert.deepEqual(g.budgets(0).map(metrics),[[22,20,2,0,0],[31,26,5,4048,4048],[29,26,3,7320,7320]]);
  assert.throws(()=>g.budgets(1),RangeError);
  assert.equal(g.budgets(7)[1].rows.find(x=>x.catalogId===14).oral,3);
  assert.equal(g.budgets(7)[1].rows.find(x=>x.catalogId===16).count,4);
});

test("the combination scenario reconciles with the actual planner, with no duplicated baseline or Hib", () => {
  const s=state(), chosen=g.budgets(0)[2];
  for (const id of chosen.swaps) {
    const plan=r.plans.find(x=>x.id===id);
    assert.ok(r.applyChoice(s,r.groups.find(x=>x.id===plan.group),id,true));
  }
  for(const t of data.schedule) if(chosen.extras.includes(t.catalogId)) s.paidSelected[t.id]=true;
  const planned=p.items(s).filter(t=>t.planned && t.ageMonths<=72);
  assert.equal(planned.length,chosen.count);
  assert.equal(planned.reduce((n,t)=>n+t.cost,0),chosen.low);
  assert.ok(planned.some(t=>t.id==="task-57")); // 6-year DTaP
  assert.ok(planned.some(t=>t.id==="task-28")); // infant MenA
  assert.equal(planned.filter(t=>t.plan?.id==="pentavalent").length,4);
  assert.equal(planned.filter(t=>t.plan?.id==="acyw-mpsv4").length,2);
  assert.equal(planned.filter(t=>t.id==="task-50" || t.catalogId===15).length,0);
});

test("full months use calendar anniversaries at the edges of February and do not round up",()=>{
  assert.equal(g.fullMonths("2024-01-31","2024-02-28"),0);
  assert.equal(g.fullMonths("2024-01-31","2024-02-29"),1);
  assert.equal(g.fullMonths("2024-01-31","2024-03-30"),1);
  assert.equal(g.fullMonths("2024-02-29","2025-02-28"),12);
  assert.equal(g.fullMonths("2025-02-02","2025-02-01"),null);
  assert.equal(g.fullMonths("","2025-02-01"),null);
});

test("age lookup shows only this month's milestones, independent optional windows and conditional HPV",()=>{
  assert.deepEqual(g.monthGuide(5).national,[]);
  assert.equal(g.monthGuide(5).next,6);
  assert.deepEqual(g.monthGuide(7).optional.map(t=>t.catalogId),[23]); // EV71 second
  assert.ok(!g.monthGuide(12).optional.some(t=>t.catalogId===23));
  assert.equal(g.monthGuide(72).next,156);
  assert.equal(g.monthGuide(72).nextConditional,true);
  assert.equal(g.monthGuide(72,{...state(),childGender:"male"}).next,null);
  assert.equal(g.monthGuide(156,{...state(),childGender:"unknown"}).national.length,1);
  assert.equal(g.monthGuide(156,{...state(),birthDate:"2011-11-09",childGender:"female"}).national.length,0);
  assert.equal(g.monthGuide(216).next,null);
  for(const m of [-1,2.5,217,NaN]) assert.equal(g.monthGuide(m),null);
});

test("new-start PCV13 uses four label bands and each rotavirus entry points to its own program",()=>{
  for(const [m,n] of [[0,4],[6,4],[7,3],[11,3],[12,2],[23,2],[24,1],[71,1]]) assert.equal(g.monthGuide(m).pcv.count,n);
  assert.equal(g.monthGuide(0).pcv.minWeeks,6);
  assert.equal(g.monthGuide(72).pcv,null);
  const info=id=>data.catalog.find(c=>c.id===id);
  assert.equal(info(16).source,"pcv13-label");
  for(const [id,pattern] of [[21,/每年 1 剂/],[36,/6–13 周龄/],[14,/4–10 周/],[37,/36 周龄/]]) assert.match(info(id).note,pattern);
  assert.ok([21,36,37].every(id=>!data.schedule.some(t=>t.catalogId===id)));
});

test("school reference and birthday cutoffs do not pull in future milestones, HPV or paid extras",()=>{
  const s=state(), reference=g.schoolCheck(p.empty(),36,null);
  assert.ok(reference.every(row=>row.status==="reference"));
  assert.equal(subject(reference,"A+C 群流脑").entries.length,1);
  assert.equal(subject(school(s,"2024-08-24"),"百白破").entries.length,4);
  assert.equal(subject(school(s,"2024-08-25"),"百白破").entries.length,5);
  assert.equal(school(s,"2018-08-24").length,0);
  const all=school(s,"2024-08-25");
  assert.equal(all.length,9);
  assert.equal(all.flatMap(row=>row.entries).length,22);
  assert.ok(all.flatMap(row=>row.entries).every(t=>t.isFree && t.ageMonths<=72 && !t.gender));
});

test("planned, undated, dated and after-cutoff records stay distinct; lookups never write to a family record",()=>{
  const s=state();
  s.customDates["task-5"]="2018-09-15"; // modifying a plan does not document receipt
  s.completed["task-5"]=true;
  s.actualDates["task-7"]="2018-10-12"; // later than first comparison
  s.completed["task-7"]=true;
  s.actualDates["task-26"]="2019-02-25";
  s.actualDates["task-4"]="2018-08-26";
  const before=structuredClone(s);
  const hb=subject(school(s,"2018-10-01"),"乙肝");
  assert.equal(hb.dated,0); assert.equal(hb.undated,1); assert.equal(hb.status,"check");
  assert.equal(subject(school(s,"2018-08-25"),"卡介苗").status,"check");
  assert.equal(subject(school(s,"2018-08-26"),"卡介苗").status,"recorded");
  assert.equal(subject(school(s,"2024-08-25"),"乙肝").dated,2);
  g.budgets(7); g.monthGuide(12,s);
  assert.deepEqual(s,before);
});

test("drafts do not earn clinical credit; active, historical and standalone alternative doses are surfaced",()=>{
  const s=state(), day=s.asOfDate, je=r.groups.find(x=>x.id==="je");
  assert.ok(r.applyChoice(s,je,"je-inactivated",false));
  assert.equal(subject(school(s,day),"乙脑").status,"check");
  assert.ok(r.applyChoice(s,je,"je-inactivated",true));
  const current=subject(school(s,day),"乙脑");
  assert.equal(current.status,"alternative");
  assert.match(current.alternatives[0].schedule,/7–10 天/);
  assert.equal(current.dated,0);
  delete s.planSelected["je-inactivated"]; delete s.planConfirmed["je-inactivated"];
  s.actualDates["je-i-1"]="2019-04-25";
  s.actualDates["je-i-2"]="2019-05-05";
  assert.equal(subject(school(s,"2019-04-25"),"乙脑").alternatives[0].doses.length,1);
  s.actualDates["task-50"]="2020-08-26";
  const men=subject(school(s,day),"A+C 群流脑");
  assert.equal(men.status,"alternative"); assert.equal(men.dated,0);
  assert.equal(men.alternatives[0].doses[0].id,"task-50");
});

test("budget links take late starters to product age ranges and return recorded doses to their history",()=>{
  const s=state(), dest=id=>g.budgetTarget(id,s,p.items(s));
  assert.equal(g.budgetTarget(16,p.empty(),[]),"reference");
  assert.equal(dest(23),"reference"); assert.equal(dest(14),"reference"); assert.equal(dest(16),"reference");
  assert.equal(dest(28),"season");
  s.actualDates["task-29"]="2019-02-27";
  assert.equal(dest(23),"records");
  s.asOfDate="2018-10-25";
  assert.equal(dest(16),"plan"); assert.equal(dest(14),"plan"); assert.equal(dest(28),"reference");
  s.asOfDate="2019-05-25";
  assert.equal(dest(16),"reference");
  s.paidSelected["task-11"]=true;
  assert.equal(dest(16),"plan");
});

test("the EV71 infant example cannot become a new appointment outside its age range; actual history survives",()=>{
  const s=state(); const ev=()=>p.items(s).find(t=>t.id==="task-29");
  assert.match(ev().caution,/已满 6 周岁/);
  assert.match(p.dateCaution(s,ev(),p.shift(p.parse(s.birthDate),5)),/6 月龄/);
  assert.match(p.dateCaution(s,ev(),p.shift(p.parse(s.birthDate),72)),/EV71/);
  assert.equal(p.dateCaution(s,ev(),p.shift(p.parse(s.birthDate),6)),"");
  s.actualDates["task-29"]="2019-02-27";
  assert.equal(ev().hasRecord,true); assert.equal(ev().status,"done");
});
