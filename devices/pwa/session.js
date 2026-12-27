// Read an invitation before the router changes the URL. Never put keys in a link.
window.iskraPlatform = new URLSearchParams(location.search).has('tv') ? 'tv' : 'web'
window.iskraPWA = window.iskraPlatform === 'web'
if (window.iskraPWA) {
    document.documentElement.classList.add('standalone-web')
    if (/^#pair=[a-z0-9-]{8,60}$/i.test(location.hash)) {
        window.iskraInvitation = location.hash.slice(6)
        history.replaceState(null,'',location.pathname + location.search)
    }
    if ('serviceWorker' in navigator && isSecureContext) {
        window.iskraWorker = navigator.serviceWorker.register('./sw.js', {scope:'./',updateViaCache:'none'})
            .then(reg => {
                if (reg.active) return reg
                return navigator.serviceWorker.ready
            })
            .catch(()=>null)
    }
}
