// 只访问公开旧域名，核实每个路径和查询参数是否都保留。
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const main = 'https://jobface.wezzik.com';
const urls = [...fs.readFileSync('sitemap.xml', 'utf8').matchAll(/<loc>(.*?)<\/loc>/g)].map(x => new URL(x[1]).pathname);
const proxy = process.env.JOBFACE_TEST_PROXY;
const failures = [];
for (const path of [...urls, '/sitemap.xml', '/resume-photo/?from=check']) {
  const args = ['-sS', '--retry', '1', '--max-time', '15', '-o', '/dev/null', '-w', '%{http_code} %{redirect_url}', 'https://jobface-three.vercel.app' + path];
  if (proxy) args.unshift('--proxy', proxy);
  const value = execFileSync('curl', args, { encoding: 'utf8' });
  if (value !== '308 ' + main + path) failures.push([path, value]);
}
assert.deepEqual(failures, []);
console.log('通过：旧域名的 ' + urls.length + ' 个页面及站点地图均永久跳转到对应正式网址，并保留测试参数。');
