// File role: Implements a local desktop backend responsibility in workbook_screen.ts.

/** Local workbook interface. Assets are compiled into the service; no third-party UI resources are loaded. */
import { runtime_field_requirements } from "../../src/workflows/otc/48/run_selection";
import { notification_markup, notification_runtime, notification_styles } from './notifications';
export const workbook_html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>OTC Automation · OTC Automation</title><link rel="stylesheet" href="/ui/workbook.css"><script defer src="/ui/workbook.js"></script></head>
<body><aside class="sidebar"><a class="brand" href="#" aria-label="OTC Automation home"><svg viewBox="0 0 64 64" width="40" height="40" aria-hidden="true"><rect width="64" height="64" rx="9" fill="#274b80"/><rect x="10" y="18" width="4" height="4" fill="white"/><rect x="22" y="18" width="4" height="4" fill="white"/><rect x="10" y="22" width="4" height="4" fill="white"/><rect x="22" y="22" width="4" height="4" fill="white"/><rect x="10" y="26" width="4" height="4" fill="white"/><rect x="22" y="26" width="4" height="4" fill="white"/><rect x="10" y="30" width="4" height="4" fill="white"/><rect x="14" y="30" width="4" height="4" fill="white"/><rect x="18" y="30" width="4" height="4" fill="white"/><rect x="22" y="30" width="4" height="4" fill="white"/><rect x="26" y="30" width="4" height="4" fill="white"/><rect x="22" y="34" width="4" height="4" fill="white"/><rect x="22" y="38" width="4" height="4" fill="white"/><rect x="22" y="42" width="4" height="4" fill="white"/><rect x="34" y="18" width="4" height="4" fill="white"/><rect x="38" y="18" width="4" height="4" fill="white"/><rect x="42" y="18" width="4" height="4" fill="white"/><rect x="46" y="18" width="4" height="4" fill="white"/><rect x="50" y="18" width="4" height="4" fill="white"/><rect x="34" y="22" width="4" height="4" fill="white"/><rect x="50" y="22" width="4" height="4" fill="white"/><rect x="34" y="26" width="4" height="4" fill="white"/><rect x="50" y="26" width="4" height="4" fill="white"/><rect x="34" y="30" width="4" height="4" fill="white"/><rect x="38" y="30" width="4" height="4" fill="white"/><rect x="42" y="30" width="4" height="4" fill="white"/><rect x="46" y="30" width="4" height="4" fill="white"/><rect x="50" y="30" width="4" height="4" fill="white"/><rect x="34" y="34" width="4" height="4" fill="white"/><rect x="50" y="34" width="4" height="4" fill="white"/><rect x="34" y="38" width="4" height="4" fill="white"/><rect x="50" y="38" width="4" height="4" fill="white"/><rect x="34" y="42" width="4" height="4" fill="white"/><rect x="38" y="42" width="4" height="4" fill="white"/><rect x="42" y="42" width="4" height="4" fill="white"/><rect x="46" y="42" width="4" height="4" fill="white"/><rect x="50" y="42" width="4" height="4" fill="white"/></svg><span class="sr_only">OTC Automation</span></a><nav aria-label="Main navigation">
<button id="nav_excel" type="button" aria-label="2 · Excel setup" title="Workbook"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M9 9v12M3 15h18"/></svg><span>Workbook</span></button>
<button id="nav_run" type="button" aria-label="3 · Run" title="Run"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m8 4 12 8-12 8Z"/></svg><span>Run</span></button>
</nav><div class="sidebar_bottom"><button id="check_update" class="version_button" type="button" title="Check for updates" hidden><span id="build_identity">Version</span><small id="update_bubble" hidden>New release</small></button></div></aside>
<header><div class="product_name">OTC <strong>Automation</strong><span class="workspace_label">WORKSPACE</span></div><div class="navigation"><span id="profile_name" class="profile_name" hidden></span><details id="profile_menu" hidden><summary aria-label="Settings" title="Settings"><span class="settings_gear" aria-hidden="true">&#9881;</span></summary><div class="profile_actions"><button id="logout" type="button" hidden>Log out</button></div></details></div><strong id="screen_title" class="sr_only">Workbook</strong></header><main><section id="sign_in" class="card" hidden><div class="credential_layout"><div class="credential_intro"><p class="eyebrow">JDE ACCOUNT</p><h1 id="credential_heading">Connect to JD Edwards</h1><p id="credential_description">Connect your VPN, then sign in with your JD Edwards account.</p></div><div class="credential_form_panel"><p class="eyebrow">SIGN-IN DETAILS</p><p id="verification_status" role="status"></p><form id="login_form"><label>JDE user ID<input id="jde_user" autocomplete="username" maxlength="128" required></label><label>Password<input id="jde_password" type="password" autocomplete="off" maxlength="512" required></label><label class="remember"><input id="remember_credentials" type="checkbox" disabled>Remember credentials securely on this Windows account</label><button class="primary" id="sign_in_button" type="submit">Save and continue</button></form><p id="login_status" role="status"></p></div></div></section>
<div id="workbook_setup"><div id="excel_setup"><div class="intro"><p class="eyebrow">YOUR DATA</p><h1>Workbook</h1><p>Review and edit your Excel data, then choose the processes to run.</p></div>
<div class="cards"><div class="file_actions"><button id="choose_workbook" class="primary" type="button">Choose Excel file</button><button id="open_excel" class="secondary" type="button" hidden disabled>Open in Excel</button><button id="download_sample" class="secondary" type="button">Download sample Excel</button><input id="workbook_file" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" aria-label="Excel workbook" hidden><span id="file_status" role="status">No workbook selected.</span><span id="download_status" role="status"></span></div></div>
<section id="workbook_editor" class="editor_card" aria-label="Excel editor"><div class="editor_toolbar"><div id="sheet_tabs" role="tablist" aria-label="Workbook sheets"></div><div class="editor_actions"><span id="editor_status" role="status">Choose a workbook to begin</span><button id="discard_edits" type="button" disabled>Discard</button><button id="save_edits" class="primary" type="button" disabled>Save changes</button></div></div><div id="sheet_empty"><span class="empty_icon">▦</span><h2>Your Excel workspace</h2><p>Open an .xlsx file to edit Header, Detail and Others here.</p><small>Files stay on this computer. Saving creates a validated application copy.</small></div><div id="sheet_view" hidden><table id="sheet_table" aria-label="Editable worksheet"></table></div><div class="editor_pager"><button id="previous_rows" type="button" disabled>Previous rows</button><span id="sheet_range"></span><button id="next_rows" type="button" disabled>Next rows</button></div></section>
<section class="review card" aria-labelledby="review_heading"><div class="review_header"><div><p class="eyebrow">SELECTED WORKBOOK</p><h2 id="review_heading">Review your selection</h2></div><span id="ready_status" class="badge">Choose a file to begin</span></div>
<p id="selected_file">Your selected filename and matching cases will appear here.</p>
<form id="filter_form"><fieldset id="filters" disabled><div class="filter_fields"><div><label for="selection">Test numbers</label><input aria-describedby="selection_help" id="selection" name="selection" value="all" maxlength="2000" placeholder="all or 1,3-5" required><small id="selection_help">Use all, individual numbers or inclusive ranges.</small></div><label>Requested date <span class="optional">(optional)</span><input id="date_filter" name="date" type="date"></label><button type="submit" class="secondary">Preview selection</button></div></fieldset></form>
<p id="preview_summary" role="status">No cases to preview yet.</p>
<div id="preview_table" hidden><table><thead><tr><th scope="col">Test number</th><th scope="col">Detail lines</th></tr></thead><tbody id="preview_rows"></tbody></table></div>
</section><button id="review_to_run" class="primary" type="button" hidden disabled>Continue to test run</button></div><section id="run_panel" class="card review" hidden><div class="page_heading"><div><p class="eyebrow">STEP 3 / RUN</p><h1>Run preparation</h1><p>Choose your tests and processes, review the inputs, then run.</p></div><span class="outline_badge">Local execution</span></div><details class="readiness_details"><summary>Connection and workbook details</summary><div class="readiness_grid"><div class="readiness_card"><span class="card_label">JDE SIGN-IN</span><strong id="session_readiness">Verification required</strong><span id="sign_in_notice">Verify your credentials with VPN connected.</span></div><div class="readiness_card"><span class="card_label">EXCEL WORKBOOK</span><strong id="workbook_readiness">No workbook selected</strong><span>Use Excel setup to change your file.</span></div><div class="readiness_card"><span class="card_label">SELECTED TESTS</span><strong id="selection_count">Not previewed</strong><span>Preview again after editing Excel.</span></div></div><div class="workbook_location"><div><span class="card_label">CURRENT WORKBOOK</span><p id="workbook_path"></p></div><button id="view_excel" class="secondary" type="button">View / Edit Excel</button></div></details><p id="run_selection" hidden></p><div id="run_review"></div><fieldset id="process_controls"><legend>Processes to run</legend><label for="run_mode">Run mode</label><select id="run_mode"><option value="full">Full workflow &middot; all processes</option><option value="selected">Choose individual processes</option></select><div id="selected_processes" hidden><p class="hint">Processes run in number order. Login is automatic. Printing includes Invoice Edit. Other selected processes request their required inputs separately.</p><div class="process_list"><label class="process_option"><input type="checkbox" name="process_step" value="2"><span><small>02</small> Sales order entry</span></label><label class="process_option"><input type="checkbox" name="process_step" value="3"><span><small>03</small> Release holds</span></label><label class="process_option"><input type="checkbox" name="process_step" value="4"><span><small>04</small> Print acknowledgment</span></label><label class="process_option"><input type="checkbox" name="process_step" value="5"><span><small>05</small> Build load</span></label><label class="process_option"><input type="checkbox" name="process_step" value="6"><span><small>06</small> Approve load</span></label><label class="process_option"><input type="checkbox" name="process_step" value="7"><span><small>07</small> Trailer and seal</span></label><label class="process_option"><input type="checkbox" name="process_step" value="8"><span><small>08</small> Pick confirm</span></label><label class="process_option"><input type="checkbox" name="process_step" value="9"><span><small>09</small> Confirm load</span></label><label class="process_option"><input type="checkbox" name="process_step" value="10"><span><small>10</small> Freight update</span></label><label class="process_option"><input type="checkbox" name="process_step" value="11"><span><small>11</small> Allocate freight to revenue business unit</span></label><label class="process_option"><input type="checkbox" name="process_step" value="12"><span><small>12</small> Update preference on billable freight</span></label><label class="process_option"><input type="checkbox" name="process_step" value="13"><span><small>13</small> Invoice edit</span></label><label class="process_option"><input type="checkbox" name="process_step" value="14"><span><small>14</small> Print invoice domestic</span></label><label class="process_option"><input type="checkbox" name="process_step" value="15"><span><small>15</small> Sales update</span></label></div><button id="provide_inputs" type="button" class="secondary" hidden>Provide process inputs</button><p class="input_note">Existing records are entered when a selected process needs them. Sales data comes from Excel.</p><p id="process_error" role="status"></p></div></fieldset><div class="submission_guard"><p>This workflow creates and updates JDE records. Use approved data and keep VPN connected.</p><label class="approval"><input type="checkbox" id="confirm_live">I reviewed the selected tests and approve submitting them to JDE.</label></div><div class="run_actions"><div class="run_reason"><strong id="run_readiness_title">Before you run</strong><p id="run_block_reason" role="status"></p></div><button id="run_workflow" class="primary" type="button" disabled aria-describedby="run_block_reason">Run in JDE</button></div><div class="minor_actions"><button id="back_to_excel" class="secondary" type="button">Back to Excel setup</button><button id="view_run" class="secondary" type="button" hidden>View last run</button></div></section><section id="execution_panel" class="card execution" hidden><p class="eyebrow">EXECUTION</p><h1>Run activity</h1><p id="execution_selection"></p><p id="run_status" role="status"></p><button id="return_to_run" class="secondary" type="button" disabled>Back to preparation</button><button id="check_run" class="secondary" type="button" hidden>Check submission status</button><button id="retry_request" class="secondary" type="button" hidden>Send the same request</button><div class="output_tabs" role="tablist" aria-label="Run output"><button id="log_tab" role="tab" aria-controls="log_panel" aria-selected="true" type="button">Log</button><button id="results_tab" role="tab" aria-controls="run_details" aria-selected="false" tabindex="-1" type="button">Results and errors</button></div><div class="output_grid"><section id="log_panel" class="activity" role="tabpanel" aria-labelledby="log_tab"><div class="review_header"><h2 class="sr_only">Log</h2><div class="output_tools"><span id="copy_log_status" role="status"></span><label><input id="follow_log" type="checkbox" checked>Follow latest</label><button id="copy_log" class="copy_button secondary" type="button" aria-label="Copy activity log" title="Copy activity log"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/></svg></button></div></div><pre id="activity_log" role="log" aria-label="Run activity" aria-live="off">Run activity will appear here.</pre></section><section id="run_details" role="tabpanel" aria-labelledby="results_tab" hidden><div class="review_header"><h2 class="sr_only">Results and errors</h2><div class="output_tools"><span id="copy_results_status" role="status"></span><button id="copy_results" class="copy_button secondary" type="button" aria-label="Copy results" title="Copy results"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/></svg></button></div></div><div id="result_cards" aria-live="polite"></div><p id="result_detail" role="status" hidden></p></section></div></section></div></main><dialog id="runtime_dialog" aria-labelledby="runtime_title"><form id="runtime_form"><div class="dialog_heading"><div><p class="eyebrow">SELECTED PROCESSES</p><h2 id="runtime_title">Provide process inputs</h2></div><button id="cancel_inputs" type="button" aria-label="Close process inputs">×</button></div><p>Enter the required details for each selected test. New orders and loads are passed automatically when their creation processes are selected.</p><div class="dialog_table"><table><thead id="runtime_head"></thead><tbody id="runtime_rows"></tbody></table></div><p id="runtime_error" role="alert"></p><div class="dialog_actions"><button id="confirm_inputs" class="primary" type="submit">Use these inputs</button></div></form></dialog><div id="verification_overlay" role="status" aria-live="polite"><div class="loading_card"><span class="loading_spinner" aria-hidden="true"></span><svg id="vpn_disconnected_icon" viewBox="0 0 64 64" aria-hidden="true"><path d="M8 24c14-13 34-13 48 0M16 33c9-8 23-8 32 0M25 42c4-4 10-4 14 0"/><path d="M32 46v2M12 8l40 48"/></svg><h2 id="loading_heading">Getting things ready</h2><p id="loading_message">Starting your workspace...</p><div id="vpn_actions" hidden><button id="retry_vpn" class="primary" type="button">Reload</button><button id="close_vpn" type="button">Close</button></div><small id="loading_hint">Please keep your VPN connected.</small></div></div>${notification_markup}</body></html>`;

export const workbook_css = `
${notification_styles}
.brand svg rect:first-child{fill:transparent!important}
.run_controls{display:flex;gap:8px;align-items:center;margin-bottom:6px}.run_control{display:inline-flex;align-items:center;gap:7px;min-height:34px;font-size:11px;font-weight:600}.run_control svg,.run_dialog_icon svg{width:16px;height:16px;fill:none!important;stroke:currentColor;stroke-width:1.8}.stop_control{color:var(--blue);background:#eef4fc;border-color:#cbdcf2}.abort_control{color:#a24032;background:#fff5f2;border-color:#f0c8bf}.run_dialog{width:430px;height:auto;max-height:fit-content;overflow:visible;padding:26px;border:1px solid var(--line);border-radius:18px;box-shadow:0 24px 80px #1c325538}.run_dialog::backdrop{background:#14284666;backdrop-filter:blur(4px)}.run_dialog h2{font-size:18px;margin:13px 0 7px}.run_dialog p{font-size:12px;margin-bottom:18px}.run_dialog select{width:100%;min-height:42px}.run_dialog .dialog_actions{gap:8px}.run_dialog_icon{width:38px;height:38px;border-radius:12px;display:grid;place-items:center}.stop_icon{color:var(--blue);background:#eaf2fd}.abort_icon{color:#a24032;background:#fff0ec}.run_dialog .danger{color:white;background:#b54c3e;border-color:#b54c3e}.settings_panel{width:min(100%,520px);margin:auto;padding:30px 34px;background:white;border:1px solid var(--line);border-radius:18px;box-shadow:0 12px 35px #274b8010}.settings_panel h1{font-size:22px;margin:0 0 20px}.settings_panel form{display:grid;gap:14px}.settings_panel input{width:100%}.settings_panel .settings_actions{display:flex;justify-content:flex-end;gap:8px;margin-top:4px}.settings_panel .settings_status{font-size:11px;min-height:17px;margin:0}#stop_notice{font-size:11px;color:#44658e;background:#edf4fc;border:1px solid #cfdef1;padding:8px 11px;border-radius:8px;margin:0 0 8px}
.run_controls .run_control{height:34px;padding:6px 12px;min-height:0}.stop_picker{max-width:420px;margin:8px 0 14px;padding:12px;border:1px solid var(--line);border-radius:10px;background:#f8faff}.stop_picker select{width:100%;margin:6px 0 10px}.stop_picker .dialog_actions{display:flex;justify-content:flex-end;gap:8px}[hidden]{display:none!important}

.icon_button{width:42px;min-width:42px;height:42px;padding:0;font-size:28px;line-height:1}
#sign_in{border:0;box-shadow:none;background:transparent}
#sign_in>p{font-size:12px}
#sign_in{padding:26px;width:min(100%,440px)}
.version_button{display:flex;flex-direction:column;align-items:flex-start;max-width:100%;overflow-wrap:anywhere;border:0;background:transparent;color:#68aee8;font-size:11px;padding:4px 8px}.version_button small{color:#3785bd;font-size:9px}#verification_overlay{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;background:#f3f5fa;backdrop-filter:blur(7px)}.loading_card{text-align:center;background:white;border:1px solid #e6eaf2;border-radius:20px;padding:40px;box-shadow:0 20px 80px #203a5920;max-width:440px}.loading_spinner{display:inline-block;width:38px;height:38px;border:3px solid #e3edf7;border-top-color:#65abe0;border-radius:50%;animation:loading_spin .9s linear infinite;margin-bottom:20px}@keyframes loading_spin{to{transform:rotate(360deg)}}#result_cards{flex:1;min-height:0;overflow:auto;padding:0}#result_cards>h2{font-size:14px;margin:4px 0 12px}#result_cards table{border:1px solid var(--line);font-variant-numeric:tabular-nums}#result_cards th{position:sticky;top:0;z-index:1}#result_cards th,#result_cards td{height:32px;padding:6px 12px;border-right:1px solid var(--line);font-size:12px}#result_cards tbody tr:nth-child(even){background:#f8fafd}#result_cards tbody tr:hover{background:#edf3fc}.result_success{color:#19804b!important}#result_detail{flex-shrink:0;max-height:100px;overflow:auto;white-space:pre-wrap;margin:10px 0 0;font-size:12px;color:#a24032}#update_bubble{position:static!important;width:auto!important;height:auto!important;background:none!important;border:0!important}

:root{color-scheme:light;font-family:"Segoe UI",Arial,sans-serif;font-size:13px;color:#23334d;background:#f3f5fa;--blue:#274b80;--line:#e6eaf2;--muted:#738198}*{box-sizing:border-box}[hidden]{display:none!important}html,body{height:100%;margin:0;overflow:hidden}button,input,select{font:inherit}button,a,input,select,summary{touch-action:manipulation}button{border:1px solid #dce3ee;border-radius:8px;background:white;color:#405575;min-height:34px;padding:7px 13px;cursor:pointer;font-weight:500}button:hover{background:#edf3fc}button:disabled{opacity:.45;cursor:not-allowed}.primary{background:var(--blue);color:white;border-color:var(--blue)}.primary:hover{background:#1d3c6b}input,select{min-width:0;min-height:34px;padding:7px 10px;border:1px solid #dce3ee;border-radius:7px;background:white;color:#23334d}button:focus-visible,input:focus-visible,select:focus-visible,summary:focus-visible,a:focus-visible{outline:3px solid #82a8e1;outline-offset:2px}input[type=checkbox]{accent-color:var(--blue);width:16px;height:16px;min-height:16px;margin:0;flex-shrink:0}.sidebar{position:fixed;top:16px;left:16px;bottom:16px;width:78px;background:var(--blue);border-radius:17px;display:flex;align-items:center;flex-direction:column;padding:17px 7px;color:white;box-shadow:0 10px 25px #274b8014}.brand{display:flex;align-items:center;justify-content:center;margin-bottom:25px}.brand svg{width:43px;height:43px}.sidebar nav{display:flex;flex-direction:column;gap:10px;width:100%}nav button{border:0;background:transparent;color:#ccd9ed;display:flex;flex-direction:column;align-items:center;gap:6px;font-size:10px;padding:12px 2px;border-radius:10px}nav button:hover,nav button[aria-current=page]{background:#ffffff20;color:white}.sidebar_bottom{width:100%;margin-top:auto;display:flex;flex-direction:column;align-items:center;gap:15px}.sidebar_bottom button{position:relative;border:0;background:transparent;color:white;font-size:10px;padding:6px 2px;min-height:26px}#update_bubble{position:absolute;right:-3px;top:0;width:9px;height:9px;border-radius:50%;background:#59aaff;border:1px solid white}.sidebar_version{font-size:10px;letter-spacing:1px;color:#c4d3e9}header{position:fixed;z-index:20;top:0;left:112px;right:0;height:76px;display:flex;align-items:center;justify-content:space-between;padding:0 25px;border-bottom:1px solid var(--line);background:#ffffffb8;gap:12px}.product_name{font-size:18px;white-space:nowrap}.product_name strong{font-weight:600}.workspace_label{font-size:9px;letter-spacing:1.5px;color:var(--muted);margin-left:20px}.navigation{display:flex;align-items:center;gap:16px}.badge{font-size:11px;color:var(--muted)}#profile_menu{position:relative}#profile_menu summary{list-style:none;display:flex;align-items:center;gap:10px;cursor:pointer;min-width:145px;padding:7px 10px;background:#f4f6fb;border-radius:10px}.profile_avatar{height:34px;width:34px;display:grid;place-items:center;background:#dce7f7;color:var(--blue);border-radius:50%}.profile_copy{display:flex;flex-direction:column;gap:3px;min-width:0}.profile_copy strong{font-size:12px;max-width:130px;overflow:hidden;text-overflow:ellipsis}.profile_copy small{font-size:10px;color:var(--muted)}.profile_actions{position:absolute;right:0;top:55px;z-index:30;background:white;border:1px solid var(--line);border-radius:10px;box-shadow:0 8px 30px #22334d20;padding:7px;min-width:220px}.profile_actions button{width:100%;text-align:left;border:0}main{position:fixed;top:84px;left:106px;right:12px;bottom:12px;background:white;border:1px solid var(--line);border-radius:15px;padding:14px;display:flex;flex-direction:column;overflow:hidden;min-height:0}.card{min-width:0}.eyebrow{font-size:9px;letter-spacing:1.6px;color:var(--muted);margin:0 0 7px}h1{font-size:25px;font-weight:600;letter-spacing:-.5px;margin:0 0 6px}h2{font-size:15px;font-weight:600;margin:0 0 8px}p{line-height:1.5;color:var(--muted);margin:0 0 12px}small,.hint{font-size:11px;color:var(--muted)}.intro,.page_heading{margin-bottom:12px}.intro p:last-child{font-size:12px;margin-bottom:0}.file_actions{display:flex;align-items:center;gap:9px;min-width:0}.file_actions span{font-size:11px;color:var(--muted);max-width:280px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.cards{margin-bottom:12px}#workbook_setup,#excel_setup{flex:1;min-height:0;display:flex;flex-direction:column}#excel_setup .review{flex:0 0 auto}#review_to_run{align-self:flex-end;margin-top:10px}#workbook_editor{flex:1;min-height:100px;background:white;border:1px solid var(--line);border-radius:14px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 5px 20px #1e3d6a05}.editor_toolbar{display:flex;justify-content:space-between;gap:12px;padding:12px 16px;align-items:center;border-bottom:1px solid var(--line);flex-shrink:0}#sheet_tabs{display:flex;gap:4px}#sheet_tabs button{border:0;background:transparent;font-size:12px;color:var(--muted);border-radius:7px}#sheet_tabs button[aria-selected=true]{background:#e9f0fb;color:var(--blue);font-weight:600}.editor_actions{display:flex;gap:8px;align-items:center}.editor_actions>span{font-size:10px;color:var(--muted)}#sheet_empty{flex:1;display:flex;align-items:center;justify-content:center;flex-direction:column;text-align:center;padding:20px}.empty_icon{font-size:48px;color:#9ab4da;margin-bottom:16px}#sheet_empty p{font-size:12px;margin:0 0 8px}#sheet_view{flex:1;min-height:0;overflow:auto}table{border-collapse:separate;border-spacing:0;width:100%;text-align:left}th,td{font-size:12px;padding:9px 11px;border-bottom:1px solid var(--line)}th{font-weight:600;color:#637693;background:#f6f8fc}#sheet_table{width:max-content;min-width:100%;table-layout:fixed}#sheet_table thead{position:sticky;top:0;z-index:2}#sheet_table th{white-space:nowrap;border-right:1px solid var(--line);height:35px}#sheet_table td{padding:0;border-right:1px solid #eff2f7;height:32px}#sheet_table td input{border:0;border-radius:0;min-height:32px;height:32px;padding:6px 10px;width:140px;background:transparent;font-size:12px}#sheet_table td input:focus{background:#eef4ff;outline:2px solid #527ebd;outline-offset:-2px}#sheet_table th:first-child{position:sticky;left:0;z-index:3;text-align:center;min-width:40px;width:40px}.editor_pager{display:flex;justify-content:flex-end;align-items:center;gap:12px;padding:7px 12px;flex-shrink:0;border-top:1px solid var(--line)}.editor_pager button{min-height:26px;padding:4px 9px;font-size:10px}.editor_pager span{font-size:10px;color:var(--muted)}label{display:flex;flex-direction:column;gap:5px;font-size:11px;color:#4a5f7f}fieldset{border:0;padding:0;margin:0;min-width:0}.filter_fields{display:grid;grid-template-columns:1fr 1fr auto;gap:12px;align-items:end}.filter_fields>div{display:flex;flex-direction:column;gap:5px}.filter_fields small{font-size:10px}.filter_fields button{margin-bottom:17px}.review_header{display:flex;justify-content:space-between;align-items:center;gap:10px}.review_header h2{font-size:14px}.review_header .eyebrow{display:none}#selected_file{font-size:11px;overflow-wrap:anywhere;margin-bottom:9px}#preview_summary{margin:9px 0;font-size:11px}#preview_table{max-height:90px;overflow:auto}#preview_table th,#preview_table td{padding:5px 10px;font-size:11px}#run_panel{flex:1;min-height:0;display:grid;grid-template-columns:minmax(230px,.85fr) minmax(350px,1.15fr);grid-template-rows:auto auto 1fr auto auto;gap:12px 22px;background:white;border:1px solid var(--line);border-radius:15px;padding:22px;overflow:hidden}#run_panel>.page_heading{grid-column:1/-1;margin:0}#run_panel>.page_heading p:last-child{font-size:12px;margin:0}.outline_badge{display:none}.readiness_details{grid-column:1;grid-row:2;font-size:11px}.readiness_details summary{color:var(--blue);cursor:pointer;font-size:11px}.readiness_grid{display:flex;gap:12px;margin:10px 0}.readiness_card{display:flex;flex-direction:column;gap:4px;flex:1}.readiness_card span:last-child{display:none}.card_label{font-size:8px;letter-spacing:.7px;color:var(--muted)}.readiness_card strong{font-size:10px}.workbook_location{display:flex;align-items:center;gap:8px}.workbook_location .card_label{display:none}#workbook_path{font-size:10px;overflow-wrap:anywhere;margin:0;max-height:30px;overflow:auto}#view_excel{font-size:10px;min-height:26px;padding:5px 8px;white-space:nowrap}#run_review{grid-column:1;grid-row:3;min-height:0;overflow:auto;background:#f7f9fd;border:1px solid var(--line);border-radius:11px;padding:14px}#run_review .filter_fields{grid-template-columns:1fr;gap:10px}#run_review .filter_fields button{margin:0}#run_review #selected_file,#run_review .review_header{display:none}#run_review #preview_table{max-height:115px}#process_controls{grid-column:2;grid-row:2/4;min-height:0;overflow:auto}legend{font-size:14px;font-weight:600;margin-bottom:9px}#run_mode{width:100%;margin:6px 0 8px;font-size:12px}.process_list{display:grid;grid-template-columns:1fr 1fr;gap:5px 10px;margin:8px 0}.process_option{display:flex;flex-direction:row;align-items:center;gap:7px;min-height:30px;padding:7px;border:1px solid #e7ecf4;border-radius:7px;background:#fbfcfe;font-size:10px;line-height:1.3}.process_option:has(input:checked){border-color:#a7bfdf;background:#edf3fc;color:var(--blue)}.process_option small{font-size:9px;display:inline-block;width:19px;color:#8396b1}.process_option span{min-width:0}#selected_processes>.hint{font-size:10px;margin:4px 0}.input_note{font-size:10px;margin:6px 0}#provide_inputs{font-size:11px;min-height:30px}#process_error{font-size:10px;color:#af4937;margin:5px 0}#process_error:empty{display:none}.submission_guard{grid-column:1/-1;grid-row:4;border-top:1px solid var(--line);padding-top:10px}.submission_guard>p{font-size:10px;margin-bottom:6px}.approval,.remember,.activity label{flex-direction:row;align-items:center;gap:8px;font-size:11px}.run_actions{grid-column:1/-1;grid-row:5;display:flex;align-items:center;gap:10px}.run_reason{flex:1}.run_reason strong{font-size:12px}.run_reason p{font-size:10px;margin:3px 0 0}.minor_actions{display:none}#sign_in{margin:auto;width:min(100%,440px);padding:26px;background:white;border:1px solid var(--line);border-radius:15px}#sign_in>p{font-size:12px}#login_form{display:grid;gap:13px}#login_status{margin:12px 0 0}#execution_panel{flex:1;min-height:0;display:flex;flex-direction:column;background:white;border:1px solid var(--line);border-radius:15px;padding:20px}#execution_panel h1{font-size:23px}#execution_panel>p{font-size:11px;margin-bottom:8px}#execution_panel>button{align-self:flex-start;min-height:29px;font-size:11px;margin-bottom:6px}.output_tabs{display:flex;gap:10px;border-bottom:1px solid var(--line);margin-top:8px}.output_tabs button{border:0;border-radius:0;border-bottom:2px solid transparent;background:transparent;font-size:12px}.output_tabs button[aria-selected=true]{border-bottom-color:var(--blue);color:var(--blue)}.output_grid{flex:1;min-height:0;display:flex}.output_grid>section{flex:1;min-width:0;min-height:0;display:flex;flex-direction:column}.output_tools{display:flex;align-items:center;justify-content:flex-end;gap:10px;padding:8px 0}.copy_button{min-height:27px;padding:5px 8px}.output_grid .review_header{justify-content:flex-end}#activity_log{flex:1;min-height:0;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;background:#f7f9fd;border:1px solid var(--line);border-radius:9px;padding:14px;font:11px/1.8 Consolas,monospace;margin:0;color:#314868}footer{font-size:9px;color:#91a0b6;margin-top:9px;flex-shrink:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.sr_only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap}dialog{border:1px solid var(--line);border-radius:16px;padding:24px;max-width:min(760px,90vw);width:660px;max-height:85vh;color:#23334d;box-shadow:0 24px 80px #1c325538}dialog::backdrop{background:#14284666;backdrop-filter:blur(3px)}.dialog_heading{display:flex;align-items:center;justify-content:space-between}.dialog_heading button{border:0;font-size:22px;padding:0 8px}dialog p{font-size:12px}.dialog_table{max-height:45vh;overflow:auto}.dialog_table td input{width:100%;min-width:100px}.dialog_actions{display:flex;justify-content:flex-end;margin-top:15px}#runtime_error{color:#a24032;margin-top:10px;font-size:11px}
.page_heading{display:flex;align-items:center;justify-content:space-between;gap:10px}#run_panel>.page_heading>button{font-size:10px;min-height:28px}#back_to_excel{margin-left:auto}#sheet_view,.dialog_table,#run_review,#process_controls,#activity_log{scrollbar-width:thin;scrollbar-color:#c3d0e3 transparent}
@media(max-width:850px){header{left:94px;padding:0 16px}.sidebar{left:10px;top:10px;bottom:10px;width:68px}.workspace_label,header>.navigation>.badge{display:none}main{left:94px;right:16px;top:91px}.navigation{gap:8px}#profile_menu summary{min-width:0}.profile_copy strong{max-width:95px}.file_actions span{max-width:130px}#run_panel{padding:15px;gap:10px 14px;grid-template-columns:minmax(180px,.75fr) minmax(310px,1.25fr)}.process_option{font-size:9px;padding:5px;min-height:28px}.editor_toolbar{padding:9px}.editor_actions>span{display:none}.filter_fields{gap:8px}.product_name{font-size:16px}}
@media(max-height:720px){main{top:84px}.intro .eyebrow,.page_heading .eyebrow{display:none}.intro p:last-child{display:none}.intro{margin-bottom:9px}h1{font-size:22px}.editor_toolbar{padding:8px 12px}#run_panel{padding:14px;gap:8px 15px}#run_panel>.page_heading p:last-child{display:none}.process_option{min-height:25px;padding:5px}.process_list{gap:4px 7px}#selected_processes>.hint{display:none}.readiness_details[open] .readiness_grid{margin:5px 0}.submission_guard>p{display:none}footer{font-size:8px}}
#sign_in{position:fixed;inset:0;z-index:30;display:grid;align-items:center;width:100%;height:100%;min-height:0;margin:0;padding:clamp(34px,6vw,76px);border:0;border-radius:0;box-shadow:none;background:linear-gradient(115deg,#f4f8ff 0%,#fff 62%)}body[data-screen="profile"] header,body[data-screen="profile"] .sidebar{display:none}body[data-screen="profile"] main{inset:0;width:100%;height:100%;padding:0;border:0;border-radius:0;background:#fff}#verification_overlay[data-mode="vpn"] .loading_card{width:min(100% - 40px,520px)}#verification_overlay[data-mode="vpn"] .loading_spinner{display:none}#vpn_disconnected_icon{display:block;width:76px;height:76px;margin:0 auto 22px;padding:13px;border:2px solid #e8b4b2;border-radius:50%;background:#fff4f3;fill:none;stroke:#bd3f39;stroke-width:4;stroke-linecap:round;stroke-linejoin:round}#verification_overlay[data-mode="vpn"] .loading_spinner,#verification_overlay:not([data-mode="vpn"]) #vpn_disconnected_icon{display:none}#vpn_actions{display:flex;justify-content:center;gap:12px;margin:24px 0 0}#vpn_actions button{min-width:115px;height:42px}
#sign_in .credential_layout{display:grid;grid-template-columns:minmax(0,.95fr) minmax(0,1.05fr);align-items:center;gap:clamp(36px,7vw,100px);width:min(100%,1080px);margin:0 auto}
#sign_in .credential_intro .eyebrow,#sign_in .credential_intro h1{display:block}
#sign_in .credential_intro .eyebrow,#sign_in .credential_form_panel>.eyebrow{font-size:10px;color:#52729e}
#sign_in .credential_intro h1{font-size:clamp(30px,4vw,46px);line-height:1.12;letter-spacing:-1.1px;margin:0 0 16px}
#sign_in .credential_intro>p:last-child{max-width:430px;font-size:15px;line-height:1.75;color:#64748b}
#sign_in .credential_form_panel{border-left:1px solid #dfe7f3;padding-left:clamp(28px,5vw,68px)}
#sign_in .credential_form_panel>.eyebrow{display:block;margin-bottom:24px}
#login_form{display:grid;gap:19px;width:min(100%,540px)}
#sign_in label{font-size:13px;gap:8px}
#sign_in input:not([type=checkbox]){height:48px;font-size:14px;border-radius:9px}
#sign_in .remember{display:flex;flex-direction:row;align-items:center;gap:10px;font-size:12px;line-height:1.5;color:#596b84}
#sign_in #sign_in_button{height:48px;margin-top:3px;font-size:14px;font-weight:600}
#sign_in #verification_status{min-height:18px;margin:0 0 20px;font-size:12px;color:#627590}
#sign_in #login_status{min-height:18px;margin:14px 0 0;font-size:12px}
#sign_in #back_button{position:absolute;top:clamp(18px,3vw,34px);left:clamp(20px,4vw,48px);display:inline-flex;align-items:center;gap:8px;width:auto;min-width:94px;height:38px;padding:6px 12px;border:1px solid #dce5f1!important;border-radius:9px;background:#ffffffb8!important;color:#405575;font-size:12px;line-height:1}
#sign_in #back_button:hover{background:#edf3fc!important}
@media(max-width:900px){#sign_in{padding:72px 28px 28px}#sign_in .credential_layout{grid-template-columns:1fr;gap:24px;align-content:center;max-width:560px}#sign_in .credential_intro h1{font-size:32px;margin-bottom:9px}#sign_in .credential_intro>p:last-child{font-size:13px;margin:0}#sign_in .credential_form_panel{border-left:0;border-top:1px solid #dfe7f3;padding:22px 0 0}#sign_in .credential_form_panel>.eyebrow{margin-bottom:16px}#login_form{gap:14px}}
@media(max-height:720px){#sign_in{padding-top:62px;padding-bottom:20px}#sign_in .credential_layout{gap:20px}#sign_in .credential_intro h1{font-size:30px;margin-bottom:8px}#sign_in .credential_intro>p:last-child{font-size:12px}#sign_in .credential_form_panel{padding-top:18px}#sign_in .credential_form_panel>.eyebrow{margin-bottom:12px}#login_form{gap:12px}#sign_in input:not([type=checkbox]),#sign_in #sign_in_button{height:42px}}
.navigation{gap:10px}
.profile_name{max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;font-weight:600;color:#405575}
#profile_menu summary{width:36px;min-width:36px;height:36px;justify-content:center;gap:0;padding:0;background:transparent;border-radius:9px}
#profile_menu summary:hover,#profile_menu[open] summary{background:#edf3fc;color:var(--blue)}
#profile_menu summary::-webkit-details-marker{display:none}
.settings_gear{font-size:20px;line-height:1;color:#405575}
#profile_menu[open] .settings_gear{color:var(--blue)}
#profile_menu .profile_actions{top:calc(100% + 8px)}
.environment_badge{min-height:34px;padding:6px 22px 6px 10px;border:1px solid var(--blue);border-radius:8px;background:white;color:var(--blue);font-size:11px;font-weight:600;white-space:nowrap;cursor:pointer}
.environment_badge:disabled{opacity:.65;cursor:not-allowed}
.environment_picker{position:relative}.environment_picker[hidden],.environment_menu[hidden]{display:none!important}.environment_trigger{display:flex;align-items:center;justify-content:space-between;gap:12px;min-width:86px;min-height:39px;padding:8px 10px 8px 13px;border:1px solid var(--blue);border-radius:11px;background:#fff;color:var(--blue);font-size:12px;font-weight:700;box-shadow:0 2px 8px #1428460d}.environment_trigger:hover,.environment_trigger[aria-expanded=true]{background:#f6f9fe;border-color:var(--blue);color:var(--blue)}.environment_trigger:disabled{opacity:.6}.environment_chevron{width:14px;height:14px;flex:none;transition:transform .18s}.environment_trigger[aria-expanded=true] .environment_chevron{transform:rotate(180deg)}.environment_menu{position:absolute;top:calc(100% + 8px);right:0;z-index:80;width:220px;padding:6px;border:1px solid #dfe6f0;border-radius:13px;background:#fff;box-shadow:0 16px 36px #14284629}.environment_option{display:flex;align-items:center;gap:10px;width:100%;padding:9px 10px;border:0;border-radius:9px;background:#fff;color:#23334d;text-align:left}.environment_option:hover,.environment_option:focus-visible{background:#eef4fb;color:#183b6b}.environment_option:disabled{opacity:.5;background:#fff;cursor:not-allowed}.environment_option_text{display:flex;flex-direction:column;gap:2px}.environment_option_text strong{font-size:12px}.environment_option_text small{font-size:10px;color:#657792}.environment_active_mark{width:17px;height:17px;display:grid;place-items:center;flex:none;border-radius:50%;background:transparent;color:transparent;font-size:11px}.environment_option[aria-checked=true] .environment_active_mark{background:#e0f5e8;color:#16834c}.environment_option[aria-checked=true] .environment_option_text strong{color:#16834c}
.settings_panel{width:min(100%,760px);max-height:calc(100% - 24px);overflow:auto}
.environment_url_fields{display:grid;gap:12px}
.environment_url_row{display:grid;grid-template-columns:minmax(0,1fr) 112px;align-items:end;gap:12px}
.environment_url_fields label{font-size:12px;font-weight:600}
.environment_url_fields small{font-size:10px;font-weight:400}
.active_environment_toggle{display:flex;flex-direction:row;align-items:center;gap:7px;min-height:34px;cursor:pointer;font-size:11px;font-weight:600;color:var(--muted)}
.active_environment_toggle input{appearance:none;position:relative;width:38px;height:22px;min-height:22px;margin:0;border:0;border-radius:12px;background:#cbd2de;cursor:pointer;transition:background .15s}
.active_environment_toggle input::before{content:"";position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:white;transition:transform .15s}
.active_environment_toggle input:checked{background:var(--blue)}
.active_environment_toggle input:checked::before{transform:translateX(16px)}
.active_environment_toggle input:focus-visible{outline:3px solid #82a8e1;outline-offset:2px}
#sheet_table th[data-select-all],#sheet_table th[data-select-row],#sheet_table th[data-select-column]{cursor:pointer;user-select:none}
#sheet_table td.editor_selected{background:#e8f0fd}
#sheet_table td.editor_selected input{background:#e8f0fd}
#sheet_table th.editor_selected{background:var(--blue);color:white}
@media(max-width:650px){.environment_url_row{grid-template-columns:1fr}.active_environment_toggle{justify-self:end}}
`;

/* Run-control styling is kept with the workbook UI bundle so the packaged desktop app has no external UI dependency. */
export const workbook_js = String.raw`
'use strict';
${notification_runtime}
const by_id = id => document.getElementById(id);
const back_button = document.createElement('button');
back_button.id = 'back_button'; back_button.className = 'icon_button'; back_button.innerHTML = '<span aria-hidden="true">&#x2039;</span><span>Back</span>'; back_button.setAttribute('aria-label', 'Back to workspace'); back_button.title = 'Back to workspace';
by_id('sign_in').prepend(back_button);
let settings_panel = null;
let settings_return_screen = '';
const change_url_button = document.createElement('button'); change_url_button.id = 'change_url'; change_url_button.type = 'button'; change_url_button.textContent = 'JDE environments';
by_id('logout').parentElement.prepend(change_url_button);
const active_environment_select = document.createElement('select');
active_environment_select.id = 'jde_environment'; active_environment_select.className = 'sr_only'; active_environment_select.tabIndex = -1;
active_environment_select.setAttribute('aria-label', 'Active JDE environment'); active_environment_select.hidden = true;
const environment_picker = document.createElement('div'); environment_picker.className = 'environment_picker'; environment_picker.hidden = true;
const environment_trigger = document.createElement('button'); environment_trigger.id = 'jde_environment_button'; environment_trigger.type = 'button'; environment_trigger.className = 'environment_trigger';
environment_trigger.setAttribute('aria-haspopup', 'menu'); environment_trigger.setAttribute('aria-expanded', 'false'); environment_trigger.setAttribute('aria-controls', 'jde_environment_menu');
const environment_trigger_label = document.createElement('span'); environment_trigger_label.textContent = 'PY';
environment_trigger.innerHTML = '<svg class="environment_chevron" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m3.5 6 4.5 4 4.5-4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
environment_trigger.prepend(environment_trigger_label);
const environment_menu = document.createElement('div'); environment_menu.id = 'jde_environment_menu'; environment_menu.className = 'environment_menu'; environment_menu.setAttribute('role', 'menu'); environment_menu.hidden = true;
for(const [environment, name] of [['DV','Development'],['PY','Testing'],['PD','Production']]) {
  const option = document.createElement('option'); option.value = environment; option.textContent = environment; option.title = name;
  active_environment_select.append(option);
  const menu_option = document.createElement('button'); menu_option.type = 'button'; menu_option.className = 'environment_option'; menu_option.dataset.environment = environment;
  menu_option.setAttribute('role', 'menuitemradio'); menu_option.setAttribute('aria-checked', 'false');
  menu_option.innerHTML = '<span class="environment_active_mark" aria-hidden="true">&#10003;</span><span class="environment_option_text"><strong>' + environment + '</strong><small>' + name + '</small></span>';
  environment_menu.append(menu_option);
}
environment_picker.append(active_environment_select, environment_trigger, environment_menu);
document.querySelector('.navigation').prepend(environment_picker);
by_id('sign_in_button').textContent = 'Sign in';
const selection_status = document.createElement('span');
selection_status.id = 'selection_status'; selection_status.className = 'sr_only'; selection_status.setAttribute('role', 'status');
by_id('sheet_tabs').after(selection_status);
by_id('editor_status').classList.add('sr_only');
document.querySelector('#run_panel .page_heading').append(by_id('back_to_excel'), by_id('view_run'));
const excel_type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const runtime_field_requirements = ${JSON.stringify(runtime_field_requirements)};
const run_process_names = ${JSON.stringify(["Sessions", "Sales order entry", "Release holds", "Print acknowledgment", "Build load", "Approve load", "Trailer and seal", "Pick confirm", "Confirm load", "Freight update", "Allocate freight to revenue business unit", "Update preference on billable freight", "Invoice edit", "Print invoice domestic", "Sales update"])};
const run_controls = document.createElement('div'); run_controls.className = 'run_controls';
const stop_run = document.createElement('button'); stop_run.id = 'stop_run'; stop_run.className = 'run_control stop_control'; stop_run.textContent = 'Stop'; stop_run.hidden = true;
const abort_run = document.createElement('button'); abort_run.id = 'abort_run'; abort_run.className = 'run_control abort_control'; abort_run.textContent = 'Abort'; abort_run.hidden = true;
run_controls.append(stop_run, abort_run); by_id('return_to_run').before(run_controls);
const stop_notice = document.createElement('p'); stop_notice.id = 'stop_notice'; stop_notice.hidden = true; stop_notice.setAttribute('role', 'status'); by_id('run_status').after(stop_notice);
const refresh_workbook = document.createElement('button'); refresh_workbook.id = 'refresh_workbook'; refresh_workbook.className = 'secondary'; refresh_workbook.type = 'button'; refresh_workbook.textContent = '↻ Refresh'; refresh_workbook.title = 'Reload changes saved in Excel'; by_id('open_excel').after(refresh_workbook);
const diagnostics_button = document.createElement('button'); diagnostics_button.id = 'open_diagnostics'; diagnostics_button.className = 'secondary'; diagnostics_button.type = 'button'; diagnostics_button.textContent = 'Open diagnostic files'; diagnostics_button.hidden = true; by_id('result_detail').before(diagnostics_button);
const share_diagnostics_button = document.createElement('button'); share_diagnostics_button.id = 'download_diagnostics'; share_diagnostics_button.className = 'secondary'; share_diagnostics_button.type = 'button'; share_diagnostics_button.textContent = 'Download developer diagnostics (.zip)'; share_diagnostics_button.hidden = true; diagnostics_button.after(share_diagnostics_button);
const retry_run_button = document.createElement('button'); retry_run_button.id = 'run_again'; retry_run_button.className = 'primary'; retry_run_button.type = 'button'; retry_run_button.textContent = 'Run again with saved inputs'; retry_run_button.hidden = true; share_diagnostics_button.after(retry_run_button);
const diagnostics_note = document.createElement('p'); diagnostics_note.id = 'diagnostics_note'; diagnostics_note.hidden = true; diagnostics_note.textContent = 'The ZIP contains a Playwright trace that may show JDE screens and entered business data. Review it before sharing.'; retry_run_button.after(diagnostics_note);
const brand_logo = document.querySelector('.brand svg');
if (brand_logo) {
  const logo_rects = brand_logo.querySelectorAll('rect');
  logo_rects[0]?.setAttribute('style', 'fill:transparent !important');
  logo_rects.forEach((rect, index) => { if(index > 0) rect.setAttribute('style', 'fill:#ffffff !important'); });
}

const stop_dialog = document.createElement('div'); stop_dialog.id = 'stop_picker'; stop_dialog.className = 'stop_picker'; stop_dialog.hidden = true;
stop_run.setAttribute('aria-controls', 'stop_picker'); stop_run.setAttribute('aria-expanded', 'false');
function close_stop_picker() { stop_dialog.hidden = true; stop_run.setAttribute('aria-expanded', 'false'); }
stop_dialog.innerHTML = '<form id="stop_form"><label for="stop_step">Stop after process</label><select id="stop_step" required></select><div class="dialog_actions"><button id="cancel_stop" type="button">Cancel</button><button id="set_stop_point" class="primary" type="submit">Set stop point</button></div></form>';
const abort_dialog = document.createElement('dialog'); abort_dialog.id = 'abort_dialog'; abort_dialog.className = 'run_dialog'; abort_dialog.setAttribute('aria-labelledby', 'abort_title');
abort_dialog.innerHTML = '<form id="abort_form"><h2 id="abort_title">Abort this run?</h2><p>The current JDE action may have an unknown outcome. Review JDE before starting another run.</p><div class="dialog_actions"><button id="cancel_abort" type="button">Keep running</button><button class="danger" type="submit">Abort run</button></div></form>';
run_controls.after(stop_dialog); document.body.append(abort_dialog);
let selected_workbook = null;
let busy = false;
let local_mode = false;
let active_jde_environment = 'DV';
let configured_jde_urls = {DV:'',PY:'',PD:''};
let environment_switch_pending = false;
let settings_open_pending = false;
let logout_confirmation_pending = false;
let signed_in = false;
let background_checking = false;
let session_watch_timer = null;
let verification_error = "";
let checks_started = false;
let startup_verification_pending = false;
let startup_blocked = false;
let running = false;
let preview_valid = false;
let preview_count = 0;
let preview_cases = [];
let runtime_values = new Map();
let workbook_sheets = [];
let active_sheet = '';
let editor_workbook_id = '';
let sheet_page = 0;
const editor_edits = new Map();
let editor_selection = null;
let selection_anchor = null;
let selection_dragging = false;
const page_rows = 20;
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
const screen_history = [];
function screen(name, allow_signed_out = false) {
  if(local_mode && !signed_in && !running && !pending_request && name !== 'profile' && !allow_signed_out) name = 'profile';
  const current_screen = document.body.dataset.screen;
  if (current_screen && current_screen !== name && screen_history[screen_history.length - 1] !== current_screen) screen_history.push(current_screen);
  document.body.dataset.screen = name;
  by_id('sign_in').hidden = name !== 'profile';
  by_id('workbook_setup').hidden = name === 'profile';
  by_id('excel_setup').hidden = name !== 'excel';
  by_id('run_panel').hidden = name !== 'run';
  by_id('execution_panel').hidden = name !== 'execution';
  by_id('profile_menu').open = false;
  const titles = {profile:'JDE sign-in',excel:'Excel setup',run:'Run preparation',execution:'Run activity'};
  by_id('screen_title').textContent = titles[name] || 'Workspace';
  for (const [id, target] of Object.entries({nav_run:'run',nav_excel:'excel'})) {
    if(target === name) by_id(id).setAttribute('aria-current','page'); else by_id(id).removeAttribute('aria-current');
  }
  by_id('sign_in_notice').hidden = signed_in;
  window.scrollTo(0, 0);
  back_button.hidden = name !== 'profile';
  back_button.disabled = (!settings_panel && !screen_history.length) || busy || running || pending_request;
}
function restore_sign_in_view(return_to_origin = false) {
  if (!settings_panel) return;
  settings_panel.remove(); settings_panel = null;
  for (const child of by_id('sign_in').children) if (child !== back_button) child.hidden = false;
  const destination = return_to_origin ? settings_return_screen : '';
  settings_return_screen = '';
  if (destination) {
    screen_history.length = 0;
    screen(destination, true);
    screen_history.length = 0;
    show_error(!signed_in ? verification_error : '');
  } else screen('profile');
}
back_button.addEventListener('click', () => {
  if (busy || running || pending_request) return;
  if (settings_panel) { restore_sign_in_view(true); return; }
  if (screen_history.length) screen(screen_history.pop());
});
window.addEventListener('keydown', event => { if (event.altKey && event.key === 'ArrowLeft' && screen_history.length) { event.preventDefault(); back_button.click(); } });
async function save_workspace() {
  const data = await (await request('/local/workspace', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({workbook_id:selected_workbook.id,selection:by_id('selection').value,date:by_id('date_filter').value,date_column:'RequestedDate'}) })).json();
  source_path = data.file_path; configured = true;
  by_id('workbook_path').textContent = source_path;
  by_id('workbook_path').title = source_path;
}
let available_release = null;
async function check_updates(silent = false) {
  if(!window.otc_desktop || busy || running || pending_request) return;
  set_busy(true, 'Checking for updates. Please wait.');
  try {
    const result = await native_request('check_update');
    available_release = result.available ? result : null;
    by_id('build_identity').textContent = 'v' + result.current;
    by_id('update_bubble').hidden = !result.available;
    by_id('check_update').title = result.available ? 'Update ' + result.version + ' available' : 'Check updates';
    if(result.available) {
      notifications.show({type:'info',icon:'↻',title:'Update available',message:'Version ' + result.version + ' is ready. ' + (result.notes || ''),duration:0,
        buttons:[{label:'Update now',action:() => confirm_release()}]});
    } else if(!silent) notifications.show({type:'success',icon:'✓',title:'You are up to date',message:'Version ' + result.current + ' is the latest available release.'});
  } catch(error) { notifications.show({type:'error',title:'Update check failed',message:error.message}); }
  finally { set_busy(false); }
}
async function confirm_release() {
  if(!available_release) return;
  const approved = await notifications.confirm({title:'Install update?',icon:'↻',message:'Install version ' + available_release.version + '? ' + (available_release.notes || '') + ' The app will close for setup and reopen afterward. Connect your VPN to verify JDE sign-in after the update.',confirm_label:'Install update'});
  if(!approved || busy || running || pending_request) return;
  set_busy(true);
  notifications.show({type:'info',icon:'↻',title:'Installing update',message:'Downloading and verifying the update. Setup will open after the app closes. Connect your VPN for JDE sign-in when the app reopens.',duration:0});
  try { await native_request('install_update'); }
  catch(error) { set_busy(false); notifications.show({type:'error',title:'Update could not be installed',message:error.message}); }
}
by_id('check_update').addEventListener('click', async () => { if(!window.otc_desktop) return; if(!available_release) { await check_updates(); return; } await confirm_release(); });
function native_request(action, extra = {}) {
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID();
    const listener = event => { if(event.data.id !== id) return; window.chrome.webview.removeEventListener('message', listener); event.data.error ? reject(new Error(event.data.error)) : resolve(event.data.data); };
    window.chrome.webview.addEventListener('message', listener);
    window.chrome.webview.postMessage({id,action,...extra});
  });
}
// Copy only after an explicit click. Native clipboard access stays on the trusted local page.
for (const [button_id, output_id, status_id] of [['copy_log','activity_log','copy_log_status'],['copy_results','run_details','copy_results_status']]) {
  by_id(button_id).addEventListener('click', async () => {
    try {
      const text = output_id === 'run_details' ? [by_id('result_cards').innerText, by_id('result_detail').textContent].filter(Boolean).join('\n\n') : by_id(output_id).textContent;
      if(window.otc_desktop) await native_request('copy_text', {text});
      else await navigator.clipboard.writeText(text);
      by_id(status_id).textContent = 'Copied';
    } catch { by_id(status_id).textContent = 'Copy unavailable. Select the text to copy.'; }
  });
}
by_id('view_excel').addEventListener('click', async () => {
  if(busy || running || pending_request) return;
  try { screen('excel'); if(!workbook_sheets.length) await load_editor(); }
  catch(error) { by_id('run_status').textContent = error.message; }
});
by_id('open_excel').addEventListener('click', async () => {
  if(!window.otc_desktop || !selected_workbook || busy || running || background_checking || pending_request || editor_edits.size) return;
  set_busy(true, 'Opening workbook in Excel.'); show_error('');
  try {
    await save_workspace();
    await native_request('open_excel');
    clear_preview();
    by_id('file_status').textContent = 'Workbook opened. Save your changes in Excel, then preview the selection again.';
  } catch(error) { show_error(error.message); }
  finally { set_busy(false); }
});
refresh_workbook.addEventListener('click', async () => {
  if(busy || running || pending_request || !selected_workbook || editor_edits.size) return;
  set_busy(true, 'Refreshing changes saved in Excel.');
  try { const data = await (await request('/local/refresh_workbook', {method:'POST'})).json(); selected_workbook = data.workbook; source_path = data.file_path; await load_editor(); await preview(); by_id('file_status').textContent = source_path; }
  catch(error) { show_error(error.message); }
  finally { set_busy(false); }
});
by_id('nav_excel').addEventListener('click', () => { if(!busy && !running && !pending_request) screen('excel'); });
by_id('nav_run').addEventListener('click', () => {
  if(busy || running || pending_request) return;
  screen(configured ? 'run' : 'excel');
});
document.querySelector('.brand').addEventListener('click', event => {
  event.preventDefault(); if(!busy && !running && !pending_request) screen('excel');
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
  return {steps: steps.sort((a,b) => a-b), runtime_inputs: preview_cases.map(entry => ({
    test_no: entry.test_no, order_number:'', load_number:'', hold_code:'', ...(runtime_values.get(entry.test_no) || {})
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
    for(const field of required_inputs()) if(!row[field]) return 'Test '+row.test_no+': provide ' + runtime_field_requirements.find(rule => rule.field === field).label + ' using Provide process inputs.';
  }
  return '';
}
function required_inputs() {
  const steps = run_options().steps || [];
  return runtime_field_requirements.filter(rule => rule.steps.some(step => steps.includes(step)) && (rule.unless === undefined || !steps.includes(rule.unless))).map(rule => rule.field);
}
function render_runtime_rows(cases) {
  preview_cases = cases;
  runtime_values = new Map(cases.filter(entry => runtime_values.has(entry.test_no)).map(entry => [entry.test_no, runtime_values.get(entry.test_no)]));
}
function open_inputs() {
  if(busy || running || pending_request || !preview_valid) return;
  const fields = required_inputs();
  if(!fields.length) return;
  by_id('runtime_head').replaceChildren();
  const headings = document.createElement('tr');
  for(const label of ['Test',...fields.map(field => runtime_field_requirements.find(rule => rule.field === field).label)]) {
    const heading = document.createElement('th'); heading.textContent = label; headings.appendChild(heading);
  }
  by_id('runtime_head').appendChild(headings);
  by_id('runtime_rows').replaceChildren();
  for(const entry of preview_cases) {
    const row = document.createElement('tr'); row.dataset.test_no = entry.test_no;
    const heading = document.createElement('th'); heading.scope = 'row'; heading.textContent = entry.test_no; row.appendChild(heading);
    for(const field of fields) {
      const cell = document.createElement('td'); const input = document.createElement('input');
      input.dataset.field = field; input.maxLength = 128;
      input.setAttribute('aria-label', 'Test '+entry.test_no+' '+field.replaceAll('_',' '));
      if(['order_number','load_number'].includes(field)) input.inputMode = 'numeric';
      input.value = runtime_values.get(entry.test_no)?.[field] || '';
      input.required = true;
      if(['order_number','load_number'].includes(field)) input.pattern = '[0-9]+';
      if(field === 'hold_code') input.pattern = '[a-zA-Z0-9]+';
      cell.appendChild(input); row.appendChild(cell);
    }
    by_id('runtime_rows').appendChild(row);
  }
  by_id('runtime_error').textContent = '';
  by_id('runtime_dialog').showModal();
}
by_id('provide_inputs').addEventListener('click', open_inputs);
by_id('cancel_inputs').addEventListener('click', () => by_id('runtime_dialog').close());
by_id('runtime_form').addEventListener('submit', event => {
  event.preventDefault();
  if(busy || running || pending_request) return;
  for(const row of by_id('runtime_rows').rows) {
    const values = runtime_values.get(row.dataset.test_no) || {};
    for(const input of row.querySelectorAll('input')) values[input.dataset.field] = input.value.trim();
    runtime_values.set(row.dataset.test_no, values);
  }
  by_id('confirm_live').checked = false;
  update_run(); by_id('runtime_dialog').close();
});
by_id('process_controls').addEventListener('input', () => {
  if(document.querySelector('[name=process_step][value="14"]').checked) document.querySelector('[name=process_step][value="13"]').checked = true;
  by_id('selected_processes').hidden = by_id('run_mode').value !== 'selected';
  by_id('confirm_live').checked = false;
  update_run();
});
by_id('process_controls').addEventListener('change', event => {
  if(event.target.matches('[name=process_step]:checked') && process_problem() && required_inputs().length) open_inputs();
});
function update_run() {
  const editor_locked = busy || running || background_checking || !!pending_request;
  for(const input of by_id('sheet_table').querySelectorAll('input')) input.disabled = editor_locked;
  by_id('save_edits').disabled = editor_locked || !editor_edits.size;
  by_id('discard_edits').disabled = editor_locked || !editor_edits.size;
  by_id('provide_inputs').hidden = !required_inputs().length;
  by_id('provide_inputs').disabled = editor_locked || !preview_valid;
  by_id('process_controls').disabled = busy || running || background_checking || !!pending_request;
  const selection_problem = process_problem();
  by_id('process_error').textContent = selection_problem;

  by_id('choose_workbook').disabled = busy || running || background_checking || !!pending_request || !!editor_edits.size;
  by_id('choose_workbook').title = editor_edits.size ? 'Save or discard your workbook changes first.' : 'Open an Excel workbook';
  by_id('open_excel').hidden = !window.otc_desktop;
  by_id('open_excel').disabled = busy || running || background_checking || !!pending_request || !selected_workbook || !!editor_edits.size;
  by_id('open_excel').title = editor_edits.size ? 'Save or discard your workbook changes first.' : 'Open the current workbook in your installed spreadsheet application';
  refresh_workbook.hidden = !window.otc_desktop || !selected_workbook;
  refresh_workbook.disabled = busy || running || background_checking || !!pending_request || !!editor_edits.size;
  by_id('filters').disabled = busy || running || background_checking || !!pending_request || !selected_workbook || !!editor_edits.size;
  by_id('sign_in_button').disabled = busy || running || background_checking;
  by_id('review_to_run').disabled = busy || running || background_checking || !selected_workbook;
  by_id('logout').disabled = logout_confirmation_pending || busy || running || background_checking || !!pending_request;
  active_environment_select.disabled = environment_switch_pending || busy || running || background_checking || !!pending_request;
  environment_trigger.disabled = active_environment_select.disabled;
  if(environment_trigger.disabled) close_environment_menu();
  for(const id of ['nav_excel','nav_run','view_excel','check_update']) by_id(id).disabled = busy || running || !!pending_request;
  for(const id of ['view_excel']) by_id(id).disabled ||= background_checking;
  by_id('back_to_excel').disabled = running || !!pending_request;
  by_id('return_to_run').disabled = busy || running || !!pending_request;
  by_id('view_run').disabled = busy || running || !!pending_request;
  update_editor_selection();
  const reason = pending_request ? 'Submission status is unknown. Open Run activity and check its status before continuing.' :
    running ? 'A workflow is running. Wait for it to finish.' : busy ? (busy_reason || 'An operation is in progress. Please wait.') :
    background_checking ? 'Checking saved sign-in in the background. Keep VPN connected.' :
    !signed_in ? (verification_error || 'Save your JDE sign-in from the profile menu with VPN connected before running.') :
    !selected_workbook ? 'Choose an Excel workbook in Excel setup.' :
    editor_edits.size ? 'Save or discard your workbook changes before running.' :
    !preview_valid ? 'Preview the selected tests again to validate the current Excel file.' :
    selection_problem ? selection_problem :
    !by_id('confirm_live').checked ? 'Review the preview and check the approval box before running.' : '';
  by_id('run_workflow').disabled = !!reason;
  by_id('run_workflow').title = reason || 'Start the approved workflow in JDE';
  by_id('run_workflow').setAttribute('aria-busy', String(busy || running || background_checking));
  by_id('run_block_reason').textContent = reason || 'Sign-in verified, workbook previewed and approval received.';
  by_id('run_readiness_title').textContent = reason ? 'Before you run' : 'Ready to run';
  by_id('session_readiness').textContent = background_checking ? 'Checking in background' : signed_in ? 'Sign-in verified' : 'Verification required';
  by_id('sign_in_notice').textContent = verification_error || 'Verify your credentials with VPN connected.';
  by_id('sign_in_notice').hidden = signed_in;
  by_id('workbook_readiness').textContent = selected_workbook ? selected_workbook.file_name : 'No workbook selected';
  by_id('selection_count').textContent = preview_valid ? preview_count + ' cases ready' : 'Preview required';
}
function invalidate_run() { preview_valid = false; by_id('confirm_live').checked = false; update_run(); }

function set_profile(user_id) {
  by_id('profile_menu').hidden = !user_id;
  by_id('profile_name').hidden = !user_id;
  by_id('profile_name').textContent = user_id || '';
}
function update_environment_ui(session) {
  if(session.jde_environment) active_jde_environment = session.jde_environment;
  if(session.jde_urls) configured_jde_urls = session.jde_urls;
  const colors = {DV:'#b83d36',PY:'#274b80',PD:'#21804b'};
  environment_picker.hidden = !local_mode;
  active_environment_select.hidden = !local_mode;
  active_environment_select.value = active_jde_environment;
  active_environment_select.title = active_jde_environment + ' — ' + (configured_jde_urls[active_jde_environment] || 'URL not configured');
  for(const option of active_environment_select.options) option.disabled = !configured_jde_urls[option.value];
  environment_trigger_label.textContent = active_jde_environment;
  environment_trigger.setAttribute('aria-label', 'Active JDE environment: ' + active_jde_environment + '. Choose environment');
  for(const option of environment_menu.querySelectorAll('.environment_option')) {
    option.disabled = !configured_jde_urls[option.dataset.environment];
    option.setAttribute('aria-checked', String(option.dataset.environment === active_jde_environment));
    option.title = option.disabled ? 'JDE URL not configured' : '';
  }
  if(!local_mode) close_environment_menu();
  for(const environment of ['DV','PY','PD']) {
    const active_toggle = by_id('active_' + environment);
    if(active_toggle) {
      active_toggle.checked = environment === active_jde_environment;
      const url_input = by_id('jde_url_' + environment);
      active_toggle.disabled = !url_input?.value.trim() || busy || running || background_checking || !!pending_request;
    }
  }
  document.body.dataset.environment = active_jde_environment;
  document.body.style.setProperty('--blue', colors[active_jde_environment] || colors.PY);
}
// Shared: Yes — close the environment menu after a choice or when focus leaves it.
function close_environment_menu() {
  environment_menu.hidden = true;
  environment_trigger.setAttribute('aria-expanded', 'false');
}
function open_environment_menu() {
  if(environment_trigger.disabled) return;
  environment_menu.hidden = false;
  environment_trigger.setAttribute('aria-expanded', 'true');
  const active_option = environment_menu.querySelector('.environment_option[aria-checked="true"]');
  (active_option && !active_option.disabled ? active_option : environment_menu.querySelector('.environment_option:not(:disabled)'))?.focus();
}
environment_trigger.addEventListener('click', () => environment_menu.hidden ? open_environment_menu() : close_environment_menu());
environment_trigger.addEventListener('keydown', event => {
  if(['ArrowDown','ArrowUp','Enter',' '].includes(event.key) && environment_menu.hidden) { event.preventDefault(); open_environment_menu(); }
});
environment_menu.addEventListener('click', event => {
  const option = event.target.closest('.environment_option');
  if(!option || option.disabled) return;
  close_environment_menu(); environment_trigger.focus();
  if(option.dataset.environment !== active_jde_environment) {
    active_environment_select.value = option.dataset.environment;
    active_environment_select.dispatchEvent(new Event('change', {bubbles:true}));
  }
});
environment_menu.addEventListener('keydown', event => {
  if(event.key === 'Escape') { event.preventDefault(); close_environment_menu(); environment_trigger.focus(); return; }
  const options = [...environment_menu.querySelectorAll('.environment_option:not(:disabled)')];
  const current = options.indexOf(document.activeElement);
  const next = event.key === 'ArrowDown' ? (current + 1) % options.length : event.key === 'ArrowUp' ? (current - 1 + options.length) % options.length : event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 : -1;
  if(next >= 0) { event.preventDefault(); options[next]?.focus(); }
});
document.addEventListener('pointerdown', event => { if(!environment_picker.contains(event.target)) close_environment_menu(); });
document.addEventListener('focusin', event => { if(!environment_picker.contains(event.target)) close_environment_menu(); });
active_environment_select.addEventListener('change', async () => {
  const environment = active_environment_select.value;
  if(environment === active_jde_environment || environment_switch_pending) return;
  session_revision++;
  environment_switch_pending = true;
  active_environment_select.disabled = true;
  const switching_notice = notifications.show({type:'info',title:'Switching to ' + environment,
    message:'Saving the environment selection and checking its JDE sign-in. Please wait.',duration:0});
  try {
    const session = await (await request('/local/jde_environment', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({environment})})).json();
    apply_session(session);
    notifications.show({type:'success',title:environment + ' selected',message:session.verification?.checking ? 'Verifying your saved JDE sign-in for ' + environment + '.' : 'Future JDE runs will use ' + environment + '.'});
  } catch(error) {
    // A timed-out response can follow a successful local save. Read the server
    // state before telling the user the environment remained unchanged.
    let saved = false;
    try {
      const current = await (await request('/local/session')).json();
      if(current.jde_environment === environment) {
        apply_session(current); saved = true;
        notifications.show({type:'success',title:environment + ' selected',message:'The selection was saved. Sign-in verification may still be running.'});
      }
    } catch { /* The original switch error is shown when status cannot be read. */ }
    if(!saved) { active_environment_select.value = active_jde_environment; show_error(error.message); }
  }
  finally { switching_notice.dismiss(); environment_switch_pending = false; update_run(); }
});
function schedule_session_watch(delay) {
  clearTimeout(session_watch_timer);
  session_watch_timer = setTimeout(() => { void watch_session(); }, delay);
}
function cell_address(row, column) {
  let letters = '';
  for(let value = column + 1; value > 0; value = Math.floor((value - 1) / 26)) letters = String.fromCharCode(65 + (value - 1) % 26) + letters;
  return letters + (row + 1);
}
function editor_is_active() {
  return !!selected_workbook && !by_id('excel_setup').hidden && !by_id('sheet_view').hidden;
}
function editor_owns_clipboard_event(event) {
  const table = by_id('sheet_table');
  return table.contains(event.target) || table.contains(document.activeElement);
}
function set_editor_selection(selection) {
  editor_selection = selection;
  update_editor_selection();
}
function update_editor_selection() {
  const table = by_id('sheet_table');
  for(const input of table.querySelectorAll('input[data-row][data-column]')) {
    const row = Number(input.dataset.row), column = Number(input.dataset.column);
    const selected = editor_selection && row >= editor_selection.row_start && row <= editor_selection.row_end &&
      column >= editor_selection.column_start && column <= editor_selection.column_end;
    input.parentElement.classList.toggle('editor_selected', !!selected);
  }
  for(const header of table.querySelectorAll('[data-select-row],[data-select-column],[data-select-all]')) {
    let selected = false;
    if(editor_selection && header.hasAttribute('data-select-row')) {
      const row = Number(header.dataset.selectRow);
      selected = row >= editor_selection.row_start && row <= editor_selection.row_end &&
        editor_selection.column_start === 0 && editor_selection.column_end === editor_selection.column_count - 1;
    } else if(editor_selection && header.hasAttribute('data-select-column')) {
      const column = Number(header.dataset.selectColumn);
      selected = column >= editor_selection.column_start && column <= editor_selection.column_end &&
        editor_selection.row_start === 1 && editor_selection.row_end === editor_selection.row_count - 1;
    } else if(editor_selection && header.hasAttribute('data-select-all')) {
      selected = editor_selection.row_start === 1 && editor_selection.row_end === editor_selection.row_count - 1 &&
        editor_selection.column_start === 0 && editor_selection.column_end === editor_selection.column_count - 1;
    }
    header.classList.toggle('editor_selected', !!selected);
  }
  if(!editor_selection) selection_status.textContent = 'Drag cells or select a row/column heading';
  else if(editor_selection.type === 'all') selection_status.textContent = 'All data cells';
  else if(editor_selection.type === 'rows') selection_status.textContent = 'Rows ' + (editor_selection.row_start + 1) + '-' + (editor_selection.row_end + 1);
  else if(editor_selection.type === 'columns') {
    const sheet = workbook_sheets.find(entry => entry.name === active_sheet);
    const first = String(sheet?.rows[0]?.[editor_selection.column_start] || editor_selection.column_start + 1);
    const last = String(sheet?.rows[0]?.[editor_selection.column_end] || editor_selection.column_end + 1);
    selection_status.textContent = editor_selection.column_start === editor_selection.column_end ? 'Column ' + first : 'Columns ' + first + '-' + last;
  }
  else {
    const first = cell_address(editor_selection.row_start, editor_selection.column_start);
    const last = cell_address(editor_selection.row_end, editor_selection.column_end);
    selection_status.textContent = first === last ? first : first + ':' + last;
  }
}
function table_target(target) {
  if(!target?.closest) return null;
  const input = target.closest('#sheet_table input[data-row][data-column]');
  if(input) return {type:'cell',row:Number(input.dataset.row),column:Number(input.dataset.column)};
  const row = target.closest('#sheet_table [data-select-row]');
  if(row) return {type:'row',row:Number(row.dataset.selectRow)};
  const column = target.closest('#sheet_table [data-select-column]');
  if(column) return {type:'column',column:Number(column.dataset.selectColumn)};
  if(target.closest('#sheet_table [data-select-all]')) return {type:'all'};
  return null;
}
function selection_from(anchor, target) {
  const sheet = workbook_sheets.find(entry => entry.name === active_sheet);
  if(!sheet) return null;
  const row_count = sheet.rows.length, column_count = sheet.rows[0]?.length || 0;
  if(row_count <= 1 || column_count === 0) return null;
  if(anchor.type === 'cell' && target.type === 'cell') {
    return {type:'cells',row_start:Math.min(anchor.row,target.row),row_end:Math.max(anchor.row,target.row),
      column_start:Math.min(anchor.column,target.column),column_end:Math.max(anchor.column,target.column),row_count,column_count};
  }
  if(anchor.type === 'row' && target.type === 'row') {
    return {type:'rows',row_start:Math.min(anchor.row,target.row),row_end:Math.max(anchor.row,target.row),
      column_start:0,column_end:column_count - 1,row_count,column_count};
  }
  if(anchor.type === 'column' && target.type === 'column') {
    return {type:'columns',row_start:1,row_end:row_count - 1,
      column_start:Math.min(anchor.column,target.column),column_end:Math.max(anchor.column,target.column),row_count,column_count};
  }
  if(anchor.type === 'all' && target.type === 'all') {
    return {type:'all',row_start:1,row_end:row_count - 1,column_start:0,column_end:column_count - 1,row_count,column_count};
  }
  return null;
}
function selected_cells() {
  const sheet = workbook_sheets.find(entry => entry.name === active_sheet);
  if(!sheet || !editor_selection) return [];
  const values = [];
  for(let row = editor_selection.row_start; row <= editor_selection.row_end; row++) {
    const line = [];
    for(let column = editor_selection.column_start; column <= editor_selection.column_end; column++) {
      line.push(String(sheet.rows[row]?.[column] ?? ''));
    }
    values.push(line);
  }
  return values;
}
function encode_tsv_cell(value) {
  return /["\t\r\n]/.test(value) ? '"' + value.replaceAll('"','""') + '"' : value;
}
function selected_clipboard_text() {
  return selected_cells().map(row => row.map(encode_tsv_cell).join('\t')).join('\r\n');
}
function parse_tsv(text) {
  const rows = [[]];
  let value = '', quoted = false;
  for(let index = 0; index < text.length; index++) {
    const character = text[index];
    if(character === '"') {
      if(quoted && text[index + 1] === '"') { value += '"'; index++; }
      else if(quoted || value === '') quoted = !quoted;
      else value += character;
    } else if(character === '\t' && !quoted) {
      rows[rows.length - 1].push(value); value = '';
    } else if((character === '\n' || character === '\r') && !quoted) {
      rows[rows.length - 1].push(value); value = '';
      if(character === '\r' && text[index + 1] === '\n') index++;
      rows.push([]);
    } else value += character;
  }
  rows[rows.length - 1].push(value);
  if(text.endsWith('\n') || text.endsWith('\r')) {
    const last = rows[rows.length - 1];
    if(last.length === 1 && last[0] === '') rows.pop();
  }
  return rows;
}
function apply_pasted_cells(rows) {
  const sheet = workbook_sheets.find(entry => entry.name === active_sheet);
  if(!sheet || !editor_selection) throw new Error('Select a destination cell before pasting.');
  const row_start = editor_selection.row_start, column_start = editor_selection.column_start;
  const column_count = sheet.rows[0]?.length || 0;
  const cell_count = rows.reduce((total,row) => total + row.length,0);
  if(!cell_count || cell_count > 2000) throw new Error('Paste up to 2,000 cells at a time.');
  if(row_start + rows.length > 5000 || rows.some(row => column_start + row.length > column_count)) {
    throw new Error('The pasted range would exceed this sheet\'s available rows or columns.');
  }
  const updates = [];
  for(let row_offset = 0; row_offset < rows.length; row_offset++) {
    for(let column_offset = 0; column_offset < rows[row_offset].length; column_offset++) {
      const value = String(rows[row_offset][column_offset]);
      if(value.length > 2000) throw new Error('Pasted cell values must be 2,000 characters or fewer.');
      const row = row_start + row_offset, column = column_start + column_offset;
      if(String(sheet.rows[row]?.[column] ?? '') !== value) updates.push({row,column,value,key:active_sheet + ':' + cell_address(row,column)});
    }
  }
  const new_edit_count = updates.filter(update => !editor_edits.has(update.key)).length;
  if(editor_edits.size + new_edit_count > 2000) throw new Error('Save or discard edits before pasting more than 2,000 changed cells.');
  if(!updates.length) { selection_status.textContent = 'Pasted values are unchanged'; return; }
  for(const update of updates) {
    while(sheet.rows.length <= update.row) sheet.rows.push(Array(column_count).fill(''));
    sheet.rows[update.row][update.column] = update.value;
    editor_edits.set(update.key,{sheet:active_sheet,cell:cell_address(update.row,update.column),value:update.value});
  }
  show_error('');
  invalidate_run();
  const row_end = row_start + rows.length - 1;
  const column_end = column_start + Math.max(...rows.map(row => row.length)) - 1;
  render_editor();
  set_editor_selection({type:'cells',row_start,row_end,column_start,column_end,row_count:sheet.rows.length,column_count});
  selection_status.textContent = 'Pasted ' + updates.length + ' cells';
}
document.addEventListener('copy', event => {
  if(!editor_selection || !editor_is_active() || !editor_owns_clipboard_event(event) || !event.clipboardData) return;
  const text = selected_clipboard_text();
  event.clipboardData.setData('text/plain',text);
  event.preventDefault();
  selection_status.textContent = 'Copied selected cells';
});
document.addEventListener('paste', event => {
  if(!editor_selection || !editor_is_active() || !editor_owns_clipboard_event(event) || !event.clipboardData) return;
  event.preventDefault();
  try { apply_pasted_cells(parse_tsv(event.clipboardData.getData('text/plain'))); }
  catch(error) { selection_status.textContent = error.message; show_error(error.message); }
});
async function load_editor() {
  if(!selected_workbook) return;
  const data = await (await request('/workbooks/' + selected_workbook.id + '/sheets')).json();
  editor_workbook_id = selected_workbook.id;
  workbook_sheets = data.sheets; editor_edits.clear();
  editor_selection = null; selection_anchor = null; selection_dragging = false;
  if(!workbook_sheets.some(sheet => sheet.name === active_sheet)) active_sheet = workbook_sheets[0]?.name || '';
  sheet_page = 0; render_editor();
}
function render_editor() {
  by_id('sheet_tabs').replaceChildren();
  for(const sheet of workbook_sheets) {
    const tab = document.createElement('button'); tab.type = 'button'; tab.role = 'tab'; tab.textContent = sheet.name;
    tab.setAttribute('aria-selected', String(sheet.name === active_sheet));
    tab.onclick = () => { active_sheet = sheet.name; sheet_page = 0; editor_selection = null; selection_anchor = null; render_editor(); };
    by_id('sheet_tabs').appendChild(tab);
  }
  const sheet = workbook_sheets.find(sheet => sheet.name === active_sheet);
  by_id('sheet_empty').hidden = !!sheet; by_id('sheet_view').hidden = !sheet;
  const table = by_id('sheet_table'); table.tabIndex = 0; table.replaceChildren();
  if(!sheet) return;
  const columns = sheet.rows[0]?.length || 0;
  const head = document.createElement('thead'); const header = document.createElement('tr');
  const select_all = document.createElement('th');
  select_all.textContent = '#'; select_all.scope = 'col'; select_all.dataset.selectAll = 'true';
  select_all.setAttribute('aria-label','Select all data cells'); select_all.title = 'Select all data cells';
  header.appendChild(select_all);
  for(let column = 0; column < columns; column++) {
    const label = sheet.rows[0][column];
    const cell = document.createElement('th'); cell.textContent = label; cell.scope = 'col';
    cell.dataset.selectColumn = String(column);
    cell.setAttribute('aria-label','Select entire ' + label + ' column');
    cell.title = 'Click or drag to select column';
    header.appendChild(cell);
  }
  head.appendChild(header); table.appendChild(head);
  const body = document.createElement('tbody');
  const start = 1 + sheet_page * page_rows, end = Math.min(sheet.rows.length, start + page_rows);
  for(let row_index = start; row_index < end; row_index++) {
    const row = document.createElement('tr'); const index = document.createElement('th'); index.scope = 'row'; index.textContent = String(row_index + 1);
    index.dataset.selectRow = String(row_index); index.setAttribute('aria-label','Select entire row ' + (row_index + 1));
    index.title = 'Click or drag to select row'; row.appendChild(index);
    for(let column = 0; column < columns; column++) {
      const cell = document.createElement('td'); const input = document.createElement('input');
      const address = cell_address(row_index,column);
      input.dataset.row = String(row_index); input.dataset.column = String(column);
      input.value = String(sheet.rows[row_index]?.[column] || ''); input.maxLength = 2000;
      input.setAttribute('aria-label', sheet.name + ' ' + address + ' ' + sheet.rows[0][column]);
      input.addEventListener('input', () => {
        sheet.rows[row_index][column] = input.value;
        editor_edits.set(sheet.name + ':' + address, {sheet:sheet.name,cell:address,value:input.value});
        by_id('editor_status').textContent = editor_edits.size + ' unsaved change' + (editor_edits.size === 1 ? '' : 's');
        invalidate_run();
      });
      cell.appendChild(input); row.appendChild(cell);
    }
    body.appendChild(row);
  }
  table.appendChild(body);
  by_id('sheet_range').textContent = Math.max(0,sheet.rows.length - 1) + ' data rows · ' + (sheet.rows.length > 1 ? 'showing ' + start + '–' + (end - 1) : 'empty');
  by_id('previous_rows').disabled = sheet_page === 0;
  by_id('next_rows').disabled = end >= sheet.rows.length;
  by_id('editor_status').textContent = editor_edits.size ? editor_edits.size + ' unsaved changes' : 'Changes saved locally';
  update_run();
}
by_id('sheet_table').addEventListener('pointerdown', event => {
  if(busy || running || pending_request) return;
  const target = table_target(event.target);
  if(!target) return;
  if(target.type !== 'cell') by_id('sheet_table').focus({preventScroll:true});
  selection_anchor = target;
  const selection = selection_from(target,target);
  if(selection) {
    set_editor_selection(selection);
    selection_dragging = true;
  }
});
document.addEventListener('pointermove', event => {
  if(!selection_dragging || !event.buttons) return;
  const target = table_target(document.elementFromPoint(event.clientX,event.clientY));
  if(!target) return;
  const selection = selection_from(selection_anchor,target);
  if(selection) set_editor_selection(selection);
});
document.addEventListener('pointerup', () => { selection_dragging = false; });
document.addEventListener('pointercancel', () => { selection_dragging = false; });
by_id('previous_rows').addEventListener('click', () => { if(sheet_page > 0) { sheet_page--; render_editor(); } });
by_id('next_rows').addEventListener('click', () => { sheet_page++; render_editor(); });
by_id('discard_edits').addEventListener('click', async () => {
  if(busy || running || pending_request) return;
  set_busy(true);
  try { await load_editor(); } catch(error) { show_error(error.message); } finally { set_busy(false); }
});
by_id('save_edits').addEventListener('click', async () => {
  if(busy || running || pending_request || !editor_edits.size) return;
  set_busy(true, 'Validating workbook changes.'); show_error('');
  try {
    const data = await (await request('/workbooks/' + selected_workbook.id + '/edit', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({edits:[...editor_edits.values()]})})).json();
    selected_workbook = data.workbook; configured = false; runtime_values.clear();
    by_id('selection').value = 'all'; by_id('date_filter').value = '';
    await load_editor(); await preview();
    by_id('editor_status').textContent = 'Saved · review and approve before running';
  } catch(error) { by_id('editor_status').textContent = error.message; show_error(error.message); }
  finally { set_busy(false); }
});


let active_error_notification = null;
function show_error(message) {
  if(!message) { active_error_notification?.dismiss(); active_error_notification = null; return; }
  active_error_notification?.dismiss();
  active_error_notification = notifications.show({type:'error',title:'Something needs attention',message:String(message),duration:0});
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
    error.status = response.status; error.code = body.error?.code || ''; throw error;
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
  if(editor_workbook_id !== selected_workbook.id && !editor_edits.size) await load_editor();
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
    selected_workbook = data.workbook; source_path = data.file_path; configured = true; runtime_values.clear();
    by_id('selected_file').textContent = selected_workbook.file_name;
    by_id('file_status').textContent = source_path;
    await load_editor(); await preview();
  } catch(error) { show_error(error.message); by_id('file_status').textContent = error.message; }
  finally { set_busy(false); }
});
by_id('workbook_file').addEventListener('change', async event => {
  const file = event.target.files?.[0];
  event.target.value = ''; // Permit choosing the same workbook again after editing it in Excel.
  if (!file || busy || running || pending_request) return;
  selected_workbook = null; configured = false; runtime_values.clear();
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
    await load_editor(); await preview();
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
  start_login_loading();
  by_id('sign_in_button').disabled = true;
  by_id('login_status').textContent = 'Verifying your JDE sign-in securely. Please wait...';
  const credentials = { user_id: by_id('jde_user').value, password: by_id('jde_password').value, remember: by_id('remember_credentials').checked };
  by_id('jde_password').value = '';
  try {
    await request('/local/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(credentials) });
    verification_error = ''; signed_in = true;
    show_error('');
    by_id('verification_status').textContent = 'Sign-in verified. Background checks run every 30 minutes while idle.';
    by_id('login_status').textContent = '';
    set_profile(credentials.user_id);
    by_id('sign_in').hidden = true;
    by_id('workbook_setup').hidden = false;
    screen(configured ? 'run' : 'excel');
  } catch (error) {
    signed_in = false;
    by_id('login_status').textContent = error.message;
  }
  finally { stop_login_loading(); credentials.password = ''; by_id('sign_in_button').disabled = false; set_busy(false); }
});
async function refresh_saved(populate_user = true) {
  const saved = await (await request('/local/saved_credentials')).json();
  by_id('remember_credentials').disabled = !saved.storage_available;
  by_id('remember_credentials').checked = saved.storage_available;
  if (populate_user && saved.available) by_id('jde_user').value = saved.user_id;
  if (saved.error) by_id('login_status').textContent = saved.error;
  return saved;
}
by_id('logout').addEventListener('click', async () => {
  if (logout_confirmation_pending || busy || running || pending_request || background_checking) return;
  logout_confirmation_pending = true;
  by_id('profile_menu').open = false;
  update_run();
  try {
    const approved = await notifications.confirm({title:'Log out of JDE?',icon:'↪',
      message:'Your current sign-in and saved credentials on this Windows account will be removed. You can then sign in with another JDE account.',
      cancel_label:'Stay signed in',confirm_label:'Log out'});
    if (!approved || busy || running || pending_request || background_checking) return;
    session_revision++;
    set_busy(true, 'Logging out of JDE. Please wait.');
    try {
      const session = await (await request('/local/logout', {method:'POST'})).json();
      signed_in = session.authenticated;
      set_profile('');
      verification_error = '';
      by_id('jde_user').value = '';
      by_id('jde_password').value = '';
      by_id('remember_credentials').checked = false;
      by_id('verification_status').textContent = 'Sign in with another JDE account to continue.';
      by_id('login_status').textContent = '';
      screen_history.length = 0;
      screen('profile');
      notifications.show({type:'success',title:'Logged out',message:'Saved sign-in was removed. Enter the account you want to use.'});
    } catch (error) { show_error(error.message); }
    finally { set_busy(false); }
  } finally { logout_confirmation_pending = false; update_run(); }
});
change_url_button.addEventListener('click', async () => {
  if(settings_panel || settings_open_pending || busy || running || pending_request) return;
  settings_open_pending = true;
  change_url_button.disabled = true;
  const return_screen = document.body.dataset.screen || (configured ? 'run' : 'excel');
  let current;
  try { current = await (await request('/local/session')).json(); }
  catch(error) { show_error(error.message); return; }
  finally { settings_open_pending = false; change_url_button.disabled = false; }
  const sign_in = by_id('sign_in');
  for (const child of sign_in.children) if (child !== back_button) child.hidden = true;
  settings_return_screen = return_screen;
  settings_panel = document.createElement('section'); settings_panel.className = 'settings_panel';
  settings_panel.innerHTML = '<h1>JDE environments</h1><p>Enter each URL, then select its Active switch to make it current. Save URLs stores changes without switching.</p><form id="url_form"><div class="environment_url_fields"><div class="environment_url_row"><label for="jde_url_DV">DV — Development<input id="jde_url_DV" type="url" maxlength="2048" placeholder="http:// or https://"></label><label class="active_environment_toggle" for="active_DV"><input id="active_DV" type="radio" name="active_environment" value="DV"><span>Active</span></label></div><div class="environment_url_row"><label for="jde_url_PY">PY — Testing<input id="jde_url_PY" type="url" maxlength="2048" placeholder="http:// or https://"></label><label class="active_environment_toggle" for="active_PY"><input id="active_PY" type="radio" name="active_environment" value="PY"><span>Active</span></label></div><div class="environment_url_row"><label for="jde_url_PD">PD — Production<input id="jde_url_PD" type="url" maxlength="2048" placeholder="http:// or https://"></label><label class="active_environment_toggle" for="active_PD"><input id="active_PD" type="radio" name="active_environment" value="PD"><span>Active</span></label></div></div><div class="settings_actions"><button id="cancel_url" type="button">Cancel</button><button class="primary" type="submit">Save URLs</button></div><p id="url_status" class="settings_status" role="status"></p></form>';
  sign_in.appendChild(settings_panel);
  for(const environment of ['DV','PY','PD']) by_id('jde_url_' + environment).value = current.jde_urls?.[environment] || '';
  update_environment_ui(current);
  for(const environment of ['DV','PY','PD']) {
    const url_input = by_id('jde_url_' + environment);
    const active_toggle = by_id('active_' + environment);
    url_input.addEventListener('input', () => { active_toggle.disabled = !url_input.value.trim() || busy || running || background_checking || !!pending_request; });
    active_toggle.addEventListener('change', async () => {
      if(!active_toggle.checked) return;
      if(environment_switch_pending) return;
      session_revision++;
      environment_switch_pending = true;
      const urls = {DV:by_id('jde_url_DV').value.trim(),PY:by_id('jde_url_PY').value.trim(),PD:by_id('jde_url_PD').value.trim()};
      for(const toggle of sign_in.querySelectorAll('[name="active_environment"]')) toggle.disabled = true;
      by_id('url_status').textContent = 'Switching to ' + environment + '. Please wait...';
      try {
        const session = await (await request('/local/jde_environments', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({urls,environment})})).json();
        apply_session(session);
        by_id('url_status').textContent = environment + ' is active.' + (session.verification?.checking ? ' Verifying your JDE sign-in...' : '');
      } catch(error) {
        by_id('url_status').textContent = error.message;
        update_environment_ui({});
      } finally { environment_switch_pending = false; update_environment_ui({}); update_run(); }
    });
  }
  update_environment_ui({});
  by_id('cancel_url').addEventListener('click', () => restore_sign_in_view(true));
  by_id('url_form').addEventListener('submit', async event => {
    event.preventDefault();
    if(environment_switch_pending) return;
    session_revision++;
    const urls = {DV:by_id('jde_url_DV').value.trim(),PY:by_id('jde_url_PY').value.trim(),PD:by_id('jde_url_PD').value.trim()};
    try {
      const session = await (await request('/local/jde_environments', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({urls,environment:active_jde_environment})})).json();
      apply_session(session);
      restore_sign_in_view(true);
      by_id('login_status').textContent = 'JDE environment URLs saved.';
    } catch(error) { by_id('url_status').textContent = error.message; }
  });
  by_id('profile_menu').open = false; screen('profile');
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
function update_stop_options(job) {
  const stop_step = by_id('stop_step');
  for(const option of stop_step.options) {
    const step = Number(option.value);
    option.disabled = step <= Number(job.current_process || 0) || !!job.input.steps && !job.input.steps.includes(step);
  }
  if(stop_step.selectedOptions[0]?.disabled) stop_step.selectedIndex = -1;
  const available = [...stop_step.options].filter(option => !option.disabled);
  by_id('set_stop_point').disabled = !available.length || stop_step.selectedIndex < 0;
  return available;
}
function render_job(job) {
  active_job = job;
  void refresh_log();
  running = job.status === 'running' || job.status === 'queued';
  stop_run.hidden = !running; abort_run.hidden = !running;
  if (!running) close_stop_picker();
  stop_notice.hidden = !job.stop_after_step;
  stop_notice.textContent = job.stop_after_step ? (job.status === 'stopped' ? 'Stopped after: ' : 'Will stop after: ') + run_process_names[job.stop_after_step - 1] : '';
  update_stop_options(job);
  if(output_job !== job.id || (!running && ['running','queued'].includes(output_status))) show_output('results');
  output_job = job.id; output_status = job.status;
  by_id('run_status').textContent = running ? 'Running on this computer. Keep VPN connected. Do not close the application.' :
    job.status === 'completed' ? 'Workflow finished. Report submissions were acknowledged; background report completion is not verified.' :
    job.status === 'aborted' ? 'Run aborted. Review the activity log and JDE before starting another run.' :
    job.status === 'stopped' ? 'Run stopped at the selected process. Review the activity log before continuing.' :
    'Run ' + job.status + '. Some business actions may have been submitted. Review JDE before starting another run.';
  render_result_cards(job);
  by_id('result_detail').textContent = job.status === 'aborted' ? 'This run was aborted. Actions already shown in the activity log may have been submitted; review JDE before starting another run.' : job.detail || '';
  by_id('result_detail').hidden = !job.detail;
  diagnostics_button.hidden = !['failed', 'stopped', 'aborted'].includes(job.status);
  diagnostics_button.onclick = async () => { try { await native_request('open_diagnostics', { run_id: job.id }); } catch(error) { show_error(error.message); } };
  const finished = !['running', 'queued'].includes(job.status);
  share_diagnostics_button.hidden = !finished;
  retry_run_button.hidden = !finished;
  diagnostics_note.hidden = !finished;
  share_diagnostics_button.onclick = async () => {
    try {
      const response = await request('/local/runs/' + job.id + '/diagnostics.zip');
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a'); link.href = url; link.download = 'otc-run-' + job.id + '.zip';
      document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch(error) { notifications.show({type:'error',title:'Diagnostics download failed',message:error.message}); }
  };
  retry_run_button.onclick = async () => {
    if (!active_job || ['running', 'queued'].includes(active_job.status)) return;
    const acknowledged = await notifications.confirm({type:'confirmation',title:'Run again with saved inputs?',icon:'↻',message:'This starts a new JDE run with the same workbook, process selection, and saved inputs. The previous run may have submitted actions. Review JDE before continuing.',cancel_label:'Cancel',confirm_label:'Run again'});
    if (!acknowledged) return;
    const saved_input = active_job.input;
    set_pending({ key: crypto.randomUUID(), input: {
      ...saved_input,
      steps: saved_input.steps ? [...saved_input.steps] : undefined,
      runtime_inputs: saved_input.runtime_inputs?.map(row => ({ ...row })),
      confirm_live: true,
    } });
    submit_pending();
  };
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
stop_run.addEventListener('click', async () => {
  if (!active_job) return;
  if (!stop_dialog.hidden) { close_stop_picker(); return; }
  const stop_step = by_id('stop_step'); stop_step.replaceChildren();
  run_process_names.forEach((name, index) => {
    const option = document.createElement('option'); option.value = String(index + 1); option.textContent = name;
    stop_step.appendChild(option);
  });
  const available = update_stop_options(active_job);
  const first_available = available[0];
  if (!first_available) { by_id('run_status').textContent = 'The workflow has no remaining process available to stop.'; return; }
  stop_step.value = first_available.value; update_stop_options(active_job);
  stop_dialog.hidden = false; stop_run.setAttribute('aria-expanded', 'true'); stop_step.focus();
});
abort_run.addEventListener('click', async () => {
  if (active_job) abort_dialog.showModal();
});
by_id('cancel_stop').addEventListener('click', () => close_stop_picker());
by_id('cancel_abort').addEventListener('click', () => abort_dialog.close());
by_id('stop_form').addEventListener('submit', async event => {
  event.preventDefault(); if (!active_job) return;
  const stop_step = by_id('stop_step');
  const selected_option = stop_step.selectedOptions[0];
  if(!selected_option || selected_option.disabled || Number(selected_option.value) <= Number(active_job.current_process || 0)) {
    update_stop_options(active_job);
    by_id('run_status').textContent = 'That process has already started. Select a future process.';
    return;
  }
  const after_step = Number(selected_option.value); close_stop_picker();
  try { await request('/local/runs/' + active_job.id + '/stop', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({after_step})}); active_job.stop_after_step = after_step; stop_notice.textContent = 'Stop point set: ' + run_process_names[after_step - 1] + '. The workflow will finish that process and then stop.'; stop_notice.hidden = false; by_id('run_status').textContent = 'Stop point saved. The workflow is continuing safely.'; }
  catch(error) { by_id('run_status').textContent = error.message; }
});
by_id('abort_form').addEventListener('submit', async event => {
  event.preventDefault(); if (!active_job) return; abort_dialog.close();
  try { await request('/local/runs/' + active_job.id + '/abort', {method:'POST'}); by_id('run_status').textContent = 'Abort requested. Review JDE before starting another run.'; }
  catch(error) { by_id('run_status').textContent = error.message; }
});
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
  by_id('result_detail').textContent = ''; by_id('result_detail').hidden = true;
  by_id('result_cards').replaceChildren();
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
let vpn_gate = false;
function show_loading(visible, message, mode = 'loading') {
  const overlay = by_id('verification_overlay');
  overlay.hidden = !visible;
  overlay.dataset.mode = mode;
  by_id('loading_heading').textContent = mode === 'vpn' ? 'VPN connection required' : 'Getting things ready';
  by_id('vpn_actions').hidden = mode !== 'vpn';
  by_id('loading_hint').hidden = mode === 'vpn';
  by_id('loading_message').textContent = message;
  for(const selector of ['header','main','.sidebar']) document.querySelector(selector).inert = visible;
}
let login_loading_timer;
function start_login_loading() {
  show_loading(true, 'Checking VPN connection...');
  login_loading_timer = setInterval(async () => {
    try { const session = await (await request('/local/session')).json(); if(login_loading_timer) show_loading(true, session.verification?.message || 'Verifying your JDE credentials securely...'); } catch { /* The login request owns its final outcome. */ }
  }, 700);
}
function stop_login_loading() { clearInterval(login_loading_timer); login_loading_timer = null; show_loading(false, ''); }
function render_result_cards(job) {
  const container = by_id('result_cards'); container.replaceChildren();
  const status = document.createElement('h2');
  status.textContent = job.status === 'completed' ? 'Successfully completed' : ['running','queued'].includes(job.status) ? 'Your run is in progress' : 'Run ' + job.status;
  status.className = job.status === 'completed' ? 'result_success' : '';
  container.appendChild(status);
  const entries = job.summary?.length ? job.summary : [{test_no:job.input.selection,order_number:'',load_number:''}];
  const table = document.createElement('table'); table.setAttribute('aria-label', 'Test results');
  const head = table.createTHead().insertRow();
  for(const label of ['Test number','Order number','Load number']) {
    const cell = document.createElement('th'); cell.scope = 'col'; cell.textContent = label; head.appendChild(cell);
  }
  const body = table.createTBody();
  for(const entry of entries) {
    const row = body.insertRow();
    row.insertCell().textContent = entry.test_no;
    for(const key of ['order_number','load_number']) {
      const cell = row.insertCell();
      cell.textContent = entry[key] || (['running','queued'].includes(job.status) ? 'Waiting...' : 'Not generated');
      if(entry[key]) cell.className = 'result_success';
    }
  }
  container.appendChild(table);
}
function apply_session(session) {
  const was_checking = background_checking;
  signed_in = session.authenticated;
  set_profile(session.user_id);
  background_checking = !!session.verification?.checking;
  verification_error = session.verification?.error || '';
  update_environment_ui(session);
  if(startup_verification_pending && !background_checking) {
    startup_verification_pending = false;
    if(session.verification?.error_code === 'vpn_unavailable' && window.otc_desktop) {
      vpn_gate = true;
      show_loading(true, 'Connect your VPN, then select Reload to check again.', 'vpn');
    }
  }
  by_id('verification_status').textContent = background_checking ? 'Checking saved sign-in in the background...' :
    verification_error || (signed_in ? 'Sign-in verified. Background checks run every 30 minutes while idle.' : 'Save your sign-in once to enable automatic checks.');
  if(vpn_gate && !background_checking) show_loading(true, 'Connect your VPN, then select Reload to check again.', 'vpn');
  else show_loading(background_checking, session.verification?.message || 'Checking VPN connection...');
  if(background_checking) schedule_session_watch(1000);
  if(!background_checking && !signed_in && !running && !pending_request) { screen('profile'); by_id('login_status').textContent = verification_error || 'Connect your VPN, then enter your JDE user ID and password to finish setup.'; }
  else if(was_checking && !background_checking && signed_in && !settings_panel && document.body.dataset.screen === 'profile') screen(configured ? 'run' : 'excel');
  update_run();
}
by_id('retry_vpn').addEventListener('click', async () => {
  const button = by_id('retry_vpn');
  button.disabled = true;
  show_loading(true, 'Checking VPN connection...');
  try {
    await request('/local/vpn_check', {method:'POST'});
  } catch(error) {
    vpn_gate = true;
    show_loading(true, error.message + ' Select Reload to check again.', 'vpn');
    button.disabled = false;
    return;
  }
  vpn_gate = false;
  try { await initialize_local(true); }
  finally { button.disabled = false; }
});
by_id('close_vpn').addEventListener('click', async () => { by_id('close_vpn').disabled = true; try { await native_request('close_application'); } catch(error) { by_id('loading_message').textContent = error.message; by_id('close_vpn').disabled = false; } });
async function watch_session() {
  if(!busy && !running && !pending_request) {
    const revision = session_revision;
    try {
      const session = await (await request(checks_started ? '/local/session' : '/local/verification', checks_started ? {} : {method:'POST'})).json();
      checks_started = true;
      if(revision === session_revision && !busy && !running && !pending_request) apply_session(session);
    } catch { /* A local status read never initiates or repeats a JDE action. */ }
  }
  schedule_session_watch(background_checking ? 1000 : 15000);
}
async function initialize_local(skip_vpn_check = false) {
  startup_blocked = false;
  show_loading(true, 'Starting your workspace...');
  let startup_phase = 'checking the local service';
  try {
    const health = await (await request('/health')).json();
    local_mode = health.live_execution;
    if(health.build_identity) {
      const build = health.build_identity;
      by_id('build_identity').hidden = false;
      by_id('build_identity').textContent = 'v' + build.version;
      by_id('build_identity').title = 'Commit ' + build.commit + (build.dirty ? ' (local changes)' : ' (verified build)');
    }
    if (!local_mode) return;
    document.title = 'OTC Automation';
    if(window.otc_desktop && !skip_vpn_check) {
      screen('profile');
      startup_phase = 'checking the VPN connection';
      try { await request('/local/vpn_check', {method:'POST'}); }
      catch(error) {
        if(error.code !== 'vpn_unavailable') throw error;
        startup_blocked = true; vpn_gate = true;
        show_loading(true, 'Connect your VPN, then select Reload to check again.', 'vpn');
        return;
      }
    }
    const session = await (await request('/local/session')).json();
    signed_in = session.authenticated;
    update_environment_ui(session);
    set_profile(session.user_id);
    by_id('logout').hidden = false;
    by_id('check_update').hidden = !health.build_identity && !window.otc_desktop;
    by_id('check_update').disabled = !window.otc_desktop;
    // Do not block the workspace on the optional update check; the UI can become usable first.
    for(const id of ['nav_excel','nav_run']) by_id(id).hidden = false;
    const review = document.querySelector('section.review');
    by_id('run_review').appendChild(review);
    startup_phase = 'loading the saved workbook';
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
      startup_phase = 'opening the saved workbook editor';
      await load_editor();
    }

    startup_phase = 'checking saved credentials';
    const saved = await refresh_saved();
    by_id('sign_in').hidden = signed_in;
    screen(signed_in ? 'excel' : 'profile');
    set_busy(false);
    if(window.otc_desktop) setTimeout(() => { void check_updates(true); }, 0);
    by_id('review_to_run').hidden = false;
    schedule_session_watch(1000);
    if (pending_request) {
      running = true; screen('execution'); by_id('check_run').hidden = false;
      by_id('run_status').textContent = 'A previous submission needs a status check. Do not start a new run.';
      set_busy(false); return;
    }
    startup_phase = 'loading recent runs';
    const jobs = (await (await request('/jobs')).json()).jobs.filter(job => job.mode === 'live');
    if (jobs.length) {
      active_job = jobs[0];
      by_id('view_run').hidden = false;
      if(['running','queued'].includes(active_job.status)) { render_job(active_job); poll_job(); }
      else {
        const home = 'excel';
        render_job(active_job); screen(home);
      }
    }
    const revision = session_revision;
    checks_started = true;
    startup_verification_pending = true;
    startup_phase = 'starting sign-in verification';
    const verification = await (await request('/local/verification', {method:'POST'})).json();
    if(revision === session_revision && !busy) apply_session(verification);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Unknown error';
    show_error('Local startup failed while ' + startup_phase + ': ' + detail + '. Close and reopen the application; if it repeats, share this message.');
  }
  finally { if(!background_checking && !startup_blocked) show_loading(false, ''); }
}
initialize_local().finally(() => { document.body.dataset.ready = 'true'; });
`;

export const workbook_favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="40" height="40" aria-hidden="true"><rect width="64" height="64" rx="9" fill="#274b80"/><rect x="10" y="18" width="4" height="4" fill="white"/><rect x="22" y="18" width="4" height="4" fill="white"/><rect x="10" y="22" width="4" height="4" fill="white"/><rect x="22" y="22" width="4" height="4" fill="white"/><rect x="10" y="26" width="4" height="4" fill="white"/><rect x="22" y="26" width="4" height="4" fill="white"/><rect x="10" y="30" width="4" height="4" fill="white"/><rect x="14" y="30" width="4" height="4" fill="white"/><rect x="18" y="30" width="4" height="4" fill="white"/><rect x="22" y="30" width="4" height="4" fill="white"/><rect x="26" y="30" width="4" height="4" fill="white"/><rect x="22" y="34" width="4" height="4" fill="white"/><rect x="22" y="38" width="4" height="4" fill="white"/><rect x="22" y="42" width="4" height="4" fill="white"/><rect x="34" y="18" width="4" height="4" fill="white"/><rect x="38" y="18" width="4" height="4" fill="white"/><rect x="42" y="18" width="4" height="4" fill="white"/><rect x="46" y="18" width="4" height="4" fill="white"/><rect x="50" y="18" width="4" height="4" fill="white"/><rect x="34" y="22" width="4" height="4" fill="white"/><rect x="50" y="22" width="4" height="4" fill="white"/><rect x="34" y="26" width="4" height="4" fill="white"/><rect x="50" y="26" width="4" height="4" fill="white"/><rect x="34" y="30" width="4" height="4" fill="white"/><rect x="38" y="30" width="4" height="4" fill="white"/><rect x="42" y="30" width="4" height="4" fill="white"/><rect x="46" y="30" width="4" height="4" fill="white"/><rect x="50" y="30" width="4" height="4" fill="white"/><rect x="34" y="34" width="4" height="4" fill="white"/><rect x="50" y="34" width="4" height="4" fill="white"/><rect x="34" y="38" width="4" height="4" fill="white"/><rect x="50" y="38" width="4" height="4" fill="white"/><rect x="34" y="42" width="4" height="4" fill="white"/><rect x="38" y="42" width="4" height="4" fill="white"/><rect x="42" y="42" width="4" height="4" fill="white"/><rect x="46" y="42" width="4" height="4" fill="white"/><rect x="50" y="42" width="4" height="4" fill="white"/></svg>`;
