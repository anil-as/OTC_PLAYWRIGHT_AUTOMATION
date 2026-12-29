# File role: Generates project technical documentation from source references.

"""Build the project handbook as a dependency-free, editable OOXML Word document.

Run from any directory: python docs/generate_technical_documentation.py
Only Playwright --list is invoked; no JDE transactions or tests are executed.
"""
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
import json
import re
import subprocess
import zipfile
from xml.etree import ElementTree as E

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'docs' / 'otc48_technical_documentation.docx'
W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
E.register_namespace('w', W)
E.register_namespace('r', R)

def node(tag, attrs=None, text=None):
    el = E.Element('{%s}%s' % (W, tag), {'{%s}%s' % (W, k): str(v) for k, v in (attrs or {}).items()})
    if text is not None:
        el.text = text
    return el

def sub(parent, tag, attrs=None, text=None):
    el = node(tag, attrs, text)
    parent.append(el)
    return el

document = node('document')
body = sub(document, 'body')

def paragraph(text='', style='Normal', parent=body, bold=False):
    p = sub(parent, 'p')
    pp = sub(p, 'pPr')
    sub(pp, 'pStyle', {'val': style})
    run = sub(p, 'r')
    if bold:
        sub(sub(run, 'rPr'), 'b')
    for i, line in enumerate(text.split('\n')):
        if i:
            sub(run, 'br')
        t = sub(run, 't', text=line)
        t.set('{http://www.w3.org/XML/1998/namespace}space', 'preserve')
    return p

bookmark_id = 0
contents = []

def heading(text, level=1, newpage=False):
    global bookmark_id
    if newpage:
        p = sub(body, 'p')
        sub(sub(p, 'r'), 'br', {'type': 'page'})
    p = paragraph(text, 'Heading%d' % level)
    bookmark_id += 1
    name = 'section_%d' % bookmark_id
    p.insert(1, node('bookmarkStart', {'id': bookmark_id, 'name': name}))
    p.append(node('bookmarkEnd', {'id': bookmark_id}))
    if level == 1:
        contents.append((text, name))

def bullets(items):
    for item in items:
        paragraph('• ' + item, 'Bullet')

def steps(items):
    for i, item in enumerate(items, 1):
        paragraph('%d. %s' % (i, item), 'Bullet')

def table(headers, rows, widths=None):
    widths = widths or [int(9360 / len(headers))] * len(headers)
    t = sub(body, 'tbl')
    prop = sub(t, 'tblPr')
    sub(prop, 'tblW', {'w': 9360, 'type': 'dxa'})
    sub(prop, 'tblLayout', {'type': 'fixed'})
    borders = sub(prop, 'tblBorders')
    for edge in ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']:
        sub(borders, edge, {'val': 'single', 'sz': 4, 'color': 'D7E1E8'})
    grid = sub(t, 'tblGrid')
    for width in widths:
        sub(grid, 'gridCol', {'w': width})
    for idx, values in enumerate([headers] + list(rows)):
        tr = sub(t, 'tr')
        trp = sub(tr, 'trPr')
        sub(trp, 'cantSplit')
        if idx == 0:
            sub(trp, 'tblHeader')
        for width, value in zip(widths, values):
            tc = sub(tr, 'tc')
            tcp = sub(tc, 'tcPr')
            sub(tcp, 'tcW', {'w': width, 'type': 'dxa'})
            sub(tcp, 'vAlign', {'val': 'top'})
            margins = sub(tcp, 'tcMar')
            for side in ['top', 'left', 'bottom', 'right']:
                sub(margins, side, {'w': 85, 'type': 'dxa'})
            if idx == 0:
                sub(tcp, 'shd', {'fill': '15354B'})
            elif idx % 2:
                sub(tcp, 'shd', {'fill': 'F0F6F8'})
            paragraph(str(value), 'TableHeader' if idx == 0 else 'TableText', tc)
    paragraph('', 'Spacer')

def code(text):
    for line in text.splitlines():
        paragraph(line, 'Code')

def listing(extra):
    result = subprocess.run(['npx.cmd', 'playwright', 'test', *extra, '--list'], cwd=ROOT,
                            capture_output=True, text=True, encoding='utf-8', errors='replace')
    if result.returncode:
        raise RuntimeError(result.stderr + result.stdout)
    entries = []
    for line in result.stdout.splitlines():
        m = re.search(r'([^\\/\s]+\.(?:spec|test)\.ts):(\d+):\d+\s+›\s+(.+)', line)
        if m:
            entries.append({'file': m[1], 'line': int(m[2]), 'title': m[3]})
    if not entries:
        raise RuntimeError('No test cases discovered: ' + result.stdout)
    return entries

live = listing([])
regression = listing(['--config', 'tests/regression/playwright.config.ts'])
suite_groups = defaultdict(list)
for case in regression:
    suite_groups[case['file']].append(case)
package = json.loads((ROOT / 'package.json').read_text(encoding='utf-8'))
test_source = (ROOT / 'tests/otc/48/00_otc48_full_workflow.test.ts').read_text(encoding='utf-8')
live_meta = re.findall(r"test\('([^']+)',\s*\{ tag: (\[[^\]]+\]|'[^']+')", test_source)
date = datetime.now().strftime('%d %B %Y')

paragraph('TECHNICAL DOCUMENTATION', 'Eyebrow')
paragraph('OTC48\nJDE Automation', 'Title')
paragraph('Architecture • Operations • Automated test-case reference', 'Subtitle')
paragraph('OTC_PLAYWRIGHT_AUTOMATION', 'Subtitle')
paragraph('Repository snapshot | ' + date, 'Normal')
paragraph('Version 1.0 • Project technical handbook', 'Normal')
table(['Coverage', 'Snapshot'], [
    ['Business workflow', '15 numbered OTC48 processes, including inventory preparation and report coordination'],
    ['Live test entry points', str(len(live)) + ' tests under the root Playwright configuration'],
    ['Local regression coverage', '%d discovered cases in %d suites' % (len(regression), len(suite_groups))],
    ['Audience', 'Automation developers, QA engineers, business testers and support engineers'],
], [2600, 6760])
paragraph('Scope and evidence', 'Heading2')
paragraph('This handbook describes the checked-out implementation and discovered tests. Test discovery is not a test pass. No live JDE workflow or business transaction was executed to produce this document. Repository paths are relative to the project root. Credentials and live workbook records are deliberately excluded.')
paragraph('A report submission acknowledgement proves that the UI accepted the request. It does not establish successful completion of the asynchronous JDE report job.', 'Callout')

heading('Contents', newpage=True)
toc_container = sub(body, 'sdt')
toc_content = sub(toc_container, 'sdtContent')
paragraph('Use the links below to navigate. Headings are also available in Word’s Navigation Pane.', parent=toc_content)

heading('1. Project overview and execution model', newpage=True)
paragraph('The project automates a domestic order-to-cash sequence in JD Edwards EnterpriseOne using TypeScript and Playwright. The primary runnable path creates a sales order, prepares stock, releases holds, builds and confirms a load, then submits freight, invoicing and sales_update reports. The implemented sequence ends with Sales Update submission; it does not include cash receipt, customer payment or an independent accounting reconciliation.')
table(['Layer', 'Responsibility', 'Primary source'], [
    ['Live runner', 'Tagged TypeScript entry points; full test calls run_workflow_batch', 'tests/otc/48/00_otc48_full_workflow.test.ts'],
    ['Business pages', 'Step-specific fields, actions and success conditions', 'src/pages/otc/48/02_… through 15_…'],
    ['Workflow coordination', 'Batch process barriers, result propagation and report dependency gates', 'src/workflows/otc/48/batch.ts and freight_reports.ts'],
    ['Reusable foundation', 'Forms, virtualized grids, selectors and sessions', 'src/common/{form,grid,locators,session}.ts'],
    ['Shared utilities', 'Loading, messages, Excel, dates, stock preparation and navigation', 'src/utils/'],
    ['Configuration', 'Active applications, versions, limits and workbook selection', 'src/config/otc/48.config.ts'],
    ['Business-readable specifications', 'Numbered feature scenarios and matching step definitions', 'src/features/otc/48/ and src/steps/'],
    ['Simulated regressions', 'Local fixtures that exercise automation behavior without JDE', 'tests/regression/'],
], [1500, 4200, 3660])
paragraph('The root playwright.config.ts discovers the TypeScript workflow file. It does not configure a BDD generation/run pipeline. The .feature and .step.ts files document and implement business-readable steps, but their presence does not make every feature tag an independently runnable root test. The live catalog later in this document lists the actual executable entry points.')
heading('1.1 Technology and installation assumptions', 2)
table(['Component', 'Declared dependency or behavior'], [(k, v) for k, v in package['devDependencies'].items()], [3500, 5860])
paragraph('Dependencies above come from package.json and are declarations, not a claim about future latest releases. package-lock.json controls reproducible installation. The reviewed workstation reports Node v26.13.0 and npm 11.20.0. Use a Node runtime supporting process.loadEnvFile and the installed dependency engine requirements; TypeScript targets ES2022.')

heading('1.2 Feature files, generated tests and the custom full workflow', 2)
paragraph('The existing OTC48 feature files alone cannot automatically recreate the custom full workflow. They describe business intent; the maintained TypeScript implementation supplies session ownership, current order/load data, concurrency, readiness barriers and failure handling. Generating a test entry point is different from generating this business orchestration.', 'Callout')
table(['Artifact', 'Role and generation boundary'], [
    ['.feature file', 'Given/When/Then describes expected business behavior. A feature tag alone does not create a root Playwright test or npm command.'],
    ['.step.ts definition', 'Maps a scenario sentence to implementation code and scenario state. The mapped implementation must exist; a generator cannot infer missing business rules.'],
    ['Page / shared helper', 'Performs UI actions, validates fields, handles loading/messages and checks acknowledged destinations.'],
    ['Workflow TypeScript', 'Coordinates pages and sessions, propagates results and enforces cross-process dependencies. This remains explicitly maintained code.'],
    ['Generated BDD test (possible future integration)', 'An executable adapter that invokes implemented steps. It does not independently design the OTC48 process or replace its orchestration.'],
], [2900, 6460])
paragraph('Current execution: npm command → root playwright.config.ts → tagged TypeScript test → pages/workflows → shared helpers → JDE. The full @workflow test calls run_workflow_batch in batch.ts. The installed BDD dependencies and existing features do not constitute an active feature-generation pipeline.')
paragraph('Possible future execution: feature → configured BDD generation → generated test → step definition → existing workflow/pages. A full-workflow scenario could call the existing orchestrator. This is an architectural option, not functionality enabled by this documentation update. It must preserve the root live configuration, tags, isolated outputs and all dependency gates.')
paragraph('Do not generate a sequence of independent process tests and assume it is equivalent to the full workflow: independent tests do not automatically share authenticated pages, newly created identifiers, preparation state or acknowledgement barriers. Editing feature wording also does not change the current root TypeScript execution path automatically.')
heading('1.3 Core workflow decisions that must survive any refactoring', 2)
bullets([
    'Batch selection and ordering: the full runner reads selected Excel cases, executes each process across those cases before advancing, and retains each case’s returned order/load association. batch.ts owns these barriers and uses grouped report submissions where implemented.',
    'Inventory and readiness: aggregate demand, compare On Hand, perform one availability pass, save required additions and deduplicate lot-hold removal. Detail entry may start for a ready lot; final order submission still waits for all preparation.',
    'Session ownership: independent browser contexts isolate concurrent work. The optional inventory third session begins only after the third distinct new lot is discovered. Session lifecycle and background order-hold release remain orchestration responsibilities, not feature-generation behavior.',
    'Result propagation: later processes use acknowledged current order/load identifiers, never recording sample numbers. A standalone process instead requires operator-supplied existing records at the correct business stage.',
    'Report dependencies: obtain real matching F4981 inputs after Freight Update; acknowledge Allocation before starting Preference; gate final domestic-print submission on Invoice Edit acknowledgement and closure; run Sales Update after the invoice submissions.',
    'Concurrency and cleanup: overlap only independent work and await all started operations, including failure paths. Keep Batch Versions open only where the chain owns its reuse; do not reuse old criteria.',
    'Transaction safety: destination-specific checks establish acknowledgement. Retry bounded navigation reads or permitted read-only inquiries, never an uncertain business submission. A failed test does not roll back JDE changes.',
    'Evidence boundaries: report acknowledgement is not background-job completion; Confirm Load return is not a verified final status; prepared stock is initial On Hand plus acknowledged additions, not a fresh measurement.',
])
heading('1.4 Turning a Playwright recording into a supported process', 2)
paragraph('A recording is evidence of screens, fields and actions for one observed path. It does not establish every business prerequisite, warning path, concurrency rule or successful-save condition. AI-assisted authoring can draft the missing files, but that is implementation work requiring review and validation, not deterministic feature-to-workflow generation.')
steps([
    'Identify the process, required existing records, input sources, destination forms and expected acknowledgement. Resolve business rules not established by the recording against the existing workflow and operator requirements.',
    'Keep the original recording under the matching numbered process. Replace sample order/load values with runtime inputs or returned workflow results; keep active program IDs and versions in 48.config.ts.',
    'Implement or extend the matching page using the four shared foundation modules and shared loading/message handlers. Add explicit completion checks and preserve no-replay behavior.',
    'Write business-readable feature scenarios and matching step definitions. Keep page actions reusable by the tagged TypeScript entry points.',
    'Integrate the process into batch.ts or freight_reports.ts as appropriate, preserving data associations, session ownership, prerequisite gates and failure cleanup. Add a standalone tagged entry point only when its required inputs and dependencies are defined.',
    'Run type checking and relevant simulated regressions. Review live command discovery and validate against JDE only as authorized; a recording or generated file alone is not proof of correct execution.',
])

heading('2. Shared foundations and transition handling', newpage=True)
table(['Foundation', 'Important responsibilities'], [
    ['form.ts', 'JdeForm for iframe forms; JdePopupForm/DataBrowserForm for popup pages; BatchReport for version selection, literal criteria and output transitions; verify_report_field for normalized labels.'],
    ['grid.ts', 'JdeGrid discovers semantic column indexes, reveals virtualized columns, activates cells and commits field-exit validation. Row IDs identify business records rather than incidental DOM position.'],
    ['locators.ts', 'Centralized DOM contracts, frame selectors, progress indicators and process-specific selector groups.'],
    ['session.ts', 'JdeSession authentication and isolated third-session lifecycle. Secondary/third credential pairs can fall back to primary credentials while retaining isolated browser contexts.'],
], [2200, 7160])
steps([
    'Use shared loading checks before/after actions. Shell and application indicators are checked together and rechecked until idle.',
    'Use form_field for header fields when QBE fields expose the same accessible name. It excludes names beginning with qbe.',
    'Use check_action for inquiries that stay on the current form; use action_and_continue or submit_and_continue with a destination-specific predicate for transitions and saves.',
    'Read JDE issue counts and details. Real errors abort. Warning confirmations are bounded by the original issue budget; acknowledgement does not permit unlimited retries.',
    'Once completion succeeds, never submit again. A temporarily unreadable navigation snapshot is retried as a read, not recovered by replaying a transaction.',
])
paragraph('Navigation interruptions', 'Heading2')
paragraph('jde_messages.ts handles bounded read recovery when execution contexts are destroyed or frames detach. Confirm Load and report snapshots also tolerate document replacement. Trailer/Seal’s application_closed check returns “not yet confirmed” for recognized navigation interruptions and lets the bounded destination poll read again. Unrelated script failures and closed-browser errors remain failures.')
paragraph('Sales-header template transitions use normalized visible #form_heading or #jde_form_title text and the Close control. Cached hidden titles must not block destination recognition. Closing templates must reach detail entry; it is not another header submission.')
paragraph('Hold Code capture reads visibility and value atomically in one browser evaluation. Separate visibility/value calls could wait on a field removed during header navigation and prevent the destination check from running. Only recognized navigation reads are retried; real hold warnings still require a captured code.')

heading('3. Session coordination and performance', newpage=True)
table(['Phase', 'Main session', 'Secondary / optional third'], [
    ['Startup / stock', 'login and start sales header entry', 'Login; one availability pass; adjustments if needed; remove required holds'],
    ['Detail entry', 'Enter ready lots as their stock and hold conditions are acknowledged', 'Release readiness per lot; continue remaining preparation'],
    ['Order save / holds', 'Wait for full preparation before final order save; release captured order holds', 'Password lookup only after inventory/hold work completes'],
    ['Load processing', 'Acknowledgment, build, approve, trailer/seal, picks, load confirmation', 'Idle after owned hold applications close'],
    ['Freight', 'Freight Update, then Allocation after source inputs are read', 'F4981 lookup; Preference starts after Allocation acknowledgement'],
    ['Invoices', 'Prepare domestic printing, then await edit acknowledgement before final submit', 'Run Invoice Edit; close secondary Batch Versions when acknowledged'],
    ['Finish', 'Sales Update and main Batch Versions closure', 'Owned session cleanup; await all started work even on failure'],
], [1550, 3910, 3900])
paragraph('The temporary third session starts only after discovery of more than two distinct new item/branch/lot combinations during the initial availability inquiry. Repeated locations, existing held lots and quantity shortfalls do not count toward that threshold. Its login overlaps remaining inquiry/creation; unique holds are split across secondary and third sessions only after inventory work. The third session closes after its batch, including cleanup on failure.')
paragraph('Readiness does not remove the final preparation barrier. A successful hold save releases the relevant lot’s locations only after additions are saved. Failures propagate to waiters; password lookup cannot use a page while hold removal is active.')
heading('3.1 Batch Versions reuse', 2)
paragraph('In the full workflow, main keeps Batch Versions open for 10 → 11 → 14 → 15; secondary reuses it for 12 → 13. Main closes after Sales Update and secondary after Invoice Edit. Step 04 closes because subsequent steps use different applications. Standalone reports and standalone invoice groups close by default. ReportChainOptions.keep_batch_versions_open controls the chained behavior.')
paragraph('Every report replaces Program ID and Version, performs the query and verifies the live values. Data selection is rebuilt for that report; earlier literals are not cached. Logs show reuse/closure and elapsed milliseconds. Four intermediate close/relaunch pairs are avoided, but server responses, validations and required dependencies still consume time. The code does not yet provide uniform internal-action timing for all 15 steps.')

heading('4. Configuration, setup and test data', newpage=True)
steps(['Install the locked project dependencies from the repository root with npm ci.', 'Install the Chromium browser used by the root project with npx playwright install chromium.', 'Configure the local .env with the JDE URL and authorized credentials, or supply environment variables. Preserve any existing .env; do not put passwords in features or workbook cells.', 'Select the workbook and case selection; verify the case-sensitive worksheet contracts below.', 'Check TypeScript, then local regressions. Choose a live command only after its order/load prerequisites are satisfied.'])
code('npm ci\nnpx playwright install chromium\nnpm run typecheck')
table(['Setting', 'Use'], [
    ['JDE_URL', 'Target environment login URL; defaults to the recorded development URL when not set.'],
    ['JDE_USER_ID / JDE_PASSWORD', 'Required primary login pair.'],
    ['JDE_SECONDARY_USER_ID / JDE_SECONDARY_PASSWORD', 'Optional complete pair; both blank reuse primary credentials.'],
    ['JDE_THIRD_USER_ID / JDE_THIRD_PASSWORD', 'Optional complete pair for the temporary isolated session.'],
    ['OTC48_EXCEL_FILE', 'Workbook path; default tests/otc/48/sales_order_entry.xlsx. Explicit relative paths resolve from the working directory.'],
    ['OTC48_TEST_NO', 'Single-case join key, default 1, used by standalone readers. Full workflow selection uses OTC48_TEST_NOS.'],
    ['OTC48_TEST_NOS / OTC48_TEST_DATE / OTC48_TEST_DATE_COLUMN', 'Full-workflow case selection: TestNo list or all (default), optional date filter and date column (default RequestedDate). Preview with npm run test_selection.'],
    ['OTC48_LOAD_ACCEPTED_DATE', 'Optional MM/DD/YYYY acceptance date; otherwise today in Asia/Kolkata.'],
], [4300, 5060])
paragraph('The root configuration loads .env when present. An .env.example template is not present in this checkout; use the setting tables and source input readers for supported names. Browser contexts are isolated even when the same user credentials are reused. login diagnostic text redacts credential values and masks form inputs in its screenshot.')
heading('4.1 Workbook contract', 2)
table(['Sheet', 'Columns and cardinality'], [
    ['Header', 'Exactly one selected row: TestNo, BranchPlant, SoldTo, ShipTo, CustomerPO, RequestedDate, VehicleType, ModeOfTrn, CarrierNumber.'],
    ['Detail', 'At least one selected row: TestNo, LineNo, QuantityOrdered, UnitOfMeasure, ItemNumber, Location, LotNumber; UnitPrice is optional.'],
    ['Others', 'The general reader retains matching rows. Trailer/Seal specifically requires exactly one selected row containing TestNo, VehicleID and SealNumber. VehicleID maps to Trailer ID.'],
], [1800, 7560])
bullets(['Sheet names and column labels are case sensitive. Blank identifiers and missing columns fail validation.', 'LineNo must be a unique positive integer; detail rows are sorted by LineNo. QuantityOrdered must be positive.', 'UnitPrice may be blank to keep JDE defaults; explicit zero is preserved. Negative or invalid prices fail.', 'Formatted text preserves identifier presentation and leading zeros. Do not replace an identifier with a numeric conversion.', 'Promised delivery date comes from JDE OrderDate + 14 calendar days, not RequestedDate or the workstation’s current date. Invalid calendar dates are rejected.'])

heading('5. Workflow test-case guide', newpage=True)
paragraph('The following 15 case specifications explain the numbered business processes implemented by the complete @workflow test. They are not 15 separate independently runnable tests. Some standalone entry points combine processes, while processes 11 and 12 are currently workflow-only under the root runner.')
paragraph('Common preconditions: valid selected workbook data; authorized JDE environment access; configured applications/versions available; required inquiry rows and business prerequisites exist. All cases use shared loading/message handling. Expected outcomes distinguish accepted submissions from independently verified business status.')
paragraph('Data flow', 'Heading2')
code('Workbook / TestNo → stock preparation + order header\nOrder number → holds → acknowledgment → shipment → load number\nLoad → approval → trailer/seal → order picks → load confirmation\nShip To + load → R4981 → F4981 first matching order row\nF4981 flags + order → allocation → preference\nOrder → Invoice Edit || domestic-print preparation\nInvoice Edit acknowledged → domestic-print submission → Sales Update')
table(['Step', 'Program / version', 'Session'], [
    ['01–03', 'P41202 / P4114 / P4108; P42101 ODC0002; P42090 / P43070 ODC0001', 'Main + secondary; conditional third'],
    ['04–06', 'R5542565A ODC0001; P4915 ODC0012; P4960 ODC0012', 'Main'],
    ['07–09', 'P5549380 ODC0001; P4205 ODC0002; P4960 ODC0002', 'Main'],
    ['10–12', 'R4981 ODC0001; R554982A ODC0002; R554981A SCH0001', 'Main / main / secondary'],
    ['13–15', 'R5542INV ODCTST01; R55425653 ODC0001; R42800 ODC0001', 'Secondary / main / main'],
], [1300, 5750, 2310])

cases = [
('01', 'Sessions and lot preparation', 'P41202, P4114, P4108; versions use JDE defaults', 'Main, secondary; conditional third', 'Validated Header/Detail demand and configured login pairs.',
 ['Start isolated sessions and overlap main login/header work with secondary inventory work.', 'Aggregate repeated item/branch/lot/location demand; reject mixed units for the same inventory identity.', 'Read initial On Hand and Lot Status Code in one P41202 pass; blank On Hand is zero.', 'Create/adjust only shortfalls in P4114, grouping documents by branch and committing each populated row via the following blank row.', 'Remove held existing/new lot holds once per item/branch/lot in P4108; acknowledge W4108C Location Lot Status Update if shown.'],
 ['Available is not the stock comparison column. Held lots require release even if stock is sufficient.', 'Readiness uses initial On Hand plus acknowledged additions; there is no second availability pass.', 'Third-session threshold and cleanup rules in section 3 apply; the full barrier remains before order submission.'],
 'npm run sessions', 'src/pages/otc/48/03_hold_process.ts; src/utils/lot_preparation.ts, lot_availability.ts, inventory_adjustment.ts, lot_hold_removal.ts'),
('02', 'Sales Order Entry', 'P42101 / ODC0002', 'Main', 'Header, sorted Detail rows; inventory readiness callbacks.',
 ['Open Add and enter Sold To, Ship To, Customer PO, branch and RequestedDate.', 'Save the header, confirm reported permitted warnings, recognize and close templates when displayed.', 'Read OrderDate and calculate promised delivery as OrderDate + 14 calendar days.', 'Enter detail quantities, U/M, item, optional price and location; wait for lot readiness before lot/date fields.', 'Wait for full preparation, submit once with bounded warnings, capture the new order and hold codes, cancel the following blank order and close.'],
 ['Success requires a changed nonblank Previous Order Number, not merely a visible field.', 'Captured hold codes feed the password/release handoff; a template transition is not another order save.', 'Input validation preserves explicit zero price and leading-zero identifiers.'],
 'npm run sales', 'src/pages/otc/48/02_sales_order_entry.ts'),
('03', 'Order hold lookup and release', 'P42090; P43070 / ODC0001', 'Secondary lookup; main release', 'Current order, captured hold codes and Header BranchPlant; stock/hold preparation finished.',
 ['Queue lookup of each captured hold code and branch in secondary while main can continue safe work.', 'Find and activate the matching record, open its password and read the unmasked value.', 'Return to the hold inquiry and close the owned password application after lookups.', 'Use the retrieved password to release each order hold in main.', 'Verify tracked release outcomes and close the release application.'],
 ['Do not print password values in diagnostic logs or use a page concurrently with lot hold removal.', 'Standalone release requires the configured existing order and hold; lookup-only does not release an order.', 'A preparation/lookup failure must propagate before dependent release.'],
 'npm run hold_password / npm run hold_release', 'src/pages/otc/48/03_hold_process.ts'),
('04', 'Print sales order acknowledgment', 'R5542565A / ODC0001 via bv', 'Main', 'Current sales order after required holds are released.',
 ['Open Batch Versions and query the configured program/version.', 'Select its version and enable Data Selection.', 'Replace the recorded order-number literal with the current order.', 'Submit through the configured output/printer screens.', 'Require return to Batch Versions and close before switching to load building.'],
 ['Order scoping uses the current workflow number, not recording examples.', 'Outcome is acknowledgment submission; it is not proof of a printed physical document or completed background job.'],
 'npm run print_ack', 'src/pages/otc/48/04_print_ack.ts'),
('05', 'Load Build', 'P4915 / ODC0012', 'Main', 'Current order; Header VehicleType, ModeOfTrn and CarrierNumber.',
 ['Find shipments for the current order and capture a returned shipment.', 'Open Work with Loads and the load header.', 'Enter configured vehicle type, transport mode and carrier.', 'Capture the newly built load number and select its shipment records.', 'Submit once, return to Work with Loads and close owned forms.'],
 ['The returned load number is passed to approval, trailer/seal, confirmation and freight steps.', 'Do not reuse a sample order/load from a recording.'],
 'npm run test_load (builds and approves)', 'src/pages/otc/48/05_load_build.ts'),
('06', 'Tender, accept and approve load', 'P4960 / ODC0012', 'Main', 'New load; valid configured acceptance date or today in Asia/Kolkata.',
 ['Filter and select the current load using its semantic Load Number column.', 'Tender the selected load.', 'Accept its tender with the valid Date Accepted.', 'Submit the approval action once.', 'Close the application and retain the submitted result.'],
 ['Approval and Confirm Load use different P4960 versions.', 'Result records approval submission rather than inventing an independently verified final status code.'],
 'npm run test_load (includes this after build)', 'src/pages/otc/48/06_approve_load.ts'),
('07', 'Trailer and seal', 'P5549380 / ODC0001', 'Main', 'Approved load; Others.VehicleID and Others.SealNumber.',
 ['Open Add and wait for the Seals Revision title and OK control.', 'Fill the current Load Number and Trailer ID using header fields excluding QBE controls.', 'Enter the seal in the unique recorded grid editor and commit its field exit.', 'Submit OK once and recognize inquiry, blank entry or application exit.', 'Close the application when required and verify its controls disappear.'],
 ['A visible Trailer ID alone does not prove entry readiness because inquiry exposes the same field.', 'Document replacement during application-closure reads is retried as a read; no save replay.', 'Other script errors and JDE errors remain fatal.'],
 'npm run test_trailer_seal', 'src/pages/otc/48/07_trailer_seal.ts'),
('08', 'Pick Confirm', 'P4205 / ODC0002; order type S1', 'Main', 'Current order after trailer/seal processing.',
 ['Filter current Order Number and configured Order Type on every Find.', 'Open a returned group with Select.', 'Select all fetched confirmation lines and verify row checkboxes.', 'Submit OK with destination/message checks, then Find again.', 'Continue until an explicit empty result, then close.'],
 ['No hardcoded three-pass loop; configured safety cap is 100 batches.', 'Header checkbox names can switch between Select all fetched records and Clear all fetched records.', 'Missing or unsettled rows are not completion; already confirmed groups must not be resubmitted.'],
 'npm run pick_confirm', 'src/pages/otc/48/08_pick_confirm.ts'),
('09', 'Confirm Load', 'P4960 / ODC0002', 'Main', 'Current load after all pending picks are confirmed.',
 ['Select (new) query, filter the load and verify its sole returned row.', 'Use Row > Confirm Load.', 'Read stable heading/control snapshots and advance OK only after an acknowledged form transition.', 'Select all fetched lines when present; after loading and a stable enabled form, an empty confirmation grid can continue without selection.', 'Recognize return to inquiry, refresh Find once, close and report confirmation submission.'],
 ['At most 10 confirmation forms; an immediate unacknowledged repeat is blocked.', 'Exactly one Invalid Version error may be acknowledged once per submission sequence only on active confirmation forms. Mixed, other, persistent and inquiry errors stop.', 'Returning to an earlier form identity is valid after intervening acknowledged transitions. Empty rows do not establish final business status.'],
 'npm run confirm_load', 'src/pages/otc/48/09_confirm_load.ts'),
('10', 'Freight Update and source readiness', 'R4981 / ODC0001; Data Browser F4981', 'Main report; secondary lookup', 'Header ShipTo, current load and order.',
 ['Set Freight Update criterion 1 to Ship To and criterion 3 to the load.', 'Submit the report and retain Batch Versions for the full chain.', 'Open one owned F4981 inquiry in idle secondary and filter current order.', 'If explicitly empty, refresh only Find every 3 seconds for up to 120 seconds; never submit R4981 again.', 'Read the first matching row’s BP, OF and Original Order Type before closing owned popups.'],
 ['Verify the row Order Number; a missing column differs from a valid blank value.', 'Resolve all semantic column indexes before virtual scrolling; log source heading/index/value mapping.', 'Timeout directs the operator to R4981 job status/output. Report acknowledgement alone is not asynchronous completion.'],
 'npm run freight_update (report only; lookup belongs to full workflow)', 'src/pages/otc/48/10_freight_update.ts; 11_allocate_freight_to_revenue_business_unit.ts'),
('11', 'Allocate freight to revenue business unit', 'R554982A / ODC0002', 'Main', 'Verified F4981 first-row inputs for the current order.',
 ['Reuse or open Batch Versions and verify program/version.', 'Bind criteria 1–3 by selected F4981 field aliases: BLPB, OVFH and ODCT, regardless of row order.', 'Select criterion 4 uniquely by F4981/DOCO label and discovered option index.', 'Write source literals, preserving valid blank flags/type and remaining version defaults.', 'Submit and wait for the acknowledged Batch Versions destination before Preference can begin.'],
 ['Grid BP maps to BLPB; OF to OVFH; Orig Do Ty to ODCT. Or Ty and OV are different fields.', 'Duplicate option value 9 is not a field identifier. Missing or ambiguous fields stop submission.', 'In the full chain Batch Versions remains open for domestic printing.'],
 'Included in npm test; no independent root tag entry point', 'src/pages/otc/48/11_allocate_freight_to_revenue_business_unit.ts; src/workflows/otc/48/freight_reports.ts'),
('12', 'Update preference on billable freight', 'R554981A / SCH0001', 'Secondary', 'Current order; successful Allocation submission acknowledgement.',
 ['Wait for Allocation’s acknowledged return before starting this report.', 'Query the configured program/version.', 'Resolve criterion 6 uniquely by F4211/DOCO.', 'Replace its order literal, preserving other defaults.', 'Submit and retain Batch Versions for Invoice Edit in the full chain.'],
 ['Do not submit after Allocation failure.', 'Independent contexts are required; a main/secondary pair sharing one context is rejected.'],
 'Included in npm test; no independent root tag entry point', 'src/pages/otc/48/12_update_preference_on_billable_freight.ts; src/workflows/otc/48/freight_reports.ts'),
('13', 'Invoice Edit', 'R5542INV / ODCTST01', 'Secondary', 'Current order; freight reports acknowledged.',
 ['Start Invoice Edit alongside main-session print preparation.', 'Resolve the fourth order operand by descriptive heading and DOCO alias when present.', 'Set equality and the current order literal.', 'Advance Data Selection/output dialogs only by stable form identity, within the six-form cap.', 'Require submission acknowledgement and close secondary Batch Versions to release printing.'],
 ['Never guess option value 9; ambiguous fields stop.', 'The printing gate waits for UI submission acknowledgement and closure, not background job completion.', 'Both started invoice tasks are awaited on success or failure.'],
 'npm run invoice_edit', 'src/pages/otc/48/13_invoice_edit.ts; src/workflows/otc/48/freight_reports.ts'),
('14', 'Print Invoice Domestic', 'R55425653 / ODC0001', 'Main', 'Current order; successful Invoice Edit acknowledgement required before final submit.',
 ['Prepare the report in main concurrently with Invoice Edit.', 'Verify the original fourth order clause before changing defaults.', 'Select only recorded criterion 3; unlock it through Advanced and delete it once.', 'Verify the order clause shifted from 4 to 3 and replace its literal; preserve other defaults.', 'Wait at prepared output for Invoice Edit acknowledgement/closure, then submit once.'],
 ['Print failure still waits for started secondary work before teardown. Edit failure prevents final print submission.', 'Full workflow leaves Batch Versions open for Sales Update; standalone invoice groups close both applications.', 'The print_invoice_domestic command includes Invoice Edit rather than bypassing its dependency.'],
 'npm run invoice_reports / npm run print_invoice_domestic', 'src/pages/otc/48/14_print_invoice_domestic.ts; src/workflows/otc/48/freight_reports.ts'),
('15', 'Sales Update', 'R42800 / ODC0001', 'Main', 'Current order; both invoice submissions acknowledged.',
 ['Reuse main Batch Versions and query the configured report/version.', 'Recognize locked criterion selectors 4 and 5 even before operand editors exist.', 'Unlock only those defaults through Advanced, reselect and delete once.', 'Verify original criterion 6 shifts to 4 and replace its order literal.', 'Advance recorded output forms by stable identity within the six-form cap; acknowledge submission and close main Batch Versions.'],
 ['Use the recorded header-menu Submit action; do not replace it with a fixed sequence of OK clicks.', 'Result proves accepted submission, not successful completion of the background Sales Update job.'],
 'npm run sales_update', 'src/pages/otc/48/15_sales_update.ts'),
]
for number, title, program, session, inputs, actions, checks, command, sources in cases:
    heading('TC-OTC48-%s | %s' % (number, title), newpage=True)
    table(['Case field', 'Specification'], [('Program / version', program), ('Session', session), ('Inputs / prerequisites', inputs), ('Execution', command)], [2200, 7160])
    heading('Actions', 2)
    steps(actions)
    heading('Expected outcomes and controls', 2)
    bullets(checks)
    paragraph('Implementation reference', 'Heading2')
    paragraph(sources, 'Small')
    paragraph('Traceability: matching numbered feature, page and step files exist for this process, except session setup uses shared session handling and inventory preparation is coordinated by the hold page. Original workflow recordings are numbered 03–15 under scripts/original_recordings/otc/48; shared inventory recordings are under scripts/original_recordings/utils.', 'Small')

heading('6. Live test catalog and commands', newpage=True)
paragraph('%d executable live tests were discovered in the root workflow file. Run commands from the project root. These commands can change JDE business data; an existing-order command requires the appropriate business stage, not merely a numeric identifier. Running npm test again creates a new workflow order; it is not a resume operation.' % len(live))
commands = [
('npm test', '@workflow', 'Full 15-step batch flow; creates orders/loads for selected workbook cases.'),
('npm run test_selection', '@selection', 'Preview selected Excel cases without JDE transactions.'),
('npm run login', '@login', 'Authentication/dashboard check; no sales order creation.'),
('npm run sessions', '@sessions', 'Stock/session readiness; may create inventory adjustments or remove holds. Third session is conditional despite the historical test title.'),
('npm run sales', '@sales', 'Order creation with inventory preparation and password lookup; does not continue through the full load/report sequence.'),
('npm run hold_password', '@hold_password', 'OTC48_HOLD_CODE; branch override or selected Header BranchPlant.'),
('npm run hold_release', '@hold_release', 'OTC48_HOLD_ORDER_NUMBER, OTC48_HOLD_CODE; branch override or Header.'),
('npm run print_ack', '@print_ack', 'OTC48_ACK_ORDER_NUMBER.'),
('npm run test_load', '@load_process', 'OTC48_LOAD_ORDER_NUMBER; Header load inputs; builds and approves a load.'),
('npm run test_trailer_seal', '@trailer_seal', 'OTC48_TRAILER_LOAD_NUMBER; selected Others.VehicleID and SealNumber.'),
('npm run pick_confirm', '@pick_confirm', 'OTC48_PICK_ORDER_NUMBER; configured order type.'),
('npm run confirm_load', '@confirm_load', 'OTC48_CONFIRM_LOAD_NUMBER; prerequisite picks/business state ready.'),
('npm run freight_update', '@freight_update', 'OTC48_FREIGHT_LOAD_NUMBER; ShipTo from selected Header.'),
('npm run invoice_edit', '@invoice_edit', 'OTC48_INVOICE_ORDER_NUMBER; independent secondary login.'),
('npm run invoice_reports', '@invoice_reports', 'OTC48_INVOICE_ORDER_NUMBER; edit/print pair in isolated contexts.'),
('npm run print_invoice_domestic', '@print_invoice_domestic', 'Same edit/print test as invoice_reports; not an independent print-only path.'),
('npm run sales_update', '@sales_update', 'OTC48_SALES_UPDATE_ORDER_NUMBER; earlier prerequisites ready.'),
]
table(['Command', 'Tag', 'Inputs / scope'], commands, [2450, 2200, 4710])
paragraph('Allocation and Preference currently have page/feature/step implementations but no independently tagged tests in the root workflow file. There is also no separate root @approve_load test: test_load combines build and approval. Scripts test:dry, test:smoke and test:jde are not configured. TAGS and WORKERS environment variables are not explicitly read by this runner; use Playwright flags when selecting tests or setting workers.')
heading('6.1 Recommended validation order', 2)
code('npm run typecheck\nnpx playwright test --config tests/regression/playwright.config.ts\nnpm run login\nnpm test')
paragraph('For a targeted code change, first run the relevant simulated suite. Example: npx playwright test --config tests/regression/playwright.config.ts trailer_seal.spec.ts --workers 1. For discovery only, use npx playwright test --list or append --list to the regression command. Discovery does not execute transactions.')
paragraph('PowerShell environment example', 'Heading2')
code("$env:OTC48_TEST_NO = '1'\n$env:OTC48_INVOICE_ORDER_NUMBER = '<existing-ready-order>'\nnpm run invoice_reports")
paragraph('Replace placeholders with appropriate existing records. Do not copy order numbers from recordings. Worker concurrency runs separate tests; it does not increase the sessions inside one workflow and can create competing live transactions if applied indiscriminately.')

heading('6.2 Runtime inputs for a particular process', 2)
paragraph('Runtime inputs are already supported through environment variables read when a standalone command starts. The runner does not currently provide an interactive process menu or automatically prompt for missing inputs. The following PowerShell examples add terminal prompts without changing .env or the feature files; they are live submission commands, not previews.')
paragraph('Process 10 only: supply an existing load; select the Excel case supplying Header.ShipTo. The command logs in and submits Freight Update; it does not first create an order or load.')
code('$env:OTC48_FREIGHT_LOAD_NUMBER = Read-Host "Enter existing load number"\n$env:OTC48_TEST_NO = Read-Host "Enter Excel test number for Ship To"\nnpm run freight_update')
paragraph('Process 15 only: supply an existing sales order whose prerequisite processes are ready.')
code('$env:OTC48_SALES_UPDATE_ORDER_NUMBER = Read-Host "Enter existing sales order number"\nnpm run sales_update')
paragraph('PowerShell environment values are inherited by the launched runner and take precedence over matching .env values. They remain in that terminal session until changed or removed. To clear the example inputs after use:')
code('Remove-Item Env:OTC48_FREIGHT_LOAD_NUMBER -ErrorAction SilentlyContinue\nRemove-Item Env:OTC48_TEST_NO -ErrorAction SilentlyContinue\nRemove-Item Env:OTC48_SALES_UPDATE_ORDER_NUMBER -ErrorAction SilentlyContinue')
table(['Execution mode', 'Input and dependency contract'], [
    ['Full workflow', 'Select workbook cases; created order/load results flow between processes. Running it again is a new run, not a checkpoint resume.'],
    ['Standalone process', 'Supply the existing identifier and any required workbook fields. Selection skips unrelated earlier processes, but the record must already satisfy business prerequisites.'],
    ['Standalone process group', 'Required dependencies remain. print_invoice_domestic executes the Invoice Edit/print pair; test_load builds and approves a load.'],
    ['Interactive launcher (not implemented)', 'Could ask for a process and only its required inputs, validate them and launch its existing tagged test through the root config. No such menu or new command is introduced here.'],
], [2700, 6660])
paragraph('Do not assume an arbitrary feature step can run independently. Steps that read current workflow state require that state to have been created or explicitly supplied through a supported standalone entry point. Processes 11 and 12 currently have no standalone root command. Runtime input support and BDD test generation are separate capabilities.')

heading('7. Timeouts, outputs and troubleshooting', newpage=True)
table(['Control', 'Current value / behavior'], [
    ['Full workflow deadline', '900,000 ms (15 minutes) multiplied by the number of selected cases, set on the @workflow test.'],
    ['Root default test deadline', '600,000 ms (10 minutes), applicable unless overridden.'],
    ['Root expect default', '15,000 ms; explicit business checks may override it.'],
    ['Shared loading wait', '60,000 ms with aggregated shell/application checks.'],
    ['Shared transition result wait', '45,000 ms; acknowledged warning destination wait 15,000 ms.'],
    ['F4981 readiness', '120,000 ms with 3,000 ms refresh cadence after explicit empty results. Individual query operations have their own bounded waits.'],
    ['Confirmation/report caps', 'Pick Confirm: 100 batches; Confirm Load: 10 forms; Invoice Edit and Sales Update: 6 output forms.'],
], [3300, 6060])
paragraph('Increasing a whole-test deadline prevents premature failure but does not speed up JDE. Multiple sessions overlap only independent work. Inventory changes, server response times and warnings vary between runs. Report elapsed times include preparation and dependency waits and cannot simply be summed when reports overlap.')
table(['Artifact / command', 'Purpose'], [
    ['playwright-report/; npx playwright show-report', 'Root HTML report for test outcomes, steps and attachments. Root reporters are list and HTML, not Cucumber JSON.'],
    ['test_results/live/<run-id>/…/trace.zip; npx playwright show-trace <path>', 'Retained failure trace in a unique live-run directory, separate from simulated tests. Workers inherit the run ID. Use the exact trace path from the failure log.'],
    ['error-context.md / diagnostic attachments', 'Available failure context; additional screenshots/details are attached for selected readiness/login failures, not guaranteed for every failing action.'],
    ['Business result JSON attachments', 'Order/load, stock preparation, confirmation and report submission records where the test attaches them.'],
    ['Regression output', 'tests/regression/playwright.config.ts uses list reporting and test_results/regression output; it does not share live transactions or the root test matcher.'],
], [3700, 5660])
table(['Symptom', 'Interpretation and next action'], [
    ['All actions logged but test failed', 'Check overall timeout or cleanup errors. A completed UI action does not reverse a test timeout and a failed test does not roll back JDE transactions.'],
    ['Template screen timeout', 'Inspect visible form title and Close control, warning acknowledgement and detail destination. Never repeat header save just because navigation was delayed.'],
    ['Execution context destroyed', 'Document replacement interrupted a read. Only recognized navigation reads retry within bounded checks; inspect unrelated script/browser failures normally.'],
    ['No submission response within 30 seconds', 'The browser did not observe the required JDE POST response. Diagnostics identify the action, matching request count and observed network failure without logging payloads. A sent request has an unknown business outcome; check server/network availability and the record before resubmitting.'],
    ['F4981 No records found', 'Wait/refresh the scoped inquiry; inspect R4981 job status/output if no rows arrive. Do not fabricate blank flags or repeat the report.'],
    ['Invalid Version', 'Fatal except the narrowly scoped single-error Confirm Load allowance. Persistent or mixed errors remain failures.'],
    ['Wrong or ambiguous criterion', 'Review active version/personalization and semantic labels/table aliases. Never substitute an option value such as 9 or a different field.'],
    ['ENOENT while closing a context or saving a trace', 'A trace artifact disappeared during cleanup; business actions may already have completed. Unique live-run directories prevent shared-output cleanup collisions. Check external deletion/filesystem interference if it persists; do not suppress cleanup errors or resubmit business actions.'],
], [2850, 6510])

heading('8. Regression coverage and maintenance', newpage=True)
paragraph('Local regressions use browser fixtures or simulated operations instead of JDE transactions. They exercise code behavior, including failures, and do not establish that a live JDE version or job is healthy. The following suite summary and complete case appendix are generated from Playwright discovery for this repository snapshot.')
summaries = {
 'approve_load.spec.ts': 'Load tender/accept/approval flow and invalid acceptance dates.',
 'confirm_load.spec.ts': 'Form identity, warnings, error allowance boundaries, navigation interruptions, late inquiry, cycles, delayed/empty lines and guarded submission.',
 'data_browser.spec.ts': 'Isolated Data Browser setup and lifecycle behavior.',
 'fastpath.spec.ts': 'Application readiness and guarded launch behavior.',
 'freight.spec.ts': 'Report criteria, version reuse, allocation-before-preference gates, F4981 aliases/blanks/readiness and owned popup cleanup.',
 'invoice_reports.spec.ts': 'Concurrent preparation, edit-before-print gate, errors, ambiguous criteria, JDE markup and Batch Versions lifecycle.',
 'jde_messages.spec.ts': 'JDE issue parsing, errors, warnings, bounded confirmations and destination behavior.',
 'jde_navigation.spec.ts': 'Transient navigation-safe reads and strict handling of unrelated failures.',
 'load_build_excel.spec.ts': 'Workbook load inputs and validation.',
 'load_build_selection.spec.ts': 'Current-order shipment selection and load assignment.',
 'loading.spec.ts': 'Aggregated loaders, replacements and readiness waits.',
 'lot_availability.spec.ts': 'On Hand/lot-status reading, dependencies, reusable inquiry and scoped queries.',
 'lot_inventory_actions.spec.ts': 'Inventory adjustment rows/documents and lot hold-save destinations.',
 'lot_preparation.spec.ts': 'Demand aggregation, shortfalls, decimal quantities, hold deduplication and readiness.',
 'pick_confirm.spec.ts': 'Pending-group iteration, selection, explicit empty completion and repeat guards.',
 'sales_order_details.spec.ts': 'Excel detail mapping and grid-entry rules.',
 'sales_order_header.spec.ts': 'Direct/template header destinations, warnings, hidden titles and non-heading JDE title markup.',
 'sales_order_submit.spec.ts': 'Changed nonblank previous-order completion and safe warning handling.',
 'sales_update.spec.ts': 'Recorded clause unlock/delete, shifted order criterion, output acknowledgements and fatal errors.',
 'session_preparation.spec.ts': 'login overlap, conditional third session, unique new-lot threshold, failure propagation and cleanup.',
 'submission_response.spec.ts': 'Successful responses, HTTP failures, pending responses and actions without a matching request; no automatic submission replay.',
 'trailer_seal.spec.ts': 'Others workbook validation, revision readiness, post-save destinations, navigation reads and no duplicate saves.',
}
table(['Suite', 'Cases', 'Coverage focus'], [(name, len(items), summaries.get(name, 'See complete discovered titles in Appendix B.')) for name, items in sorted(suite_groups.items())], [3150, 650, 5560])
heading('8.1 Extension rules', 2)
bullets(['Read AGENTS.md before making changes. Keep src/common restricted to its four foundation modules; place OTC-specific logic in pages/workflows.', 'Add active application IDs and versions to the step-ordered config. Add a matching numbered page, feature, step and recording for a new process.', 'Use current order/load identifiers from returned results. Verify selected rows and semantic fields before changing literals.', 'Reuse shared loaders and message checks with an explicit completion predicate. Preserve warning budgets and no-replay rules.', 'Add a meaningful local regression for new navigation/destination/error behavior. Run typecheck and relevant suites before live validation.', 'Keep .env and credential values out of shared artifacts. Treat business traces and workbook data as environment-sensitive.', 'Regenerate this document with python docs/generate_technical_documentation.py after changes. The generator uses Python standard libraries and Playwright --list only.'])

heading('8.2 AI-assisted maintenance: implemented healer workflow', 2)
paragraph('The project provides a custom maintenance agent in .github/agents/otc48_healer.agent.md and a regression validation harness in scripts/healer/check.cjs. This is an agent-assisted development workflow, not automatic live recovery. The agent diagnoses evidence and proposes code edits; the npm command only runs and checks simulated tests. No AI API key or new package is required by the harness. An AI-capable editor/agent supplies the model separately.')
paragraph('In VS Code with custom-agent support, choose otc48Healer and provide the failing test, local evidence path and relevant simulated suite. Example request: Diagnose the supplied trailer/seal failure, preserve all business assertions, propose a minimal fix, and validate with npm run heal_check -- trailer_seal.spec.ts. In other editors, explicitly provide the agent instruction file as task context; editor discovery itself is not verified by command-line validation.')
code('npm run heal_test\nnpm run heal_check -- healer_demo.spec.ts\nnpm run heal_check -- trailer_seal.spec.ts\nnpm run heal_check -- --all\nnpm run typecheck')
paragraph('Use --all to check all available simulated regression suites, not to execute the live 15-step workflow. This mode continues after individual failures and has a 30-minute overall deadline; targeted checks stop at the first failure and have a two-minute deadline. Both modes use one worker, no retries and the same strict acceptance rules. Passing regressions does not establish complete coverage of every live business path.')
table(['Control', 'Implemented behavior / boundary'], [
    ['Explicit simulated scope', 'Accepts one existing basename directly inside tests/regression or --all; rejects live paths, traversal and extra CLI flags. Always uses the simulated regression config, one worker, no retries, forbid-only and a bounded run.'],
    ['Evidence and acceptance', 'Writes JSON results, validation summary and retained failure traces under test_results/healer/<unique-id>. Rejects zero tests, skips, expected failures, retries, test/runner errors and missing reports.'],
    ['Credential handling', 'Removes inherited JDE/OTC48 environment inputs and Playwright test/reporter overrides from the child process. Does not load .env through the regression config. This is not a network or OS sandbox; inspect simulated suites before running and never add live access to them.'],
    ['Agent repair policy', 'At most three repair attempts; no live replay, skip/fixme, weakened assertions, arbitrary delay increases or business-submit retries. Preserve page ownership, warning budgets, session barriers and acknowledgement checks. Leave a reviewable diff and unresolved defects visible.'],
    ['Demonstrated repair', 'A local HTML demo failed on obsolete #save-v1 while the snapshot showed Submit and zero submissions. The locator was changed to exact button role/name. The destination, exactly-one-submission and removed-button assertions remained unchanged. The agent-assisted repair is not performed autonomously by heal_check.'],
])
paragraph('The stock Playwright healer describes rerunning failing steps and can mark broken functionality as skipped. This custom workflow deliberately uses stricter project instructions and result checks. Do not replace it with an unrestricted run-all agent or overwrite it during stock agent generation. Official reference: https://playwright.dev/docs/test-agents')
paragraph('Validation of the harness and local demo does not prove that arbitrary future repairs preserve business behavior, that an editor loaded the agent, or that live JDE succeeded. Review proposed changes; resolve uncertain business outcomes before any separately authorized live rerun.')

heading('Appendix A. Exact live test titles', newpage=True)
for idx, case in enumerate(live, 1):
    tags = next((tags for title, tags in live_meta if title == case['title']), 'See source')
    paragraph('LIVE-%02d | %s' % (idx, case['title']), 'Heading2')
    paragraph('Tags: %s | Source: tests/otc/48/%s:%d' % (tags, case['file'], case['line']), 'Small')
paragraph('Counts and line numbers are discovery metadata, not evidence of passing execution. A changed source file can move line numbers without changing a test’s business meaning.', 'Callout')

heading('Appendix B. Complete local regression case catalog', newpage=True)
paragraph('Each entry below is a concrete discovered case, including scenarios expanded from loops. Negative cases pass when the expected failure or guard is correctly observed; “error” in a scenario name does not mean the suite is failing.')
counter = 0
for name, items in sorted(suite_groups.items()):
    heading('%s (%d cases)' % (name, len(items)), 2)
    for case in items:
        counter += 1
        paragraph('REG-%03d  %s  [line %d]' % (counter, case['title'], case['line']), 'Catalog')

heading('Appendix C. Source references and glossary', newpage=True)
table(['Source', 'Use'], [
    ['AGENTS.md', 'Project-specific engineering rules and active behavioral contracts.'],
    ['package.json / package-lock.json / tsconfig.json', 'Commands, dependency declarations/lock and strict TypeScript compiler scope.'],
    ['playwright.config.ts / tests/regression/playwright.config.ts', 'Separate live and simulated test discovery/output configuration.'],
    ['src/config/otc/48.config.ts / src/utils/excel_reader.ts / root live tests', 'Supported input names and active application/version/limit configuration; local .env supplies private values.'],
    ['tests/otc/48/00_otc48_full_workflow.test.ts', 'Executable live case definitions, order of work and attachments.'],
    ['src/features/otc/48/ / src/steps/ / src/pages/otc/48/', 'Business-readable specifications, step mapping and UI/business implementation.'],
    ['src/common/ / src/utils/ / src/workflows/otc/48/', 'Reusable foundations, shared operations and coordination.'],
    ['scripts/original_recordings/', 'Original recorded interactions; sample identifiers are not production test inputs.'],
], [4750, 4610])
table(['Term', 'Meaning in this project'], [
    ['OTC48', 'The implemented order-to-cash workflow family and its current 15-process sequence.'],
    ['QBE', 'Query By Example grid filters; distinct from header entry fields.'],
    ['Batch Versions / bv', 'JDE application used to choose report program/version and data selection.'],
    ['On Hand', 'Inventory quantity used for shortfall comparison; Available is not used for adjustments.'],
    ['Browser context', 'Isolated cookies/session state; multiple contexts can run within one Playwright test worker.'],
    ['Submission acknowledged', 'The required UI destination was reached after submission. This is not independent background-job verification.'],
    ['Regression test', 'A simulated local check that protects existing behavior when code changes.'],
    ['TestNo', 'Workbook join key selecting one Header with its Detail/Others records.'],
], [2900, 6460])

# Fill a stable, clickable contents list after all chapter bookmarks exist.
for title, target in contents:
    if title == 'Contents' or title.startswith('TC-'):
        continue
    p = sub(toc_content, 'p')
    sub(sub(p, 'pPr'), 'pStyle', {'val': 'TOCEntry'})
    link = sub(p, 'hyperlink', {'anchor': target})
    rr = sub(link, 'r')
    sub(sub(rr, 'rPr'), 'color', {'val': '007F86'})
    sub(rr, 't', text=title)
paragraph('Business cases TC-OTC48-01 through TC-OTC48-15 follow section 5 in process order.', 'Small', toc_content)

sect = sub(body, 'sectPr')
header_ref = sub(sect, 'headerReference', {'type': 'default'})
header_ref.set('{%s}id' % R, 'rHeader')
footer_ref = sub(sect, 'footerReference', {'type': 'default'})
footer_ref.set('{%s}id' % R, 'rFooter')
sub(sect, 'pgSz', {'w': 12240, 'h': 15840})
sub(sect, 'pgMar', {'top': 1000, 'bottom': 1000, 'left': 1440, 'right': 1440, 'header': 450, 'footer': 450})

styles = node('styles')
defaults = sub(styles, 'docDefaults')
rp = sub(sub(defaults, 'rPrDefault'), 'rPr')
sub(rp, 'rFonts', {'ascii': 'Calibri', 'hAnsi': 'Calibri', 'eastAsia': 'Calibri'})
sub(rp, 'sz', {'val': 21})
sub(rp, 'color', {'val': '253746'})
sub(sub(sub(defaults, 'pPrDefault'), 'pPr'), 'spacing', {'after': 105, 'line': 265, 'lineRule': 'auto'})
specs = {
 'Normal': (21, '253746', False), 'Title': (64, '15354B', True), 'Subtitle': (26, '527080', False),
 'Eyebrow': (22, '008A90', True), 'Heading1': (34, '15354B', True), 'Heading2': (25, '007F86', True),
 'Small': (18, '526575', False), 'TableText': (18, '253746', False), 'TableHeader': (18, 'FFFFFF', True),
 'Bullet': (21, '253746', False), 'Code': (18, '15354B', False), 'Callout': (21, '005D65', True),
 'Catalog': (18, '253746', False), 'TOCEntry': (22, '007F86', False), 'Spacer': (4, 'FFFFFF', False),
}
for name, (size, color, bold) in specs.items():
    st = sub(styles, 'style', {'type': 'paragraph', 'styleId': name})
    sub(st, 'name', {'val': name})
    if name != 'Normal':
        sub(st, 'basedOn', {'val': 'Normal'})
    pp = sub(st, 'pPr')
    spacing = {'after': 80 if name in ['TableText', 'Catalog', 'Code'] else 130}
    if name.startswith('Heading'):
        spacing = {'before': 200, 'after': 110}
    sub(pp, 'spacing', spacing)
    if name.startswith('Heading'):
        sub(pp, 'keepNext')
        sub(pp, 'outlineLvl', {'val': int(name[-1]) - 1})
    if name in ['TableHeader', 'Title', 'Subtitle', 'Eyebrow']:
        sub(pp, 'keepNext')
    if name == 'Bullet':
        sub(pp, 'ind', {'left': 210, 'hanging': 210})
    if name == 'Code':
        sub(pp, 'shd', {'fill': 'EDF4F7'})
    rp = sub(st, 'rPr')
    sub(rp, 'sz', {'val': size})
    sub(rp, 'color', {'val': color})
    if bold:
        sub(rp, 'b')
    if name == 'Code':
        sub(rp, 'rFonts', {'ascii': 'Consolas', 'hAnsi': 'Consolas'})

header = node('hdr')
paragraph('OTC48  /  TECHNICAL HANDBOOK', 'Small', header)
footer = node('ftr')
fp = paragraph('Repository documentation  •  Page ', 'Small', footer)
sub(fp, 'fldSimple', {'instr': 'PAGE'})
paragraph('Generated ' + date + ' | Submission acknowledgement is not background job completion.', 'Small', footer)

def xml(el):
    return E.tostring(el, encoding='utf-8', xml_declaration=True)

rels_ns = 'http://schemas.openxmlformats.org/package/2006/relationships'
def relationships(entries):
    root = E.Element('Relationships', {'xmlns': rels_ns})
    for ident, kind, target in entries:
        E.SubElement(root, 'Relationship', {'Id': ident, 'Type': kind, 'Target': target})
    return xml(root)

ct = E.Element('Types', {'xmlns': 'http://schemas.openxmlformats.org/package/2006/content-types'})
for extension, content in [('rels', 'application/vnd.openxmlformats-package.relationships+xml'), ('xml', 'application/xml')]:
    E.SubElement(ct, 'Default', {'Extension': extension, 'ContentType': content})
for name, kind in [('document', 'document.main'), ('styles', 'styles'), ('header1', 'header'), ('footer1', 'footer')]:
    E.SubElement(ct, 'Override', {'PartName': '/word/%s.xml' % name, 'ContentType': 'application/vnd.openxmlformats-officedocument.wordprocessingml.%s+xml' % kind})
E.SubElement(ct, 'Override', {'PartName': '/docProps/core.xml', 'ContentType': 'application/vnd.openxmlformats-package.core-properties+xml'})
core = E.Element('cp:coreProperties', {'xmlns:cp': 'http://schemas.openxmlformats.org/package/2006/metadata/core-properties', 'xmlns:dc': 'http://purl.org/dc/elements/1.1/', 'xmlns:dcterms': 'http://purl.org/dc/terms/', 'xmlns:xsi': 'http://www.w3.org/2001/XMLSchema-instance'})
E.SubElement(core, 'dc:title').text = 'OTC48 JDE Automation - Technical Documentation'
E.SubElement(core, 'dc:creator').text = 'OTC Playwright Automation Project'
E.SubElement(core, 'dc:description').text = 'Architecture, operations, 15 workflow process cases and executable live/regression catalogs.'
E.SubElement(core, 'dcterms:created', {'xsi:type': 'dcterms:W3CDTF'}).text = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
base = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/'
with zipfile.ZipFile(OUT, 'w', zipfile.ZIP_DEFLATED) as archive:
    for name, data in {
        '[Content_Types].xml': xml(ct),
        '_rels/.rels': relationships([('rDoc', base + 'officeDocument', 'word/document.xml'), ('rCore', 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', 'docProps/core.xml')]),
        'word/document.xml': xml(document), 'word/styles.xml': xml(styles),
        'word/header1.xml': xml(header), 'word/footer1.xml': xml(footer),
        'word/_rels/document.xml.rels': relationships([('rStyles', base + 'styles', 'styles.xml'), ('rHeader', base + 'header', 'header1.xml'), ('rFooter', base + 'footer', 'footer1.xml')]),
        'docProps/core.xml': xml(core),
    }.items():
        archive.writestr(name, data)

# Structural checks: parse all XML, check bookmarks, source catalog and case coverage.
with zipfile.ZipFile(OUT) as archive:
    assert archive.testzip() is None
    for name in archive.namelist():
        if name.endswith(('.xml', '.rels')):
            E.fromstring(archive.read(name))
    root = E.fromstring(archive.read('word/document.xml'))
    targets = {el.get('{%s}name' % W) for el in root.iter('{%s}bookmarkStart' % W)}
    assert all(el.get('{%s}anchor' % W) in targets for el in root.iter('{%s}hyperlink' % W))
    text = '\n'.join(el.text or '' for el in root.iter('{%s}t' % W))
    assert all('TC-OTC48-%02d' % i in text for i in range(1, 16))
    assert all(case['title'] in text for case in live + regression)
    assert counter == len(regression)
print('Created:', OUT)
print('Coverage: 15 business processes; %d live tests; %d regression cases in %d suites.' % (len(live), len(regression), len(suite_groups)))
print('Validated OOXML package, XML parts, navigation links and complete case coverage.')
