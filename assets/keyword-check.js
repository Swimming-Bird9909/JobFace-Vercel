// 本地短语核对。输入内容只用于页面显示，不写入网址、存储或统计。
(() => {
  const root = document.getElementById('keyword-check');
  const pane = root.querySelector('.keyword-panel');
  const phrases = root.querySelector('#role-terms');
  const draft = root.querySelector('#resume-excerpt');
  const status = root.querySelector('[role=status]');
  const results = root.querySelector('ul');
  const sample = root.querySelector('#example-terms');
  const normalize = s => s.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
  // 避免把 SQL 当作 MySQL 的一部分，保留 C++、C# 和 .NET 等符号。
  function contains(text, term) {
    let from = 0;
    while (from < text.length) {
      const i = text.indexOf(term, from);
      if (i < 0) return false;
      const end = i + term.length;
      const before = text[i - 1] || '', after = text[end] || '';
      const word = /[\p{L}\p{M}\p{N}_+#]/u;
      if (!word.test(before) && !word.test(after)) return true;
      from = i + 1;
    }
    return false;
  }
  function resetResults() {
    status.textContent = '';
    results.replaceChildren();
    sample.disabled = Boolean(phrases.value.trim() || draft.value.trim());
  }
  root.addEventListener('input', resetResults);
  sample.addEventListener('click', () => {
    phrases.value = 'Excel, order tracking, SQL';
    draft.value = 'Updated the order tracking sheet in Excel and flagged delayed shipments.';
    resetResults();
    root.querySelector('#compare-terms').focus();
  });
  root.querySelector('#clear-terms').addEventListener('click', () => {
    phrases.value = draft.value = '';
    resetResults();
    phrases.focus();
  });
  root.querySelector('#compare-terms').addEventListener('click', () => {
    resetResults();
    const terms = new Map();
    for (const phrase of phrases.value.split(/[,\n]/)) {
      const key = normalize(phrase);
      if (key && !terms.has(key)) terms.set(key, phrase.trim());
    }
    const text = normalize(draft.value);
    if (!terms.size || terms.size > 20 || !text) {
      const termError = !terms.size || terms.size > 20;
      status.textContent = termError ? 'Enter 1 to 20 phrases separated by commas or line breaks.' : 'Add a few lines from your resume first.';
      (termError ? phrases : draft).focus();
      return;
    }
    let count = 0;
    for (const [key, label] of terms) {
      const found = contains(text, key);
      if (found) count++;
      const item = document.createElement('li');
      const tag = document.createElement('strong');
      tag.textContent = found ? 'Found' : 'Not found';
      item.append(tag, document.createTextNode(label));
      results.append(item);
    }
    status.textContent = count + ' of ' + terms.size + ' exact matches. Check that each claim describes something you actually did.';
    status.focus();
  });
  resetResults();
  pane.hidden = false;
})();
