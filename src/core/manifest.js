let object = {
    author: 'Yumata',
    github: 'https://github.com/yumata/lampa-source',
    css_version: '3.5.5',
    app_version: '3.5.5',
    cub_site: 'cub.best',
    apk_link_download: 'https://github.com/lampa-app/LAMPA/releases/download/v1.12.3/app-lite-release.apk'
}

let plugins = []

Object.defineProperty(object, 'app_digital', { get: ()=> parseInt(object.app_version.replace(/\./g,'')) })
Object.defineProperty(object, 'css_digital', { get: ()=> parseInt(object.css_version.replace(/\./g,'')) })

/**
 * Ссылка на сайт CUB, которая зависит от региона пользователя
 */
Object.defineProperty(object, 'cub_site', { 
    get: ()=> {
        return window.vpn_region == 'ru' ? 'cub.black' : 'cub.best'
    }
})

/**
 * Список подключенных плагинов
 */
Object.defineProperty(object, 'plugins', { 
    get: ()=> plugins,
    set: (plugin)=> {
        if(typeof plugin == 'object' && typeof plugin.type == 'string'){
            plugins.push(plugin)
        }
    }
})

/**
 * Ссылка на GitHub с файлами приложения
 */
Object.defineProperty(object, 'github_lampa', { 
    get: ()=> window.lampa_settings.fix_widget ? 'http://lampa.mx/' : 'https://yumata.github.io/lampa/',
    set: ()=> {}
})

/**
 * Старые зеркала, которые не используются больше, но могут быть полезны для обратной совместимости
 */
Object.defineProperty(object, 'old_mirrors', { 
    get: ()=> ['cub.red', 'cub.rip', 'standby.cub.red', 'kurwa-bober.ninja', 'nackhui.com'],
    set: ()=> {}
})

/**
 * Список актуальных зеркал
 */
Object.defineProperty(object, 'cub_mirrors', { 
    get: ()=> {
        let lampa = ['cub.best', 'cub.black', 'durex.monster', 'cubnotrip.top']
        let users = localStorage.getItem('cub_mirrors') || '[]'

        try {
            users = JSON.parse(users)
        } catch (e) {
            users = []
        }

        if(Object.prototype.toString.call( users ) === '[object Array]' && users.length){
            return lampa.concat(users)
        }

        return lampa
    },
    set: ()=> {}
})


/**
 * Список зеркал для сокета, вынесены отдельно, так как могут отличаться от обычных зеркал
 */
Object.defineProperty(object, 'soc_mirrors', { 
    get: ()=> ['cub.best', 'kurwa-bober.ninja', 'nackhui.com'],
    set: ()=> {}
})

/**
 * Текущее доменное имя, которое используется для работы с CUB
 */
Object.defineProperty(object, 'cub_domain', { 
    get: ()=> {
        let use = localStorage.getItem('cub_domain') || ''

        return object.cub_mirrors.indexOf(use) > -1 ? use : object.cub_mirrors[0]
    } 
})

/**
 * В меню разработчика закреплено одно зеркало, на другие не переключаемся.
 * Вместе с режимом разработчика закрепление выключается, иначе его негде было бы отменить
 */
Object.defineProperty(object, 'cub_mirror_fixed', { 
    get: ()=> localStorage.getItem('developer_enabled') == 'true' && localStorage.getItem('cub_mirror_mode') == 'fixed'
})

/**
 * Зеркала, на которые сейчас можно отправлять запросы
 */
Object.defineProperty(object, 'cub_mirrors_allowed', { 
    get: ()=> object.cub_mirror_fixed ? [object.cub_domain] : object.cub_mirrors
})

/**
 * Текущее живое зеркало с протоколом http|https
 */
Object.defineProperty(object, 'cub_alive', { 
    get: ()=> {
        return localStorage.getItem('cub_alive') || 'https://' + object.cub_domain
    } 
})

/**
 * Ссылка на сайт CUB
 */
Object.defineProperty(object, 'qr_site', { 
    get: ()=> {
        return object.cub_domain+'/img/other/qr-code-strong.png'
    } 
})

/**
 * Ссылка на QR для добавления устройства
 */
Object.defineProperty(object, 'qr_device_add', { 
    get: ()=> {
        return object.cub_domain+'/img/other/qr-add-device.png'
    } 
})

export default object