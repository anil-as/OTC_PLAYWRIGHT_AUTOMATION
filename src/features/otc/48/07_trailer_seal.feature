# File role: Defines the OTC48 BDD scenarios and tags in 07_trailer_seal.feature.

@trailer_seal
Feature: 07 - Save trailer and seal information
  Each selected case uses its own current load and matching Excel Others row.
  Entry starts only after the Seals Revision form is ready.

  Scenario: Save Excel trailer and seal data for a load
    Given I have a configured existing load for trailer and seal information
    And I load and validate the trailer and seal inputs
    And I am logged into JD Edwards
    When I add trailer and seal information for the current load in the main session
    Then the trailer and seal save is submitted for the current load
