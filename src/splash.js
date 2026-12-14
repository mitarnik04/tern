// Text of the start screen (#splash), set before anything else loads. main passes the language and,
// on the first start of a new version, why this start takes longer. renderer.js removes the screen
// once the interface is ready.
(() => {
  const q = new URLSearchParams(location.search);
  const en = q.get('lang') === 'en';
  const first = q.get('first');
  document.getElementById('splash-text').textContent = en ? 'Loading Tern …' : 'Tern wird geladen …';
  if (!first) return;
  const lead = first === 'update'
    ? (en ? `First start after the update to ${q.get('v')}.` : `Erster Start nach dem Update auf ${q.get('v')}.`)
    : (en ? 'First start.' : 'Erster Start.');
  document.getElementById('splash-hint').textContent = `${lead} ${en
    ? 'Your virus scanner checks the new files once, so this start takes a little longer. This happens only once.'
    : 'Dein Virenscanner prüft die neuen Dateien einmal, darum dauert dieser Start etwas länger. Das passiert nur dieses Mal.'}`;
  document.getElementById('splash').classList.add('first');
})();
