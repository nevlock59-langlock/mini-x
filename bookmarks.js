// Work Bookmarks: extension-origin IndexedDB, independent of volatile chat sessions.
const MiniXBookmarks = (() => {
    const DB = 'minix-work-bookmarks', STORE = 'bookmarks';
    const MAX_BYTES = 524288, MAX_ITEMS = 200;
    let opening;
    function open() {
        if (!opening) opening = new Promise((resolve, reject) => {
            const req = indexedDB.open(DB, 1);
            req.onupgradeneeded = () => req.result.createObjectStore(STORE, {keyPath:'id'});
            req.onsuccess = () => { const db=req.result; db.onversionchange=()=>{db.close();opening=null;}; resolve(db); };
            req.onerror = () => reject(req.error);
        }).catch(e=>{opening=null;throw e;});
        return opening;
    }
    async function transaction(mode, action) {
        const db=await open();
        return new Promise((resolve,reject)=>{
            const tx=db.transaction(STORE,mode), store=tx.objectStore(STORE);
            let result, failure;
            tx.oncomplete=()=>resolve(result);
            tx.onabort=()=>reject(failure||tx.error||new Error('Bookmark transaction aborted'));
            const fail=e=>{failure=e;tx.abort();};
            try {action(store,v=>{result=v;},fail);} catch(e){fail(e);}
        });
    }
    function url(value) {
        if(typeof value!=='string'||value.length>8192) throw new Error('지원하지 않는 페이지 주소입니다.');
        const u=new URL(value);
        if(!['http:','https:'].includes(u.protocol)||u.username||u.password) throw new Error('HTTP(S) 페이지에서만 저장할 수 있습니다.');
        return u.href;
    }
    function history(input) {
        const rows=[];
        if(!Array.isArray(input)) throw new Error('Invalid conversation');
        const incoming=input.slice(-100);
        for(let i=0;i+1<incoming.length;i+=2){
            const a=incoming[i],b=incoming[i+1];
            if(a?.role==='user'&&b?.role==='assistant'&&typeof a.content==='string'&&typeof b.content==='string') {
                rows.push({role:'user',content:a.content},{role:'assistant',content:b.content,...(safePageSource(b.sourceUrl)?{sourceUrl:safePageSource(b.sourceUrl)}:{})});
            }
        }
        if(!rows.length) throw new Error('저장할 완료된 대화가 없습니다.');
        if(new TextEncoder().encode(JSON.stringify(rows)).length>MAX_BYTES) throw new Error('대화가 512 KiB 저장 한도를 초과합니다.');
        return rows;
    }
    function title(value) {const t=String(value||'').replace(/\s+/g,' ').trim().slice(0,100);if(!t)throw new Error('제목을 입력하세요.');return t;}
    function summary(row) {
        const {history,code,previous,...rest}=row;
        return {...rest,kind:row.kind==='script'?'script':'conversation',...(row.kind==='script'?{revision:row.revision||1}:{}),messageCount:Array.isArray(history)?history.length:0};
    }
    async function saveScript(data) {
        if(typeof data.code!=='string'||!data.code.trim()||data.code.length>24000||new TextEncoder().encode(data.code).length>96000)throw new Error('스크립트는 24,000자 이하여야 합니다.');
        const language=typeof data.language==='string'&&/^[a-zA-Z0-9_+.#-]{1,32}$/.test(data.language)?data.language:'text';
        const row={id:crypto.randomUUID(),kind:'script',revision:1,title:title(data.title),language,code:data.code,createdAt:Date.now(),updatedAt:Date.now(),favorite:false};
        await transaction('readwrite',(s,done,fail)=>{const count=s.count();count.onsuccess=()=>{if(count.result>=MAX_ITEMS){fail(new Error('북마크 200개 한도에 도달했습니다.'));return;}s.add(row);};});
        return summary(row);
    }
    function reviseScript(data) {
        if(typeof data.id!=='string'||data.id.length>64||!Number.isSafeInteger(data.expectedRevision)||data.expectedRevision<1)throw new Error('Invalid script revision');
        if(typeof data.code!=='string'||!data.code.trim()||data.code.length>24000||new TextEncoder().encode(data.code).length>96000)throw new Error('스크립트는 24,000자 이하여야 합니다.');
        return transaction('readwrite',(s,done,fail)=>{
            const r=s.get(data.id);
            r.onsuccess=()=>{
                const row=r.result;
                if(!row||row.kind!=='script'){fail(new Error('스크립트를 찾을 수 없습니다.'));return;}
                const revision=row.revision||1;
                if(revision!==data.expectedRevision){fail(new Error('다른 곳에서 갱신되었습니다. 다시 가져오세요.'));return;}
                const language=(typeof data.language==='string'&&/^[a-zA-Z0-9_+.#-]{1,32}$/.test(data.language)?data.language:'text');
                const code=data.code;
                const updated={...row,code,language,revision:revision+1,updatedAt:Date.now()};
                delete updated.previous;
                s.put(updated);done(summary(updated));
            };
        });
    }
    async function save(data) {
        const row={id:crypto.randomUUID(),title:title(data.title),pageTitle:String(data.pageTitle||'').slice(0,300),resumeUrl:url(data.resumeUrl),createdAt:Date.now(),updatedAt:Date.now(),favorite:false,history:history(data.history)};
        await transaction('readwrite',(s,done,fail)=>{const count=s.count();count.onsuccess=()=>{if(count.result>=MAX_ITEMS){fail(new Error('북마크 200개 한도에 도달했습니다.'));return;}s.add(row);};});
        return summary(row);
    }
    function list(){return transaction('readonly',(s,done)=>{const r=s.getAll();r.onsuccess=()=>done(r.result.sort((a,b)=>Number(Boolean(b.favorite))-Number(Boolean(a.favorite))||b.updatedAt-a.updatedAt).map(summary));});}
    function get(id){return transaction('readonly',(s,done)=>{const r=s.get(id);r.onsuccess=()=>done(r.result);});}
    function remove(id){return transaction('readwrite',s=>s.delete(id));}
    function rename(id,value){const name=title(value);return transaction('readwrite',(s,done,fail)=>{const r=s.get(id);r.onsuccess=()=>{if(!r.result){fail(new Error('북마크를 찾을 수 없습니다.'));return;}const row={...r.result,title:name,updatedAt:Date.now()};s.put(row);done(summary(row));};});}
    function setFavorite(id,value){
        if(typeof value!=='boolean')throw new Error('Invalid favorite state');
        return transaction('readwrite',(s,done,fail)=>{const r=s.get(id);r.onsuccess=()=>{if(!r.result){fail(new Error('북마크를 찾을 수 없습니다.'));return;}const row={...r.result,favorite:value};s.put(row);done(summary(row));};});
    }
    return {save,saveScript,reviseScript,list,get,remove,rename,setFavorite,url,history};
})();
