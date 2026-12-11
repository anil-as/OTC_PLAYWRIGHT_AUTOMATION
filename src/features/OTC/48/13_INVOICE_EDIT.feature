@invoice-edit
Feature: 13 - Invoice Edit
  Scenario: Submit Invoice Edit for the current order
    When I submit Invoice Edit for the current order in the secondary session
    Then the Invoice Edit submission is acknowledged
