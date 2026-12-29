# File role: Defines the OTC48 BDD scenarios and tags in 09_confirm_load.feature.

@confirm_load
Feature: 09 - Submit load confirmation
  Confirmation follows readable form transitions rather than a fixed number of OK clicks.
  Only the recorded, form-scoped Invalid Version exception may be acknowledged.
  Returning to inquiry acknowledges the sequence; it does not verify a final load status.

  Scenario: Submit confirmation for the current load
    Given I have a configured existing load for confirmation
    And I am logged into JD Edwards
    When I confirm the current load in the main session
    Then the load confirmation is submitted and its application is closed
    And the main JDE dashboard is displayed
