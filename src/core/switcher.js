import DeviceInput from '../interaction/device_input'

/**
 * Повторить событие мыши на другом элементе
 * @param {string} name - имя события
 * @param {MouseEvent} e - исходное событие
 * @param {Element} target - элемент, который должен его получить
 * @returns {void}
 */
function forward(name, e, target){
    let event = document.createEvent('MouseEvents')

    event.initMouseEvent(name, true, true, window, e.detail, e.screenX, e.screenY, e.clientX, e.clientY, e.ctrlKey, e.altKey, e.shiftKey, e.metaKey, e.button, null)

    target.dispatchEvent(event)
}

function init() {
    let keyboard_mode = false
    let missed        = null

    // Style to disable hover effects
    let style = document.createElement("style")
        style.innerHTML = "* { pointer-events: none !important; }"

    // Disable hover on any keyboard event
    document.addEventListener("keydown", (event) => {
        let tagName = ''

		try{
			tagName = event.target.tagName.toLowerCase()
		}
		catch(e){}
		
        if (!keyboard_mode && !(tagName == "input" || tagName == "textarea")) {
            console.log('HoverSwitcher','Keyboard moved, disabling pointer events')

            keyboard_mode = true

            document.head.appendChild(style)
        }
    })

    function mouse(){
        if (keyboard_mode) {
            console.log('HoverSwitcher', 'Mouse moved, enabling pointer events')

            keyboard_mode = false

            document.head.removeChild(style)
        }
    }

    // Re-enable hover on mouse movement or touch
    document.addEventListener("mousemove", mouse)
    document.addEventListener("touchmove", mouse)
    document.addEventListener("touchstart", mouse)

    // Нажали, не сдвинув мышь: браузер отдал нажатие <html>, а не элементу под курсором — передаём его сами
    document.addEventListener("mousedown", (e) => {
        missed = null

        // Сразу после кнопки пульта некоторые телевизоры сами присылают клик, его пропускаем
        if (!keyboard_mode || !DeviceInput.canClick(e)) return

        mouse()

        let target = document.elementFromPoint(e.clientX, e.clientY)

        if (target) forward("mousedown", e, target)

        // Запоминаем после передачи: переданное событие тоже проходит через этот обработчик
        missed = target
    })

    document.addEventListener("click", (e) => {
        let target = missed

        missed = null

        // Если под курсором уже другой элемент (например, окно закрылось по нажатию), клик не нужен
        if (target && e.target === document.documentElement && document.elementFromPoint(e.clientX, e.clientY) === target) forward("click", e, target)
    })
}   

export default {
    init
}