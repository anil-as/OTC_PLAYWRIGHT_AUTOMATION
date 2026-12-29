# File role: Defines the OTC48 BDD scenarios and tags in 02_sales_order_entry.feature.

@sales
Feature: 02 - Enter a sales order
  Each selected Excel case produces its own order.
  Detail entry waits per ready lot; final submission waits for all required preparation.
  The full workflow retains the saved header between cases when it can safely do so.

  Scenario: Create an order from validated Excel inputs
    Given I load and validate the configured Excel sales order data
    And the main session is ready while inventory preparation runs in isolated sessions
    When I open Sales Order Entry using the configured application and version
    And I enter the sales header from Excel
    And I save the header and continue past any template selection
    And I calculate the promised delivery date as the JDE order date plus 14 calendar days
    And I enter the Excel detail lines in LineNo order as their lots become ready
    Then prepared inventory covers the selected demand and required lot holds are cleared
    When I submit the sales order and capture reported hold codes
    Then JDE displays a new non-empty Previous Order Number
    And the created order details and captured hold codes are recorded
