@freight-update
Feature: 10 - Freight Update
  # Continues the current order/load; root Playwright workflow is the executable entry point.
  Scenario: Submit Freight Update using Excel Ship To and the current load
    When I submit Freight Update for the current load and Excel Ship To
    Then the Freight Update submission is acknowledged
