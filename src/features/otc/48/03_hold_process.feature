# File role: Defines the OTC48 BDD scenarios and tags in 03_hold_process.feature.

@hold_process
Feature: 03 - Release sales order holds
  A hold password belongs to its hold code and branch.
  The workflow owns session cleanup and waits for required inventory preparation
  before password lookup. Multiple-case release can overlap later sales entry,
  but all required releases must finish before acknowledgment printing.

  @hold_password
  Scenario: Retrieve a password for a configured hold
    Given I have a configured hold code and branch plant for password lookup
    And inventory preparation and isolated sessions are ready
    When I look up the configured hold password in the secondary session
    Then the retrieved hold password is available for release

  @hold_release
  Scenario: Release a hold on an existing order
    Given I have a configured existing order, hold code and branch plant for hold release
    And inventory preparation and isolated sessions are ready
    When I look up the configured hold password in the secondary session
    And I release the configured order hold in the main session using the retrieved password
    Then the configured order hold is verified as released
