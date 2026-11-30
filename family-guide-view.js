/* Household guide UI. Browsing a scenario or an age never updates the saved calendar. */
((root) => {
  "use strict";
  root.mountFamilyGuide = function ({getState, getItems, showTab, age, names, money, esc}) {
    const $ = (id) => document.getElementById(id);
    const data=root.VACCINE_DATA, g=root.VACCINE_GUIDE, p=root.VACCINE_PLANNER;
    const entry=(id)=>data.catalog.find((c)=>c.id===id);
    const source=(key)=>data.sources.find((s)=>s.id===key);
    const cap=(low,high)=>low===high ? money(low) : money(low)+"–"+money(high);
    const ref=(id,label)=>`<button type="button" class="guide-text" data-reference="${id}">${esc(label)}</button>`;
    const external=(key,label)=>`<a href="${esc(source(key).url)}" target="_blank" rel="noopener">${esc(label)} ↗</a>`;
    const jump=(key,label)=>`<button type="button" class="guide-text" data-guide-to="${key}">${esc(label)}</button>`;
    const short=names;
    let view="budget", choice="extra", ageMode="profile", selectedMonth=2, checkDate="", lastBirth;
    const pieces={budget:"budgetPane",month:"monthPane",school:"schoolPane"};
    function announce(message) { $("guideFeedback").textContent=message; }
    function show(key,focus=false) {
      if (!Object.hasOwn(pieces,key)) return;
      view=key;
      for (const [name,id] of Object.entries(pieces)) $(id).hidden=name!==view;
      for (const button of $("guidePanel").querySelectorAll(".guide-nav button"))
        button.setAttribute("aria-pressed",String(button.dataset.guideTo===view));
      showTab("guide");
      if (focus) $("guideTitle").focus();
    }
    function renderBudget(rebuild=true) {
      const values=g.budgets(Number($("guideFlu").value)), selected=values.find((v)=>v.id===choice);
      if (rebuild) {
        $("scenarioCards").innerHTML='<legend class="sr-only">选择要查看的预算组合</legend>'+values.map((v,i)=>`<label class="scenario-card">
          <span class="scenario-name"><span class="scenario-letter" aria-hidden="true">${"ABC"[i]}</span><strong>${esc(v.title)}</strong><input name="guideScenario" type="radio" value="${v.id}" ${v.id===choice?"checked":""}></span>
          <span class="scenario-price">${cap(v.low,v.high)}</span><span class="scenario-meta">${v.count} 剂 · 注射 ${v.injections} 剂 / 口服 ${v.oral} 剂</span></label>`).join("");
      }
      function action(row) {
        if (row.group) return `<button type="button" class="guide-text" data-compare="${row.group}" data-suggest="${row.plan}" aria-haspopup="dialog">比较替代方案</button>`;
        if (!row.catalogId) return jump("month","按月龄看程序");
        const target=g.budgetTarget(row.catalogId,getState(),getItems());
        if (target==="reference") return ref(row.catalogId,row.catalogId===16?"按起种年龄查":"看产品程序");
        return `<button type="button" class="guide-text" data-plan-family="${row.catalogId}" data-destination="${target}">${target==="season"?"设置本季":target==="records"?"核对已登记剂次":"到计划选择"}</button>`;
      }
      $("budgetDetail").innerHTML=`<div class="paper-head"><h3>${esc(selected.title)} · 费用明细</h3><span class="badge">出生至满 6 岁</span></div>
        <p>${esc(selected.intro)}</p>
        <table class="guide-table"><thead><tr><th scope="col">项目</th><th scope="col">剂数</th><th scope="col">小计</th></tr></thead>
          <tbody>${selected.rows.map((row)=>`<tr><th scope="row">${esc(row.label)}<small>${action(row)}</small></th><td>${row.count}</td><td>${cap(row.low,row.high)}</td></tr>`).join("")}</tbody>
          <tfoot><tr><th scope="row">预算合计</th><td>${selected.count}</td><td>${cap(selected.low,selected.high)}</td></tr></tfoot></table>
        ${selected.id==="combo"?'<p class="clinical-note">五联覆盖婴幼儿期相应百白破、脊灰剂次，6 周岁百白破仍保留。四价多糖仅比较 3、6 周岁的流脑安排。</p>':""}`;
    }
    function monthRows(rows,kind) {
      return rows.length ? `<ul class="month-list">${rows.map((t)=>`<li>${ref(t.catalogId,short(t.name)+(t.gender?"（符合资格的女孩）":""))}</li>`).join("")}</ul>`
        : `<p class="guide-empty">${kind==="national"?"本月龄无新的常规剂次。":"本月龄无固定自费示例。"}</p>`;
    }
    function renderMonth() {
      const state=getState(), personal=Boolean(state.birthDate), current=g.fullMonths(state.birthDate,state.asOfDate);
      $("guideLocate").hidden=!personal;
      if (ageMode==="profile" && personal && (current===null || current>216)) {
        $("guideAge").value="";
        $("monthResult").innerHTML=`<p>${current===null?"查看日早于出生日期，可先查出生后的月龄。":"已超过儿童月龄查询范围，可输入 0–216 个月另查。"}</p>`; return;
      }
      const m=ageMode==="profile" && personal ? current : selectedMonth, v=g.monthGuide(m,ageMode==="profile" && personal ? state : undefined);
      $("guideAge").value=m;
      const next=v.next===null ? "" : `<button type="button" class="guide-text" data-query-month="${v.next}">下一常规月龄：${age(v.next)}${v.nextConditional?"（符合条件的女孩）":""} →</button>`;
      const relevant=root.VACCINE_REPLACEMENTS.groups.filter(gr=>root.VACCINE_REPLACEMENTS.ids(gr).some(id=>v.national.some(t=>t.id===id)) ||
        (gr.id==="combination" && root.VACCINE_REPLACEMENTS.plans.find(pl=>pl.id==="pentavalent").doses.some(d=>d.ageMonths===m)));
      let notes="";
      if (m<=8) {
        const ids=[21,36,14,37];
        notes+=`<details class="guide-disclosure" ${m<=3?"open":""}><summary>轮状病毒：先按周龄核对首剂窗口</summary><p>不同产品的起种年龄、间隔和最迟时间各自计算。已服过一剂，带产品名与日期向门诊核对衔接。</p>
          ${personal && ageMode==="profile" ? `<p>按出生日期，满 6 周：${p.iso(p.shift(p.parse(state.birthDate),0,42))}；满 12 周：${p.iso(p.shift(p.parse(state.birthDate),0,84))}。</p>` : ""}
          <ul>${ids.map(id=>`<li><strong>${ref(id,entry(id).name)}</strong>　${esc(entry(id).note)}</li>`).join("")}</ul></details>`;
      }
      if (v.pcv) {
        const band=v.pcv;
        const early=m===0 || (personal && ageMode==="profile" && p.parse(state.asOfDate)<p.shift(p.parse(state.birthDate),0,42));
        notes+=`<details class="guide-disclosure" ${m>=7?"open":""}><summary>13 价肺炎：从这个年龄才开始怎么算？</summary>
          <p>${early ? "沛儿 13 首剂最早满 6 周龄，当前尚未到起种周龄。" : `沛儿 13：此前未接种、首次接种年龄为${esc(band.age)}，共 ${band.count} 剂。${esc(band.detail)}`} 已有剂次时请带记录核对。</p>
          <p>${ref(16,"查看所有起种年龄")} · ${external("pcv13-label","产品说明书")}</p></details>`;
      }
      if (m>=6) notes+=`<p class="clinical-note">流感按季安排，满 6 月龄后结合产品及既往接种史确定剂次。 ${personal && ageMode==="profile"?'<button type="button" class="guide-text" data-plan-family="28">设置本季</button>':ref(28,"看流感资料")}</p>`;
      $("monthResult").innerHTML=`<div class="paper-head"><h3>${age(m)} · 常规与自费</h3>${next}</div>
        ${personal && ageMode==="profile" ? `<p class="guide-caption">按查看日 ${esc(state.asOfDate)} 定位。</p>` : ""}
        <div class="month-columns"><div><h4><span class="badge badge--free">免疫规划</span></h4>${monthRows(v.national,"national")}</div>
        <div><h4><span class="badge badge--paid">自费排期示例</span></h4>${monthRows(v.optional,"paid")}</div></div>
        ${relevant.length ? `<div class="month-compare"><strong>本阶段可比较</strong> ${relevant.map(gr=>`<button class="button" data-compare="${gr.id}" aria-haspopup="dialog" type="button">${esc(gr.title)}</button>`).join("")}</div>` : ""}${notes}`;
    }
    function renderSchool(printAll=false) {
      const s=getState(), personal=Boolean(s.birthDate);
      $("schoolDateForm").hidden=!personal; $("schoolStageRow").hidden=personal; $("openOnlyRow").hidden=!personal;
      const cutoff=personal?(checkDate || s.asOfDate):null;
      if (personal) $("schoolDate").value=cutoff;
      const m=personal?g.fullMonths(s.birthDate,cutoff):Number($("schoolStage").value);
      if (m===null) { $("schoolResult").innerHTML="<p>核对日早于出生日期，尚无到龄项目。</p>"; return; }
      const all=g.schoolCheck(s,m,cutoff);
      const visible=all.filter((row)=>!personal || printAll || !$("schoolOpenOnly").checked || row.status!=="recorded");
      const title=personal?`${s.childName.trim()||"孩子"} · ${cutoff} 核对`:`满 ${m/12} 岁 · 年龄对照`;
      $("schoolResult").innerHTML=`<div class="paper-head"><h3>${esc(title)}</h3><span class="badge">${all.length} 类到龄项目</span></div>
        <p class="guide-caption">${personal?`截至核对日满 ${m} 个月。未登记的项目先查接种证。`:"填写生日后，可在这里逐项对照本机接种记录。"}</p>
        ${visible.length ? `<ul class="school-list">${visible.map(row=>{
          const label=({reference:"月龄参考",recorded:"已有日期记录",alternative:"核对替代记录",check:"对照接种证"})[row.status];
          const alt=row.alternatives.map(a=>a.label+" · "+a.schedule+"。"+(a.doses.length?a.doses.map(d=>short(d.name)+"（"+d.date+"）").join("、"):"已选方案，尚无可核对记录。"));
          const dates=row.direct.filter(d=>d.date && d.date!=="日期待补").map(d=>short(d.name)+"（"+d.date+"）");
          return `<li><div class="school-line"><strong>${esc(row.label)}</strong><span class="badge badge--${row.status==="recorded"?"free":row.status==="alternative"?"review":"neutral"}">${label}</span></div>
            <p>常规对照：${row.entries.length} 剂 · ${row.entries.map(t=>age(t.ageMonths)).join("、")}${[9,12].includes(row.entries[0].catalogId)?"（减毒活程序）":""}</p>
            ${personal?`<p>常规剂次中有日期 ${row.dated} 项${row.undated?"，日期待补 "+row.undated+" 项":""}。</p>`:""}
            ${alt.map(x=>`<p class="alt-record">${esc(x)}</p>`).join("")}
            ${dates.length?`<details class="record-detail" ${printAll?"open":""}><summary>已登记明细</summary><p>${esc(dates.join("；"))}</p></details>`:""}</li>`;
        }).join("")}</ul>`:"<p>当前没有待核对的项目。</p>"}`;
    }
    function refresh() {
      const s=getState();
      if (lastBirth!==s.birthDate) {checkDate=""; ageMode="profile"; lastBirth=s.birthDate; $("schoolOpenOnly").checked=false;}
      if ($("guidePanel").hidden) return;
      if (view==="budget") renderBudget(); else if (view==="month") renderMonth(); else renderSchool();
    }
    document.addEventListener("click",event=>{
      const button=event.target.closest("button");
      if (button?.dataset.guideTo) show(button.dataset.guideTo,!button.closest(".guide-nav"));
      if (button?.dataset.queryMonth) {selectedMonth=Number(button.dataset.queryMonth);ageMode="manual";renderMonth();announce(age(selectedMonth));}
    });
    $("scenarioCards").addEventListener("change",e=>{choice=e.target.value;renderBudget(false);announce("已显示所选组合的费用明细");});
    $("guideFlu").addEventListener("change",()=>{renderBudget();announce("三个组合的费用和剂数已更新");});
    $("guideAgeForm").addEventListener("submit",e=>{e.preventDefault();const m=$("guideAge").valueAsNumber;if(!g.monthGuide(m))return;selectedMonth=m;ageMode="manual";renderMonth();announce("已显示"+age(m)+"的安排");});
    $("guideLocate").addEventListener("click",()=>{ageMode="profile";renderMonth();announce("已按孩子的出生日期定位");});
    $("schoolStage").addEventListener("change",()=>{renderSchool();announce("年龄对照清单已更新");});
    $("schoolDateForm").addEventListener("submit",e=>{e.preventDefault();const date=$("schoolDate").value;if(!p.parse(date))return;checkDate=date;renderSchool();announce("核对清单已更新");});
    $("schoolOpenOnly").addEventListener("change",()=>{renderSchool();announce("已更新清单筛选");});
    $("guidePrint").addEventListener("click",()=>window.print());
    window.addEventListener("beforeprint",()=>{if (!$("guidePanel").hidden && view==="school") renderSchool(true);});
    window.addEventListener("afterprint",()=>{if (!$("guidePanel").hidden && view==="school") renderSchool();});
    return {refresh};
  };
})(window);
