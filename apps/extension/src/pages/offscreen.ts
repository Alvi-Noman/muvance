/** The hidden page that copies text for the background. */
chrome.runtime.onMessage.addListener((message: { copy?: string }) => {
  if (typeof message?.copy !== 'string') return;
  const field = document.getElementById('text') as HTMLTextAreaElement;
  field.value = message.copy;
  field.select();
  document.execCommand('copy');
});
