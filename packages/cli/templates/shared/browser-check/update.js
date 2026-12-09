/* eslint-disable no-var, prefer-template, prefer-arrow-callback -- 此静态页由低版本浏览器直接执行。 */
;(function () {
  var messages = {
    zh: {
      text: {
        title: '请更新浏览器',
        instruction: '旧版浏览器可能缺少多项安全修复。请升级到最新稳定版，再重新打开此网站。',
        current: '当前检测到的版本',
        supported: '兼容版本与官方下载',
        minimum: '以下是进入本网站的最低版本要求，建议安装最新稳定版。',
        firefox: 'Firefox 建议使用 128 或以上版本，以满足界面样式的要求。',
        managed: '在内网或使用单位管理的设备？',
        contact: '请联系 IT 管理员，通过单位的软件中心获取批准的浏览器或系统更新。',
      },
      release: '{version} 系列稳定版发布于 {date}',
      notes: '发布记录',
      download: '官方下载',
      downloadBrowser: '下载 {name}',
      systemUpdate: '系统更新',
    },
    en: {
      text: {
        title: 'Update your browser',
        instruction: 'Older browsers may lack important security fixes. Install the latest stable release, then reopen this site.',
        current: 'Detected version',
        supported: 'Browser requirements and official downloads',
        minimum: 'These are the minimum versions to open this site. Install the latest stable release.',
        firefox: 'Use Firefox 128 or later for full stylesheet support.',
        managed: 'On an internal network or a managed device?',
        contact: 'Contact your IT administrator or use your organization’s software center for an approved browser or system update.',
      },
      release: 'Stable release {version} first shipped on {date}',
      notes: 'Release notes',
      download: 'Official download',
      downloadBrowser: 'Download {name}',
      systemUpdate: 'System update',
    },
    ja: {
      text: {
        title: 'ブラウザーを更新してください',
        instruction: '古いブラウザーには、重要なセキュリティ修正が適用されていない場合があります。最新の安定版に更新してから、このサイトを開き直してください。',
        current: '検出したバージョン',
        supported: '対応バージョンと公式ダウンロード',
        minimum: 'このサイトを開くために必要な最低バージョンです。最新の安定版をご利用ください。',
        firefox: '画面のスタイルを正しく表示するには、Firefox 128 以降を推奨します。',
        managed: '社内ネットワークまたは管理対象の端末をご利用ですか？',
        contact: 'IT 管理者に連絡し、組織のソフトウェアセンターから承認済みのブラウザーまたはシステム更新を入手してください。',
      },
      release: '安定版 {version} の初回公開日 {date}',
      notes: 'リリース情報',
      download: '公式ダウンロード',
      downloadBrowser: '{name} をダウンロード',
      systemUpdate: 'システムを更新',
    },
  }

  // 厂商的稳定版系列首发日期，不从 UA 推断补丁日期。日期参考 MDN BCD 8.1.12（CC0）。
  // https://github.com/mdn/browser-compat-data/tree/v8.1.12/browsers
  var appleDates = {
    '15.0': '2021-09-20',
    '15.1': '2021-10-25',
    '15.2': '2021-12-13',
    '15.3': '2022-01-26',
    '15.4': '2022-03-14',
    '15.5': '2022-05-16',
    '15.6': '2022-07-20',
    '16.0': '2022-09-12',
    '16.1': '2022-10-24',
    '16.2': '2022-12-13',
    '16.3': '2023-01-23',
  }
  var releaseDates = {
    chrome: {
      100: '2022-03-29',
      101: '2022-04-26',
      102: '2022-05-24',
      103: '2022-06-21',
      104: '2022-08-02',
      // Chrome 105 桌面稳定版首发公告。
      // https://chromereleases.googleblog.com/2022/08/stable-channel-update-for-desktop_30.html
      105: '2022-08-30',
      106: '2022-09-27',
      107: '2022-10-25',
      108: '2022-11-29',
      109: '2023-01-10',
      110: '2023-02-07',
    },
    edge: {
      100: '2022-04-01',
      101: '2022-04-28',
      102: '2022-05-31',
      103: '2022-06-23',
      104: '2022-08-05',
      105: '2022-09-01',
      106: '2022-10-03',
      107: '2022-10-27',
      108: '2022-12-05',
      109: '2023-01-12',
      110: '2023-02-09',
    },
    firefox: {
      102: '2022-06-28',
      103: '2022-07-26',
      104: '2022-08-23',
      105: '2022-09-20',
      106: '2022-10-18',
      107: '2022-11-15',
      108: '2022-12-13',
      109: '2023-01-17',
      110: '2023-02-14',
      111: '2023-03-14',
      112: '2023-04-11',
      113: '2023-05-09',
    },
    safari: appleDates,
    ios: appleDates,
  }

  var releaseNotes = {
    chrome: 'https://chromereleases.googleblog.com/',
    edge: 'https://learn.microsoft.com/en-us/deployedge/microsoft-edge-relnote-archive-stable-channel',
    firefox: 'https://www.mozilla.org/firefox/releases/',
    safari: 'https://developer.apple.com/documentation/safari-release-notes',
    ios: 'https://support.apple.com/en-us/100100',
  }

  function element(name) {
    return document.getElementById('browser-update-' + name)
  }

  function renderOptions(requirements, message) {
    var list = element('options')
    Object.keys(requirements).forEach(function (id) {
      var requirement = requirements[id]
      var item = document.createElement('li')
      var details = document.createElement('span')
      var name = document.createElement('strong')
      var minimum = document.createElement('span')
      var link = document.createElement('a')
      var action = id === 'safari' || id === 'ios'
        ? message.systemUpdate
        : message.download

      item.className = 'browser-option'
      item.setAttribute('data-browser', id)
      name.textContent = requirement.name
      minimum.className = 'browser-minimum'
      minimum.textContent = requirement.minimum + '+'
      details.appendChild(name)
      details.appendChild(minimum)

      link.href = requirement.download
      link.rel = 'noreferrer'
      link.textContent = action
      link.setAttribute('aria-label', requirement.name + ' · ' + action)
      item.appendChild(details)
      item.appendChild(link)
      list.appendChild(item)
    })
    element('choices').hidden = false
  }

  function renderDetected(browser, requirement, message) {
    var system = browser.id === 'safari' || browser.id === 'ios'
    var parts = browser.version.split('.')
    var series = system
      ? parts[0] + '.' + (parts[1] || '0')
      : parts[0]
    var date = releaseDates[browser.id][series]
    var time = element('date')
    var notes = element('notes')
    var help = element('help')

    element('version').textContent = requirement.name + ' ' + browser.version
    if (date) {
      time.dateTime = date
      time.textContent = message.release.replace('{version}', series).replace('{date}', date)
      time.hidden = false
    }

    notes.href = browser.id === 'chrome' && series === '109'
      ? 'https://chromereleases.googleblog.com/2023/01/stable-channel-update-for-desktop.html'
      : releaseNotes[browser.id]
    notes.textContent = message.notes

    help.href = requirement.download
    help.textContent = system
      ? message.systemUpdate
      : message.downloadBrowser.replace('{name}', requirement.name)
    element('detected').hidden = false
  }

  function renderPage(state) {
    var message = messages[state.language]
    document.documentElement.lang = state.language === 'zh'
      ? 'zh-CN'
      : state.language
    document.title = message.text.title
    Object.keys(message.text).forEach(function (name) {
      element(name).textContent = message.text[name]
    })

    renderOptions(state.requirements, message)
    if (state.browser)
      renderDetected(state.browser, state.requirements[state.browser.id], message)
  }

  if (window.haiBrowserUpdate)
    renderPage(window.haiBrowserUpdate)
})()
