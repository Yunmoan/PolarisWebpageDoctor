(function (window, document) {
  'use strict';

  var navigator = window.navigator;
  var script = document.createElement('script');
  var moduleScripts = 'noModule' in script;
  // Legacy engines (IE11 or older WebViews) get shorter waits so a failing probe cannot stall the run.
  var legacy = !window.JSON || !window.addEventListener || !moduleScripts;
  var ie = /Trident\/|MSIE /.test(navigator.userAgent) || !!(window.MSInputMethodContext && document.documentMode);
  var ieNote = '当前为 Internet Explorer，已跳过依赖现代接口的检测项；升级到受支持的浏览器后可重新诊断。';
  var groups = [
    { id: 'environment', label: '浏览器详情', icon: 'monitor', collect: environment },
    { id: 'network', label: '连接与资源', icon: 'globe', collect: network },
    { id: 'rendering', label: '页面渲染', icon: 'browser', collect: rendering },
    { id: 'runtime', label: '脚本执行', icon: 'code', collect: runtime },
    { id: 'graphics', label: '图形与媒体', icon: 'image', collect: graphics },
    { id: 'platform', label: '存储与平台接口', icon: 'hard-drives', collect: platform }
  ];
  var probePath = './assets/checks/';
  var serial = 0;
  var timeout = legacy ? 2600 : 4200;

  function clock() {
    return window.performance && window.performance.now ? window.performance.now() : new Date().getTime();
  }

  function listed(value) { return value === undefined || value === null || value === '' ? '未提供' : String(value); }
  function yesNo(value) { return value === undefined ? '未提供' : (value ? '是' : '否'); }
  function count(value) { return typeof value === 'number' && isFinite(value) ? String(value) : '未提供'; }
  function errorName(error) { return error && error.name ? String(error.name).slice(0, 60) : 'Error'; }
  function result(status, detail) { return { status: status, detail: detail }; }
  function info(detail) { return result('info', detail); }
  function missing(detail) { return result('unsupported', detail); }
  function check(ok, success, failure) { return ok ? result('pass', success) : result('warn', failure); }
  function has(value) { return typeof value !== 'undefined'; }
  function supports(name, value) { return !!(window.CSS && CSS.supports && CSS.supports(name, value)); }
  function bytes(value) {
    if (value === 0) return '0 B';
    if (typeof value !== 'number' || !isFinite(value) || value < 0) return '未提供';
    if (value < 1024) return Math.round(value * 10) / 10 + ' B';
    if (value < 1048576) return Math.round(value / 1024) + ' KB';
    return Math.round(value / 10485.76) / 100 + ' MB';
  }

  function api(names, root) {
    var present = [], absent = [];
    for (var i = 0; i < names.length; i++) {
      (has(root[names[i]]) ? present : absent).push(names[i]);
    }
    return info('可见：' + (present.join('、') || '无') + '；未提供：' + (absent.join('、') || '无'));
  }

  function browserIdentity(ua) {
    var rules = [
      ['Microsoft Edge', /(?:Edg|EdgA|EdgiOS|Edge)\/([\d.]+)/], ['Opera', /(?:OPR|OPT)\/([\d.]+)/],
      ['Samsung Internet', /SamsungBrowser\/([\d.]+)/], ['Firefox', /(?:Firefox|FxiOS)\/([\d.]+)/],
      ['Internet Explorer', /(?:MSIE |Trident\/.*rv:)([\d.]+)/],
      ['Headless Chrome', /HeadlessChrome\/([\d.]+)/], ['Chrome', /(?:Chrome|CriOS)\/([\d.]+)/],
      ['Safari', /Version\/([\d.]+).*Safari\//]
    ];
    var browser = 'UA 未报告可识别的产品与版本';
    for (var i = 0; i < rules.length; i++) {
      var version = rules[i][1].exec(ua);
      if (!version) continue;
      browser = rules[i][0] + ' ' + version[1];
      if (rules[i][0] === 'Chrome' && /\bwv\b/.test(ua)) browser = 'Android WebView · Chromium ' + version[1];
      break;
    }
    var engine = /Trident\//.test(ua) ? 'Trident' : /Edge\//.test(ua) ? 'EdgeHTML' :
      /Gecko\/\d/.test(ua) ? 'Gecko' : /(?:iPhone|iPad|iPod).*AppleWebKit\//.test(ua) ? 'WebKit' :
      /(?:Chrome|Chromium|HeadlessChrome)\//.test(ua) ? 'Blink' : /AppleWebKit\//.test(ua) ? 'WebKit' : '';
    return browser + (engine ? ' · ' + engine : '') + '（UA 推断）';
  }

  function systemIdentity(ua) {
    var match = /Android\s+([\d.]+)/.exec(ua);
    if (match) return 'Android ' + match[1];
    match = /(?:CPU(?: iPhone)? OS|iPhone OS)\s+([\d_]+)/.exec(ua);
    if (match) return (ua.indexOf('iPad') !== -1 ? 'iPadOS ' : 'iOS ') + match[1].replace(/_/g, '.');
    match = /Windows NT\s+([\d.]+)/.exec(ua);
    if (match) return 'Windows · UA 报告 NT ' + match[1];
    match = /Mac OS X\s+([\d_.]+)/.exec(ua);
    if (match) return 'macOS · UA 报告 ' + match[1].replace(/_/g, '.');
    return /CrOS\b/.test(ua) ? 'ChromeOS' : /Linux\b/.test(ua) ? 'Linux' : listed(navigator.platform);
  }

  function mediaState() {
    if (!window.matchMedia) return info('未提供 matchMedia');
    var items = [['深色外观', '(prefers-color-scheme: dark)'], ['减少动态效果', '(prefers-reduced-motion: reduce)'],
      ['高对比度偏好', '(prefers-contrast: more)'], ['强制颜色模式', '(forced-colors: active)'],
      ['可悬停指针', '(hover: hover)'], ['精细指针', '(pointer: fine)'], ['横屏', '(orientation: landscape)']];
    var labels = [];
    for (var i = 0; i < items.length; i++) labels.push(items[i][0] + '：' + yesNo(window.matchMedia(items[i][1]).matches));
    return info(labels.join(' · '));
  }

  function environment(add, later) {
    var ua = navigator.userAgent || '';
    add('browser-identity', '浏览器、版本与引擎', function () { return info(browserIdentity(ua)); });
    add('system-identity', '操作系统', function () { return info(systemIdentity(ua)); });
    add('viewport', '视口与缩放', function () {
      var root = document.documentElement;
      var visual = window.visualViewport;
      return info(root.clientWidth + ' × ' + root.clientHeight + ' CSS px · DPR ' + listed(window.devicePixelRatio) +
        (visual ? ' · 可视视口 ' + Math.round(visual.width) + ' × ' + Math.round(visual.height) + ' · 缩放 ' + visual.scale : ''));
    });
    add('client-hints', '浏览器提示信息', function () {
      var hints = navigator.userAgentData;
      if (!hints) return info('未提供 User-Agent Client Hints');
      var brands = [];
      for (var i = 0; i < hints.brands.length; i++) brands.push(hints.brands[i].brand + ' ' + hints.brands[i].version);
      return info(brands.join(' / ') + ' · ' + listed(hints.platform) + ' · 移动设备：' + yesNo(hints.mobile));
    });
    later('client-versions', '浏览器与系统版本提示', function (done) {
      var hints = navigator.userAgentData;
      if (!hints || !hints.getHighEntropyValues) { done(info('未提供细化的版本提示')); return; }
      hints.getHighEntropyValues(['fullVersionList', 'platformVersion', 'architecture', 'bitness']).then(function (values) {
        var versions = (values.fullVersionList || []).map(function (brand) { return brand.brand + ' ' + brand.version; });
        done(info((versions.join(' / ') || '未提供浏览器版本') + ' · 系统版本 ' + listed(values.platformVersion) +
          ' · 架构 ' + listed(values.architecture) + ' · 位数 ' + listed(values.bitness)));
      }, function () { done(info('当前上下文未返回细化的版本提示')); });
    });
    add('display-mode', '页面上下文', function () {
      return info(window.location.protocol + ' · 安全上下文：' + yesNo(window.isSecureContext) +
        ' · iframe：' + yesNo(window.self !== window.top) + ' · ' + listed(document.compatMode) +
        ' · ' + listed(document.characterSet || document.charset));
    });
    add('color-gamut', '显示色域与动态范围', function () {
      if (!window.matchMedia) return info('未提供 matchMedia');
      function media(query) { return yesNo(window.matchMedia(query).matches); }
      return info('P3 色域：' + media('(color-gamut: p3)') + ' · Rec.2020：' + media('(color-gamut: rec2020)') +
        ' · HDR：' + media('(dynamic-range: high)') + ' · 视频动态范围：' + media('(video-dynamic-range: high)'));
    });
    add('webview-signals', '内嵌浏览器标志', function () {
      var signals = [];
      if (/(?:; wv\)|\bwv\b)/i.test(navigator.userAgent)) signals.push('Android WebView UA');
      if (window.chrome && window.chrome.webview) signals.push('WebView2 桥接接口');
      if (window.webkit && window.webkit.messageHandlers) signals.push('WebKit 消息桥接接口');
      if (window.external && typeof window.external.Notify === 'string') signals.push('Windows 运行时 WebView 桥接接口');
      return info(signals.length ? signals.join(' · ') : '未观察到已知标志');
    });
    add('screen', '屏幕与输入', function () {
      var screen = window.screen;
      return info(screen.width + ' × ' + screen.height + ' CSS px · 可用 ' + screen.availWidth + ' × ' + screen.availHeight +
        ' · ' + screen.colorDepth + ' bit · 触点 ' + listed(navigator.maxTouchPoints || navigator.msMaxTouchPoints || 0));
    });
    add('platform-info', '平台与硬件', function () {
      return info(listed(navigator.platform) + ' · 逻辑核心 ' + count(navigator.hardwareConcurrency) +
        ' · 设备内存（近似）' + listed(navigator.deviceMemory) + (navigator.deviceMemory ? ' GiB' : ''));
    });
    add('locale', '语言与时区', function () {
      var timezone = (window.Intl && Intl.DateTimeFormat) ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined;
      return info(listed(navigator.languages ? navigator.languages.join(', ') : navigator.language || navigator.userLanguage) +
        ' · ' + listed(timezone) + ' · UTC 偏移 ' + (-new Date().getTimezoneOffset()) + ' 分钟');
    });
    add('media-preferences', '系统显示偏好', mediaState);
    add('ua', '完整 User-Agent', function () { return info(listed(ua)); });
  }

  // CSP violations observed during one run, used to explain failed script probes.
  var violations = [];

  function blockedByPolicy(name, since) {
    for (var i = since; i < violations.length; i++) {
      if (violations[i].name.indexOf(name) !== -1) return true;
    }
    return false;
  }

  function scriptProbe(name, module, expected, token, done) {
    if (module && !moduleScripts) { done(missing('未检测到原生模块入口支持')); return; }
    if (ie) { done(missing(ieNote)); return; }
    var started = violations.length;
    var script = document.createElement('script');
    var key = '__wd_' + name;
    var fileName = name + '.js';
    window[key] = undefined;
    var timer = window.setTimeout(function () { finish(result('warn', '等待脚本执行超时')); }, timeout);
    function finish(outcome) {
      window.clearTimeout(timer);
      script.onload = script.onerror = null;
      if (script.parentNode) script.parentNode.removeChild(script);
      try { delete window[key]; } catch (error) { window[key] = undefined; }
      done(outcome);
    }
    // Distinguish a missing file, a security policy block and a syntax rejection.
    function explain(fallback) {
      if (blockedByPolicy(name, started)) {
        finish(result('warn', '探针脚本被执行策略（CSP script-src）拦截，无法判断引擎对“' + expected + '”的支持'));
        return;
      }
      if (!window.XMLHttpRequest) { finish(result('warn', fallback)); return; }
      var request = new XMLHttpRequest();
      request.open('GET', probePath + fileName + '?check=' + token, true);
      request.timeout = 2000;
      request.onload = function () {
        if (request.status >= 200 && request.status < 300) {
          finish(result('warn', '探针脚本已下载但未被执行，通常是浏览器安全策略或扩展拦截了脚本'));
        } else if (request.status === 404 || request.status === 403) {
          finish(missing('探针脚本不可用（HTTP ' + request.status + '），无法判断引擎支持情况'));
        } else {
          finish(result('warn', fallback));
        }
      };
      request.onerror = request.ontimeout = function () { finish(missing('探针脚本无法获取，可能被网络或站点策略阻止')); };
      try { request.send(); } catch (error) { finish(result('warn', fallback)); }
    }
    if (module) script.type = 'module';
    script.onload = function () {
      window.clearTimeout(timer);
      timer = window.setTimeout(function () {
        if (window[key] === name) finish(check(true, expected, expected));
        else finish(result('warn', '探针脚本已加载，但引擎未产生预期结果；可能是不支持该语法，或执行被安全策略阻止'));
      }, 30);
    };
    script.onerror = function () { explain('探针脚本加载失败'); };
    script.src = probePath + fileName + '?run=' + token;
    document.head.appendChild(script);
  }

  function syntaxProbes(token) {
    var probes = [
      ['async-functions', 'ES2017 async / await', 'async/await 函数执行成功', '引擎无法解析 async / await 函数'],
      ['private-fields', 'ES2022 类私有成员', '类私有字段与静态初始化块执行成功', '引擎不支持类私有字段或静态初始化块'],
      ['regexp-v', 'ES2024 正则 v 标志', '带 v 标志的 Unicode 集合正则执行成功', '引擎不支持正则 v 标志']
    ];
    return function (add, later) {
      for (var i = 0; i < probes.length; i++) {
        (function (id, label, pass, fail) {
          if (id === 'async-functions' && legacy && /Trident\//.test(navigator.userAgent)) {
            add(id, label, function () { return missing(fail); });
            return;
          }
          later(id, label, function (done) { scriptProbe(id, false, pass, token, done); });
        }(probes[i][0], probes[i][1], probes[i][2], probes[i][3]));
      }
    };
  }

  function runtime(add, later, token) {
    var thrown = false;
    try {
      var thrower = new Function('return function (a) { return a.constructor.constructor("return typeof globalThis")(); };')();
      var lexical = new Function('try { return typeof globalThis; } catch (e) { return "throw"; }')();
      thrown = thrower() === 'undefined' && lexical === 'undefined';
    } catch (error) { thrown = true; }
    add('js-context', '脚本运行上下文', function () {
      if (thrown) return info('全局对象已被内部实现屏蔽，通常表示当前页面位于微信、QQ 或钉钉等内嵌 WebView 中');
      return check(window.JSON && has(window.Promise) && has(window.JSON.parse), '脚本可正常创建对象、函数并使用 JSON',
        '基础脚本对象缺失，页面脚本可能无法正常运行');
    });
    later('classic', '经典 JavaScript 执行', function (done) { scriptProbe('classic', false, '外部脚本成功执行', token, done); });
    later('module', 'ES Module 与依赖导入', function (done) { scriptProbe('module', true, '模块及其静态依赖成功执行', token, done); });
    later('modern', 'ES2015–2020 语法', function (done) { scriptProbe('modern', false, '箭头函数、解构、async/await、可选链与空值合并成功执行', token, done); });
    later('recent', 'ES2022 语法', function (done) { scriptProbe('recent', false, '类私有成员与静态初始化块成功执行', token, done); });
    syntaxProbes(token)(add, later);
    later('es-builtins', 'JavaScript 内建对象', function (done) { done(api(['Promise', 'Map', 'Set', 'BigInt', 'Intl', 'Proxy', 'WeakRef', 'structuredClone', 'queueMicrotask'], window)); });
    add('es-compat', 'Windows 7 可用性', function () {
      return check(window.Proxy && window.Promise && window.fetch, '支持 Proxy、Promise 和 Fetch，Windows 7 上的 IE11 无法显示这些步骤检测到的效果',
        '缺少 Proxy、Promise 或 Fetch 之一，Windows 7 上的 IE11 无法访问大多数现代网站');
    });
    later('structured-clone', 'structuredClone()', function (done) {
      if (typeof window.structuredClone !== 'function') { done(missing('未提供 structuredClone()')); return; }
      var source = { nested: { list: [1, 2] } };
      var copy = window.structuredClone(source);
      done(check(copy && copy !== source && copy.nested !== source.nested && copy.nested.list[1] === 2,
        '深拷贝嵌套对象成功', 'structuredClone() 返回结果不符合预期'));
    });
    later('intl-segmenter', 'Intl.Segmenter 分词', function (done) {
      var Segmenter = window.Intl && Intl.Segmenter;
      if (!Segmenter) { done(missing('未提供 Intl.Segmenter')); return; }
      var segments = [];
      var iterator = new Segmenter('zh', { granularity: 'word' }).segment('网页诊断工具');
      for (var step = iterator.next(); !step.done && segments.length < 50; step = iterator.next()) {
        segments.push(step.value.segment);
      }
      done(check(segments.length >= 2, '中文文本可按词切分（' + segments.join(' / ') + '）', '中文文本无法按词切分'));
    });
    add('encoding', '二进制与文本 API', function () { return api(['ArrayBuffer', 'Uint8Array', 'Blob', 'FileReader', 'TextEncoder', 'TextDecoder', 'CompressionStream'], window); });
    later('worker', 'Dedicated Worker 执行', function (done) {
      if (!window.Worker) { done(missing('未提供 Worker')); return; }
      var worker = new Worker(probePath + 'worker.js');
      var timer = window.setTimeout(function () { finish(result('warn', '等待 Worker 消息超时')); }, timeout);
      function finish(outcome) { window.clearTimeout(timer); worker.terminate(); done(outcome); }
      worker.onmessage = function (event) { finish(check(event.data === 'website-doctor-worker', 'Worker 与页面成功通信', 'Worker 返回了意外数据')); };
      worker.onerror = function () { finish(result('warn', 'Worker 加载或执行失败')); };
    });
  }

  function layout(name, offset, width) {
    var fixture = document.createElement('div');
    var first = document.createElement('div');
    var second = document.createElement('div');
    fixture.className = 'test-fixture test-' + name;
    fixture.appendChild(first);
    fixture.appendChild(second);
    document.body.appendChild(fixture);
    try {
      var separation = second.getBoundingClientRect().left - first.getBoundingClientRect().left;
      return check(Math.abs(separation - offset) < .5 && (!width || fixture.offsetWidth === width),
        '实际布局符合预期', '实际布局与基准不同（子元素水平差 ' + Math.round(separation) + ' px，容器宽 ' + fixture.offsetWidth + ' px）');
    } finally { document.body.removeChild(fixture); }
  }

  function atomic(varName, test) {
    if (!window.CSS || !CSS.supports) return typeof window[varName] !== 'undefined';
    try { document.documentElement.style.setProperty(varName, test); return true; } catch (error) { return false; }
  }

  function rendering(add, later) {
    var features = [['container-queries', 'CSS 容器查询', 'container-type', 'inline-size'],
      ['subgrid', 'CSS 子网格', 'grid-template-columns', 'subgrid'],
      ['color-mix', 'CSS color-mix()', 'color', 'color-mix(in srgb, red, blue)'],
      ['oklch', 'CSS oklch() 颜色', 'color', 'oklch(60% .1 150)'],
      ['dvh', '动态视口单位 dvh', 'height', '100dvh'],
      ['has-selector', 'CSS :has() 选择器', 'selector', ':has(*)']];
    add('style', '基础样式表', function () {
      var fixture = document.createElement('div');
      fixture.className = 'test-fixture';
      document.body.appendChild(fixture);
      try { return check(fixture.offsetWidth === 100, '样式表已加载并生效', '未观察到基准样式'); }
      finally { document.body.removeChild(fixture); }
    });
    add('flex', 'Flexbox 布局', function () { return layout('flex', 10); });
    add('grid', 'Grid 布局与列间距', function () { return layout('grid', 17); });
    add('custom-properties', 'CSS 自定义属性', function () { return layout('custom', 0, 27); });
    for (var i = 0; i < features.length; i++) {
      (function (name, label, property, value) {
        add(name, label, function () {
          return check(supports(property, value), '可用', '当前浏览器不支持 ' + label);
        });
      }(features[i][0], features[i][1], features[i][2], features[i][3]));
    }
    add('fonts', 'DOM 与字体 API', function () {
      return info('ResizeObserver：' + yesNo(!!window.ResizeObserver) + ' · IntersectionObserver：' + yesNo(!!window.IntersectionObserver) +
        ' · MutationObserver：' + yesNo(!!window.MutationObserver) + ' · FontFaceSet：' + (document.fonts ? document.fonts.status : '未提供'));
    });
    add('dark-mode', '页面深色外观', function () {
      if (!window.matchMedia) return info('未提供 matchMedia');
      return info('系统偏好深色：' + yesNo(window.matchMedia('(prefers-color-scheme: dark)').matches) +
        ' · 支持 prefers-color-scheme：' + yesNo(window.matchMedia('(prefers-color-scheme: dark)').media !== 'not all'));
    });
    later('dialog', '页面内弹窗（dialog）', function (done) {
      var host = document.createElement('div');
      host.className = 'test-fixture test-dialog';
      var panel = document.createElement('section');
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.innerHTML = '<button type="button">ok</button>';
      panel.style.position = 'fixed';
      host.appendChild(panel);
      document.body.appendChild(host);
      try {
        var inner = panel.querySelector('button');
        var visible = panel.offsetWidth > 0 && panel.offsetHeight > 0;
        var focusable = typeof inner.focus === 'function';
        inner.focus();
        var focused = document.activeElement === inner;
        var backdrop = document.getElementById('modal');
        var layered = !!backdrop && window.getComputedStyle(backdrop).position === 'fixed';
        var native = has(window.HTMLDialogElement) || typeof panel.showModal === 'function';
        var detail = '弹窗层可见：' + yesNo(visible) + ' · 覆盖定位：' + yesNo(layered) + ' · 焦点可移入：' + yesNo(focused) +
          ' · 原生 <dialog> 支持：' + yesNo(native);
        done(visible && layered && focusable ? result('pass', detail) : result('warn', detail + ' · 页面内弹窗可能无法正常显示'));
      } finally { document.body.removeChild(host); }
    });
    later('popup-window', '脚本新窗口（window.open）', function (done) {
      if (typeof window.open !== 'function') { done(missing('未提供 window.open，当前环境禁止脚本打开新窗口')); return; }
      var blocked = false;
      try {
        var handle = window.open('', '_blank', 'popup,width=1,height=1');
        if (handle) { try { handle.close(); } catch (error) { /* Ignore. */ } }
        else blocked = true;
      } catch (error) { blocked = true; }
      done(blocked ?
        result('warn', 'window.open 接口存在，但调用被拦截或返回空；内部 WebView 常会禁用脚本弹窗') :
        result('pass', 'window.open 可用，脚本可以打开新窗口'));
    });
    later('font-load', '网页字体加载', function (done) {
      if (!document.fonts || !document.fonts.load) { done(info('未提供字体加载检测接口')); return; }
      document.fonts.load('16px "WD Icons"', '').then(function (fonts) {
        done(check(fonts.length && fonts[0].status === 'loaded', '本站图标字体成功加载', '未找到已加载的图标字体'));
      }, function () { done(result('warn', '浏览器未能加载或解析本站字体')); });
    });
  }

  function navigationEntry() {
    var perf = window.performance;
    return perf && perf.getEntriesByType && perf.getEntriesByType('navigation')[0];
  }

  function navigation() {
    var perf = window.performance;
    var entry = navigationEntry();
    if (!perf) return info('未提供 Performance API');
    var timing = entry || perf.timing;
    if (!timing) return info('未提供 Navigation Timing');
    function span(start, end) {
      var elapsed = timing[end] - timing[start];
      return elapsed > 0 ? Math.round(elapsed * 10) / 10 + ' ms' : '未单独计时';
    }
    var tls = window.location.protocol !== 'https:' ? '当前页面使用 HTTP' : timing.secureConnectionStart > 0 && timing.connectEnd > timing.connectStart ?
      span('secureConnectionStart', 'connectEnd') : '未单独计时（如连接复用或缓存）';
    return info('DNS ' + span('domainLookupStart', 'domainLookupEnd') + ' · 连接建立 ' + span('connectStart', 'connectEnd') +
      '\nTLS 握手 ' + tls + ' · 首字节 ' + span('requestStart', 'responseStart') + '\nDOM 就绪 ' +
      span(entry ? 'startTime' : 'navigationStart', 'domContentLoadedEventEnd') +
      (entry && typeof entry.transferSize === 'number' ? ' · 传输 ' + entry.transferSize + ' B' : '') +
      (entry && entry.responseStatus > 0 ? ' · HTTP ' + entry.responseStatus : '') +
      (entry && entry.redirectCount > 0 ? ' · 可见重定向 ' + entry.redirectCount + ' 次' : ''));
  }

  function pressure(value) {
    if (!value || typeof value.usage !== 'number' || typeof value.quota !== 'number' || !value.quota) return '';
    var used = Math.min(Math.round(value.usage / value.quota * 1000) / 10, 100);
    return '已用 ' + bytes(value.usage) + ' / 配额 ' + bytes(value.quota) + '（' + used + '%）' +
      (used >= 90 ? '，存储空间接近上限，网站可能无法继续写入' : '');
  }

  function safeAddress(value) {
    if (!value) return '';
    var address = document.createElement('a');
    address.href = value;
    if (!/^https?:$/.test(address.protocol) || !address.host) return '';
    return address.protocol + '//' + address.host + (address.pathname.charAt(0) === '/' ? '' : '/') + address.pathname;
  }

  function transport(done) {
    var entry = navigationEntry();
    var lines = [window.location.protocol === 'https:' ? '页面经 HTTPS 加载' : '页面使用 ' + window.location.protocol.replace(':', '').toUpperCase()];
    if (entry && entry.nextHopProtocol) lines.push('浏览器报告的传输协议 ' + entry.nextHopProtocol);
    function finish(body) {
      if (body && typeof body.httpProtocol === 'string') lines.push('服务端探针 HTTP 协议 ' + body.httpProtocol);
      if (body && typeof body.tlsVersion === 'string') lines.push('TLS 版本 ' + body.tlsVersion);
      if (body && typeof body.cipherSuite === 'string') lines.push('加密套件 ' + body.cipherSuite);
      if (body && body.source === 'edgeone') lines.push('连接元数据由 EdgeOne 回传');
      if (window.location.protocol === 'https:' && (!body || (!body.tlsVersion && !body.cipherSuite))) {
        lines.push('服务端未提供 TLS 版本与套件');
      }
      done(info(lines.join('\n')));
    }
    if (!window.XMLHttpRequest) { finish(null); return; }
    try {
      var request = new XMLHttpRequest();
      request.open('GET', './api/connection', true);
      request.timeout = 2500;
      request.onerror = request.ontimeout = function () { finish(null); };
      request.onload = function () {
        var body;
        if (request.status >= 200 && request.status < 300) {
          try { body = JSON.parse(request.responseText); } catch (error) { /* Static host or unexpected response. */ }
        }
        finish(body);
      };
      request.send();
    } catch (error) { finish(null); }
  }

  function network(add, later, token) {
    add('page-address', '当前诊断地址', function () {
      var location = window.location;
      var address = safeAddress(location.href) || '本地文件或非 HTTP 页面';
      return info(address + '\n站点来源 ' + listed(location.origin || location.protocol + '//' + location.host));
    });
    later('transport', 'HTTP 与 TLS', transport);
    add('navigation', '页面加载时序', navigation);
    later('xhr', '同源请求（XHR）', function (done) {
      if (!window.XMLHttpRequest) { done(missing('未提供 XMLHttpRequest')); return; }
      var xhr = new XMLHttpRequest();
      var started = clock();
      xhr.open('GET', probePath + 'network.json?xhr=' + token, true);
      xhr.timeout = timeout;
      xhr.onload = function () {
        var mime = xhr.getResponseHeader('Content-Type') || '无 Content-Type';
        var valid = false;
        try { valid = JSON.parse(xhr.responseText).probe === 'website-doctor'; } catch (error) { /* Unexpected payload. */ }
        var address = safeAddress(xhr.responseURL);
        var detail = 'HTTP ' + xhr.status + ' · ' + Math.round(clock() - started) + ' ms · ' + mime + (address ? '\n' + address : '');
        done(check(xhr.status >= 200 && xhr.status < 300 && valid && /^application\/json\b/i.test(mime), detail, detail + ' · 响应内容或类型与预期不符'));
      };
      xhr.onerror = function () { done(result('warn', '浏览器报告同源网络请求失败')); };
      xhr.ontimeout = function () { done(result('warn', '同源请求超时')); };
      xhr.send();
    });
    later('fetch', '同源请求（Fetch）', function (done) {
      if (!window.fetch) { done(missing('未提供 Fetch')); return; }
      var started = clock();
      var controller = window.AbortController ? new AbortController() : null;
      var timer = window.setTimeout(function () {
        done(result('warn', 'Fetch 请求超时'));
        if (controller) controller.abort();
      }, timeout);
      var options = { cache: 'no-store', credentials: 'omit' };
      if (controller) options.signal = controller.signal;
      window.fetch(probePath + 'network.json?fetch=' + token, options).then(function (response) {
        return response.text().then(function (body) {
          var valid = false;
          try { valid = JSON.parse(body).probe === 'website-doctor'; } catch (error) { /* Unexpected payload. */ }
          var address = safeAddress(response.url);
          var detail = 'HTTP ' + response.status + ' · ' + Math.round(clock() - started) + ' ms' + (address ? '\n' + address : '');
          done(check(response.ok && valid, detail, detail + ' · 响应内容与预期不符'));
        });
      }).then(function () { window.clearTimeout(timer); }, function (error) {
        window.clearTimeout(timer);
        done(result('warn', 'Fetch 请求失败（' + errorName(error) + '）'));
      });
    });
    add('connectivity', '浏览器网络状态', function () {
      var connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
      return info('在线：' + yesNo(navigator.onLine) + (connection ? ' · 网络估计 ' + listed(connection.effectiveType) +
        ' · RTT ' + listed(connection.rtt) + ' ms · 下行 ' + listed(connection.downlink) + ' Mbps · 省流：' + yesNo(connection.saveData) : ' · 未提供 Network Information API'));
    });
    add('sw-control', 'Service Worker 接管状态', function () {
      return info(navigator.serviceWorker ? (navigator.serviceWorker.controller ? '当前页面已被接管' : '当前页面未被接管') : '未提供 Service Worker API');
    });
    later('frame', '同源 iframe 页面', function (done) {
      var frame = document.createElement('iframe');
      frame.hidden = true;
      frame.title = 'Polaris Webpage Doctor iframe 探针';
      var timer = window.setTimeout(function () { finish(result('warn', '未收到 iframe 中的脚本执行信号')); }, timeout);
      function finish(outcome) {
        window.clearTimeout(timer);
        window.removeEventListener('message', received);
        if (frame.parentNode) frame.parentNode.removeChild(frame);
        done(outcome);
      }
      function received(event) {
        if (event.source === frame.contentWindow && event.data === 'website-doctor-frame') {
          finish(result('pass', 'iframe 页面已加载并可回传消息'));
        }
      }
      window.addEventListener('message', received);
      frame.src = probePath + 'frame.html';
      document.body.appendChild(frame);
    });
  }

  function canvas2D() {
    var canvas = document.createElement('canvas');
    var ctx = canvas.getContext && canvas.getContext('2d');
    if (!ctx) return missing('无法建立 Canvas 2D 上下文');
    ctx.fillStyle = '#21785a';
    ctx.fillRect(0, 0, 2, 2);
    var pixel = ctx.getImageData(0, 0, 1, 1).data;
    return check(pixel[0] === 33 && pixel[1] === 120 && pixel[2] === 90 && pixel[3] === 255,
      '实际绘制和像素读取成功', '实际像素与预期颜色不一致');
  }

  function webgl(type) {
    var canvas = document.createElement('canvas');
    canvas.width = canvas.height = 2;
    var gl = canvas.getContext && (canvas.getContext(type) || (type === 'webgl' && canvas.getContext('experimental-webgl')));
    if (!gl) return missing('无法建立 ' + type + ' 上下文');
    try {
      gl.clearColor(0, 1, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      var pixel = new Uint8Array(4);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      var detail = gl.getParameter(gl.VERSION) + ' · 纹理上限 ' + gl.getParameter(gl.MAX_TEXTURE_SIZE);
      return check(gl.getError() === gl.NO_ERROR && pixel[1] === 255 && pixel[3] === 255, detail, 'WebGL 缓冲区测试失败 · ' + detail);
    } finally {
      var lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
    }
  }

  function imageProbe(formats, done) {
    var pending = formats.length;
    var results = [];
    for (var i = 0; i < formats.length; i++) load(formats[i], i);
    function load(format, index) {
      var image = new Image();
      var timer = window.setTimeout(function () { finish('超时'); }, timeout);
      function finish(value) {
        window.clearTimeout(timer);
        image.onload = image.onerror = null;
        results[index] = format.toUpperCase() + ' ' + value;
        if (--pending === 0) done(info(results.join(' · ')));
      }
      image.onload = function () { finish(image.naturalWidth === 16 && image.naturalHeight === 16 ? '✓' : '尺寸异常'); };
      image.onerror = function () { finish('加载或解码失败'); };
      image.src = probePath + 'sample.' + format;
    }
  }

  function graphics(add, later) {
    add('canvas', 'Canvas 2D 绘制', canvas2D);
    add('webgl', 'WebGL 绘制', function () { return webgl('webgl'); });
    add('webgl2', 'WebGL 2 绘制', function () { return webgl('webgl2'); });
    later('images', '图片格式实测', function (done) { imageProbe(['png', 'webp', 'avif'], done); });
    add('codecs', '媒体编解码声明', function () {
      var video = document.createElement('video');
      if (!video.canPlayType) return info('未提供 canPlayType');
      var types = { H264: 'video/mp4; codecs="avc1.42E01E"', VP9: 'video/webm; codecs="vp9"', AV1: 'video/mp4; codecs="av01.0.05M.08"',
        AAC: 'audio/mp4; codecs="mp4a.40.2"', Opus: 'audio/webm; codecs="opus"', HLS: 'application/vnd.apple.mpegurl' };
      var labels = [];
      for (var key in types) labels.push(key + ' ' + (video.canPlayType(types[key]) || '—'));
      return info(labels.join(' · '));
    });
  }

  function testStorage(name) {
    var storage = window[name];
    if (!storage) return missing('未提供 ' + name);
    var key = 'website-doctor-' + new Date().getTime() + '-' + Math.random().toString(36).slice(2);
    storage.setItem(key, 'ok');
    try { return check(storage.getItem(key) === 'ok', '临时条目读写成功', '临时条目读取结果不符'); }
    finally { storage.removeItem(key); }
  }

  function platform(add, later) {
    add('local-storage', 'Local Storage', function () { return testStorage('localStorage'); });
    add('session-storage', 'Session Storage', function () { return testStorage('sessionStorage'); });
    add('storage-apis', '存储与离线接口', function () {
      return info('IndexedDB：' + yesNo(!!window.indexedDB) + ' · Cache Storage：' + yesNo(!!window.caches) +
        ' · Cookie 启用：' + yesNo(navigator.cookieEnabled));
    });
    later('storage-quota', '存储空间占用', function (done) {
      var storage = navigator.storage;
      if (!storage || !storage.estimate) { done(info('未提供 Storage Manager')); return; }
      storage.estimate().then(function (value) {
        var used = pressure(value);
        done(used ? info('本站来源' + used) : info('浏览器未报告已用空间'));
      }, function () { done(info('浏览器未返回存储空间估计')); });
    });
    add('device-apis', '安全上下文与系统接口', function () {
      return info('Web Crypto：' + yesNo(!!(window.crypto && window.crypto.subtle)) + ' · MediaDevices：' + yesNo(!!navigator.mediaDevices) +
        ' · Clipboard：' + yesNo(!!navigator.clipboard) + ' · WebGPU：' + yesNo(!!navigator.gpu));
    });
    later('permissions', '浏览器权限查询', function (done) {
      var api = navigator.permissions;
      if (!api || !api.query) { done(missing('未提供 Permissions API')); return; }
      var names = ['notifications', 'geolocation', 'camera', 'microphone', 'clipboard-read', 'clipboard-write'];
      var states = [], pending = names.length;
      names.forEach(function (name) {
        var settled = false;
        function settle(value) {
          if (settled) return;
          settled = true;
          states.push(name + ' ' + value);
          if (--pending === 0) done(info(states.join(' · ')));
        }
        try {
          api.query({ name: name }).then(function (status) { settle(status.state); }, function () { settle('不可查询'); });
        } catch (error) { settle('不支持'); }
      });
      window.setTimeout(function () {
        if (pending > 0) { pending = 0; done(info(states.length ? states.join(' · ') : '权限查询未返回结果')); }
      }, timeout);
    });
    later('battery', '电池状态', function (done) {
      if (!navigator.getBattery) { done(missing('未提供 Battery Status API')); return; }
      navigator.getBattery().then(function (battery) {
        done(info('电量 ' + Math.round(battery.level * 100) + '% · 充电中：' + yesNo(battery.charging) +
          (battery.dischargingTime && isFinite(battery.dischargingTime) ? ' · 预计可用 ' + Math.round(battery.dischargingTime / 60) + ' 分钟' : '')));
      }, function () { done(info('浏览器未允许读取电池状态')); });
    });
    add('performance-memory', '内存与进程提示', function () {
      var memory = window.performance && window.performance.memory;
      if (!memory) return info('未提供 performance.memory（非 Chromium 内核通常不提供）');
      return info('已用 JS 堆约 ' + bytes(memory.usedJSHeapSize) + ' · 上限约 ' + bytes(memory.jsHeapSizeLimit));
    });
    add('transport-apis', '实时通信接口', function () { return api(['WebSocket', 'EventSource', 'RTCPeerConnection', 'BroadcastChannel', 'WebTransport', 'ReadableStream'], window); });
  }

  function run(complete, progress) {
    var started = clock();
    var timestamp = new Date();
    var token = timestamp.getTime() + '-' + (++serial);
    violations.length = 0;
    var tasks = [];
    var finishedCount = 0;
    var report = { format: 'website-doctor', schemaVersion: 1, toolVersion: '1.0.0',
      capturedAt: timestamp.toISOString(), durationMs: 0, groups: [] };
    document.addEventListener('securitypolicyviolation', policy);
    function policy(event) {
      var directive = String(event.effectiveDirective || event.violatedDirective || 'unknown').split(' ')[0];
      var target = String(event.blockedURI || '');
      if (violations.length < 12 && !violations.some(function (item) { return item.directive === directive; })) {
        violations.push({ directive: directive, name: target });
      }
    }
    function ready() {
      finishedCount++;
      progress(finishedCount, tasks.length + 1);
      if (finishedCount !== tasks.length) return;
      document.removeEventListener('securitypolicyviolation', policy);
      report.durationMs = Math.max(0, Math.round(clock() - started));
      progress(tasks.length + 1, tasks.length + 1);
      complete(report);
    }
    function collect(group, collector) {
      function later(id, label, task) {
        var entry = { id: id, label: label, status: 'warn', detail: '检测未完成' };
        group.checks.push(entry);
        tasks.push(function () {
          var finished = false;
          var timer = window.setTimeout(function () { done(result('warn', '检测未在规定时间内完成')); }, timeout + 400);
          function done(outcome) {
            if (finished) return;
            finished = true;
            window.clearTimeout(timer);
            entry.status = outcome.status;
            entry.detail = outcome.detail.slice(0, 2400);
            ready();
          }
          try { task(done); } catch (error) { done(result('warn', '检测失败（' + errorName(error) + '）')); }
        });
      }
      function add(id, label, task) {
        later(id, label, function (done) {
          try { done(task()); } catch (error) { done(result('warn', '检测失败（' + errorName(error) + '）')); }
        });
      }
      collector(add, later, token);
    }
    for (var i = 0; i < groups.length; i++) {
      var group = { id: groups[i].id, checks: [] };
      report.groups.push(group);
      collect(group, groups[i].collect);
    }
    progress(0, tasks.length + 1);
    for (var j = 0; j < tasks.length; j++) tasks[j]();
  }

  function publicIp(complete) {
    if (!window.XMLHttpRequest) { complete('当前浏览器不支持查询'); return; }
    try {
      var request = new XMLHttpRequest();
      request.open('GET', 'https://myip.ipip.net/json', true);
      request.timeout = 5500;
      request.onerror = function () { complete('无法连接 IPIP.NET'); };
      request.ontimeout = function () { complete('查询超时'); };
      request.onload = function () {
        if (request.status < 200 || request.status >= 300) { complete('查询失败（HTTP ' + request.status + '）'); return; }
        var body;
        try { body = JSON.parse(request.responseText); } catch (error) { /* Invalid response. */ }
        var ip = body && body.ret === 'ok' && body.data && body.data.ip;
        var valid = typeof ip === 'string' && ip.length <= 45 && (ip.indexOf(':') >= 0 ?
          /^[0-9a-f:.]+$/i.test(ip) : /^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip) && ip.split('.').every(function (octet) { return +octet <= 255; }));
        if (!valid) {
          complete('IPIP.NET 未返回有效地址');
          return;
        }
        var location = body.data.location;
        var parts = [];
        if (Array.isArray(location)) {
          for (var i = 0; i < Math.min(location.length, 5); i++) {
            var part = typeof location[i] === 'string' ? location[i].trim().slice(0, 80) : '';
            if (part && parts.indexOf(part) === -1) parts.push(part);
          }
        }
        complete(null, ip, parts.join(' · '));
      };
      request.send();
    } catch (error) { complete('当前环境无法查询 IPIP.NET'); }
  }

  window.WebsiteDoctorProbes = { groups: groups, legacy: legacy, run: run, publicIp: publicIp };
}(window, document));
