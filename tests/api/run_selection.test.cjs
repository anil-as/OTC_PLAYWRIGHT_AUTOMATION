// File role: Verifies local backend API behavior in run_selection.test.cjs.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parse_run_selection, validate_runtime_inputs } = require('../../dist/src/workflows/otc/48/run_selection');

test('normalizes steps and preserves per-case identifiers, including leading zeros', () => {
  const input = parse_run_selection({steps:[15,14,8,8],runtime_inputs:[{test_no:'001',order_number:'000123'},{test_no:'2',order_number:'456'}]});
  assert.deepEqual(input.steps,[8,13,14,15]);
  validate_runtime_inputs(input,['001','2']);
  assert.equal(input.runtime_inputs[0].order_number,'000123');
});
test('rejects incomplete later cases before any action, stale rows and unsafe fields', () => {
  assert.throws(() => validate_runtime_inputs(parse_run_selection({steps:[8],runtime_inputs:[{test_no:'1',order_number:'123'}]}),['1','2']), /Test 2/);
  assert.throws(() => validate_runtime_inputs(parse_run_selection({steps:[9],runtime_inputs:[{test_no:'1',load_number:'123'}]}),['2']), /previewed selection/);
  for(const input of [{steps:[]},{steps:[1]},{steps:[16]},{steps:['8']},{steps:[8],runtime_inputs:[{test_no:'1',command:'bad'}]},{steps:[8],runtime_inputs:[{test_no:'1',order_number:'1;2'}]},{steps:[8],runtime_inputs:[{test_no:'1'},{test_no:'1'}]}]) assert.throws(() => parse_run_selection(input));
  assert.throws(() => validate_runtime_inputs(parse_run_selection({steps:[3],runtime_inputs:[{test_no:'1',order_number:'123'}]}),['1']), /hold code/);
});
test('generated sales and load numbers satisfy subsequent step dependencies', () => {
  validate_runtime_inputs(parse_run_selection({steps:[2,3,5,6,7,8,9,10,15], runtime_inputs: ['1','2'].map(test_no => ({
    test_no,vehicle_type:'TRUCK',mode_of_transport:'T',carrier_number:'123',trailer_id:'TRAILER',seal_number:'SEAL',ship_to:'456',
  }))}),['1','2']);
  assert.deepEqual(parse_run_selection({}),{});
});

test('selected non-sales processes require explicit process data instead of workbook defaults', () => {
  assert.throws(() => validate_runtime_inputs(parse_run_selection({steps:[5],runtime_inputs:[{test_no:'1',order_number:'123'}]}),['1']), /vehicle type/);
  assert.throws(() => validate_runtime_inputs(parse_run_selection({steps:[7],runtime_inputs:[{test_no:'1',load_number:'456'}]}),['1']), /trailer ID/);
  assert.throws(() => validate_runtime_inputs(parse_run_selection({steps:[10],runtime_inputs:[{test_no:'1',load_number:'456'}]}),['1']), /Ship To/);
  assert.throws(() => validate_runtime_inputs(parse_run_selection({steps:[3],runtime_inputs:[{test_no:'1',order_number:'123',hold_code:'H'}]}),['1']), /branch plant/);
  validate_runtime_inputs(parse_run_selection({steps:[5],runtime_inputs:[{test_no:'1',order_number:'123',vehicle_type:'TRUCK',mode_of_transport:'T',carrier_number:'001'}]}),['1']);
});
