// The desktop session is supplied by the native launcher, not by plugin storage.
(function () {
    if(window.iskraCross && window.iskraShell){
        window.chrome ||= {};
        // contextBridge freezes transferred values. The queue updates its own
        // copy in place when progress events arrive.
        window.chrome.webview = {
            postMessage: window.iskraShell.postMessage,
            addEventListener(type, listener) {
                window.iskraShell.addEventListener(type, message => listener(structuredClone(message)));
            }
        };
    }
    window.iskraDesktop = true;
    window.iskraEndpoint = window.iskraEndpoint || '';
    window.iskraServer = !!window.iskraEndpoint;
    window.lampa_settings = {
        account_use: false,
        socket_use: false,
        geo: navigator.onLine,
        plugins_use: true,
        plugins_store: true,
        torrents_use: true,
        services: false
    };
    var store = window.localStorage;
    // Keep existing managed child profiles in the original parental-control flow.
    try {
        var legacy = JSON.parse(store.getItem('account') || '{}');
        if (legacy.token && legacy.profile && legacy.profile.child) window.lampa_settings.account_use = true;
    } catch (_) {}
    if (store.getItem('language') === null) {
        store.setItem('language', 'ru');
        if (store.getItem('tmdb_lang') === null) store.setItem('tmdb_lang', 'ru');
    }
    // Older profiles contain an automatically selected but empty Jackett endpoint.
    if (!store.getItem('local_search_v2')) {
        var provider = store.getItem('parser_torrent_type');
        if ((!provider || provider === 'jackett') && !store.getItem('jackett_url') &&
                !store.getItem('jackett_url_two') && !store.getItem('jackett_key') &&
                !store.getItem('jackett_key_two')) {
            store.setItem('parser_torrent_type', 'torrserver');
            if (!store.getItem('torrserver_search_type')) {
                store.setItem('torrserver_search_type', 'rutor');
            }
        }
        store.setItem('local_search_v2', '1');
    }
})();
