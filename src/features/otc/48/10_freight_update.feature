# File role: Defines the OTC48 BDD scenarios and tags in 10_freight_update.feature.

@freight_update
Feature: 10 - Submit Freight Update
  Use the current case's load and Excel Ship To.
  In the full report chain Batch Versions remains open for allocation.
  Submission acknowledgement does not prove F4981 rows or report output are ready.

  Scenario: Submit Freight Update for one case
    Given the current case has its Excel Ship To and acknowledged load
    When I submit Freight Update for the current load and Excel Ship To
    Then the Freight Update submission is acknowledged

  Scenario: Group multiple loads by Ship To
    Given multiple selected workflow cases have acknowledged order and load numbers
    When I submit Freight Update for selected load lists grouped by Excel Ship To
    Then all grouped Freight Update submissions are acknowledged
