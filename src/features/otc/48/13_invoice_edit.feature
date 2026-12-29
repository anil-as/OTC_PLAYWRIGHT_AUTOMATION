# File role: Defines the OTC48 BDD scenarios and tags in 13_invoice_edit.feature.

@invoice_edit
Feature: 13 - Submit Invoice Edit
  Use the current order or complete selected order list.
  Submission acknowledgement and application closure release the domestic-print gate.
  The workflow does not claim that the background Invoice Edit job has completed.

  Scenario: Submit Invoice Edit for one order
    Given the current order and isolated report sessions are ready
    When I submit Invoice Edit for the current order in the secondary session
    Then the Invoice Edit submission is acknowledged

  Scenario: Submit one Invoice Edit report for multiple cases
    Given multiple selected workflow cases have acknowledged order numbers
    When I submit one Invoice Edit order list in the secondary session and close after acknowledgement
    Then Invoice Edit is acknowledged for the complete selected order list and its application is closed
