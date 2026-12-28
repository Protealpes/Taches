export const isIPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
export const isAndroid = /Android/i.test(navigator.userAgent)
export const isPhone = isIPhone || isAndroid
