@sales_update
Feature: 15 - Sales Update
  # Run in main after Invoice Edit and Print Invoice Domestic are acknowledged.
  Scenario: Submit Sales Update for the current order
    When I submit Sales Update for the current order in the main session
    Then the Sales Update submission is acknowledged

  Scenario: Submit Sales Update once for the selected order list
    Given multiple selected workflow cases have acknowledged order and load numbers
    When I submit Sales Update for the selected order list after domestic printing acknowledgement
    Then Sales Update is acknowledged for the complete selected order list
