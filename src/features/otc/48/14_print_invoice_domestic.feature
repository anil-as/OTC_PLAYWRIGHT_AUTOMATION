# File role: Defines the OTC48 BDD scenarios and tags in 14_print_invoice_domestic.feature.

@print_invoice_domestic
Feature: 14 - Submit domestic invoice printing
  Main-session printing preparation overlaps secondary-session Invoice Edit.
  Final printing waits for successful Invoice Edit acknowledgement and application closure.
  An Invoice Edit failure prevents printing submission.

  Scenario: Prepare printing alongside Invoice Edit for one order
    Given the current order and isolated report sessions are ready
    When I prepare domestic printing alongside Invoice Edit and submit it after acknowledgement
    Then the Invoice Edit submission is acknowledged
    And the Print Invoice Domestic submission is acknowledged

  Scenario: Submit one domestic print report for multiple cases
    Given multiple selected workflow cases have acknowledged order numbers
    When I print one domestic invoice order list after all selected Invoice Edit acknowledgements
    Then domestic invoice printing is acknowledged for the complete selected order list
