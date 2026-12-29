// File role: Verifies simulated OTC workflow behavior in report_lists.spec.ts.

import { test, expect, type Page, type Locator } from '@playwright/test';
import { JdeForm, set_literal_list } from '../../src/common/form';
import { JdeMessageProcessor } from '../../src/utils/jde_messages';
import { PrintAckPage } from '../../src/pages/otc/48/04_print_ack';
import { FreightUpdatePage } from '../../src/pages/otc/48/10_freight_update';
import { AllocateFreightToRevenueBusinessUnitPage } from '../../src/pages/otc/48/11_allocate_freight_to_revenue_business_unit';
import { PrintInvoiceDomesticPage } from '../../src/pages/otc/48/14_print_invoice_domestic';
import { InvoiceEditPage } from '../../src/pages/otc/48/13_invoice_edit';
import { SalesUpdatePage } from '../../src/pages/otc/48/15_sales_update';

async function reports(page: Page, scenario = 'normal') {
  await page.route('http://jde.test/**', route => route.fulfill({ contentType: 'text/html', body: '<html></html>' }));
  await page.goto('http://jde.test/');
  await page.setContent('<iframe name="e1menuAppIframe"></iframe>');
  const frame = page.frames()[1];
  await frame.setContent(`<body><script>
    const scenario=${JSON.stringify(scenario)};
    window.criteria=[];window.submissions=[];window.adds=[];window.tabs=[];window.deletes=[];window.closes=0;
    let program='',version='',unlocked=false,deleted=false;
    const order='Document (Order No, Invoice, etc.) (F4211) (DOCO) [BC]';
    const panel=()=>'<div id="jdeINYFE"></div>';
    const button=(label,id)=>'<button id="'+id+'" aria-label="'+label+'">'+label+'</button>';
    const heading=t=>'<span id="jdeFormTitle">'+t+'</span>';
    const ok=id=>button('OK (Ctrl+Alt+O)',id);
    function inquiry(){
      document.body.innerHTML=heading('Batch Versions')+'<label>Program ID<input id="program"></label><label>Version<input id="version" name="qbe1"></label>'+panel()+
        button('Select (Ctrl+Alt+S)','select')+button('Close (Ctrl+Alt+L)','close')+'<table id="records"></table>';
      document.getElementById('version').onkeydown=e=>{if(e.key==='Enter')document.getElementById('records').innerHTML='<tr><td><input type="checkbox"></td><td>'+e.target.value+'</td></tr>';};
      document.getElementById('close').onclick=()=>{window.closes++;document.body.innerHTML='';};
      document.getElementById('select').onclick=()=>{
        program=document.getElementById('program').value;version=document.getElementById('version').value;unlocked=false;deleted=false;
        let submit=program==='R42800'?'<table id="C0_30HeaderMenu"><tbody><tr><td>Menu</td><td id="submit">Submit</td></tr></tbody></table>'
          :program==='R55425653'?button('Submit (Ctrl + Shift + U)','submit'):'<a id="submit">Submit</a>';
        document.body.innerHTML=heading('Version Prompting')+'<label>Data Selection<input type="checkbox"></label>'+submit+panel();
        document.getElementById('submit').onclick=()=>{if(!document.querySelector('input').checked)throw new Error('Check Data Selection');selection();};
      };
    }
    function selection(){
      let names=program==='R5542565A'?[order]:program==='R4981'?['Ship To','Preserved default','Load Number']:program==='R554982A'
        ?['Freight Audit History Override Flag (F4981) (OVFH) [BC]','Document Type - Original (F4981) (ODCT) [BC]','Billable/Payable (F4981) (BLPB) [BC]','Document (Order No, Invoice, etc.) (F4981) (DOCO) [BC]']
        :program==='R5542INV'?['Company','Order Type','Status',order]
        :program==='R55425653'?(deleted?['Company','Order Type',order]:['Company','Order Type','Batch Number',order])
        :(deleted?['Company','Order Type','Status',order]:['Company','Order Type','Status','Default Four','Default Five',order]);
      document.body.innerHTML=heading('Data Selection')+names.map((name,i)=>{
        const row=i+1;const checkbox='<input type="checkbox" id="Select'+row+'">';
        const locked=!unlocked&&!deleted&&(program==='R55425653'&&row===3||program==='R42800'&&(row===4||row===5));
        if(locked)return checkbox+'<span>'+name+'</span>';
        return checkbox+'<select id="LeftOperand'+row+'"><option value="9">'+name+'</option></select>'+ 
          '<select id="Comparison'+row+'"><option value="0">is equal to</option></select>'+ 
          '<select id="RightOperand'+row+'"><option value="default">Preserved default</option><option value="Literal">Literal</option></select>';
      }).join('')+button('Advanced','advanced')+button('Delete (Ctrl+Alt+D)','delete')+'<div id="dialog"></div>'+ok('dataOk')+panel();
      document.getElementById('advanced').onclick=()=>{
        const checked=[...document.querySelectorAll('[id^="Select"]:checked')].map(e=>e.id);
        const expected=program==='R42800'?['Select4','Select5']:['Select3'];
        if(JSON.stringify(checked)!==JSON.stringify(expected))throw new Error('Unlock only recorded defaults');
        document.body.innerHTML=heading('Selection Properties')+'<label>Locked<input id="locked" type="checkbox" checked></label>'+ok('propertyOk')+panel();
        document.getElementById('propertyOk').onclick=()=>{unlocked=!document.getElementById('locked').checked;selection();};
      };
      document.getElementById('delete').onclick=()=>{
        const checked=[...document.querySelectorAll('[id^="Select"]:checked')].map(e=>e.id);
        const expected=program==='R42800'?['Select4','Select5']:['Select3'];
        if(!unlocked||JSON.stringify(checked)!==JSON.stringify(expected))throw new Error('Delete only recorded defaults');
        window.deletes.push({program,checked});deleted=true;selection();
      };
      for(const operand of document.querySelectorAll('[id^="RightOperand"]'))operand.onchange=()=>{
        if(operand.value!=='Literal')return;
        document.getElementById('dataOk').hidden=true;
        document.getElementById('dialog').innerHTML='<input id="LITtf"'+(scenario==='range-default'?' hidden':'')+'><button role="tab" id="range">Range of Values</button><button role="tab" id="list">List of Values</button><div id="listPanel" hidden><input id="LITtfList"><select id="litList" size="4"></select>'+button('Add (Ctrl+Alt+A)','add')+'</div>'+ok('literalOk');
        let list_mode=false;
        document.getElementById('range').onclick=()=>{window.tabs.push('range');};
        document.getElementById('list').onclick=()=>{list_mode=true;window.tabs.push('list');document.getElementById('listPanel').hidden=false;
          if(scenario==='existing-default')document.getElementById('litList').add(new Option('999999','999999'));
        };
        document.getElementById('add').onclick=()=>{
          const input=document.getElementById('LITtfList');
          if(scenario==='add-error'){document.getElementById('jdeINYFE').textContent='This form has 1 Errors 0 Warnings Invalid list entry';return;}
          window.adds.push(input.value);document.getElementById('litList').add(new Option(input.value,input.value));input.value='';
        };
        function save(){
          const value=list_mode?[...document.getElementById('litList').options].map(o=>o.value):document.getElementById('LITtf').value;
          window.criteria.push({program,row:operand.id,value});
          const persisted=list_mode?'LIST:'+value.join(','):value;
          operand.add(new Option(list_mode?'List of Values':value.trim()||'Blank',persisted));operand.value=persisted;
          document.getElementById('dialog').innerHTML='';document.getElementById('dataOk').hidden=false;
        }
        document.getElementById('literalOk').onclick=save;
        document.getElementById('LITtf').onkeydown=e=>{if(e.key==='Enter')save();};
      };
      document.getElementById('dataOk').onclick=()=>output(program==='R42800'||program==='R5542INV'?0:1);
    }
    function output(index){
      document.body.innerHTML=heading(index===0?'Processing Options':'Printer Selection')+'<label>'+(index===0?'Mode':'Printer Name')+'<input></label>'+ok('outputOk')+panel();
      document.getElementById('outputOk').onclick=()=>{if(index===0){output(1);return;}window.submissions.push({program,version});inquiry();};
    }
    inquiry();
  </script>`);
  return frame;
}

const numbers = ['907001', '907002', '907003'];

for (const interruption of ['Execution context was destroyed', 'Frame was detached', 'Unrelated script failure']) {
  test(`literal list read interruption: ${interruption}`, async ({ page }) => {
    await page.setContent('<iframe name="e1menuAppIframe"></iframe>');
    const frame = page.frames()[1];
    await frame.setContent(`<button role="tab">List of Values</button>
      <input id="LITtfList"><select id="litList" size="6"></select><div id="jdeINYFE"></div>
      <button id="add" aria-label="Add (Ctrl+Alt+A)">Add</button>
      <button id="ok" aria-label="OK (Ctrl+Alt+O)">OK</button>
      <script>
        window.adds=[];window.saves=0;
        document.querySelector('#add').onclick=()=>{
          const value=document.querySelector('#LITtfList').value;window.adds.push(value);
          document.querySelector('#litList').add(new Option(value,value));
        };
        document.querySelector('#ok').onclick=()=>{window.saves++;document.querySelector('#LITtfList').remove();};
      </script>`);
    const form = new JdeForm(page);
    const original_frame = form.frame;
    let interrupted = false;
    const wrap = (locator: Locator): Locator => new Proxy(locator, {
      get(target, property) {
        if (property === 'filter') return (...args: Parameters<Locator['filter']>) => wrap(target.filter(...args));
        if (property === 'evaluateAll') return async (...args: unknown[]) => {
          if (!interrupted && await frame.evaluate(() => (window as any).adds.length === 1)) {
            interrupted = true;
            throw new Error(interruption);
          }
          return Reflect.apply(target.evaluateAll, target, args);
        };
        const member = Reflect.get(target, property, target);
        return typeof member === 'function' ? member.bind(target) : member;
      },
    });
    Object.defineProperty(form, 'frame', { value: new Proxy(original_frame, {
      get(target, property) {
        if (property === 'locator') return (...args: Parameters<typeof target.locator>) => {
          const locator = target.locator(...args);
          return args[0] === '[id^="LIT"], #litList' ? wrap(locator) : locator;
        };
        const member = Reflect.get(target, property, target);
        return typeof member === 'function' ? member.bind(target) : member;
      },
    }) });
    const action = set_literal_list(form, new JdeMessageProcessor(form), numbers, 'test literal list');
    if (interruption === 'Unrelated script failure') await expect(action).rejects.toThrow(interruption);
    else await action;
    expect(interrupted).toBe(true);
    expect(await frame.evaluate(() => (window as any).adds)).toEqual(
      interruption === 'Unrelated script failure' ? [numbers[0]] : numbers);
    expect(await frame.evaluate(() => (window as any).saves)).toBe(interruption === 'Unrelated script failure' ? 0 : 1);
  });
}
test('opens List of Values when the literal dialog initially has no visible single-value editor', async ({ page }) => {
  const frame = await reports(page, 'range-default');
  await new PrintAckPage(page).print_acknowledgments(numbers);
  expect(await frame.evaluate(() => (window as any).adds)).toEqual(numbers);
  expect(await frame.evaluate(() => (window as any).submissions)).toHaveLength(1);
});

for (const program of ['ack', 'freight', 'allocation', 'edit', 'invoice', 'sales'] as const) {
  test(`uses one List of Values submission for multiple selected cases: ${program}`, async ({ page }) => {
    const frame = await reports(page);
    if (program === 'ack') await new PrintAckPage(page).print_acknowledgments(numbers);
    if (program === 'freight') await new FreightUpdatePage(page).run_many(numbers.map(load_number => ({ ship_to: '224761', load_number: load_number })));
    if (program === 'allocation') await new AllocateFreightToRevenueBusinessUnitPage(page).run_many(numbers.map(order_number => ({ order_number: order_number, bp: 'B', of: '', original_order_type: '' })));
    if (program === 'edit') await new InvoiceEditPage(page).run_many(numbers);
    if (program === 'invoice') await new PrintInvoiceDomesticPage(page).run_many(numbers);
    if (program === 'sales') await new SalesUpdatePage(page).run_many(numbers);
    const state = await frame.evaluate(() => ({ criteria: (window as any).criteria, submissions: (window as any).submissions,
      adds: (window as any).adds, tabs: (window as any).tabs, deletes: (window as any).deletes, closes: (window as any).closes }));
    expect(state.submissions).toHaveLength(1);
    expect(state.criteria.filter((c: any) => Array.isArray(c.value)).map((c: any) => c.value)).toEqual([numbers]);
    expect(state.adds).toEqual(numbers);
    expect(state.tabs).toEqual(['list']);
    expect(state.closes).toBe(1);
    expect(state.deletes).toHaveLength(program === 'invoice' || program === 'sales' ? 1 : 0);
    if (program === 'freight') expect(state.criteria[0]).toMatchObject({ row: 'RightOperand1', value: '224761' });
    if (program === 'allocation') expect(state.criteria.slice(0, 3).map((c: any) => c.value)).toEqual([' ', ' ', 'B']);
    if (program === 'edit') {
      expect(state.criteria).toEqual([{ program: 'R5542INV', row: 'RightOperand4', value: numbers }]);
      expect(state.submissions).toEqual([{ program: 'R5542INV', version: 'ODCTST01' }]);
    }
  });
}

test('Invoice Edit keeps a single literal when only one case is selected', async ({ page }) => {
  const frame = await reports(page);
  await new InvoiceEditPage(page).run_many([numbers[0]]);
  const state = await frame.evaluate(() => ({ criteria: (window as any).criteria, adds: (window as any).adds,
    tabs: (window as any).tabs, closes: (window as any).closes }));
  expect(state.criteria).toEqual([{ program: 'R5542INV', row: 'RightOperand4', value: numbers[0] }]);
  expect(state.adds).toEqual([]);
  expect(state.tabs).toEqual([]);
  expect(state.closes).toBe(1);
});

for (const scenario of ['existing-default', 'add-error']) {
  test(`stops without submitting a report on a bad literal list: ${scenario}`, async ({ page }) => {
    const frame = await reports(page, scenario);
    await expect(new PrintAckPage(page).print_acknowledgments(numbers)).rejects.toThrow(scenario === 'add-error' ? 'Invalid list entry' : 'existing entries');
    expect(await frame.evaluate(() => (window as any).submissions)).toEqual([]);
  });
}

test('groups Freight Update by Ship To and allocation by identical flags/type', async ({ page }) => {
  // Four sequential report submissions need a batch budget; individual action limits stay unchanged.
  test.setTimeout(120_000);
  const frame = await reports(page);
  await new FreightUpdatePage(page).run_many([
    { ship_to: '10', load_number: '1' }, { ship_to: '20', load_number: '2' }, { ship_to: '10', load_number: '3' },
  ], false);
  await new AllocateFreightToRevenueBusinessUnitPage(page).run_many([
    { order_number: '1', bp: 'B', of: '', original_order_type: '' },
    { order_number: '2', bp: 'P', of: 'F', original_order_type: 'S1' },
    { order_number: '3', bp: 'B', of: '', original_order_type: '' },
  ]);
  const state = await frame.evaluate(() => ({ criteria: (window as any).criteria, submissions: (window as any).submissions }));
  expect(state.submissions.map((s: any) => s.program)).toEqual(['R4981', 'R4981', 'R554982A', 'R554982A']);
  expect(state.criteria.filter((c: any) => Array.isArray(c.value)).map((c: any) => c.value)).toEqual([['1', '3'], ['1', '3']]);
  expect(state.criteria.filter((c: any) => c.program === 'R4981' && c.row === 'RightOperand1').map((c: any) => c.value)).toEqual(['10', '20']);
});

test('rejects empty and duplicate lists before opening any report', async ({ page }) => {
  await expect(new InvoiceEditPage(page).run_many([])).rejects.toThrow('unique numeric');
  await expect(new InvoiceEditPage(page).run_many(['1', '1'])).rejects.toThrow('unique numeric');
  await expect(new SalesUpdatePage(page).run_many([])).rejects.toThrow('unique numeric');
  await expect(new PrintInvoiceDomesticPage(page).run_many(['1', '001'])).rejects.toThrow('unique numeric');
  await expect(new FreightUpdatePage(page).run_many([{ ship_to: '10', load_number: '' }])).rejects.toThrow('unique numeric');
});
