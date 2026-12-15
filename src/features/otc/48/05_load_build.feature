@load-build
Feature: 05 - Load Build
  Scenario: Build a load for an existing sales order
    Given I have a configured existing sales order for load building
    And I load and validate Load Build inputs from the selected Excel header
    And I am logged into JD Edwards
    When I build a load for the current sales order in the main session
    Then a load number is recorded for the current sales order
