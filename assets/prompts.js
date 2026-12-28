// 只复制本页公开的示例，不读取用户剪贴板或发送内容。
document.querySelectorAll('blockquote.prompt').forEach((prompt, i) => {
  const row = document.createElement('div');
  row.className = 'prompt-actions';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'secondary';
  button.textContent = 'Copy prompt ' + (i + 1);
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  button.addEventListener('click', async () => {
    status.textContent = '';
    try {
      await navigator.clipboard.writeText(prompt.innerText);
      status.textContent = 'Copied. Replace the bracketed text with your own notes.';
    } catch {
      const selection = window.getSelection();
      selection.selectAllChildren(prompt);
      status.textContent = 'Use Copy on the selected text.';
    }
  });
  row.append(button, status);
  prompt.after(row);
});
