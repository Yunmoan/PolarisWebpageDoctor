(function (window, document) {
  'use strict';

  var maxJson = 96 * 1024;
  var chunkSize = 560;
  var maxParts = 32;
  var aliases = {
    pako: ['pako.es5.min.js', '压缩组件'], qrcode: ['qrcode.js', '二维码编码器'],
    jsQR: ['jsQR.js', '二维码识别组件'], html2canvas: ['html2canvas.min.js', '截图组件'],
    wordmark: ['../wordmark.svg', '页头标志']
  };
  var currentScript = document.currentScript;
  var vendorPath = currentScript && currentScript.src ? currentScript.src.replace(/[^/]*$/, 'vendor/') : './assets/vendor/';
  var pending = {};

  function load(name, callback) {
    if (window[name]) { callback(null, window[name]); return; }
    if (pending[name]) { pending[name].push(callback); return; }
    pending[name] = [callback];
    var component = aliases[name];
    var script = document.createElement('script');
    var timer = window.setTimeout(function () { finish(new Error('加载' + component[1] + '超时。')); }, 8000);
    function finish(error) {
      window.clearTimeout(timer);
      script.onload = script.onerror = null;
      if (script.parentNode) script.parentNode.removeChild(script);
      var queue = pending[name];
      delete pending[name];
      for (var i = 0; i < queue.length; i++) queue[i](error, window[name]);
    }
    script.onload = function () { finish(window[name] ? null : new Error(component[1] + '未成功初始化。')); };
    script.onerror = function () { finish(new Error('无法加载' + component[1] + '。')); };
    script.src = vendorPath + component[0];
    document.head.appendChild(script);
  }

  function validString(value, limit) { return typeof value === 'string' && value.length <= limit; }

  function parse(json) {
    if (json.length > maxJson) throw new Error('报告文件超出大小限制。');
    var data;
    try { data = JSON.parse(json.replace(/^\uFEFF/, '')); }
    catch (error) { throw new Error('无法读取 JSON，请选择 Polaris Webpage Doctor 导出的报告。'); }
    if (!data || data.format !== 'website-doctor' || data.schemaVersion !== 1) throw new Error('无法识别该报告格式或版本。');
    if (!validString(data.capturedAt, 32) || !/^\d{4}-\d\d-\d\dT/.test(data.capturedAt) ||
        isNaN(new Date(data.capturedAt).getTime()) || !validString(data.toolVersion, 32) ||
        typeof data.durationMs !== 'number' || !isFinite(data.durationMs) || data.durationMs < 0 ||
        !Array.isArray(data.groups) || data.groups.length < 1 || data.groups.length > 6) throw new Error('报告元数据无效。');
    var known = window.WebsiteDoctorProbes.groups;
    var clean = { format: 'website-doctor', schemaVersion: 1, toolVersion: data.toolVersion,
      capturedAt: data.capturedAt, durationMs: data.durationMs, groups: [] };
    var usedGroups = {};
    for (var i = 0; i < data.groups.length; i++) {
      var group = data.groups[i], recognized = false;
      if (!group) throw new Error('报告的检测分类无效。');
      for (var j = 0; j < known.length; j++) if (known[j].id === group.id) recognized = true;
      if (!recognized || usedGroups[group.id] || !Array.isArray(group.checks) || !group.checks.length || group.checks.length > 100) {
        throw new Error('报告的检测分类无效。');
      }
      usedGroups[group.id] = true;
      var cleanedGroup = { id: group.id, checks: [] }, usedChecks = {};
      for (var k = 0; k < group.checks.length; k++) {
        var item = group.checks[k];
        if (!item || !validString(item.id, 50) || !/^[a-z0-9-]+$/.test(item.id) || usedChecks['id-' + item.id] ||
            !validString(item.label, 100) || !validString(item.status, 11) || !/^(pass|warn|unsupported|info)$/.test(item.status) ||
            !validString(item.detail, 2400)) throw new Error('报告的检测条目无效。');
        usedChecks['id-' + item.id] = true;
        cleanedGroup.checks.push({ id: item.id, label: item.label, status: item.status, detail: item.detail });
      }
      clean.groups.push(cleanedGroup);
    }
    return clean;
  }

  function safeJson(report) {
    var json = JSON.stringify(report, null, 2);
    if (json.length > maxJson) throw new Error('报告超出本工具的导出大小限制。');
    return json;
  }

  function checksum(value) {
    var hash = 5381;
    for (var i = 0; i < value.length; i++) hash = ((hash * 33) ^ value.charCodeAt(i)) >>> 0;
    return ('0000000' + hash.toString(16)).slice(-8);
  }

  function pack(report, codec) {
    var json = safeJson(report);
    var bytes = codec.deflate(json);
    var binary = '';
    for (var i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    var base64 = window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    var total = Math.ceil(base64.length / chunkSize);
    if (total > maxParts) throw new Error('报告超出二维码容量，请使用 JSON 文件。');
    var id = checksum(base64);
    var parts = [];
    for (var part = 0; part < total; part++) {
      parts.push('WD1:' + id + ':' + (part + 1) + '/' + total + ':' + base64.slice(part * chunkSize, (part + 1) * chunkSize));
    }
    return parts;
  }

  function unpack(base64, id, codec) {
    if (checksum(base64) !== id) throw new Error('报告校验失败，请重新导入完整分片。');
    var binary, inflater;
    var pieces = [], length = 0;
    try {
      binary = window.atob(base64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((base64.length + 3) % 4));
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      inflater = new codec.Inflate({ to: 'string', chunkSize: 4096 });
      inflater.onData = function (piece) {
        length += piece.length;
        if (length > maxJson) throw new Error('Too large');
        pieces.push(piece);
      };
      if (!inflater.push(bytes, true) || !inflater.ended || inflater.err) throw new Error('Bad compressed data');
    } catch (error) { throw new Error('报告压缩数据无效或超出大小限制。'); }
    return parse(pieces.join(''));
  }

  function ingest(text, state) {
    if (text.length > maxParts * (chunkSize + 30)) throw new Error('二维码文本超出大小限制。');
    var tokens = text.replace(/^\s+|\s+$/g, '').split(/\s+/);
    var next = { id: state.id, parts: state.parts.slice(), total: state.total, received: state.received };
    for (var i = 0; i < tokens.length; i++) {
      var item = /^WD1:([0-9a-f]{8}):([1-9]\d?)\/([1-9]\d?):([a-zA-Z0-9_-]+)$/.exec(tokens[i]);
      if (!item) throw new Error('未识别到有效的 Polaris Webpage Doctor 二维码文本。');
      var position = Number(item[2]), total = Number(item[3]), content = item[4];
      if (position > total || total > maxParts || content.length > chunkSize || (position < total && content.length !== chunkSize)) {
        throw new Error('二维码分片编号或长度无效。');
      }
      if (next.id && (next.id !== item[1] || next.total !== total)) throw new Error('二维码属于另一份报告，请先清除已收集分片。');
      if (next.parts[position - 1] && next.parts[position - 1] !== content) throw new Error('同编号分片的内容不一致。');
      if (!next.parts[position - 1]) next.received++;
      next.id = item[1];
      next.total = total;
      next.parts[position - 1] = content;
    }
    return next;
  }

  function draw(canvas, content, encoder) {
    var qr = encoder(0, 'M');
    qr.addData(content, 'Byte');
    qr.make();
    var cells = qr.getModuleCount();
    canvas.width = canvas.height = (cells + 8) * 5;
    var context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#13232b';
    for (var y = 0; y < cells; y++) {
      for (var x = 0; x < cells; x++) if (qr.isDark(y, x)) context.fillRect((x + 4) * 5, (y + 4) * 5, 5, 5);
    }
  }

  function readImage(file, decoder, callback) {
    if (file.size > 12 * 1024 * 1024) { callback(new Error('二维码图片不可超过 12 MB。')); return; }
    var reader = new FileReader();
    reader.onerror = function () { callback(new Error('无法读取二维码图片。')); };
    reader.onload = function () {
      var image = new Image();
      image.onerror = function () { callback(new Error('该文件无法作为图片解码。')); };
      image.onload = function () {
        var output, error;
        try {
          var canvas = document.createElement('canvas');
          var scale = Math.min(1, 1400 / Math.max(image.width, image.height));
          canvas.width = Math.max(1, Math.round(image.width * scale));
          canvas.height = Math.max(1, Math.round(image.height * scale));
          var context = canvas.getContext('2d');
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          var decoded = decoder(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
          if (decoded) output = decoded.data;
          else error = new Error('图片中未识别到二维码，请使用清晰的单张二维码图片。');
        } catch (exception) { error = new Error('无法从图片读取二维码。'); }
        callback(error, output);
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  window.WebsiteDoctorReport = { maxJson: maxJson, json: safeJson, parse: parse, load: load, pack: pack,
    unpack: unpack, ingest: ingest, draw: draw, readImage: readImage };
}(window, document));
