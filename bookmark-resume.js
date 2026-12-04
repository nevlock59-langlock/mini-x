'use strict';
const allow=document.getElementById('allow'),manual=document.getElementById('manual'),status=document.getElementById('status');
let tabId,key,pending,pattern;
function disable(value){allow.disabled=value;manual.disabled=value;}
async function navigate(autoOpen){
    try{
        await chrome.storage.session.set({[key]:{...pending,autoOpen}});
        await chrome.tabs.update(tabId,{url:pending.url});
    }catch(e){status.textContent=e.message;disable(false);}
}
allow.addEventListener('click',()=>{
    disable(true);
    // Invoke request directly in the extension page's click handler (user gesture).
    chrome.permissions.request({origins:[pattern]}).then(granted=>navigate(granted),e=>{status.textContent=e.message;disable(false);});
});
manual.addEventListener('click',()=>{disable(true);void navigate(false);});
(async()=>{
    const tab=await chrome.tabs.getCurrent();
    if(!Number.isInteger(tab?.id))throw new Error('재개할 탭이 없습니다.');
    tabId=tab.id;key=`minix-local:${tabId}:bookmark-resume`;
    pending=(await chrome.storage.session.get(key))[key];
    if(!pending?.id||!pending.url)throw new Error('재개할 북마크가 없습니다.');
    const url=new URL(pending.url);
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw new Error('지원하지 않는 주소입니다.');
    pattern=`${url.protocol}//${url.hostname}/*`;
    document.getElementById('site').textContent=url.origin;
    disable(false);
})().catch(e=>{status.textContent=e.message;});
