const copyStatus = document.getElementById('copy-status');

if (navigator.clipboard?.writeText) {
  for (const button of document.querySelectorAll('[data-copy]')) {
    button.hidden = false;
    let resetLabel;
    button.addEventListener('click', async () => {
      const command = button.parentElement.querySelector('code');
      let status;
      try {
        await navigator.clipboard.writeText(command.textContent);
        button.textContent = button.dataset.copied;
        status = button.dataset.copied;
      } catch {
        const range = document.createRange();
        range.selectNodeContents(command);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        status = button.dataset.failed;
      }
      copyStatus.textContent = '';
      window.requestAnimationFrame(() => { copyStatus.textContent = status; });
      window.clearTimeout(resetLabel);
      resetLabel = window.setTimeout(() => { button.textContent = button.dataset.copy; }, 1800);
    });
  }
}
