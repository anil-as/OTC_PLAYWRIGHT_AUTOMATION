# File role: Defines the OTC48 BDD scenarios and tags in 00_otc48_workflow.feature.

@otc48
Feature: 00 - Execute the OTC 48 workflow
  The root Playwright tests execute this specification through the TypeScript workflows.
  Process features describe each operation; their file order does not schedule execution.
  Excel TestNo selection and process selection are separate choices.

  @workflow
  Scenario: Execute the complete workflow for selected Excel cases
    Given all selected Excel cases have valid sales, load, trailer and seal inputs
    When the full workflow runs processes 01 through 15
    Then each case retains its own created order and load numbers
    And each process completes its required case barrier before the next process
    And report submissions follow the allocation and invoice acknowledgement gates

  @selected_processes
  Scenario: Execute selected processes for multiple Excel test numbers
    Given one or more Excel cases and processes 02 through 15 are selected
    And each case has existing order, load and hold inputs where creation is skipped
    And non-sales process details are supplied explicitly for each selected case
    When the selected-process workflow runs
    Then selected processes execute in process-number order for every selected case
    And newly created identifiers are passed only to later processes of the same case
    And required sessions are created and cleaned up by the workflow

  @selected_processes @print_invoice_domestic
  Scenario: Include Invoice Edit when domestic printing is selected
    Given domestic printing is selected for valid order inputs
    When the selected-process plan is validated
    Then process 13 Invoice Edit is included before process 14 can submit
    And printing waits for Invoice Edit acknowledgement and application closure

  @workflow
  Scenario: Group compatible reports for multiple cases in the full workflow
    Given multiple selected cases have acknowledged order and load numbers
    When the full workflow reaches its report stages
    Then acknowledgments use the selected order list
    And Freight Update groups loads by Excel Ship To
    And allocation groups orders by BP, OF and Original Order Type
    And invoice reports and Sales Update use the complete selected order list

  @workflow @selected_processes
  Scenario: Stop dependent work after a failure
    Given a workflow operation fails or has an unknown submission outcome
    When the workflow stops
    Then dependent submissions do not start
    And already-started work is awaited before session teardown
    And captured order and load mappings are retained without claiming final business status
