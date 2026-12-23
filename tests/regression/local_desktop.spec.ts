import { test as base, expect } from '@playwright/test';
import { once } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import * as XLSX from 'xlsx';
import { create_api } from '../../src/api/app';
import { sample_workbook } from '../../src/api/workbooks';

const test = base.extend<{ local_service: { url: string; calls: string[]; finish: () => void; pause_checks: () => () => void; reject_checks: () => void; restore_checks: () => void } }>({
  local_service: async ({ context }, use, test_info) => {
    const calls: string[] = [];
    let verification_gate: Promise<void> | undefined;
    let reject_background = false;
    const pause_checks = () => { let release!: () => void; verification_gate = new Promise<void>(resolve => { release = resolve; }); return release; };
    let saved: { user_id: string; password: string } | undefined;
    let finish!: () => void;
    const finished = new Promise<void>(resolve => { finish = resolve; });
    const api = create_api({ data_directory: test_info.outputPath('local_service'), token: 'local-browser-fixture-not-a-real-token', credential_vault: { load: async () => saved, save: async value => { saved = { ...value }; }, clear: async () => { saved = undefined; } }, local_runner: async request => {
      calls.push(request.action);
      if (request.action === 'workflow') { request.on_child?.({ kill: () => true } as ChildProcess); request.on_process?.(2); }
      if(request.background) { await verification_gate; if(reject_background) throw new Error('Fixture VPN disconnected'); }
      if (request.action === 'login' && request.credentials.password !== 'fixture_password') throw new Error('Rejected fixture login');
      if (request.action === 'workflow') { request.on_summary?.({test_no:'1',order_number:'12345',load_number:''}); request.on_activity?.('[Sales] Starting fixture order'); request.on_activity?.('fixture_password'); await finished; if(request.credentials.user_id === 'failing_user') throw new Error('Fixture workflow stopped'); return { summary: [{ test_no: '1', order_number: '12345', load_number: '9876' }] }; }
    } });
    api.server.listen(0, '127.0.0.1'); await once(api.server, 'listening');
    const address = api.server.address();
    if (!address || typeof address === 'string') throw new Error('No local fixture address');
    try { await use({ url: `http://127.0.0.1:${address.port}`, calls, finish, pause_checks, reject_checks: () => { reject_background = true; }, restore_checks: () => { reject_background = false; } }); }
    finally { finish(); try { await context.close(); } finally { await api.close(); } }
  },
});
function approved_workbook() {
  const book = XLSX.read(sample_workbook(), { type: 'buffer' });
  for (const sheet of Object.values(book.Sheets)) for (const cell of Object.values(sheet)) {
    if (cell && typeof cell === 'object' && typeof cell.v === 'string') cell.v = cell.v.replaceAll('DEMO', 'FIXTURE');
  }
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
}

test('requires sign-in, previews Excel, guards stale selection and shows acknowledged local results', async ({ page, local_service }) => {
  await page.goto(local_service.url);
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#sign_in')).toBeVisible();
  await page.locator('#nav_excel').click();
  await expect(page.locator('#sign_in')).toBeVisible();
  await expect(page.locator('#workbook_setup')).toBeHidden();
  await page.locator('#jde_user').fill('fixture_user');
  await page.locator('#jde_password').fill('wrong_password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('#login_status')).toContainText('did not complete');
  await expect(page.locator('#jde_password')).toHaveValue('');
  await page.locator('#jde_password').fill('fixture_password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('#workbook_setup')).toBeVisible();
  await expect(page.locator('#choose_workbook')).toBeEnabled();
  await page.getByLabel('Excel workbook', { exact: true }).setInputFiles({ name: 'fixture.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: approved_workbook() });
  await expect(page.locator('#review_to_run')).toBeEnabled();
  await page.locator('#review_to_run').click();
  await page.locator('#confirm_live').check();
  await expect(page.locator('#run_workflow')).toBeEnabled();
  await page.locator('#selection').fill('1');
  await expect(page.locator('#run_workflow')).toBeDisabled();
  await page.getByRole('button', { name: 'Preview selection' }).click();
  await expect(page.locator('#preview_summary')).toContainText('1 matching case');
  await page.locator('#confirm_live').check();
  await page.locator('#run_workflow').click();
  await expect(page.locator('#run_status')).toContainText('Running on this computer');
  await expect(page.locator('#stop_run')).toHaveText('Stop');
  expect((await page.locator('#stop_run').boundingBox())!.height).toBeLessThan(45);
  await expect(page.locator('#stop_run svg')).toHaveCount(0);
  await page.locator('#stop_run').click();
  await expect(page.locator('#execution_panel #stop_picker')).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.locator('#stop_step option[value="2"]')).toBeDisabled();
  await page.locator('#stop_step').selectOption('5');
  await page.getByRole('button', { name: 'Set stop point' }).click();
  await expect(page.locator('#stop_picker')).toBeHidden();
  await expect(page.locator('#stop_notice')).toContainText('Build load');
  await page.locator('#abort_run').click();
  await expect(page.locator('#abort_dialog')).toBeVisible();
  expect((await page.locator('#abort_dialog').boundingBox())!.height).toBeLessThan(300);
  await page.locator('#cancel_abort').click();
  await expect(page.getByRole('tab', {name:'Results and errors',exact:true})).toHaveAttribute('aria-selected','true');
  await expect(page.locator('#result_cards')).toContainText('12345');
  await page.getByRole('tab', {name:'Log',exact:true}).click();
  await expect(page.locator('#activity_log')).toContainText('[Sales] Starting fixture order');
  await expect(page.locator('#activity_log')).toContainText('[redacted]');
  await expect(page.locator('#execution_panel')).toBeVisible();
  await expect(page.locator('#run_panel')).toBeHidden();
  await expect(page.locator('#excel_setup')).toBeHidden();
  await expect(page.locator('#return_to_run')).toBeDisabled();
  await page.screenshot({path:'test_results/activity_log_screen.png',fullPage:true});
  await expect(page.locator('#run_workflow')).toBeDisabled();
  await expect(page.locator('#choose_workbook')).toBeDisabled();
  expect(local_service.calls).toEqual(['login', 'login', 'workflow']);
  await page.getByRole('tab', {name:'Results and errors',exact:true}).click();
  await expect(page.locator('#result_cards')).toContainText('Waiting');
  await page.waitForResponse(response => /\/jobs\/[^/?]+$/.test(new URL(response.url()).pathname) && response.request().method() === 'GET');
  await expect(page.getByRole('tab', {name:'Results and errors',exact:true})).toHaveAttribute('aria-selected','true');
  await page.getByRole('tab', {name:'Log',exact:true}).click();
  local_service.finish();
  await expect(page.locator('#run_status')).toContainText('background report completion is not verified');
  await expect(page.locator('#result_cards')).toContainText('12345');
  await expect(page.locator('#result_cards')).toContainText('Successfully completed');
  await expect(page.locator('#result_cards')).toContainText('9876');
  await page.screenshot({path:'test_results/run_results_screen.png'});
  await expect(page.getByRole('tab', {name:'Results and errors',exact:true})).toHaveAttribute('aria-selected','true');
  await expect(page.locator('#result_cards')).toBeVisible();
  await page.getByRole('tab', {name:'Log',exact:true}).click();
  await expect(page.locator('#activity_log')).toBeVisible();
  await page.getByRole('tab', {name:'Log',exact:true}).press('ArrowRight');
  await expect(page.getByRole('tab', {name:'Results and errors',exact:true})).toBeFocused();
  await expect(page.locator('#result_cards')).toBeVisible();
  await expect(page.locator('#return_to_run')).toBeEnabled();
  await page.locator('#return_to_run').click();
  await expect(page.locator('#execution_panel')).toBeHidden();
  await expect(page.locator('#run_panel')).toBeVisible();
  await expect(page.locator('#confirm_live')).not.toBeChecked();
  await page.locator('#view_run').click();
  await expect(page.locator('#execution_panel')).toBeVisible();
  expect(await page.content()).not.toContain('fixture_password');
});

test('lost submission response uses a read-only request lookup and never starts a second workflow', async ({ page, local_service }) => {
  await page.goto(local_service.url);
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#sign_in')).toBeVisible();
  await page.locator('#jde_user').fill('fixture_user');
  await page.locator('#jde_password').fill('fixture_password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('#workbook_setup')).toBeVisible();
  await expect(page.locator('#choose_workbook')).toBeEnabled();
  await page.getByLabel('Excel workbook', { exact: true }).setInputFiles({ name: 'fixture.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: approved_workbook() });
  await expect(page.locator('#review_to_run')).toBeEnabled();
  await page.route('**/local/runs', async route => { await route.fetch(); await route.abort(); });
  await page.locator('#review_to_run').click();
  await page.locator('#confirm_live').check();
  await page.locator('#run_workflow').click();
  await expect(page.locator('#check_run')).toBeVisible();
  await page.reload(); await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#run_status')).toContainText('previous submission needs a status check');
  await page.locator('#check_run').click();
  await expect(page.locator('#run_status')).toContainText('Running on this computer');
  expect(local_service.calls.filter(action => action === 'workflow')).toHaveLength(1);
  local_service.finish();
  await expect(page.locator('#run_status')).toContainText('Workflow finished');
});


test('an unreceived POST keeps its request key when the user explicitly sends it again', async ({ page, local_service }) => {
  await page.goto(local_service.url);
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#sign_in')).toBeVisible();
  await page.locator('#jde_user').fill('fixture_user');
  await page.locator('#jde_password').fill('fixture_password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('#workbook_setup')).toBeVisible();
  await expect(page.locator('#choose_workbook')).toBeEnabled();
  await page.getByLabel('Excel workbook', { exact: true }).setInputFiles({ name: 'fixture.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: approved_workbook() });
  await expect(page.locator('#review_to_run')).toBeEnabled();
  await page.locator('#review_to_run').click();
  let original_key = '';
  await page.route('**/local/runs', async route => { original_key = route.request().headers()['idempotency-key']; await route.abort(); });
  await page.locator('#confirm_live').check(); await page.locator('#run_workflow').click();
  await expect(page.locator('#check_run')).toBeVisible(); await page.locator('#check_run').click();
  await expect(page.locator('#retry_request')).toBeVisible();
  await expect(page.locator('#run_workflow')).toBeDisabled();
  await expect(page.locator('#back_to_excel')).toBeDisabled();
  await expect(page.locator('#return_to_run')).toBeDisabled();
  await expect(page.locator('#run_panel')).toBeHidden();
  await page.unroute('**/local/runs');
  const retry = page.waitForRequest(request => request.url().endsWith('/local/runs'));
  await page.locator('#retry_request').click();
  expect((await retry).headers()['idempotency-key']).toBe(original_key);
  await expect(page.locator('#run_status')).toContainText('Running on this computer');
  expect(local_service.calls.filter(action => action === 'workflow')).toHaveLength(1);
  local_service.finish(); await expect(page.locator('#run_status')).toContainText('Workflow finished');
});


test('saved sign-in and Change JDE credentials use the same setup screen after installation', async ({ page, local_service }) => {
  await page.goto(local_service.url);
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#sign_in')).toBeVisible();
  await page.locator('#jde_user').fill('initial_user'); await page.locator('#jde_password').fill('fixture_password');
  await page.locator('#remember_credentials').check(); await page.locator('#sign_in_button').click();
  await expect(page.locator('#workbook_setup')).toBeVisible();
  await page.locator('#profile_menu summary').click();
  await page.locator('#change_credentials').click();
  await expect(page.locator('#sign_in')).toBeVisible(); await expect(page.locator('#jde_password')).toHaveValue('');
  await page.locator('#jde_user').fill('replacement_user'); await page.locator('#jde_password').fill('fixture_password');
  await page.locator('#sign_in_button').click(); await expect(page.locator('#workbook_setup')).toBeVisible();
  await page.reload(); await expect(page.locator('body')).toHaveAttribute('data-ready', 'true'); await expect(page.locator('#profile_menu')).toBeVisible();
  await page.locator('#profile_menu summary').click();
  await page.locator('#change_credentials').click();
  await expect(page.locator('#jde_user')).toHaveValue('replacement_user');
  await expect(page.locator('#use_saved')).toHaveCount(0);
  await page.locator('#jde_password').fill('fixture_password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('#workbook_setup')).toBeVisible();
  expect(await page.content()).not.toContain('fixture_password');
});

 test('remembers Excel and opens the workbook home after reload with run and profile navigation', async ({ page, local_service }) => {
  await page.goto(local_service.url);
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#sign_in')).toBeVisible();
  await page.locator('#jde_user').fill('fixture_user');
  await page.locator('#jde_password').fill('fixture_password');
  await page.locator('#sign_in_button').click();
  await expect(page.locator('#excel_setup')).toBeVisible();
  await expect(page.locator('#run_panel')).toBeHidden();
  await expect(page.locator('#choose_workbook')).toBeEnabled();
  await page.getByLabel('Excel workbook', {exact:true}).setInputFiles({name:'fixture.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:approved_workbook()});
  await expect(page.locator('#review_to_run')).toBeEnabled();
  await page.locator('#review_to_run').click();
  await expect(page.locator('#excel_setup')).toBeHidden();
  await expect(page.locator('#workbook_path')).toContainText('fixture.xlsx');
  await page.screenshot({path:'test_results/run_screen.png',fullPage:true});
  await page.locator('#selection').fill('2');
  await page.getByRole('button',{name:'Preview selection'}).click();
  await expect(page.locator('#preview_summary')).toContainText('1 matching case');
  await page.reload(); await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#excel_setup')).toBeVisible();
  await page.locator('#nav_run').click();
  await expect(page.locator('#run_panel')).toBeVisible();
  await expect(page.locator('#excel_setup')).toBeHidden();
  await expect(page.locator('#selection')).toHaveValue('2');
  await expect(page.locator('#confirm_live')).not.toBeChecked();
  await page.locator('#nav_excel').click();
  await expect(page.locator('#run_panel')).toBeHidden();
  await expect(page.locator('#excel_setup')).toBeVisible();
  await page.screenshot({path:'test_results/excel_setup_screen.png',fullPage:true});
  await page.locator('#nav_run').click();
  await expect(page.locator('#run_panel')).toBeVisible();
 });

test('failed run stays on its own log screen and returns to preparation without replay', async ({ page, local_service }) => {
  await page.goto(local_service.url);
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#sign_in')).toBeVisible();
  await page.locator('#jde_user').fill('failing_user');
  await page.locator('#jde_password').fill('fixture_password');
  await page.locator('#sign_in_button').click();
  await expect(page.locator('#choose_workbook')).toBeEnabled();
  await page.getByLabel('Excel workbook', {exact:true}).setInputFiles({name:'fixture.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:approved_workbook()});
  await expect(page.locator('#review_to_run')).toBeEnabled();
  await page.locator('#review_to_run').click();
  await page.locator('#confirm_live').check(); await page.locator('#run_workflow').click();
  await expect(page.locator('#execution_panel')).toBeVisible();
  local_service.finish();
  await expect(page.locator('#run_status')).toContainText('Run failed');
  await expect(page.getByRole('tab', {name:'Results and errors',exact:true})).toHaveAttribute('aria-selected','true');
  await expect(page.locator('#result_cards')).toBeVisible();
  await expect(page.locator('#sign_in')).toBeHidden();
  await expect(page.locator('#run_panel')).toBeHidden();
  await expect(page.locator('#return_to_run')).toBeEnabled();
  await page.locator('#return_to_run').click();
  await expect(page.locator('#run_panel')).toBeVisible();
  await expect(page.locator('#execution_panel')).toBeHidden();
  await expect(page.locator('#run_workflow')).toBeDisabled();
  await expect(page.locator('#session_readiness')).toHaveText('Sign-in verified');
  await expect(page.locator('#confirm_live')).not.toBeChecked();
  expect(local_service.calls.filter(action => action === 'workflow')).toHaveLength(1);
});

test('saved credentials restore automatically and every disabled Run explains why', async ({ page, local_service }) => {
  await page.goto(local_service.url);
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#sign_in')).toBeVisible();
  await page.locator('#jde_user').fill('fixture_user');
  await page.locator('#jde_password').fill('fixture_password');
  await page.locator('#remember_credentials').check();
  await page.locator('#sign_in_button').click();
  await expect(page.locator('#choose_workbook')).toBeEnabled();
  await page.getByLabel('Excel workbook', {exact:true}).setInputFiles({name:'fixture.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:approved_workbook()});
  await expect(page.locator('#review_to_run')).toBeEnabled();
  await page.locator('#review_to_run').click();
  await page.request.post(local_service.url + '/local/logout', {data:{}});
  await page.reload(); await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#session_readiness')).toHaveText('Sign-in verified');
  await page.locator('#profile_menu summary').click();
  await page.locator('#change_credentials').click();
  await page.locator('#nav_run').click();
  await expect(page.locator('#run_panel')).toBeHidden();
  await expect(page.locator('#sign_in')).toBeVisible();
  await expect(page.locator('#run_block_reason')).toContainText('Save your JDE sign-in');
  await expect(page.locator('#run_workflow')).toBeDisabled();
  await expect(page.locator('#run_workflow')).toHaveCSS('cursor','not-allowed');
  await expect(page.getByRole('button', { name: /verify/i })).toHaveCount(0);
  await page.locator('#jde_password').fill('fixture_password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('#session_readiness')).toHaveText('Sign-in verified');
  await expect(page.locator('#run_block_reason')).toContainText('Preview');
  await page.getByRole('button',{name:'Preview selection'}).click();
  await expect(page.locator('#run_block_reason')).toContainText('approval');
  await page.locator('#confirm_live').check();
  await expect(page.locator('#run_workflow')).toBeEnabled();
  await expect(page.locator('#run_readiness_title')).toHaveText('Ready to run');
  expect(local_service.calls.filter(action => action === 'workflow')).toHaveLength(0);
  await page.setViewportSize({width:1120,height:860});
  await page.evaluate(() => window.scrollTo(0,0));
  await page.screenshot({path:'test_results/otc_48_run_preparation.png',fullPage:true});
  await page.screenshot({path:'test_results/otc_48_desktop_preview.png'});
  await page.setViewportSize({width:780,height:650});
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.evaluate(() => window.scrollTo(0,0));
  await page.screenshot({path:'test_results/otc_48_compact.png',fullPage:true});
});

test('viewing or reloading a previous failed run cannot revoke a newly verified sign-in', async ({ page, local_service }) => {
  await page.goto(local_service.url);
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#sign_in')).toBeVisible();
  await page.locator('#jde_user').fill('failing_user');
  await page.locator('#jde_password').fill('fixture_password');
  await page.locator('#sign_in_button').click();
  await expect(page.locator('#choose_workbook')).toBeEnabled();
  await page.getByLabel('Excel workbook', {exact:true}).setInputFiles({name:'fixture.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:approved_workbook()});
  await expect(page.locator('#review_to_run')).toBeEnabled();
  await page.locator('#review_to_run').click();
  await page.locator('#confirm_live').check(); await page.locator('#run_workflow').click();
  await expect(page.locator('#run_status')).toContainText('Running on this computer');
  local_service.finish();
  await expect(page.locator('#run_status')).toContainText('Run failed');
  await page.locator('#return_to_run').click();
  await page.locator('#profile_menu summary').click();
  await page.locator('#change_credentials').click();
  await expect(page.locator('#sign_in')).toBeVisible();
  await page.locator('#jde_user').fill('fixture_user');
  await page.locator('#jde_password').fill('fixture_password');
  await page.locator('#sign_in_button').click();
  await expect(page.locator('#session_readiness')).toHaveText('Sign-in verified');
  await page.locator('#view_run').click();
  await page.locator('#return_to_run').click();
  await expect(page.locator('#session_readiness')).toHaveText('Sign-in verified');
  await page.reload(); await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#excel_setup')).toBeVisible();
  await page.locator('#nav_run').click();
  await expect(page.locator('#run_panel')).toBeVisible();
  await expect(page.locator('#session_readiness')).toHaveText('Sign-in verified');
  await page.getByRole('button',{name:'Preview selection'}).click();
  await page.locator('#confirm_live').check();
  await expect(page.locator('#run_workflow')).toBeEnabled();
  expect(local_service.calls.filter(action => action === 'workflow')).toHaveLength(1);
});

test('delayed sign-in keeps file selection disabled until verified, then accepts the workbook', async ({ page, local_service }) => {
  let release_login!: () => void;
  let login_started!: () => void;
  const gate = new Promise<void>(resolve => { release_login = resolve; });
  const started = new Promise<void>(resolve => { login_started = resolve; });
  await page.route('**/local/login', async route => {
    login_started();
    await gate;
    await route.continue();
  });
  try {
    await page.goto(local_service.url);
    await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
    await expect(page.locator('#sign_in')).toBeVisible();
    await page.locator('#jde_user').fill('fixture_user');
    await page.locator('#jde_password').fill('fixture_password');
    await page.locator('#sign_in_button').click();
    await started;
    await expect(page.locator('#verification_overlay')).toBeVisible();
    await expect(page.locator('#profile_menu')).toBeHidden();
    await expect(page.getByText('Guest', { exact: true })).toHaveCount(0);
    await expect(page.locator('#choose_workbook')).toBeDisabled();
    await expect(page.locator('#sign_in')).toBeVisible();
    release_login();
    await expect(page.locator('#choose_workbook')).toBeEnabled();
    await expect(page.locator('#excel_setup')).toBeVisible();
    await page.getByLabel('Excel workbook', {exact:true}).setInputFiles({name:'fixture.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:approved_workbook()});
    await expect(page.locator('#review_to_run')).toBeEnabled();
    expect(local_service.calls).toEqual(['login']);
  } finally { release_login(); }
});

test('preparation and output panes fit the window and copy their complete contents', async ({ page, local_service }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: {writeText: async (text: string) => { (window as unknown as {copied_text:string}).copied_text = text; }} });
  });
  await page.goto(local_service.url);
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#sign_in')).toBeVisible();
  await page.locator('#jde_user').fill('fixture_user');
  await page.locator('#jde_password').fill('fixture_password');
  await page.locator('#sign_in_button').click();
  await expect(page.locator('#choose_workbook')).toBeEnabled();
  await page.getByLabel('Excel workbook', {exact:true}).setInputFiles({name:'fixture.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:approved_workbook()});
  await expect(page.locator('#review_to_run')).toBeEnabled();
  await page.locator('#review_to_run').click();
  for (const size of [{width:780,height:650},{width:1120,height:860},{width:1920,height:1080}]) {
    await page.setViewportSize(size);
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // The simpler Run form scrolls inside the workspace as processes and inputs expand.
    await page.locator('#run_workflow').scrollIntoViewIfNeeded();
    await expect(page.locator('#run_workflow')).toBeInViewport({ratio:1});
    await page.locator('#preview_table').scrollIntoViewIfNeeded();
    await expect(page.locator('#preview_table')).toBeInViewport({ratio:1});
  }
  await page.locator('#confirm_live').check();
  await page.locator('#run_workflow').click();
  await expect(page.locator('#run_status')).toContainText('Running on this computer');
  local_service.finish();
  await expect(page.locator('#return_to_run')).toBeEnabled();
  await page.evaluate(() => {
    document.getElementById('activity_log')!.textContent = 'Output line\n'.repeat(500);
    const body = document.querySelector('#result_cards tbody')!;
    body.replaceChildren();
    for (let index = 1; index <= 500; index++) {
      const row = document.createElement('tr');
      for (const value of [String(index), String(10000 + index), String(20000 + index)]) {
        const cell = document.createElement('td'); cell.textContent = value; row.appendChild(cell);
      }
      body.appendChild(row);
    }
  });
  for (const size of [{width:780,height:650},{width:1120,height:860},{width:1920,height:1080}]) {
    await page.setViewportSize(size);
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const id of ['activity_log','result_cards']) {
      await page.getByRole('tab',{name:id === 'activity_log' ? 'Log' : 'Results and errors',exact:true}).click();
      await expect(page.locator('#'+id)).toBeInViewport({ratio:1});
      expect(await page.locator('#'+id).evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true);
      await expect(page.getByRole('button',{name:id === 'activity_log' ? 'Copy activity log' : 'Copy results',exact:true})).toBeInViewport({ratio:1});
    }
  }
  await page.getByRole('tab',{name:'Log',exact:true}).click();
  await page.getByRole('button',{name:'Copy activity log',exact:true}).click();
  await expect(page.locator('#copy_log_status')).toHaveText('Copied');
  expect(await page.evaluate(() => (window as unknown as {copied_text:string}).copied_text)).toBe('Output line\n'.repeat(500));
  await page.getByRole('tab',{name:'Results and errors',exact:true}).click();
  await page.getByRole('button',{name:'Copy results',exact:true}).click();
  await expect(page.locator('#copy_results_status')).toHaveText('Copied');
  const copied_results = await page.evaluate(() => (window as unknown as {copied_text:string}).copied_text);
  expect(copied_results).toContain('Test number\tOrder number\tLoad number');
  expect(copied_results.split('\n').filter(line => /^\d+\t/.test(line))).toEqual(
    Array.from({ length: 500 }, (_, index) => [index + 1, 10001 + index, 20001 + index].join('\t')));
  expect(copied_results).not.toContain('Copy results');
  await page.evaluate(() => {
    const host = window as unknown as {otc_desktop:boolean; native_copy:unknown; chrome:{webview:unknown}};
    host.otc_desktop = true;
    host.chrome = host.chrome || {webview:null};
    let listener: (event: unknown) => void;
    host.chrome.webview = {
      addEventListener: (_name: string, callback: typeof listener) => { listener = callback; },
      removeEventListener: () => {},
      postMessage: (message: {id:string;action:string;text:string}) => {
        host.native_copy = {action:message.action,text:message.text};
        listener({data:{id:message.id,data:null}});
      },
    };
  });
  await page.getByRole('tab',{name:'Log',exact:true}).click();
  await page.getByRole('button',{name:'Copy activity log',exact:true}).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as {native_copy:unknown}).native_copy)).toEqual({action:'copy_text',text:'Output line\n'.repeat(500)});
  await page.evaluate(() => {
    (window as unknown as {otc_desktop:boolean}).otc_desktop = false;
    navigator.clipboard.writeText = async () => { throw new Error('Clipboard unavailable'); };
  });
  await page.getByRole('tab',{name:'Results and errors',exact:true}).click();
  await page.getByRole('button',{name:'Copy results',exact:true}).click();
  await expect(page.locator('#copy_results_status')).toContainText('Copy unavailable');
  await page.setViewportSize({width:1120,height:860});
  await page.screenshot({path:'test_results/otc_48_output_panes.png'});
  expect(local_service.calls.filter(action => action === 'workflow')).toHaveLength(1);
});

test('saved sign-in restores automatically and a failed background check offers explicit recovery', async ({ page, local_service }) => {
  await page.goto(local_service.url);
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#sign_in')).toBeVisible();
  await expect(page.locator('#remember_credentials')).toBeChecked();
  await page.locator('#jde_user').fill('fixture_user');
  await page.locator('#jde_password').fill('fixture_password');
  await page.locator('#sign_in_button').click();
  await expect(page.locator('#excel_setup')).toBeVisible();
  await expect(page.locator('#choose_workbook')).toBeEnabled();
  await page.request.post(local_service.url+'/local/logout',{data:{}});
  const release = local_service.pause_checks();
  try {
    await page.reload(); await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
    await expect(page.locator('#session_readiness')).toHaveText('Checking in background');
    await expect(page.locator('#verification_overlay')).toBeVisible();
    await page.screenshot({path:'test_results/startup_loading_screen.png'});
    await expect(page.locator('main')).toHaveJSProperty('inert', true);
    await expect(page.locator('#choose_workbook')).toBeDisabled();
    release();
    await expect(page.locator('#session_readiness')).toHaveText('Sign-in verified');
    await expect(page.locator('#choose_workbook')).toBeEnabled();
    expect(local_service.calls).toEqual(['login','login']);
    await page.request.post(local_service.url+'/local/logout',{data:{}});
    local_service.reject_checks();
    await page.reload(); await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
    await expect(page.locator('#verification_status')).toContainText('Check your user ID and password');
    await expect(page.locator('#run_workflow')).toBeDisabled();
    const saved = await (await page.request.get(local_service.url+'/local/saved_credentials')).json();
    expect(saved.available).toBe(true);
    expect(await page.content()).not.toContain('fixture_password');
    await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
    await expect(page.locator('#sign_in')).toBeVisible();
    await expect(page.locator('#verification_overlay')).toBeHidden();
    await expect(page.locator('#profile_menu')).toBeHidden();
    local_service.restore_checks();
    await page.locator('#jde_password').fill('fixture_password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.locator('#choose_workbook')).toBeEnabled();
    await expect(page.locator('#profile_name')).toHaveText('fixture_user');
    await expect(page.locator('#excel_setup')).toBeVisible();
    await expect(page.locator('#verification_status')).not.toContainText('Check your user ID and password');
    expect(local_service.calls).toEqual(['login','login','login','login']);
  } finally { release(); }
});


test('selects a standalone process for multiple tests and requests only its required inputs in a dialog', async ({page,local_service}, info) => {
  // Exercise slow authentication: hidden file inputs do not wait for the visible
  // chooser's enabled state, so the test must await the sign-in result explicitly.
  await page.route('**/local/login', async route => {
    const response = await route.fetch();
    await new Promise(resolve => setTimeout(resolve, 500));
    await route.fulfill({ response });
  });
  await page.goto(local_service.url);
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#sign_in')).toBeVisible();
  await page.locator('#jde_user').fill('fixture_user');
  await page.locator('#jde_password').fill('fixture_password');
  await page.locator('#sign_in_button').click();
  await expect(page.locator('#excel_setup')).toBeVisible();
  await expect(page.locator('#choose_workbook')).toBeEnabled();
  await page.getByLabel('Excel workbook',{exact:true}).setInputFiles({name:'fixture.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:approved_workbook()});
  await page.locator('#review_to_run').click();
  await page.locator('#selection').fill('1,3');
  await page.getByRole('button',{name:'Preview selection'}).click();
  await page.getByLabel('Run mode',{exact:true}).selectOption('selected');
  await page.locator('[name=process_step][value="8"]').check();
  await expect(page.locator('#runtime_rows tr')).toHaveCount(2);
  await page.getByLabel('Test 1 order number',{exact:true}).fill('123');
  await expect(page.locator('#run_workflow')).toBeDisabled();
  await page.getByLabel('Test 3 order number',{exact:true}).fill('456');
  await page.locator('#confirm_inputs').click();
  await expect(page.locator('#runtime_dialog')).not.toBeVisible();
  await expect(page.locator('#confirm_live')).not.toBeChecked();
  await page.screenshot({path:info.outputPath('selected_processes.png'),fullPage:true});
  await page.locator('#confirm_live').check();
  const submitting = page.waitForRequest(request => request.url().endsWith('/local/runs'));
  await page.locator('#run_workflow').click();
  const input = (await submitting).postDataJSON();
  expect(input.steps).toEqual([8]);
  expect(input.runtime_inputs.map((row: {order_number:string}) => row.order_number)).toEqual(['123','456']);
  await expect(page.locator('#run_status')).toContainText('Running on this computer');
  local_service.finish();
});

test('workbook home edits validated snapshots and keeps the application shell within the window', async ({ page, local_service }, info) => {
  await page.route('**/workbooks/*/edit', async route => {
    const response = await route.fetch();
    await new Promise(resolve => setTimeout(resolve, 500));
    await route.fulfill({ response });
  });
  await page.goto(local_service.url);
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#sign_in')).toBeVisible();
  await page.locator('#jde_user').fill('fixture_user');
  await page.locator('#jde_password').fill('fixture_password');
  await page.locator('#sign_in_button').click();
  await expect(page.locator('#excel_setup')).toBeVisible();
  await expect(page.locator('#sign_in')).toBeHidden();
  await page.getByLabel('Excel workbook', { exact: true }).setInputFiles({ name: 'fixture.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: approved_workbook() });
  await expect(page.getByRole('tab', { name: 'Header', exact: true })).toBeVisible();
  const customer_po = page.getByRole('textbox', { name: 'Header E2 CustomerPO', exact: true });
  await customer_po.fill('REVISED_PO');
  await expect(page.locator('#save_edits')).toBeEnabled();
  await page.locator('#save_edits').click();
  // Disabled also means saving is in progress; reload only after acknowledgement
  // and the editor/preview refresh have finished.
  await expect(page.locator('#editor_status')).toContainText('review and approve before running');
  await expect(page.locator('#choose_workbook')).toBeEnabled();
  await expect(page.locator('#save_edits')).toBeDisabled();
  await page.reload(); await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await expect(customer_po).toHaveValue('REVISED_PO');
  for (const viewport of [{ width: 1120, height: 860 }, { width: 780, height: 650 }]) {
    await page.setViewportSize(viewport);
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const editor = await page.locator('#workbook_editor').boundingBox();
    expect(editor && editor.height).toBeGreaterThan(100);
    await page.screenshot({ path: info.outputPath(`workbook_${viewport.width}.png`) });
    await page.locator('#nav_run').click();
    const run = await page.locator('#run_workflow').boundingBox();
    expect(run && run.y + run.height).toBeLessThanOrEqual(viewport.height);
    await page.locator('#nav_excel').click();
  }
  expect(local_service.calls).toEqual(['login']);
});

test('startup checks updates and sidebar release requires confirmation', async ({ page, local_service }) => {
  await page.addInitScript(() => {
    const listeners = new Set<(event: any) => void>();
    (window as any).otc_desktop = true;
    (window as any).update_available = true;
    (window as any).native_calls = [];
    (window as any).chrome = { webview: {
      addEventListener: (_: string, listener: any) => listeners.add(listener),
      removeEventListener: (_: string, listener: any) => listeners.delete(listener),
      postMessage: (message: any) => {
        (window as any).native_calls.push(message.action);
        queueMicrotask(() => { for (const listener of listeners) listener({ data: { id: message.id, data: { available: (window as any).update_available, version: '9.0', current: '1.0' } } }); });
      },
    } };
  });
  await page.goto(local_service.url);
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#nav_credentials')).toHaveCount(0);
  await expect(page.locator('footer')).toHaveCount(0);
  await expect(page.locator('header #check_update')).toHaveCount(0);
  await expect(page.locator('#nav_activity')).toHaveCount(0);
  await expect(page.locator('.sidebar_bottom #check_update')).toBeVisible();
  await expect(page.locator('#build_identity')).toHaveText('v1.0');
  expect(await page.evaluate(() => (window as any).native_calls)).toEqual(['check_update']);
  await page.locator('#check_update').click();
  await expect(page.locator('#update_dialog')).toBeVisible();
  await expect(page.locator('#update_release')).toContainText('9.0');
  await page.locator('#cancel_update').click();
  expect(await page.evaluate(() => (window as any).native_calls)).toEqual(['check_update']);
  await page.locator('#check_update').click();
  await page.locator('#confirm_update').click();
  expect(await page.evaluate(() => (window as any).native_calls)).toEqual(['check_update','install_update']);
});
