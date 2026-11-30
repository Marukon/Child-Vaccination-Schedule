/* Read-only household comparisons. Calendar choices and clinical credits stay in the planner. */
((root) => {
  "use strict";
  const data = root.VACCINE_DATA, p = root.VACCINE_PLANNER, r = root.VACCINE_REPLACEMENTS;
  const catalog = (id) => data.catalog.find((entry) => entry.id === id);
  const program = data.schedule.filter((t) => t.isFree && t.ageMonths <= 72);
  const flu = data.schedule.find((t) => t.legacyFlu);
  const scenarios = [
    {id:"nip", title:"免疫规划", intro:"按国家常规程序接种。乙脑、甲肝均按减毒活程序估算。", extras:[], swaps:[]},
    {id:"extra", title:"增加常见自费项目", intro:"在免疫规划上增加 13 价肺炎、五价轮状、EV71 和可选的灭活流感疫苗。", extras:[16,14,23], swaps:[]},
    {id:"combo", title:"搭配联合疫苗", intro:"在上一组合上增加水痘；五联含 Hib，儿童期流脑换为四价多糖。", extras:[16,14,23,24], swaps:["pentavalent","acyw-mpsv4"]},
  ];
  const routeType = (route) => route === "口服" ? "oral" : "injection";
  function budgets(fluDoses) {
    if (![0,6,7].includes(fluDoses)) throw new RangeError("流感预算档位无效");
    return scenarios.map((scenario) => {
      const switches = scenario.swaps.map((id) => r.plans.find((plan) => plan.id === id));
      const omitted = new Set(switches.flatMap((plan) => plan.replaces));
      const base = program.filter((t) => !omitted.has(t.id));
      const rows = [{label:"保留的免疫规划剂次", count:base.length, oral:base.filter((t) => routeType(t.route) === "oral").length, low:0, high:0}];
      for (const id of scenario.extras) {
        const doses = data.schedule.filter((t) => t.catalogId === id && !t.legacyFlu && t.ageMonths <= 72);
        const amount = doses.reduce((n,t) => n+t.cost,0);
        rows.push({label:catalog(id).name, catalogId:id, count:doses.length, oral:doses.filter((t) => routeType(t.route)==="oral").length, low:amount, high:amount});
      }
      for (const plan of switches) {
        const amount=plan.doses.reduce((n,d) => n+d.price,0);
        rows.push({label:plan.label, group:plan.group, plan:plan.id, count:plan.doses.length, oral:0, low:amount, high:amount});
      }
      if (scenario.id !== "nip" && fluDoses) rows.push({label:"灭活流感疫苗（预算假设）", catalogId:28, count:fluDoses, oral:0, low:fluDoses*flu.cost, high:fluDoses*flu.costMax});
      const total = rows.reduce((t,row) => ({count:t.count+row.count, oral:t.oral+row.oral, low:t.low+row.low, high:t.high+row.high}), {count:0,oral:0,low:0,high:0});
      return {...scenario, rows, ...total, injections:total.count-total.oral};
    });
  }

  // Full calendar months, including month-end birthdays; never round up an infant's age.
  function fullMonths(birthValue, dateValue) {
    const birth=p.parse(birthValue), date=p.parse(dateValue);
    if (!birth || !date || date < birth) return null;
    const m=(date.getFullYear()-birth.getFullYear())*12 + date.getMonth()-birth.getMonth();
    return m - Number(p.shift(birth,m)>date);
  }
  function budgetTarget(id, state, items) {
    const m=fullMonths(state.birthDate,state.asOfDate);
    if (m===null) return "reference";
    if (id===28) return m>=6 ? "season" : "reference";
    const doses=items.filter(t=>t.catalogId===id && !t.plan);
    if (doses.some(t=>t.planned && !t.hasRecord)) return "plan";
    if (doses.some(t=>t.hasRecord)) return "records";
    // These prices assume an infant start. A family starting later needs the product's age bands.
    const first=doses.reduce((a,t)=>!a || t.referenceMonths<a.referenceMonths ? t : a,null);
    return first && !first.caution && m<=first.referenceMonths ? "plan" : "reference";
  }
  function monthGuide(month, profile) {
    if (!Number.isInteger(month) || month<0 || month>216) return null;
    const lookup=data.schedule.filter((t) => !t.legacyFlu && (!t.gender || !profile || r.applies(t, profile.childGender==="unknown" ? {...profile, childGender:t.gender} : profile)));
    const due=lookup.filter((t) => t.ageMonths === month);
    const next=lookup.filter((t) => t.ageMonths > month && t.isFree).sort((a,b)=>a.ageMonths-b.ageMonths)[0];
    const products=catalog(16).startRegimens;
    return { month, national:due.filter((t)=>t.isFree), optional:due.filter((t)=>!t.isFree && catalog(t.catalogId).type !== "特定情况"),
      next:next?.ageMonths??null, nextConditional:Boolean(next?.gender), pcv:month<72 ? products.filter((v)=>month>=v.fromMonth).at(-1) : null };
  }

  const schoolGroups = [
    {label:"乙肝", ids:[1]}, {label:"卡介苗", ids:[2]}, {label:"脊灰", ids:[3,4]}, {label:"百白破", ids:[5]},
    {label:"麻腮风",ids:[8]}, {label:"乙脑",ids:[9]}, {label:"A 群流脑",ids:[10]},
    {label:"A+C 群流脑",ids:[11]}, {label:"甲肝",ids:[12]},
  ];
  function schoolCheck(state, month, cutoff) {
    if (!Number.isInteger(month) || month<0) return [];
    // Compare the age at the chosen date with the routine milestones, regardless of family rescheduling.
    const personal=Boolean(p.parse(state.birthDate) && p.parse(cutoff));
    const record = (id) => {
      if (!personal) return "";
      const actual=state.actualDates[id];
      return actual ? (actual<=cutoff ? actual : "") : state.completed[id] ? "日期待补" : "";
    };
    return schoolGroups.flatMap((group) => {
      const entries=program.filter((t) => group.ids.includes(t.catalogId) && t.ageMonths<=month);
      if (!entries.length) return [];
      const direct=entries.map((t)=>({id:t.id,name:t.name,date:record(t.id)}));
      const relevantPlans=r.plans.filter((plan) => plan.replaces.some((id)=>entries.some((t)=>t.id===id)));
      const alternatives=personal ? relevantPlans.flatMap((plan) => {
        const doses=plan.doses.map((d)=>({id:d.id,name:d.name,date:record(d.id)})).filter((d)=>d.date);
        return doses.length || r.active(state,plan) ? [{label:plan.label, schedule:plan.schedule, doses}] : [];
      }) : [];
      if (personal && group.ids.includes(11) && record("task-50")) {
        const separate=data.schedule.find(t=>t.id==="task-50");
        alternatives.push({label:"另行登记的四价多糖",schedule:"请门诊结合既往剂次和间隔核对",doses:[{id:separate.id,name:separate.name,date:record(separate.id)}]});
      }
      const dated=direct.filter((d)=>d.date && d.date!=="日期待补").length;
      const undated=direct.filter((d)=>d.date==="日期待补").length;
      const status=!personal ? "reference" : alternatives.length ? "alternative" : dated===direct.length ? "recorded" : "check";
      return {label:group.label,entries,direct,alternatives,dated,undated,status};
    });
  }
  root.VACCINE_GUIDE={budgets,fullMonths,budgetTarget,monthGuide,schoolCheck};
})(typeof window === "undefined" ? globalThis : window);
