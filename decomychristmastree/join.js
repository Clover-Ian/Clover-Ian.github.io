(() => {
  const input = document.getElementById('codeInput');
  const button = document.getElementById('goBtn');
  const note = document.getElementById('note');

  function fail(text) {
    note.textContent = text;
    note.classList.add('is-error');
  }

  function go() {
    const raw = (input.value || '').trim().toUpperCase().replace(/[^0-9A-Z]/g, '');
    if (!raw) { fail('Paste a code first.'); input.focus(); return; }
    if (raw.length !== 6) { fail('An invite code is 6 characters — check it again.'); return; }

    location.href = `play.html?code=${encodeURIComponent(raw)}`;
  }

  button.addEventListener('click', go);
  input.addEventListener('keydown', (event) => { if (event.key === 'Enter') go(); });

  const preset = new URLSearchParams(location.search).get('code');
  if (preset) input.value = preset.toUpperCase();
})();
