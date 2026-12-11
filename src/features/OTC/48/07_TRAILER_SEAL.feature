@trailer-seal
Feature: Add trailer and seal information

  Scenario: Add Excel trailer and seal data to an existing load
    Given I have a configured existing load for trailer and seal information
    And I load and validate the trailer and seal inputs
    And I am logged into JD Edwards
    When I add trailer and seal information for the current load in the main session
    Then the trailer and seal save is submitted for the current load
