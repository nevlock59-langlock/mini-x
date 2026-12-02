// OpenRouter transport: no credentials or catalog supplied by content scripts.
const OR_PREF = "minix:openrouter:provider";
let orCatalog = null;
let orCatalogAt = 0;
const localProvider = () => ({provider:"ollama"});
async function currentProvider() {
    const data = await chrome.storage.session.get([OR_PREF, OR_KEY]);
    const pref = data[OR_PREF];
    if (pref?.provider !== "openrouter") return localProvider();
    return {...pref, connected: !!data[OR_KEY]};
}
async function orModels(force=false) {
    if (!force && orCatalog && Date.now()-orCatalogAt < 300000) return orCatalog;
    const response = await fetch("https://openrouter.ai/api/v1/models", {
        credentials:"omit", redirect:"error", signal:AbortSignal.timeout(30000)
    });
    if (!response.ok) throw new Error("모델 목록 조회 실패: HTTP " + response.status);
    const data = await response.json();
    if (!Array.isArray(data.data)) throw new Error("잘못된 모델 목록");
    orCatalog = data.data.filter(m => typeof m.id === "string" && m.id.length <= 200 &&
        Number(m.context_length) >= 8192 &&
        m.architecture?.input_modalities?.includes("text") &&
        m.architecture?.output_modalities?.includes("text"))
        .map(m => ({id:m.id, name:String(m.name||m.id).slice(0,200),
            vision:m.architecture.input_modalities.includes("image"),
            context:Number(m.context_length),
            maxOutput: Math.min(1024, Number(m.top_provider?.max_completion_tokens)||1024),
            promptPrice: m.pricing?.prompt == null ? null : String(m.pricing.prompt),
            completionPrice: m.pricing?.completion == null ? null : String(m.pricing.completion)}));
    orCatalogAt = Date.now();
    return orCatalog;
}
async function orSaveProvider(msg) {
    if (msg.provider === "ollama") {
        await chrome.storage.session.remove(OR_PREF);
        return localProvider();
    }
    if (msg.provider !== "openrouter" || msg.consent !== true) throw new Error("외부 전송 및 비용 동의가 필요합니다.");
    if (!(await chrome.storage.session.get(OR_KEY))[OR_KEY]) throw new Error("OpenRouter 로그인 필요");
    const models = await orModels();
    const text = models.find(m => m.id === msg.text);
    const vision = msg.vision ? models.find(m => m.id === msg.vision && m.vision) : null;
    if (!text || (msg.vision && !vision)) throw new Error("지원하지 않는 모델입니다. 목록을 갱신하세요.");
    const pref = {provider:"openrouter", text, vision, revision:crypto.randomUUID()};
    await chrome.storage.session.set({[OR_PREF]:pref});
    return {...pref,connected:true};
}
chrome.runtime.onMessage.addListener((msg,sender,respond) => {
    if (!["MINIX_PROVIDER_CURRENT","MINIX_OR_MODELS","MINIX_PROVIDER_SAVE"].includes(msg?.type)) return;
    if (sender.id !== chrome.runtime.id) return;
    const settings = sender.url === chrome.runtime.getURL("provider-settings.html");
    if (!settings && (msg.type !== "MINIX_PROVIDER_CURRENT" || !sender.tab?.id || sender.frameId !== 0)) return;
    (async()=>{
        if (msg.type === "MINIX_OR_MODELS") return {ok:true,models:await orModels(true)};
        if (msg.type === "MINIX_PROVIDER_SAVE") return {ok:true,selection:await orSaveProvider(msg)};
        return {ok:true,selection:await currentProvider()};
    })().then(respond,e=>respond({ok:false,error:e.message}));
    return true;
});
async function streamOpenRouter(messages, model, key, signal, onDelta, maxTokens) {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method:"POST", headers:{"Content-Type":"application/json",Authorization:"Bearer "+key},
        body:JSON.stringify({model:model.id,messages,temperature:0.3,max_tokens:Math.min(maxTokens,model.maxOutput),stream:true}),
        credentials:"omit", redirect:"error", signal
    });
    if (!response.ok) throw new Error("OpenRouter HTTP " + response.status + " (계정, 잔액, 모델 또는 제한을 확인하세요)");
    if (!response.body) throw new Error("OpenRouter 응답 스트림 없음");
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let buffer="", answer="", done=false, finish=null;
    function line(raw) {
        if (!raw.startsWith("data:")) return;
        const data=raw.slice(5).trim();
        if (!data) return;
        if (data === "[DONE]") {done=true;return;}
        const chunk=JSON.parse(data);
        if (chunk.error) throw new Error("OpenRouter 모델 스트림 오류");
        const choice=chunk.choices?.[0];
        if (!choice) return;
        if (choice.finish_reason === "error") throw new Error("OpenRouter 모델 생성 실패");
        if (choice.finish_reason) finish=choice.finish_reason;
        if (typeof choice.delta?.content === "string") {answer+=choice.delta.content;onDelta(choice.delta.content);}
    }
    try {
        while (!done) {
            signal.throwIfAborted();
            const r=await reader.read();
            if (r.done) {buffer+=decoder.decode();if(buffer.trim())line(buffer);break;}
            buffer+=decoder.decode(r.value,{stream:true});
            const lines=buffer.split(/\r?\n/);buffer=lines.pop()||"";
            for(const l of lines) line(l);
        }
        if (!done && !finish) throw new Error("OpenRouter 스트림 중단");
        if (!answer.trim()) throw new Error("OpenRouter 응답 내용 없음");
        if (finish === "length") console.warn("[Mini-X] OpenRouter output limit reached");
        return answer;
    } finally {await reader.cancel().catch(()=>{});reader.releaseLock();}
}
async function runSelectedProvider(request,signal,onDelta,onContext) {
    const selected=await currentProvider();
    // Match the user-confirmed snapshot, never silently change the destination.
    if (request.provider !== selected.provider || (selected.provider === "openrouter" && request.providerRevision !== selected.revision))
        throw new Error("AI 연결 설정이 변경되었습니다. 다시 전송하세요.");
    if (selected.provider === "ollama") return runAgent(request,signal,onDelta,onContext);
    if (request.cloudConsent !== true || !selected.connected) throw new Error("OpenRouter 연결 및 외부 전송 확인이 필요합니다.");
    const key=(await chrome.storage.session.get(OR_KEY))[OR_KEY];
    if (!key) throw new Error("OpenRouter 로그인 필요");
    const model=request.image ? selected.vision : selected.text;
    if (!model) throw new Error("Vision 모델을 설정하세요.");
    const {system,history,question,context,image}=request;
    // Cloud requests use local lexical retrieval, no additional keyword LLM call.
    let retrieved=context;
    if (context?.text) {
        const keywords=String(question).split(/[^\p{L}\p{N}]+/u).filter(x=>x.length>=2).slice(0,8);
        const results=globalThis.MiniXRetrieval.retrieve(context.text,keywords,5);
        if(results.length) retrieved={...context,text:results.map(c=>`[Passage ${c.id+1}]\n${c.text}`).join("\n\n")};
    }
    const payload=globalThis.MiniXBudget.buildMessages({system,history,question,context:retrieved});
    let messages=payload.messages;
    if(image) {
        if(!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(image)) throw new Error("Invalid screenshot");
        messages=[...messages.slice(0,-1),{role:"user",content:[{type:"text",text:messages.at(-1).content},{type:"image_url",image_url:{url:image}}]}];
    }
    onContext(payload.contextChars);
    return streamOpenRouter(messages,model,key,AbortSignal.any([signal,AbortSignal.timeout(600000)]),onDelta,payload.maxTokens);
}
