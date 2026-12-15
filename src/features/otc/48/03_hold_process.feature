Feature: Hold password lookup and sales order hold release

  Scenario: Find the password for a configured hold code and branch plant
    Given I have a configured hold code and branch plant for password lookup
    And the main and secondary sessions are ready with lot stock prepared and third-session hold removal available
    When I look up the configured hold password in the secondary session
    Then the retrieved hold password is available for release
    And I close the hold applications using their Close buttons
    And I close the secondary and third JDE sessions

  Scenario: Release a configured existing order hold with the password from the secondary session
    Given I have a configured existing order, hold code and branch plant for hold release
    And the main and secondary sessions are ready with lot stock prepared and third-session hold removal available
    When I look up the configured hold password in the secondary session
    And I release the configured order hold in the main session using the retrieved password
    Then the configured order hold is verified as released
    And I close the hold applications using their Close buttons
    And I close the secondary and third JDE sessions


