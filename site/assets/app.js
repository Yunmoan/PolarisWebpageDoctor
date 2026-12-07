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
        else failures.push(item.label);
      });
    });
    var score = passed + ' / ' + total + ' 项基线通过';
    if (failures.length) {
      var observed = failures.slice(0, 3).join('、');
      if (failures.length > 3) observed += '等 ' + failures.length + ' 项';
      setVerdict('attention', '现代网页基线需关注', observed, score, imported);
    } else if (unavailable) {
      setVerdict('', '基线信息不完整', '此报告缺少 ' + unavailable + ' 项可判定的基线结果。', score, imported);
    } else {
      setVerdict('passed', '现代网页基线测试通过', '脚本、常见布局和同源请求均通过本站测试。您应当可以正常访问大多数现代网站。', score, imported);
    }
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
