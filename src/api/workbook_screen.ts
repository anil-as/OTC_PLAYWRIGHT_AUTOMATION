/** Local workbook interface. Assets are compiled into the service; no third-party UI resources are loaded. */
export const workbook_html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>OTC Automation · OTC Automation</title><link rel="stylesheet" href="/ui/workbook.css"><script defer src="/ui/workbook.js"></script></head>
<body><header><span class="brand">OTC<span>Automation</span></span><span class="navigation"><button id="check_update" class="secondary" type="button" hidden>Check updates</button><button id="nav_run" class="secondary" type="button" hidden>Run</button><button id="nav_excel" class="secondary" type="button" aria-label="Excel setup" title="Excel setup" hidden><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 9h16M4 15h16M10 3v18"/></svg></button><details id="profile_menu" hidden><summary aria-label="Profile" title="Profile"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 22v-3a8 8 0 0 1 16 0v3"/></svg></summary><button id="change_credentials" class="secondary" type="button" hidden>Change JDE credentials</button></details> <span class="badge">Simulation workspace</span></span></header>
<main><div id="update_notice" class="card" role="status" hidden><span id="update_message"></span> <button id="install_update" class="primary" type="button" hidden>Download and update</button></div><section id="sign_in" class="card" hidden><p class="eyebrow">STEP 1 - JDE SIGN-IN</p><h1>Connect to JD Edwards</h1><p>Connect your Cisco VPN first. Credentials are used on this computer. You can optionally save them encrypted for your Windows user.</p><form id="login_form"><label>JDE user ID<input id="jde_user" autocomplete="username" maxlength="128" required></label><label>Password<input id="jde_password" type="password" autocomplete="off" maxlength="512" required></label><label class="remember"><input id="remember_credentials" type="checkbox" disabled>Remember credentials securely on this Windows account</label><button id="use_saved" class="secondary" type="button" hidden>Verify saved credentials</button><button class="primary" id="sign_in_button" type="submit">Verify sign-in</button></form><p id="login_status" role="status"></p></section>
<div id="workbook_setup"><div id="excel_setup"><div class="intro"><p class="eyebrow">WORKBOOK SETUP</p><h1>Start with your Excel workbook.</h1><p>Download the sample, replace the dummy values, then choose the file you want to use.</p></div>
<div class="cards"><section class="card"><span class="step">01</span><h2>Get the correct format</h2><p>A fresh Excel workbook with the Header, Detail and Others sheets, required columns and dummy values.</p><button id="download_sample" class="secondary" type="button">Download sample Excel</button><p class="hint">Available anytime, even if you delete your previous copy.</p><p id="download_status" role="status"></p></section>
<section class="card"><span class="step">02</span><h2>Choose your workbook</h2><p>Update the sample in Excel and save it. Choose your completed workbook using the file picker.</p><button id="choose_workbook" class="primary" type="button">Choose Excel file</button><input id="workbook_file" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" aria-label="Excel workbook" hidden><p class="hint">Excel .xlsx files, up to 5 MB.</p><p id="file_status" role="status">No workbook selected.</p></section></div>
<section class="review card" aria-labelledby="review_heading"><div class="review_header"><div><p class="eyebrow">SELECTED WORKBOOK</p><h2 id="review_heading">Review your selection</h2></div><span id="ready_status" class="badge">Choose a file to begin</span></div>
<p id="selected_file">Your selected filename and matching cases will appear here.</p>
<form id="filter_form"><fieldset id="filters" disabled><div class="filter_fields"><div><label for="selection">Test numbers</label><input aria-describedby="selection_help" id="selection" name="selection" value="all" maxlength="2000" placeholder="all or 1,3-5" required><small id="selection_help">Use all, individual numbers or inclusive ranges.</small></div><label>Requested date <span class="optional">(optional)</span><input id="date_filter" name="date" type="date"></label><button type="submit" class="secondary">Preview selection</button></div></fieldset></form>
<div id="error_message" role="alert" hidden></div><p id="preview_summary" role="status">No cases to preview yet.</p>
<div id="preview_table" hidden><table><thead><tr><th scope="col">Test number</th><th scope="col">Detail lines</th></tr></thead><tbody id="preview_rows"></tbody></table></div>
</section><button id="review_to_run" class="primary" type="button" hidden disabled>Continue to test run</button></div><section id="run_panel" class="card review" hidden><p class="eyebrow">LOCAL EXECUTION</p><h2>Run the selected tests</h2><p id="run_selection"></p><p id="workbook_path"></p><button id="view_excel" class="secondary" type="button">View / Edit Excel</button><p id="sign_in_notice" hidden>Use Profile to verify your JDE credentials before running.</p><div id="run_review"></div><p>This creates and updates JDE business records. Use approved test data. Keep VPN connected and this application open until the run finishes.</p><label><input type="checkbox" id="confirm_live">I reviewed the selected tests and approve submitting them to JDE.</label><button id="run_workflow" class="primary" type="button" disabled>Run in JDE</button><button id="back_to_excel" class="secondary" type="button">Back to Excel setup</button><button id="view_run" class="secondary" type="button" hidden>View last run</button></section><section id="execution_panel" class="card execution" hidden><p class="eyebrow">EXECUTION</p><h1>Run activity</h1><p id="execution_selection"></p><p id="run_status" role="status"></p><button id="return_to_run" class="secondary" type="button" disabled>Back to preparation</button><button id="check_run" class="secondary" type="button" hidden>Check submission status</button><button id="retry_request" class="secondary" type="button" hidden>Send the same request</button><section class="activity"><div class="review_header"><h2>Activity log</h2><label><input id="follow_log" type="checkbox" checked>Follow latest</label></div><pre id="activity_log" role="log" aria-label="Run activity" aria-live="off">Run activity will appear here.</pre></section><details id="run_details"><summary>Results and error details</summary><pre id="run_results"></pre></details></section></div><footer>Sample values are fictional. This workspace validates Excel input only; no JDE transactions are performed.</footer></main></body></html>`;

export const workbook_css = `
#execution_panel{margin-top:0}#execution_panel h1{font-size:28px}#execution_panel .activity label{flex-direction:row;align-items:center}#execution_panel #activity_log{height:calc(100vh - 370px);min-height:280px;max-height:none}#run_details{margin-top:20px}#run_details summary{cursor:pointer;font-weight:600}#run_results{max-height:300px;overflow:auto}#activity_log{background:#101e29;color:#d5e5eb;padding:18px;border-radius:8px;max-height:320px;min-height:160px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.6 Consolas,monospace}.activity{margin-top:24px}#run_panel .activity label{margin:0}.navigation{display:flex;align-items:center;gap:10px}#profile_menu{position:relative}#profile_menu summary{cursor:pointer;font-size:24px;padding:8px;list-style:none}#profile_menu button{position:absolute;right:0;top:48px;white-space:nowrap;box-shadow:0 4px 20px #0002}#workbook_path{overflow-wrap:anywhere;margin-top:14px}#run_review{margin:24px 0}#run_panel #run_review label{flex-direction:column;align-items:stretch}#run_panel .review{margin:0;padding:0;border:0}:root{color-scheme:light;font-family:Segoe UI,Arial,sans-serif;color:#172b35;background:#f5f7f8;font-size:15px}*{box-sizing:border-box}body{margin:0}header{position:sticky;top:0;z-index:10;height:76px;background:#fff;border-bottom:1px solid #dfe5e8;display:flex;align-items:center;justify-content:space-between;padding:0 max(28px,calc((100vw - 1040px)/2))}.brand{font-size:19px;font-weight:700;letter-spacing:-.5px;color:#173b3d;text-decoration:none}.brand span{font-weight:400;margin-left:8px;color:#5b6c75}.badge{display:inline-block;font-size:12px;background:#edf3f3;color:#3c6061;padding:7px 11px;border-radius:6px;font-weight:600}main{max-width:1096px;margin:auto;padding:46px 28px 32px}.intro{margin-bottom:30px}.eyebrow{font-size:11px;font-weight:700;letter-spacing:1.5px;color:#587074;margin:0 0 10px}h1{font-size:34px;line-height:1.2;font-weight:650;letter-spacing:-1px;margin:0 0 14px}h2{font-size:19px;line-height:1.4;margin:14px 0 10px;font-weight:650}p{color:#5a6c75;line-height:1.65;margin:0 0 18px}.cards{display:grid;grid-template-columns:1fr 1fr;gap:20px}.card{background:#fff;border:1px solid #dce4e7;border-radius:12px;padding:26px}.step{font-size:12px;display:inline-flex;align-items:center;justify-content:center;width:31px;height:31px;border:1px solid #cedcde;border-radius:8px;color:#356367;font-weight:700}button{font:inherit;font-weight:600;border:1px solid transparent;padding:11px 18px;border-radius:7px;cursor:pointer;min-height:44px}.primary{background:#176961;color:#fff}.primary:hover{background:#10584f}.secondary{background:#fff;border-color:#b9cbd0;color:#234e51}.secondary:hover{background:#f2f7f7}#login_form{display:grid;gap:18px;max-width:480px}#login_form .remember{flex-direction:row;align-items:center;font-weight:400}#remember_credentials{min-height:20px;width:20px;height:20px}#login_status{margin-top:18px}#run_panel label{display:flex;flex-direction:row;align-items:center;margin-bottom:20px}#confirm_live{min-height:20px;width:20px;height:20px}#run_results{white-space:pre-wrap;overflow-wrap:anywhere}#review_to_run{margin-top:20px}button:disabled{opacity:.55;cursor:wait}button:focus-visible,input:focus-visible,a:focus-visible{outline:3px solid #68aaa7;outline-offset:3px}.hint,small{font-size:12px;color:#74838a}.hint{margin:13px 0 0}.review{margin-top:24px}.review_header{display:flex;align-items:center;justify-content:space-between;gap:18px}.review h2{margin:0 0 12px}#selected_file{overflow-wrap:anywhere}fieldset{border:0;padding:0;margin:0}.filter_fields{display:grid;grid-template-columns:1.3fr 1fr auto;gap:18px;align-items:start;border-top:1px solid #e5eaec;padding-top:22px}label{display:flex;flex-direction:column;gap:8px;font-size:13px;font-weight:600}.filter_fields>div{display:flex;flex-direction:column;gap:8px}.filter_fields small{font-weight:400;line-height:1.5}.optional{font-weight:400;color:#74838a;display:contents}input{min-width:0;border:1px solid #cbd7dc;border-radius:6px;padding:10px 12px;min-height:42px;font:inherit;color:#172b35;background:#fff}.filter_fields button{margin-top:25px}#preview_summary{margin-top:20px;margin-bottom:10px;font-size:13px}table{border-collapse:collapse;width:100%;text-align:left;font-size:13px}th{color:#62777b;background:#f5f8f9;font-weight:600}th,td{padding:12px 16px;border-bottom:1px solid #e6ecef}#error_message{background:#fff2f0;border:1px solid #edc5bd;border-radius:6px;color:#993c2b;padding:12px;margin-top:18px;overflow-wrap:anywhere}#download_status,#file_status{margin:12px 0 0;font-size:13px;overflow-wrap:anywhere}footer{font-size:12px;color:#78878d;text-align:center;padding:26px 0 0;line-height:1.6}[hidden]{display:none!important}@media(max-width:700px){header{padding:0 20px;height:68px}.brand{font-size:16px}header .badge{font-size:10px}main{padding:30px 18px}h1{font-size:27px}.cards{grid-template-columns:1fr}.card{padding:22px}.filter_fields{grid-template-columns:1fr}.filter_fields button{margin:0}.review_header{align-items:start;flex-direction:column}.review_header .badge{margin-bottom:14px}}
`;

export const workbook_js = String.raw`
'use strict';
const by_id = id => document.getElementById(id);
const excel_type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
let selected_workbook = null;
let busy = false;
let local_mode = false;
let signed_in = false;
let running = false;
let preview_valid = false;
let active_job = null;
let log_job = null;
let log_cursor = 0;
let log_busy = false;
async function refresh_log() {
  if (!active_job || log_busy) return;
  const id = active_job.id;
  if (log_job !== id) { log_job = id; log_cursor = 0; by_id('activity_log').textContent = ''; }
  log_busy = true;
  try {
    const data = await (await request('/jobs/' + id + '/events?after=' + log_cursor)).json();
    if (log_job !== id) return;
    for (const event of data.events) {
      by_id('activity_log').textContent += '[' + new Date(event.created_at).toLocaleTimeString() + '] ' + event.message + '\n';
    }
    log_cursor = data.next_cursor;
    if (by_id('follow_log').checked) by_id('activity_log').scrollTop = by_id('activity_log').scrollHeight;
    if (data.events.length === 200) setTimeout(refresh_log, 0);
  } catch { by_id('run_status').textContent = 'Activity log is temporarily unavailable. Do not start another run.'; }
  finally { log_busy = false; }
}
let configured = false;
let source_path = '';
function screen(name) {
  by_id('sign_in').hidden = name !== 'profile';
  by_id('workbook_setup').hidden = name === 'profile';
  by_id('excel_setup').hidden = name !== 'excel';
  by_id('run_panel').hidden = name !== 'run';
  by_id('execution_panel').hidden = name !== 'execution';
  by_id('profile_menu').open = false;
  by_id('sign_in_notice').hidden = signed_in;
  window.scrollTo(0, 0);
}
async function save_workspace() {
  const data = await (await request('/local/workspace', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({workbook_id:selected_workbook.id,selection:by_id('selection').value,date:by_id('date_filter').value,date_column:'RequestedDate'}) })).json();
  source_path = data.file_path; configured = true;
  by_id('workbook_path').textContent = source_path;
}
async function check_updates() {
  if(!window.otc_desktop || busy || running || pending_request) return;
  by_id('update_notice').hidden = false;
  by_id('update_message').textContent = 'Checking AWS for updates...';
  by_id('install_update').hidden = true;
  set_busy(true);
  try {
    const result = await native_request('check_update');
    by_id('update_message').textContent = result.available ? 'Update ' + result.version + ' is available. ' + (result.notes || '') : 'You have the latest version (' + result.current + ').';
    by_id('install_update').hidden = !result.available;
  } catch(error) { by_id('update_message').textContent = error.message; }
  finally { set_busy(false); }
}
by_id('check_update').addEventListener('click', check_updates);
by_id('install_update').addEventListener('click', async () => {
  if(busy || running || pending_request) return;
  set_busy(true);
  by_id('update_message').textContent = 'Downloading and verifying the update. The app will close and open update setup when ready.';
  try { await native_request('install_update'); }
  catch(error) { by_id('update_message').textContent = error.message; set_busy(false); }
});
function native_request(action) {
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID();
    const listener = event => { if(event.data.id !== id) return; window.chrome.webview.removeEventListener('message', listener); event.data.error ? reject(new Error(event.data.error)) : resolve(event.data.data); };
    window.chrome.webview.addEventListener('message', listener);
    window.chrome.webview.postMessage({id,action});
  });
}
by_id('view_excel').addEventListener('click', async () => {
  if(busy || running || pending_request) return;
  try { invalidate_run(); if (!window.otc_desktop) throw new Error('Open this file in Excel: ' + source_path); await native_request('open_excel'); }
  catch(error) { by_id('run_status').textContent = error.message; }
});
by_id('nav_excel').addEventListener('click', () => { if(!busy && !running && !pending_request) screen('excel'); });
by_id('nav_run').addEventListener('click', () => { if(!busy && !running && !pending_request && configured) screen('run'); });
let pending_request = JSON.parse(sessionStorage.getItem('pending_live_run') || 'null');
function set_pending(value) {
  pending_request = value;
  if (value) sessionStorage.setItem('pending_live_run', JSON.stringify(value));
  else sessionStorage.removeItem('pending_live_run');
}
function update_run() {
  by_id('review_to_run').disabled = busy || running || !selected_workbook;
  by_id('change_credentials').disabled = busy || running || !!pending_request;
  for(const id of ['nav_excel','nav_run','view_excel','check_update','install_update']) by_id(id).disabled = busy || running || !!pending_request;
  by_id('back_to_excel').disabled = running || !!pending_request;
  by_id('return_to_run').disabled = busy || running || !!pending_request;
  by_id('view_run').disabled = busy || running || !!pending_request;
  by_id('run_workflow').disabled = !signed_in || busy || running || !preview_valid || !by_id('confirm_live').checked || !!pending_request;
}
function invalidate_run() { preview_valid = false; by_id('confirm_live').checked = false; update_run(); }


function show_error(message) {
  by_id('error_message').textContent = message;
  by_id('error_message').hidden = !message;
}
function set_busy(value) {
  busy = value;
  by_id('choose_workbook').disabled = value || running;
  by_id('filters').disabled = value || running || !selected_workbook;
  update_run();
}
function clear_preview() {
  invalidate_run();
  by_id('preview_rows').replaceChildren();
  by_id('preview_table').hidden = true;
  by_id('preview_summary').textContent = 'No cases to preview yet.';
}
async function request(url, options = {}) {
  const response = await fetch(url, { ...options, credentials: 'same-origin', signal: AbortSignal.timeout(['/local/login','/local/login_saved'].includes(url) ? 180000 : 30000) });
  if (!response.ok) {
    const body = await response.json();
    const error = new Error(body.error?.message || 'The request could not be completed.');
    error.status = response.status; throw error;
  }
  return response;
}
async function preview() {
  if (!selected_workbook) return;
  clear_preview();
  if(local_mode && configured) {
    const fresh = await (await request('/local/refresh_workbook', {method:'POST'})).json();
    selected_workbook = fresh.workbook;
  }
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
  by_id('file_status').textContent = 'Selected: ' + selected_workbook.file_name;
  preview_valid = count > 0; if(local_mode) await save_workspace(); update_run();
}

by_id('choose_workbook').addEventListener('click', async () => {
  if(!window.otc_desktop) { by_id('workbook_file').click(); return; }
  if(busy || running || pending_request) return;
  set_busy(true); clear_preview();
  try {
    const data = await native_request('choose_excel');
    if(!data) return;
    selected_workbook = data.workbook; source_path = data.file_path; configured = true;
    by_id('selected_file').textContent = selected_workbook.file_name;
    by_id('file_status').textContent = source_path;
    await preview();
  } catch(error) { show_error(error.message); by_id('file_status').textContent = error.message; }
  finally { set_busy(false); }
});
by_id('workbook_file').addEventListener('change', async event => {
  const file = event.target.files?.[0];
  event.target.value = ''; // Permit choosing the same workbook again after editing it in Excel.
  if (!file || busy || running) return;
  selected_workbook = null; configured = false;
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

by_id('selection').addEventListener('input', invalidate_run);
by_id('date_filter').addEventListener('input', invalidate_run);
by_id('confirm_live').addEventListener('change', update_run);
by_id('review_to_run').addEventListener('click', () => {
  if (!selected_workbook || running || busy) return;
  by_id('run_selection').textContent = selected_workbook.file_name + ' | Test numbers: ' + by_id('selection').value + ' | Requested date: ' + (by_id('date_filter').value || 'Any');
  screen('run');
  by_id('confirm_live').checked = false; update_run();
});
by_id('back_to_excel').addEventListener('click', () => {
  if (running || pending_request) return;
  screen('excel');
  by_id('confirm_live').checked = false; update_run();
});
by_id('login_form').addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || running) return;
  set_busy(true);
  by_id('sign_in_button').disabled = true;
  by_id('login_status').textContent = 'Opening a local browser to verify JDE sign-in...';
  const credentials = { user_id: by_id('jde_user').value, password: by_id('jde_password').value, remember: by_id('remember_credentials').checked };
  by_id('jde_password').value = '';
  try {
    await request('/local/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(credentials) });
    signed_in = true;
    by_id('sign_in').hidden = true;
    by_id('workbook_setup').hidden = false;
    screen(configured ? 'run' : 'excel');
  } catch (error) { by_id('login_status').textContent = error.message; }
  finally { credentials.password = ''; by_id('sign_in_button').disabled = false; set_busy(false); }
});
async function refresh_saved() {
  const saved = await (await request('/local/saved_credentials')).json();
  by_id('use_saved').hidden = !saved.available;
  by_id('remember_credentials').disabled = !saved.storage_available;
  by_id('remember_credentials').checked = !!saved.available;
  if (saved.available) by_id('jde_user').value = saved.user_id;
  if (saved.error) by_id('login_status').textContent = saved.error;
}
by_id('change_credentials').addEventListener('click', async () => {
  if (busy || running || pending_request) return;
  set_busy(true);
  try {
    await request('/local/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    signed_in = false; screen('profile');
    by_id('jde_password').value = ''; by_id('login_status').textContent = 'Enter and verify your new credentials. Saved credentials are replaced only after verification succeeds.';
    await refresh_saved();
  } catch (error) { show_error(error.message); }
  finally { set_busy(false); }
});
by_id('use_saved').addEventListener('click', async () => {
  if (busy || running) return;
  set_busy(true); by_id('use_saved').disabled = true; by_id('sign_in_button').disabled = true;
  by_id('login_status').textContent = 'Verifying saved credentials with JDE. Keep VPN connected...';
  try {
    await request('/local/login_saved', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    signed_in = true; by_id('sign_in').hidden = true; by_id('workbook_setup').hidden = false;
    screen(configured ? 'run' : 'excel');
  } catch (error) { by_id('login_status').textContent = error.message; }
  finally { by_id('use_saved').disabled = false; by_id('sign_in_button').disabled = false; set_busy(false); }
});
by_id('return_to_run').addEventListener('click', () => {
  if(busy || running || pending_request) return;
  screen('run');
  by_id('confirm_live').checked = false;
  update_run();
});
by_id('view_run').addEventListener('click', () => {
  if(busy || running || pending_request || !active_job) return;
  screen('execution');
});
function render_job(job) {
  active_job = job;
  void refresh_log();
  running = job.status === 'running' || job.status === 'queued';
  by_id('run_status').textContent = running ? 'Running on this computer. Keep VPN connected. Do not close the application.' :
    job.status === 'completed' ? 'Workflow finished. Report submissions were acknowledged; background report completion is not verified.' :
    'Run ' + job.status + '. Some business actions may have been submitted. Review JDE before starting another run.';
  by_id('run_results').textContent = [job.detail || '', job.summary?.length ? JSON.stringify(job.summary, null, 2) : '', job.result ? JSON.stringify(job.result, null, 2) : ''].filter(Boolean).join('\n');
  by_id('view_run').hidden = false;
  by_id('execution_selection').textContent = 'Test numbers: ' + job.input.selection + ' | Started: ' + new Date(job.created_at).toLocaleString();
  if(by_id('execution_panel').hidden) screen('execution');
  if (!running) { by_id('confirm_live').checked = false; }
  if (job.status === 'failed' || job.status === 'interrupted') {
    signed_in = false; by_id('sign_in_notice').hidden = false;
    by_id('login_status').textContent = 'Review the previous run in JDE before signing in for another run.';
  }
  set_busy(false);
}
async function poll_job() {
  if (!active_job || !running) return;
  try { render_job((await (await request('/jobs/' + active_job.id)).json()).job); }
  catch { by_id('run_status').textContent = 'Status is unavailable. Do not start another run; keep the application open.'; }
  if (running) setTimeout(poll_job, 1500);
}
by_id('run_workflow').addEventListener('click', () => {
  if (by_id('run_workflow').disabled || !selected_workbook) return;
  set_pending({ key: crypto.randomUUID(), input: { workbook_id: selected_workbook.id,
    selection: by_id('selection').value.trim(), date: by_id('date_filter').value, date_column: 'RequestedDate', confirm_live: true } });
  submit_pending();
});
async function submit_pending() {
  if (!pending_request) return;
  by_id('retry_request').hidden = true;
  running = true; set_busy(true); show_error('');
  screen('execution');
  by_id('execution_selection').textContent = 'Test numbers: ' + pending_request.input.selection;
  by_id('run_status').textContent = 'Submitting the approved run...';
  by_id('run_results').textContent = '';
  if(!active_job || active_job.status !== 'running') by_id('activity_log').textContent = 'Waiting for the workflow to start...';
  try {
    const result = await (await request('/local/runs', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': pending_request.key }, body: JSON.stringify(pending_request.input) })).json();
    set_pending(null); by_id('check_run').hidden = true; render_job(result.job); poll_job();
  } catch (error) {
    if (error.status >= 400 && error.status < 500) {
      set_pending(null); running = false; set_busy(false);
      by_id('run_status').textContent = error.message; invalidate_run(); return;
    }
    by_id('run_status').textContent = error.message + ' Check submission status before doing anything else.';
    by_id('check_run').hidden = false;
  }
}
by_id('retry_request').addEventListener('click', submit_pending);
by_id('check_run').addEventListener('click', async () => {
  if (!pending_request) return;
  try {
    const response = await fetch('/local/requests/' + pending_request.key, { credentials: 'same-origin', signal: AbortSignal.timeout(10000) });
    if (response.status === 404) {
      // Keep the original key and immutable input: the first POST might still arrive late.
      by_id('retry_request').hidden = false;
      by_id('run_status').textContent = 'No run is registered yet. Check again, or send the same request using its original key. Do not start a new run.';
    } else {
      if (!response.ok) throw new Error('Status unavailable');
      const result = await response.json(); set_pending(null);
      by_id('check_run').hidden = true; render_job(result.job); poll_job();
    }
  } catch { by_id('run_status').textContent = 'Status remains unknown. Do not submit again. Keep this window open and check again.'; }
});
async function initialize_local() {
  try {
    const health = await (await request('/health')).json();
    local_mode = health.live_execution;
    if (!local_mode) return;
    document.querySelector('header .badge').textContent = 'Runs on your computer';
    document.title = 'OTC Automation';
    document.querySelector('footer').textContent = 'Credentials and workbooks stay on this computer. Application update checks download only version information from AWS.';
    const session = await (await request('/local/session')).json();
    signed_in = session.authenticated;
    by_id('change_credentials').hidden = false;
    by_id('check_update').hidden = !window.otc_desktop;
    if(window.otc_desktop) setTimeout(check_updates, 2000);
    for(const id of ['profile_menu','nav_excel','nav_run']) by_id(id).hidden = false;
    const review = document.querySelector('section.review');
    by_id('run_review').appendChild(review);
    const workspace = await (await request('/local/workspace')).json();
    if(workspace.workbook) {
      selected_workbook = workspace.workbook; source_path = workspace.file_path; configured = true;
      by_id('selected_file').textContent = selected_workbook.file_name;
      by_id('file_status').textContent = source_path;
      by_id('workbook_path').textContent = source_path;
      by_id('selection').value = workspace.input.selection;
      by_id('date_filter').value = workspace.input.date;
      by_id('ready_status').textContent = 'Preview to review saved workbook';
      by_id('run_selection').textContent = selected_workbook.file_name;
    }

    await refresh_saved();
    by_id('sign_in').hidden = signed_in;
    screen(configured ? 'run' : signed_in ? 'excel' : 'profile');
    set_busy(false);
    by_id('review_to_run').hidden = false;
    if (pending_request) {
      running = true; screen('execution'); by_id('check_run').hidden = false;
      by_id('run_status').textContent = 'A previous submission needs a status check. Do not start a new run.';
      set_busy(false); return;
    }
    const jobs = (await (await request('/jobs')).json()).jobs.filter(job => job.mode === 'live');
    if (jobs.length) {
      active_job = jobs[0];
      by_id('view_run').hidden = false;
      if(['running','queued'].includes(active_job.status)) { render_job(active_job); poll_job(); }
      else {
        const home = configured ? 'run' : signed_in ? 'excel' : 'profile';
        render_job(active_job); screen(home);
      }
    }
  } catch (error) { show_error('Local startup could not be checked. Reopen the application.'); }
}
initialize_local();
`;
