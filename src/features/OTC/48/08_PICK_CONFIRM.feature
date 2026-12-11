@pick-confirm
Feature: Confirm picked lines for the current sales order

  Scenario: Confirm every pending group and verify no remaining records
    Given I have a configured existing sales order for pick confirmation
    And I am logged into JD Edwards
    When I confirm pending picks for the current sales order until Find returns no records
    Then all picks for the current sales order are confirmed and the application is closed
    And the main JDE dashboard is displayed
