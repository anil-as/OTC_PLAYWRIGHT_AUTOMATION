@billable-freight-preference
Feature: 12 - Update preference on billable freight
  # The full workflow starts this process after process 11's submission is acknowledged.
  Scenario: Submit billable freight preference for the current order
    When I update preference on billable freight in the secondary session
    Then the billable freight preference submission is acknowledged
