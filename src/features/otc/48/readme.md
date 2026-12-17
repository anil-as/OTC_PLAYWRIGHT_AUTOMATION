# OTC 48 feature specifications

The root `playwright.config.ts` runs tagged TypeScript tests in
`tests/otc/48/00_otc48_full_workflow.test.ts`. It does not run `bddgen` or execute
these feature files. Feature tags are specification metadata; npm commands use
the tags on TypeScript tests. No feature inherits runtime state from another file.

`00_otc48_workflow.feature` describes orchestration contracts, including selection,
multiple cases, dependencies and failure handling. Its scenarios map to the
TypeScript workflows and regression/API coverage below; they are not new BDD
entry points. Numbered process files describe individual capabilities. Existing
process adapters in `src/steps` are optional, and their prerequisites must be
provided explicitly before they can run. This cleanup does not enable a second
execution engine or change the live workflow.

Run `npm run feature_check` to validate Gherkin syntax, snake_case tags, process
numbering and exact optional process-step bindings. CI runs this check without
importing the adapters or connecting to JDE. The orchestration specification is
explicitly checked as documentation, with execution coverage mapped below.

## Execution and traceability

| Contract | Execution authority | Simulated coverage |
| --- | --- | --- |
| Full workflow and per-case order/load association | `src/workflows/otc/48/batch.ts` | `workflow_batch.spec.ts`, `workflow_summary.spec.ts` |
| Selected processes in number order; per-case existing identifiers; process 14 includes 13 | `run_selection.ts`, `selected_processes.ts` in the same workflow folder | `tests/api/run_selection.test.cjs`, `local_desktop.spec.ts` |
| Excel test-number lists, ranges, dates and validation before execution | `src/utils/excel_reader.ts` | `workflow_batch.spec.ts`, `workbook_screen.spec.ts` |
| Allocation-before-preference and Invoice Edit-before-print gates | `src/workflows/otc/48/freight_reports.ts` | `freight.spec.ts`, `invoice_reports.spec.ts`, `workflow_batch.spec.ts` |
| Grouped order/load report criteria | Numbered report pages and `freight_reports.ts` | `report_lists.spec.ts` |
| Unknown outcomes do not cause repeated submissions | `src/common/form.ts`, `src/utils/jde_messages.ts` | `submission_response.spec.ts`, `jde_messages.spec.ts` |

Process features 01 through 15 map to their matching numbered page and step
files. Session setup is shared. Process 02 covers sales entry only; the full
sequence belongs in 00. The runtime continues to own cleanup, session isolation,
loading checks and submission guards.

## Full workflow versus selected processes

`npm test` selects `@workflow`. The full batch aggregates inventory demand across
selected cases, processes cases within each stage, overlaps acknowledged order
hold release where supported, and groups compatible report inputs. Main detail
entry can progress per ready lot, but final sales submission retains the complete
preparation barrier.

The Run screen's individual-process mode selects `@selected_processes` in the
root runner. The validated plan runs selected process numbers across the selected
cases. Each case supplies its own existing order/load/hold input when creation
is omitted. Selected load building also requires explicit vehicle type, mode and
carrier; trailer/seal entry requires explicit trailer and seal values; Freight
Update requires explicit Ship To; standalone hold release requires its branch.
The Run screen requests only the required fields in a process-input dialog,
separately for each selected case. These inputs are not read from Excel defaults.
New identifiers stay with that case. This mode does not automatically
resume a failed run or infer whether a previous uncertain save succeeded.
It currently runs most selected operations per case; the full workflow's report
batching should not be inferred for this mode. Process 14 includes coordinated
Invoice Edit and printing for the same order.

Standalone npm commands also use the root runner. Some cover a group rather than
one numbered process: `test_load` selects `@load_process` (build and approve),
and `print_invoice_domestic` selects coordinated Invoice Edit and printing.
Feature tags `@load_build`, `@approve_load`, `@allocate_freight` and
`@billable_freight_preference` do not create standalone commands.

## Writing rules

- Use numbered process names and snake_case tags consistently.
- State starting conditions with Given, business actions with When, and
  observable results with Then. Use feature descriptions for invariant rules.
- Keep UI selectors, field-editor mechanics, polling and lifecycle cleanup in
  pages and workflows. Preserve business gates in the specification.
- Do not repeat a scenario for every Excel TestNo. Workbook selection provides
  runtime cases; use separate scenarios for materially different behavior.
- Say submission acknowledgement when that is the evidence. Do not claim
  asynchronous job completion or a final load status without verification.
- Keep process wording aligned with its optional step adapter. Changing these
  files alone does not add or execute CI scenarios; update actual tests when
  changing runtime behavior or adding coverage.
