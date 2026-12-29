# File role: Defines the OTC48 BDD scenarios and tags in 12_update_preference_on_billable_freight.feature.

@billable_freight_preference
Feature: 12 - Update preference on billable freight
  The full workflow starts this process only after all allocation submissions are acknowledged.
  Selected-process execution can use explicitly supplied existing order numbers.
  Batch Versions stays open for Invoice Edit in the full report chain.

  Scenario: Submit preference after freight allocation
    Given freight allocation is acknowledged for the current order
    When I update preference on billable freight in the secondary session
    Then the billable freight preference submission is acknowledged
