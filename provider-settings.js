"use strict";
const statusEl = document.getElementById("status");
const connect = document.getElementById("connect");
const disconnect = document.getElementById("disconnect");
let busy = false;
async function request(type) {
    if (busy) return;
    busy = true;
    connect.disabled = disconnect.disabled = true;
    if (type === "MINIX_OR_CONNECT") statusEl.textContent = "로그인 창에서 인증을 완료해 주세요…";
    try {
        const r = await chrome.runtime.sendMessage({type});
        if (!r?.ok) throw new Error(r?.error || "응답 없음");
        statusEl.textContent = r.connected ? "연결됨 · 인증 성공 (채팅 미연동)" : "연결되지 않음";
        connect.disabled = !!r.connected;
        disconnect.disabled = !r.connected;
    } catch (e) {
        statusEl.textContent = "실패: " + e.message;
        connect.disabled = false;
        disconnect.disabled = false;
    } finally { busy = false; }
}
connect.onclick = () => request("MINIX_OR_CONNECT");
disconnect.onclick = () => request("MINIX_OR_DISCONNECT");
request("MINIX_OR_STATUS");
