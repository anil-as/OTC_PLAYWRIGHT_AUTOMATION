// File role: Verifies simulated OTC workflow behavior in sales_update.spec.ts.

import { expect, test } from '@playwright/test';
import { SalesUpdatePage } from '../../src/pages/otc/48/15_sales_update';

for (const scenario of ['flow', 'warning', 'unlock-error', 'delete-error', 'save-error', 'wrong-order'] as const) {
  test(`Sales Update scopes the current order and submits once: ${scenario}`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.route('http://jde.test/**', route => route.fulfill({ contentType: 'text/html', body: '<html></html>' }));
    await page.goto('http://jde.test/');
    await page.setContent('<button id="drop_mainmenu">Menu</button><label>Fast Path<input></label><iframe name="e1menuAppIframe"></iframe>');
    const frame = page.frames()[1];
    await frame.setContent(`<body><script>
      const scenario=${JSON.stringify(scenario)};
      window.unlocked=false;window.deletes=0;window.attempts=[];window.criteria=[];window.closes=0;window.submitted=0;window.warning_seen=false;
      function heading(text){return '<span id="jdeFormTitle">'+text+'</span>';}
      function ok(id){return '<img id="'+id+'" role="button" title="OK (Ctrl+Alt+O)" alt="OK (Ctrl+Alt+O)" style="width:18px;height:18px">';}
      function panel(){return '<div id="jdeINYFE"></div>';}
      function error(text){document.getElementById('jdeINYFE').textContent='This form has 1 Errors 0 Warnings '+text;}
      function inquiry(){
        document.body.innerHTML=heading('Batch Versions')+'<label>Program ID<input id="program"></label><label>Version<input id="version" name="qbe1"></label><button id="select" aria-label="Select (Ctrl+Alt+S)">Select</button><button id="close" aria-label="Close (Ctrl+Alt+L)">Close</button><table id="records"></table>'+panel();
        document.getElementById('version').onkeydown=e=>{if(e.key==='Enter')document.getElementById('records').innerHTML='<tr><td><input type="checkbox"></td><td>'+e.target.value+'</td></tr>';};
        document.getElementById('select').onclick=()=>{
          window.program=document.getElementById('program').value;window.version=document.getElementById('version').value;
          document.body.innerHTML=heading('Version Prompting')+'<label>Data Selection<input type="checkbox"></label><table id="C0_30HeaderMenu"><tbody><tr><td>Menu</td><td id="submit">Submit</td></tr></tbody></table>'+panel();
          document.getElementById('submit').onclick=()=>{if(!document.querySelector('input').checked)throw new Error('Check Data Selection');selection(false);};
        };
        document.getElementById('close').onclick=()=>{window.closes++;document.body.innerHTML='';};
      }
      function selection(deleted){
        const order=(scenario==='wrong-order'?'Original Order Type':'Document (Order No, Invoice, etc.) (F4211) (DOCO) [BC]').replaceAll(' ',String.fromCharCode(160));
        const names=deleted?['Company','Order Type','Status',order,'']:['Company','Order Type','Status','Default Four','Default Five',order,''];
        document.body.innerHTML=heading('Data Selection')+names.map((name,i)=>{
          const row=i+1;const selector='<input type="checkbox" id="Select'+row+'">';
          if(row<=3||!deleted&&row<=5&&!window.unlocked)return selector+'<span>'+name+'</span><span>Version default</span>';
          return selector+'<select id="LeftOperand'+row+'"><option value="9">'+name+'</option></select><select id="Comparison'+row+'"><option value="0">is equal to</option></select><select id="RightOperand'+row+'"><option value="default">Version default</option><option value="Literal">Literal</option></select>';
        }).join('')+'<button id="advanced">Advanced</button><button id="delete" aria-label="Delete (Ctrl+Alt+D)">Delete</button><div id="dialog"></div>'+ok('dataOk')+panel();
        function assert_selected(){
          const checked=[...document.querySelectorAll('input:checked')].map(element=>element.id);
          if(JSON.stringify(checked)!==JSON.stringify(['Select4','Select5']))throw new Error('Select exactly clauses four and five');
        }
        document.getElementById('advanced').onclick=()=>{
          assert_selected();
          document.body.innerHTML=heading('Data Selection Properties')+'<label>Locked<input id="locked" type="checkbox" checked></label>'+ok('propertyOk')+panel();
          document.getElementById('locked').onchange=()=>{if(scenario==='unlock-error')error('Unlock failed');};
          document.getElementById('propertyOk').onclick=()=>{window.unlocked=!document.getElementById('locked').checked;selection(false);};
        };
        document.getElementById('delete').onclick=()=>{
          assert_selected();if(!window.unlocked)throw new Error('Unlock both criteria first');window.deletes++;
          if(scenario==='delete-error'){error('Delete failed');return;}
          selection(true);
        };
        for(const operand of document.querySelectorAll('[id^="RightOperand"]'))operand.onchange=()=>{
          if(operand.value!=='Literal')return;
          document.getElementById('dataOk').hidden=true;document.getElementById('dialog').innerHTML='<input id="LITtf">';
          document.getElementById('LITtf').onkeydown=e=>{
            if(e.key!=='Enter')return;const value=e.target.value;window.criteria.push([operand.id,value]);
            operand.add(new Option(value,value));operand.value=value;document.getElementById('dialog').innerHTML='';document.getElementById('dataOk').hidden=false;
          };
        };
        document.getElementById('dataOk').onclick=()=>{window.attempts.push('data');if(window.deletes!==1)throw new Error('Delete exactly once');output(0);};
      }
      function output(index){
        document.body.innerHTML=heading(index===0?'Processing Options':'Printer Selection')+'<label>'+ (index===0?'Mode':'Printer Name')+'<input id="field'+index+'"></label>'+ok('output'+index)+panel();
        document.getElementById('output'+index).onclick=()=>{
          window.attempts.push(index);
          if(index===0){output(1);return;}
          if(scenario==='save-error'){error('Sales Update failed');return;}
          if(scenario==='warning'&&!window.warning_seen){window.warning_seen=true;document.getElementById('jdeINYFE').textContent='This form has 0 Errors 1 Warnings Confirm Sales Update';return;}
          window.submitted++;inquiry();
        };
      }
      inquiry();
    </script>`);
    const action = new SalesUpdatePage(page).run('987654');
    const failure = scenario === 'unlock-error' ? 'Unlock failed' : scenario === 'delete-error' ? 'Delete failed'
      : scenario === 'save-error' ? 'Sales Update failed' : scenario === 'wrong-order' ? 'original sixth Sales Update criterion' : '';
    if (failure) await expect(action).rejects.toThrow(failure);
    else await expect(action).resolves.toMatchObject({ order_number: '987654', program: 'R42800', version: 'ODC0001', submission_acknowledged: true });
    const state = await frame.evaluate(() => ({
      deletes: (window as any).deletes, criteria: (window as any).criteria, attempts: (window as any).attempts,
      closes: (window as any).closes, submitted: (window as any).submitted, unlocked: (window as any).unlocked,
    }));
    if (!failure) {
      expect(state).toEqual({ deletes: 1, criteria: [['RightOperand4', '987654']],
        attempts: scenario === 'warning' ? ['data', 0, 1, 1] : ['data', 0, 1], closes: 1, submitted: 1, unlocked: true });
    } else {
      expect(state.submitted).toBe(0);
      expect(state.closes).toBe(0);
      expect(state.deletes).toBe(['delete-error', 'save-error'].includes(scenario) ? 1 : 0);
      if (scenario === 'wrong-order') expect(state.unlocked).toBe(false);
    }
  });
}

test('Sales Update rejects a missing order before opening JDE', async ({ page }) => {
  await expect(new SalesUpdatePage(page).run('')).rejects.toThrow('current sales order number');
});
