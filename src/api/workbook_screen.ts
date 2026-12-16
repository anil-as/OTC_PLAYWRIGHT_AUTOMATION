/** Local workbook interface. Assets are compiled into the service; no third-party UI resources are loaded. */
export const workbook_html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>OTC Automation · OTC Automation</title><link rel="stylesheet" href="/ui/workbook.css"><script defer src="/ui/workbook.js"></script></head>
<body><aside class="sidebar"><a class="brand" href="#" aria-label="OTC Automation home"><span class="logo_48" aria-hidden="true"><svg viewBox="0 0 64 64" width="40" height="40" aria-hidden="true"><rect width="64" height="64" rx="9" fill="#274b80"/><rect x="10" y="18" width="4" height="4" fill="white"/><rect x="22" y="18" width="4" height="4" fill="white"/><rect x="10" y="22" width="4" height="4" fill="white"/><rect x="22" y="22" width="4" height="4" fill="white"/><rect x="10" y="26" width="4" height="4" fill="white"/><rect x="22" y="26" width="4" height="4" fill="white"/><rect x="10" y="30" width="4" height="4" fill="white"/><rect x="14" y="30" width="4" height="4" fill="white"/><rect x="18" y="30" width="4" height="4" fill="white"/><rect x="22" y="30" width="4" height="4" fill="white"/><rect x="26" y="30" width="4" height="4" fill="white"/><rect x="22" y="34" width="4" height="4" fill="white"/><rect x="22" y="38" width="4" height="4" fill="white"/><rect x="22" y="42" width="4" height="4" fill="white"/><rect x="34" y="18" width="4" height="4" fill="white"/><rect x="38" y="18" width="4" height="4" fill="white"/><rect x="42" y="18" width="4" height="4" fill="white"/><rect x="46" y="18" width="4" height="4" fill="white"/><rect x="50" y="18" width="4" height="4" fill="white"/><rect x="34" y="22" width="4" height="4" fill="white"/><rect x="50" y="22" width="4" height="4" fill="white"/><rect x="34" y="26" width="4" height="4" fill="white"/><rect x="50" y="26" width="4" height="4" fill="white"/><rect x="34" y="30" width="4" height="4" fill="white"/><rect x="38" y="30" width="4" height="4" fill="white"/><rect x="42" y="30" width="4" height="4" fill="white"/><rect x="46" y="30" width="4" height="4" fill="white"/><rect x="50" y="30" width="4" height="4" fill="white"/><rect x="34" y="34" width="4" height="4" fill="white"/><rect x="50" y="34" width="4" height="4" fill="white"/><rect x="34" y="38" width="4" height="4" fill="white"/><rect x="50" y="38" width="4" height="4" fill="white"/><rect x="34" y="42" width="4" height="4" fill="white"/><rect x="38" y="42" width="4" height="4" fill="white"/><rect x="42" y="42" width="4" height="4" fill="white"/><rect x="46" y="42" width="4" height="4" fill="white"/><rect x="50" y="42" width="4" height="4" fill="white"/></svg></span><span class="brand_name">OTC<span>Automation</span></span></a><p class="nav_label">WORKSPACE</p><nav aria-label="Main navigation"><button id="nav_run" type="button" hidden><span class="nav_icon" aria-hidden="true">&#9655;</span>Run preparation</button><button id="nav_excel" type="button" aria-label="Excel setup" hidden><span class="nav_icon" aria-hidden="true">&#9638;</span>Excel setup</button><button id="nav_activity" type="button" hidden><span class="nav_icon" aria-hidden="true">&#9776;</span>Run activity</button><button id="nav_credentials" type="button" hidden><span class="nav_icon" aria-hidden="true">&#9675;</span>JDE sign-in</button></nav><div class="sidebar_bottom"><span class="local_dot"></span><div>Local workspace<small>VPN required for JDE</small></div></div></aside><header><div><span class="breadcrumb">Workspace / </span><strong id="screen_title">Getting started</strong></div><div class="navigation"><button id="check_update" class="secondary compact" type="button" hidden>Check updates</button><span class="badge">Simulation workspace</span><details id="profile_menu" hidden><summary aria-label="Profile" title="Profile"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 22v-3a8 8 0 0 1 16 0v3"/></svg></summary><div class="profile_actions"><button id="open_credentials" type="button">Verify JDE sign-in</button><button id="change_credentials" type="button" hidden>Change JDE credentials</button></div></details></div></header>
<main><div id="update_notice" class="card" role="status" hidden><span id="update_message"></span> <button id="install_update" class="primary" type="button" hidden>Download and update</button></div><section id="sign_in" class="card" hidden><p class="eyebrow">STEP 1 - JDE SIGN-IN</p><h1>Connect to JD Edwards</h1><p>Connect your Cisco VPN first. Credentials are used on this computer. Credentials are saved encrypted for your Windows user. Verification runs automatically at startup and every 30 minutes while idle.</p><p id="verification_status" role="status"></p><form id="login_form"><label>JDE user ID<input id="jde_user" autocomplete="username" maxlength="128" required></label><label>Password<input id="jde_password" type="password" autocomplete="off" maxlength="512" required></label><label class="remember"><input id="remember_credentials" type="checkbox" disabled>Remember credentials securely on this Windows account</label><button id="use_saved" class="secondary" type="button" hidden>Verify saved credentials</button><button class="primary" id="sign_in_button" type="submit">Verify sign-in</button></form><p id="login_status" role="status"></p></section>
<div id="workbook_setup"><div id="excel_setup"><div class="intro"><p class="eyebrow">WORKBOOK SETUP</p><h1>Start with your Excel workbook.</h1><p>Download the sample, replace the dummy values, then choose the file you want to use.</p></div>
<div class="cards"><section class="card"><span class="step">01</span><h2>Get the correct format</h2><p>A fresh Excel workbook with the Header, Detail and Others sheets, required columns and dummy values.</p><button id="download_sample" class="secondary" type="button">Download sample Excel</button><p class="hint">Available anytime, even if you delete your previous copy.</p><p id="download_status" role="status"></p></section>
<section class="card"><span class="step">02</span><h2>Choose your workbook</h2><p>Update the sample in Excel and save it. Choose your completed workbook using the file picker.</p><button id="choose_workbook" class="primary" type="button">Choose Excel file</button><input id="workbook_file" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" aria-label="Excel workbook" hidden><p class="hint">Excel .xlsx files, up to 5 MB.</p><p id="file_status" role="status">No workbook selected.</p></section></div>
<section class="review card" aria-labelledby="review_heading"><div class="review_header"><div><p class="eyebrow">SELECTED WORKBOOK</p><h2 id="review_heading">Review your selection</h2></div><span id="ready_status" class="badge">Choose a file to begin</span></div>
<p id="selected_file">Your selected filename and matching cases will appear here.</p>
<form id="filter_form"><fieldset id="filters" disabled><div class="filter_fields"><div><label for="selection">Test numbers</label><input aria-describedby="selection_help" id="selection" name="selection" value="all" maxlength="2000" placeholder="all or 1,3-5" required><small id="selection_help">Use all, individual numbers or inclusive ranges.</small></div><label>Requested date <span class="optional">(optional)</span><input id="date_filter" name="date" type="date"></label><button type="submit" class="secondary">Preview selection</button></div></fieldset></form>
<div id="error_message" role="alert" hidden></div><p id="preview_summary" role="status">No cases to preview yet.</p>
<div id="preview_table" hidden><table><thead><tr><th scope="col">Test number</th><th scope="col">Detail lines</th></tr></thead><tbody id="preview_rows"></tbody></table></div>
</section><button id="review_to_run" class="primary" type="button" hidden disabled>Continue to test run</button></div><section id="run_panel" class="card review" hidden><div class="page_heading"><div><p class="eyebrow">OTC WORKFLOW / 48</p><h1>Run preparation</h1><p>Review your workbook and sign-in before starting a workflow.</p></div><span class="outline_badge">Local execution</span></div><div class="readiness_grid"><div class="readiness_card"><span class="card_label">JDE SIGN-IN</span><strong id="session_readiness">Verification required</strong><span id="sign_in_notice">Verify your credentials with VPN connected.</span></div><div class="readiness_card"><span class="card_label">EXCEL WORKBOOK</span><strong id="workbook_readiness">No workbook selected</strong><span>Use Excel setup to change your file.</span></div><div class="readiness_card"><span class="card_label">SELECTED TESTS</span><strong id="selection_count">Not previewed</strong><span>Preview again after editing Excel.</span></div></div><div class="workbook_location"><div><span class="card_label">CURRENT WORKBOOK</span><p id="workbook_path"></p></div><button id="view_excel" class="secondary" type="button">View / Edit Excel</button></div><p id="run_selection" hidden></p><div id="run_review"></div><div class="submission_guard"><p>This workflow creates and updates JDE records. Use approved data and keep VPN connected.</p><label class="approval"><input type="checkbox" id="confirm_live">I reviewed the selected tests and approve submitting them to JDE.</label></div><div class="run_actions"><div class="run_reason"><strong id="run_readiness_title">Before you run</strong><p id="run_block_reason" role="status"></p></div><button id="verify_credentials" class="secondary" type="button">Verify JDE sign-in</button><button id="run_workflow" class="primary" type="button" disabled aria-describedby="run_block_reason">Run in JDE</button></div><div class="minor_actions"><button id="back_to_excel" class="secondary" type="button">Back to Excel setup</button><button id="view_run" class="secondary" type="button" hidden>View last run</button></div></section><section id="execution_panel" class="card execution" hidden><p class="eyebrow">EXECUTION</p><h1>Run activity</h1><p id="execution_selection"></p><p id="run_status" role="status"></p><button id="return_to_run" class="secondary" type="button" disabled>Back to preparation</button><button id="check_run" class="secondary" type="button" hidden>Check submission status</button><button id="retry_request" class="secondary" type="button" hidden>Send the same request</button><div class="output_tabs" role="tablist" aria-label="Run output"><button id="log_tab" role="tab" aria-controls="log_panel" aria-selected="true" type="button">Log</button><button id="results_tab" role="tab" aria-controls="run_details" aria-selected="false" tabindex="-1" type="button">Results and errors</button></div><div class="output_grid"><section id="log_panel" class="activity" role="tabpanel" aria-labelledby="log_tab"><div class="review_header"><h2 class="sr_only">Log</h2><div class="output_tools"><span id="copy_log_status" role="status"></span><label><input id="follow_log" type="checkbox" checked>Follow latest</label><button id="copy_log" class="copy_button secondary" type="button" aria-label="Copy activity log" title="Copy activity log"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/></svg></button></div></div><pre id="activity_log" role="log" aria-label="Run activity" aria-live="off">Run activity will appear here.</pre></section><section id="run_details" role="tabpanel" aria-labelledby="results_tab" hidden><div class="review_header"><h2 class="sr_only">Results and errors</h2><div class="output_tools"><span id="copy_results_status" role="status"></span><button id="copy_results" class="copy_button secondary" type="button" aria-label="Copy results" title="Copy results"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/></svg></button></div></div><pre id="run_results"></pre></section></div></section></div><footer>Sample values are fictional. This workspace validates Excel input only; no JDE transactions are performed.</footer></main></body></html>`;

export const workbook_css = `

:root{color-scheme:light;font-family:"Segoe UI",Arial,sans-serif;color:#263345;background:#f3f5f8;font-size:14px}*{box-sizing:border-box}body{margin:0}button,input{font:inherit}[hidden]{display:none!important}.sidebar{position:fixed;inset:0 auto 0 0;width:210px;background:#fafbfc;border-right:1px solid #e2e6ed;padding:28px 18px;display:flex;flex-direction:column;z-index:30}.brand{display:flex;align-items:center;gap:11px;text-decoration:none;color:#243247;padding:0 8px 33px}.logo_48{display:grid;place-items:center;width:40px;height:40px;background:#274b80;border-radius:9px;color:white;font:bold 23px/1 Consolas,monospace;letter-spacing:-3px;padding-right:3px;box-shadow:0 3px 7px #274b801a}.brand_name{font-weight:700;font-size:16px}.brand_name>span{display:block;font-size:12px;font-weight:400;color:#7a8594;margin-top:2px}.nav_label{font-size:10px;letter-spacing:1.6px;color:#8a94a3;margin:6px 12px 15px;font-weight:600}nav{display:grid;gap:7px}nav button{border:0;background:transparent;text-align:left;color:#677284;font-weight:500;display:flex;align-items:center;gap:12px;padding:12px;border-radius:8px}nav button:hover{background:#edf0f5}nav button[aria-current=page]{background:#e7edf6;color:#274b80;font-weight:650}.nav_icon{font-size:20px;width:22px;text-align:center;line-height:1}.sidebar_bottom{margin-top:auto;display:flex;align-items:center;gap:10px;font-size:12px;color:#546476;padding:20px 8px 0}.sidebar_bottom small{display:block;color:#8a94a3;font-size:10px;margin-top:4px}.local_dot{width:8px;height:8px;border-radius:50%;background:#7b8eab}header{margin-left:210px;height:76px;padding:0 30px;display:flex;justify-content:space-between;align-items:center;background:#fff;border-bottom:1px solid #e2e6ed;position:sticky;top:0;z-index:20}.breadcrumb{color:#8b94a2;font-size:12px}header strong{font-weight:600;font-size:12px}.navigation{display:flex;align-items:center;gap:14px}.badge,.outline_badge{display:inline-block;padding:6px 10px;border-radius:6px;font-size:11px;font-weight:500;background:#edf2f6;color:#61758b}.outline_badge{background:#fff;border:1px solid #e1e7ef;white-space:nowrap}.compact{font-size:12px;min-height:34px!important;padding:7px 10px!important}#profile_menu{position:relative}#profile_menu summary{cursor:pointer;list-style:none;border:1px solid #e1e7ef;border-radius:50%;display:grid;place-items:center;width:35px;height:35px;background:#f8fafc;color:#64758a}.profile_actions{position:absolute;right:0;top:46px;width:215px;padding:6px;border:1px solid #e1e7ef;border-radius:9px;background:#fff;box-shadow:0 8px 24px #24324714}.profile_actions button{width:100%;text-align:left;border:0;background:transparent;font-size:12px;padding:10px}.profile_actions button:hover{background:#f1f4f8}main{margin-left:210px;padding:30px;max-width:1450px}.card{background:#fff;border:1px solid #e1e6ee;border-radius:12px;padding:26px;box-shadow:0 2px 4px #24324703}.intro,.page_heading{margin-bottom:25px}.page_heading{display:flex;justify-content:space-between;align-items:flex-start;gap:16px}.eyebrow{font-size:10px;letter-spacing:1.6px;color:#8290a3;font-weight:600;margin:0 0 9px}h1{font-size:27px;letter-spacing:-.7px;font-weight:650;line-height:1.25;margin:0 0 10px}h2{font-size:17px;font-weight:600;margin:12px 0}p{color:#798597;line-height:1.65;margin:0 0 16px}.page_heading p{font-size:12px;margin:0}.readiness_grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-bottom:24px}.readiness_card{padding:17px;background:#f6f8fb;border:1px solid #e8edf3;border-radius:9px;display:flex;flex-direction:column;gap:8px;min-width:0}.card_label{font-size:10px;font-weight:650;letter-spacing:1.1px;color:#8995a6}.readiness_card strong{font-size:14px;font-weight:600;overflow-wrap:anywhere}.readiness_card>span:last-child{font-size:11px;color:#8490a1;line-height:1.5}.workbook_location{display:flex;align-items:center;justify-content:space-between;gap:18px;border-bottom:1px solid #e8edf3;padding-bottom:20px}.workbook_location>div{min-width:0}#workbook_path{font:11px/1.7 Consolas,monospace;overflow-wrap:anywhere;margin:8px 0 0;color:#66758a}.workbook_location button{flex-shrink:0;font-size:12px}.cards{display:grid;grid-template-columns:1fr 1fr;gap:18px}.step{width:30px;height:30px;display:grid;place-items:center;border:1px solid #dce4ee;border-radius:7px;color:#60738d;font-size:11px;margin-bottom:16px}.cards p{font-size:12px}.hint,small{font-size:11px;color:#8d97a6}.hint{margin-top:13px}.review{margin-top:22px}.review_header{display:flex;justify-content:space-between;align-items:center;gap:12px}#run_panel{margin-top:0}#run_review{margin-top:24px}#run_review .review{border:0;padding:0;box-shadow:none;margin:0}#selected_file{font-size:12px;overflow-wrap:anywhere;margin-bottom:18px}fieldset{border:0;padding:0;margin:0}.filter_fields{display:grid;grid-template-columns:1.2fr 1fr auto;gap:14px;align-items:start}.filter_fields>div{display:flex;flex-direction:column;gap:7px}label{display:flex;flex-direction:column;gap:7px;font-size:12px;font-weight:600;color:#637086}.optional{font-weight:400;color:#8d97a6}.filter_fields label:has(.optional){gap:0}.filter_fields .optional{display:inline;margin-bottom:7px}.filter_fields button{margin-top:21px;white-space:nowrap;font-size:12px}.filter_fields small{font-weight:400;line-height:1.5;font-size:10px}input{border:1px solid #dbe2ec;border-radius:7px;padding:10px;min-width:0;background:#fff;color:#33445d;min-height:39px}input:disabled{background:#f7f9fc}button{cursor:pointer;border:1px solid transparent;border-radius:7px;min-height:39px;padding:10px 15px;font-weight:600;font-size:12px;color:#4c5f79;background:#fff}.primary{background:#365d90;color:#fff;border-color:#365d90}.primary:hover{background:#2c4f7e}.secondary{border-color:#dce3ed;background:#fff;color:#62728a}.secondary:hover{background:#f5f7fb}button:disabled{cursor:not-allowed;opacity:1;background:#edf0f4;border-color:#e2e6ec;color:#9aa5b4}button[aria-busy=true]{cursor:progress}button:focus-visible,input:focus-visible,summary:focus-visible,a:focus-visible{outline:3px solid #b1c7e3;outline-offset:3px}#preview_summary{font-size:11px;margin:18px 0 12px}#preview_table{max-height:260px;overflow:auto;border:1px solid #edf0f5;border-radius:8px}table{border-collapse:collapse;width:100%;text-align:left;font-size:12px}th,td{padding:11px 14px;border-bottom:1px solid #edf0f5}th{background:#f6f8fb;color:#8290a2;font-weight:500;position:sticky;top:0}td{color:#5c6d84}.submission_guard{margin-top:22px;padding:16px 0 0;border-top:1px solid #edf0f5}.submission_guard p{font-size:11px;margin-bottom:12px}.approval{flex-direction:row;align-items:center;font-weight:400;font-size:11px;gap:9px}.approval input,#remember_credentials,#follow_log{width:16px;height:16px;min-height:16px;padding:0;accent-color:#365d90;flex-shrink:0}.run_actions{display:flex;align-items:center;gap:10px;margin-top:20px;padding:15px;border:1px solid #e1e7f0;background:#f8fafc;border-radius:9px;box-shadow:0 4px 14px #23334a08}.run_reason{flex:1;min-width:0}.run_reason strong{font-size:11px;font-weight:600}.run_reason p{font-size:10px;margin:4px 0 0;line-height:1.5;color:#7c8798}.minor_actions{display:flex;gap:9px;margin-top:16px}.minor_actions button{font-size:11px;min-height:32px;padding:7px 11px}#login_form{display:grid;gap:16px;max-width:440px}#sign_in{max-width:740px}#login_form label.remember{flex-direction:row;align-items:center;font-weight:400}#login_status{font-size:12px;margin-top:18px}#review_to_run{margin-top:22px}#error_message{margin-top:15px;background:#faf6f3;color:#8d6753;border:1px solid #ecdfd6;padding:12px;border-radius:7px;font-size:12px}#file_status,#download_status{font-size:11px;overflow-wrap:anywhere;margin:13px 0 0}#update_notice{margin-bottom:22px;font-size:12px;padding:16px 20px}#execution_panel{margin:0}#execution_selection,#run_status{font-size:12px}.activity{margin-top:24px}.activity label{flex-direction:row;align-items:center;font-weight:400}.activity h2{font-size:14px}#activity_log{background:#1f2b3b;color:#d1dbe9;border-radius:8px;padding:18px;height:calc(100vh - 390px);min-height:260px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;font:11px/1.8 Consolas,monospace}#run_details{margin-top:20px;font-size:12px}#run_details summary{cursor:pointer;color:#75839a}#run_results{white-space:pre-wrap;overflow-wrap:anywhere;max-height:300px;overflow:auto;font-size:11px}footer{font-size:10px;color:#96a0ae;text-align:center;line-height:1.7;padding-top:22px}@media(max-width:1000px){.sidebar{width:175px;padding:24px 12px}header,main{margin-left:175px}header{padding:0 20px}main{padding:22px}header .badge{display:none}.card{padding:21px}.filter_fields{grid-template-columns:1fr 1fr}.filter_fields button{margin-top:0;grid-column:span 2}.run_actions{flex-wrap:wrap}.run_reason{flex-basis:100%}.readiness_card{padding:12px}.readiness_card strong{font-size:12px}}@media(max-width:700px){.sidebar{width:65px;padding:22px 8px}.brand{padding:0 3px 28px}.brand_name,.nav_label,.sidebar_bottom{display:none}nav button{font-size:0;justify-content:center;padding:11px 4px}.nav_icon{font-size:20px}header,main{margin-left:65px}header{padding:0 14px}.breadcrumb{display:none}main{padding:16px}.card{padding:18px}.cards,.readiness_grid{grid-template-columns:1fr}.page_heading{flex-direction:column}h1{font-size:24px}.workbook_location{align-items:flex-start;flex-direction:column}.navigation{gap:8px}}
/* The shell occupies the window; data panes own their scroll positions. */
html,body{height:100%;overflow:hidden}header{height:64px}main{height:calc(100dvh - 64px);max-width:none;padding:16px 24px;display:flex;flex-direction:column;min-height:0;overflow:hidden}#workbook_setup{flex:1;min-height:0;display:flex;flex-direction:column}#excel_setup,#sign_in{min-height:0;overflow:auto}#execution_panel,#run_panel{flex:1;min-height:0;display:flex;flex-direction:column;padding:18px;overflow:hidden}#execution_panel>button{align-self:flex-start;margin-bottom:6px}#execution_panel>p{margin-bottom:8px}#execution_panel h1{font-size:23px;margin-bottom:6px}.output_grid{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:16px;flex:1;min-height:0;margin-top:8px}.output_grid>.activity,#run_details{margin:0;min-width:0;min-height:0;display:flex;flex-direction:column}.output_grid h2{font-size:13px;margin:8px 0}.output_tools{display:flex;align-items:center;gap:10px;font-size:10px;color:#718197}.copy_button{display:grid;place-items:center;min-height:30px;padding:6px;width:30px;flex-shrink:0}#activity_log,#run_results{flex:1;min-height:0;height:auto;max-height:none;overflow:auto;margin:8px 0 0;padding:14px;white-space:pre-wrap;overflow-wrap:anywhere;font:11px/1.7 Consolas,monospace}#run_results{border:1px solid #e2e6ed;border-radius:8px;background:#f8fafc}.review_header{flex-shrink:0}#update_notice{margin-bottom:10px;padding:10px 14px;flex-shrink:0}footer{padding-top:8px;flex-shrink:0}.page_heading{margin-bottom:10px}.page_heading h1{font-size:23px;margin-bottom:4px}.readiness_grid{gap:10px;margin-bottom:10px}.readiness_card{padding:10px;gap:4px}.workbook_location{padding-bottom:10px}#workbook_path{margin-top:3px}#run_review{margin-top:10px;min-height:110px;flex:1;display:flex;flex-direction:column}#run_review>.review{flex:1;min-height:0;display:flex;flex-direction:column}#run_review .review_header,#run_review #selected_file{display:none}#preview_summary{margin:8px 0}#preview_table{flex:1;min-height:36px;max-height:none}#run_panel>.submission_guard{margin-top:10px;padding-top:10px}.submission_guard p{margin-bottom:6px}.run_actions{margin-top:10px;padding:10px}.minor_actions{margin-top:8px}
@media(max-width:1100px){.output_grid{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,3fr) minmax(0,2fr)}main{padding:12px 16px}.filter_fields{grid-template-columns:1fr 1fr auto;gap:8px}.filter_fields button{grid-column:auto;margin-top:21px}.run_actions{flex-wrap:nowrap}.run_reason{flex-basis:auto}.readiness_card>span:last-child:not(#sign_in_notice){display:none}}
@media(max-height:740px){main{padding:10px 16px}footer,.page_heading p,.readiness_card>span:last-child:not(#sign_in_notice),.submission_guard>p{display:none}.readiness_grid{margin-bottom:6px}.readiness_card{padding:7px}.page_heading{margin-bottom:6px}.workbook_location{padding-bottom:6px}.filter_fields small{display:none}#run_panel,#execution_panel{padding:12px}.filter_fields input{min-height:32px;padding:7px}.run_actions{margin-top:6px;padding:7px}.submission_guard{margin-top:6px!important;padding-top:6px!important}}

.output_tabs{display:flex;gap:6px;margin-top:12px;border-bottom:1px solid #e2e6ed;flex-shrink:0}.output_tabs button{border-radius:6px 6px 0 0;background:transparent;color:#758197;padding:9px 14px;border-bottom:2px solid transparent}.output_tabs button[aria-selected=true]{color:#274b80;border-bottom-color:#365d90;background:#f1f5fa}.output_grid{display:flex}.output_grid>section{flex:1}.output_grid .review_header{justify-content:flex-end;min-height:32px}.sr_only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}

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
function update_run() {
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
    selection: by_id('selection').value.trim(), date: by_id('date_filter').value, date_column: 'RequestedDate', confirm_live: true } });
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
