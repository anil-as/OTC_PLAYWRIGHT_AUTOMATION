# Business-flow reference. Current npm scripts run the TypeScript workflow directly;
# editing this file does not regenerate tests automatically.
Feature: OTC 48 workflow
  Log into JD Edwards and enter a sales order using the selected Excel test data.

  Scenario: Execute the OTC 48 workflow
    Given I am logged into JD Edwards
    When I complete Sales Order Entry using the Excel test data
