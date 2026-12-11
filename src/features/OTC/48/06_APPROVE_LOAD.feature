@approve-load
Feature: 06 - Approve Load
  Scenario: Tender, accept and approve an existing load
    Given I have a configured existing load for approval
    And I am logged into JD Edwards
    When I open the current load for approval in the main session
    And I tender the current load
    And I accept the current load tender using the configured acceptance date
    And I submit approval for the current load
    Then the approval action is submitted for the current load
    And I close the load approval application
    And the main JDE dashboard is displayed
