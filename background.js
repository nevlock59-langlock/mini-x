
importScripts(
    "llm.js",
    "retrieval.js",
    "budget.js",
    "agent.js"
);

const UI_FILES = ["lib/marked.umd.js","lib/purify.min.js","lib/mermaid.min.js","lib/katex/katex.min.js","lib/katex/contrib/auto-render.min.js","context.js","overlay.js"];
async function injectUI(tabId, automatic=false) {
    if (automatic) {
        const [result] = await chrome.scripting.executeScript({target:{tabId},func:()=>!!document.getElementById("mini-x-host")});
        if(result?.result) return;
    }
    await chrome.scripting.executeScript({target:{tabId},files:UI_FILES});
}
chrome.action.onClicked.addListener(async tab=>{
    if(!tab.id)return;
    try{await injectUI(tab.id);}catch(e){console.error("Mini-X:",e.message);}
});

chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== "MINIX_STREAM") return;

    const controller = new AbortController();

    let connected = true;
    let started = false;

    function emit(message) {
        if (!connected) return;

        try {
            port.postMessage(message);
        } catch {
            connected = false;
            controller.abort();
        }
    }

    port.onDisconnect.addListener(() => {
        connected = false;
        controller.abort();
    });

    port.onMessage.addListener(async (request) => {
        if (request.type === "PING") {
            emit({ type: "PONG" });
            return;
        }

        if (request.type === "STOP") {
            controller.abort();
            return;
        }

        if (request.type !== "CHAT" || started) return;

        started = true;

        try {
            await runAgent(
                request,
                controller.signal,
                (delta) => emit({
                    type: "DELTA",
                    content: delta
                }),
                (contextChars) => emit({type:"CONTEXT", contextChars})
            );

            emit({ type: "DONE" });

        } catch (error) {
            emit({
                type: controller.signal.aborted
                    ? "STOPPED"
                    : "ERROR",
                error: error.message
            });
        }
    });
});

chrome.runtime.onMessage.addListener((request, sender, respond) => {
    if (request.type !== "MINIX_CAPTURE") return;
    (async () => {
        const tab = sender.tab;
        if (!tab?.id || sender.frameId !== 0) throw new Error("Invalid capture source");
        const check = async () => {
            const [active] = await chrome.tabs.query({active:true, windowId:tab.windowId});
            if (active?.id !== tab.id) throw new Error("Active tab changed");
        };
        await check();
        const image = await chrome.tabs.captureVisibleTab(tab.windowId, {format:"jpeg", quality:85});
        await check();
        respond({image});
    })().catch(error => respond({error:error.message}));
    return true;
});

function safePageSource(value) {
    if (typeof value !== "string" || value.length > 4096) return "";
    try {
        const url = new URL(value);
        if (! ["http:", "https:"].includes(url.protocol)) return "";
        if (url.username || url.password) return "";
        return url.origin + url.pathname;
    } catch { return ""; }
}

const SESSION_PREFIX="minix-local:";
let storageQueue=Promise.resolve();
async function sessionKey(tabId,url) {
    const parsed=new URL(url); parsed.hash="";
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(parsed.href));
    return SESSION_PREFIX+tabId+":"+Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
}
function enqueue(fn){const task=storageQueue.catch(()=>{}).then(fn); storageQueue=task;return task;}
function safeGeometry(g){return Object.fromEntries(["left","top","right","bottom","width","height","maxWidth","maxHeight"].map(k=>[k,typeof g?.[k]==="string"&&/^(?:auto|none|\d+(?:\.\d+)?(?:px|vw|vh))?$/.test(g[k])?g[k]:""]));}
chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
    if(!["MINIX_LOCAL_LOAD","MINIX_LOCAL_UI","MINIX_LOCAL_HISTORY"].includes(msg?.type))return;
    enqueue(async()=>{
        if(!Number.isInteger(sender.tab?.id)||sender.frameId!==0)throw new Error("Invalid session source");
        const key=await sessionKey(sender.tab.id,sender.url||sender.tab.url);
        if(msg.type==="MINIX_LOCAL_LOAD") {const data=await chrome.storage.session.get([key+":ui",key+":history"]);return {ok:true,ui:data[key+":ui"],history:data[key+":history"]||[]};}
        if(msg.type==="MINIX_LOCAL_UI"){
            const u=msg.ui||{};
            await chrome.storage.session.set({[key+":ui"]:{open:u.open===true,minimized:u.minimized===true,maximized:u.maximized===true,geometry:safeGeometry(u.geometry),normalGeometry:safeGeometry(u.normalGeometry),draft:String(u.draft||"").slice(0,32000),autoContext:u.autoContext!==false}});
        }else{
            const history=[]; const incoming=Array.isArray(msg.history)?msg.history.slice(-100):[];
            for(let i=0;i+1<incoming.length;i+=2){const a=incoming[i],b=incoming[i+1];if(a?.role==="user"&&b?.role==="assistant"&&typeof a.content==="string"&&typeof b.content==="string")history.push({role:a.role,content:a.content},{role:b.role,content:b.content,...(safePageSource(b.sourceUrl)?{sourceUrl:safePageSource(b.sourceUrl)}:{})});}
            while(history.length&&new TextEncoder().encode(JSON.stringify(history)).length>524288)history.splice(0,2);
            await chrome.storage.session.set({[key+":history"]:history});
        }
        return {ok:true};
    }).then(respond,e=>respond({ok:false,error:e.message}));return true;
});
chrome.tabs.onUpdated.addListener((id,change,tab)=>{
    if(change.status!=="complete"||!tab.url)return;
    enqueue(async()=>{const key=await sessionKey(id,tab.url)+":ui";return (await chrome.storage.session.get(key))[key]?.open;}).then(open=>{if(open)return injectUI(id,true);}).catch(e=>console.debug("[Mini-X auto-open]",e.message));
});
chrome.tabs.onRemoved.addListener(id=>{enqueue(async()=>{const all=await chrome.storage.session.get(null);const keys=Object.keys(all).filter(k=>k.startsWith(SESSION_PREFIX+id+":"));if(keys.length)await chrome.storage.session.remove(keys);}).catch(()=>{});});
