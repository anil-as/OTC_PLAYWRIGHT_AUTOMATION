@allocate-freight
Feature: 11 - Allocate freight to the revenue business unit
  # After the one F4981 lookup, process 11 submits in main before process 12 starts in secondary.
  Scenario: Allocate freight for the current order
    When I read the first F4981 row for the current order in the secondary session
    And I allocate freight to the revenue business unit in the main session
    Then the freight allocation submission is acknowledged

  Scenario: Allocate selected orders with compatible F4981 flags and original types
    Given multiple selected workflow cases have acknowledged order and load numbers
    When I read F4981 for all selected orders in one secondary inquiry
    And I allocate freight using order lists grouped by BP OF and Original Order Type
    Then all grouped freight allocation submissions are acknowledged
