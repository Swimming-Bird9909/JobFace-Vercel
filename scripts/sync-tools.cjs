// 首页是工具弹窗的唯一模板。为静态页面保留各自需要的表单，避免跨页加载。
const fs = require('node:fs');
const assert = require('node:assert/strict');
const template = /<dialog id="tool-dialog"[\s\S]*?<\/dialog>/;
const home = fs.readFileSync('index.html', 'utf8').match(template)[0];
for (const [folder, omit] of [['resume-photo','resume'],['professional-headshot','resume'],['resume-builder','photo'],
  ['blog/how-to-write-a-resume-summary','photo'], ['blog/resume-bullet-point-examples','photo']]) {
  const file = folder + '/index.html';
  const html = fs.readFileSync(file, 'utf8');
  const dialog = home.replace(new RegExp('<form id="' + omit + '-form"[^]*?</form>'), '');
  const updated = template.test(html) ? html.replace(template, dialog) : html.replace('</main>', '</main>' + dialog);
  assert(updated.includes(dialog) && !dialog.includes('id="' + omit + '-form"'));
  if (process.argv.includes('--check')) assert.equal(updated, html, '需要重新同步工具表单 ' + folder);
  else if (updated !== html) fs.writeFileSync(file, updated);
}
