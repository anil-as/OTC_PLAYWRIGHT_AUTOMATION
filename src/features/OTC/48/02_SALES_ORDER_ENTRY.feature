Feature: OTC 48 sales order entry

  Scenario: Create a sales order, release holds, print acknowledgment, build a load and submit its approval
    Given I load and validate the configured Excel sales order data
    And I load and validate the trailer and seal inputs
    And the main session is logged in while the secondary prepares inventory and the third handles lot holds
    Then the JDE dashboard is displayed
    When I open Sales Order Entry using the configured application and version
    And I enter Sold To, Ship To, Customer PO, Branch Plant and Requested Date from the Excel header
    And I save the header, confirm permitted warnings and close the template selector if displayed
    And I calculate the promised delivery date as the JDE order date plus 14 calendar days
    And I enter all Excel detail lines in LineNo order with quantity, unit of measure, item, optional unit price, location, lot number and promised delivery date
    Then all selected Excel lots have sufficient On Hand stock before sales entry
    When I submit the sales order, check Hold Code, start password lookup in the secondary session and confirm permitted warnings
    Then JDE displays a new non-empty Previous Order Number
    And I record the created order number, order date, promised delivery date and captured hold codes
    And I cancel the next blank order and close Sales Order Entry
    When I release the captured order holds in the main session using the secondary session passwords
    Then all captured order holds are verified as released
    And I close the hold applications using their Close buttons
    When I open Batch Versions in the main session
    And I select the configured acknowledgment program and version
    And I enable Data Selection and submit the selected acknowledgment version
    And I set the acknowledgment order-number literal to the current sales order
    And I submit the acknowledgment using the configured printer settings
    Then the acknowledgment is submitted for the current sales order
    And I close Batch Versions using its Close button
    When I build a load for the current sales order in the main session
    Then a load number is recorded for the current sales order
    And the main JDE dashboard is displayed
    When I open the current load for approval in the main session
    And I tender the current load
    And I accept the current load tender using the configured acceptance date
    And I submit approval for the current load
    Then the approval action is submitted for the current load
    And I close the load approval application
    And the main JDE dashboard is displayed
    When I add trailer and seal information for the current load in the main session
    Then the trailer and seal save is submitted for the current load
    And I close the secondary and third JDE sessions



