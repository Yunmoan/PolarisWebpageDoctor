{
  const { value } = { value: 2 };
  const read = async () => await ({ current: value }?.current ?? 0);
  read().then(result => { if (result === 2) window.__wd_modern = 'modern'; });
}
