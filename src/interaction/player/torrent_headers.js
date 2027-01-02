import Base64 from '../../utils/base64'
import Storage from '../../core/storage/storage'
import Utils from '../../utils/utils'

// Only scoped requests to the configured HTTPS endpoint can carry credentials.
export function torrentHeaders(url, server, storage=Storage){
    if(!server || !storage.field('torrserver_auth')) return {}
    const slot = storage.field('torrserver_use_link') === 'two' ? 'torrserver_url_two' : 'torrserver_url'
    const configured = storage.get(slot)
    if(!configured) return {}
    const base = new URL(server.replace(/\/+$/,'')+'/')
    if(base.href !== new URL(Utils.checkEmptyUrl(configured).replace(/\/+$/,'')+'/').href) return {}
    const target = new URL(url)
    if(base.protocol !== 'https:' || target.origin !== base.origin ||
        !target.pathname.startsWith(base.pathname) || target.username || target.password) return {}
    return {Authorization:'Basic '+Base64.encode(storage.get('torrserver_login')+':'+storage.value('torrserver_password'))}
}
