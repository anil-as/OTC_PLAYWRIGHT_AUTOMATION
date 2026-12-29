# File role: Defines the OTC48 BDD scenarios and tags in 05_load_build.feature.

@load_build
Feature: 05 - Build a load
  Each selected case uses its own current order and Excel load inputs.
  The standalone load command also performs approval; the full workflow separates stages 05 and 06.

  Scenario: Build a load for an existing order
    Given I have a configured existing sales order for load building
    And I load and validate Load Build inputs from the selected Excel header
    And I am logged into JD Edwards
    When I build a load for the current sales order in the main session
    Then a load number is recorded for the current sales order
