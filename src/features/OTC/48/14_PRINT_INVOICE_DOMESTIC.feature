@print-invoice-domestic
Feature: 14 - Print Invoice Domestic
  # Prepare main and secondary together; gate main's final submission on edit acknowledgement.
  Scenario: Prepare domestic printing alongside Invoice Edit
    When I prepare domestic printing alongside Invoice Edit and submit it after acknowledgement
    Then the Invoice Edit submission is acknowledged
    And the Print Invoice Domestic submission is acknowledged

  Scenario: Print the selected order list after all Invoice Edit acknowledgements
    Given multiple selected workflow cases have acknowledged order and load numbers
    When I print one domestic invoice order list after all selected Invoice Edit acknowledgements
    Then domestic invoice printing is acknowledged for the complete selected order list
