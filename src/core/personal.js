import NativeRequest from '../utils/native_request'

let status = false

function init(){
    // Ответ отключает рекламу, поэтому не через $.ajax: его плагины могут подменить
    NativeRequest.get('./personal.lampa', 10000, ()=>{
        status = true
    }, ()=>{})
}

function confirm(){
    return status
}

export default {
    init,
    confirm
}