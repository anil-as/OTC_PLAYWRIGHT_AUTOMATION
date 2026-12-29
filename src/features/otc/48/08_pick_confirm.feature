# File role: Defines the OTC48 BDD scenarios and tags in 08_pick_confirm.feature.

@pick_confirm
Feature: 08 - Confirm pending picks
  Each query filters the current order and configured order type.
  A returned group is submitted once; another query discovers any remaining groups.

  Scenario: Confirm every pending group for an order
    Given I have a configured existing sales order for pick confirmation
    And I am logged into JD Edwards
    When I confirm pending picks for the current sales order until Find returns no records
    Then all picks for the current sales order are confirmed and the application is closed
    And the main JDE dashboard is displayed
