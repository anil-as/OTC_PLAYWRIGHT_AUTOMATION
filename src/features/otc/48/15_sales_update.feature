# File role: Defines the OTC48 BDD scenarios and tags in 15_sales_update.feature.

@sales_update
Feature: 15 - Submit Sales Update
  The full workflow reaches this process after Invoice Edit and domestic printing are acknowledged.
  Selected-process execution can use explicitly supplied existing order numbers.
  Sales Update closes main-session Batch Versions after submission acknowledgement.
  Background job completion is not verified by this acknowledgement.

  Scenario: Submit Sales Update after domestic printing
    Given domestic printing is acknowledged for the current order
    When I submit Sales Update for the current order in the main session
    Then the Sales Update submission is acknowledged

  Scenario: Submit Sales Update for the selected order list
    Given multiple selected workflow cases have acknowledged order numbers
    When I submit Sales Update for the selected order list after domestic printing acknowledgement
    Then Sales Update is acknowledged for the complete selected order list
