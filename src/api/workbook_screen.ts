/** Local workbook interface. Assets are compiled into the service; no third-party UI resources are loaded. */
export const workbook_html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Workbook setup · OTC Automation</title><link rel="stylesheet" href="/ui/workbook.css"><script defer src="/ui/workbook.js"></script></head>
<body><header><a class="brand" href="/">OTC<span>Automation</span></a><span class="badge">Simulation workspace</span></header>
<main><div class="intro"><p class="eyebrow">WORKBOOK SETUP</p><h1>Start with your Excel workbook.</h1><p>Download the sample, replace the dummy values, then choose the file you want to use.</p></div>
<div class="cards"><section class="card"><span class="step">01</span><h2>Get the correct format</h2><p>A fresh Excel workbook with the Header, Detail and Others sheets, required columns and dummy values.</p><button id="download_sample" class="secondary" type="button">Download sample Excel</button><p class="hint">Available anytime, even if you delete your previous copy.</p><p id="download_status" role="status"></p></section>
<section class="card"><span class="step">02</span><h2>Choose your workbook</h2><p>Update the sample in Excel and save it. Choose your completed workbook using the file picker.</p><button id="choose_workbook" class="primary" type="button">Choose Excel file</button><input id="workbook_file" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" aria-label="Excel workbook" hidden><p class="hint">Excel .xlsx files, up to 5 MB.</p><p id="file_status" role="status">No workbook selected.</p></section></div>
<section class="review card" aria-labelledby="review_heading"><div class="review_header"><div><p class="eyebrow">SELECTED WORKBOOK</p><h2 id="review_heading">Review your selection</h2></div><span id="ready_status" class="badge">Choose a file to begin</span></div>
<p id="selected_file">Your selected filename and matching cases will appear here.</p>
<form id="filter_form"><fieldset id="filters" disabled><div class="filter_fields"><div><label for="selection">Test numbers</label><input aria-describedby="selection_help" id="selection" name="selection" value="all" maxlength="2000" placeholder="all or 1,3-5" required><small id="selection_help">Use all, individual numbers or inclusive ranges.</small></div><label>Requested date <span class="optional">(optional)</span><input id="date_filter" name="date" type="date"></label><button type="submit" class="secondary">Preview selection</button></div></fieldset></form>
<div id="error_message" role="alert" hidden></div><p id="preview_summary" role="status">No cases to preview yet.</p>
<div id="preview_table" hidden><table><thead><tr><th scope="col">Test number</th><th scope="col">Detail lines</th></tr></thead><tbody id="preview_rows"></tbody></table></div>
</section><footer>Sample values are fictional. This workspace validates Excel input only; no JDE transactions are performed.</footer></main></body></html>`;

export const workbook_css = `
:root{color-scheme:light;font-family:Segoe UI,Arial,sans-serif;color:#172b35;background:#f5f7f8;font-size:15px}*{box-sizing:border-box}body{margin:0}header{height:76px;background:#fff;border-bottom:1px solid #dfe5e8;display:flex;align-items:center;justify-content:space-between;padding:0 max(28px,calc((100vw - 1040px)/2))}.brand{font-size:19px;font-weight:700;letter-spacing:-.5px;color:#173b3d;text-decoration:none}.brand span{font-weight:400;margin-left:8px;color:#5b6c75}.badge{display:inline-block;font-size:12px;background:#edf3f3;color:#3c6061;padding:7px 11px;border-radius:6px;font-weight:600}main{max-width:1096px;margin:auto;padding:46px 28px 32px}.intro{margin-bottom:30px}.eyebrow{font-size:11px;font-weight:700;letter-spacing:1.5px;color:#587074;margin:0 0 10px}h1{font-size:34px;line-height:1.2;font-weight:650;letter-spacing:-1px;margin:0 0 14px}h2{font-size:19px;line-height:1.4;margin:14px 0 10px;font-weight:650}p{color:#5a6c75;line-height:1.65;margin:0 0 18px}.cards{display:grid;grid-template-columns:1fr 1fr;gap:20px}.card{background:#fff;border:1px solid #dce4e7;border-radius:12px;padding:26px}.step{font-size:12px;display:inline-flex;align-items:center;justify-content:center;width:31px;height:31px;border:1px solid #cedcde;border-radius:8px;color:#356367;font-weight:700}button{font:inherit;font-weight:600;border:1px solid transparent;padding:11px 18px;border-radius:7px;cursor:pointer;min-height:44px}.primary{background:#176961;color:#fff}.primary:hover{background:#10584f}.secondary{background:#fff;border-color:#b9cbd0;color:#234e51}.secondary:hover{background:#f2f7f7}button:disabled{opacity:.55;cursor:wait}button:focus-visible,input:focus-visible,a:focus-visible{outline:3px solid #68aaa7;outline-offset:3px}.hint,small{font-size:12px;color:#74838a}.hint{margin:13px 0 0}.review{margin-top:24px}.review_header{display:flex;align-items:center;justify-content:space-between;gap:18px}.review h2{margin:0 0 12px}#selected_file{overflow-wrap:anywhere}fieldset{border:0;padding:0;margin:0}.filter_fields{display:grid;grid-template-columns:1.3fr 1fr auto;gap:18px;align-items:start;border-top:1px solid #e5eaec;padding-top:22px}label{display:flex;flex-direction:column;gap:8px;font-size:13px;font-weight:600}.filter_fields>div{display:flex;flex-direction:column;gap:8px}.filter_fields small{font-weight:400;line-height:1.5}.optional{font-weight:400;color:#74838a;display:contents}input{min-width:0;border:1px solid #cbd7dc;border-radius:6px;padding:10px 12px;min-height:42px;font:inherit;color:#172b35;background:#fff}.filter_fields button{margin-top:25px}#preview_summary{margin-top:20px;margin-bottom:10px;font-size:13px}table{border-collapse:collapse;width:100%;text-align:left;font-size:13px}th{color:#62777b;background:#f5f8f9;font-weight:600}th,td{padding:12px 16px;border-bottom:1px solid #e6ecef}#error_message{background:#fff2f0;border:1px solid #edc5bd;border-radius:6px;color:#993c2b;padding:12px;margin-top:18px;overflow-wrap:anywhere}#download_status,#file_status{margin:12px 0 0;font-size:13px;overflow-wrap:anywhere}footer{font-size:12px;color:#78878d;text-align:center;padding:26px 0 0;line-height:1.6}[hidden]{display:none!important}@media(max-width:700px){header{padding:0 20px;height:68px}.brand{font-size:16px}header .badge{font-size:10px}main{padding:30px 18px}h1{font-size:27px}.cards{grid-template-columns:1fr}.card{padding:22px}.filter_fields{grid-template-columns:1fr}.filter_fields button{margin:0}.review_header{align-items:start;flex-direction:column}.review_header .badge{margin-bottom:14px}}
`;

export const workbook_js = String.raw`
'use strict';
const by_id = id => document.getElementById(id);
const excel_type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
let selected_workbook = null;
let busy = false;

function show_error(message) {
  by_id('error_message').textContent = message;
  by_id('error_message').hidden = !message;
}
function set_busy(value) {
  busy = value;
  by_id('choose_workbook').disabled = value;
  by_id('filters').disabled = value || !selected_workbook;
}
function clear_preview() {
  by_id('preview_rows').replaceChildren();
  by_id('preview_table').hidden = true;
  by_id('preview_summary').textContent = 'No cases to preview yet.';
}
async function request(url, options = {}) {
  const response = await fetch(url, { ...options, credentials: 'same-origin', signal: AbortSignal.timeout(30000) });
  if (!response.ok) {
    const body = await response.json();
    throw new Error(body.error?.message || 'The request could not be completed.');
  }
  return response;
}
async function preview() {
  if (!selected_workbook) return;
  clear_preview();
  const input = {
    selection: by_id('selection').value.trim(),
    date: by_id('date_filter').value,
    date_column: 'RequestedDate',
  };
  const response = await request('/workbooks/' + selected_workbook.id + '/preview', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
  });
  const data = await response.json();
  for (const entry of data.cases) {
    const row = document.createElement('tr');
    for (const value of [entry.test_no, entry.line_count]) {
      const cell = document.createElement('td');
      cell.textContent = String(value);
      row.appendChild(cell);
    }
    by_id('preview_rows').appendChild(row);
  }
  const count = data.cases.length;
  by_id('preview_summary').textContent = count + ' matching case' + (count === 1 ? '' : 's') + ' ready to use.';
  by_id('preview_table').hidden = false;
  by_id('ready_status').textContent = 'Workbook ready';
}

by_id('choose_workbook').addEventListener('click', () => by_id('workbook_file').click());
by_id('workbook_file').addEventListener('change', async event => {
  const file = event.target.files?.[0];
  event.target.value = ''; // Permit choosing the same workbook again after editing it in Excel.
  if (!file || busy) return;
  selected_workbook = null;
  clear_preview();
  show_error('');
  by_id('selected_file').textContent = file.name;
  by_id('ready_status').textContent = 'Validating workbook';
  by_id('file_status').textContent = 'Checking file format and required columns…';
  by_id('selection').value = 'all';
  by_id('date_filter').value = '';
  set_busy(true);
  try {
    if (!file.name.toLowerCase().endsWith('.xlsx')) throw new Error('Choose an Excel .xlsx workbook.');
    if (file.size > 5 * 1024 * 1024) throw new Error('Choose a workbook smaller than 5 MB.');
    const response = await request('/workbooks', {
      method: 'POST', headers: { 'Content-Type': excel_type, 'X-Workbook-Name': encodeURIComponent(file.name), 'X-Workbook-Name-Encoding': 'uri' }, body: file,
    });
    selected_workbook = (await response.json()).workbook;
    by_id('file_status').textContent = 'Selected: ' + file.name;
    await preview();
  } catch (error) {
    selected_workbook = null;
    by_id('ready_status').textContent = 'Choose a valid workbook';
    by_id('file_status').textContent = 'This workbook could not be used.';
    show_error(error.message || 'Unable to validate the workbook.');
  } finally { set_busy(false); }
});

by_id('filter_form').addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || !selected_workbook) return;
  show_error('');
  set_busy(true);
  by_id('ready_status').textContent = 'Checking filters';
  try { await preview(); }
  catch (error) { by_id('ready_status').textContent = 'Review your filters'; show_error(error.message); }
  finally { set_busy(false); }
});

by_id('download_sample').addEventListener('click', async () => {
  const button = by_id('download_sample');
  button.disabled = true;
  by_id('download_status').textContent = '';
  try {
    // Request the native Save As picker directly from the user gesture when available.
    const handle = typeof window.showSaveFilePicker === 'function' ? await window.showSaveFilePicker({
      suggestedName: 'sales_order_entry_sample.xlsx',
      types: [{ description: 'Excel workbook', accept: { [excel_type]: ['.xlsx'] } }],
    }) : null;
    const response = await request('/workbooks/template');
    const blob = await response.blob();
    if (handle) {
      const writable = await handle.createWritable();
      try { await writable.write(blob); await writable.close(); }
      catch (error) { await writable.abort(); throw error; }
      by_id('download_status').textContent = 'Sample saved. Update the dummy values in Excel, then choose your file.';
    } else {
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'sales_order_entry_sample.xlsx';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      by_id('download_status').textContent = 'Download started. Update the dummy values in Excel, then choose your file.';
    }
  } catch (error) {
    by_id('download_status').textContent = error.name === 'AbortError' ? 'Save cancelled. You can download the sample anytime.' : (error.message || 'Unable to download the sample.');
  } finally { button.disabled = false; }
});
`;
