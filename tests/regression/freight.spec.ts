// File role: Verifies simulated OTC workflow behavior in freight.spec.ts.

import { expect, test } from '@playwright/test';
import { FreightUpdatePage } from '../../src/pages/otc/48/10_freight_update';
import { AllocateFreightToRevenueBusinessUnitPage } from '../../src/pages/otc/48/11_allocate_freight_to_revenue_business_unit';
import { UpdatePreferenceOnBillableFreightPage } from '../../src/pages/otc/48/12_update_preference_on_billable_freight';
import { run_freight_reports } from '../../src/workflows/otc/48/freight_reports';
import { FreightReportInputsPage, read_first_freight_record } from '../../src/pages/otc/48/11_allocate_freight_to_revenue_business_unit';
import { otc48_config } from '../../src/config/otc/48.config';

for (const scenario of ['freight', 'locked-freight', 'reuse', 'reuse-error', 'reports', 'reports-reordered', 'missing-report-field', 'missing-order-field', 'ambiguous-order-field', 'warning', 'error', 'wrong-field'] as const) {
  test(`freight batch reports use current criteria without duplicate submission: ${scenario}`, async ({ page }) => {
    await page.route('http://jde.test/**', route => route.fulfill({ contentType: 'text/html', body: '<html></html>' }));
    await page.goto('http://jde.test/');
    await page.setContent('<button id="drop_mainmenu">Menu</button><label>Fast Path<input></label><iframe name="e1menuAppIframe"></iframe>');
    const frame = page.frames()[1];
    await frame.setContent(`<body><script>
      window.submissions=[];window.criteria=[];window.warning_seen=false;window.closes=0;window.unlocks=0;
      function panel(){ return '<div id="jdeINYFE"></div>'; }
      function inquiry(){
        document.body.innerHTML='<label>Program ID<input id="program"></label><label>Version<input id="version" name="qbe1"></label><button aria-label="Select (Ctrl+Alt+S)" id="select">Select</button><button aria-label="Close (Ctrl+Alt+L)" id="close">Close</button><table id="records"></table>'+panel();
        document.getElementById('program').value=window.program||'';
        document.getElementById('version').value=window.version||'';
        document.getElementById('program').onchange=()=>{document.getElementById('version').value='';document.getElementById('records').innerHTML='';};
        document.getElementById('version').onkeydown=e=>{if(e.key==='Enter')document.getElementById('records').innerHTML='<tr><td><input type="checkbox"></td><td>'+e.target.value+'</td></tr>';};
        document.getElementById('select').onclick=()=>{
          window.program=document.getElementById('program').value; window.version=document.getElementById('version').value;
          document.body.innerHTML='<label>Data Selection<input type="checkbox"></label><a id="submit">Submit</a>'+panel();document.getElementById('submit').onclick=data_selection;
        };
        document.getElementById('close').onclick=()=>{window.closes++;document.body.innerHTML='';};
      }
      function data_selection(){
        const allocation_fields=${scenario === 'reports-reordered'}
          ? {1:'Billable/Payable (F4981) (BLPB) [BC]',2:'Document Type - Original (F4981) (ODCT) [BC]',3:'Freight Audit History Override Flag (F4981) (OVFH) [BC]',4:'Document (Order No, Invoice, etc.) (F4981) (DOCO) [BC]'}
          : {1:'Freight Audit History Override Flag (F4981) (OVFH) [BC]',2:${scenario === 'missing-report-field'}?'Order Type (F4981) (DCTO) [BC]':'Document Type - Original (F4981) (ODCT) [BC]',3:'Billable/Payable (F4981) (BLPB) [BC]',4:'Document (Order No, Invoice, etc.) (F4981) (DOCO) [BC]'};
        const freight_locked=${scenario === 'locked-freight'}&&window.program==='R4981';
        const fields=window.program==='R4981'?(freight_locked?{1:'Ship To',2:'Shipment Status',3:'Load Number'}:{1:'Ship To',3:'Load Number'}):window.program==='R554982A'?allocation_fields:{6:'Document (Order No, Invoice, etc.) (F4211) (DOCO) [BC]'};
        function options(index,name){
          const label=(${scenario === 'wrong-field'}?'Wrong field':name).replaceAll(' ',String.fromCharCode(160));
          if((window.program==='R554982A'&&index==='4')||(window.program==='R554981A'&&index==='6')){
            const table=window.program==='R554982A'?'F4981':'F4211';
            const other_table=table==='F4981'?'F4211':'F4981';
            return '<option value="9">Actual Shipment Time ('+table+') (ADTM) [BC]</option>'+
              '<option value="9">Document (Order No, Invoice, etc.) ('+other_table+') (DOCO) [BC]</option>'+
              (${scenario === 'missing-order-field'}?'':'<option value="9">'+label+'</option>')+
              (${scenario === 'ambiguous-order-field'}?'<option value="9">'+label+'</option>':'');
          }
          return '<option value="9">'+label+'</option>';
        }
        document.body.innerHTML=Object.entries(fields).map(([index,name])=>{
          if(freight_locked&&(index==='2'||index==='1'&&!window.ship_to_unlocked))return '<table><tr><td><input type="checkbox" id="Select'+index+'"></td><td>'+name+'</td><td>Default '+index+'</td></tr></table>';
          return '<select id="LeftOperand'+index+'">'+options(index,name)+'</select><select id="Comparison'+index+'"><option value="0">is equal to</option></select><select id="RightOperand'+index+'"><option value="old">Old</option><option value="Literal">Literal</option></select>';
        }).join('')+(freight_locked?'<button id="advanced">Advanced</button>':'')+'<div id="dialog"></div><button aria-label="OK (Ctrl+Alt+O)" id="dataOk">OK</button>'+panel();
        if(freight_locked)document.getElementById('advanced').onclick=()=>{
          if(!document.getElementById('Select1').checked||document.getElementById('Select2').checked)throw new Error('Select only the locked Ship To clause');
          document.body.innerHTML='<label>Locked<input type="checkbox" checked></label><button id="propertyOk" aria-label="OK (Ctrl+Alt+O)">OK</button>'+panel();
          document.getElementById('propertyOk').onclick=()=>{
            if(document.querySelector('input[type="checkbox"]').checked)throw new Error('Ship To must be unlocked');
            window.ship_to_unlocked=true;window.unlocks++;data_selection();
          };
        };
        for(const operand of document.querySelectorAll('[id^="RightOperand"]'))operand.onchange=()=>{
          if(operand.value!=='Literal')return;document.getElementById('dataOk').hidden=true;document.getElementById('dialog').innerHTML='<input id="LITtf"><button id="literalOk" aria-label="OK (Ctrl+Alt+O)">OK</button>';
          function save_literal(){const value=document.getElementById('LITtf').value;operand.add(new Option(value.trim()||'Blank',value));operand.value=value;const field=document.getElementById(operand.id.replace('RightOperand','LeftOperand')).selectedOptions[0].textContent;window.criteria.push({program:window.program,row:operand.id,value,field});document.getElementById('dialog').innerHTML='';document.getElementById('dataOk').hidden=false;}
          document.getElementById('LITtf').onkeydown=e=>{if(e.key==='Enter')save_literal();};
          document.getElementById('literalOk').onclick=save_literal;
        }
        document.getElementById('dataOk').onclick=()=>{
          if(freight_locked&&(window.unlocks!==1||document.getElementById('RightOperand2')))throw new Error('Only Ship To may be unlocked');
          document.body.innerHTML='<label>Printer Name<input></label><button aria-label="OK (Ctrl+Alt+O)" id="print">OK</button>'+panel();
          document.getElementById('print').onclick=()=>{
            if(${scenario === 'error'}){document.getElementById('jdeINYFE').textContent='This form has 1 Errors 0 Warnings Invalid Version';return;}
            if(${scenario === 'warning'}&&!window.warning_seen){window.warning_seen=true;document.getElementById('jdeINYFE').textContent='This form has 0 Errors 1 Warnings Confirm report';return;}
            window.submissions.push({program:window.program,version:window.version});inquiry();
          };
        };
      }
      inquiry();
    </script>`);
    const is_report = ['reports', 'reports-reordered', 'missing-report-field', 'missing-order-field', 'ambiguous-order-field'].includes(scenario);
    const action = async () => {
      if (scenario === 'reuse' || scenario === 'reuse-error') {
        await new FreightUpdatePage(page).run({ ship_to: '654321', load_number: '999123' }, false);
        expect(await frame.evaluate(() => (window as any).closes)).toBe(0);
        if (scenario === 'reuse-error') await frame.locator('#jdeINYFE').evaluate(element => {
          element.textContent = 'This form has 1 Errors 0 Warnings Pending report error';
        });
        return new AllocateFreightToRevenueBusinessUnitPage(page).run({ order_number: '987654', bp: 'B', of: '', original_order_type: '' });
      }
      if (!is_report) return new FreightUpdatePage(page).run({ ship_to: '654321', load_number: '999123' });
      await new AllocateFreightToRevenueBusinessUnitPage(page).run({ order_number: '987654', bp: 'B',
        of: scenario === 'reports-reordered' ? 'F' : '', original_order_type: scenario === 'reports-reordered' ? 'S2' : '' });
      // The fixture runs each independent page on the same simulated shell to inspect criteria.
      await frame.evaluate(() => (window as any).inquiry());
      return new UpdatePreferenceOnBillableFreightPage(page).run('987654');
    };
    if (scenario === 'reuse-error') {
      await expect(action()).rejects.toThrow('Pending report error');
      expect(await frame.evaluate(() => (window as any).submissions)).toEqual([{ program: 'R4981', version: 'ODC0001' }]);
      expect(await frame.evaluate(() => (window as any).closes)).toBe(0);
      return;
    }
    if (scenario === 'error' || scenario === 'wrong-field' || scenario === 'missing-report-field'
      || scenario === 'missing-order-field' || scenario === 'ambiguous-order-field') {
      await expect(action()).rejects.toThrow(scenario === 'error' ? /Invalid Version/
        : scenario === 'missing-order-field' ? /Cannot select report criterion 4:.*found 0/
        : scenario === 'ambiguous-order-field' ? /Cannot select report criterion 4:.*found 2/
        : scenario === 'missing-report-field' ? /Cannot bind report field/ : /Verify criterion/);
      expect(await frame.evaluate(() => (window as any).submissions)).toEqual([]);
      if (scenario === 'missing-report-field') expect(await frame.evaluate(() => (window as any).criteria)).toEqual([]);
      return;
    }
    await action();
    const state = await frame.evaluate(() => ({ submissions: (window as any).submissions, criteria: (window as any).criteria, closed: (window as any).closes }));
    if (scenario === 'reuse') {
      expect(state.closed).toBe(1);
      expect(state.submissions).toEqual([{ program: 'R4981', version: 'ODC0001' }, { program: 'R554982A', version: 'ODC0002' }]);
      expect(state.criteria.filter((c: any) => c.program === 'R554982A').map((c: any) => [c.row, c.value])).toEqual([
        ['RightOperand1', ' '], ['RightOperand2', ' '], ['RightOperand3', 'B'], ['RightOperand4', '987654'],
      ]);
      await expect(page.getByRole('textbox', { name: 'Fast Path' })).toHaveValue('');
      return;
    }
    expect(state.closed).toBe(is_report ? 2 : 1);
    expect(state.submissions).toEqual(is_report
      ? [{ program: 'R554982A', version: 'ODC0002' }, { program: 'R554981A', version: 'SCH0001' }]
      : [{ program: 'R4981', version: 'ODC0001' }]);
    if (scenario === 'locked-freight') expect(await frame.evaluate(() => (window as any).unlocks)).toBe(1);
    expect(state.criteria.map((c: any) => [c.row, c.value])).toEqual(scenario === 'reports-reordered'
      ? [['RightOperand1', 'B'], ['RightOperand2', 'S2'], ['RightOperand3', 'F'], ['RightOperand4', '987654'], ['RightOperand6', '987654']]
      : scenario === 'reports'
      ? [['RightOperand1', ' '], ['RightOperand2', ' '], ['RightOperand3', 'B'], ['RightOperand4', '987654'], ['RightOperand6', '987654']]
      : [['RightOperand1', '654321'], ['RightOperand3', '999123']]);
    if (is_report) {
      expect(state.criteria.find((c: any) => c.row === 'RightOperand4').field).toMatch(/\(F4981\)\s*\(DOCO\)/);
      expect(state.criteria.find((c: any) => c.row === 'RightOperand6').field).toMatch(/\(F4211\)\s*\(DOCO\)/);
      const source_aliases = state.criteria.filter((c: any) => c.program === 'R554982A').slice(0, 3)
        .map((c: any) => [c.field.match(/\((OVFH|ODCT|BLPB)\)/)[1], c.value]);
      expect(source_aliases).toEqual(scenario === 'reports-reordered'
        ? [['BLPB', 'B'], ['ODCT', 'S2'], ['OVFH', 'F']]
        : [['OVFH', ' '], ['ODCT', ' '], ['BLPB', 'B']]);
    }
  });
}

for (const failure of ['none', 'allocation', 'preference', 'reuse']) {
  test(`freight reports submit allocation before starting preference in isolated sessions: failure=${failure}`, async ({ page, browser }) => {
    const secondary_context = await browser.newContext();
    const secondary = await secondary_context.newPage();
    const original_allocation = AllocateFreightToRevenueBusinessUnitPage.prototype.run;
    const original_preference = UpdatePreferenceOnBillableFreightPage.prototype.run;
    const started: string[] = [];
    const steps: string[] = [];
    let release_allocation!: () => void;
    let release_preference!: () => void;
    const allocation_gate = new Promise<void>(resolve => { release_allocation = resolve; });
    const preference_gate = new Promise<void>(resolve => { release_preference = resolve; });
    const input = { order_number: '987654', bp: '', of: '', original_order_type: 'B' };
    try {
      AllocateFreightToRevenueBusinessUnitPage.prototype.run = async function (actual_input, close) {
        expect((this as unknown as { main_page: unknown }).main_page).toBe(page);
        expect(actual_input).toEqual(input);
        expect(close).toBe(failure !== 'reuse');
        started.push('allocation');
        await allocation_gate;
        if (failure === 'allocation') throw new Error('allocation failed');
        return { input, program: 'R554982A', version: 'ODC0002', submission_acknowledged: true };
      };
      UpdatePreferenceOnBillableFreightPage.prototype.run = async function (order_number, close) {
        expect((this as unknown as { secondary_page: unknown }).secondary_page).toBe(secondary);
        expect(order_number).toBe(input.order_number);
        expect(close).toBe(failure !== 'reuse');
        started.push('preference');
        await preference_gate;
        if (failure === 'preference') throw new Error('preference failed');
        return { order_number: order_number, program: 'R554981A', version: 'SCH0001', submission_acknowledged: true };
      };
      let finished = false;
      const pending = run_freight_reports(page, secondary, input, async (name, action) => {
        steps.push(name);
        return action();
      }, { keep_batch_versions_open: failure === 'reuse' }).then(value => { finished = true; return { value }; }, error => { finished = true; return { error }; });
      expect(started).toEqual(['allocation']);
      expect(steps[0]).toMatch(/^11 - Allocate freight/);
      expect(steps).toHaveLength(1);
      await page.evaluate(() => true);
      expect(started, 'Preference must wait for allocation submission acknowledgement').toEqual(['allocation']);
      release_allocation();
      if (failure === 'allocation') {
        const result = await pending;
        expect('error' in result && result.error.message).toBe('allocation failed');
        expect(started, 'Do not submit preference when allocation fails').toEqual(['allocation']);
        expect(steps).toHaveLength(1);
        return;
      }
      await expect.poll(() => started).toEqual(['allocation', 'preference']);
      expect(steps[1]).toMatch(/^12 - Update preference/);
      expect(finished, 'Await preference submission before workflow teardown').toBe(false);
      release_preference();
      const result = await pending;
      if (failure === 'preference') expect('error' in result && result.error.message).toBe(`${failure} failed`);
      else expect('value' in result && result.value.preference.submission_acknowledged).toBe(true);
    } finally {
      release_allocation();
      release_preference();
      AllocateFreightToRevenueBusinessUnitPage.prototype.run = original_allocation;
      UpdatePreferenceOnBillableFreightPage.prototype.run = original_preference;
      await secondary_context.close();
    }
  });
}

test('freight report orchestration rejects two pages sharing a session', async ({ page, context }) => {
  const other_page = await context.newPage();
  await expect(run_freight_reports(page, other_page, { order_number: '987654', bp: '', of: '', original_order_type: 'B' }))
    .rejects.toThrow(/isolated main and secondary sessions/);
});

function grid(order = '987654') {
  return '<div id="jdeGridBack0_150"><table><tr id="hdrRow0_150">' +
    ['OF', 'Order Number', 'Original Order Type', 'BP', 'Or Ty', 'OV'].map((name, i) => '<td class="JSGridHeaderCell" colindex="'+i+'">'+name+'</td>').join('') +
    '</tr><tr id="G0_150_R0"><td colindex="0"></td><td colindex="1">'+order+'</td><td colindex="2">B</td><td colindex="3"></td><td colindex="4">WRONG</td><td colindex="5">WRONG</td></tr>' +
    '<tr id="G0_150_R1"><td colindex="0">X</td><td colindex="1">111111</td><td colindex="2">S1</td><td colindex="3">Y</td></tr></table></div>';
}

for (const scenario of ['success', 'pending-second', 'wrong-second', 'error-second', 'closed-next'] as const) {
  test(`F4981 reuses one inquiry and replaces the order filter across lookups: ${scenario}`, async ({ page, context }) => {
    let selector_opens = 0, result_opens = 0, queries = 0;
    const requested: string[] = [];
    const empty = grid().replace(/<tr id="G0_150_R[\s\S]*?<\/table>/, '<tr><td>No records found.</td></tr></table>');
    await context.route('http://jde.test/**', async route => {
      const path = new URL(route.request().url()).pathname;
      if (route.request().method() === 'POST') {
        queries++;
        requested.push(new URL(route.request().url()).searchParams.get('order')!);
        await route.fulfill({ body: 'ok' });
        return;
      }
      let body = '';
      if (path === '/') body = '<button id="drop_mainmenu">Menu</button><label>Fast Path<input onkeydown="if(event.key===\'Enter\')window.open(\'/selector\')"></label>';
      if (path === '/selector') {
        selector_opens++;
        body = '<input type="checkbox" id="table"><input id="tableName"><div id="jdeINYFE"></div><button onclick="window.open(\'/results\')">OK</button>';
      }
      if (path === '/results') {
        result_opens++;
        body = `<label>Order Number<input></label><button aria-label="Find (Ctrl+Alt+I)" onclick="find()">Find</button><div id="records"></div><div id="jdeINYFE"></div>
          <script>let calls=0;async function find(){
            calls++;
            const order=document.querySelector('input').value;
            await fetch('/jde/dataBrowser.mafService?order='+order,{method:'POST'});
            const wrong=${JSON.stringify(scenario === 'wrong-second')}&&calls===2;
            const pending=${JSON.stringify(scenario === 'pending-second')}&&calls===2;
            document.getElementById('records').innerHTML=pending?${JSON.stringify(empty)}:${JSON.stringify(grid('ORDER_TOKEN'))}.replace('ORDER_TOKEN',wrong?'111111':order);
            if(${JSON.stringify(scenario === 'error-second')}&&calls===2) document.getElementById('jdeINYFE').textContent='This form has 1 Errors 0 Warnings Second query failed';
          }</script>`;
      }
      await route.fulfill({ contentType: 'text/html', body });
    });
    await page.goto('http://jde.test/');
    const unrelated = await context.newPage();
    const lookup = new FreightReportInputsPage(page);
    const timing = { ...otc48_config.freight_report_inputs };
    Object.assign(otc48_config.freight_report_inputs, { results_timeout_ms: 2_000, refresh_interval_ms: 100 });
    try {
      expect(await lookup.read('987654', false)).toEqual({ order_number: '987654', bp: '', of: '', original_order_type: 'B' });
      expect(context.pages()).toHaveLength(4);
      if (scenario === 'closed-next') await context.pages().find(p => p.url().endsWith('/results'))!.close();
      const second = lookup.read('987655', false);
      if (scenario === 'wrong-second') await expect(second).rejects.toThrow('expected 987655');
      else if (scenario === 'error-second') await expect(second).rejects.toThrow('Second query failed');
      else if (scenario === 'closed-next') await expect(second).rejects.toThrow('inquiry was closed');
      else expect(await second).toEqual({ order_number: '987655', bp: '', of: '', original_order_type: 'B' });
    } finally {
      await lookup.close();
      Object.assign(otc48_config.freight_report_inputs, timing);
    }
    expect(selector_opens).toBe(1);
    expect(result_opens).toBe(1);
    expect(queries).toBe(scenario === 'closed-next' ? 1 : scenario === 'pending-second' ? 3 : 2);
    expect(requested).toEqual(scenario === 'closed-next' ? ['987654'] : scenario === 'pending-second' ? ['987654', '987655', '987655'] : ['987654', '987655']);
    expect(context.pages()).toEqual([page, unrelated]);
  });
}

test('F4981 reads the first row by semantic headers and preserves blank flags', async ({ page }) => {
  await page.setContent(grid());
  expect(await read_first_freight_record(page)).toEqual({ order_number: '987654', bp: '', of: '', original_order_type: 'B' });
});

test('F4981 accepts wrapped flag headings and the recorded Orig Do Ty abbreviation', async ({ page }) => {
  await page.setContent(grid().replace('>BP<', '>B \n P<').replace('>OF<', '>O \n F<').replace('>Original Order Type<', '>Orig<br>Do Ty<'));
  expect(await read_first_freight_record(page)).toEqual({ order_number: '987654', bp: '', of: '', original_order_type: 'B' });
});

test('F4981 preserves the trace values BP=B, OF blank, and Orig Do Ty blank instead of taking Or Ty=S1', async ({ page }) => {
  await page.setContent(grid().replace('>Original Order Type<', '>Orig<br>Do Ty<')
    .replace('<td colindex="2">B</td>', '<td colindex="2"></td>')
    .replace('<td colindex="3"></td>', '<td colindex="3">B</td>')
    .replace('<td colindex="4">WRONG</td>', '<td colindex="4">S1</td>'));
  expect(await read_first_freight_record(page)).toEqual({ order_number: '987654', bp: 'B', of: '', original_order_type: '' });
});

test('F4981 resolves headings before virtual scrolling replaces header text', async ({ page }) => {
  await page.setContent(grid());
  await page.evaluate(() => document.getElementById('jdeGridBack0_150')!.addEventListener('scroll', () => {
    document.querySelectorAll('#hdrRow0_150 > td').forEach(cell => { cell.textContent = ''; });
  }));
  expect(await read_first_freight_record(page)).toEqual({ order_number: '987654', bp: '', of: '', original_order_type: 'B' });
});

test('F4981 reports missing OF without silently reading the distinct OV column', async ({ page }) => {
  await page.setContent(grid().replace('>BP<', '>B<br>P<').replace('>OF<', '>O<br>V<'));
  await expect(read_first_freight_record(page)).rejects.toThrow(/requires exactly one of column.*found 0.*O V/);
});

test('F4981 requires Original Order Type even when the distinct Or Ty column exists', async ({ page }) => {
  await page.setContent(grid().replace('>Original Order Type<', '>Other Type<'));
  await expect(read_first_freight_record(page)).rejects.toThrow(/requires exactly one original_order_type column.*found 0/);
});

for (const scenario of ['success', 'selector-warning', 'wrong-order', 'error', 'pending', 'pending-error', 'no-result'] as const) {
  test(`F4981 keeps its inquiry scoped and cleans up only its owned popups: ${scenario}`, async ({ page, context }) => {
    let queries = 0;
    await page.route('http://jde.test/**', async route => {
      const path = new URL(route.request().url()).pathname;
      if (route.request().method() === 'POST') { queries++; await route.fulfill({ body: 'ok' }); return; }
      let body = '';
      if (path === '/') body = '<button id="drop_mainmenu">Menu</button><label>Fast Path<input onkeydown="if(event.key===\'Enter\')window.open(\'/selector\')"></label>';
      if (path === '/selector') body = '<input type="checkbox" id="table"><input id="tableName"><button onclick="window.open(\'/results\')">OK</button>';
      if (path === '/results') body = '<label>Order Number<input></label><button aria-label="Find (Ctrl+Alt+I)" onclick="find()">Find</button><div id="records"></div><div id="jdeINYFE"></div><script>async function find(){await fetch(\'/jde/dataBrowser.mafService\',{method:\'POST\'});document.getElementById(\'records\').innerHTML='+JSON.stringify(grid(scenario === 'wrong-order' ? '111111' : '987654'))+';'+(scenario === 'error' ? 'document.getElementById(\'jdeINYFE\').textContent=\'This form has 1 Errors 0 Warnings Query failed\';' : '')+'}</script>';
      await route.fulfill({ contentType: 'text/html', body });
    });
    // Routes on the context also cover each popup's initial navigation.
    await context.route('http://jde.test/**', async route => {
      const path = new URL(route.request().url()).pathname;
      if (route.request().method() === 'POST') { queries++; await route.fulfill({ body: 'ok' }); return; }
      let body = path === '/selector'
        ? '<input type="checkbox" id="table"><input id="tableName"><div id="jdeINYFE"></div><button onclick="open_results()">OK</button><script>let warned=false;function open_results(){if('+JSON.stringify(scenario === 'selector-warning')+'&&!warned){warned=true;document.getElementById(\'jdeINYFE\').textContent=\'This form has 0 Errors 1 Warnings Confirm table\';return;}document.getElementById(\'jdeINYFE\').textContent=\'\';window.open(\'/results\');}</script>'
        : '<label>Order Number<input></label><button aria-label="Find (Ctrl+Alt+I)" onclick="find()">Find</button><div id="records"></div><div id="jdeINYFE"></div><script>async function find(){await fetch(\'/jde/dataBrowser.mafService\',{method:\'POST\'});document.getElementById(\'records\').innerHTML='+JSON.stringify(grid(scenario === 'wrong-order' ? '111111' : '987654'))+';'+(scenario === 'error' ? 'document.getElementById(\'jdeINYFE\').textContent=\'This form has 1 Errors 0 Warnings Query failed\';' : '')+'}</script>';
      if (path === '/results' && ['pending', 'pending-error', 'no-result'].includes(scenario)) {
        const empty_grid = grid().replace(/<tr id="G0_150_R[\s\S]*?<\/table>/, '<tr><td>No records found.</td></tr></table>');
        body = '<label>Order Number<input></label><button aria-label="Find (Ctrl+Alt+I)" onclick="find()">Find</button><div id="records"></div><div id="jdeINYFE"></div><script>let calls=0;async function find(){calls++;await fetch(\'/jde/dataBrowser.mafService\',{method:\'POST\'});document.getElementById(\'records\').innerHTML=calls<3||'+JSON.stringify(scenario !== 'pending')+'?'+JSON.stringify(empty_grid)+':'+JSON.stringify(grid())+';if('+JSON.stringify(scenario === 'pending-error')+'&&calls===2)document.getElementById(\'jdeINYFE\').textContent=\'This form has 1 Errors 0 Warnings Refresh failed\';}</script>';
      }
      await route.fulfill({ contentType: 'text/html', body });
    });
    await page.goto('http://jde.test/');
    const unrelated = await context.newPage();
    const original_timing = { ...otc48_config.freight_report_inputs };
    Object.assign(otc48_config.freight_report_inputs, { results_timeout_ms: 2_000, refresh_interval_ms: 100 });
    try {
      const action = new FreightReportInputsPage(page).read('987654');
      if (['success', 'selector-warning', 'pending'].includes(scenario)) expect(await action).toEqual({ order_number: '987654', bp: '', of: '', original_order_type: 'B' });
      else await expect(action).rejects.toThrow(scenario === 'error' ? /Query failed/ : scenario === 'pending-error' ? /Refresh failed/
        : scenario === 'no-result' ? /F4981 has no ready result for order 987654.*Check the R4981 job status/ : /expected 987654/);
    } finally {
      Object.assign(otc48_config.freight_report_inputs, original_timing);
    }
    if (scenario === 'no-result') expect(queries).toBeGreaterThan(1);
    else expect(queries).toBe(scenario === 'pending' ? 3 : scenario === 'pending-error' ? 2 : 1);
    expect(context.pages()).toEqual([page, unrelated]);
  });
}

