@print-invoice-domestic
Feature: 14 - Print Invoice Domestic
  # Prepare main and secondary together; gate main's final submission on edit acknowledgement.
  Scenario: Prepare domestic printing alongside Invoice Edit
    When I prepare domestic printing alongside Invoice Edit and submit it after acknowledgement
    Then the Invoice Edit submission is acknowledged
    And the Print Invoice Domestic submission is acknowledged
