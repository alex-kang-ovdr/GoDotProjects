const downloadButton = document.getElementById('download-assets');
const manifestLink = document.getElementById('asset-manifest');
const status = document.getElementById('asset-download-status');

const columns = ['hero', 'skin', 'status', 'category', 'scope', 'relativePath', 'destination', 'bytes'];

downloadButton.addEventListener('click', async () => {
  downloadButton.disabled = true;
  status.textContent = '';

  try {
    const response = await fetch(manifestLink.href);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const manifest = await response.json();
    const rows = [columns];
    for (const selection of manifest.selections) {
      const files = selection.files.length ? selection.files : [{}];
      for (const file of files) {
        rows.push(columns.map(column => file[column] ?? selection[column] ?? ''));
      }
    }

    const csv = rows.map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'paragon-assets.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    status.textContent = `파일 목록을 준비할 수 없습니다 (${error.message}).`;
  } finally {
    downloadButton.disabled = false;
  }
});
