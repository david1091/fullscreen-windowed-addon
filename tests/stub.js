const _as = Element.prototype.attachShadow;
Element.prototype.attachShadow = function(o){ return _as.call(this,{...o,mode:'open'}); };
window.requestAnimationFrame = cb => setTimeout(cb, 16);
let fswListener;
function deliverDown(msg){ fswListener && fswListener(msg,{},()=>{}); for (const f of document.querySelectorAll('iframe')) f.contentWindow.postMessage({__test_deliver: msg}, '*'); }
window.addEventListener('message', e => {
  const d = e.data || {};
  if (d.__test_relay && window.top === window) deliverDown(d.__test_relay);   // simulated background broadcast
  if (d.__test_deliver && e.source === window.parent) deliverDown(d.__test_deliver);
});
window.browser = {
  i18n:{getMessage:k=>k}, storage:{local:{get:async d=>d}, onChanged:{addListener(){}}},
  runtime:{ onMessage:{addListener(f){fswListener=f}},
    sendMessage(msg){ if (msg.type==='fsw-auth') window.top.postMessage({__test_relay: msg}, '*'); return Promise.resolve(); } }
};
