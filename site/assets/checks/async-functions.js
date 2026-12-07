async function probeAsync() {
  return 'async-functions';
}

probeAsync().then(function (value) {
  if (value === 'async-functions') window.__wd_async_functions = 'async-functions';
});
