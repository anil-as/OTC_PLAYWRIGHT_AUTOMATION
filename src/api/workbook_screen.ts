/** Local workbook interface. Assets are compiled into the service; no third-party UI resources are loaded. */
export const workbook_html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>OTC Automation · OTC Automation</title><link rel="stylesheet" href="/ui/workbook.css"><script defer src="/ui/workbook.js"></script></head>
<body><header><a class="brand" href="#" aria-label="OTC Automation home"><svg viewBox="0 0 64 64" width="40" height="40" aria-hidden="true"><rect width="64" height="64" rx="9" fill="#75634d"/><rect x="10" y="18" width="4" height="4" fill="white"/><rect x="22" y="18" width="4" height="4" fill="white"/><rect x="10" y="22" width="4" height="4" fill="white"/><rect x="22" y="22" width="4" height="4" fill="white"/><rect x="10" y="26" width="4" height="4" fill="white"/><rect x="22" y="26" width="4" height="4" fill="white"/><rect x="10" y="30" width="4" height="4" fill="white"/><rect x="14" y="30" width="4" height="4" fill="white"/><rect x="18" y="30" width="4" height="4" fill="white"/><rect x="22" y="30" width="4" height="4" fill="white"/><rect x="26" y="30" width="4" height="4" fill="white"/><rect x="22" y="34" width="4" height="4" fill="white"/><rect x="22" y="38" width="4" height="4" fill="white"/><rect x="22" y="42" width="4" height="4" fill="white"/><rect x="34" y="18" width="4" height="4" fill="white"/><rect x="38" y="18" width="4" height="4" fill="white"/><rect x="42" y="18" width="4" height="4" fill="white"/><rect x="46" y="18" width="4" height="4" fill="white"/><rect x="50" y="18" width="4" height="4" fill="white"/><rect x="34" y="22" width="4" height="4" fill="white"/><rect x="50" y="22" width="4" height="4" fill="white"/><rect x="34" y="26" width="4" height="4" fill="white"/><rect x="50" y="26" width="4" height="4" fill="white"/><rect x="34" y="30" width="4" height="4" fill="white"/><rect x="38" y="30" width="4" height="4" fill="white"/><rect x="42" y="30" width="4" height="4" fill="white"/><rect x="46" y="30" width="4" height="4" fill="white"/><rect x="50" y="30" width="4" height="4" fill="white"/><rect x="34" y="34" width="4" height="4" fill="white"/><rect x="50" y="34" width="4" height="4" fill="white"/><rect x="34" y="38" width="4" height="4" fill="white"/><rect x="50" y="38" width="4" height="4" fill="white"/><rect x="34" y="42" width="4" height="4" fill="white"/><rect x="38" y="42" width="4" height="4" fill="white"/><rect x="42" y="42" width="4" height="4" fill="white"/><rect x="46" y="42" width="4" height="4" fill="white"/><rect x="50" y="42" width="4" height="4" fill="white"/></svg><span>OTC <strong>Automation</strong></span></a><nav aria-label="Main navigation"><button id="nav_credentials" type="button" aria-label="1 &middot; Login" title="1 &middot; Login" hidden><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 22v-3a8 8 0 0 1 16 0v3"/></svg><span>1 &middot; Login</span></button><button id="nav_excel" type="button" aria-label="2 &middot; Excel setup" title="2 &middot; Excel setup" hidden><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="1"/><path d="M4 9h16M10 9v12M4 15h16"/></svg><span>2 &middot; Excel setup</span></button><button id="nav_run" type="button" aria-label="3 &middot; Run" title="3 &middot; Run" hidden><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m8 4 12 8-12 8Z"/></svg><span>3 &middot; Run</span></button><button id="nav_activity" type="button" aria-label="Activity" title="Activity" hidden><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10"/></svg><span>Activity</span></button></nav><div class="navigation"><button id="check_update" class="secondary compact" type="button" hidden>Check updates</button><span class="badge">Simulation workspace</span><details id="profile_menu" hidden><summary aria-label="Profile" title="Profile"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 22v-3a8 8 0 0 1 16 0v3"/></svg></summary><div class="profile_actions"><button id="open_credentials" type="button">Verify JDE sign-in</button><button id="change_credentials" type="button" hidden>Change JDE credentials</button></div></details></div><strong id="screen_title" class="sr_only">Getting started</strong></header><main><div id="update_notice" class="card" role="status" hidden><span id="update_message"></span> <button id="install_update" class="primary" type="button" hidden>Download and update</button></div><section id="sign_in" class="card" hidden><p class="eyebrow">STEP 1 - JDE SIGN-IN</p><h1>Connect to JD Edwards</h1><p>Connect your VPN, then sign in with your JD Edwards account.</p><p id="verification_status" role="status"></p><form id="login_form"><label>JDE user ID<input id="jde_user" autocomplete="username" maxlength="128" required></label><label>Password<input id="jde_password" type="password" autocomplete="off" maxlength="512" required></label><label class="remember"><input id="remember_credentials" type="checkbox" disabled>Remember credentials securely on this Windows account</label><button id="use_saved" class="secondary" type="button" hidden>Verify saved credentials</button><button class="primary" id="sign_in_button" type="submit">Verify sign-in</button></form><p id="login_status" role="status"></p></section>
<div id="workbook_setup"><div id="excel_setup"><div class="intro"><p class="eyebrow">STEP 2 / EXCEL SETUP</p><h1>Start with your Excel workbook.</h1><p>Download the sample, replace the dummy values, then choose the file you want to use.</p></div>
<div class="cards"><section class="card"><span class="step">01</span><h2>Get the correct format</h2><p>A fresh Excel workbook with the Header, Detail and Others sheets, required columns and dummy values.</p><button id="download_sample" class="secondary" type="button">Download sample Excel</button><p class="hint">Available anytime, even if you delete your previous copy.</p><p id="download_status" role="status"></p></section>
<section class="card"><span class="step">02</span><h2>Choose your workbook</h2><p>Update the sample in Excel and save it. Choose your completed workbook using the file picker.</p><button id="choose_workbook" class="primary" type="button">Choose Excel file</button><input id="workbook_file" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" aria-label="Excel workbook" hidden><p class="hint">Excel .xlsx files, up to 5 MB.</p><p id="file_status" role="status">No workbook selected.</p></section></div>
<section class="review card" aria-labelledby="review_heading"><div class="review_header"><div><p class="eyebrow">SELECTED WORKBOOK</p><h2 id="review_heading">Review your selection</h2></div><span id="ready_status" class="badge">Choose a file to begin</span></div>
<p id="selected_file">Your selected filename and matching cases will appear here.</p>
<form id="filter_form"><fieldset id="filters" disabled><div class="filter_fields"><div><label for="selection">Test numbers</label><input aria-describedby="selection_help" id="selection" name="selection" value="all" maxlength="2000" placeholder="all or 1,3-5" required><small id="selection_help">Use all, individual numbers or inclusive ranges.</small></div><label>Requested date <span class="optional">(optional)</span><input id="date_filter" name="date" type="date"></label><button type="submit" class="secondary">Preview selection</button></div></fieldset></form>
<div id="error_message" role="alert" hidden></div><p id="preview_summary" role="status">No cases to preview yet.</p>
<div id="preview_table" hidden><table><thead><tr><th scope="col">Test number</th><th scope="col">Detail lines</th></tr></thead><tbody id="preview_rows"></tbody></table></div>
</section><button id="review_to_run" class="primary" type="button" hidden disabled>Continue to test run</button></div><section id="run_panel" class="card review" hidden><div class="page_heading"><div><p class="eyebrow">STEP 3 / RUN</p><h1>Run preparation</h1><p>Choose your tests and processes, review the inputs, then run.</p></div><span class="outline_badge">Local execution</span></div><details class="readiness_details"><summary>Connection and workbook details</summary><div class="readiness_grid"><div class="readiness_card"><span class="card_label">JDE SIGN-IN</span><strong id="session_readiness">Verification required</strong><span id="sign_in_notice">Verify your credentials with VPN connected.</span></div><div class="readiness_card"><span class="card_label">EXCEL WORKBOOK</span><strong id="workbook_readiness">No workbook selected</strong><span>Use Excel setup to change your file.</span></div><div class="readiness_card"><span class="card_label">SELECTED TESTS</span><strong id="selection_count">Not previewed</strong><span>Preview again after editing Excel.</span></div></div><div class="workbook_location"><div><span class="card_label">CURRENT WORKBOOK</span><p id="workbook_path"></p></div><button id="view_excel" class="secondary" type="button">View / Edit Excel</button></div></details><p id="run_selection" hidden></p><div id="run_review"></div><fieldset id="process_controls"><legend>Processes to run</legend><label for="run_mode">Run mode</label><select id="run_mode"><option value="full">Full workflow &middot; all processes</option><option value="selected">Choose individual processes</option></select><div id="selected_processes" hidden><p class="hint">Processes run in number order. Login is automatic. Printing includes Invoice Edit. Other process inputs come from the selected Excel rows.</p><div class="process_list"><label class="process_option"><input type="checkbox" name="process_step" value="2"><span><small>02</small> Sales order entry</span></label><label class="process_option"><input type="checkbox" name="process_step" value="3"><span><small>03</small> Release holds</span></label><label class="process_option"><input type="checkbox" name="process_step" value="4"><span><small>04</small> Print acknowledgment</span></label><label class="process_option"><input type="checkbox" name="process_step" value="5"><span><small>05</small> Build load</span></label><label class="process_option"><input type="checkbox" name="process_step" value="6"><span><small>06</small> Approve load</span></label><label class="process_option"><input type="checkbox" name="process_step" value="7"><span><small>07</small> Trailer and seal</span></label><label class="process_option"><input type="checkbox" name="process_step" value="8"><span><small>08</small> Pick confirm</span></label><label class="process_option"><input type="checkbox" name="process_step" value="9"><span><small>09</small> Confirm load</span></label><label class="process_option"><input type="checkbox" name="process_step" value="10"><span><small>10</small> Freight update</span></label><label class="process_option"><input type="checkbox" name="process_step" value="11"><span><small>11</small> Allocate freight to revenue business unit</span></label><label class="process_option"><input type="checkbox" name="process_step" value="12"><span><small>12</small> Update preference on billable freight</span></label><label class="process_option"><input type="checkbox" name="process_step" value="13"><span><small>13</small> Invoice edit</span></label><label class="process_option"><input type="checkbox" name="process_step" value="14"><span><small>14</small> Print invoice domestic</span></label><label class="process_option"><input type="checkbox" name="process_step" value="15"><span><small>15</small> Sales update</span></label></div><h2>Inputs for each test</h2><p class="hint">Enter existing numbers when skipping sales entry or load build. New numbers are passed automatically to later selected processes.</p><div class="runtime_table"><table><thead><tr><th>Test</th><th>Order number</th><th>Load number</th><th>Hold code</th></tr></thead><tbody id="runtime_rows"></tbody></table></div><p id="process_error" role="status"></p></div></fieldset><div class="submission_guard"><p>This workflow creates and updates JDE records. Use approved data and keep VPN connected.</p><label class="approval"><input type="checkbox" id="confirm_live">I reviewed the selected tests and approve submitting them to JDE.</label></div><div class="run_actions"><div class="run_reason"><strong id="run_readiness_title">Before you run</strong><p id="run_block_reason" role="status"></p></div><button id="verify_credentials" class="secondary" type="button">Verify JDE sign-in</button><button id="run_workflow" class="primary" type="button" disabled aria-describedby="run_block_reason">Run in JDE</button></div><div class="minor_actions"><button id="back_to_excel" class="secondary" type="button">Back to Excel setup</button><button id="view_run" class="secondary" type="button" hidden>View last run</button></div></section><section id="execution_panel" class="card execution" hidden><p class="eyebrow">EXECUTION</p><h1>Run activity</h1><p id="execution_selection"></p><p id="run_status" role="status"></p><button id="return_to_run" class="secondary" type="button" disabled>Back to preparation</button><button id="check_run" class="secondary" type="button" hidden>Check submission status</button><button id="retry_request" class="secondary" type="button" hidden>Send the same request</button><div class="output_tabs" role="tablist" aria-label="Run output"><button id="log_tab" role="tab" aria-controls="log_panel" aria-selected="true" type="button">Log</button><button id="results_tab" role="tab" aria-controls="run_details" aria-selected="false" tabindex="-1" type="button">Results and errors</button></div><div class="output_grid"><section id="log_panel" class="activity" role="tabpanel" aria-labelledby="log_tab"><div class="review_header"><h2 class="sr_only">Log</h2><div class="output_tools"><span id="copy_log_status" role="status"></span><label><input id="follow_log" type="checkbox" checked>Follow latest</label><button id="copy_log" class="copy_button secondary" type="button" aria-label="Copy activity log" title="Copy activity log"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/></svg></button></div></div><pre id="activity_log" role="log" aria-label="Run activity" aria-live="off">Run activity will appear here.</pre></section><section id="run_details" role="tabpanel" aria-labelledby="results_tab" hidden><div class="review_header"><h2 class="sr_only">Results and errors</h2><div class="output_tools"><span id="copy_results_status" role="status"></span><button id="copy_results" class="copy_button secondary" type="button" aria-label="Copy results" title="Copy results"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/></svg></button></div></div><pre id="run_results"></pre></section></div></section></div><footer>Sample values are fictional. This workspace validates Excel input only; no JDE transactions are performed.</footer></main></body></html>`;

export const workbook_css = `
:root{color-scheme:light;font-family:"Segoe UI",Arial,sans-serif;font-size:14px;color:#38352f;background:#f5f1e9}*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0}button,input,select{font:inherit}button,a,input,select,summary{touch-action:manipulation}header{display:flex;align-items:center;justify-content:space-between;gap:24px;min-height:84px;padding:16px 4vw;border-bottom:1px solid #d9d1c4;background:#faf8f2}a{color:inherit}.brand{display:flex;align-items:center;gap:12px;text-decoration:none;white-space:nowrap}.brand svg{width:36px;height:36px}.brand strong{font-weight:400}nav{display:flex;gap:8px;flex-wrap:wrap}nav button{display:flex;align-items:center;gap:9px;background:transparent;border:0;border-bottom:2px solid transparent;border-radius:0;color:#686052}nav button[aria-current=page]{border-color:#78634a;color:#382d21}.navigation{display:flex;gap:12px;align-items:center}.badge,.outline_badge{font-size:11px;color:#746754}.outline_badge{display:none}main{max-width:1120px;margin:0 auto;padding:42px 32px}.card{padding:0;border:0;background:transparent;box-shadow:none;border-radius:0}.intro,.page_heading{margin-bottom:30px}.eyebrow{font-size:11px;letter-spacing:1.8px;color:#796b58;margin:0 0 12px}h1{font-size:32px;line-height:1.2;font-weight:500;letter-spacing:-1px;margin:0 0 12px}h2{font-size:18px;font-weight:500;margin:16px 0 10px}p{line-height:1.65;color:#6e665a;margin:0 0 16px}.cards{display:grid;grid-template-columns:1fr 1fr;gap:48px;border-top:1px solid #d9d1c4;border-bottom:1px solid #d9d1c4;padding:28px 0}.cards section{position:relative;padding-left:42px}.step{position:absolute;left:0;top:16px;color:#9a886c;font-size:13px}.hint,small{font-size:12px;color:#776b5b;line-height:1.5}.hint{margin-top:12px}.review{margin-top:28px}.review_header{display:flex;align-items:center;justify-content:space-between;gap:16px}label{display:flex;flex-direction:column;gap:8px;font-size:13px;color:#554c3f}input,select{min-height:42px;padding:10px 12px;border:1px solid #cfc5b5;border-radius:3px;background:#fffdf8;color:#38352f;min-width:0}button{padding:10px 16px;min-height:42px;border-radius:3px;border:1px solid #cfc5b5;background:#faf8f2;color:#554b3c;cursor:pointer;font-size:13px;font-weight:500}button:hover{background:#eae2d5}.primary{background:#75634d;border-color:#75634d;color:#fffdf8}.primary:hover{background:#5d4d3a}button:disabled{opacity:.5;cursor:not-allowed}button:focus-visible,input:focus-visible,select:focus-visible,summary:focus-visible,a:focus-visible{outline:3px solid #a88655;outline-offset:3px}fieldset{border:0;padding:0;margin:0;min-width:0}.filter_fields{display:grid;grid-template-columns:1fr 1fr auto;align-items:end;gap:20px}.filter_fields>div{display:flex;flex-direction:column;gap:8px}.filter_fields small{margin-bottom:0}.optional{font-weight:400}.filter_fields button{align-self:center}#preview_summary{margin:20px 0 12px}#preview_table{max-height:220px;overflow:auto}table{width:100%;border-collapse:collapse;text-align:left}th,td{padding:12px;border-bottom:1px solid #ddd4c7;font-size:13px}th{font-weight:500;background:#ece5d9;color:#625540}#review_to_run{margin-top:24px}.readiness_details{border-bottom:1px solid #d9d1c4;margin-bottom:24px;padding-bottom:16px}summary{cursor:pointer;font-size:13px;color:#75634d}.readiness_grid{display:flex;gap:32px;margin:20px 0}.readiness_card{display:flex;flex:1;flex-direction:column;gap:8px}.card_label{font-size:10px;letter-spacing:1px;color:#827057}.readiness_card>span:last-child{font-size:12px}.workbook_location{display:flex;align-items:center;justify-content:space-between;gap:20px}#workbook_path{overflow-wrap:anywhere;font-size:12px}#run_review .review_header,#run_review #selected_file{display:none}#process_controls{border-top:1px solid #d9d1c4;margin-top:28px;padding-top:20px}legend{font-size:18px;font-weight:500;padding:0 12px 0 0}#run_mode{margin:8px 0 12px;min-width:300px}.process_list{display:grid;grid-template-columns:1fr 1fr;gap:0 32px;margin:16px 0 24px}.process_option{display:flex;flex-direction:row;align-items:center;gap:10px;border-bottom:1px solid #e0d7c9;padding:10px 0}.process_option small{display:inline-block;width:24px;color:#8a785d}input[type=checkbox]{accent-color:#75634d;width:17px;height:17px;min-height:17px;padding:0;flex-shrink:0}.runtime_table{overflow:auto}.runtime_table input{width:100%;min-width:100px}.submission_guard{border-top:1px solid #d9d1c4;margin-top:28px;padding-top:20px}.submission_guard p{font-size:12px}.approval,.remember,.activity label{flex-direction:row;align-items:center;font-weight:400}.run_actions{display:flex;align-items:center;gap:12px;margin-top:24px}.run_reason{flex:1}.run_reason strong{font-size:13px}.run_reason p{font-size:12px;margin:4px 0 0}.minor_actions{display:flex;gap:12px;margin-top:20px}.minor_actions button{border:0;background:transparent;padding-left:0;text-decoration:underline}#sign_in{max-width:520px;margin:25px auto 70px}#login_form{display:grid;gap:20px;margin-top:28px}#login_status{margin-top:18px}#profile_menu{position:relative}#profile_menu summary{list-style:none;display:grid;place-items:center;width:40px;height:40px}.profile_actions{position:absolute;right:0;top:46px;z-index:10;padding:8px;background:#fffdf8;border:1px solid #cfc5b5;min-width:220px}.profile_actions button{width:100%;border:0;text-align:left}#error_message,#process_error:not(:empty){padding:12px;background:#f3e3d8;color:#883f25;margin:16px 0}#file_status,#download_status{font-size:12px;overflow-wrap:anywhere;margin-top:14px}#update_notice{padding:16px;border-bottom:1px solid #cfc5b5;margin-bottom:20px}.output_tabs{display:flex;gap:12px;margin-top:24px;border-bottom:1px solid #d9d1c4}.output_tabs button{border:0;border-radius:0;background:transparent;border-bottom:2px solid transparent}.output_tabs button[aria-selected=true]{border-bottom-color:#75634d}.output_tools{display:flex;align-items:center;gap:12px;padding-top:12px}.output_grid .review_header{justify-content:flex-end}.copy_button{display:grid;place-items:center;min-height:32px;padding:8px}#activity_log,#run_results{height:48vh;min-height:200px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;padding:20px;font:12px/1.8 Consolas,monospace;background:#eee8de;color:#463f34;border:1px solid #d9d1c4}footer{font-size:11px;color:#827767;margin-top:40px;line-height:1.6}.sr_only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
html,body{height:100%;overflow:hidden}body{display:flex;flex-direction:column}header{flex-shrink:0}main{width:100%;flex:1;min-height:0;overflow:auto}body[data-screen=execution] main{display:flex;flex-direction:column}body[data-screen=execution] #workbook_setup,body[data-screen=execution] #execution_panel{flex:1;min-height:0;display:flex;flex-direction:column}body[data-screen=execution] footer{display:none}#execution_panel>button{align-self:flex-start}#execution_panel h1{font-size:26px}#execution_panel>p{margin-bottom:8px}.output_grid{flex:1;min-height:0;display:flex}.output_grid>section{flex:1;min-width:0;min-height:0;display:flex;flex-direction:column}#activity_log,#run_results{flex:1;height:auto;min-height:60px;margin-bottom:0}
@media(max-width:900px){header{flex-wrap:wrap;gap:12px;padding:16px 24px}nav{order:3;width:100%;justify-content:center}.navigation .badge{display:none}main{padding:28px 24px}.cards{gap:24px}.run_actions{flex-wrap:wrap}.run_reason{flex-basis:100%}}
@media(max-width:600px){main{padding:24px 18px}h1{font-size:28px}nav{gap:0;justify-content:space-between}nav button{padding:10px 6px;font-size:11px;gap:5px}.cards,.process_list,.filter_fields{grid-template-columns:1fr}.cards{gap:28px}.filter_fields button{justify-self:start}.readiness_grid,.workbook_location{flex-direction:column;align-items:flex-start}#run_mode{min-width:0;width:100%}.review_header{align-items:flex-start}header{padding:12px 18px}.brand span{font-size:13px}.navigation{gap:4px}}
`;

export const workbook_js = String.raw`
'use strict';
const by_id = id => document.getElementById(id);
const excel_type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
let selected_workbook = null;
let busy = false;
let local_mode = false;
let signed_in = false;
let background_checking = false;
let verification_error = "";
let checks_started = false;
let running = false;
let preview_valid = false;
let preview_count = 0;
let busy_reason = '';
let session_revision = 0;
let active_job = null;
let output_job = null;
let output_status = null;
let log_job = null;
let log_cursor = 0;
let log_busy = false;
function show_output(name) {
  const log = name === 'log';
  by_id('log_panel').hidden = !log;
  by_id('run_details').hidden = log;
  for(const [id, selected] of [['log_tab',log],['results_tab',!log]]) {
    by_id(id).setAttribute('aria-selected', String(selected));
    by_id(id).tabIndex = selected ? 0 : -1;
  }
  if(log && by_id('follow_log').checked) by_id('activity_log').scrollTop = by_id('activity_log').scrollHeight;
}
for(const [id, name] of [['log_tab','log'],['results_tab','results']]) {
  by_id(id).addEventListener('click', () => show_output(name));
  by_id(id).addEventListener('keydown', event => {
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const target = event.key === 'Home' ? 'log' : event.key === 'End' ? 'results' : name === 'log' ? 'results' : 'log';
    show_output(target);
    by_id(target === 'log' ? 'log_tab' : 'results_tab').focus();
  });
}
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
  document.body.dataset.screen = name;
  by_id('sign_in').hidden = name !== 'profile';
  by_id('workbook_setup').hidden = name === 'profile';
  by_id('excel_setup').hidden = name !== 'excel';
  by_id('run_panel').hidden = name !== 'run';
  by_id('execution_panel').hidden = name !== 'execution';
  by_id('profile_menu').open = false;
  const titles = {profile:'JDE sign-in',excel:'Excel setup',run:'Run preparation',execution:'Run activity'};
  by_id('screen_title').textContent = titles[name] || 'Workspace';
  for (const [id, target] of Object.entries({nav_run:'run',nav_excel:'excel',nav_credentials:'profile',nav_activity:'execution'})) {
    if(target === name) by_id(id).setAttribute('aria-current','page'); else by_id(id).removeAttribute('aria-current');
  }
  by_id('sign_in_notice').hidden = signed_in;
  window.scrollTo(0, 0);
}
async function save_workspace() {
  const data = await (await request('/local/workspace', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({workbook_id:selected_workbook.id,selection:by_id('selection').value,date:by_id('date_filter').value,date_column:'RequestedDate'}) })).json();
  source_path = data.file_path; configured = true;
  by_id('workbook_path').textContent = source_path;
  by_id('workbook_path').title = source_path;
}
async function check_updates() {
  if(!window.otc_desktop || busy || running || pending_request) return;
  by_id('update_notice').hidden = false;
  by_id('update_message').textContent = 'Checking AWS for updates...';
  by_id('install_update').hidden = true;
  set_busy(true, 'Checking for updates. Please wait.');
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
function native_request(action, extra = {}) {
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID();
    const listener = event => { if(event.data.id !== id) return; window.chrome.webview.removeEventListener('message', listener); event.data.error ? reject(new Error(event.data.error)) : resolve(event.data.data); };
    window.chrome.webview.addEventListener('message', listener);
    window.chrome.webview.postMessage({id,action,...extra});
  });
}
// Copy only after an explicit click. Native clipboard access stays on the trusted local page.
for (const [button_id, output_id, status_id] of [['copy_log','activity_log','copy_log_status'],['copy_results','run_results','copy_results_status']]) {
  by_id(button_id).addEventListener('click', async () => {
    try {
      const text = by_id(output_id).textContent;
      if(window.otc_desktop) await native_request('copy_text', {text});
      else await navigator.clipboard.writeText(text);
      by_id(status_id).textContent = 'Copied';
    } catch { by_id(status_id).textContent = 'Copy unavailable. Select the text to copy.'; }
  });
}
by_id('view_excel').addEventListener('click', async () => {
  if(busy || running || pending_request) return;
  try { invalidate_run(); if (!window.otc_desktop) throw new Error('Open this file in Excel: ' + source_path); await native_request('open_excel'); }
  catch(error) { by_id('run_status').textContent = error.message; }
});
by_id('nav_excel').addEventListener('click', () => { if(!busy && !running && !pending_request) screen('excel'); });
by_id('nav_run').addEventListener('click', () => {
  if(busy || running || pending_request) return;
  screen(configured ? 'run' : 'excel');
});
async function open_profile() {
  if(busy || running || pending_request) return;
  screen('profile');
  by_id('login_status').textContent = signed_in ? 'Your sign-in is verified for this app session. You can verify different credentials below.' : 'Connect VPN and verify your saved credentials, or enter your JDE sign-in.';
  try { await refresh_saved(); } catch { by_id('login_status').textContent = 'Could not read saved credentials. Enter and verify your sign-in.'; }
}
for(const id of ['verify_credentials','open_credentials','nav_credentials']) by_id(id).addEventListener('click', open_profile);
by_id('nav_activity').addEventListener('click', () => {
  if(busy || running || pending_request) return;
  if(active_job) render_job(active_job); else { screen('execution'); by_id('run_status').textContent = 'No workflow has been run in this workspace yet.'; }
});
document.querySelector('.brand').addEventListener('click', event => {
  event.preventDefault(); if(!busy && !running && !pending_request) screen(configured ? 'run' : 'excel');
});
let pending_request = JSON.parse(sessionStorage.getItem('pending_live_run') || 'null');
function set_pending(value) {
  pending_request = value;
  if (value) sessionStorage.setItem('pending_live_run', JSON.stringify(value));
  else sessionStorage.removeItem('pending_live_run');
}

function run_options() {
  if(by_id('run_mode').value === 'full') return {};
  const steps = [...document.querySelectorAll('[name=process_step]:checked')].map(input => Number(input.value));
  if(steps.includes(14) && !steps.includes(13)) steps.push(13);
  return {steps: steps.sort((a,b) => a-b), runtime_inputs: [...by_id('runtime_rows').rows].map(row => ({
    test_no: row.dataset.test_no,
    ...Object.fromEntries([...row.querySelectorAll('input')].map(input => [input.dataset.field, input.value.trim()]))
  }))};
}
function process_problem() {
  const options = run_options();
  if(!options.steps) return '';
  if(!options.steps.length) return 'Choose at least one process.';
  const steps = options.steps;
  for(const row of options.runtime_inputs) {
    for(const key of ['order_number','load_number']) if(row[key] && !/^\d+$/.test(row[key])) return 'Order and load numbers must contain digits only.';
    if(row.hold_code && !/^[a-zA-Z0-9]+$/.test(row.hold_code)) return 'Hold code must contain letters or digits only.';
    if(!steps.includes(2) && steps.some(value => [3,4,5,8,11,12,13,14,15].includes(value)) && !row.order_number) return 'Test '+row.test_no+': enter an existing order number.';
    if(!steps.includes(5) && steps.some(value => [6,7,9,10].includes(value)) && !row.load_number) return 'Test '+row.test_no+': enter an existing load number.';
    if(steps.includes(3) && !steps.includes(2) && !row.hold_code) return 'Test '+row.test_no+': enter the hold code to release.';
  }
  return '';
}
function render_runtime_rows(cases) {
  const previous = new Map([...by_id('runtime_rows').rows].map(row => [row.dataset.test_no, Object.fromEntries([...row.querySelectorAll('input')].map(input => [input.dataset.field,input.value]))]));
  by_id('runtime_rows').replaceChildren();
  for(const entry of cases) {
    const row = document.createElement('tr'); row.dataset.test_no = entry.test_no;
    const heading = document.createElement('th'); heading.scope = 'row'; heading.textContent = entry.test_no; row.appendChild(heading);
    for(const field of ['order_number','load_number','hold_code']) {
      const cell = document.createElement('td'); const input = document.createElement('input');
      input.dataset.field = field; input.maxLength = 128;
      input.setAttribute('aria-label', 'Test '+entry.test_no+' '+field.replaceAll('_',' '));
      if(field !== 'hold_code') input.inputMode = 'numeric';
      input.value = previous.get(entry.test_no)?.[field] || '';
      cell.appendChild(input); row.appendChild(cell);
    }
    by_id('runtime_rows').appendChild(row);
  }
}
by_id('process_controls').addEventListener('input', () => {
  by_id('selected_processes').hidden = by_id('run_mode').value !== 'selected';
  by_id('confirm_live').checked = false;
  update_run();
});
function update_run() {
  by_id('process_controls').disabled = busy || running || background_checking || !!pending_request;
  const selection_problem = process_problem();
  by_id('process_error').textContent = selection_problem;

  by_id('choose_workbook').disabled = busy || running || background_checking;
  by_id('filters').disabled = busy || running || background_checking || !selected_workbook;
  by_id('sign_in_button').disabled = busy || running || background_checking;
  by_id('use_saved').disabled = busy || running || background_checking;
  by_id('review_to_run').disabled = busy || running || background_checking || !selected_workbook;
  by_id('change_credentials').disabled = busy || running || background_checking || !!pending_request;
  for(const id of ['nav_excel','nav_run','nav_activity','nav_credentials','view_excel','check_update','install_update','verify_credentials','open_credentials']) by_id(id).disabled = busy || running || !!pending_request;
  for(const id of ['view_excel','verify_credentials','open_credentials','install_update']) by_id(id).disabled ||= background_checking;
  by_id('back_to_excel').disabled = running || !!pending_request;
  by_id('return_to_run').disabled = busy || running || !!pending_request;
  by_id('view_run').disabled = busy || running || !!pending_request;
  const reason = pending_request ? 'Submission status is unknown. Open Run activity and check its status before continuing.' :
    running ? 'A workflow is running. Wait for it to finish.' : busy ? (busy_reason || 'An operation is in progress. Please wait.') :
    background_checking ? 'Checking saved sign-in in the background. Keep VPN connected.' :
    !signed_in ? (verification_error || 'Verify your JDE sign-in with VPN connected before running.') :
    !selected_workbook ? 'Choose an Excel workbook in Excel setup.' :
    !preview_valid ? 'Preview the selected tests again to validate the current Excel file.' :
    selection_problem ? selection_problem :
    !by_id('confirm_live').checked ? 'Review the preview and check the approval box before running.' : '';
  by_id('run_workflow').disabled = !!reason;
  by_id('run_workflow').title = reason || 'Start the approved workflow in JDE';
  by_id('run_workflow').setAttribute('aria-busy', String(busy || running || background_checking));
  by_id('run_block_reason').textContent = reason || 'Sign-in verified, workbook previewed and approval received.';
  by_id('run_readiness_title').textContent = reason ? 'Before you run' : 'Ready to run';
  by_id('verify_credentials').hidden = signed_in || running || !!pending_request;
  by_id('session_readiness').textContent = background_checking ? 'Checking in background' : signed_in ? 'Sign-in verified' : 'Verification required';
  by_id('sign_in_notice').textContent = verification_error || 'Verify your credentials with VPN connected.';
  by_id('sign_in_notice').hidden = signed_in;
  by_id('workbook_readiness').textContent = selected_workbook ? selected_workbook.file_name : 'No workbook selected';
  by_id('selection_count').textContent = preview_valid ? preview_count + ' cases ready' : 'Preview required';
}
function invalidate_run() { preview_valid = false; by_id('confirm_live').checked = false; update_run(); }


function show_error(message) {
  by_id('error_message').textContent = message;
  by_id('error_message').hidden = !message;
}
function set_busy(value, reason = '') {
  busy = value; busy_reason = value ? reason : '';
  by_id('choose_workbook').disabled = value || running;
  by_id('filters').disabled = value || running || !selected_workbook;
  update_run();
}
function clear_preview() {
  preview_count = 0;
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
  render_runtime_rows(data.cases);
  const count = data.cases.length;
  preview_count = count;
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
  session_revision++;
  set_busy(true, 'Verifying JDE sign-in. Keep VPN connected.');
  by_id('sign_in_button').disabled = true;
  by_id('login_status').textContent = 'Opening a local browser to verify JDE sign-in...';
  const credentials = { user_id: by_id('jde_user').value, password: by_id('jde_password').value, remember: by_id('remember_credentials').checked };
  by_id('jde_password').value = '';
  try {
    await request('/local/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(credentials) });
    verification_error = ''; signed_in = true;
    by_id('sign_in').hidden = true;
    by_id('workbook_setup').hidden = false;
    screen(configured ? 'run' : 'excel');
  } catch (error) { signed_in = false; by_id('login_status').textContent = error.message; }
  finally { credentials.password = ''; by_id('sign_in_button').disabled = false; set_busy(false); }
});
async function refresh_saved() {
  const saved = await (await request('/local/saved_credentials')).json();
  by_id('use_saved').hidden = !saved.available;
  by_id('remember_credentials').disabled = !saved.storage_available;
  by_id('remember_credentials').checked = saved.storage_available;
  if (saved.available) by_id('jde_user').value = saved.user_id;
  if (saved.error) by_id('login_status').textContent = saved.error;
  return saved;
}
by_id('change_credentials').addEventListener('click', async () => {
  if (busy || running || pending_request) return;
  set_busy(true);
  try {
    await request('/local/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    verification_error = ''; session_revision++; signed_in = false; screen('profile');
    by_id('jde_password').value = ''; by_id('login_status').textContent = 'Enter and verify your new credentials. Saved credentials are replaced only after verification succeeds.';
    await refresh_saved();
  } catch (error) { show_error(error.message); }
  finally { set_busy(false); }
});
by_id('use_saved').addEventListener('click', async () => {
  if (busy || running) return;
  session_revision++;
  set_busy(true, 'Verifying saved JDE sign-in. Keep VPN connected.'); by_id('use_saved').disabled = true; by_id('sign_in_button').disabled = true;
  by_id('login_status').textContent = 'Verifying saved credentials with JDE. Keep VPN connected...';
  try {
    await request('/local/login_saved', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    verification_error = ''; signed_in = true; by_id('sign_in').hidden = true; by_id('workbook_setup').hidden = false;
    screen(configured ? 'run' : 'excel');
  } catch (error) { signed_in = false; by_id('login_status').textContent = error.message; }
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
  render_job(active_job);
});
function render_job(job) {
  active_job = job;
  void refresh_log();
  running = job.status === 'running' || job.status === 'queued';
  if(output_job !== job.id || (!running && ['running','queued'].includes(output_status))) show_output(running ? 'log' : 'results');
  output_job = job.id; output_status = job.status;
  by_id('run_status').textContent = running ? 'Running on this computer. Keep VPN connected. Do not close the application.' :
    job.status === 'completed' ? 'Workflow finished. Report submissions were acknowledged; background report completion is not verified.' :
    'Run ' + job.status + '. Some business actions may have been submitted. Review JDE before starting another run.';
  by_id('run_results').textContent = [job.detail || '', job.summary?.length ? JSON.stringify(job.summary, null, 2) : '', job.result ? JSON.stringify(job.result, null, 2) : ''].filter(Boolean).join('\n') || (running ? 'Results will appear when this run finishes.' : 'No additional result or error details were returned.');
  by_id('view_run').hidden = false;
  by_id('execution_selection').textContent = 'Test numbers: ' + job.input.selection + ' | Started: ' + new Date(job.created_at).toLocaleString();
  if(by_id('execution_panel').hidden) screen('execution');
  if (!running) { by_id('confirm_live').checked = false; }
  if (job.status === 'failed' || job.status === 'interrupted') {
    // Historical results do not change the service's current verified sign-in.
    by_id('login_status').textContent = 'Review the previous run in JDE before starting another run.';
  }
  set_busy(false);
}
async function poll_job() {
  if (!active_job || !running) return;
  try {
    const job = (await (await request('/jobs/' + active_job.id)).json()).job;
    if(!['running','queued'].includes(job.status)) {
      const revision = session_revision;
      const session = await (await request('/local/session')).json();
      if(revision === session_revision) apply_session(session);
    }
    render_job(job);
  }
  catch { by_id('run_status').textContent = 'Status is unavailable. Do not start another run; keep the application open.'; }
  if (running) setTimeout(poll_job, 1500);
}
by_id('run_workflow').addEventListener('click', () => {
  if (by_id('run_workflow').disabled || !selected_workbook) return;
  set_pending({ key: crypto.randomUUID(), input: { workbook_id: selected_workbook.id,
    selection: by_id('selection').value.trim(), date: by_id('date_filter').value, date_column: 'RequestedDate', ...run_options(), confirm_live: true } });
  submit_pending();
});
async function submit_pending() {
  if (!pending_request) return;
  by_id('retry_request').hidden = true;
  running = true; set_busy(true); show_error('');
  screen('execution');
  show_output('log');
  by_id('execution_selection').textContent = 'Test numbers: ' + pending_request.input.selection;
  by_id('run_status').textContent = 'Submitting the approved run...';
  by_id('run_results').textContent = '';
  if(!active_job || active_job.status !== 'running') { log_job = null; by_id('activity_log').textContent = 'Waiting for the workflow to start...'; }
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
// Session polling reads local state only. The service owns the 30-minute JDE check schedule.
function apply_session(session) {
  signed_in = session.authenticated;
  background_checking = !!session.verification?.checking;
  verification_error = session.verification?.error || '';
  by_id('verification_status').textContent = background_checking ? 'Checking saved sign-in in the background...' :
    verification_error || (signed_in ? 'Sign-in verified. Background checks run every 30 minutes while idle.' : 'Save and verify your sign-in once to enable automatic checks.');
  update_run();
}
async function watch_session() {
  if(!busy && !running && !pending_request) {
    const revision = session_revision;
    try {
      const session = await (await request(checks_started ? '/local/session' : '/local/verification', checks_started ? {} : {method:'POST'})).json();
      checks_started = true;
      if(revision === session_revision && !busy && !running && !pending_request) apply_session(session);
    } catch { /* A local status read never initiates or repeats a JDE action. */ }
  }
  setTimeout(watch_session, background_checking ? 1000 : 15000);
}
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
    for(const id of ['profile_menu','nav_excel','nav_run','nav_activity','nav_credentials']) by_id(id).hidden = false;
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

    const saved = await refresh_saved();
    by_id('sign_in').hidden = signed_in;
    screen(configured ? 'run' : signed_in || saved.available ? 'excel' : 'profile');
    set_busy(false);
    by_id('review_to_run').hidden = false;
    setTimeout(watch_session, 1000);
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
        const home = configured ? 'run' : signed_in || saved.available ? 'excel' : 'profile';
        render_job(active_job); screen(home);
      }
    }
    const revision = session_revision;
    checks_started = true;
    const verification = await (await request('/local/verification', {method:'POST'})).json();
    if(revision === session_revision && !busy) apply_session(verification);
  } catch (error) { show_error('Local startup could not be checked. Reopen the application.'); }
}
initialize_local();
`;

export const workbook_favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="40" height="40" aria-hidden="true"><rect width="64" height="64" rx="9" fill="#75634d"/><rect x="10" y="18" width="4" height="4" fill="white"/><rect x="22" y="18" width="4" height="4" fill="white"/><rect x="10" y="22" width="4" height="4" fill="white"/><rect x="22" y="22" width="4" height="4" fill="white"/><rect x="10" y="26" width="4" height="4" fill="white"/><rect x="22" y="26" width="4" height="4" fill="white"/><rect x="10" y="30" width="4" height="4" fill="white"/><rect x="14" y="30" width="4" height="4" fill="white"/><rect x="18" y="30" width="4" height="4" fill="white"/><rect x="22" y="30" width="4" height="4" fill="white"/><rect x="26" y="30" width="4" height="4" fill="white"/><rect x="22" y="34" width="4" height="4" fill="white"/><rect x="22" y="38" width="4" height="4" fill="white"/><rect x="22" y="42" width="4" height="4" fill="white"/><rect x="34" y="18" width="4" height="4" fill="white"/><rect x="38" y="18" width="4" height="4" fill="white"/><rect x="42" y="18" width="4" height="4" fill="white"/><rect x="46" y="18" width="4" height="4" fill="white"/><rect x="50" y="18" width="4" height="4" fill="white"/><rect x="34" y="22" width="4" height="4" fill="white"/><rect x="50" y="22" width="4" height="4" fill="white"/><rect x="34" y="26" width="4" height="4" fill="white"/><rect x="50" y="26" width="4" height="4" fill="white"/><rect x="34" y="30" width="4" height="4" fill="white"/><rect x="38" y="30" width="4" height="4" fill="white"/><rect x="42" y="30" width="4" height="4" fill="white"/><rect x="46" y="30" width="4" height="4" fill="white"/><rect x="50" y="30" width="4" height="4" fill="white"/><rect x="34" y="34" width="4" height="4" fill="white"/><rect x="50" y="34" width="4" height="4" fill="white"/><rect x="34" y="38" width="4" height="4" fill="white"/><rect x="50" y="38" width="4" height="4" fill="white"/><rect x="34" y="42" width="4" height="4" fill="white"/><rect x="38" y="42" width="4" height="4" fill="white"/><rect x="42" y="42" width="4" height="4" fill="white"/><rect x="46" y="42" width="4" height="4" fill="white"/><rect x="50" y="42" width="4" height="4" fill="white"/></svg>`;
