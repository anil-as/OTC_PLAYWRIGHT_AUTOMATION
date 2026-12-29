# File role: Defines the OTC48 BDD scenarios and tags in 06_approve_load.feature.

@approve_load
Feature: 06 - Approve a load
  Approval uses the current case's load and configured acceptance date.

  Scenario: Tender, accept and submit approval
    Given I have a configured existing load for approval
    And I am logged into JD Edwards
    When I open the current load for approval in the main session
    And I tender the current load
    And I accept the current load tender using the configured acceptance date
    And I submit approval for the current load
    Then the approval action is submitted for the current load
