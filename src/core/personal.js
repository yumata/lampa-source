let status = false

function init(){
    if(window.iskraDesktop) return
    $.ajax({
        url: "./personal.lampa",
        dataType: 'text',
        success: ()=>{
            status = true
        }
    })
}

function confirm(){
    return status
}

export default {
    init,
    confirm
}
