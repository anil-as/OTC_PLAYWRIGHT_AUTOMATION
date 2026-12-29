# File role: Defines the OTC48 BDD scenarios and tags in 01_jde_login_sessions.feature.

@sessions
Feature: 01 - Prepare JD Edwards sessions
  Sessions are isolated and owned by the workflow.
  Lot preparation uses one availability pass across the selected Excel cases.
  A temporary third inventory session starts only after discovering a third distinct new item/branch/lot combination.
  Main-session detail entry may continue as each required lot becomes ready.

  @login
  Scenario: Sign in to the main session
    Given I am logged into JD Edwards
    Then the main JDE dashboard is displayed
    And JDE has finished loading

  Scenario: Prepare inventory and isolated sessions
    Given inventory preparation and isolated sessions are ready
    Then the workflow sessions are isolated and ready for their processes
    And prepared inventory covers the selected demand and required lot holds are cleared
    And any temporary inventory session is closed after preparation
