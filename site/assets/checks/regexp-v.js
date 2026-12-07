try {
  var probe = new RegExp('[\p{ASCII}&&\p{Letter}]', 'v');
  if (probe.test('A') && !probe.test('1')) window.__wd_regexp_v = 'regexp-v';
} catch (error) {
  /* The engine rejected the v flag; leave the marker unset. */
}
