@sales-update
Feature: 15 - Sales Update
  # Run in main after Invoice Edit and Print Invoice Domestic are acknowledged.
  Scenario: Submit Sales Update for the current order
    When I submit Sales Update for the current order in the main session
    Then the Sales Update submission is acknowledged
