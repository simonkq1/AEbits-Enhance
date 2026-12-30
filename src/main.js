// Site entry point. Each feature chooses its own DOM anchor; navigation within
// AEBits may replace the view without ever dispatching a new load event.
function startSite(features) {
    const active = new Map();
    let queued = false;
    function sync() {
        queued = false;
        for (const feature of features) {
            const previous = active.get(feature);
            const anchor = feature.find(document);
            const locale = document.documentElement.lang;
            if (previous && previous.anchor === anchor && previous.host.isConnected &&
                previous.locale === locale) continue;
            previous?.dispose();
            active.delete(feature);
            if (anchor) active.set(feature,{anchor,locale,...feature.mount(anchor)});
        }
    }
    const observer = new MutationObserver(() => {
        if (queued) return;
        queued = true;
        queueMicrotask(sync);
    });
    const start = () => {
        observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['lang']});
        sync();
    };
    window.addEventListener('pagehide',() => {
        observer.disconnect();
        for (const view of active.values()) view.dispose();
        active.clear();
    });
    window.addEventListener('pageshow',start);
    if (document.documentElement) start();
    else document.addEventListener('DOMContentLoaded',start,{once:true});
}

if (window.top === window && location.hostname === 'aebits.win' &&
    location.hash !== '#aebits-verification' && !window.__aebitsEnhance) {
    window.__aebitsEnhance = true;
    startSite([{
        find: doc => doc.getElementById(attackId('fighters')) && doc.getElementById(defendId('carrier'))
            && doc.getElementById('battle-until-won') && nativeDrop(doc),
        mount: mountDrop
    }]);
}
