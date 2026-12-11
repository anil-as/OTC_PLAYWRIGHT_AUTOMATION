@allocate-freight
Feature: 11 - Allocate freight to the revenue business unit
  # After the one F4981 lookup, process 11 submits in main before process 12 starts in secondary.
  Scenario: Allocate freight for the current order
    When I read the first F4981 row for the current order in the secondary session
    And I allocate freight to the revenue business unit in the main session
    Then the freight allocation submission is acknowledged
