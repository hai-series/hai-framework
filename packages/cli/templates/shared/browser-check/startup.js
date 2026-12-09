/* eslint-disable no-var, object-shorthand, prefer-template -- 此脚本须在低版本浏览器中直接执行，使用 ES5 语法。 */
;(function () {
  var agent = navigator.userAgent
  var root = document.documentElement
  var location = window.location

  // 启动检测与升级页共用最低版本。iOS 和 iPadOS 先按系统版本判断。
  var requirements = {
    chrome: { name: 'Google Chrome', minimum: '111', download: 'https://www.google.com/chrome/' },
    edge: { name: 'Microsoft Edge', minimum: '111', download: 'https://www.microsoft.com/en-us/edge/download' },
    firefox: { name: 'Firefox', minimum: '114', download: 'https://www.mozilla.org/firefox/new/' },
    safari: { name: 'Safari', minimum: '16.4', download: 'https://support.apple.com/en-us/102665' },
    ios: { name: 'iOS / iPadOS', minimum: '16.4', download: 'https://support.apple.com/en-us/102665' },
  }

  var browser = getOutdatedBrowser()
  var updatePage = root.hasAttribute('data-hai-browser-update')
  var preferredLanguage = updatePage
    ? location.hash.slice(1)
    : root.lang
  var language = getLanguage(preferredLanguage) || getLanguage(navigator.language) || 'en'

  if (updatePage) {
    // 入口只执行检测，独立升级页另外载入发布记录和说明。
    window.haiBrowserUpdate = { browser: browser, language: language, requirements: requirements }
  }
  else if (browser) {
    openUpdatePage(language)
  }

  function getOutdatedBrowser() {
    var version = /\b(?:CPU (?:iPhone )?OS|iPhone OS) (\d+_\d+(?:_\d+)?)/.exec(agent)
    if (version && /\b(?:iPhone|iPad|iPod)\b/.test(agent)) {
      return outdated('ios', version)
    }
    version = /\b(?:EdgA?|Edge)\/(\d+(?:\.\d+)*)/.exec(agent)
    if (version) {
      return outdated('edge', version)
    }
    version = /\bFirefox\/(\d+(?:\.\d+)*)/.exec(agent)
    if (version) {
      return outdated('firefox', version)
    }
    version = /\bChrome\/(\d+(?:\.\d+)*)/.exec(agent)
    if (version) {
      if (/\b(?:wv|OPR\/|SamsungBrowser\/|Vivaldi\/|YaBrowser\/|HeadlessChrome\/)/.test(agent))
        return null
      return outdated('chrome', version)
    }
    version = /\bVersion\/(\d+(?:\.\d+)*)/.exec(agent)
    if (version && /\bSafari\//.test(agent)) {
      return outdated('safari', version)
    }
    return null
  }

  function outdated(id, match) {
    var version = match[1].replace(/_/g, '.')
    var parts = version.split('.')
    var minimum = requirements[id].minimum.split('.')
    var currentMajor = Number(parts[0])
    var currentMinor = Number(parts[1] || 0)
    var minimumMajor = Number(minimum[0])
    var minimumMinor = Number(minimum[1] || 0)
    if (currentMajor > minimumMajor || (currentMajor === minimumMajor && currentMinor >= minimumMinor))
      return null
    return { id: id, version: version }
  }

  function getLanguage(value) {
    var language = (value || '').toLowerCase().split(/[-_]/)[0]
    return language === 'zh' || language === 'ja' || language === 'en'
      ? language
      : ''
  }

  function openUpdatePage(language) {
    // 以静态脚本地址为基准，保留发布目录。仅传语言，不把原页面地址写到升级页。
    var script = document.getElementById('hai-browser-startup')
    location.replace(script.src.replace(/\/startup\.js$/, '/update.html') + '#' + language)
  }
})()
