(function (window, document) {
  'use strict';

  var probes = window.WebsiteDoctorProbes;
  var files = window.WebsiteDoctorReport;
  if (!probes || !files || !document.addEventListener || !window.JSON) return;

  var report = null;
  var currentRun = 0;
  var timer;
  var opener;
  var closeTimer;
  var dialogVersion = 0;
  var clipboardResult;
  var cards = [];
  var publicAddress = '';
  var masonryObserver;
  var capturing = false;
  var baseline = {
    runtime: ['classic', 'module', 'modern'],
    rendering: ['style', 'flex', 'grid', 'custom-properties'],
    network: ['xhr', 'fetch']
  };
  var states = {
    pass: { text: '通过', css: 'good' }, warn: { text: '需关注', css: 'warn' },
    unsupported: { text: '不可用', css: 'unsupported' }, info: { text: '信息', css: 'info' }
  };
  var modal = byId('modal');
  var modalBody = byId('modal-body');
  var runButton = byId('run-checks');
  var progressBar = byId('progress-bar');
  var progressCount = byId('progress-count');
  var ipButton = byId('refresh-ip');
  var addressButton = byId('public-ip');
  var resultGrid = byId('result-grid');
  var expandAll = byId('expand-all');

  function byId(id) { return document.getElementById(id); }
  function set(node, value) { node.textContent = value; }
  function make(tag, className, value) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined) set(node, value);
    return node;
  }
  function append(parent, tag, className, value) { return parent.appendChild(make(tag, className, value)); }
  function icon(name) {
    var node = make('i', 'icon ' + name);
    node.setAttribute('aria-hidden', 'true');
    return node;
  }
  function button(parent, label, onClick, style, glyph) {
    var node = append(parent, 'button', 'btn ' + (style || 'btn-outline'));
    node.type = 'button';
    if (glyph) node.appendChild(icon(glyph));
    append(node, 'span', '', label);
    node.addEventListener('click', onClick);
    return node;
  }

  function notify(message) {
    var toast = byId('toast');
    window.clearTimeout(timer);
    set(toast, message);
    timer = window.setTimeout(function () { set(toast, ''); }, 3300);
  }

  function headState(text, label, busy) {
    set(byId('run-state'), text);
    set(byId('run-label'), label);
    runButton.disabled = busy;
    runButton.setAttribute('aria-busy', busy ? 'true' : 'false');
    runButton.querySelector('.icon').hidden = busy;
    runButton.querySelector('.run-spinner').hidden = !busy;
    byId('run-progress').hidden = !busy;
    resultGrid.setAttribute('aria-busy', busy ? 'true' : 'false');
    setReportActions(busy || !report);
  }

  function setReportActions(disabled) {
    byId('show-qr').disabled = disabled;
    byId('download-report').disabled = disabled;
    byId('show-json').disabled = disabled;
    setScreenshotActions(disabled || capturing);
  }

  function setScreenshotActions(disabled) {
    byId('copy-screenshot').disabled = disabled;
    byId('download-screenshot').disabled = disabled;
  }

  function tag(item) { return make('span', 'probe-tag ' + states[item.status].css, states[item.status].text); }

  function showChecks(group, label, glyph) {
    var card = append(resultGrid, 'article', 'card');
    var header = append(card, 'button', 'card-header');
    header.type = 'button';
    var extraId = 'extra-' + group.id;
    header.setAttribute('aria-controls', extraId);
    append(header, 'span', 'category-icon ' + group.id).appendChild(icon(glyph));
    append(header, 'span', 'card-title', label);
    append(header, 'span', 'card-count', group.checks.length + ' 项');
    header.appendChild(icon('caret-down'));
    var preview = append(card, 'ul', 'card-list');
    var full = append(card, 'ul', 'card-list card-details');
    full.id = extraId;
    function addRow(list, item, detailed) {
      var row = append(list, 'li', 'probe');
      var caption = append(row, 'div', 'probe-name', item.label);
      if (detailed && item.detail) append(caption, 'small', 'probe-detail', item.detail);
      row.appendChild(tag(item));
    }
    var flagged = function (item) { return item.status === 'warn' || item.status === 'unsupported'; };
    var previewItems = group.checks.filter(flagged).concat(group.checks.filter(function (item) { return !flagged(item); })).slice(0, 2);
    for (var i = 0; i < previewItems.length; i++) addRow(preview, previewItems[i], false);
    for (var j = 0; j < group.checks.length; j++) addRow(full, group.checks[j], true);
    var controls = { expanded: false, set: function (value) {
      controls.expanded = value;
      preview.hidden = value;
      full.hidden = !value;
      header.setAttribute('aria-expanded', value ? 'true' : 'false');
    } };
    controls.set(true);
    cards.push(controls);
    header.addEventListener('click', function () { controls.set(!controls.expanded); expandLabel(); });
  }

  function allExpanded() {
    return cards.length > 0 && cards.every(function (card) { return card.expanded; });
  }

  function expandLabel() {
    var expanded = allExpanded();
    set(byId('expand-label'), expanded ? '收起全部' : '展开全部');
  }

  function sizeCard(card) {
    var rows = 'span ' + Math.ceil((card.offsetHeight + 12) / 4);
    if (card.style.gridRowEnd !== rows) card.style.gridRowEnd = rows;
  }

  function placeCards() {
    if (masonryObserver) masonryObserver.disconnect();
    if (!window.ResizeObserver || !window.CSS || !CSS.supports('grid-auto-rows', '4px')) {
      resultGrid.className = 'result-grid refreshed';
      return;
    }
    masonryObserver = new ResizeObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) sizeCard(entries[i].target);
    });
    resultGrid.className = 'result-grid masonry refreshed';
    var groups = resultGrid.children;
    for (var i = 0; i < groups.length; i++) {
      sizeCard(groups[i]);
      masonryObserver.observe(groups[i]);
    }
  }

  function setVerdict(state, label, detail, score, imported) {
    byId('verdict-card').className = 'verdict ' + state;
    byId('verdict-icon').className = 'icon ' + (state === 'passed' ? 'check-circle' : state === 'attention' ? 'warning-circle' : 'info');
    set(byId('verdict-title'), imported ? '导入报告结论' : '诊断结论');
    set(byId('verdict-label'), label);
    set(byId('verdict-detail'), detail || '');
    byId('verdict-detail').hidden = !detail;
    set(byId('verdict-score'), score || '');
    byId('verdict-score').hidden = !score;
  }

  // Per-item explanations: what a failed check most likely means for the visitor.
  var explanations = {
    'runtime/js-context': ['页面脚本环境受限', '全局对象无法访问，常见于微信、QQ、钉钉等内嵌 WebView 的隔离环境。网页里的脚本可能无法正常初始化，表现为白屏或按钮无响应。'],
    'runtime/classic': ['普通脚本无法执行', '本站的经典脚本没有成功运行。常见原因是浏览器禁用了 JavaScript、扩展或安全策略拦截脚本、或页面处于严格的内容安全策略（CSP）中。'],
    'runtime/module': ['模块脚本不受支持', '浏览器未执行 ES Module 及其静态导入。较旧的 WebView（如 Android 4.x、部分国产浏览器内核）会直接忽略 type="module"。'],
    'runtime/modern': ['部分现代语法无法解析', '箭头函数、可选链、空值合并等语法未能执行。这通常说明浏览器内核版本较旧，访问使用新语法的现代站点时会出现空白或功能缺失。'],
    'runtime/recent': ['较新的语言特性缺失', '类私有字段与静态初始化块未执行，浏览器内核大约早于 2022 年。'],
    'runtime/async-functions': ['async / await 不可用', '引擎无法解析 async 函数，属于 ES2017 之前的旧内核；大量现代网站会加载失败。'],
    'runtime/private-fields': ['类私有成员不可用', '引擎不支持 # 私有字段或 static 初始化块，属于 ES2022 之前的旧内核。'],
    'runtime/regexp-v': ['正则 v 标志不可用', '引擎不支持 ES2024 的 v 标志。多数站点不受影响，但使用新正则可视化的库可能报错。'],
    'runtime/worker': ['Worker 线程不可用', '页面无法创建或与 Dedicated Worker 通信。某些 WebView 会禁用 Worker，依赖后台计算的页面可能卡顿或失败。'],
    'rendering/has-selector': ['CSS :has() 不支持', ':has() 是较新的选择器；浏览器会忽略相关规则。部分网站的关键布局或状态样式可能失效。'],
    'rendering/container-queries': ['CSS 容器查询不支持', '组件按容器尺寸自适应的布局会退化为默认样式。'],
    'rendering/subgrid': ['CSS 子网格不支持', '嵌套网格会忽略 subgrid，可能导致表格或卡片错位。'],
    'rendering/color-mix': ['CSS color-mix() 不支持', '由两种颜色混合生成的配色会回退为初始值，可能丢失主题色。'],
    'rendering/oklch': ['CSS oklch() 不支持', '使用 oklch 定义的颜色不会被渲染，文字或背景可能变得不可见。'],
    'rendering/dvh': ['动态视口单位不支持', '100dvh 等移动端视口单位失效，移动浏览器地址栏伸缩时布局可能被裁切。'],
    'rendering/style': ['外部样式表未生效', '基准样式没有应用，页面可能以无样式的纯文本方式显示。常见于 CSS 被拦截或渲染被禁用。'],
    'rendering/flex': ['Flexbox 布局异常', '实际尺寸与基准不符，页面排版可能错乱。较旧的 WebView 对 Flexbox 支持不完整。'],
    'rendering/grid': ['Grid 布局异常', '网格布局未按预期排列，含 Grid 的页面会出现元素堆叠。'],
    'rendering/font-load': ['网页字体加载失败', '自定义字体未能加载，站点会回退到系统字体，图标可能显示为空白方块。'],
    'network/xhr': ['同源请求失败（XHR）', '浏览器无法完成本站的同源请求。可能是网络中断、跨域策略、拦截型扩展或军用级防火墙做了内容替换。'],
    'network/fetch': ['同源请求失败（Fetch）', 'Fetch 请求未能完成或返回内容异常。依赖接口加载数据的站点会显示为空。'],
    'network/frame': ['同源 iframe 无法运行', '内嵌页面没有回传消息，浏览器可能禁止或限制 iframe 中的脚本。'],
    'network/sw-control': ['Service Worker 状态异常', '页面未被 Service Worker 接管，离线缓存可能不可用。'],
    'graphics/canvas': ['Canvas 2D 不可用', '无法绘制或读取像素，图表、地图与图片编辑类应用会失效。'],
    'graphics/webgl': ['WebGL 不可用', '无法创建 3D 上下文。常见于显卡驱动被禁用、硬件加速关闭或远程桌面环境。'],
    'graphics/webgl2': ['WebGL 2 不可用', '仅支持旧版 WebGL 或完全不支持 3D。依赖 WebGL2 的 3D 站点可能无法运行。'],
    'graphics/images': ['部分图片格式无法解码', 'PNG、WebP、AVIF 中至少一种加载失败；使用该格式的图片会显示为空白。'],
    'platform/local-storage': ['Local Storage 不可写', '浏览器处于隐私模式、站点数据被阻止或存储配额已满，登录态等本地数据可能无法保存。'],
    'platform/session-storage': ['Session Storage 不可写', '页面级存储不可用，多步表单等临时状态会丢失。'],
    'environment/webview-signals': ['运行在内嵌浏览器中', '当前页面可能由微信、QQ、钉钉或 App 内置 WebView 打开，功能受宿主应用的策略限制。'],
    'runtime/es-compat': ['Windows 7 上的现代站点受限', '缺少 Proxy、Promise 或 Fetch 之一，Windows 7 的 IE11 基本无法访问现代网站。']
  };

  // Fallback pattern rules applied to check ids that have no explicit entry.
  var patterns = [
    [/^runtime\//, '脚本执行', '这一项使用现代语法或接口。失败通常说明浏览器内核较旧，或脚本被内容安全策略（CSP）、扩展及宿主 WebView 拦截。'],
    [/^rendering\//, '页面渲染', '这一项属于较新的 CSS 能力。失败时网站会回退到默认样式，个别布局或配色可能错位。'],
    [/^network\//, '连接与资源', '这一项依赖网络请求或页面嵌入。失败通常与断网、代理、跨域策略或拦截型扩展有关。'],
    [/^graphics\//, '图形与媒体', '这一项依赖图形硬件或解码能力。失败时相关的图表、视频或 3D 内容会显示异常。'],
    [/^platform\//, '存储与平台接口', '这一项受浏览器隐私设置和权限策略影响，失败时相关功能（如离线缓存、剪贴板）不可用。'],
    [/^environment\//, '浏览器详情', '这一项用于收集环境信息；结果为“不可用”表示浏览器未提供对应接口，通常不影响网页浏览。']
  ];

  function explain(key, label) {
    var rule = explanations[key];
    if (rule) return { title: rule[0], text: rule[1] };
    var match = /^([a-z]+)\//.exec(key);
    for (var i = 0; match && i < patterns.length; i++) {
      if (patterns[i][0].test(key)) return { title: patterns[i][1], text: patterns[i][2] };
    }
    return { title: label, text: '该项未通过，请结合上方检测详情判断具体原因。' };
  }

  function renderFindings(items, headline) {
    var list = byId('verdict-findings');
    set(list, '');
    if (headline) {
      var summary = make('li', 'verdict-finding summary');
      summary.appendChild(make('strong', '', headline));
      list.appendChild(summary);
    }
    for (var i = 0; i < items.length; i++) {
      var row = make('li', 'verdict-finding ' + items[i].status);
      var head = make('span', 'finding-head');
      head.appendChild(icon(items[i].status === 'pass' ? 'check-circle' : items[i].status === 'info' ? 'info' : 'warning-circle'));
      head.appendChild(make('strong', '', items[i].title));
      row.appendChild(head);
      row.appendChild(make('p', '', items[i].text));
      list.appendChild(row);
    }
    list.hidden = items.length === 0 && !headline;
  }

  function summarize(data, imported) {
    var results = {};
    var passed = 0, total = 0, failures = [], unavailable = 0;
    for (var i = 0; i < data.groups.length; i++) {
      var group = data.groups[i];
      for (var j = 0; j < group.checks.length; j++) results[group.id + '/' + group.checks[j].id] = group.checks[j];
    }
    Object.keys(baseline).forEach(function (id) {
      baseline[id].forEach(function (key) {
        var item = results[id + '/' + key];
        total++;
        if (!item || item.status === 'info') unavailable++;
        else if (item.status === 'pass') passed++;
        else failures.push({ key: id + '/' + key, label: item.label });
      });
    });
    var score = passed + ' / ' + total + ' 项基线通过';
    var findings = [];
    var ie = /Trident\/|MSIE /.test(results['environment/browser-identity'] ? results['environment/browser-identity'].detail : '');
    var flagged = [];
    Object.keys(results).forEach(function (key) {
      if (results[key].status === 'warn' || results[key].status === 'unsupported') flagged.push({ key: key, label: results[key].label });
    });
    if (ie) {
      findings.push({ status: 'info', title: 'Internet Explorer 已停止获得网站支持',
        text: '当前浏览器为 Internet Explorer。本工具已跳过依赖现代接口的检测项，许多现代网站会直接提示“不支持此浏览器”或显示空白。建议改用 Edge、Chrome、Firefox 或 Safari。' });
    }
    for (var f = 0; f < failures.length && f < 5; f++) {
      var failure = failures[f];
      var note = explain(failure.key, failure.label);
      findings.push({ status: 'warn', title: note.title, text: note.text + '（检测项：' + failure.label + '）' });
    }
    var shown = Math.min(failures.length, 5);
    if (!failures.length && !ie) {
      var extra = flagged.length ? '另有 ' + flagged.length + ' 项非基线检测需要关注。' : '所有采集项均未发现异常。';
      findings.push({ status: 'pass', title: '基线项目全部通过', text: '脚本、样式、布局与同源请求均正常，' + extra });
    } else if (flagged.length > shown) {
      findings.push({ status: 'info', title: '其余需关注项',
        text: '还有 ' + (flagged.length - shown) + ' 项非基线检测未通过，可在上方各分类卡片中查看具体数值，或导出报告发送给维护者。' });
    }
    if (failures.length) {
      var observed = failures.slice(0, 3).map(function (item) { return item.label; }).join('、');
      if (failures.length > 3) observed += '等 ' + failures.length + ' 项';
      setVerdict('attention', '现代网页基线需关注', observed, score, imported);
    } else if (unavailable) {
      setVerdict('', '基线信息不完整', '此报告缺少 ' + unavailable + ' 项可判定的基线结果。', score, imported);
    } else {
      setVerdict('passed', '现代网页基线测试通过', '脚本、常见布局和同源请求均通过本站测试。您应当可以正常访问大多数现代网站。', score, imported);
    }
    renderFindings(findings, '共 ' + total + ' 项基线：' + passed + ' 项通过，' + failures.length + ' 项需关注');
  }

  function showReport(data, imported) {
    report = data;
    cards = [];
    if (masonryObserver) masonryObserver.disconnect();
    resultGrid.className = 'result-grid';
    set(resultGrid, '');
    var counts = { pass: 0, warn: 0, unsupported: 0, info: 0 };
    var total = 0;
    for (var i = 0; i < probes.groups.length; i++) {
      var definition = probes.groups[i];
      for (var j = 0; j < data.groups.length; j++) {
        var group = data.groups[j];
        if (group.id !== definition.id) continue;
        for (var k = 0; k < group.checks.length; k++) counts[group.checks[k].status]++;
        total += group.checks.length;
        showChecks(group, definition.label, definition.icon);
        break;
      }
    }
    set(byId('count-pass'), counts.pass);
    set(byId('count-review'), counts.warn + counts.unsupported);
    set(byId('count-info'), counts.info);
    set(byId('report-meta'), '共 ' + total + ' 项 · ' + (imported ? '采集于 ' + new Date(data.capturedAt).toLocaleString() : '用时 ' + data.durationMs + ' 毫秒'));
    headState(imported ? '正在查看导入报告' : '当前环境检测完成', imported ? '检测本机' : '重新诊断', false);
    expandAll.hidden = false;
    expandLabel();
    summarize(data, imported);
    placeCards();
  }

  function run() {
    var request = ++currentRun;
    var started = new Date().getTime();
    byId('startup-note').hidden = true;
    setVerdict('', '正在分析检测结果');
    progressBar.value = 0;
    set(progressCount, '');
    headState('正在检测当前环境…', '诊断中', true);
    refreshIp();
    try {
      probes.run(function (data) {
        var delay = Math.max(0, 400 - (new Date().getTime() - started));
        window.setTimeout(function () { if (request === currentRun) showReport(data, false); }, delay);
      }, function (count, total) {
        if (request !== currentRun) return;
        progressBar.max = total;
        progressBar.value = count;
        set(progressCount, count + ' / ' + total);
      });
    } catch (error) {
      headState('诊断未能完成', '重新诊断', false);
      setVerdict('', '本次诊断未完成');
      byId('startup-note').hidden = false;
    }
  }

  function refreshIp() {
    if (ipButton.disabled) return;
    var details = byId('ip-location');
    ipButton.disabled = true;
    publicAddress = '';
    addressButton.disabled = true;
    addressButton.className = 'ip-value pending';
    addressButton.removeAttribute('aria-label');
    addressButton.removeAttribute('title');
    addressButton.setAttribute('aria-pressed', 'false');
    set(addressButton, '查询中…');
    details.hidden = true;
    probes.publicIp(function (error, ip, location) {
      addressButton.className = 'ip-value ' + (error ? 'unavailable' : 'resolved');
      if (error) set(addressButton, error);
      else {
        publicAddress = ip;
        addressButton.disabled = false;
        showAddress(false);
      }
      set(details, location || '');
      details.hidden = !location;
      ipButton.disabled = false;
    });
  }

  function maskAddress(address) {
    if (address.indexOf(':') === -1) return address.split('.').slice(0, 3).join('.') + '.•••';
    var split = address.split('::');
    var head = split[0] ? split[0].split(':') : [];
    if (split.length > 1) {
      var tail = split[1] ? split[1].split(':') : [];
      var remaining = 8 - head.length - tail.length - (address.indexOf('.') >= 0 ? 1 : 0);
      for (var i = 0; i < remaining; i++) head.push('0');
      head = head.concat(tail);
    }
    return head.slice(0, 4).join(':') + ':••••';
  }

  function showAddress(revealed) {
    var value = revealed ? publicAddress : maskAddress(publicAddress);
    var action = revealed ? '隐藏公网 IP' : '显示完整公网 IP';
    set(addressButton, value);
    addressButton.title = action;
    addressButton.setAttribute('aria-label', action + ' ' + value);
    addressButton.setAttribute('aria-pressed', revealed ? 'true' : 'false');
  }

  function openDialog(title) {
    if (modal.hidden) opener = document.activeElement;
    window.clearTimeout(timer);
    set(byId('toast'), '');
    window.clearTimeout(closeTimer);
    closeTimer = null;
    dialogVersion++;
    set(byId('modal-title'), title);
    set(modalBody, '');
    modal.className = 'modal-backdrop';
    modal.hidden = false;
    document.body.className = 'modal-open';
    byId('close-modal').focus();
    return dialogVersion;
  }
  function closeDialog() {
    if (modal.hidden || closeTimer) return;
    dialogVersion++;
    function finish() {
      closeTimer = null;
      modal.hidden = true;
      modal.className = 'modal-backdrop';
      document.body.className = '';
      if (opener && opener.focus) opener.focus();
    }
    if (!('animationName' in modal.style) || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
      finish();
      return;
    }
    modal.className = 'modal-backdrop closing';
    closeTimer = window.setTimeout(finish, 150);
  }
  function message(node, value, error) {
    node.className = 'modal-message' + (error ? ' error' : '');
    set(node, value);
  }
  function messageNode() {
    var node = append(modalBody, 'p', 'modal-message');
    node.setAttribute('role', 'status');
    return node;
  }

  function download(url, name) {
    var link = append(document.body, 'a', 'temporary-link');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener';
    link.download = name;
    link.click();
    document.body.removeChild(link);
  }
  function downloadBlob(blob, name) {
    if (window.navigator.msSaveOrOpenBlob) { window.navigator.msSaveOrOpenBlob(blob, name); return true; }
    var api = window.URL || window.webkitURL;
    if (!api || !api.createObjectURL || !('download' in document.createElement('a'))) return false;
    var url = api.createObjectURL(blob);
    download(url, name);
    window.setTimeout(function () { api.revokeObjectURL(url); }, 30000);
    return true;
  }
  function reportName() { return 'polaris-webpage-doctor-' + report.capturedAt.replace(/[^0-9]/g, '').slice(0, 14); }

  function copy(value, confirm) {
    function fallback() {
      if (modal.hidden) return;
      var textarea = append(modalBody, 'textarea', 'copy-buffer');
      var active = document.activeElement;
      textarea.setAttribute('aria-label', '复制文本');
      textarea.value = value;
      textarea.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (error) { /* Manual selection remains available. */ }
      if (ok) { modalBody.removeChild(textarea); if (active) active.focus(); }
      else { textarea.className = 'import-text'; textarea.focus(); textarea.select(); }
      confirm(ok);
    }
    clipboardResult = confirm;
    if (window.navigator.clipboard && window.navigator.clipboard.writeText) {
      var version = dialogVersion;
      window.navigator.clipboard.writeText(value).then(function () {
        if (version === dialogVersion && clipboardResult === confirm) confirm(true);
      }, function () { if (version === dialogVersion && clipboardResult === confirm) fallback(); });
    } else fallback();
  }

  function viewJson() {
    openDialog('原始报告');
    var raw = files.json(report);
    var box = append(modalBody, 'pre', 'json-output', raw);
    box.tabIndex = 0;
    box.setAttribute('aria-label', '报告 JSON');
    var actions = append(modalBody, 'div', 'modal-actions');
    var status = messageNode();
    button(actions, '复制 JSON', function () {
      copy(raw, function (ok) { message(status, ok ? '已复制报告。' : '请手动复制已选中的文本。', !ok); });
    }, 'btn-outline', 'file-text');
  }

  function exportReport() {
    try {
      var name = reportName() + '.json';
      if (window.Blob && downloadBlob(new Blob([files.json(report)], { type: 'application/json;charset=utf-8' }), name)) {
        notify('已发起 JSON 报告下载');
        return;
      }
      viewJson();
      notify('当前环境请通过复制保存报告');
    } catch (error) { notify(error.message || '无法导出报告'); }
  }

  function renderScreenshot(request, data) {
    return new window.Promise(function (resolve, reject) {
      files.load('html2canvas', function (error, render) {
        if (error) { reject(error); return; }
        if (currentRun !== request || report !== data) { reject(new Error('诊断结果已更新，请重新生成截图。')); return; }
        var settings = {
          logging: false, scale: 1, scrollX: 0, scrollY: 0, windowWidth: window.innerWidth,
          windowHeight: window.innerHeight,
          ignoreElements: function (node) { return node.id === 'modal' || node.id === 'toast'; },
          onclone: function (clone) {
            clone.documentElement.className += ' capture-page';
            clone.getElementById('expand-label').textContent = '收起全部';
            clone.getElementById('copy-screenshot').disabled = false;
            clone.getElementById('download-screenshot').disabled = false;
            var groups = clone.getElementById('result-grid').children;
            for (var i = 0; i < groups.length; i++) {
              var card = groups[i];
              card.querySelector('.card-header').setAttribute('aria-expanded', 'true');
              card.querySelector('.card-list').hidden = true;
              card.querySelector('.card-details').hidden = false;
              sizeCard(card);
            }
            // Limit the output using the expanded clone's dimensions.
            var width = Math.max(clone.documentElement.scrollWidth, clone.body.scrollWidth);
            var height = Math.max(clone.documentElement.scrollHeight, clone.body.scrollHeight);
            settings.scale = Math.min(window.devicePixelRatio || 1, 2, 16000 / Math.max(width, height), Math.sqrt(14000000 / (width * height)));
          }
        };
        try {
          render(document.body, settings).then(function (canvas) {
            canvas.toBlob(function (data) { if (data) resolve(data); else reject(new Error('无法编码整页 PNG。')); }, 'image/png');
          }, reject).catch(reject);
        } catch (exception) { reject(exception); }
      });
    });
  }

  function exportScreenshot(toClipboard) {
    if (capturing || !report || runButton.disabled) return;
    var clipboard = window.navigator.clipboard;
    if (!window.Promise || !window.HTMLCanvasElement || !HTMLCanvasElement.prototype.toBlob) {
      notify('当前浏览器无法生成整页截图。');
      return;
    }
    if (toClipboard && (!clipboard || !clipboard.write || !window.ClipboardItem)) {
      notify('当前浏览器无法复制图片，可下载整页截图。');
      return;
    }
    capturing = true;
    setScreenshotActions(true);
    notify('正在生成整页截图…');
    var filename = reportName() + '-screenshot.png';
    var png = renderScreenshot(currentRun, report);
    var failure;
    var action;
    function finish(message) {
      capturing = false;
      setScreenshotActions(runButton.disabled || !report);
      notify(message);
    }
    if (toClipboard) {
      png = png.catch(function (error) { failure = error; throw error; });
      try { action = clipboard.write([new window.ClipboardItem({ 'image/png': png })]); }
      catch (error) { png.catch(function () {}); finish('无法复制整页截图，可下载 PNG。'); return; }
    } else {
      action = png.then(function (blob) {
        if (!downloadBlob(blob, filename)) throw new Error('当前浏览器无法保存整页 PNG。');
      });
    }
    action.then(function () { finish(toClipboard ? '已复制整页截图。' : '已开始下载整页截图。'); }, function (error) {
      var cause = failure || (!toClipboard && error);
      finish(cause && cause.message ? cause.message : '无法复制整页截图，可下载 PNG。');
    });
  }

  function showQr() {
    var version = openDialog('报告二维码');
    var current = report;
    var filename = reportName();
    var hint = append(modalBody, 'p', 'modal-help', '正在压缩诊断报告…');
    var status = messageNode();
    files.load('pako', function (error, codec) {
      if (version !== dialogVersion) return;
      if (error) { unavailable(error.message); return; }
      files.load('qrcode', function (qrError, encoder) {
        if (version !== dialogVersion) return;
        if (qrError) { unavailable(qrError.message); return; }
        try { render(files.pack(current, codec), encoder); }
        catch (exception) { unavailable(exception.message || '当前环境无法生成二维码。'); }
      });
    });
    function unavailable(reason) {
      hint.hidden = true;
      message(status, reason, true);
      var actions = append(modalBody, 'div', 'modal-actions');
      button(actions, '重新加载', showQr);
      button(actions, '下载 JSON', exportReport, 'btn-outline', 'download-simple');
    }
    function render(parts, encoder) {
      var frame = make('div', 'qr-frame');
      modalBody.insertBefore(frame, status);
      var canvas = append(frame, 'canvas');
      canvas.setAttribute('role', 'img');
      var nav = make('div', 'qr-nav');
      modalBody.insertBefore(nav, status);
      var previous = button(nav, '上一张', function () { show(index - 1); });
      var progress = append(nav, 'strong');
      progress.setAttribute('aria-live', 'polite');
      var next = button(nav, '下一张', function () { show(index + 1); });
      var actions = make('div', 'modal-actions qr-actions');
      modalBody.insertBefore(actions, status);
      var index = 0;
      function show(position) {
        if (position < 0 || position >= parts.length) return;
        files.draw(canvas, parts[position], encoder);
        index = position;
        canvas.setAttribute('aria-label', '报告二维码，第 ' + (index + 1) + ' 张，共 ' + parts.length + ' 张');
        set(progress, (index + 1) + ' / ' + parts.length);
        if (document.activeElement === previous && index === 0) next.focus();
        if (document.activeElement === next && index === parts.length - 1) previous.focus();
        previous.disabled = index === 0;
        next.disabled = index === parts.length - 1;
      }
      set(hint, parts.length > 1 ? '完整报告已分成 ' + parts.length + ' 张。接收方可在「导入报告」中上传全部图片，或粘贴扫描得到的全部文本。' : '接收方可在「导入报告」中上传二维码图片，或粘贴扫描得到的文本。');
      nav.hidden = parts.length < 2;
      show(0);
      var text = parts.join('\n');
      var share = { title: 'Polaris Webpage Doctor 诊断报告', text: text };
      var navigator = window.navigator;
      function copyQrText(shared) {
        copy(text, function (ok) {
          message(status, ok ? (shared ? '已复制全部二维码文本，可直接粘贴分享。' : '已复制全部二维码文本。') : '请手动复制已选中的二维码文本。', !ok);
        });
      }
      button(actions, '分享二维码文本', function () {
        try {
          if (navigator.share && (!navigator.canShare || navigator.canShare(share))) {
            navigator.share(share).then(function () {
              if (version === dialogVersion) message(status, '已分享二维码文本。');
            }, function (error) {
              if (version === dialogVersion && (!error || error.name !== 'AbortError')) copyQrText(true);
            });
            return;
          }
        } catch (error) { /* Fall back to the text clipboard. */ }
        copyQrText(true);
      });
      button(actions, '复制全部二维码文本', function () { copyQrText(false); });
      button(actions, '保存本张二维码', function () {
        var name = filename + '-' + (index + 1) + '-of-' + parts.length + '.png';
        if (!('download' in document.createElement('a'))) { message(status, '当前环境无法直接保存图片，请截图或复制分片文本。', true); return; }
        try { download(canvas.toDataURL('image/png'), name); }
        catch (exception) { message(status, '无法保存图片，请截图或复制分片文本。', true); }
      }, 'btn-outline', 'download-simple');
    }
  }

  function importDialog() {
    var version = openDialog('导入诊断报告');
    var state = { id: '', parts: [], total: 0, received: 0 };
    var busy = false;
    var uploadLabel = append(modalBody, 'label', 'import-label', '报告文件 / 二维码图片');
    uploadLabel.htmlFor = 'import-files';
    var input = append(modalBody, 'input', 'import-file');
    input.id = 'import-files';
    input.type = 'file';
    input.accept = '.json,application/json,image/*';
    input.multiple = true;
    var textLabel = append(modalBody, 'label', 'import-label', '二维码文本');
    textLabel.htmlFor = 'import-text';
    var text = append(modalBody, 'textarea', 'import-text');
    text.id = 'import-text';
    text.placeholder = 'WD1:…（可一次粘贴多行）';
    text.spellcheck = false;
    var actions = append(modalBody, 'div', 'modal-actions');
    var status = messageNode();
    var apply = button(actions, '解析文本', function () { consume(text.value, false); });
    var reset = button(actions, '清除已收集分片', function () {
      state = { id: '', parts: [], total: 0, received: 0 };
      reset.hidden = true;
      message(status, '已清除分片。');
    });
    reset.hidden = true;

    function setBusy(value) {
      busy = input.disabled = apply.disabled = reset.disabled = value;
    }
    function accept(data) {
      currentRun++;
      showReport(data, true);
      closeDialog();
      notify('诊断报告已导入');
    }
    function consume(value, fromFile) {
      if (busy || version !== dialogVersion) return;
      try {
        if (fromFile || /^\s*\{/.test(value)) { accept(files.parse(value)); return; }
        state = files.ingest(value, state);
        if (!input.disabled) text.value = '';
        reset.hidden = false;
        if (state.received < state.total) {
          message(status, '已收集 ' + state.received + ' / ' + state.total + ' 张，请继续导入剩余分片。');
          return;
        }
        setBusy(true);
        message(status, '正在校验并解压报告…');
        files.load('pako', function (error, codec) {
          if (version !== dialogVersion) return;
          setBusy(false);
          try { if (error) throw error; accept(files.unpack(state.parts.join(''), state.id, codec)); }
          catch (exception) { message(status, exception.message, true); }
        });
      } catch (exception) { message(status, exception.message, true); }
    }

    input.addEventListener('change', function () {
      if (!input.files || !input.files.length || busy) return;
      var selected = Array.prototype.slice.call(input.files);
      input.value = '';
      if (!window.FileReader) { message(status, '当前浏览器无法读取本地文件，请粘贴二维码文本。', true); return; }
      var json = selected.filter(function (file) { return /\.json$/i.test(file.name) || file.type === 'application/json'; });
      if (json.length) {
        if (selected.length > 1) { message(status, '每次请选择一个 JSON 报告。', true); return; }
        if (json[0].size > files.maxJson * 4) { message(status, '报告文件超出大小限制。', true); return; }
        var reader = new FileReader();
        setBusy(true);
        reader.onload = function () { if (version === dialogVersion) { setBusy(false); consume(reader.result, true); } };
        reader.onerror = function () { if (version === dialogVersion) { setBusy(false); message(status, '无法读取报告文件。', true); } };
        reader.readAsText(json[0], 'utf-8');
        return;
      }
      if (selected.length > 32) { message(status, '每次最多可选 32 张图片。', true); return; }
      setBusy(true);
      message(status, '正在识别二维码…');
      files.load('jsQR', function (error, decoder) {
        if (version !== dialogVersion) return;
        if (error) { setBusy(false); message(status, error.message, true); return; }
        var found = [];
        var problems = [];
        function readNext(index) {
          if (version !== dialogVersion) return;
          if (index === selected.length) {
            setBusy(false);
            if (found.length) consume(found.join('\n'), false);
            if (problems.length && version === dialogVersion && !busy) {
              message(status, (found.length ? status.textContent + ' ' : '') + problems[0] + (problems.length > 1 ? ' 另有 ' + (problems.length - 1) + ' 张无法读取。' : ''), true);
            }
            return;
          }
          files.readImage(selected[index], decoder, function (decodeError, value) {
            if (decodeError) problems.push(decodeError.message);
            else found.push(value);
            readNext(index + 1);
          });
        }
        readNext(0);
      });
    });
  }

  byId('close-modal').addEventListener('click', closeDialog);
  modal.addEventListener('click', function (event) { if (event.target === modal) closeDialog(); });
  document.addEventListener('keydown', function (event) {
    if (modal.hidden) return;
    if (event.key === 'Escape' || event.keyCode === 27) { event.preventDefault(); closeDialog(); }
    if (event.key === 'Tab' || event.keyCode === 9) {
      var controls = modal.querySelectorAll('button, input, textarea, [tabindex]');
      var active = [];
      for (var i = 0; i < controls.length; i++) if (!controls[i].disabled && controls[i].offsetWidth > 0) active.push(controls[i]);
      if (event.shiftKey && document.activeElement === active[0]) { event.preventDefault(); active[active.length - 1].focus(); }
      else if (!event.shiftKey && document.activeElement === active[active.length - 1]) { event.preventDefault(); active[0].focus(); }
    }
  });
  expandAll.addEventListener('click', function () {
    var expand = !allExpanded();
    cards.forEach(function (card) { card.set(expand); });
    expandLabel();
  });
  runButton.addEventListener('click', run);
  ipButton.addEventListener('click', refreshIp);
  addressButton.addEventListener('click', function () { showAddress(addressButton.getAttribute('aria-pressed') !== 'true'); });
  byId('download-report').addEventListener('click', exportReport);
  byId('copy-screenshot').addEventListener('click', function () { exportScreenshot(true); });
  byId('download-screenshot').addEventListener('click', function () { exportScreenshot(false); });
  byId('show-json').addEventListener('click', function () { try { viewJson(); } catch (error) { closeDialog(); notify(error.message); } });
  byId('show-qr').addEventListener('click', showQr);
  byId('import-report').addEventListener('click', importDialog);
  byId('import-report').disabled = false;
  byId('connection-summary').hidden = false;
  byId('startup-note').hidden = true;
  window.setTimeout(run, 0);
}(window, document));
