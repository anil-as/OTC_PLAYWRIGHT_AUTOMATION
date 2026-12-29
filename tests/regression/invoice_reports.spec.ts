// File role: Verifies simulated OTC workflow behavior in invoice_reports.spec.ts.

import { expect, test, type Page } from '@playwright/test';
import { InvoiceEditPage } from '../../src/pages/otc/48/13_invoice_edit';
import { PrintInvoiceDomesticPage } from '../../src/pages/otc/48/14_print_invoice_domestic';
import { run_invoice_reports } from '../../src/workflows/otc/48/freight_reports';

async function mock_report(page: Page, events: string[], scenario = 'flow', edit_gate: Promise<void> = Promise.resolve()) {
  page.on('pageerror', error => console.error(`[Invoice mock] ${error.message}`));
  await page.route('http://jde.test/**', route => route.fulfill({ contentType: 'text/html', body: '<html></html>' }));
  await page.goto('http://jde.test/');
  await page.exposeFunction('record_report_event', (event: string) => { events.push(event); });
  await page.exposeFunction('wait_for_edit', () => edit_gate);
  await page.setContent('<button id="drop_mainmenu">Menu</button><label>Fast Path<input></label><iframe name="e1menuAppIframe"></iframe>');
  const frame = page.frames()[1];
  await frame.setContent(`<body><script>
    window.program=''; window.version=''; window.criteria=[]; window.attempts=[];
    window.unlocked=false; window.deletes=0; window.closes=0; window.warning_seen=false;
    const scenario=${JSON.stringify(scenario)};
    const order_label='Document (Order No, Invoice, etc.) (F4211) (DOCO) [BC]'.replaceAll(' ',scenario==='jde-markup'?String.fromCharCode(160):' ');
    const heading_id=scenario==='jde-markup'?'jdeFormTitle':'formHeading';
    function heading(text){return '<span id="'+heading_id+'">'+text+'</span>';}
    function ok(id){return scenario==='jde-markup'
      ? '<img id="'+id+'" role="button" title="OK (Ctrl+Alt+O)" alt="OK (Ctrl+Alt+O)" style="width:18px;height:18px">'
      : '<button id="'+id+'" aria-label="OK (Ctrl+Alt+O)">OK</button>';}
    function event(value){ return window.top.record_report_event(window.program+':'+value); }
    function panel(){ return '<div id="jdeINYFE"></div>'; }
    function error(text){document.getElementById('jdeINYFE').textContent='This form has 1 Errors 0 Warnings '+text;}
    function inquiry(){
      document.body.innerHTML=heading('Batch Versions')+'<label>Program ID<input id="program"></label><label>Version<input id="version" name="qbe1"></label>'+panel()+
        '<button id="select" aria-label="Select (Ctrl+Alt+S)">Select</button><button id="close" aria-label="Close (Ctrl+Alt+L)">Close</button><table id="records"></table>';
      document.getElementById('version').onkeydown=e=>{if(e.key==='Enter')document.getElementById('records').innerHTML='<tr><td><input type="checkbox"></td><td>'+e.target.value+'</td></tr>';};
      document.getElementById('select').onclick=()=>{
        window.program=document.getElementById('program').value;window.version=document.getElementById('version').value;event('opened');
        document.body.innerHTML=heading('Version Prompting')+'<label>Data Selection<input type="checkbox"></label>'+panel()+
          (window.program==='R5542INV'?'<a id="submit">Submit</a>':'<button id="submit" aria-label="Submit (Ctrl + Shift + U)">Submit</button>');
        document.getElementById('submit').onclick=()=>{
          if(!document.querySelector('input').checked)throw new Error('Data Selection must be checked');
          selection(false);
          if(scenario==='print-error'&&window.program==='R55425653')error('Print preparation failed');
        };
      };
      document.getElementById('close').onclick=()=>{window.closes++;event('closed');document.body.innerHTML='';};
    }
    function selection(deleted){
      const printing=window.program==='R55425653';
      const names=deleted?['Company','Order Type',order_label]:['Company','Order Type','Batch Number',order_label];
      if(scenario==='jde-markup'&&printing)names.push(''); // Blank trailing selection row.
      if(scenario==='wrong-order-field'&&printing)names[3]='Original Order Type';
      document.body.innerHTML=heading('Data Selection')+names.map((name,i)=>{
        const index=i+1;
        if(scenario==='jde-markup'&&printing&&(index<3||index===3&&!window.unlocked&&!deleted)){
          return '<input type="checkbox" id="Select'+index+'"><span>'+name+'</span><span>Default '+index+'</span>';
        }
        const selected=index===4&&!printing?'':' selected';
        return '<input type="checkbox" id="Select'+index+'"><select id="LeftOperand'+index+'">'+
          (index===4&&!printing?'<option value="9">Actual Shipment Time (F4211) (ADTM) [BC]</option>':'')+
          '<option value="9"'+selected+'>'+name+'</option>'+
          (index===4&&scenario==='ambiguous-order-field'?'<option value="9">'+order_label+'</option>':'')+
          '</select><select id="Comparison'+index+'"><option value="0">is equal to</option></select><select id="RightOperand'+index+'"><option value="default">Default '+index+'</option><option value="Literal">Literal</option></select>';
      }).join('')+'<button id="advanced">Advanced</button><button id="delete" aria-label="Delete (Ctrl+Alt+D)">Delete</button><div id="dialog"></div>'+ok('dataOk')+panel();
      document.getElementById('advanced').onclick=()=>{
        if(!document.getElementById('Select3').checked)throw new Error('Select recorded criterion three only');
        document.body.innerHTML=heading('Data Selection Properties')+'<label>Locked<input id="locked" type="checkbox" checked></label>'+ok('propertyOk')+panel();
        document.getElementById('propertyOk').onclick=()=>{
          window.unlocked=!document.getElementById('locked').checked;event('unlocked');selection(false);
        };
      };
      document.getElementById('delete').onclick=()=>{
        if(!window.unlocked||!document.getElementById('Select3').checked)throw new Error('Unlock and select criterion three before deletion');
        window.deletes++;event('deleted');selection(true);
      };
      for(const operand of document.querySelectorAll('[id^="RightOperand"]'))operand.onchange=()=>{
        if(operand.value!=='Literal')return;
        document.getElementById('dataOk').hidden=true;
        document.getElementById('dialog').innerHTML='<input id="LITtf">';
        document.getElementById('LITtf').onkeydown=e=>{
          if(e.key!=='Enter')return;
          const value=e.target.value;window.criteria.push({row:operand.id,value,field:document.getElementById(operand.id.replace('Right','Left')).selectedOptions[0].textContent.replaceAll(String.fromCharCode(160),' ')});
          operand.add(new Option(value,value));operand.value=value;document.getElementById('dialog').innerHTML='';document.getElementById('dataOk').hidden=false;
        };
      };
      document.getElementById('dataOk').onclick=()=>{
        window.attempts.push('data');
        if(printing&&!window.unlocked)throw new Error('Recorded clause must be unlocked and deleted');
        if([1,2].some(row=>document.getElementById('RightOperand'+row)&&document.getElementById('RightOperand'+row).value!=='default'))throw new Error('Other criteria must retain defaults');
        output(printing?1:0);
      };
    }
    function output(index){
      document.body.innerHTML=heading(index===0?'Processing Options':'Printer Selection')+panel()+
        (index===1?'<label>Printer Name<input id="printer"></label>':'<label>Mode<input id="mode"></label>')+
        ok('output'+index);
      if(index===1)event('prepared');
      document.getElementById('output'+index).onclick=async()=>{
        window.attempts.push(index);
        if(window.program==='R5542INV'&&index===1){
          await window.top.wait_for_edit();
          if(scenario==='edit-error'){error('Invoice Edit failed');return;}
          if(scenario==='warning'&&!window.warning_seen){window.warning_seen=true;document.getElementById('jdeINYFE').textContent='This form has 0 Errors 1 Warnings Confirm Invoice Edit';return;}
        }
        if(scenario==='same-form')return;
        if(index===0){
          if(scenario==='delayed'){
            document.body.insertAdjacentHTML('beforeend','<button id="transient">Help</button>');
            await new Promise(resolve=>setTimeout(resolve,700));
            document.getElementById('formHeading').textContent='';
            await new Promise(resolve=>setTimeout(resolve,150));
          }
          output(1);
        }else{await event('submitted');inquiry();}
      };
    }
    inquiry();
  </script>`);
  return frame;
}

for (const scenario of ['flow', 'reuse', 'jde-markup', 'warning', 'delayed', 'edit-error', 'print-error'] as const) {
  test(`invoice reports overlap preparation and gate print submission: ${scenario}`, async ({ page, browser }) => {
    test.setTimeout(60_000);
    const secondary_context = await browser.newContext();
    const secondary = await secondary_context.newPage();
    const events: string[] = [];
    let release_edit!: () => void;
    const gate = new Promise<void>(resolve => { release_edit = resolve; });
    let outcome: Promise<{ result: unknown } | { error: unknown }> | undefined;
    try {
      const main_frame = await mock_report(page, events, scenario);
      const edit_frame = await mock_report(secondary, events, scenario, gate);
      let finished = false;
      outcome = run_invoice_reports(page, secondary, '987654', undefined, { keep_batch_versions_open: scenario === 'reuse' }).then(result => { finished = true; return { result }; }, error => { finished = true; return { error }; });
      await expect.poll(() => events.includes('R5542INV:prepared'), {
        timeout: 45_000, message: 'Wait for simulated Invoice Edit output preparation',
      }).toBe(true);
      if (scenario !== 'print-error') {
        await expect.poll(() => events.includes('R55425653:prepared'), {
          timeout: 45_000, message: 'Wait for simulated domestic print output preparation',
        }).toBe(true);
        expect(events).not.toContain('R55425653:submitted');
      }
      expect(finished, 'Await secondary even if main preparation fails').toBe(false);
      release_edit();
      const result = await outcome;
      if (scenario === 'edit-error' || scenario === 'print-error') {
        expect('error' in result && String(result.error)).toContain(scenario === 'edit-error' ? 'Invoice Edit failed' : 'Print preparation failed');
        expect(events).not.toContain('R55425653:submitted');
        if (scenario === 'print-error') expect(events).toContain('R5542INV:closed');
      } else {
        expect('result' in result).toBe(true);
        expect(events.indexOf('R55425653:prepared')).toBeLessThan(events.indexOf('R5542INV:submitted'));
        expect(events.indexOf('R5542INV:closed')).toBeLessThan(events.indexOf('R55425653:submitted'));
        const main_state = await main_frame.evaluate(() => ({
          criteria: (window as any).criteria, deletes: (window as any).deletes, attempts: (window as any).attempts, closes: (window as any).closes,
        }));
        expect(main_state.criteria).toEqual([{ row: 'RightOperand3', value: '987654', field: 'Document (Order No, Invoice, etc.) (F4211) (DOCO) [BC]' }]);
        expect(main_state.deletes).toBe(1);
        expect(main_state.attempts).toEqual(['data', 1]);
        expect(main_state.closes).toBe(scenario === 'reuse' ? 0 : 1);
        if (scenario === 'reuse') {
          await expect(page.frameLocator('iframe').getByRole('textbox', { name: 'Program ID', exact: true })).toBeVisible();
          await expect(page.getByRole('textbox', { name: 'Fast Path' })).toHaveValue('');
        }
        const edit_state = await edit_frame.evaluate(() => ({ criteria: (window as any).criteria, attempts: (window as any).attempts, closes: (window as any).closes, version: (window as any).version }));
        expect(edit_state.criteria[0]).toMatchObject({ row: 'RightOperand4', value: '987654' });
        expect(edit_state.attempts).toEqual(scenario === 'warning' ? ['data', 0, 1, 1] : ['data', 0, 1]);
        expect(edit_state.closes).toBe(1);
        expect(edit_state.version).toBe('ODCTST01');
      }
    } finally {
      release_edit();
      await outcome;
      await secondary_context.close();
    }
  });
}

test('Invoice Edit stops on an ambiguous order operand instead of choosing value 9', async ({ page }) => {
  const events: string[] = [];
  await mock_report(page, events, 'ambiguous-order-field');
  await expect(new InvoiceEditPage(page).run('987654')).rejects.toThrow(/criterion 4:.*found 2/);
  expect(events).not.toContain('R5542INV:submitted');
});

test('domestic printing verifies the order clause before unlocking or deleting defaults', async ({ page }) => {
  const events: string[] = [];
  await mock_report(page, events, 'wrong-order-field');
  await expect(new PrintInvoiceDomesticPage(page).run('987654')).rejects.toThrow('recorded fourth criterion must be the order number');
  expect(events).not.toContain('R55425653:unlocked');
  expect(events).not.toContain('R55425653:deleted');
});

test('Invoice Edit never replays OK on a form with no acknowledgement', async ({ page }) => {
  test.setTimeout(90_000);
  const frame = await mock_report(page, [], 'same-form');
  await expect(new InvoiceEditPage(page).run('987654')).rejects.toThrow('Wait for JDE advance R5542INV output result');
  expect(await frame.evaluate(() => (window as any).attempts)).toEqual(['data', 0]);
});

test('invoice reports reject shared sessions and invalid order numbers', async ({ page, context }) => {
  const other = await context.newPage();
  await expect(run_invoice_reports(page, other, '987654')).rejects.toThrow('isolated main and secondary sessions');
  await expect(new InvoiceEditPage(page).run('')).rejects.toThrow('current sales order number');
  await expect(new PrintInvoiceDomesticPage(page).run('recording sample')).rejects.toThrow('current sales order number');
});
