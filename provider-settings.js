"use strict";
const el=id=>document.getElementById(id);
let busy=false, connected=false, selection={provider:"ollama"}, models=[];
let view="ollama";
function showPane(provider){view=provider;el("pane-local").hidden=view!=="ollama";el("pane-cloud").hidden=view!=="openrouter";el("tab-local").setAttribute("aria-pressed",String(view==="ollama"));el("tab-cloud").setAttribute("aria-pressed",String(view==="openrouter"));}
el("tab-local").onclick=()=>showPane("ollama");el("tab-cloud").onclick=()=>showPane("openrouter");
async function rpc(type,extra={}) {const r=await chrome.runtime.sendMessage({type,...extra});if(!r?.ok)throw new Error(r?.error||"응답 없음");return r;}
function price(v){return v===null||!Number.isFinite(Number(v))?"?":"$"+(Number(v)*1000000).toPrecision(3);}
function fillModels(){
    const oldText=el("text").value||selection.text?.id||"", oldVision=el("vision").value||selection.vision?.id||"";
    for(const id of ["text","vision"]){const select=el(id);select.replaceChildren(new Option(id==="text"?"모델 선택":"사용하지 않음",""));
        for(const m of models.filter(m=>id==="text"||m.vision)) {
            const free=m.promptPrice!==null&&m.completionPrice!==null&&Number(m.promptPrice)===0&&Number(m.completionPrice)===0;
            select.add(new Option(`${free?"[무료] ":""}${m.id} · ${price(m.promptPrice)} / ${price(m.completionPrice)}`,m.id));
        }
        select.value=id==="text"?oldText:oldVision;
    }
}
function render(){
    el("connect").hidden=connected;
    el("disconnect").hidden=!connected;
    el("cloud-models").hidden=!connected;
    el("tab-local").disabled=busy;el("tab-cloud").disabled=busy;
    el("connect").disabled=busy||connected;el("disconnect").disabled=busy||!connected;el("refresh").disabled=busy||!connected;
    el("local").disabled=busy;el("text").disabled=busy||!connected||!models.length;el("vision").disabled=el("text").disabled;
    el("save").disabled=busy||!connected||!el("text").value||!el("consent").checked;
    el("active").textContent=selection.provider==="openrouter"?"현재: OpenRouter · "+selection.text.id:"현재: Ollama · 로컬";
}
async function action(fn){if(busy)return;busy=true;render();try{await fn();el("status").textContent=connected?"연결됨 · 인증 성공":"연결되지 않음";}catch(e){el("status").textContent="실패: "+e.message;}finally{busy=false;render();}}
async function sync(){connected=(await rpc("MINIX_OR_STATUS")).connected;selection=(await rpc("MINIX_PROVIDER_CURRENT")).selection;}
async function refresh(){models=(await rpc("MINIX_OR_MODELS")).models;models.sort((a,b)=>Number(!(a.promptPrice==="0"&&a.completionPrice==="0"))-Number(!(b.promptPrice==="0"&&b.completionPrice==="0"))||a.id.localeCompare(b.id));fillModels();}
el("connect").onclick=()=>action(async()=>{el("status").textContent="로그인 중…";await rpc("MINIX_OR_CONNECT");await sync();await refresh();});
el("disconnect").onclick=()=>action(async()=>{await rpc("MINIX_OR_DISCONNECT");await sync();models=[];fillModels();el("consent").checked=false;});
el("refresh").onclick=()=>action(refresh);
el("local").onclick=()=>action(async()=>{selection=(await rpc("MINIX_PROVIDER_SAVE",{provider:"ollama"})).selection;});
el("save").onclick=()=>action(async()=>{selection=(await rpc("MINIX_PROVIDER_SAVE",{provider:"openrouter",text:el("text").value,vision:el("vision").value,consent:el("consent").checked})).selection;});
el("text").onchange=render;el("consent").onchange=render;
action(async()=>{await sync();showPane(selection.provider);if(connected)await refresh();});
