# File role: Defines the OTC48 BDD scenarios and tags in 04_print_ack.feature.

@print_ack
Feature: 04 - Submit sales order acknowledgments
  The full workflow reaches this process after required order holds are released.
  Submission acknowledgement does not establish background report completion.

  Scenario: Submit an acknowledgment for an existing order
    Given I have a configured existing sales order for acknowledgment printing
    And I am logged into JD Edwards
    When I open Batch Versions in the main session
    And I select the configured acknowledgment program and version
    And I enable Data Selection and submit the selected acknowledgment version
    And I set the acknowledgment order-number literal to the current sales order
    And I submit the acknowledgment using the configured printer settings
    Then the acknowledgment is submitted for the current sales order

  Scenario: Submit acknowledgments for multiple selected cases
    Given multiple selected workflow cases have acknowledged order numbers
    When I print acknowledgments for all selected orders using List of Values when needed
    Then acknowledgment submission covers every selected order
