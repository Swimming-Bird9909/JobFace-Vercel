(() => {
  const form = document.getElementById('crop-check');
  const result = form.querySelector('output');
  const fields = [...form.querySelectorAll('input')];
  const w = Number(form.dataset.width), h = Number(form.dataset.height);
  const px = n => Number(n.toFixed(1));
  form.addEventListener('input', () => { result.textContent = ''; });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const [x, y] = fields.map(field => field.valueAsNumber);
    if (x * y > 60000000) {
      result.textContent = 'This image exceeds the 60 megapixel limit. Resize it before cropping.';
      return;
    }
    // 与照片工具使用相同的居中缩放比例。显示原图像素，便于检查剪掉的部分。
    const scale = Math.max(w / x, h / y);
    const dx = px((x - w / scale) / 2), dy = px((y - h / scale) / 2);
    const trim = dx > 0 ? 'About ' + dx + ' px off each side.' :
      dy > 0 ? 'About ' + dy + ' px off both the top and the bottom.' : 'No visible trimming.';
    result.textContent = trim + ' Output: ' + w + ' × ' + h + ' JPG.' +
      (scale > 1 ? ' The crop will be enlarged. Use a larger original for sharper detail.' : '');
  });
  form.hidden = false;
})();
