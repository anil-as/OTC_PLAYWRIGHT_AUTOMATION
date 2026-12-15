Feature: Print the sales order acknowledgment

  Scenario: Submit an acknowledgment for a configured existing sales order
    Given I have a configured existing sales order for acknowledgment printing
    And I am logged into JD Edwards
    When I open Batch Versions in the main session
    And I select the configured acknowledgment program and version
    And I enable Data Selection and submit the selected acknowledgment version
    And I set the acknowledgment order-number literal to the current sales order
    And I submit the acknowledgment using the configured printer settings
    Then the acknowledgment is submitted for the current sales order
    And I close Batch Versions using its Close button

  Scenario: Print acknowledgments together when multiple test cases are selected
    Given multiple selected workflow cases have acknowledged order and load numbers
    When I print acknowledgments for all selected orders using List of Values when needed
    Then acknowledgment submission covers every selected order
