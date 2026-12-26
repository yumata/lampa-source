import Subscribe from '../utils/subscribe'
import Arrays from './arrays'
import Storage from '../core/storage/storage'
import Base64 from './base64'
import Noty from '../interaction/noty'
import Android from '../core/android'
import Lang from '../core/lang'
import Platform from '../core/platform'
import Manifest from '../core/manifest'
import Mirrors from '../core/mirrors'
import Hosts from '../core/hosts'
import Cache from './cache'
import Utils from './utils'

/**
 * Универсальный запрос
 * @example
 * let network = new Request()
 * network.get('https://site.com/api/method',function(data){console.log(data)},function(error){console.log(error)})
 * network.silent('https://site.com/api/method',function(data){console.log(data)},function(error){console.log(error)})
 * network.quiet('https://site.com/api/method',function(data){console.log(data)},function(error){console.log(error)})
 * network.last('https://site.com/api/method',function(data){console.log(data)},function(error){console.log(error)})
 * network.native('https://site.com/api/method',function(data){console.log(data)},function(error){console.log(error)})
 * network.timeout(10000) // установить таймаут для всех запросов
 * network.clear() // очистить все запросы
 * network.again() // повторить последний запрос
 * let last = network.latest() // вернуть обьект последненго запроса
 * let error_text = network.errorDecode(jqXHR, exception) // декодировать ошибку в запросе
 * let error_code = network.errorCode(jqXHR) // вернуть код ошибки
 * let error_json = network.errorJSON(jqXHR) // вернуть json ошибки
 * @returns {Request}
 */
function Request(){
    let listener = Subscribe();

    var _calls = []
    var _last

    var last_request

    let need = {
        timeout: 1000 * 30
    }

    this.timeout = function(time){
        need.timeout = time
    }

    /**
     * Видимый запрос
     * @param {String} url адрес
     * @param {Function} complete успешно
     * @param {Function} error ошибка
     * @param {Object} post_data данные для пост запроса
     */
    this.get = function(url, complete, error, post_data){
        clear()

        go({
            url: url,

            post_data: post_data,

            start: function(){
                listener.send('start');
            },
            before_complite: function(){
                listener.send('before_complite');
            },
            complite: function(data){
                if(complete) complete(data);
            },
            after_complite: function(){
                listener.send('after_complite');
            },
            before_error: function(){
                listener.send('before_error');
            },
            error: function(data){
                if(error) error(data);
            },
            after_error: function(){
                listener.send('after_error');
            },

            end: function(){
                listener.send('end');
            }
        })

    }

    /**
     * Тихий запрос, отработает в любом случае
     * @param {String} url адрес
     * @param {Function} complete успешно
     * @param {Function} error ошибка
     * @param {Object} post_data данные для пост запроса
     * @param {Object} params дополнительные параметры
     */
    this.quiet = function(url, complete, error, post_data, params){
        var add_params = {};

        if(params){
            add_params = params;
        }

        var data = {
            url: url,

            post_data: post_data,

            complite: function(data){
                if(complete) complete(data);
            },
            error: function(data){
                if(error) error(data);
            }
        }

        Arrays.extend(data, add_params, true);

        go(data);
    }

    /**
     * Бесшумный запрос, сработает прерывание при новом запросе
     * @param {String} url адрес
     * @param {Function} complete успешно
     * @param {Function} error ошибка
     * @param {Object} post_data данные для пост запроса
     * @param {Object} params дополнительные параметры
     */
    this.silent = function(url, complete, error, post_data, params){
        var add_params = {};

        if(params){
            add_params = params;
        }

        var call = {
            url: url,
            complete: complete,
            error: error
        }

        _calls.push(call)

        var data = {
            url: url,

            post_data: post_data,

            complite: function(data){
                if(_calls.indexOf(call) !== -1 && call.complete) call.complete(data);
            },
            error: function(data){
                if(_calls.indexOf(call) !== -1 && call.error) call.error(data);
            },

            end: function(){
                listener.send('end')
            }
        }

        Arrays.extend(data, add_params, true);
        
        go(data)
    }

    /**
     * Отработать только последний запрос в стеке
     * @param {String} url адрес
     * @param {Function} complete успешно
     * @param {Function} error ошибка
     * @param {Object} post_data данные для пост запроса
     */
    this.last = function(url, complete, error, post_data){
        var call = {
            url: url,
            complete: complete,
            error: error
        }

        _last = call;

        go({
            url: url,

            post_data: post_data,

            complite: function(data){
                if(_last && _last.complete) _last.complete(data);
            },
            error: function(data){
                if(_last && _last.error) _last.error(data);
            },

            end: function(){
                dispatchEvent({type: 'load:end'});
            }
        })
    }

    this.native = function(url, complete, error, post_data, params){
        var add_params = {};

        if(params){
            add_params = params;
        }

        var call = {
            url: url,
            complete: complete,
            error: error
        }

        _calls.push(call)

        var data = {
            url: url,

            post_data: post_data,

            complite: function(data){
                if(_calls.indexOf(call) !== -1 && call.complete) call.complete(data);
            },
            error: function(data){
                if(_calls.indexOf(call) !== -1 && call.error) call.error(data);
            },

            end: function(){
                listener.send('end')
            }
        }

        Arrays.extend(data, add_params, true);

        native(data)
    }

    /**
     * Очистить все запросы
     */
    this.clear = function(){
        _calls = [];
    }

    /**
     * Повторить запрос
     * @param {Object} custom 
     */
    this.again = function(custom){
        if(custom || last_request){
            go(custom || last_request);
        }
    }

    /**
     * Вернуть обьект последненго запроса
     * @returns Object
     */
    this.latest = function(){
        return last_request;
    }

    /**
     * Декодировать ошибку в запросе
     * @param {Object} jqXHR 
     * @param {String} exception 
     * @returns String
     */
    this.errorDecode = function(jqXHR, exception){
        return errorDecode(jqXHR, exception)
    }

    this.errorCode = function(jqXHR){
        return errorCode(jqXHR)
    }

    this.errorJSON = function(jqXHR){
        return errorJSON(jqXHR)
    }

    function errorDecode(jqXHR, exception){
        if(!Arrays.isObject(jqXHR)) return Lang.translate('network_error')

        let msg = '';
        let txt = jqXHR.responseText || jqXHR.message || jqXHR.status || '';

        if (jqXHR.status === 0 && exception !== 'timeout') {
            msg = Lang.translate('network_noconnect')
        }
        else if(jqXHR.responseJSON && jqXHR.responseJSON.code){
            msg = Lang.translate('network_500').replace('500',jqXHR.responseJSON.code) + (jqXHR.responseJSON.text ? ' [' + jqXHR.responseJSON.text + ']' : '')
        } else if (jqXHR.status == 404) {
            msg = Lang.translate('network_404')
        } else if (jqXHR.status == 401) {
            msg = Lang.translate('network_401')
        } else if (jqXHR.status == 500) {
            msg = Lang.translate('network_500')
        } else if (exception === 'parsererror') {
            msg = Lang.translate('network_parsererror')
        } else if (exception === 'timeout') {
            msg = Lang.translate('network_timeout');
        } else if (exception === 'abort') {
            msg = Lang.translate('network_abort');
        } else if (exception === 'custom') {
            msg = jqXHR.responseText;
        } else {
            msg = Lang.translate('network_error') + (txt ? ': ' + txt : '');
        }

        return msg;
    }

    function errorCode(jqXHR){
        return jqXHR && jqXHR.responseJSON ? jqXHR.responseJSON.code : jqXHR ? jqXHR.status : 404
    }

    function errorJSON(jqXHR){
        return jqXHR && jqXHR.responseJSON ? jqXHR.responseJSON : {
            code: jqXHR ? jqXHR.status : 404,
            text: jqXHR ? jqXHR.responseText || jqXHR.message || Lang.translate('network_404') : Lang.translate('network_404')
        }
    }

    function go(params){
        params.url = params.url || 'no url'

        let link  = Hosts.parse(params.url)
        let retry = false

        if(link){
            params.url = aliveProtocol(params.url, link)

            // Если текущее зеркало на паузе, сразу начинаем с рабочего
            let mirror = Hosts.pick(params.url)
            let tried  = [mirror]

            params.url = moveTo(params.url, mirror)

            /**
             * Повторить запрос на другом зеркале
             * @param {boolean} only_free не ждать зеркала на паузе, когда есть что отдать из кеша
             * @returns {boolean} false, если пробовать больше нечего
             */
            retry = function(only_free){
                let next = Hosts.pick(params.url, tried, only_free)

                if(!next) return false

                console.log('Request','try next mirror for:', params.url, 'next mirror:', next)

                tried.push(next)

                params.url = moveTo(params.url, next)

                request(params, retry)

                return true
            }
        }

        request(params, retry)
    }

    function moveTo(url, mirror){
        url = Hosts.replace(url, mirror)

        return aliveProtocol(url, Hosts.parse(url))
    }

    /**
     * Поставить протокол, по которому отвечает живое зеркало
     */
    function aliveProtocol(url, link){
        let alive = Manifest.cub_alive.split('://')

        if(link.mirror != Manifest.cub_domain || alive[1] != link.mirror) return url

        // HTTP выбирается, когда по HTTPS не ответило ни одно зеркало, значит и поддомены по HTTPS недоступны
        if(!link.sub || (alive[0] == 'http' && window.location.protocol != 'https:')) return url.replace(/^https?/i, alive[0])

        return url
    }

    /**
     * Не ответило само зеркало: нет связи, ошибка прокси или страница-заглушка вместо ответа.
     * Ошибки, которые вернул сервер CUB (нет входа, не найдено, лимит), сюда не относятся — на другом зеркале будет то же.
     */
    function isMirrorFailure(jqXHR, exception){
        if(exception === 'abort' || jqXHR.empty_answer) return false

        let code = jqXHR.status || 0

        if(code < 400) return true

        if(code < 500 && code != 403 && code != 451) return false

        try{
            let json = JSON.parse(jqXHR.responseText)

            return !json || typeof json !== 'object'
        }
        catch(e){
            return true
        }
    }

    function cacheGet(params, callback) {
        if(params.cache && params.cache.life > 0 && Storage.field('request_caching')) {
            Cache.getData('other', cacheName(params), -1, true).then((result)=>{
                if (result) {
                    if(Date.now() < result.time + (params.cache.life * 1000 * 60)) callback(result.value, result.value)
                    else callback(null, result.value)
                } 
                else callback(null, null)
            }).catch(e=>{
                callback(null, null)
            })
        }
        else callback(null, null)
    }

    function cacheSet(params, data) {
        Cache.rewriteData('other', cacheName(params), data).catch(e=>{})
    }

    function cacheName(params) {
        let url = params.url || ''

        // убираем зеркало из урла, что бы не было дублей в кеше
        Manifest.cub_mirrors.forEach(mirror=>{
            url = url.replace(mirror, '')
        })

        url = url.replace(/https?:\/\//i, '')

        return 'request_[' + url + '][' + JSON.stringify(params.post_data || {}) + (params.dataType || 'json') + Storage.field('tmdb_lang') + ']'
    }


    /**
     * Сделать запрос
     * @param {Object} params 
     * @param {Function|boolean} retry повторить на другом зеркале, false — запрос не к CUB
     */
    function request(params, retry = false){
        Lampa.Listener.send('request_before', {params});

        let start_time = Date.now()
        let cache_old  = false

        var error = function(jqXHR, exception){
            let failure = retry && isMirrorFailure(jqXHR, exception)

            if(retry){
                if(failure) Hosts.fail(params.url)
                else if(exception !== 'abort') Hosts.success(params.url)
            }

            if(params.attempts && params.attempts > 0){
                params.attempts--

                console.log('Request','attempt left:', params.attempts, 'for', params.url)

                return go(params)
            }

            // Ответ 5xx мог прийти уже после записи данных, поэтому такой POST не повторяем
            let can_retry = failure && !(params.post_data && jqXHR.status >= 400)

            // Если есть старый кеш и рабочих зеркал не осталось, отдаем его
            if(cache_old){
                if(can_retry && retry(true)) return

                console.log('Request','use old cache for:', params.url, 'key:', cacheName(params))

                return success(cache_old, true)
            }

            jqXHR.decode_error = errorDecode(jqXHR, exception);
            jqXHR.decode_code  = errorCode(jqXHR);

            params.url = params.url || 'no url';

            Lampa.Listener.send('request_error', {params, error: jqXHR, exception});

            let end_time = Date.now() - start_time
            let time = end_time > 1000 ? Math.round(end_time / 1000) + 's' : end_time + 'ms'

            jqXHR.error_time = time
            
            console.log('Request',params.post_data ? 'POST' : 'GET','time:',time,'error of '+params.url+' :', errorDecode(jqXHR, exception));

            if(can_retry && retry()) return

            if(params.before_error) params.before_error(jqXHR, exception);

            if(params.error) params.error(jqXHR, exception);

            if(params.after_error) params.after_error(jqXHR, exception);

            if(params.end) params.end();
        }

        if(typeof params.url !== 'string' || !params.url) return error({status: 404}, '')

        listener.send('go');

        last_request = params;

        if(params.start) params.start();

        let success = function(data, fromcache = false){
            if(retry && !fromcache) Hosts.success(params.url)

            function sendSuccess(send_data){
                if(params.cache && params.cache.life > 0 && !fromcache) {
                    cacheSet(params, send_data)
                }

                if(params.before_complite) params.before_complite(send_data)

                if(params.complite){
                    try{
                        params.complite(send_data)
                    }
                    catch(e){
                        console.error('Request','complete error:', e.message + "\n\n" + e.stack)

                        Noty.show('Error: ' + (e.error || e).message + '<br><br>' + (e.error && e.error.stack ? e.error.stack : e.stack || '').split("\n").join('<br>'))
                    }
                } 

                if(params.after_complite) params.after_complite(send_data)

                if(params.end) params.end()
            }

            let abort_called = false

            Lampa.Listener.send('request_secuses', {params, data, abort: ()=>{
                abort_called = true

                return sendSuccess
            }})

            if(!abort_called) sendSuccess(data)
        }

        let datatype = params.dataType || 'json';
        let timeout  = !Mirrors.connected() && params.url.indexOf(Manifest.cub_domain) >= 0 ? 2000 : params.timeout || need.timeout;

        let data = {
            dataType: datatype,
            url: params.url,
            timeout: timeout,
            crossDomain: true,
            success: (data) => {
                if(datatype == 'json' && !data) error({status: 500, empty_answer: true})
                else success(data);
            },
            error: error,
            beforeSend: (xhr) => {
                let use = !window.iskraDesktop && Storage.field('torrserver_auth')
				let srv = Storage.get(Storage.field('torrserver_use_link') == 'two' ? 'torrserver_url_two' : 'torrserver_url')

				if(use && srv && params.url.indexOf(srv) >= 0){
                    let authorization = "Basic " + Base64.encode(Storage.get('torrserver_login')+':'+Storage.value('torrserver_password'))

                    xhr.setRequestHeader("Authorization", authorization)
                } 

                if(params.beforeSend){
                    xhr.setRequestHeader(params.beforeSend.name, params.beforeSend.value)
                }
            }
        }

        if(params.withCredentials){
            data.xhrFields = {
                withCredentials: true
            }
        }

        if(params.post_data){ 
            data.type = 'POST';
            data.data = params.post_data;
        }

        if(params.type) data.type = params.type;

        if(params.headers){
            data.headers = params.headers
        }

        cacheGet(params, (cached, old)=>{
            // Запомнить что есть старый кеш на случай ошибки что бы отдать его
            cache_old = old

            if(cached){
                success(cached, true)
            }
            else{
                $.ajax(data);
            }
        })
        

        need.timeout  = 1000 * 30;
    }

    /**
     * Сделать нативный Android запрос
     * @param {Object} params 
     */
    function android_go(params){
        Lampa.Listener.send('request_before', {params});

        let start_time = Date.now()
        
        var error = function(jqXHR, exception){
            Lampa.Listener.send('request_error', {params, error: jqXHR})

            let end_time = Date.now() - start_time
            let time = end_time > 1000 ? Math.round(end_time / 1000) + 's' : end_time + 'ms'

            console.log('Request',params.post_data ? 'POST' : 'GET','time:',time,'error of '+params.url+' :', errorDecode(jqXHR, exception));

            if(params.before_error) params.before_error(jqXHR, exception);

            if(params.error) params.error(jqXHR, exception);

            if(params.after_error) params.after_error(jqXHR, exception);

            if(params.end) params.end();
        }

        if(typeof params.url !== 'string' || !params.url) return error({status: 404}, '')

        listener.send('go');

        last_request = params;

        if(params.start) params.start();

        var success = function(data){
            Lampa.Listener.send('request_secuses', {params, data});

            if(params.before_complite) params.before_complite(data);

            if(params.complite){
                try{
                    params.complite(data);
                }
                catch(e){
                    console.error('Request','complete error:', e.message + "\n\n" + e.stack);

                    Noty.show('Error: ' + (e.error || e).message + '<br><br>' + (e.error && e.error.stack ? e.error.stack : e.stack || '').split("\n").join('<br>'))
                }
            } 

            if(params.after_complite) params.after_complite(data);

            if(params.end) params.end();
        }

        params.timeout = !Mirrors.connected() && params.url.indexOf(Manifest.cub_domain) >= 0 ? 3000 : params.timeout || need.timeout;

        Android.httpReq(params, {complite: success, error: error})

        need.timeout  = 1000 * 30;
    }

    function native(params){
        if(Platform.is('android')) android_go(params)
        else go(params)
    }
}

export default Request