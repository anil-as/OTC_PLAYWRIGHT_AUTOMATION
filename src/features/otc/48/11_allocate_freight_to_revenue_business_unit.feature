# File role: Defines the OTC48 BDD scenarios and tags in 11_allocate_freight_to_revenue_business_unit.feature.

@allocate_freight
Feature: 11 - Allocate freight to the revenue business unit
  F4981 is read in the secondary session for each current order.
  A matching row supplies BP, OF and Original Order Type, including valid blank values.
  Explicit empty results permit bounded read-only refreshes without resubmitting Freight Update.
  Every allocation must be acknowledged before the full workflow starts preference updates.

  Scenario: Allocate freight for one order
    Given the current order and isolated report sessions are ready
    When I read the first F4981 row for the current order in the secondary session
    And I allocate freight to the revenue business unit in the main session
    Then the freight allocation submission is acknowledged

  Scenario: Group orders with compatible freight inputs
    Given multiple selected workflow cases have acknowledged order numbers
    When I read F4981 for all selected orders in one secondary inquiry
    And I allocate freight using order lists grouped by BP OF and Original Order Type
    Then all grouped freight allocation submissions are acknowledged
