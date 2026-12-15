@confirm_load
Feature: Confirm the current load

  Scenario: Confirm a load and return to the main dashboard
    Given I have a configured existing load for confirmation
    And I am logged into JD Edwards
    When I confirm the current load in the main session
    Then the load confirmation is submitted and its application is closed
    And the main JDE dashboard is displayed
