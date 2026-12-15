Feature: JD Edwards login and browser sessions

  Scenario: Log into the main JDE session
    Given I am logged into JD Edwards
    Then the main JDE dashboard is displayed
    And JDE has finished loading

  Scenario: Prepare lot stock and isolated sessions before sales order entry
    Given the main and secondary sessions are ready with lot stock prepared and third-session hold removal available
    Then the workflow sessions are isolated and ready for their processes
    And all selected Excel lots have sufficient On Hand stock before sales entry
    And the temporary third session is closed after lot preparation
    And I close the hold applications using their Close buttons
    And I close the secondary and third JDE sessions



