@invoice_edit
Feature: 13 - Invoice Edit
  # Multiple selected cases use one fourth-criterion order list; one case retains a single literal.
  Scenario: Submit Invoice Edit for the current order
    When I submit Invoice Edit for the current order in the secondary session
    Then the Invoice Edit submission is acknowledged

  Scenario: Edit invoices for all selected orders in one report submission
    Given multiple selected workflow cases have acknowledged order and load numbers
    When I submit one Invoice Edit order list in the secondary session and close after acknowledgement
    Then Invoice Edit is acknowledged for the complete selected order list and its application is closed
