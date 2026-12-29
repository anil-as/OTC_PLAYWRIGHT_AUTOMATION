// File role: Verifies simulated OTC workflow behavior in sales_order_reuse.spec.ts.

import { test, expect } from '@playwright/test';
import { SalesOrderEntryPage } from '../../src/pages/otc/48/02_sales_order_entry';
import { FastpathPage } from '../../src/utils/fastpath';
import type { SalesOrderTestData } from '../../src/config/otc/48.config';

for (const scenario of ['batch', 'next-header-error', 'save-error', 'standalone'] as const) {
  test(`reuses the acknowledged sales header and closes only after the last order: ${scenario}`, async ({ page }) => {
    await page.route('http://jde.test/**', route => route.fulfill({ contentType: 'text/html', body: '<html></html>' }));
    await page.goto('http://jde.test/');
    await page.setContent('<iframe name="e1menuAppIframe"></iframe>');
    const frame = page.frames()[1];
    const original_navigate = FastpathPage.prototype.navigate_to;
    let launches = 0;
    FastpathPage.prototype.navigate_to = async function (application) {
      expect(application).toBe('P42101 ODC0002');
      launches++;
      await frame.setContent(`<body><script>
        window.counts={add:0,save_header:0,submit:0,cancel:0,close:0};
        let saved=0,previous='481000',warned=false;
        const issue='<div id="jdeINYFE"></div>';
        const button=(label,id)=>'<button aria-label="'+label+'" id="'+id+'">'+label+'</button>';
        const field=(label,value='')=>'<label>'+label+'<input value="'+value+'"></label>';
        async function post(){await fetch('/jde/E1VirtualClient.mafService',{method:'POST'});}
        function inquiry(){
          document.body.innerHTML='<span id="formHeading">Manage Existing Orders</span>'+issue+button('Add (Ctrl+Alt+A)','add')+button('Close (Ctrl+Alt+L)','close');
          document.getElementById('add').onclick=()=>{window.counts.add++;header();};
          document.getElementById('close').onclick=()=>{window.counts.close++;document.body.innerHTML='';};
        }
        function header(){
          document.body.innerHTML='<span id="jdeFormTitle">Order&nbsp;Header&nbsp;Revisions</span>'+issue+
            field('Previous Order Number',previous)+field('HdrBusinessUnit')+field('Long Address Number Sold To')+
            field('Long Address Number Ship To')+field('Customer PO')+field('RequestedDate')+
            button('Save and Continue','save')+button('Cancel','cancel');
          document.getElementById('save').onclick=async()=>{window.counts.save_header++;await post();detail();};
          document.getElementById('cancel').onclick=()=>{window.counts.cancel++;inquiry();};
        }
        function detail(){
          const hold=['C1','C2',''][saved];
          document.body.innerHTML='<span id="formHeading">Enter New Order</span>'+issue+
            field('OrderDate',saved===0?'12/10/2026':'12/11/2026')+field('Previous Order Number',previous)+field('Hold Code',hold)+
            '<button id="submit" aria-label="Submit and Enter New" aria-description="Ctrl+Shift+N">Submit</button>';
          document.getElementById('submit').onclick=async()=>{
            window.counts.submit++;await post();
            if(${scenario === 'save-error'}){document.getElementById('jdeINYFE').textContent='This form has 1 Errors 0 Warnings Order rejected';return;}
            if(hold&&!warned){warned=true;document.getElementById('jdeINYFE').textContent='This form has 0 Errors 1 Warnings This order is on hold';return;}
            previous=String(482001+saved);saved++;warned=false;
            setTimeout(header,120);
          };
        }
        inquiry();
      </script>`);
    };
    try {
      const captured: string[] = [];
      const sales = new SalesOrderEntryPage(page, async code => { captured.push(code); });
      // Grid editing has its own regressions; exercise real header/save/hold/lifecycle logic here.
      const details: string[] = [];
      sales.enter_details = async data => { details.push(data.test_no); };
      const input = (test_no: string): SalesOrderTestData => ({
        test_no: test_no, header: { branch_plant: '1501', sold_to: '10', ship_to: '20', customer_po: `PO${test_no}`, requested_date: '12/11/2026' },
        details: [], load_build: { vehicle_type: 'TR', mode_of_transport: 'HOP', carrier_number: '300005' }, others: [],
      });
      const counts = () => frame.evaluate(() => (window as unknown as { counts: Record<string, number> }).counts);
      if (scenario === 'save-error') {
        await expect(sales.enter_sales_order(input('1'), false)).rejects.toThrow('Order rejected');
        await expect(sales.enter_sales_order(input('2'))).rejects.toThrow('unfinished or unacknowledged order');
        expect(launches).toBe(1);
        expect(await counts()).toEqual({ add: 1, save_header: 1, submit: 1, cancel: 0, close: 0 });
        return;
      }
      const first = await sales.enter_sales_order(input('1'), scenario === 'standalone');
      expect(first).toMatchObject({ order_number: '482001', hold_codes: ['C1'], order_date: '12/10/2026', promised_delivery_date: '12/24/2026' });
      if (scenario === 'standalone') {
        expect(await counts()).toEqual({ add: 1, save_header: 1, submit: 2, cancel: 1, close: 1 });
      } else if (scenario === 'next-header-error') {
        await frame.locator('#jdeINYFE').evaluate(element => { element.textContent = 'This form has 1 Errors 0 Warnings Next header failed'; });
        await expect(sales.enter_sales_order(input('2'))).rejects.toThrow('Next header failed');
        expect(await counts()).toEqual({ add: 1, save_header: 1, submit: 2, cancel: 0, close: 0 });
        expect(details).toEqual(['1']);
      } else {
        expect(await counts()).toEqual({ add: 1, save_header: 1, submit: 2, cancel: 0, close: 0 });
        const second = await sales.enter_sales_order(input('2'), false);
        expect(second).toMatchObject({ order_number: '482002', hold_codes: ['C2'], order_date: '12/11/2026', promised_delivery_date: '12/25/2026' });
        const third = await sales.enter_sales_order(input('3'));
        expect(third).toMatchObject({ order_number: '482003', hold_codes: [] });
        expect(captured).toEqual(['C1', 'C2']);
        expect(details).toEqual(['1', '2', '3']);
        expect(await counts()).toEqual({ add: 1, save_header: 3, submit: 5, cancel: 1, close: 1 });
      }
      expect(launches).toBe(1);
    } finally {
      FastpathPage.prototype.navigate_to = original_navigate;
    }
  });
}
